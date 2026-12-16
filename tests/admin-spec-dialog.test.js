'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const core = read('src/a_core.js'), workflow = read('src/c_workflow.js'), ui = read('src/c_ui.js');

// Runs the real product-management screen, the real specification dialog and the real local Store.
// Only the browser DOM is replaced by the small stand-in below. All rows are sample furniture data, not real prices.
function sourceBetween(text, start, end){
  const a = text.indexOf(start), b = text.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'actual source exists: ' + start);
  return text.slice(a, b);
}
const uiSource = [
  sourceBetween(ui, 'let toastTimer', 'function bigImage'),
  sourceBetween(ui, '/* ───────── 제품 관리', '/* ───────── 자료실')
].join('\n');

function dom(){
  const document = {activeElement: null};
  const matches = (node, selector) => {
    if(!node.tagName) return false;
    if(selector[0] === '#') return node.id === selector.slice(1);
    if(selector[0] === '.') return String(node.className || '').split(/\s+/).includes(selector.slice(1));
    return node.tagName.toLowerCase() === selector.toLowerCase();
  };
  function element(tag = 'div'){
    let ownText = '';
    const e = {nodeType: 1, tagName: tag.toUpperCase(), children: [], parentNode: null, dataset: {}, value: '', hidden: false, disabled: false,
      append(...nodes){ for(let node of nodes){ if(!node || !node.nodeType) node = document.createTextNode(String(node)); if(node.parentNode) node.remove(); node.parentNode = this; this.children.push(node); } },
      remove(){ if(this.parentNode){ const list = this.parentNode.children; list.splice(list.indexOf(this), 1); this.parentNode = null; } },
      setAttribute(k, v){ this[k] = String(v); },
      addEventListener(k, fn){ this['on' + k] = fn; },
      contains(node){ return node === this || this.children.some(c => c === node || (c.contains && c.contains(node))); },
      querySelectorAll(selector){
        const list = selector.split(',').map(s => s.trim()), found = [];
        const visit = node => { for(const c of node.children || []){ if(list.some(s => matches(c, s))) found.push(c); visit(c); } };
        visit(this); return found;
      },
      querySelector(selector){ return this.querySelectorAll(selector)[0] || null; },
      focus(){ document.activeElement = this; }, select(){},
      classList: {add(){}, remove(){}, toggle(){}}
    };
    Object.defineProperty(e, 'textContent', {
      get(){ return ownText + this.children.map(c => c.textContent || '').join(''); },
      set(v){ ownText = String(v); for(const c of this.children) c.parentNode = null; this.children = []; }
    });
    return e;
  }
  document.createElement = element;
  document.createTextNode = text => ({nodeType: 3, textContent: String(text), parentNode: null, remove(){ if(this.parentNode){ const l = this.parentNode.children; l.splice(l.indexOf(this), 1); this.parentNode = null; } }});
  document.body = element('body');
  document.querySelector = s => document.body.querySelector(s);
  document.querySelectorAll = s => document.body.querySelectorAll(s);
  for(const id of ['veil', 'toast', 'prodSeg', 'prodNote', 'prodTable']){ const e = element(); e.id = id; document.body.append(e); }
  const add = element('button'); add.id = 'btnAddItem'; document.body.append(add);
  return document;
}

