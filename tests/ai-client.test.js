'use strict';
// AI 클라이언트(src/c_ai.js, KS.ai) 검증: 중계 주소 미설정이면 모든 호출이 "AI 기능은 아직 켜지지 않았습니다"로 끝나고 네트워크 0건,
// 입력 검사(PNG·크기·마스크), 토큰 없음, 오류 코드 → 한국어 문구(서버 원문 비노출), 취소, 동시 1건, task=add → noProposal.
// DOM 없이 읽으므로 화면 패널은 실행되지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {png} = require('./support/ai-fixtures');

function load(extra){
  const ctx = Object.assign({Math, Number, String, Array, Object, Set, Map, JSON, Uint8Array, ArrayBuffer, Date, Promise, Error, console,
    Blob, FormData, TextEncoder, AbortController, atob, crypto: globalThis.crypto}, extra || {});
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/c_ai.js'), 'utf8') + '\nthis.api = RenderAI;', ctx);
  return ctx.api;
}
const spyFetch = () => { const calls = []; const f = async (url, init) => { calls.push({url, init}); throw new Error('must not be called'); }; f.calls = calls; return f; };
const jsonRes = (status, body, headers) => new Response(JSON.stringify(body), {status, headers: Object.assign({'content-type': 'application/json'}, headers || {})});
const IMG = png(2048, 1536), MASK = png(2048, 1536);

test('relay unset: every call ends with "AI 기능은 아직 켜지지 않았습니다" and zero network requests', async () => {
  const f = spyFetch(), ai = load({fetch: f}); let tokenAsked = 0;
  ai.configure({getToken: async () => { tokenAsked++; return 't'; }});
  assert.equal(ai.enabled(), false);
  const calls = [ai.estimate({kind: 'photoreal'}), ai.photoreal({image: IMG}), ai.edit({image: IMG, mask: MASK, task: 'material'}), ai.jobs.get('jabcdef12345')];
  for(const p of calls){ await assert.rejects(p, e => e.code === 'ai_off' && e.message.startsWith('AI 기능은 아직 켜지지 않았습니다') && e.retryable === false); }
  // 잘못된 입력이어도 검사보다 먼저 꺼짐 안내
  await assert.rejects(ai.photoreal({}), e => e.code === 'ai_off');
  assert.equal(f.calls.length, 0, 'no network'); assert.equal(tokenAsked, 0, 'no token request either');
  assert.equal(ai.label(null), '실행 · 약 $—');
  // 주소 형식이 틀려도(https 아님) 꺼진 것으로 본다
  ai.configure({relay: 'http://relay.example'}); assert.equal(ai.enabled(), false);
  await assert.rejects(ai.photoreal({image: IMG}), e => e.code === 'ai_off'); assert.equal(f.calls.length, 0);
});

test('input checks run before the network: PNG, 16-multiple/ratio/pixels, mask size, edit needs mask+task, 10MB', async () => {
  const f = spyFetch(), ai = load({fetch: f}); ai.configure({relay: 'https://relay.example', getToken: async () => 't'});
  // 차례로 실행(동시에 부르면 두 번째부터 busy)
  const bad = [
    [() => ai.photoreal({image: new Uint8Array([1, 2, 3])}), 'bad_media'],
    [() => ai.photoreal({image: png(2050, 1536)}), 'bad_size'],
    [() => ai.photoreal({image: png(4096, 1024)}), 'bad_size'],          // 4:1
    [() => ai.photoreal({image: png(512, 512)}), 'bad_size'],            // too few pixels
    [() => ai.photoreal({image: IMG, mask: png(1536, 1152)}), 'mask_mismatch'],
    [() => ai.edit({image: IMG, task: 'material'}), 'bad_request'],
    [() => ai.edit({image: IMG, mask: MASK, task: 'paint'}), 'bad_request'],
    [() => ai.photoreal({image: IMG, prompt: 'x'.repeat(1001)}), 'bad_request'],
    [() => ai.photoreal({image: IMG, light: 'noon'}), 'bad_request'],
    [() => ai.photoreal({image: IMG, parts: new Array(21).fill('a')}), 'bad_request'],
    [() => ai.photoreal({image: IMG, camHint: {s: 'x'.repeat(5000)}}), 'bad_request'],
    [() => ai.photoreal({image: png(2048, 1536, 11 * 1024 * 1024)}), 'too_large']
  ];
  for(const [p, code] of bad){ await assert.rejects(p(), e => e.code === code, code); }
  assert.equal(f.calls.length, 0);
  // data URL도 받는다
  const c = await ai.check('photoreal', {image: 'data:image/png;base64,' + Buffer.from(IMG).toString('base64')});
  assert.deepEqual([c.width, c.height], [2048, 1536]);
});

