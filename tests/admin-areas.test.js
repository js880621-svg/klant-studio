'use strict';
// Stage 3 of the product-management work: which part of the showroom (Kitchen / Walk-In / Wardrobe, stored as kitchen / walkin / wardrobe) a product is used in.
// A product keeps one row and lists every part it is used in (areas); it is never copied per part.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {harness, flush, rowFor, rowIds, dialog, button, plain, without, read} = require('./support/admin-harness');
const cases = JSON.parse(read('tests/fixtures/klant-accessory-cases.json'));

// Data team cases KP01-KP08 (catalogue/quote data team, 2026-12-11), run against the real a_core.js.
function core(){
  const ctx = {console, Date, Math};
  vm.createContext(ctx);
  vm.runInContext(read('src/a_core.js').split('/* ───────── 이미지:')[0] + '\nglobalThis.api={S,inArea,visibleForProject,areasOf};})();', ctx);
  return ctx.api;
}
for(const c of cases.areaCases){
  test('data team case ' + c.id + ': ' + c.why, () => {
    const a = core();
    if(c.fn === 'inArea') assert.equal(a.inArea(plain(c.item), c.area), c.expected);
    else assert.equal(a.visibleForProject(plain(c.item), plain(c.project)), c.expected);
  });
}

test('areas that are not a list (bad data) count as 파트 미지정 instead of matching a tab', () => {
  const a = core();
  assert.equal(a.inArea({areas: 'kitchen'}, 'kitchen'), false);
  assert.equal(a.inArea({areas: 'kitchen'}, 'none'), true);
  assert.equal(a.inArea({areas: null}, 'all'), true);
});

// The three products on the live site today (2026-12-11): saved before areas existed, so none has an areas field.
const live = () => [
  {id: 'c-live1', code: 'KH-', name: '새 품목', key: 'acc', spec: '', dim: null, unit: 'M', price: null, line: '공통', source: '', constraints: {}},
  {id: 'c-live2', code: 'KH-', name: '새 제품', key: 'acc', spec: '', dim: null, unit: 'EA', price: null, line: '공통', source: '', constraints: {}},
  {id: 'kh-ac02', code: 'KH-AC02', name: '포스트 엔드캡', key: 'acc', spec: '', dim: 0, unit: 'EA', price: 2000, line: '공통', sample: true}
];
const post = () => ({id: 'c-post', code: 'T-PO01', name: '시험 포스트', key: 'post', spec: '시험 규격', dim: 2300, unit: 'M', price: 1000, line: '공통', areas: ['walkin', 'wardrobe'], brand: '시험 브랜드', constraints: {h: {min: 600, max: 2400}}});
const sink = () => ({id: 'c-sink', code: 'T-KS01', name: '시험 키친 선반', key: 'shelf-metal', spec: '', dim: 300, unit: 'M', price: 500, line: '공통', areas: ['kitchen'], constraints: {}});
const tabs = a => a.node('prodZones').querySelectorAll('button').map(b => [b.dataset.zone, b.textContent, b['aria-pressed']]);
const areaButtons = (a, id) => rowFor(a, id).querySelectorAll('button').filter(b => b.dataset.area);

test('products saved before areas existed all stay listed, under 전체 and 파트 미지정, with nothing changed', () => {
  const a = harness(live());
  a.renderProducts();
  assert.deepEqual(rowIds(a).sort(), ['c-live1', 'c-live2', 'kh-ac02']);
  assert.deepEqual(tabs(a), [['all', '전체3', 'true'], ['kitchen', 'Kitchen0', 'false'], ['walkin', 'Walk-In0', 'false'], ['wardrobe', 'Wardrobe0', 'false'], ['none', '파트 미지정 3개 보기', 'false']]);
  for(const id of ['c-live1', 'c-live2', 'kh-ac02']){
    assert.ok(!rowFor(a, id).querySelectorAll('span').some(s => s.className === 'tag' && s.textContent === '파트 미지정'), id + ': the table view shows 파트 미지정 by its three toggles, not a second tag');
    assert.deepEqual(areaButtons(a, id).map(b => b['aria-pressed']), ['false', 'false', 'false']);
  }
  a.S.prod = 'prices'; a.renderProducts();
  for(const id of ['c-live1', 'c-live2', 'kh-ac02']) assert.ok(rowFor(a, id).querySelectorAll('span').some(s => s.className === 'tag' && s.textContent === '파트 미지정'), id + ' is marked 파트 미지정 in the price list');
  a.S.prod = 'items'; a.renderProducts();
  assert.equal(a.saves.length, 0, 'just looking saves nothing');
  assert.deepEqual(a.S.catalog.map(x => without(x)).sort((x, y) => x.id.localeCompare(y.id)), live().sort((x, y) => x.id.localeCompare(y.id)));
});

