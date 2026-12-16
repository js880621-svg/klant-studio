'use strict';
/* 프로젝트 공통 사양(마감): p.defaults, 새 부품 기본값, 공통값 변경·전체에 적용(되돌리기 한 칸), 예외 계산,
   '배치한 금속 부품 전체에 적용'이 목재·유리 선반·목재 서랍까지 바꾸던 결함의 재현, 마감별 단가 재계산. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const core = read('src/a_core.js'), workflow = read('src/c_workflow.js'), ui = read('src/c_ui.js'), view = read('src/b_view.js');
const saveStart = ui.indexOf('let saving = false;'), saveEnd = ui.indexOf('/* ───────── 제품 관리', saveStart);
const setCurSource = ui.slice(ui.indexOf('function tidy(p)'), ui.indexOf('function openProject(p)'));
const defStart = ui.indexOf('/* 공통 사양(S-DEFAULTS)'), defEnd = ui.indexOf('/* 왼쪽: 부품 추가', defStart);
assert.ok(saveStart > 0 && saveEnd > saveStart && defStart > 0 && defEnd > defStart, 'source blocks exist');
const defaultsUi = ui.slice(defStart, defEnd);

function element(tag = 'div'){
  return {nodeType: 1, tagName: tag.toUpperCase(), children: [], textContent: '', disabled: false, hidden: false, value: '', dataset: {}, attrs: {}, listeners: {},
    append(...n){ this.children.push(...n.flat().filter(x => x != null && x !== false)); }, setAttribute(k, v){ this.attrs[k] = v; }, addEventListener(k, v){ this.listeners[k] = v; },
    classList: {add(){}, remove(){}, toggle(){}}, querySelector(){ return null; }, querySelectorAll(){ return []; }, contains(){ return false; }};
}
function harness(){
  const memory = new Map(), nodes = new Map(), dialogs = [], toasts = [];
  const query = s => { if(!nodes.has(s)) nodes.set(s, element()); return nodes.get(s); };
  const context = {
    console, Map, Set, Date, JSON, Promise, TextEncoder, encodeURIComponent, unescape,
    setTimeout: () => 0, clearTimeout: () => {},
    localStorage: {getItem: k => memory.get(k) || null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k)}, navigator: {}, window: {},
    document: {querySelector: query, querySelectorAll: () => [], createElement: element, createTextNode: t => ({nodeType: 3, textContent: String(t)}), activeElement: null},
    V: {ok: false}, dwgFlush: async () => {}, dwgSaved: () => {}, toast: (...a) => toasts.push(a),
    openDlg: (title, body, foot) => dialogs.push({title, body, foot}), closeDlg: () => {}, openInfo: () => {}, renderDesign: () => {},
    THUMBS: new Map(), swatches: (cur, ral, pick) => Object.assign(element(), {cur, pick}), ralFields: (o, done) => Object.assign(element(), {o, done})
  };
  vm.createContext(context);
  vm.runInContext(core + '\n' + workflow + '\n' + setCurSource + '\n' + ui.slice(saveStart, saveEnd) + '\n' + defaultsUi +
    '\nfunction changed(){ reconcileAssembly(S.cur); noteEdit(); }' +
    '\nglobalThis.api={S,Store,HISTORY,historyBegin,noteEdit,historyStep,tidy,estimate,newPart,autoLayout,addBay,makeExample,partFromItem:typeof partFromItem==="function"?partFromItem:null,' +
    'blankProject,saveCurrent,projectFinish,sameFinish,finishTarget,finishException,finishCounts,setProjectFinish,applyFinishAll,changeDefaults,askApplyAll,renderDefaults};\n})();', context);
  context.api.Store.mode = 'local';
  return Object.assign({}, context.api, {context, dialogs, toasts});
}
/* 표시용 모든 품목: 포스트·금속 선반·목재 선반·유리 선반·행거·금속 서랍·목재 서랍 */
function room(finish = 'titanium'){
  const f = {finish, ral: '#2f3a44', ralCode: ''};
  return {id: 'p1', name: '시험', cat: 'wardrobe', seg: 'B2C', line: 'PAAVO', room: {w: 3200, d: 2000, h: 2400}, acc: [], render: {kelvin: 3000, cams: []}, parts: [
    Object.assign({id: 'post1', type: 'post', x: 200, h: 2300, code: 'P1', catalogId: 'post'}, f),
    Object.assign({id: 'post2', type: 'post', x: 1150, h: 2300, code: 'P1', catalogId: 'post'}, f),
    Object.assign({id: 'sm', type: 'shelf', mat: 'metal', x: 220, w: 900, y: 1800, d: 400, code: 'SM', catalogId: 'sm', attachmentMode: 'free'}, f),
    Object.assign({id: 'sw', type: 'shelf', mat: 'wood', x: 220, w: 900, y: 1400, d: 400, code: 'SW', catalogId: 'sw', attachmentMode: 'free'}, f),
    Object.assign({id: 'sg', type: 'shelf', mat: 'glass', x: 220, w: 900, y: 1000, d: 350, code: 'SG', catalogId: 'sg', attachmentMode: 'free'}, f),
    Object.assign({id: 'hg', type: 'hanger', x: 220, w: 900, y: 1700, z: 280, code: 'HG', catalogId: 'hg', attachmentMode: 'free'}, f),
    Object.assign({id: 'dm', type: 'drawer', mat: 'metal', x: 220, w: 900, y: 150, h: 300, d: 450, rows: 2, code: 'DM', catalogId: 'dm', attachmentMode: 'free'}, f),
    Object.assign({id: 'dw', type: 'drawer', mat: 'wood', x: 220, w: 900, y: 500, h: 300, d: 450, rows: 2, code: 'DW', catalogId: 'dw', attachmentMode: 'free'}, f)
  ]};
}
const fp = (t, r) => ({finishPrices: {titanium: t, rosegold: r}});
function catalog(h){
  h.S.catalog = [
    {id: 'post', key: 'post', code: 'P1', name: '포스트', unit: 'EA', price: 10000, pricing: fp(10000, 13000)},
    {id: 'sm', key: 'shelf-metal', code: 'SM', name: '금속 선반', unit: 'EA', price: 20000, pricing: fp(20000, 26000)},
    {id: 'sw', key: 'shelf-wood', code: 'SW', name: '목재 선반', unit: 'EA', price: 30000, pricing: fp(30000, 39000)},
    {id: 'sg', key: 'shelf-glass', code: 'SG', name: '유리 선반', unit: 'EA', price: 40000},
    {id: 'hg', key: 'hanger', code: 'HG', name: '행거', unit: 'EA', price: 5000, pricing: fp(5000, 7000)},
    {id: 'dm', key: 'drawer', code: 'DM', name: '금속 서랍', unit: 'EA', price: 50000, pricing: fp(50000, 60000)},
    {id: 'dw', key: 'drawer', code: 'DW', name: '목재 서랍', unit: 'EA', price: 70000}
  ];
}
const plain = x => x === undefined ? x : JSON.parse(JSON.stringify(x));
const same = (a, b, m) => assert.deepEqual(plain(a), plain(b), m);
const fin = (p, id) => p.parts.find(x => x.id === id).finish;
const TARGETS = ['post1', 'post2', 'sm', 'hg', 'dm'], OTHERS = ['sw', 'sg', 'dw'];