test('no token: unauthenticated without a network request', async () => {
  const f = spyFetch(), ai = load({fetch: f}); ai.configure({relay: 'https://relay.example', getToken: async () => null});
  await assert.rejects(ai.photoreal({image: IMG}), e => e.code === 'unauthenticated');
  await assert.rejects(ai.estimate({}), e => e.code === 'unauthenticated');
  assert.equal(f.calls.length, 0);
});

test('success: multipart POST with bearer token, result marked ai, task=add forces noProposal, events fire', async () => {
  const calls = [];
  const fetch = async (url, init) => { calls.push({url, init}); return jsonRes(200, {image: {mime: 'image/png', b64: 'QUJD'}, meta: {cost_usd: 0.1, ai: false, width: 2048, height: 1536}, noProposal: false}); };
  const ai = load(); ai.configure({relay: 'https://relay.example/', fetch, getToken: async () => 'tok'});
  const ev = []; ['progress', 'done', 'error', 'cancel'].forEach(t => ai.on(t, d => ev.push(t + ':' + (d.phase || ''))));
  const r = await ai.edit({image: IMG, mask: MASK, task: 'add', prompt: '의자 추가', clientRef: {project: 'p1'}});
  assert.equal(calls[0].url, 'https://relay.example/v1/edit'); assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
  const fd = calls[0].init.body; assert.equal(fd.get('task'), 'add'); assert.equal(fd.get('light'), 'day'); assert.equal(fd.get('quality'), 'high');
  assert.equal(fd.get('clientRef'), '{"project":"p1"}'); assert.match(fd.get('jobId'), /^j[0-9a-f]{24}$/); assert.equal(fd.get('image').size, IMG.length);
  assert.equal(r.meta.ai, true, 'ai flag forced'); assert.equal(r.noProposal, true, 'add → noProposal even if server says false');
  assert.equal(ai.toDataUrl(r), 'data:image/png;base64,QUJD');
  assert.deepEqual(ev, ['progress:checking', 'progress:sending', 'progress:receiving', 'done:']);
  assert.equal(ai.jobs.list()[0].status, 'done');
  const r2 = await ai.edit({image: IMG, mask: MASK, task: 'material'}); assert.equal(r2.noProposal, false);
});

test('server errors map to Korean text by code only (no raw text), Retry-After kept, no automatic retry', async () => {
  const cases = [[429, {error: {code: 'rate_limited', message_ko: 'x'}}, {'Retry-After': '42'}, 'rate_limited'],
    [503, {error: {code: 'budget_exhausted'}}, null, 'budget_exhausted'], [409, {error: {code: 'busy'}}, null, 'busy'],
    [502, {error: {code: 'weird', message_ko: 'OpenAI said: secret detail'}}, null, 'provider_error'], [500, 'not json', null, 'unknown']];
  for(const [st, body, hd, code] of cases){
    let n = 0; const fetch = async () => { n++; return typeof body === 'string' ? new Response(body, {status: st}) : jsonRes(st, body, hd); };
    const ai = load(); ai.configure({relay: 'https://relay.example', fetch, getToken: async () => 't'});
    await assert.rejects(ai.photoreal({image: IMG}), e => { assert.equal(e.code, code); assert.doesNotMatch(e.message, /OpenAI|secret/); if(hd) assert.equal(e.retryAfter, 42); return true; });
    assert.equal(n, 1, 'one request, no retry');
  }
  const ai = load(); ai.configure({relay: 'https://relay.example', fetch: async () => jsonRes(503, {error: {code: 'budget_exhausted'}}), getToken: async () => 't'});
  await assert.rejects(ai.photoreal({image: IMG}), e => e.message === '이번 달 AI 예산을 다 썼습니다. 관리자에게 문의');
});

