'use strict';
// Stage 5 of the product-management work: card view, copy registration, duplicate-code check, category / supply type / maker.
// Rules moved from the web design team's reference (klant-cards-rules.js). All rows are sample furniture data, not real prices.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {harness, flush, rowFor, dialog, button, plain, without, read} = require('./support/admin-harness');

function core(){
  const ctx = {console, Date, Math};
  vm.createContext(ctx);
  vm.runInContext(read('src/a_core.js').split('/* ───────── 이미지:')[0] + '\nglobalThis.api={missingInfo,codeOwner,copyItem,prodMatch,categoryOf};})();', ctx);
  return ctx.api;
}
const R = core();
const keys = (it, all) => plain(R.missingInfo(plain(it), plain(all)).map(x => x.key));
const live = () => [
  {id: 'c1', code: 'KH-', name: '새 품목', key: 'acc', spec: '', dim: null, unit: 'M', price: null, line: '공통', source: '', constraints: {}},
  {id: 'c2', code: 'KH-', name: '새 제품', key: 'acc', spec: '', dim: null, unit: 'EA', price: null, line: '공통', source: '', constraints: {}},
  {id: 'kh-ac02', code: 'KH-AC02', name: '포스트 엔드캡', key: 'acc', spec: '', dim: 0, unit: 'EA', price: 2000, line: '공통', sample: true}
];
const post = () => ({id: 'kh-po01', code: 'KH-PO01', name: '포스트', key: 'post', spec: '시험 규격', dim: 2300, unit: 'M', price: 1000, line: '공통', brand: '시험 브랜드',
  areas: ['walkin', 'wardrobe'], accessories: [{ref: 'kh-ac02', qtyPer: 2}], constraints: {h: {min: 600, max: 2700}}, source: '예시 문서 2쪽', priceSource: '예시 단가',
  model: {ref: 'model_abc', name: '포스트.glb', format: 'glb', nominal: {w: 40, h: 2300, d: 30}, stretchAxes: ['h']}});