test('결함 재현: 옛 일괄 적용(모든 부품)은 목재·유리 선반·목재 서랍까지 바꿨고, 새 전체에 적용은 마감 품목만 바꾼다', () => {
  const h = harness(), legacy = room(), fixed = room();
  /* 139e785 c_ui.js:370의 동작 그대로 */
  legacy.parts.forEach(x => { x.finish = 'rosegold'; });
  same(OTHERS.map(id => fin(legacy, id)), ['rosegold', 'rosegold', 'rosegold'], '옛 동작은 비대상 부품까지 바꿈(결함)');
  fixed.defaults = {finish: 'rosegold', ral: '#2f3a44', ralCode: ''};
  assert.equal(h.applyFinishAll(fixed), 5);
  same(TARGETS.map(id => fin(fixed, id)), Array(5).fill('rosegold'));
  same(OTHERS.map(id => fin(fixed, id)), ['titanium', 'titanium', 'titanium'], '목재·유리 선반·목재 서랍은 그대로');
  assert.ok(!/배치한 금속 부품 전체에 적용/.test(ui), '옛 버튼 제거');
  assert.ok(!/x\.finish = S\.fin/.test(ui) && !/S\.fin\b/.test(ui + core + view), '세션 마감 S.fin 의존 없음');
});

test('마감 대상 품목: 포스트·행거·금속 선반·금속 서랍', () => {
  const h = harness(), p = room();
  same(p.parts.filter(h.finishTarget).map(x => x.id), TARGETS);
});