test('one job at a time; cancel aborts the request and emits cancel', async () => {
  let release;
  const fetch = (url, init) => new Promise((res, rej) => { release = res; init.signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; rej(e); }); });
  const ai = load(); ai.configure({relay: 'https://relay.example', fetch, getToken: async () => 't'});
  const ev = []; ai.on('cancel', d => ev.push(d.jobId));
  const p = ai.photoreal({image: IMG});
  await assert.rejects(ai.photoreal({image: IMG}), e => e.code === 'busy');
  while(!release) await new Promise(r => setImmediate(r));
  assert.equal(ai.cancel(), true);
  await assert.rejects(p, e => e.code === 'cancelled' && /비용이 들 수 있습니다/.test(e.message));
  assert.deepEqual(ev, [p.jobId]); assert.equal(ai.jobs.list()[0].status, 'cancelled');
  // 취소 뒤 다시 실행할 수 있다
  release = null; const p2 = ai.photoreal({image: IMG}); while(!release) await new Promise(r => setImmediate(r));
  release(jsonRes(200, {image: {mime: 'image/png', b64: 'QQ=='}, meta: {}})); assert.equal((await p2).meta.ai, true);
});

test('server 409 busy releases the in-progress lock (M2): the next run reaches the server again', async () => {
  let n = 0; const fetch = async () => { n++; return n === 1 ? jsonRes(409, {error: {code: 'busy'}}) : jsonRes(200, {image: {mime: 'image/png', b64: 'QQ=='}, meta: {}}); };
  const ai = load(); ai.configure({relay: 'https://relay.example', fetch, getToken: async () => 't'});
  await assert.rejects(ai.photoreal({image: IMG}), e => e.code === 'busy');
  assert.equal(ai.jobs.list()[0].status, 'failed');
  const r = await ai.photoreal({image: IMG}); assert.equal(r.meta.ai, true); assert.equal(n, 2);
  // 탭 안 잠금(시작 전 busy)은 진행 중 작업을 풀지 않는다
  let release; const slow = () => new Promise(res => { release = res; });
  ai.configure({fetch: slow}); const p = ai.photoreal({image: IMG});
  await assert.rejects(ai.photoreal({image: IMG}), e => e.code === 'busy');
  await assert.rejects(ai.photoreal({image: IMG}), e => e.code === 'busy', 'still locked');
  while(!release) await new Promise(r2 => setImmediate(r2)); release(jsonRes(200, {image: {mime: 'image/png', b64: 'QQ=='}, meta: {}})); await p;
  assert.equal(ai.jobs.list().length, 3, 'local busy attempts are not listed');
});

test('estimate: GET with token, label shows "실행 · 약 $"; estimate never posts', async () => {
  const calls = []; const fetch = async (url, init) => { calls.push({url, init}); return jsonRes(200, {estimate: {cost_usd: 0.2, basis: 'table', model: 'm'}, budget: {}}); };
  const ai = load(); ai.configure({relay: 'https://relay.example', fetch, getToken: async () => 't'});
  const e = await ai.estimate({kind: 'edit', width: 1536, height: 1152, quality: 'medium'});
  assert.equal(calls[0].url, 'https://relay.example/v1/estimate?kind=edit&width=1536&height=1152&quality=medium'); assert.equal(calls[0].init.method, 'GET');
  assert.equal(ai.label(e), '실행 · 약 $0.20');
  await assert.rejects(ai.estimate({width: 100, height: 100}), e => e.code === 'bad_size'); assert.equal(calls.length, 1);
});

test('build: c_ai.js is bundled before c_ui.js and holds no key-like strings', () => {
  const b = fs.readFileSync(path.join(__dirname, '../tools/build.js'), 'utf8');
  assert.match(b, /'c_video\.js', 'c_ai\.js', 'c_ui\.js'/);
  const src = fs.readFileSync(path.join(__dirname, '../src/c_ai.js'), 'utf8');
  assert.doesNotMatch(src, /sk-[A-Za-z0-9_-]{10,}|OPENAI_API_KEY|api\.openai\.com/);
  assert.doesNotMatch(src, /KLANT_AI_RELAY\s*=/, 'relay address is not set in code');
});