// Rules (reference tests 1-13)
test('live products: what is missing (stage 3 is in, so 파트 미지정 is always checked)', () => {
  const l = live();
  assert.deepEqual(keys(l[0], l), ['code', 'name', 'price', 'areas']);
  assert.deepEqual(keys(l[2], l), ['sample', 'areas']);
  assert.deepEqual(keys(post(), l.concat(post())), []);
});
test("two 'KH-' codes are unset, not duplicates; real duplicates ignore case and spaces", () => {
  assert.equal(R.codeOwner('KH-', plain(live()), 'c1'), null);
  const a = {id: 'x1', code: 'kh-ac02 ', name: '엔드캡 B', key: 'acc', unit: 'EA', price: 1, areas: ['kitchen']};
  assert.ok(keys(a, live().concat(a)).includes('code-dup'));
});
test('dim is asked only for kinds that draw with it; GLB nominal size counts', () => {
  const p = Object.assign(post(), {dim: null, model: null});
  assert.ok(keys(p, [p]).includes('dim'));
  assert.ok(!keys(Object.assign(p, {model: post().model}), [p]).includes('dim'));
  assert.ok(!keys(live()[2], live()).includes('dim'));
});
test('price: 0 is registered, empty is not, finish prices alone count', () => {
  const l = live();
  assert.ok(!keys(Object.assign(l[2], {price: 0}), l).includes('price'));
  assert.ok(keys(Object.assign({}, l[2], {price: ''}), l).includes('price'));
  assert.ok(!keys(Object.assign({}, l[2], {price: null, pricing: {finishPrices: {titanium: 2000}}}), l).includes('price'));
});
test('a deleted linked accessory is reported', () => {
  assert.ok(keys(post(), [post()]).includes('acc-gone'));
  assert.ok(!keys(post(), [post(), live()[2]]).includes('acc-gone'));
});
test('copy: code must be new and set', () => {
  const p = plain(post());
  assert.equal(R.copyItem(p, {code: ''}, [p], 'n1').errors[0].field, 'code');
  assert.equal(R.copyItem(p, {code: 'KH-'}, [p], 'n1').errors[0].field, 'code');
  assert.match(R.copyItem(p, {code: 'kh-po01'}, [p], 'n1').errors[0].text, /이미 '포스트'에 쓰는 코드입니다/);
});
test('copy defaults: price off (D-5), GLB reference only in a new object, parts/accessories/rules copied', () => {
  const p = plain(post()), {item, notes} = R.copyItem(p, {code: 'KH-PO02'}, [p], 'n1');
  assert.equal(item.name, '포스트 (복사)'); assert.equal(item.price, null); assert.equal(item.priceSource, undefined);
  assert.equal(item.model.ref, 'model_abc'); assert.equal(item.model.data, undefined); assert.notEqual(item.model, p.model);
  assert.deepEqual(plain(item.areas), ['walkin', 'wardrobe']); assert.deepEqual(plain(item.accessories), [{ref: 'kh-ac02', qtyPer: 2}]);
  assert.equal(item.sample, undefined); assert.deepEqual(plain(notes), []);
});
test('copy: price on brings price, finish prices and source; sample stays sample; old inline GLB is dropped; unchecked items are cleared', () => {
  const p = Object.assign(plain(post()), {pricing: {finishPrices: {titanium: 1200}}});
  const a = R.copyItem(p, {code: 'KH-PO02', opts: {price: true}}, [p], 'n1').item;
  assert.equal(a.price, 1000); assert.deepEqual(plain(a.pricing), {finishPrices: {titanium: 1200}}); assert.equal(a.priceSource, '예시 단가');
  assert.equal(R.copyItem(plain(live()[2]), {code: 'KH-AC03'}, plain(live()), 'n2').item.sample, true);
  const old = R.copyItem(Object.assign(plain(post()), {model: {name: 'old.glb', data: 'data:x'}}), {code: 'KH-PO03'}, [], 'n3');
  assert.equal(old.item.model, undefined); assert.equal(old.notes.length, 1);
  const off = R.copyItem(plain(post()), {code: 'KH-PO04', opts: {model: false, areas: false, accessories: false, rules: false}}, [], 'n4').item;
  assert.equal(off.model, undefined); assert.equal(off.areas, undefined); assert.equal(off.accessories, undefined); assert.deepEqual(plain(off.constraints), {});
  assert.equal(off.key, 'post'); assert.equal(off.dim, 2300);
});
test('search matches code, name and category (kind when category is empty)', () => {
  assert.equal(R.prodMatch({code: 'KH-PO01', name: '포스트', key: 'post'}, 'po01'), true);
  assert.equal(R.prodMatch({code: 'X', name: 'Y', key: 'acc'}, '부속'), true);
  assert.equal(R.prodMatch({code: 'X', name: 'Y', key: 'acc', category: '엔드캡·마감'}, '엔드캡'), true);
  assert.equal(R.prodMatch({code: 'X', name: 'Y', key: 'acc', category: '엔드캡·마감'}, '부속'), false);
});