// rows: what is already saved in the local catalogue (undefined = nothing saved yet, only the built-in examples).
function harness(rows, admin = true, extra = {}){
  const document = dom(), memory = new Map();
  if(rows) memory.set('klant.catalog.v1', JSON.stringify([{id: '_meta', kind: 'catalog-meta', initialized: true, schema: 1}].concat(rows)));
  const context = {
    console, Date, Math, JSON, Map, Set, Promise, TextEncoder, encodeURIComponent, unescape, document,
    setTimeout: () => 0, clearTimeout(){},
    localStorage: {getItem: k => memory.get(k) || null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k)},
    navigator: {}, window: {}, V: {ok: false}, PV: {ok: false}, ...extra
  };
  vm.createContext(context);
  vm.runInContext(core + '\n' + workflow + '\n' + uiSource + `
globalThis.api = {S, Store, LS, useCatalog, renderProducts, addCatalogItem, catalogueSpecs};
})();`, context);
  const a = context.api, saves = [];
  a.S.admin = admin; a.Store.mode = 'local';
  /* Same as onCatalog() on the Products screen when focus has left the table: refresh the catalogue, then redraw. */
  a.Store.hooks = {catalog: () => { a.useCatalog(); a.renderProducts(); }};
  a.Store.useCatalogRows(a.LS.get('klant.catalog.v1', [])); a.useCatalog();
  const real = a.Store.saveItem.bind(a.Store);
  a.Store.saveItem = item => { saves.push(JSON.parse(JSON.stringify(item))); return real(item); };
  return {...a, document, saves, node: id => document.querySelector('#' + id), saved: id => (a.S.catalogDb || []).find(x => x.id === id)};
}
const flush = () => new Promise(r => setImmediate(r));
const rowFor = (a, id) => a.node('prodTable').querySelectorAll('tr').find(tr => tr['data-id'] === id);
const dialog = a => a.node('veil');
const saveButton = a => dialog(a).querySelectorAll('button').find(b => b.textContent === '제품 저장');
const without = (o, ...keys) => { const c = JSON.parse(JSON.stringify(o)); keys.forEach(k => delete c[k]); return c; };

// A saved product that is still marked as an example, with every field the table and the dialog can touch.
const savedExample = () => ({id: 'c-post', code: 'T-PO01', name: '시험 포스트', key: 'post', spec: '시험 규격', dim: 2300, unit: 'M', price: 1000, line: 'PAAVO',
  sample: true, brand: '시험 브랜드', modelName: '시험 모델', source: '시험 문서 1쪽', priceSource: '시험 단가표',
  constraints: {h: {min: 600, max: 2400, step: 10}}, model: {name: 'test.glb', ref: 'model_test', unit: 'mm', stretchAxes: ['h']}});
const realShelf = () => ({id: 'c-shelf', code: 'T-SW40', name: '시험 목재 선반', key: 'shelf-wood', spec: '', dim: 400, unit: 'EA', price: 500, line: '공통', source: '', constraints: {}});

test('saving the specification dialog marks the product as real (sample:false) and keeps every other field', async () => {
  const a = harness([savedExample(), realShelf()]), before = savedExample();
  a.catalogueSpecs(a.S.catalog.find(x => x.id === 'c-post'));
  await saveButton(a).onclick(); await flush();
  assert.equal(a.saves.length, 1, 'the dialog saves through Store.saveItem exactly once');
  assert.equal(a.saves[0].sample, false);
  assert.deepEqual(without(a.saves[0], 'sample'), without(before, 'sample'));
  assert.equal(a.saved('c-post').sample, false);
  assert.deepEqual(without(a.saved('c-post'), 'sample'), without(before, 'sample'));
  assert.deepEqual(a.saved('c-shelf'), realShelf(), 'other products are untouched');
  assert.equal(a.S.catSample, false, 'no example rows remain, so the site-wide example mark goes away');
  assert.equal(dialog(a).hidden, true);
});

test('saving a built-in example from the dialog stores only that product, as a real one', async () => {
  const a = harness(), first = a.S.catalog[0], original = JSON.parse(JSON.stringify(first));
  assert.equal(a.S.catalog.length > 1, true); assert.equal(first.sample, true);
  a.catalogueSpecs(first);
  await saveButton(a).onclick(); await flush();
  assert.equal(a.saves.length, 1);
  assert.deepEqual(a.saves[0], Object.assign(without(original, 'sample'), {constraints: {}, sample: false}));
  assert.deepEqual(Array.from(a.S.catalog, x => x.id), [original.id], 'from the first saved product on, only saved products are listed');
  assert.equal(first.sample, true, 'the built-in example list itself is not changed');
});

