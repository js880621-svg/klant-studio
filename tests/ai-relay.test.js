'use strict';
// AI 중계 서버 순수 로직(functions/relay-core.js) 검증 — 가짜 제공자·가짜 토큰 검증·메모리 카운터로. 실제 공급사·Firebase 호출 없음.
// 경로: 정상(photoreal·edit) · 분당/일당/전체 한도 초과 · 월 예산 초과 · 토큰 없음/위조 · 직원 아님 · 마스크 크기 불일치 · 10MB · PNG 아님 · 출처 차단
//       · 공급사 오류/시간 초과 환불 · 작업 1회 회수 · 로그에 본문 없음 · 요율 없으면 점검 · Firestore 카운터 판 · 클라이언트→서버 연결.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const core = require('../functions/relay-core');
const {firestoreStore} = require('../functions/firestore-store');
const {png} = require('./support/ai-fixtures');

const ORIGIN = 'https://js880621-svg.github.io';
const TOKENS = {'tok-worker-aaaaaaaaaaaaaaaa': 'w1', 'tok-admin-aaaaaaaaaaaaaaaaa': 'a1', 'tok-owner-aaaaaaaaaaaaaaaaa': 'o1', 'tok-off-aaaaaaaaaaaaaaaaaaa': 'x1', 'tok-none-aaaaaaaaaaaaaaaaaa': 'n1', 'tok-worker2-aaaaaaaaaaaaaaa': 'w2'};
const DOCS = {setup: {owner: 'o1'}, users: {w1: {role: 'worker', active: true}, w2: {role: 'worker', active: true}, a1: {role: 'admin', active: true}, x1: {role: 'admin', active: false}, o1: null}};
const RATES = {photoreal: {low: 0.05, medium: 0.1, high: 0.2}, edit: {low: 0.05, medium: 0.1, high: 0.2}};   // 시험용 가짜 요율(실제 단가 아님)

function fakeProvider(opts){
  const calls = [];
  return {calls, async generate(input, {signal}){
    calls.push(input);
    if(opts && opts.fail){ const e = new Error('upstream said: internal secret detail sk-should-not-leak'); if(opts.noCharge) e.noCharge = true; throw e; }
    if(opts && opts.broken) return {b64: '', mime: 'image/png'};
    if(opts && opts.hang) return new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted'))));
    return {b64: Buffer.from('fakepng').toString('base64'), mime: 'image/png', width: input.width, height: input.height, requestId: 'req_123', costUsd: opts && opts.cost};
  }};
}
function setup(o){
  o = o || {}; const logs = [], store = o.store || core.memoryStore(), provider = o.provider || fakeProvider(); let t = o.t0 || Date.UTC(2026, 11, 12, 3, 0, 0);
  const relay = core.createRelay({
    verifyIdToken: async tok => { if(!TOKENS[tok]) throw new Error('bad token'); return {uid: TOKENS[tok]}; },
    getMemberDocs: async uid => ({setup: DOCS.setup, profile: DOCS.users[uid] || null}),
    store, provider, getApiKey: () => 'test-key-not-real', hashUid: uid => 'h_' + uid, log: e => logs.push(e), now: () => t
  }, Object.assign({rates: RATES, model: 'test-model', timeoutMs: 50}, o.config));
  return {relay, logs, store, provider, tick: ms => { t += ms; }, at: v => { t = v; }};
}
async function multipart(fields){
  const fd = new FormData();
  for(const k in fields){ const v = fields[k]; if(v instanceof Uint8Array) fd.append(k, new Blob([v], {type: 'image/png'}), k + '.png'); else fd.append(k, v); }
  const r = new Request('https://relay.example/x', {method: 'POST', body: fd});
  return {body: new Uint8Array(await r.arrayBuffer()), ct: r.headers.get('content-type')};
}
async function post(relay, kind, fields, tok, extra){
  const m = await multipart(fields);
  const headers = Object.assign({'content-type': m.ct, origin: ORIGIN}, tok ? {authorization: 'Bearer ' + tok} : {}, extra || {});
  const r = await relay.handle({method: 'POST', path: '/v1/' + kind, headers, query: {}, body: m.body});
  return Object.assign(r, {json: r.body ? JSON.parse(r.body) : null});
}
const get = async (relay, p, query, tok) => { const r = await relay.handle({method: 'GET', path: p, headers: Object.assign({origin: ORIGIN}, tok ? {authorization: 'Bearer ' + tok} : {}), query: query || {}, body: new Uint8Array(0)}); return Object.assign(r, {json: r.body ? JSON.parse(r.body) : null}); };
const IMG = png(2048, 1536), MASK = png(2048, 1536);
const W = 'tok-worker-aaaaaaaaaaaaaaaa';