// Screen
const cards = a => a.node('prodCards').querySelectorAll('article');
test('first view is the table (D-2); 카드 shows one card per product and hides the table; the last view is remembered', () => {
  const a = harness(live());
  a.renderProducts();
  assert.equal(a.S.prod, 'items'); assert.equal(a.node('prodCards').hidden, true);
  a.S.prod = 'cards'; a.LS.set('klant.prodView', 'cards'); a.renderProducts();
  assert.equal(cards(a).length, 3); assert.equal(a.node('prodTableWrap').hidden, true);
  const c1 = cards(a).find(c => c['data-id'] === 'c1');
  assert.match(c1.textContent, /코드 없음/); assert.match(c1.textContent, /단가 미등록/); assert.match(c1.textContent, /파트 미지정빠진 정보 3 코드 확인 필요 · 이름 확인 필요 · 단가 확인 필요사양/);
  assert.match(c1.textContent, /3D 그림 없음/);
  assert.equal(c1.querySelectorAll('button').length, 3);
  const b = harness(live()); b.LS.set('klant.prodView', 'cards'); b.renderProducts();
  assert.equal(b.S.prod, 'cards'); assert.equal(cards(b).length, 3);
  assert.equal(a.saves.length, 0);
});
test('worker cards have no buttons and no missing-info line, only 단가 확인 필요 when there is no price', () => {
  const a = harness(live(), false); a.S.prod = 'cards'; a.renderProducts();
  assert.equal(a.node('prodCards').querySelectorAll('button').length, 0);
  const c1 = cards(a).find(c => c['data-id'] === 'c1');
  assert.doesNotMatch(c1.textContent, /빠진 정보/); assert.match(c1.textContent, /단가 확인 필요 · 견적에서 미확정/);
  assert.doesNotMatch(cards(a).find(c => c['data-id'] === 'kh-ac02').textContent, /단가 확인 필요/);
});
test('search and 빠진 정보만 filter the same rows in table and cards', () => {
  const a = harness(live().concat(post())); a.renderProducts();
  const find = a.node('prodFind'), q = find.querySelector('input');
  assert.match(find.textContent, /빠진 정보만 2제품 4개 \/ 전체 4개/);
  q.value = '엔드캡'; q.oninput({target: q});
  assert.deepEqual(a.node('prodTable').querySelectorAll('tr').filter(t => t['data-id']).map(t => t['data-id']), ['kh-ac02']);
  q.value = '없는말'; q.oninput({target: q});
  assert.match(a.node('prodEmpty').textContent, /'없는말'에 맞는 제품이 없습니다/);
  button(a.node('prodEmpty'), '찾기 지우기').onclick();
  find.querySelector('[data-miss="1"]').onclick();
  a.S.prod = 'cards'; a.renderProducts();
  assert.deepEqual(cards(a).map(c => c['data-id']).sort(), ['c1', 'c2']);
});
test('복사 등록 from the table saves one new product with the new code; the source is unchanged; a taken code is refused', async () => {
  const a = harness(live().concat(post())); a.renderProducts();
  button(rowFor(a, 'kh-po01'), '복사 등록').onclick();
  const dlg = dialog(a), [code, name] = dlg.querySelectorAll('input');
  assert.equal(code.value, ''); assert.equal(name.value, '포스트 (복사)');
  code.value = 'kh-ac02'; await button(dlg, '복사해서 등록').onclick(); await flush();
  assert.equal(a.saves.length, 0); assert.match(dlg.textContent, /이미 '포스트 엔드캡'에 쓰는 코드입니다/); assert.equal(code['aria-invalid'], 'true');
  code.value = 'KH-PO02'; await button(dlg, '복사해서 등록').onclick(); await flush();
  assert.equal(a.saves.length, 1);
  const n = a.saves[0];
  assert.notEqual(n.id, 'kh-po01'); assert.equal(n.code, 'KH-PO02'); assert.equal(n.price, null); assert.equal(n.model.ref, 'model_abc');
  assert.deepEqual(without(a.saved('kh-po01'), 'updatedAt'), without(post(), 'updatedAt'));
});
test('the table code cell refuses a code another product uses and puts the old value back', async () => {
  const a = harness(live().concat(post())); a.renderProducts();
  const cell = rowFor(a, 'kh-po01').querySelector('input');
  cell.value = 'KH-AC02'; cell.onchange({target: cell}); await flush();
  assert.equal(a.saves.length, 0); assert.equal(cell.value, 'KH-PO01');
  assert.match(a.node('toast').textContent, /이미 '포스트 엔드캡'에 쓰는 코드입니다/);
  cell.value = 'KH-'; cell.onchange({target: cell}); await flush();
  assert.equal(a.saves.length, 1, "an unset 'KH-' code may repeat");
});
test('spec dialog stores category, supply type and maker; a later table edit keeps them; estimate of old products is unchanged', async () => {
  const a = harness(live().concat(post()));
  const project = {cat: 'dressroom', parts: [{id: 'p1', type: 'post', code: 'KH-PO01', h: 2300}]};
  const before = plain(a.estimate(project));
  a.catalogueSpecs(a.S.catalog.find(x => x.id === 'kh-po01'));
  const dlg = dialog(a), f = id => dlg.querySelectorAll('input, select').find(x => x.id === id);
  f('specCategory').onchange({target: {value: ' 기둥 '}}); f('specSupply').onchange({target: {value: 'buy'}}); f('specMaker').onchange({target: {value: '시험 제조사'}});
  await button(dlg, '제품 저장').onclick(); await flush();
  const s = a.saved('kh-po01'); assert.equal(s.category, '기둥'); assert.equal(s.supplyType, 'buy'); assert.equal(s.maker, '시험 제조사');
  a.renderProducts();
  const name = rowFor(a, 'kh-po01').querySelectorAll('input')[1]; name.value = '포스트 2300'; name.onchange({target: name}); await flush();
  assert.equal(a.saved('kh-po01').maker, '시험 제조사');
  const b = harness(live().concat(post()));
  assert.deepEqual(plain(b.estimate(project)), before);
});
test('review fix: a part toggle that fails to save goes back to its earlier state', async () => {
  const a = harness([post()]); a.renderProducts();
  a.Store.saveItem = () => Promise.reject({code: 'permission-denied'});
  const kitchen = rowFor(a, 'kh-po01').querySelectorAll('button').find(b => b.dataset.area === 'kitchen');
  kitchen.onclick(); assert.equal(kitchen['aria-pressed'], 'true');
  await flush(); await flush();
  assert.equal(kitchen['aria-pressed'], 'false');
});
test('review fix: the overlap alert for an m accessory says m, not 개', () => {
  const tape = {id: 'c-tape', code: 'T-TP01', name: '시험 마감 테이프', key: 'acc', spec: '', dim: 0, unit: 'M', price: 100, line: '공통'};
  const p = Object.assign(post(), {code: 'T-PO01', accessories: [{ref: 'c-tape', qtyPer: 1, per: 'm'}], model: null});
  const a = harness([p, tape]);
  a.S.cur = {id: 'p1', room: {w: 4000, d: 1800, h: 2700}, parts: [{id: 'A', type: 'post', x: 200, h: 2400, code: 'T-PO01'}], acc: [{ref: 'c-tape', qty: 1}]};
  a.renderEst();
  assert.match(a.node('estBody').textContent, /시험 마감 테이프 · 추가 부속과 직접 넣은 부속이 겹칩니다추가 부속 2\.4m \+ 직접 넣은 부속 1m\./);
});