test('a part tab lists only products with that part on; a product used in two parts is one row in both tabs', () => {
  const a = harness([post(), sink()].concat(live()));
  a.renderProducts();
  assert.deepEqual(tabs(a).map(t => t[1]), ['전체5', 'Kitchen1', 'Walk-In1', 'Wardrobe1', '파트 미지정 3개 보기']);
  const go = zone => { a.node('prodZones').querySelectorAll('button').find(b => b.dataset.zone === zone).onclick(); return rowIds(a); };
  assert.deepEqual(go('walkin'), ['c-post']);
  assert.deepEqual(go('wardrobe'), ['c-post']);
  assert.deepEqual(go('kitchen'), ['c-sink']);
  assert.deepEqual(go('none').sort(), ['c-live1', 'c-live2', 'kh-ac02']);
  assert.equal(tabs(a).filter(t => t[2] === 'true').map(t => t[0]).join(), 'none', 'while 파트 미지정 is shown no part tab is underlined');
  assert.deepEqual(go('none').length, 5, 'pressing 파트 미지정 again goes back to 전체');
  assert.equal(a.S.prod, 'items');
  a.S.prod = 'prices'; a.S.prodZone = 'walkin'; a.renderProducts();
  assert.deepEqual(rowIds(a), ['c-post'], 'the price table follows the same tab');
  assert.equal(rowFor(a, 'c-post').querySelectorAll('td')[2].textContent, 'Walk-In · Wardrobe', 'the price table shows the parts as text');
});

test('turning a part on in the table saves areas only and keeps every other field; the tab counts follow', async () => {
  const a = harness(live());
  a.renderProducts();
  const cap = () => areaButtons(a, 'kh-ac02');
  cap().find(b => b.dataset.area === 'walkin').onclick(); await flush();
  cap().find(b => b.dataset.area === 'wardrobe').onclick(); await flush();
  assert.equal(a.saves.length, 2);
  assert.deepEqual(a.saved('kh-ac02'), Object.assign(live()[2], {areas: ['walkin', 'wardrobe']}), 'only areas changed; sample stays as it was');
  assert.deepEqual(tabs(a).map(t => t[1]), ['전체3', 'Kitchen0', 'Walk-In1', 'Wardrobe1', '파트 미지정 2개 보기']);
});

test('two toggles in one row before the table redraws do not undo each other (focus stays in the table)', async () => {
  const a = harness(live());
  a.renderProducts();
  const buttons = areaButtons(a, 'kh-ac02');
  buttons[1].focus();                     // in a browser the pressed button keeps focus, so onCatalog() does not redraw the table
  buttons[1].onclick(); await flush();
  buttons[2].onclick(); await flush();
  assert.deepEqual(a.saved('kh-ac02').areas, ['walkin', 'wardrobe']);
  assert.deepEqual(buttons.map(b => b['aria-pressed']), ['false', 'true', 'true'], 'the buttons show what was saved');
  assert.deepEqual(tabs(a).map(t => t[1]).slice(2, 4), ['Walk-In1', 'Wardrobe1'], 'the counts are redrawn even though the table is not');
  // A later cell edit in the same, not yet redrawn row keeps the parts that were just saved.
  const name = rowFor(a, 'kh-ac02').querySelectorAll('input')[1];
  name.value = '포스트 엔드캡 A'; await name.onchange({target: name}); await flush();
  assert.deepEqual(a.saved('kh-ac02').areas, ['walkin', 'wardrobe']);
  assert.equal(a.saved('kh-ac02').name, '포스트 엔드캡 A');
});