test('normal photoreal: 200, image + meta(ai, cost, clientRef echoed), fixed prefix added, counters reserved then settled', async () => {
  const s = setup();
  const r = await post(s.relay, 'photoreal', {image: IMG, prompt: '거실 낮', light: 'evening', clientRef: '{"p":"x"}', jobId: 'jabc123456', camHint: '{"fov":40,"eyeHeightMm":1450,"pos":[1,2,3]}'}, W);
  assert.equal(r.status, 200); assert.equal(r.headers['Access-Control-Allow-Origin'], ORIGIN);
  assert.equal(r.json.image.mime, 'image/png'); assert.equal(r.json.image.b64, Buffer.from('fakepng').toString('base64'));
  assert.deepEqual(r.json.meta, {provider: 'openai', model: 'test-model', cost_usd: 0.2, cost_basis: 'estimate', width: 2048, height: 1536, ai: true, clientRef: '{"p":"x"}', jobId: 'jabc123456'});
  assert.equal(r.json.noProposal, undefined);
  const inp = s.provider.calls[0]; assert.ok(inp.prompt.startsWith(core.PREFIX)); assert.match(inp.prompt, /Request: 거실 낮$/); assert.match(inp.prompt, /vertical field of view 40 degrees, camera height 1450 mm/);
  assert.doesNotMatch(inp.prompt, /"pos"|\[1,2,3\]|1, 2, 3/, 'raw camera coordinates are not sent'); assert.equal(inp.n, 1); assert.equal(inp.apiKey, 'test-key-not-real'); assert.equal(inp.mask, null);
  const d = s.store.dump(); assert.equal(d.global.used, 200000); assert.equal(d.global.reserved, 0); assert.equal(d.users.w1.inflight, 0); assert.equal(d.users.w1.dayCount, 1);
});

test('normal edit: mask required, task=add → noProposal true, other tasks false; provider usage cost used when given', async () => {
  const s = setup({provider: fakeProvider({cost: 0.123})});
  const a = await post(s.relay, 'edit', {image: IMG, mask: MASK, task: 'add', prompt: '의자'}, W); assert.equal(a.status, 200); assert.equal(a.json.noProposal, true);
  assert.equal(a.json.meta.cost_usd, 0.123); assert.equal(a.json.meta.cost_basis, 'usage'); assert.ok(s.provider.calls[0].mask);
  s.tick(61000); const b = await post(s.relay, 'edit', {image: IMG, mask: MASK, task: 'material'}, W); assert.equal(b.json.noProposal, false);
  s.tick(61000); const c = await post(s.relay, 'edit', {image: IMG, task: 'material'}, W); assert.equal(c.status, 400); assert.equal(c.json.error.code, 'bad_request');
});

test('no token / forged token → 401 unauthenticated; not a member → 403 forbidden; owner and admin allowed; provider never called', async () => {
  const s = setup();
  for(const tok of [null, 'short', 'tok-forged-aaaaaaaaaaaaaaaaa']){ const r = await post(s.relay, 'photoreal', {image: IMG}, tok); assert.equal(r.status, 401); assert.deepEqual(Object.keys(r.json.error), ['code', 'message_ko', 'retryable']); assert.equal(r.json.error.code, 'unauthenticated'); assert.equal(r.json.error.retryable, false); }
  for(const tok of ['tok-off-aaaaaaaaaaaaaaaaaaa', 'tok-none-aaaaaaaaaaaaaaaaaa']){ const r = await post(s.relay, 'photoreal', {image: IMG}, tok); assert.equal(r.status, 403); assert.equal(r.json.error.code, 'forbidden'); }
  assert.equal((await get(s.relay, '/v1/estimate', {kind: 'photoreal'}, null)).status, 401);
  assert.equal(s.provider.calls.length, 0);
  assert.equal((await post(s.relay, 'photoreal', {image: IMG}, 'tok-owner-aaaaaaaaaaaaaaaaa')).status, 200, 'owner (no profile doc) allowed');
  assert.equal((await post(s.relay, 'photoreal', {image: IMG}, 'tok-admin-aaaaaaaaaaaaaaaaa')).status, 200);
});