test('the specification dialog no longer offers a sample / example checkbox', () => {
  const a = harness([savedExample()]);
  a.catalogueSpecs(a.S.catalog[0]);
  const text = dialog(a).textContent;
  assert.doesNotMatch(text, /샘플 사양|예시 사양/);
  const boxes = dialog(a).querySelectorAll('input').filter(x => x.type === 'checkbox');
  assert.deepEqual(boxes.map(x => x.id), ['axis_w', 'axis_h', 'axis_d'], 'only the resize-axis checkboxes remain');
});

test('an invalid specification is not saved and the example mark is not removed', async () => {
  const a = harness([savedExample()]);
  a.catalogueSpecs(a.S.catalog[0]);
  a.node('catalogRules').value = '[1,2]';
  await saveButton(a).onclick(); await flush();
  assert.equal(a.saves.length, 0);
  assert.equal(a.saved('c-post').sample, true);
  assert.match(dialog(a).textContent, /제작 조건은 객체 형식이어야 합니다/);
});

// Each edit is compared with the row as it was stored just before that edit, so the test does not depend on
// whether the table redraws between edits or which copy of the row save() starts from.
async function editCells(a, id, values){
  const changed = [];
  for(let i = 0; i < values.length; i++){
    const before = JSON.parse(JSON.stringify(a.saved(id))), count = a.saves.length;
    const c = rowFor(a, id).querySelectorAll('input, select')[i];
    c.value = values[i]; await c.onchange({target: c}); await flush();
    assert.equal(a.saves.length, count + 1, 'one cell edit saves once');
    const body = a.saves[a.saves.length - 1], diff = Object.keys(Object.assign({}, before, body)).filter(k => JSON.stringify(body[k]) !== JSON.stringify(before[k]));
    assert.equal(diff.length, 1, 'one cell changes one field: ' + diff.join(','));
    assert.equal(body.sample, true, 'a table edit does not turn an example into a real product');
    changed.push(diff[0]);
  }
  return changed;
}

test('editing one cell in the product table saves only that field and keeps sample as it was', async () => {
  const a = harness([savedExample(), realShelf()]);
  a.S.prod = 'items'; a.renderProducts();
  const changed = await editCells(a, 'c-post', ['T-PO02', '바꾼 이름', 'hanger', '바꾼 규격', '2400', 'LASDUN']);
  assert.deepEqual(changed, ['code', 'name', 'key', 'spec', 'dim', 'line'], 'product table field names');
  assert.deepEqual(without(a.saved('c-post'), 'code', 'name', 'key', 'spec', 'dim', 'line'), without(savedExample(), 'code', 'name', 'key', 'spec', 'dim', 'line'));
  assert.equal(a.saved('c-post').dim, 2400);
  assert.equal(a.saved('c-post').sample, true);
  assert.deepEqual(a.saved('c-shelf'), realShelf());
});

test('editing the price table saves unit and price only and keeps sample as it was', async () => {
  const a = harness([savedExample()]);
  a.S.prod = 'prices'; a.renderProducts();
  assert.deepEqual(await editCells(a, 'c-post', ['EA', '1500']), ['unit', 'price'], 'price table field names');
  assert.equal(a.saved('c-post').price, 1500);
  assert.deepEqual(without(a.saved('c-post'), 'unit', 'price'), without(savedExample(), 'unit', 'price'));
});

test('a new product row starts with the same defaults and no sample mark', async () => {
  const a = harness([realShelf()]);
  a.addCatalogItem(); await flush();
  assert.equal(a.saves.length, 1);
  const body = a.saves[0];
  assert.match(body.id, /^c/);
  assert.deepEqual(without(body, 'id'), {code: 'KH-', name: '새 제품', key: 'acc', spec: '', dim: null, unit: 'EA', price: null, line: '공통', areas: [], source: '', constraints: {}}, 'from the 전체 tab a new product has no part yet');
  assert.equal('sample' in body, false);
  assert.equal(a.S.prod, 'items');
});