test('turning off the part of the tab being viewed offers 되돌리기, which puts the part back', async () => {
  const a = harness([post()]);
  a.S.prodZone = 'wardrobe'; a.renderProducts();
  areaButtons(a, 'c-post').find(b => b.dataset.area === 'wardrobe').onclick(); await flush();
  assert.deepEqual(a.saved('c-post').areas, ['walkin']);
  assert.match(a.node('toast').textContent, /^Wardrobe에서 뺐습니다되돌리기$/);
  assert.deepEqual(rowIds(a), [], 'after the redraw the row has left the Wardrobe tab');
  button(a.node('toast'), '되돌리기').onclick(); await flush();
  assert.deepEqual(a.saved('c-post').areas, ['walkin', 'wardrobe']);
  assert.deepEqual(rowIds(a), ['c-post']);
  assert.deepEqual(without(a.saved('c-post'), 'areas'), without(post(), 'areas'));
});

test('제품 추가 starts with the part of the tab being viewed, and with no part from 전체', async () => {
  const a = harness(live());
  a.S.prodZone = 'kitchen'; a.addCatalogItem(); await flush();
  assert.deepEqual(a.saves[0].areas, ['kitchen']);
  assert.equal('sample' in a.saves[0], false);
  a.S.prodZone = 'all'; a.addCatalogItem(); await flush();
  assert.deepEqual(a.saves[1].areas, []);
  a.S.prodZone = 'walkin'; a.renderProducts();
  assert.deepEqual(rowIds(a), [], 'only the kitchen one is new in Kitchen');
  a.S.prodZone = 'kitchen'; a.renderProducts();
  assert.equal(rowIds(a).length, 1);
});

test('an empty part tab explains how to add or reuse a product and offers 제품 추가 and 전체 보기', async () => {
  const a = harness(live());
  a.S.prodZone = 'kitchen'; a.renderProducts();
  const text = a.node('prodEmpty').textContent;
  assert.match(text, /Kitchen에 쓰는 제품이 아직 없습니다/);
  assert.match(text, /새 제품은 '제품 추가'로 만들면 쓰는 파트의 Kitchen 칸이 켜진 채로 시작합니다\. 이미 등록한 제품을 Kitchen에도 쓰려면 전체 탭에서 그 제품의 쓰는 파트에서 Kitchen 칸을 켜세요\. 복사할 필요는 없습니다\./);
  button(a.node('prodEmpty'), '전체 보기').onclick();
  assert.equal(a.S.prodZone, 'all'); assert.equal(rowIds(a).length, 3);
  a.S.prodZone = 'kitchen'; a.renderProducts();
  button(a.node('prodEmpty'), '제품 추가').onclick(); await flush();
  assert.deepEqual(a.saves[0].areas, ['kitchen']);
  const viewer = harness(live(), false); viewer.S.prodZone = 'walkin'; viewer.renderProducts();
  assert.equal(button(viewer.node('prodEmpty'), '제품 추가'), undefined, 'a worker cannot add products');
  assert.match(viewer.node('prodEmpty').textContent, /관리자가 제품의 쓰는 파트에서 Walk-In 칸을 켜면 여기에 보입니다/);
  const wardrobe = harness(live()); wardrobe.S.prodZone = 'wardrobe'; wardrobe.renderProducts();
  assert.match(wardrobe.node('prodEmpty').textContent, /Wardrobe에 쓰는 제품이 아직 없습니다.*Wardrobe 칸이 켜진 채로 시작합니다\. .*Wardrobe 칸을 켜세요/, 'English part names need no Korean particle');
});

test('a worker sees the parts as text, without toggles', () => {
  const a = harness([post()].concat(live()), false);
  a.renderProducts();
  assert.equal(areaButtons(a, 'c-post').length, 0);
  assert.equal(rowFor(a, 'c-post').querySelectorAll('td')[3].textContent, 'Walk-In · Wardrobe');
  assert.equal(rowFor(a, 'kh-ac02').querySelectorAll('td')[3].textContent, '파트 미지정');
});

