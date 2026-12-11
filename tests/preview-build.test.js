// PR 미리보기판(tools/build.js --preview)이 서버 설정 없이 로컬 모드로만 열리는 판을 만드는지 확인한다.
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), BUILD = path.join(ROOT, 'tools', 'build.js');
const run = args => spawnSync(process.execPath, [BUILD, ...args], { cwd: ROOT, encoding: 'utf8' });

test('미리보기판: Firebase 설정·SDK가 없고 표시 띠·noindex가 있다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'klant-preview-')), out = path.join(dir, 'pr-7', 'index.html');
  const before = fs.readFileSync(path.join(ROOT, 'index.html'));
  const r = run(['--preview', '미리보기 · PR #7 · <b>abc1234</b> · 운영 사이트 아님', '--out', out]);
  assert.strictEqual(r.status, 0, r.stderr);
  const html = fs.readFileSync(out, 'utf8'), headPart = html.slice(0, html.indexOf('<script>\n'));
  assert.ok(!/window\.KLANT_FIREBASE\s*=/.test(html), '서버 설정이 들어가면 안 된다');
  assert.ok(!/firebase-(app|auth|firestore)-compat/.test(headPart), 'Firebase SDK를 읽으면 안 된다');
  assert.match(html, /<div id="previewMark"[^>]*>미리보기 · PR #7 · &lt;b&gt;abc1234&lt;\/b&gt; · 운영 사이트 아님<\/div>/);
  assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
  assert.deepStrictEqual(fs.readFileSync(path.join(ROOT, 'index.html')), before, '저장소 index.html을 바꾸면 안 된다');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('미리보기판: 저장소 index.html을 출력으로 줄 수 없고, --out 없이 쓸 수 없다', () => {
  assert.notStrictEqual(run(['--preview', 'x', '--out', path.join(ROOT, 'index.html')]).status, 0);
  assert.notStrictEqual(run(['--preview', 'x']).status, 0);
  assert.notStrictEqual(run(['--out', path.join(os.tmpdir(), 'x.html')]).status, 0);
});

// 미리보기판은 운영과 같은 origin(<소유자>.github.io)에 게시된다. 운영 localStorage 키를 읽거나 쓰지 않아야 한다.
function previewHtml(){
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'klant-preview-')), out = path.join(dir, 'index.html');
  const r = run(['--preview', '미리보기 · 시험', '--out', out]);
  assert.strictEqual(r.status, 0, r.stderr);
  const html = fs.readFileSync(out, 'utf8'); fs.rmSync(dir, { recursive: true, force: true }); return html;
}
const vm = require('node:vm');
const P = 'klant.preview.';
// 실제 브라우저 저장소 대역: 접근한 키를 모두 기록한다.
function realStorage(){
  const m = new Map(), touched = [];
  return { m, touched, get length(){ return m.size; }, key: i => [...m.keys()][i] ?? null,
    getItem(k){ touched.push(k); return m.has(k) ? m.get(k) : null; }, setItem(k, v){ touched.push(k); m.set(k, String(v)); },
    removeItem(k){ touched.push(k); m.delete(k); }, clear(){ touched.push('*clear'); m.clear(); } };
}
function previewContext(html){
  const a = html.indexOf('/* 미리보기판 저장 분리(시작) */'), b = html.indexOf('/* 미리보기판 저장 분리(끝) */');
  assert.ok(a > 0 && b > a, '미리보기판에 저장 분리 코드가 있어야 한다');
  const real = realStorage(), listeners = [];
  const window = { localStorage: real, addEventListener(t, fn){ listeners.push([t, fn]); }, removeEventListener(){} };
  class StorageEvent { constructor(type, init){ Object.assign(this, { type }, init); } }
  const src = fs.readFileSync(path.join(ROOT, 'src', 'a_core.js'), 'utf8');
  const context = {
    window, StorageEvent, S: { projects: [], catalogDb: [], catalogInitialized: false, library: [], admin: true }, LIB_CATS: [], KEYS: { post: '포스트' },
    SAMPLE_CATALOG: [{ id: 'sample', code: 'SAMPLE', key: 'post', sample: true, price: 100 }],
    clone: o => JSON.parse(JSON.stringify(o)), num: (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d,
    clamp: (v, x, y) => Math.max(x, Math.min(y, v)), rid: p => p + Math.random().toString(36).slice(2),
    navigator: {}, Site: { on: true }, Map, Date, JSON, Promise, TextEncoder, encodeURIComponent, unescape, setTimeout, clearTimeout
  };
  vm.createContext(context);
  vm.runInContext(html.slice(a, b), context);   // 미리보기판에 실제로 들어간 분리 코드
  vm.runInContext(src.slice(src.indexOf('const LS ='), src.indexOf('function saveError')) + '\nthis.store = Store; this.LS = LS;', context);
  context.store.mode = 'local';
  return { context, real, listeners };
}

test('미리보기판: 분리 코드가 앱 코드보다 먼저 오고, 앱이 window.localStorage 등을 직접 쓰는 곳이 없다', () => {
  const html = previewHtml(), main = html.slice(html.lastIndexOf('<script>\n') + 9);
  assert.ok(main.startsWith('/* 미리보기판 저장 분리(시작) */'), '앱 스크립트 맨 앞에 분리 코드가 있어야 한다');
  const app = main.slice(main.indexOf('/* 미리보기판 저장 분리(끝) */'));
  assert.doesNotMatch(app, /\b(window|self|globalThis|top|parent|opener)\s*(\.\s*|\[\s*['"`])(localStorage|sessionStorage)|\bsessionStorage\b|\bonstorage\b|\bindexedDB\b/);
  // 운영 기본 빌드에는 분리 코드가 없다.
  assert.ok(!fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes('미리보기판 저장 분리'));
});

test('미리보기판: 프로젝트·초안·제품 저장이 모두 klant.preview. 접두사 키만 쓰고 운영 키는 건드리지 않는다', async () => {
  const { context, real } = previewContext(previewHtml());
  real.m.set('klant.projects.v1', '{"운영":1}'); real.m.set('klant.draft.v2.local.p1', '{"운영":1}');
  const p = { id: 'p1', kind: 'project', name: '시험', manager: '담당', room: { w: 3000, d: 2000, h: 2400 }, parts: [], acc: [] };
  await context.store.saveProject(p);
  assert.ok(context.store.saveDraft(p));
  assert.ok(context.store.loadDraft('p1'));
  assert.ok(context.store.clearDraft('p1'));
  assert.ok(context.LS.set('klant.catalog.v1', []));
  context.LS.get('klant.projects.v1', {});
  assert.ok(real.touched.length > 0);
  assert.deepStrictEqual(real.touched.filter(k => !k.startsWith(P)), [], '운영 키에 접근하면 안 된다');
  assert.strictEqual(real.m.get('klant.projects.v1'), '{"운영":1}');
  assert.strictEqual(real.m.get('klant.draft.v2.local.p1'), '{"운영":1}');
  assert.ok(real.m.has(P + 'klant.projects.v1'));
  // 감싼 localStorage의 열거·clear도 미리보기 키만 본다.
  const ls = vm.runInContext('localStorage', context);
  const keys = Array.from({ length: ls.length }, (_, i) => ls.key(i));
  assert.ok(keys.length > 0 && keys.every(k => !k.startsWith(P)), keys.join(','));
  ls.clear();
  assert.deepStrictEqual([...real.m.keys()].sort(), ['klant.draft.v2.local.p1', 'klant.projects.v1']);
});

test('미리보기판 storage 이벤트: 운영 키 변경은 무시하고, 미리보기 키는 접두사를 뗀 이름으로 받는다', () => {
  const { context, real, listeners } = previewContext(previewHtml());
  const got = [];
  vm.runInContext('window.addEventListener("storage", e => seen.push(e.key))', Object.assign(context, { seen: got }));
  const [[type, fn]] = listeners; assert.strictEqual(type, 'storage');
  fn({ storageArea: real, key: 'klant.projects.v1', newValue: '{}' });
  fn({ storageArea: real, key: null });
  fn({ storageArea: {}, key: P + 'klant.projects.v1' });
  fn({ storageArea: real, key: P + 'klant.projects.v1', newValue: '{}' });
  assert.deepStrictEqual(got, ['klant.projects.v1']);
});

test('운영판 storage 이벤트(c_workflow.js): 미리보기 키 변경에는 반응하지 않는다', () => {
  const wf = fs.readFileSync(path.join(ROOT, 'src', 'c_workflow.js'), 'utf8');
  const line = wf.split('\n').find(l => l.includes("window.addEventListener('storage'"));
  assert.ok(line, 'storage 이벤트 처리 줄이 있어야 한다');
  const calls = [], listeners = [];
  const context = { window: { addEventListener: (t, fn) => listeners.push(fn) }, S: { cur: { id: 'p1', revision: 1 } }, num: v => Number(v) || 0,
    LS: { get: () => ({ p1: { revision: 2 } }) }, updateSaveStatus: m => calls.push(m) };
  vm.createContext(context); vm.runInContext(line, context);
  listeners[0]({ key: P + 'klant.projects.v1' });
  assert.deepStrictEqual(calls, [], '미리보기 키에는 반응하면 안 된다');
  listeners[0]({ key: 'klant.projects.v1' });
  assert.strictEqual(calls.length, 1, '대조: 운영 키에는 반응한다');
});