test('the note tells an administrator how the example mark goes away, matching what saving does', async () => {
  const empty = harness(); empty.renderProducts();
  const n0 = empty.node('prodNote').textContent;
  assert.match(n0, /지금 보이는 제품과 단가는 예시입니다\./);
  assert.match(n0, /'제품 추가'로 실제 제품을 넣어 주세요\./);
  assert.match(n0, /제품을 하나라도 저장하면\(표의 칸 하나를 고쳐도 저장됩니다\) 그때부터 저장한 제품만 보입니다\./);

  const mixed = harness([savedExample(), Object.assign(realShelf(), {id: 'c-2', sample: true}), Object.assign(realShelf(), {id: 'c-3'})]);
  mixed.renderProducts();
  const n1 = mixed.node('prodNote').textContent;
  assert.match(n1, /예시 값이 남은 제품이 2개 있습니다\./);
  assert.match(n1, /'예시' 표시는 '사양·3D'에서 제품을 저장하면 없어집니다\./);
  assert.doesNotMatch(n1, /하나라도 저장하면/);
  const tag = rowFor(mixed, 'c-post').querySelectorAll('span').find(x => x.className === 'tag');
  assert.equal(tag.textContent, '예시');
  assert.match(tag.title, /'사양·3D'에서 제품을 저장하면 실제 제품이 됩니다/);

  const real = harness([realShelf()]); real.renderProducts();
  assert.doesNotMatch(real.node('prodNote').textContent, /예시/);

  const viewer = harness([savedExample()], false); viewer.renderProducts();
  const n2 = viewer.node('prodNote').textContent;
  assert.match(n2, /제품과 단가는 관리자만 고칠 수 있습니다\. 지금 보이는 제품과 단가에는 예시 값이 들어 있습니다\./);
  assert.doesNotMatch(n2, /사양·3D|제품 추가|하나라도 저장하면/);
});

test('the dialog warns that saving an example makes its current price real, and the toast says the mark is gone', async () => {
  const a = harness([savedExample(), realShelf(), Object.assign(realShelf(), {id: 'c-noprice', sample: true, price: null, unit: 'EA'})]);
  const open = id => { a.catalogueSpecs(a.S.catalog.find(x => x.id === id)); return dialog(a).querySelector('#specSampleNote'); };

  const priced = open('c-post');
  assert.ok(priced, 'an example product shows the note');
  assert.equal(dialog(a).querySelector('.body').children[0], priced, 'the note is the first line of the dialog');
  assert.equal(priced.textContent, "이 제품은 '예시'입니다. '제품 저장'을 누르면 실제 제품이 되고, 지금 단가 1,000원(m당)도 실제 단가로 쓰입니다. 단가가 맞는지 단가표에서 먼저 확인하세요.");
  await saveButton(a).onclick(); await flush();
  assert.equal(a.node('toast').textContent, "제품을 저장했습니다. '예시' 표시를 없앴습니다. 이미 놓인 제품의 형상은 바꾸지 않습니다.");

  const unpriced = open('c-noprice');
  assert.equal(unpriced.textContent, "이 제품은 '예시'입니다. '제품 저장'을 누르면 실제 제품이 됩니다. 단가는 단가표에서 넣으세요.");

  assert.equal(open('c-shelf'), null, 'a real product shows no example note');
  assert.doesNotMatch(dialog(a).textContent, /예시/);
  await saveButton(a).onclick(); await flush();
  assert.equal(a.node('toast').textContent, '제품을 저장했습니다. 이미 놓인 제품의 형상은 바꾸지 않습니다.');
});

