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
function harness(rows, admin = true){
  const document = dom(), memory = new Map();
  if(rows) memory.set('klant.catalog.v1', JSON.stringify([{id: '_meta', kind: 'catalog-meta', initialized: true, schema: 1}].concat(rows)));
  const context = {
    console, Date, Math, JSON, Map, Set, Promise, TextEncoder, encodeURIComponent, unescape, document,
    setTimeout: () => 0, clearTimeout(){},
    localStorage: {getItem: k => memory.get(k) || null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k)},
    navigator: {}, window: {}, V: {ok: false}, PV: {ok: false}
  };
  vm.createContext(context);
  vm.runInContext(core + '\n' + workflow + '\n' + uiSource + `
globalThis.api = {S, Store, LS, useCatalog, renderProducts, addCatalogItem, catalogueSpecs};
})();`, context);
  const a = context.api, saves = [];
  a.S.admin = admin; a.Store.mode = 'local';
  a.Store.hooks = {catalog: () => a.useCatalog()};   /* the catalogue part of onCatalog() */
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

test('editing one cell in the product table saves only that field and keeps sample as it was', async () => {
  const a = harness([savedExample(), realShelf()]);
  a.S.prod = 'items'; a.renderProducts();
  const controls = rowFor(a, 'c-post').querySelectorAll('input, select');
  const fresh = {code: 'T-PO02', name: '바꾼 이름', key: 'hanger', spec: '바꾼 규격', dim: '2400', line: 'LASDUN'};
  const changed = [];
  for(const c of controls){
    const before = a.saves.length, field = ['code', 'name', 'key', 'spec', 'dim', 'line'][changed.length];
    c.value = fresh[field]; await c.onchange({target: c}); await flush();
    assert.equal(a.saves.length, before + 1);
    const body = a.saves[a.saves.length - 1], diff = Object.keys(body).filter(k => JSON.stringify(body[k]) !== JSON.stringify(savedExample()[k]));
    assert.equal(diff.length, 1, 'one cell changes one field: ' + diff.join(','));
    changed.push(diff[0]);
    assert.equal(body.sample, true, 'a table edit does not turn an example into a real product');
  }
  assert.deepEqual(changed, ['code', 'name', 'key', 'spec', 'dim', 'line'], 'product table field names');
  assert.equal(a.saves.find(b => b.name === '바꾼 이름').name, '바꾼 이름');
  assert.equal(a.saves.find(b => b.dim !== 2300).dim, 2400);
  assert.equal(a.saved('c-post').sample, true);
  assert.deepEqual(a.saved('c-shelf'), realShelf());
});

test('editing the price table saves unit and price only and keeps sample as it was', async () => {
  const a = harness([savedExample()]);
  a.S.prod = 'prices'; a.renderProducts();
  const controls = rowFor(a, 'c-post').querySelectorAll('input, select');
  const values = ['EA', '1500'], changed = [];
  for(const [i, c] of controls.entries()){
    c.value = values[i]; await c.onchange({target: c}); await flush();
    const body = a.saves[a.saves.length - 1], diff = Object.keys(body).filter(k => JSON.stringify(body[k]) !== JSON.stringify(savedExample()[k]));
    assert.equal(diff.length, 1); changed.push(diff[0]); assert.equal(body.sample, true);
  }
  assert.deepEqual(changed, ['unit', 'price'], 'price table field names');
  assert.equal(a.saves[1].price, 1500);
});

test('a new product row starts with the same defaults and no sample mark', async () => {
  const a = harness([realShelf()]);
  a.addCatalogItem(); await flush();
  assert.equal(a.saves.length, 1);
  const body = a.saves[0];
  assert.match(body.id, /^c/);
  assert.deepEqual(without(body, 'id'), {code: 'KH-', name: '새 제품', key: 'acc', spec: '', dim: null, unit: 'EA', price: null, line: '공통', source: '', constraints: {}});
  assert.equal('sample' in body, false);
  assert.equal(a.S.prod, 'items');
});

test('the note tells an administrator how the example mark goes away, matching what saving does', async () => {
  const empty = harness(); empty.renderProducts();
  const n0 = empty.node('prodNote').textContent;
  assert.match(n0, /지금 보이는 제품과 단가는 예시입니다\./);
  assert.match(n0, /'제품 추가'로 실제 제품을 넣어 주세요\./);
  assert.match(n0, /처음 한 개를 저장하면 그때부터 저장한 제품만 보입니다\./);

  const mixed = harness([savedExample(), Object.assign(realShelf(), {id: 'c-2', sample: true}), Object.assign(realShelf(), {id: 'c-3'})]);
  mixed.renderProducts();
  const n1 = mixed.node('prodNote').textContent;
  assert.match(n1, /예시 값이 남은 제품이 2개 있습니다\./);
  assert.match(n1, /'예시' 표시는 '사양·3D'에서 제품을 저장하면 없어집니다\./);
  assert.doesNotMatch(n1, /처음 한 개를 저장하면/);
  const tag = rowFor(mixed, 'c-post').querySelectorAll('span').find(x => x.className === 'tag');
  assert.equal(tag.textContent, '예시');
  assert.match(tag.title, /'사양·3D'에서 제품을 저장하면 실제 제품이 됩니다/);

  const real = harness([realShelf()]); real.renderProducts();
  assert.doesNotMatch(real.node('prodNote').textContent, /예시/);

  const viewer = harness([savedExample()], false); viewer.renderProducts();
  const n2 = viewer.node('prodNote').textContent;
  assert.match(n2, /제품과 단가는 관리자만 고칠 수 있습니다\. 지금 보이는 제품과 단가에는 예시 값이 들어 있습니다\./);
  assert.doesNotMatch(n2, /사양·3D|제품 추가|처음 한 개/);
});