test('defaults가 없는 옛 프로젝트: 읽어도 저장 값이 바뀌지 않고, 견적이 같고, 첫 포스트 마감을 공통값으로 본다', () => {
  const h = harness(); catalog(h);
  const saved = room('rosegold'), before = JSON.stringify(saved), est = JSON.stringify(h.estimate(saved));
  const p = h.tidy(JSON.parse(before));
  assert.equal(p.defaults, undefined, 'defaults를 자동으로 써 넣지 않음');
  same(JSON.parse(JSON.stringify(p.parts)), JSON.parse(before).parts);
  assert.equal(JSON.stringify(h.estimate(p)), est);
  assert.equal(h.projectFinish(p).finish, 'rosegold');
  same(h.finishCounts(p), {target: 5, follow: 5, exceptions: 0});
  const empty = {parts: []};
  same(h.projectFinish(empty), {finish: 'titanium', ral: '#2f3a44', ralCode: ''}, '부품 없으면 지금처럼 티타늄그레이');
  same(h.projectFinish(null), {finish: 'titanium', ral: '#2f3a44', ralCode: ''});
  assert.equal(h.projectFinish({defaults: {finish: 'gold'}, parts: []}).finish, 'titanium', '모르는 값은 무시');
});

test('새 부품은 지금 연 프로젝트의 공통값으로 시작하고, 다른 프로젝트 값이 새지 않는다', () => {
  const h = harness(); catalog(h);
  h.S.cur = null; assert.equal(h.newPart('post').finish, 'titanium');
  h.S.cur = {parts: [], defaults: {finish: 'ral', ral: '#112233', ralCode: '7016'}};
  const q = h.newPart('hanger'); same([q.finish, q.ral, q.ralCode], ['ral', '#112233', '7016']);
  assert.equal(h.newPart('post', {finish: 'titanium'}).finish, 'titanium', '직접 준 값이 우선');
  /* 새 프로젝트 자동 배치(열려 있는 다른 프로젝트가 RAL이어도) → 티타늄그레이 */
  const np = {room: {w: 3200, d: 2000, h: 2400}, parts: [], acc: []}; h.autoLayout(np, 900);
  assert.ok(np.parts.length > 3 && np.parts.every(x => x.finish === 'titanium'));
  assert.ok(h.makeExample().parts.every(x => x.finish === 'titanium'), '예시 구성은 티타늄그레이');
  /* 옛 로즈골드 프로젝트를 다시 채우기: 비우기 전 공통값(로즈골드)을 쓴다 */
  const old = room('rosegold'); h.S.cur = old; const next = JSON.parse(JSON.stringify(old)); h.autoLayout(next, 900);
  assert.ok(next.parts.every(x => x.finish === 'rosegold'));
});