test('memberOf matches firestore.rules isOwner/isActive/isAdmin/isMember', () => {
  const rules = fs.readFileSync(path.join(__dirname, '../firestore.rules'), 'utf8');
  assert.match(rules, /function isMember\(\) \{\s*return isOwner\(\) \|\| isActive\(\);/);
  assert.match(rules, /get\(profilePath\(\)\)\.data\.active == true/);
  assert.match(rules, /isOwner\(\) \|\| \(isActive\(\) && get\(profilePath\(\)\)\.data\.role == 'admin'\)/);
  assert.match(rules, /get\(setupPath\(\)\)\.data\.owner == request\.auth\.uid/);
  const M = core.memberOf;
  assert.deepEqual({...M('o1', {owner: 'o1'}, null)}, {member: true, admin: true});
  assert.deepEqual({...M('w', {owner: 'o1'}, {role: 'worker', active: true})}, {member: true, admin: false});
  assert.deepEqual({...M('a', {owner: 'o1'}, {role: 'admin', active: true})}, {member: true, admin: true});
  assert.deepEqual({...M('a', {owner: 'o1'}, {role: 'admin', active: false})}, {member: false, admin: false});
  assert.deepEqual({...M('w', {owner: 'o1'}, {role: 'worker', active: 'true'})}, {member: false, admin: false}, 'active must be boolean true');
  assert.deepEqual({...M('w', null, null)}, {member: false, admin: false});
});

test('mask size mismatch → 400 mask_mismatch; other input errors; nothing reserved', async () => {
  const s = setup();
  const cases = [[{image: IMG, mask: png(1536, 1152)}, 'photoreal', 400, 'mask_mismatch'], [{image: png(2050, 1536)}, 'photoreal', 400, 'bad_size'],
    [{image: png(1024, 4096)}, 'photoreal', 400, 'bad_size'], [{image: new Uint8Array([1, 2, 3, 4])}, 'photoreal', 415, 'bad_media'],
    [{image: IMG, mask: new Uint8Array(40)}, 'edit', 400, 'bad_request'], [{image: IMG, mask: new Uint8Array(40), task: 'remove'}, 'edit', 415, 'bad_media'],
    [{prompt: 'x'}, 'photoreal', 400, 'bad_request'], [{image: IMG, prompt: 'x'.repeat(1001)}, 'photoreal', 400, 'bad_request'],
    [{image: IMG, light: 'noon'}, 'photoreal', 400, 'bad_request'], [{image: IMG, task: 'add'}, 'photoreal', 400, 'bad_request'],
    [{image: IMG, parts: JSON.stringify(new Array(21).fill('a'))}, 'photoreal', 400, 'bad_request'], [{image: IMG, extra: '1'}, 'photoreal', 400, 'bad_request'],
    [{image: IMG, jobId: '../../x'}, 'photoreal', 400, 'bad_request']];
  for(const [f, kind, st, code] of cases){ const r = await post(s.relay, kind, f, W); assert.equal(r.status, st, code); assert.equal(r.json.error.code, code); }
  const big = await post(s.relay, 'photoreal', {image: png(2048, 1536, 10 * 1024 * 1024 + 1)}, W); assert.equal(big.status, 413); assert.equal(big.json.error.code, 'too_large');
  const cl = await post(s.relay, 'photoreal', {image: IMG}, W, {'content-length': String(11 * 1024 * 1024)}); assert.equal(cl.status, 413);
  const nomp = await s.relay.handle({method: 'POST', path: '/v1/photoreal', headers: {authorization: 'Bearer ' + W, 'content-type': 'application/json'}, body: new Uint8Array(2)});
  assert.equal(nomp.status, 400);
  assert.equal(s.provider.calls.length, 0); assert.equal(s.store.dump().global, null, 'no counter touched');
});

test('rate limits: per-minute 3 (Retry-After), per-day 30, global 100/day, busy while in flight', async () => {
  const s = setup({config: {perMinute: 3, perDay: 5, globalPerDay: 7}});
  for(let i = 0; i < 3; i++) assert.equal((await post(s.relay, 'photoreal', {image: IMG}, W)).status, 200);
  const r = await post(s.relay, 'photoreal', {image: IMG}, W); assert.equal(r.status, 429); assert.equal(r.json.error.code, 'rate_limited'); assert.ok(Number(r.headers['Retry-After']) >= 1 && Number(r.headers['Retry-After']) <= 60);
  s.tick(60000); assert.equal((await post(s.relay, 'photoreal', {image: IMG}, W)).status, 200); assert.equal((await post(s.relay, 'photoreal', {image: IMG}, W)).status, 200);
  s.tick(60000); const d = await post(s.relay, 'photoreal', {image: IMG}, W); assert.equal(d.status, 429, 'per-day 5 reached'); assert.ok(Number(d.headers['Retry-After']) > 60);
  // 다른 직원: 전체 7건 중 5건 사용 → 2건 더
  const W2 = 'tok-worker2-aaaaaaaaaaaaaaa';
  assert.equal((await post(s.relay, 'photoreal', {image: IMG}, W2)).status, 200); assert.equal((await post(s.relay, 'photoreal', {image: IMG}, W2)).status, 200);
  assert.equal((await post(s.relay, 'photoreal', {image: IMG}, W2)).json.error.code, 'rate_limited', 'global per-day');
  // 한국 시간 자정이 지나면 풀린다
  s.tick(24 * 3600 * 1000); assert.equal((await post(s.relay, 'photoreal', {image: IMG}, W)).status, 200);
  // 진행 중 1건: 같은 uid 두 번째는 busy
  const h = setup({provider: {calls: [], generate: () => new Promise(() => {})}, config: {timeoutMs: 300}});
  const p1 = post(h.relay, 'photoreal', {image: IMG}, W); await new Promise(r2 => setTimeout(r2, 20));
  const b = await post(h.relay, 'photoreal', {image: IMG}, W); assert.equal(b.status, 409); assert.equal(b.json.error.code, 'busy');
  void p1;
});

test('monthly budget: reservation over cap → 503 budget_exhausted with the agreed message; resets next month', async () => {
  const s = setup({config: {monthCapUsd: 0.5, perMinute: 100}});
  assert.equal((await post(s.relay, 'photoreal', {image: IMG}, W)).status, 200);
  assert.equal((await post(s.relay, 'photoreal', {image: IMG}, W)).status, 200);           // 0.4 used
  const r = await post(s.relay, 'photoreal', {image: IMG}, W);                                // 0.4 + 0.2 > 0.5
  assert.equal(r.status, 503); assert.equal(r.json.error.code, 'budget_exhausted'); assert.equal(r.json.error.message_ko, '이번 달 AI 예산을 다 썼습니다. 관리자에게 문의');
  assert.equal((await post(s.relay, 'photoreal', {image: IMG, quality: 'low'}, W)).status, 200, 'cheaper call still fits (0.45)');
  assert.equal(s.provider.calls.length, 3);
  const e = await get(s.relay, '/v1/estimate', {kind: 'photoreal'}, W); assert.equal(e.json.budget.month_used_usd, 0.45); assert.equal(e.json.budget.month_cap_usd, 0.5);
  s.at(Date.UTC(2026, 11, 31, 16, 0, 0));                                                    // 2027-01-01 01:00 KST
  assert.equal((await post(s.relay, 'photoreal', {image: IMG}, W)).status, 200, 'new month');
});

test('provider failures (M1): after the request reached the provider (5xx/timeout/broken reply) the estimate is charged; explicit no-charge (4xx) or before-send is refunded; message never says refunded', async () => {
  const s = setup({provider: fakeProvider({fail: true})});
  const r = await post(s.relay, 'photoreal', {image: IMG, jobId: 'jfail12345'}, W);
  assert.equal(r.status, 502); assert.equal(r.json.error.code, 'provider_error'); assert.doesNotMatch(r.body, /upstream|secret|sk-|되돌렸/); assert.match(r.json.error.message_ko, /비용이 들었을 수 있습니다/);
  let d = s.store.dump(); assert.equal(d.global.used, 200000, 'estimate charged'); assert.equal(d.global.reserved, 0); assert.equal(d.users.w1.inflight, 0);
  assert.equal((await get(s.relay, '/v1/jobs/jfail12345', {}, W)).json.status, 'failed');
  assert.equal(s.logs[0].cost_usd, 0.2); assert.equal(s.logs[0].charged_on_failure, true);
  const t = setup({provider: fakeProvider({hang: true}), config: {timeoutMs: 30}});
  const r2 = await post(t.relay, 'photoreal', {image: IMG}, W); assert.equal(r2.status, 504); assert.equal(r2.json.error.code, 'provider_timeout'); assert.doesNotMatch(r2.body, /되돌렸/);
  d = t.store.dump(); assert.equal(d.global.used, 200000, 'timeout charged'); assert.equal(d.global.reserved, 0); assert.equal(d.users.w1.inflight, 0);
  const b = setup({provider: fakeProvider({broken: true})});
  assert.equal((await post(b.relay, 'photoreal', {image: IMG}, W)).status, 502); assert.equal(b.store.dump().global.used, 200000, 'broken reply charged');
  const n = setup({provider: fakeProvider({fail: true, noCharge: true})});
  assert.equal((await post(n.relay, 'photoreal', {image: IMG}, W)).status, 502); d = n.store.dump(); assert.equal(d.global.used, 0, 'explicit no-charge refunded'); assert.equal(d.global.reserved, 0);
  const k = setup(), k2 = core.createRelay({verifyIdToken: async () => ({uid: 'w1'}), getMemberDocs: async () => ({setup: null, profile: {active: true}}), store: k.store, provider: k.provider, getApiKey: () => '', now: () => Date.UTC(2026, 11, 12)}, {rates: RATES});
  const r3 = await post(k2, 'photoreal', {image: IMG}, W); assert.equal(r3.json.error.code, 'maintenance'); assert.equal(k.provider.calls.length, 0); d = k.store.dump(); assert.equal(d.global.used, 0); assert.equal(d.global.reserved, 0); assert.equal(d.users.w1.inflight, 0);
});

test('settle failure (M3): result is still returned, settle retried, store failure logged; reserve failure → 503 maintenance without provider call', async () => {
  const mem = core.memoryStore(); let fails = 0, calls = 0;
  const flaky = {read: mem.read, transact(uid, now, fn){ calls++; if(calls > 1 && fails-- > 0) return Promise.reject(new Error('firestore down')); return mem.transact(uid, now, fn); }};
  fails = 2; const s = setup({store: flaky});
  const r = await post(s.relay, 'photoreal', {image: IMG, jobId: 'jsettle123'}, W);
  assert.equal(r.status, 200, 'retry succeeded'); assert.equal(calls, 4); let d = mem.dump(); assert.equal(d.global.used, 200000); assert.equal(d.global.reserved, 0); assert.equal(d.users.w1.inflight, 0);
  assert.equal(s.logs[0].store, undefined);
  calls = 0; fails = 99; const s2 = setup({store: flaky, t0: Date.UTC(2026, 11, 12, 3, 5, 0)});
  const r2 = await post(s2.relay, 'photoreal', {image: IMG, jobId: 'jsettle456'}, W);
  assert.equal(r2.status, 200, 'image not thrown away'); assert.ok(r2.json.image.b64); assert.equal(s2.logs[0].store, 'settle_failed'); assert.equal(calls, 4, '1 reserve + 3 settle tries');
  assert.equal((await get(s2.relay, '/v1/jobs/jsettle456', {}, W)).json.status, 'done', 'result recoverable by jobId');
  const down = {read: mem.read, transact: () => Promise.reject(new Error('firestore down'))}, s3 = setup({store: down});
  const r3 = await post(s3.relay, 'photoreal', {image: IMG}, W); assert.equal(r3.status, 503); assert.equal(r3.json.error.code, 'maintenance'); assert.equal(s3.provider.calls.length, 0); assert.equal(s3.logs[0].store, 'reserve_failed');
});

test('settle is idempotent per ticket (A2) and only clears its own in-flight mark', () => {
  const cfg = Object.assign({}, core.DEFAULTS), t = Date.UTC(2026, 11, 12, 3);
  let r = core.reserve(null, t, 200000, cfg, 'tA'); assert.equal(r.ok, true); assert.equal(r.ticket.id, 'tA');
  let s1 = core.settle(r.state, t + 1000, r.ticket, 200000, cfg); assert.equal(s1.global.used, 200000); assert.equal(s1.global.reserved, 0); assert.equal(s1.user.inflight, 0);
  const s2 = core.settle(s1, t + 2000, r.ticket, 200000, cfg); assert.equal(s2.global.used, 200000, 'second settle ignored'); assert.equal(s2.global.reserved, 0);
  // 다른 요청(tB)이 진행 중일 때 늦게 온 tA 정산은 tB의 표시를 풀지 않는다
  const rB = core.reserve({global: s1.global, user: Object.assign({}, s1.user, {inflight: 0})}, t + 60000 * 2, 100000, cfg, 'tB'); assert.equal(rB.ok, true);
  const late = core.settle(rB.state, t + 60000 * 2 + 10, {month: r.ticket.month, cost: 0, id: 'tC'}, 0, cfg);
  assert.equal(late.user.inflight, 1, 'tB still in flight'); assert.equal(late.user.inflightTicket, 'tB');
  assert.ok(late.user.settled.length <= 20);
});

test('read limit (R3): estimate and jobs share a per-uid per-minute limit', async () => {
  const s = setup({config: {readPerMinute: 3}});
  for(let i = 0; i < 3; i++) assert.equal((await get(s.relay, '/v1/estimate', {kind: 'photoreal'}, W)).status, 200);
  const r = await get(s.relay, '/v1/jobs/jnone12345', {}, W); assert.equal(r.status, 429); assert.equal(r.json.error.code, 'rate_limited'); assert.ok(Number(r.headers['Retry-After']) >= 1);
  assert.equal((await get(s.relay, '/v1/estimate', {kind: 'photoreal'}, 'tok-worker2-aaaaaaaaaaaaaaa')).status, 200, 'other uid unaffected');
  s.tick(60000); assert.equal((await get(s.relay, '/v1/estimate', {kind: 'photoreal'}, W)).status, 200);
});

test('jobs: result kept for its owner only, once, for 15 minutes', async () => {
  const s = setup({config: {perMinute: 10}});
  await post(s.relay, 'photoreal', {image: IMG, jobId: 'jkeep12345'}, W);
  assert.equal((await get(s.relay, '/v1/jobs/jkeep12345', {}, 'tok-worker2-aaaaaaaaaaaaaaa')).status, 404, 'other uid');
  const j = await get(s.relay, '/v1/jobs/jkeep12345', {}, W); assert.equal(j.status, 200); assert.equal(j.json.status, 'done'); assert.equal(j.json.result.meta.ai, true);
  assert.equal((await get(s.relay, '/v1/jobs/jkeep12345', {}, W)).json.error.code, 'job_not_found', 'one read only');
  await post(s.relay, 'photoreal', {image: IMG, jobId: 'jold123456'}, W); s.tick(15 * 60000 + 1);
  assert.equal((await get(s.relay, '/v1/jobs/jold123456', {}, W)).status, 404, 'expired');
});

test('estimate: no provider call, no counter use; rates missing → 503 maintenance (no price in code)', async () => {
  const s = setup();
  const e = await get(s.relay, '/v1/estimate', {kind: 'edit', width: '1536', height: '1152', quality: 'high'}, W);
  assert.equal(e.status, 200); assert.equal(e.json.estimate.cost_usd, 0.1125); assert.equal(e.json.estimate.basis, 'table');
  assert.deepEqual(e.json.budget, {month_used_usd: 0, month_cap_usd: 75, uid_day_left: 30, global_day_left: 100});
  assert.equal((await get(s.relay, '/v1/estimate', {kind: 'video'}, W)).status, 400);
  assert.equal(s.provider.calls.length, 0); assert.equal(s.store.dump().global, null);
  const n = setup({config: {rates: null}});
  assert.equal((await get(n.relay, '/v1/estimate', {kind: 'photoreal'}, W)).json.error.code, 'maintenance');
  assert.equal((await post(n.relay, 'photoreal', {image: IMG}, W)).json.error.code, 'maintenance');
  assert.equal(n.provider.calls.length, 0);
  const m = setup({config: {maintenance: true}}); assert.equal((await post(m.relay, 'photoreal', {image: IMG}, W)).status, 503);
  assert.equal(core.DEFAULTS.rates, null, 'no default price table in code');
});

test('origin: allowed origin gets CORS, others 403 origin_blocked, preflight; unknown route 404', async () => {
  const s = setup();
  const pre = await s.relay.handle({method: 'OPTIONS', path: '/v1/photoreal', headers: {origin: ORIGIN}}); assert.equal(pre.status, 204); assert.equal(pre.headers['Access-Control-Allow-Origin'], ORIGIN);
  const bad = await post(s.relay, 'photoreal', {image: IMG}, W, {origin: 'https://evil.example'}); assert.equal(bad.status, 403); assert.equal(bad.json.error.code, 'origin_blocked'); assert.equal(bad.headers['Access-Control-Allow-Origin'], undefined);
  assert.equal((await get(s.relay, '/v1/photoreal', {}, W)).status, 404); assert.equal((await get(s.relay, '/v2/x', {}, W)).status, 404);
  assert.equal(s.provider.calls.length, 0);
});

test('logs: only allowed fields, no image/mask/prompt/camHint/parts/clientRef/token/key text', async () => {
  const s = setup({config: {perMinute: 10}});
  const secretPrompt = '비밀프롬프트-XYZ', ref = 'client-ref-QWE', parts = JSON.stringify(['문짝-ABC']);
  await post(s.relay, 'edit', {image: IMG, mask: MASK, task: 'material', prompt: secretPrompt, clientRef: ref, parts, camHint: '{"fov":41}'}, W);
  await post(s.relay, 'photoreal', {image: IMG, mask: png(1536, 1152), prompt: secretPrompt}, W);
  await post(setup({provider: fakeProvider({fail: true})}).relay, 'photoreal', {image: IMG, prompt: secretPrompt}, W);
  const all = JSON.stringify(s.logs);
  for(const bad of [secretPrompt, ref, '문짝-ABC', 'fov', W, 'test-key-not-real', Buffer.from('fakepng').toString('base64')]) assert.ok(!all.includes(bad), 'log leaks ' + bad);
  const allowed = new Set(['endpoint', 'method', 'status', 'uid', 'width', 'height', 'bytes', 'cost_usd', 'provider_request_id', 'error', 'ms', 'charged_on_failure', 'store']);
  s.logs.forEach(e => Object.keys(e).forEach(k => assert.ok(allowed.has(k), 'unexpected log field ' + k)));
  assert.equal(s.logs[0].uid, 'h_w1'); assert.equal(s.logs[0].provider_request_id, 'req_123'); assert.equal(s.logs[1].error, 'mask_mismatch');
});

test('firestore-store: same counters through a Firestore-shaped transaction (fake db)', async () => {
  const docs = new Map(); let txCount = 0;
  const ref = p => ({path: p, get: async () => snap(p)}), snap = p => ({exists: docs.has(p), data: () => JSON.parse(JSON.stringify(docs.get(p)))});
  const db = {doc: ref, runTransaction: async fn => { txCount++; const writes = []; const tx = {get: async r => snap(r.path), set: (r, v) => writes.push([r.path, v])}; const out = await fn(tx); writes.forEach(([p, v]) => docs.set(p, JSON.parse(JSON.stringify(v)))); return out; }};
  const s = setup({store: firestoreStore(db), config: {perMinute: 2}});
  assert.equal((await post(s.relay, 'photoreal', {image: IMG}, W)).status, 200);
  assert.equal((await post(s.relay, 'photoreal', {image: IMG}, W)).status, 200);
  assert.equal((await post(s.relay, 'photoreal', {image: IMG}, W)).status, 429);
  assert.equal(txCount, 5, 'reserve+settle per success, reserve only when refused');
  assert.equal(docs.get('ai_usage/global').used, 400000); assert.equal(docs.get('ai_usage/global/users/w1').dayCount, 2);
  const e = await get(s.relay, '/v1/estimate', {kind: 'photoreal'}, W); assert.equal(e.json.budget.uid_day_left, 28);
});

test('firestore-store retries contention (ABORTED / lock timeout) and gives up after the set tries; other errors are not retried', async () => {
  let n = 0, mode = 'abort';
  const db = {doc: p => ({path: p, get: async () => ({exists: false})}), runTransaction: async fn => {
    n++; if(mode === 'abort' && n < 3) { const e = new Error('10 ABORTED: Transaction lock timeout.'); e.code = 10; throw e; }
    if(mode === 'always') { const e = new Error('ABORTED'); e.code = 10; throw e; }
    if(mode === 'other') throw new Error('permission denied');
    return fn({get: async () => ({exists: false}), set: () => {}});
  }};
  const st = firestoreStore(db, {tries: 4, baseMs: 1}), fn = () => ({state: {global: {}, user: {}}, ok: true});
  assert.equal((await st.transact('u', 0, fn)).ok, true); assert.equal(n, 3, 'two aborts then success');
  n = 0; mode = 'always'; await assert.rejects(st.transact('u', 0, fn)); assert.equal(n, 4);
  n = 0; mode = 'other'; await assert.rejects(st.transact('u', 0, fn), /permission/); assert.equal(n, 1);
});

test('client (src/c_ai.js) → relay-core through a fetch bridge: real multipart round trip, same validation table', async () => {
  const s = setup({config: {perMinute: 10}});
  const bridge = async (url, init) => {
    const u = new URL(url), req = new Request(url, init);
    const out = await s.relay.handle({method: init.method, path: u.pathname, headers: Object.assign({origin: ORIGIN}, Object.fromEntries(req.headers)), query: Object.fromEntries(u.searchParams), body: new Uint8Array(await req.arrayBuffer())});
    return new Response(out.status === 204 ? null : out.body, {status: out.status, headers: out.headers});
  };
  const ctx = {Math, Number, String, Array, Object, Set, Map, JSON, Uint8Array, ArrayBuffer, Date, Promise, Error, console, Blob, FormData, TextEncoder, AbortController, atob, crypto: globalThis.crypto};
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/c_ai.js'), 'utf8') + '\nthis.api = RenderAI;', ctx);
  const ai = ctx.api; ai.configure({relay: 'https://relay.example', fetch: bridge, getToken: async () => W});
  const r = await ai.edit({image: IMG, mask: MASK, task: 'add', prompt: '소파', parts: ['상판'], camHint: {fov: 40}, clientRef: {p: 1}});
  assert.equal(r.noProposal, true); assert.equal(r.meta.ai, true); assert.equal(r.meta.clientRef, '{"p":1}'); assert.equal(r.meta.jobId, r.jobId);
  assert.match(s.provider.calls[0].prompt, /Parts in the editable area: 상판\./);
  const est = await ai.estimate({kind: 'photoreal'}); assert.equal(ai.label(est), '실행 · 약 $0.20');
  // 같은 크기 규칙: 클라이언트와 서버가 같은 판정
  for(const [w, h] of [[2048, 1536], [2050, 1536], [4096, 1024], [3072, 1024], [512, 512], [3840, 2160], [3856, 2160], [16, 48]]) assert.equal(ai.sizeOk(w, h), core.sizeOk(w, h), w + 'x' + h);
  assert.deepEqual({...ai.LIMIT}, {body: 10 * 1024 * 1024, ...core.LIMIT});
});

test('functions/: dependencies only in functions/package.json, root package.json has none, no secrets committed', () => {
  const root = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8'));
  assert.equal(root.dependencies, undefined); assert.equal(root.devDependencies, undefined);
  const fpkg = JSON.parse(fs.readFileSync(path.join(__dirname, '../functions/package.json'), 'utf8'));
  assert.ok(fpkg.dependencies['firebase-admin'] && fpkg.dependencies['firebase-functions']);
  const dir = path.join(__dirname, '../functions'), files = [];
  (function walk(d){ fs.readdirSync(d, {withFileTypes: true}).forEach(e => { if(e.name === 'node_modules') return; const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); }); })(dir);
  for(const f of files){
    const t = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(t, /sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY/, f);
  }
  const idx = fs.readFileSync(path.join(dir, 'index.js'), 'utf8');
  assert.match(idx, /defineSecret\('OPENAI_API_KEY'\)/); assert.match(idx, /AI_PROVIDER === 'openai' \? 'openai' : 'disabled'/, 'provider off by default');
  assert.doesNotMatch(idx, /AI_RATES_USD\s*\|\|\s*['"{]/, 'no default price table');
});