// Live-site review fixes (web design team, main bb29cda)
const tagText = (root) => root.querySelectorAll('span').filter(s => /\bmisstag\b/.test(s.className)).map(s => s.textContent);
test('M2: table, card and 빠진 정보만 count missing information with the same rule', () => {
  const a = harness(live().concat(post())); a.renderProducts();
  const counts = {};
  for(const id of ['c1', 'c2', 'kh-ac02', 'kh-po01']) counts[id] = (tagText(rowFor(a, id))[0] || '빠진 정보 0').replace('빠진 정보 ', '');
  a.S.prod = 'cards'; a.renderProducts();
  for(const c of cards(a)){
    const m = /빠진 정보 (\d+)/.exec(c.querySelector('.pcmiss').textContent);
    assert.equal(m ? m[1] : '0', counts[c['data-id']], c['data-id']);
  }
  assert.deepEqual(counts, {c1: '3', c2: '3', 'kh-ac02': '0', 'kh-po01': '0'});
  assert.match(a.node('prodFind').textContent, /빠진 정보만 2/);
  const ac = cards(a).find(c => c['data-id'] === 'kh-ac02');
  assert.match(ac.textContent, /빠진 정보 없음/); assert.ok(ac.querySelectorAll('span').some(s => s.className === 'tag' && s.textContent === '예시'));
});
test('M1: tags sit under the product name and the last cell holds only the three buttons; the missing-info tag reads out on press', () => {
  const a = harness(live()); a.renderProducts();
  const tr = rowFor(a, 'c1'), tds = tr.querySelectorAll('td'), last = tds[tds.length - 1];
  assert.equal(last.className, 'rowacts');
  assert.deepEqual(last.querySelectorAll('button').map(b => b.textContent), ['사양·3D', '복사 등록', '삭제']);
  assert.equal(last.querySelectorAll('span').length, 0);
  const tag = tds[1].querySelectorAll('span').find(s => /misstag/.test(s.className));
  assert.equal(tag['aria-label'], '빠진 정보 3: 코드 확인 필요 · 이름 확인 필요 · 단가 확인 필요');
  tag.onclick(); assert.match(a.node('toast').textContent, /빠진 정보 3: 코드 확인 필요/);
});
test('R3: supply type shows 정하지 않음 · 자체 제작 · 외부 구매 and stores the same values', () => {
  const a = harness([post()]); a.catalogueSpecs(a.S.catalog[0]);
  const sel = dialog(a).querySelectorAll('select').find(s => s.id === 'specSupply');
  assert.deepEqual(sel.querySelectorAll('option').map(o => [o.value, o.textContent]), [['', '정하지 않음'], ['make', '자체 제작'], ['buy', '외부 구매']]);
});