test('공통값 변경: 따르던 마감 품목만 바뀌고 예외·비대상은 유지, defaults 저장, 되돌리기 한 칸에 모두 돌아감', () => {
  const h = harness(); catalog(h);
  const p = h.tidy(room()); p.parts.find(x => x.id === 'hg').finish = 'ral';
  h.S.cur = p; h.historyBegin(); const start = JSON.stringify(p);
  assert.ok(h.finishException(p, p.parts.find(x => x.id === 'hg')));
  assert.ok(!h.finishException(p, p.parts.find(x => x.id === 'sw')), '비대상은 예외로 세지 않음');
  h.changeDefaults({finish: 'rosegold'});
  same(p.defaults, {finish: 'rosegold', ral: '#2f3a44', ralCode: ''});
  same(['post1', 'post2', 'sm', 'dm'].map(id => fin(p, id)), Array(4).fill('rosegold'));
  assert.equal(fin(p, 'hg'), 'ral', '예외 유지');
  same(OTHERS.map(id => fin(p, id)), ['titanium', 'titanium', 'titanium']);
  assert.match(h.toasts.at(-1)[0], /로즈골드.*4개 부품.*예외 1개 유지/);
  const delta = h.estimate(p).total - h.estimate(JSON.parse(start)).total; assert.ok(delta > 0);
  assert.equal(h.toasts.at(-1)[0], '공통 마감을 바꿨습니다: 로즈골드 · 4개 부품 · 예외 1개 유지 · 확정 소계 +' + delta.toLocaleString('ko-KR') + '원', '견적 변동 = 견적 패널 소계 차이(명세 2-3)');
  assert.equal(h.HISTORY.undo.length, 1, '기록 한 칸');
  h.toasts.at(-1)[2]();   /* 토스트 되돌리기 */
  assert.equal(JSON.stringify(h.S.cur), start, '한 번에 모두 돌아감(defaults 포함)');
  assert.equal(h.S.cur.defaults, undefined);
  const toastCount = h.toasts.length; h.S.cur = p; h.historyBegin(); h.changeDefaults({finish: 'rosegold'});
  assert.equal(h.toasts.length, toastCount, '바뀐 것이 없으면 기록·토스트 없음');
});

test('RAL 공통값: 색·번호가 같아야 따름, 번호만 바꿔도 따르던 부품이 같이 바뀜', () => {
  const h = harness(); const p = room(); p.defaults = {finish: 'ral', ral: '#2f3a44', ralCode: '7016'};
  p.parts.forEach(x => { x.finish = 'ral'; x.ral = '#2F3A44'; x.ralCode = '7016'; }); p.parts[0].ralCode = '9005';
  same(h.finishCounts(p), {target: 5, follow: 4, exceptions: 1});
  const r = h.setProjectFinish(p, {ralCode: '7021'});
  same([r.changed, r.kept], [4, 1]);
  assert.equal(p.parts[0].ralCode, '9005'); assert.equal(p.parts.find(x => x.id === 'sm').ralCode, '7021');
});

test('전체에 적용: 대화상자에 건수·견적 변동, 확인하면 예외까지 바뀌고 되돌리기 한 칸', () => {
  const h = harness(); catalog(h);
  const p = h.tidy(room()); p.defaults = {finish: 'titanium', ral: '#2f3a44', ralCode: ''};
  p.parts.find(x => x.id === 'dm').finish = 'rosegold'; p.parts.find(x => x.id === 'sw').finish = 'rosegold';
  h.S.cur = p; h.historyBegin(); const start = JSON.stringify(p), total = h.estimate(p).total;
  h.askApplyAll(); const d = h.dialogs.at(-1); assert.equal(d.title, '예외 1개 부품의 마감을 바꿉니다');
  const txt = JSON.stringify(d.body, (k, v) => k === 'listeners' ? undefined : v);
  assert.match(txt, /공통 마감: 티타늄그레이\. 목재·유리 선반과 목재 서랍은 바꾸지 않습니다\./);
  assert.match(txt, new RegExp('확정 소계 ' + total.toLocaleString('ko-KR') + '원 → ' + (total - 10000).toLocaleString('ko-KR') + '원 \\('));
  assert.match(txt, /−10,000원/, '금속 서랍 로즈골드 60,000 → 티타늄 50,000');
  d.foot[1].listeners.click();
  assert.match(h.toasts.at(-1)[0], /^예외 부품의 마감을 바꿨습니다: 티타늄그레이 · 1개 부품 · 확정 소계 −10,000원$/);
  assert.equal(fin(p, 'dm'), 'titanium'); assert.equal(fin(p, 'sw'), 'rosegold', '목재 선반 받침 마감은 그대로');
  assert.equal(h.estimate(p).total, total - 10000);
  assert.equal(h.HISTORY.undo.length, 1);
  h.historyStep(false); assert.equal(JSON.stringify(h.S.cur), start);
});