test('the specification dialog has 쓰는 파트 toggles that are saved with the product', async () => {
  const a = harness(live());
  a.catalogueSpecs(a.S.catalog.find(x => x.id === 'kh-ac02'));
  const group = dialog(a).querySelector('#specAreas');
  assert.ok(group, 'the dialog has a 쓰는 파트 group');
  assert.match(dialog(a).textContent, /포스트처럼 여러 파트에 쓰는 제품은 복사하지 말고 해당 파트를 모두 켜세요\. 하나도 켜지 않으면 모든 파트의 설계 화면에 보입니다\./);
  const pick = area => group.querySelectorAll('button').find(b => b.dataset.area === area);
  pick('wardrobe').onclick(); pick('walkin').onclick(); pick('kitchen').onclick(); pick('kitchen').onclick();
  assert.deepEqual(group.querySelectorAll('button').map(b => b['aria-pressed']), ['false', 'true', 'true']);
  assert.equal(a.saves.length, 0, 'nothing is saved until 제품 저장');
  await button(dialog(a), '제품 저장').onclick(); await flush();
  assert.deepEqual(a.saved('kh-ac02').areas, ['walkin', 'wardrobe'], 'stored in the fixed order kitchen, walkin, wardrobe');
  assert.equal(a.saved('kh-ac02').sample, false);
  assert.equal(a.saved('kh-ac02').price, 2000);
});

test('the specification dialog keeps parts it does not know and an untouched product without areas gets none', async () => {
  const a = harness([Object.assign(post(), {areas: ['walkin', 'garage']}), live()[0]]);
  a.catalogueSpecs(a.S.catalog.find(x => x.id === 'c-post'));
  await button(dialog(a), '제품 저장').onclick(); await flush();
  assert.deepEqual(a.saved('c-post').areas, ['walkin', 'garage'], 'a value this screen does not know is not dropped');
  a.catalogueSpecs(a.S.catalog.find(x => x.id === 'c-post'));
  dialog(a).querySelector('#specAreas').querySelectorAll('button').find(b => b.dataset.area === 'kitchen').onclick();
  await button(dialog(a), '제품 저장').onclick(); await flush();
  assert.deepEqual(a.saved('c-post').areas, ['kitchen', 'walkin', 'garage'], 'turning a part on keeps the unknown value too');
  a.renderProducts();
  rowFor(a, 'c-post').querySelectorAll('button').find(b => b.dataset.area === 'walkin').onclick(); await flush();
  assert.deepEqual(a.saved('c-post').areas, ['kitchen', 'garage'], 'the table toggle keeps it as well');
  a.catalogueSpecs(a.S.catalog.find(x => x.id === 'c-live1'));
  await button(dialog(a), '제품 저장').onclick(); await flush();
  assert.equal('areas' in a.saved('c-live1'), false, 'opening and saving does not add an empty areas field');
});

test('part names are shown in English (Kitchen · Walk-In · Wardrobe) while the stored values stay kitchen / walkin / wardrobe', async () => {
  const a = harness(live());
  assert.deepEqual(Object.assign({}, a.AREAS), {kitchen: 'Kitchen', walkin: 'Walk-In', wardrobe: 'Wardrobe'});
  a.renderProducts();
  assert.deepEqual(areaButtons(a, 'kh-ac02').map(b => b.textContent), ['Kitchen', 'Walk-In', 'Wardrobe']);
  areaButtons(a, 'kh-ac02')[1].onclick(); await flush();
  assert.deepEqual(a.saved('kh-ac02').areas, ['walkin']);
  a.catalogueSpecs(a.S.catalog.find(x => x.id === 'kh-ac02'));
  assert.deepEqual(dialog(a).querySelector('#specAreas').querySelectorAll('button').map(b => b.textContent), ['Kitchen', 'Walk-In', 'Wardrobe']);
  for(const zone of ['kitchen', 'walkin', 'wardrobe']){ a.S.prodZone = zone; a.renderProducts(); }
  const shown = [a.node('prodZones'), a.node('prodTable'), a.node('prodEmpty'), dialog(a)].map(n => n.textContent).join(' ');
  assert.doesNotMatch(shown, /키친|워크인|워드로브/);
  assert.match(a.node('prodZones').textContent, /^전체/);
});