test('a product with an example 3D model says the link is saved to the catalogue with it; other products do not', async () => {
  const withModel = Object.assign(savedExample(), {model: {format: 'glb', url: 'models/examples/example_post_h2400_v02_quantize.glb', name: '예시 포스트', unit: 'm', nominal: {w: 40, h: 2400, d: 30}, stretchAxes: ['h'], example: true}});
  const a = harness([withModel, realShelf()]);
  a.catalogueSpecs(a.S.catalog.find(x => x.id === 'c-post'));
  const note = dialog(a).querySelector('#specModelNote');
  assert.ok(note); assert.equal(note.textContent, '예시 3D 모델이 연결되어 있습니다. 제품을 저장하면 이 예시 모델 연결도 카탈로그에 함께 저장됩니다.');
  assert.equal(dialog(a).querySelector('.body').children[0].id, 'specSampleNote', '예시 단가 안내가 여전히 첫 줄');
  await saveButton(a).onclick(); await flush();
  const saved = a.S.catalog.find(x => x.id === 'c-post');
  assert.equal(saved.model.url, withModel.model.url); assert.equal(saved.model.example, true);
  a.catalogueSpecs(a.S.catalog.find(x => x.id === 'c-shelf'));
  assert.equal(dialog(a).querySelector('#specModelNote'), null);
});

test('the quote note says how example prices become real', () => {
  assert.match(sourceBetween(ui, 'function renderEst()', 'function openQuote()'), /Products에서 단가를 확인하고 '사양·3D'에서 제품을 저장하면 실제 단가로 바뀝니다\./);
});

// PR #17 검토 지적: 단위 확인을 기다리는 동안 '제품 저장'을 눌러도 확인 버튼이 지워지지 않고, 취소 뒤 제품 저장이 된다.
test('GLB 단위 확인 대기 중 제품 저장을 눌러도 확인 버튼이 남고, 취소하면 모델은 저장하지 않으며 제품 저장은 된다', async () => {
  const view = read('src/b_view.js');
  const doubt = view.slice(view.indexOf('function glbUnitDoubt'), view.indexOf('V.importModel'));
  const imported = {format: 'glb', name: 'post-m.glb', unit: 'mm', nominal: {w: 0.9, h: 0.3, d: 0.4}};
  const a = harness([savedExample()], true, {V: {ok: false, importModel: async () => imported}, glbUnitDoubt: new Function(doubt + 'return glbUnitDoubt;')()});
  let puts = 0; a.Store.putModel = async () => { puts++; return 'model_x'; };
  a.catalogueSpecs(a.S.catalog[0]);
  const file = dialog(a).querySelectorAll('input').find(x => x.type === 'file');
  a.node('modelUnit').value = 'mm';   // 미터로 만든 모델을 밀리미터로 잘못 고름
  const pick = file.onchange({target: {files: [{name: 'post-m.glb'}], value: 'post-m.glb'}}); await flush();
  const box = a.node('unitAsk'), btn = id => box.querySelectorAll('button').find(b => b.id === id);
  assert.equal(box.hidden, false); assert.ok(btn('unitOk') && btn('unitNo'), '단위 확인 버튼이 보인다');
  assert.equal(box.role, 'alert', '화면 읽기 프로그램이 바로 읽는다');
  assert.equal(a.document.activeElement, btn('unitNo'), "포커스는 등록하지 않는 쪽('취소')");
  assert.match(box.textContent, /0\.9×0\.3×0\.4mm\(폭×높이×깊이\)입니다\. 밀리미터로 읽었습니다\. 미터로 만든 모델이면 '취소'를 누르고 단위를 '미터'로 바꿔 다시 등록하세요\./);
  await saveButton(a).onclick(); await flush();
  assert.equal(a.saves.length, 0, '확인 전에는 제품을 저장하지 않는다');
  assert.ok(btn('unitOk') && btn('unitNo'), '제품 저장을 눌러도 확인 버튼이 남는다');
  assert.match(dialog(a).textContent, /모델 크기 단위를 먼저 확인하세요/);
  btn('unitNo').onclick(); await pick; await flush();
  assert.equal(puts, 0, '취소하면 모델을 저장하지 않는다');
  assert.equal(box.hidden, true);
  assert.match(dialog(a).textContent, /등록하지 않았습니다/);
  await saveButton(a).onclick(); await flush();
  assert.equal(a.saves.length, 1, '취소 뒤 제품 저장은 된다');
  assert.equal(a.saved('c-post').model.ref, 'model_test', '취소한 모델은 제품에 연결되지 않는다');
});