test('마감별 단가: 공통값을 바꾸면 견적이 자동으로 다시 계산되고, 단가 없는 마감은 미확정', () => {
  const h = harness(); catalog(h);
  const p = room(), t0 = h.estimate(p).total;
  assert.equal(t0, 10000 * 2 + 20000 + 30000 + 40000 + 5000 + 50000 + 70000);
  h.setProjectFinish(p, {finish: 'rosegold'});
  assert.equal(h.estimate(p).total, 13000 * 2 + 26000 + 30000 + 40000 + 7000 + 60000 + 70000, '대상 품목만 로즈골드 단가');
  h.setProjectFinish(p, {finish: 'ral', ralCode: '7016'});
  const e = h.estimate(p), open = e.lines.filter(l => l.amount == null);
  assert.equal(open.length, 4, '포스트·금속 선반·행거·금속 서랍 줄은 단가 확인 필요');
  assert.ok(open.every(l => l.status === 'unresolved'));
  assert.ok(e.unresolved.filter(u => u.reason === '단가 확인 필요').length >= 4);
});

test('부품 예외 표시(P-FINISH-EXCEPTION)·공통 사양 구역(S-DEFAULTS) 연결', () => {
  assert.match(ui, /id: 'P-FINISH-EXCEPTION'/); assert.match(ui, /공통으로 되돌리기/);
  assert.match(ui, /body\.append\(renderDefaults\(p\)\)/);
  const h = harness(), p = room(); h.S.cur = p; const g = h.renderDefaults(p);
  assert.equal(g.id, 'S-DEFAULTS');
  assert.ok(JSON.stringify(g, (k, v) => k === 'listeners' ? undefined : v).includes('공통 따름 5개 · 예외 0개'));
  const e = h.renderDefaults({parts: []});
  assert.ok(JSON.stringify(e, (k, v) => k === 'listeners' ? undefined : v).includes('부품을 넣으면 공통 사양이 적용됩니다.'));
});

/* 개발3팀 PR #27 검토 필수-1·권고 2·3 */
const fresh = h => { const np = h.blankProject({id: 'n1', name: '새 설계', manager: '담당', room: {w: 3200, d: 2000, h: 2400}}); h.autoLayout(np, 900); return np; };
test('새 프로젝트: defaults를 만들 때 쓰고, 첫 포스트만 바꾸면 그 포스트만 예외(공통값이 옮겨가지 않음)', () => {
  const h = harness(); catalog(h);
  const np = fresh(h); same(np.defaults, {finish: 'titanium', ral: '#2f3a44', ralCode: ''});
  h.S.cur = np; h.historyBegin();
  const posts = np.parts.filter(x => x.type === 'post').sort((a, b) => a.x - b.x); posts[0].finish = 'rosegold'; h.noteEdit();
  const n = np.parts.filter(h.finishTarget).length;
  same(h.finishCounts(np), {target: n, follow: n - 1, exceptions: 1});
  assert.equal(h.projectFinish(np).finish, 'titanium');
});
test('옛 프로젝트(defaults 없음): 첫 편집 때 편집 전 가장 왼쪽 포스트 마감으로 고정, 배열 순서와 무관', () => {
  const h = harness(); catalog(h);
  const p = h.tidy(room('rosegold')); p.parts.reverse();   /* 오른쪽 포스트가 배열 앞 */
  p.parts.find(x => x.id === 'post2').finish = 'titanium';   /* 오른쪽 포스트만 다른 마감 */
  assert.equal(h.projectFinish(p).finish, 'rosegold', '가장 왼쪽(post1) 기준');
  h.S.cur = p; h.historyBegin();
  p.parts.find(x => x.id === 'post1').finish = 'ral'; h.noteEdit();   /* 첫 편집: 왼쪽 포스트를 바꿈 */
  assert.equal(p.defaults.finish, 'rosegold', '편집 전 추정값으로 고정');
  same(h.finishCounts(p), {target: 5, follow: 3, exceptions: 2});
  h.historyStep(false); assert.equal(h.S.cur.defaults, undefined, '되돌리면 원래대로 defaults 없음');
});
test('저장: 새 프로젝트 저장본에 defaults 있음, 옛 프로젝트를 편집 없이 저장하면 defaults 없음·부품·견적 같음', async () => {
  const h = harness(); catalog(h); h.S.admin = true;
  const np = fresh(h); h.S.cur = np; h.S.pSel = np.id; h.historyBegin(); h.S.dirty = true;
  const a = await h.saveCurrent(); assert.ok(a && a.defaults && a.defaults.finish === 'titanium');
  assert.equal((await h.Store.getProject('n1')).defaults.finish, 'titanium');
  const raw = Object.assign(room('rosegold'), {manager: '담당'}), parts = JSON.stringify(raw.parts), est = JSON.stringify(h.estimate(raw));
  const old = h.tidy(JSON.parse(JSON.stringify(raw))); h.S.cur = old; h.S.pSel = old.id; h.historyBegin(); h.S.dirty = true;
  const r2 = await h.saveCurrent(); assert.ok(r2, JSON.stringify(h.toasts.at(-1))); const got = await h.Store.getProject(r2.id);
  assert.equal(got.defaults, undefined); assert.equal(JSON.stringify(got.parts), parts); assert.equal(JSON.stringify(h.estimate(got)), est);
});
test('칸 추가: 새 포스트는 마지막 포스트가 아니라 공통값으로 시작', () => {
  const h = harness(); catalog(h);
  const np = fresh(h); h.S.cur = np; const posts = np.parts.filter(x => x.type === 'post').sort((a, b) => a.x - b.x);
  posts.at(-1).finish = 'rosegold';   /* 마지막 포스트가 예외 */
  np.room.w = 6000; assert.equal(h.addBay(np, 600), true, h.addBay.lastError);
  const added = np.parts.filter(x => x.type === 'post').sort((a, b) => a.x - b.x).at(-1);
  assert.notEqual(added.id, posts.at(-1).id); assert.equal(added.finish, 'titanium');
});

/* 후속 묶음 1(웹디자인 명세 2-3·2-4·2-6) */
test('공통값 토스트: 결과 기준 건수, 예외가 새 공통값과 같아지면 "예외 없음", 미확정 증가 안내', () => {
  const h = harness(); catalog(h);
  const p = h.tidy(room()); p.defaults = {finish: 'titanium', ral: '#2f3a44', ralCode: ''}; p.parts.find(x => x.id === 'hg').finish = 'rosegold';
  h.S.cur = p; h.historyBegin();
  h.changeDefaults({finish: 'rosegold'});
  assert.match(h.toasts.at(-1)[0], /^공통 마감을 바꿨습니다: 로즈골드 · 5개 부품 · 예외 없음 · 확정 소계 \+/);
  const before = h.estimate(p).unresolved.length;
  h.changeDefaults({finish: 'ral', ralCode: '7016'});
  const grew = h.estimate(p).unresolved.length - before; assert.ok(grew > 0);
  assert.match(h.toasts.at(-1)[0], new RegExp('· 미확정 ' + grew + '건 늘었습니다$'));
});
test('문구에 "(으)로"·"(이)가"·"(은)는" 같은 조사 선택 표기를 쓰지 않음', () => {
  for(const f of fs.readdirSync(path.join(root, 'src'))) assert.doesNotMatch(fs.readFileSync(path.join(root, 'src', f), 'utf8'), /\((으|이|은)\)(로|가|는)/, f);
});
