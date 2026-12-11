'use strict';
// Stage 4 of the product-management work: accessories that always come with a product (예: 포스트 1개당 엔드캡 2개).
// They are linked in the specification dialog, summarised read-only in the tables and added to the quote automatically.
const test = require('node:test');
const assert = require('node:assert/strict');
const {harness, flush, rowFor, dialog, button, plain, without} = require('./support/admin-harness');

// Test furniture rows only; prices are test values, not KLANT prices.
const post = () => ({id: 'c-post', code: 'T-PO01', name: '시험 포스트', key: 'post', spec: '', dim: 2400, unit: 'M', price: 100, line: '공통', areas: ['walkin', 'wardrobe'], brand: '시험', constraints: {}});
const cap = () => ({id: 'kh-ac02', code: 'KH-AC02', name: '포스트 엔드캡', key: 'acc', spec: '', dim: 0, unit: 'EA', price: 2000, line: '공통'});
const bracket = () => ({id: 'c-brk', code: 'T-BR01', name: '시험 브래킷', key: 'acc', spec: '', dim: 0, unit: 'EA', price: null, line: '공통'});
const clip = () => ({id: 'c-clip', code: 'T-CL01', name: '시험 클립', key: 'acc', spec: '', dim: 0, unit: 'EA', price: 300, line: '공통'});
const shelf = () => ({id: 'c-shelf', code: 'T-SW40', name: '시험 목재 선반', key: 'shelf-wood', spec: '', dim: 400, unit: 'M', price: 1000, line: '공통', constraints: {}});
const section = a => dialog(a).querySelector('#specAcc');
const open = (a, id) => { a.catalogueSpecs(a.S.catalog.find(x => x.id === id)); return section(a); };
const save = async a => { await button(dialog(a), '제품 저장').onclick(); await flush(); };
const options = a => section(a).querySelectorAll('li').map(li => [li.id, li['aria-disabled'] || '', li['aria-selected'] || '']);
const qtyInputs = a => section(a).querySelectorAll('input').filter(x => x.type === 'number');
const setQty = async (a, i, v) => { const f = qtyInputs(a)[i]; f.value = String(v); f.onchange({target: f}); await flush(); };
const key = (k, extra) => Object.assign({key: k, preventDefault(){}, stopPropagation(){ this.stopped = true; }}, extra);

test('the tables show a read-only accessory summary; a product without accessories shows a dash', () => {
  const a = harness([Object.assign(post(), {accessories: [{ref: 'kh-ac02', qtyPer: 2}, {ref: 'gone', qtyPer: 1}]}), Object.assign(shelf(), {accessories: [{ref: 'c-clip', qtyPer: 3, per: 'm'}]}), cap(), clip()]);
  a.renderProducts();
  const last = id => { const cells = rowFor(a, id).querySelectorAll('td'); return cells[cells.length - 2]; };
  assert.equal(last('c-post').textContent, '포스트 엔드캡 ×2 · 삭제된 제품 ×1');
  assert.equal(last('c-shelf').textContent, '시험 클립 ×3/m');
  assert.equal(last('kh-ac02').textContent, '—');
  assert.equal(last('c-post').querySelectorAll('input, select, button').length, 0, 'not editable in the table');
  a.S.prod = 'prices'; a.renderProducts();
  assert.equal(last('c-post').textContent, '포스트 엔드캡 ×2 · 삭제된 제품 ×1', 'the price table shows the same summary');
  assert.match(a.node('prodTable').querySelector('thead').textContent, /추가 부속 \(제품 1개당\)/);
});

test('linking an accessory: the picker lists accessory products only, never the product itself, and marks those already linked', async () => {
  const a = harness([post(), cap(), bracket(), clip(), shelf(), Object.assign(cap(), {id: 'c-self', code: 'T-AC99', name: '자기 부속', accessories: [{ref: 'kh-ac02', qtyPer: 1}]})]);
  open(a, 'c-self');
  assert.match(section(a).textContent, /자기 부속 1개를 놓을 때 함께 견적에 들어갈 제품/);
  button(section(a), '+ 부속 연결').onclick();
  assert.deepEqual(options(a).map(o => o[0]).sort(), ['accOpt_c-brk', 'accOpt_c-clip', 'accOpt_kh-ac02'], 'only acc products, without itself (c-self), posts or shelves');
  assert.deepEqual(options(a).find(o => o[0] === 'accOpt_kh-ac02').slice(1), ['true', 'false'], 'already linked: disabled');
  assert.match(section(a).textContent, /이미 연결됨/);
  const search = section(a).querySelector('#accSearch');
  search.value = '브래킷'; search.oninput({target: search});
  assert.deepEqual(options(a).map(o => o[0]), ['accOpt_c-brk']);
  const esc = key('Escape'); section(a).querySelector('#accSearch').onkeydown(esc);
  assert.equal(esc.stopped, true, 'Escape closes the list without closing the dialog');
  assert.equal(section(a).querySelector('#accPick'), null);
});

test('a new link starts at 1 per product with 마감 따라감 on, and is saved with the product on 제품 저장 only', async () => {
  const a = harness([post(), cap(), bracket()]);
  open(a, 'c-post');
  assert.match(section(a).textContent, /연결한 부속이 없습니다\. 시험 포스트 1개에 엔드캡·브래킷이 늘 따라붙으면 여기에 연결하세요\./);
  button(section(a), '+ 부속 연결').onclick();
  const s = section(a).querySelector('#accSearch');
  s.onkeydown(key('ArrowDown'));                                           // list order: KH-AC02, T-BR01
  assert.equal(section(a).querySelector('#accSearch')['aria-activedescendant'], 'accOpt_c-brk');
  section(a).querySelector('#accSearch').onkeydown(key('ArrowUp'));
  section(a).querySelector('#accSearch').onkeydown(key('Enter'));
  assert.equal(section(a).querySelector('#accPick'), null, 'the list closes after picking');
  await setQty(a, 0, 2);
  button(section(a), '+ 부속 연결').onclick();
  section(a).querySelector('#accSearch').onkeydown(key('Enter'));
  await setQty(a, 1, 4);
  assert.equal(a.saves.length, 0);
  await save(a);
  assert.deepEqual(a.saved('c-post').accessories, [{ref: 'kh-ac02', qtyPer: 2, inheritFinish: true}, {ref: 'c-brk', qtyPer: 4, inheritFinish: true}]);
  assert.deepEqual(without(a.saved('c-post'), 'accessories', 'sample'), post(), 'every other field is kept');
});

test('the preview shows what 3 placed products add to the quote, and an unpriced accessory needs a price', async () => {
  const a = harness([Object.assign(post(), {accessories: [{ref: 'kh-ac02', qtyPer: 2}, {ref: 'c-brk', qtyPer: 4}]}), cap(), bracket()]);
  open(a, 'c-post');
  const rows = section(a).querySelector('table').querySelectorAll('tr').map(tr => tr.querySelectorAll('td').map(td => td.textContent).join('|')).filter(Boolean);
  assert.deepEqual(rows, ['T-PO01 시험 포스트|3개 (길이 합계로 m 계산)|배치', 'KH-AC02 포스트 엔드캡|6개|추가 부속', 'T-BR01 시험 브래킷|12개|추가 부속 · 단가 확인 필요']);
  assert.match(section(a).textContent, /견적에 이렇게 들어갑니다 · 시험 포스트 3개를 놓았을 때/);
  assert.match(section(a).textContent, /수량은 시험 포스트 길이와 상관없이 놓은 개수 × 제품 1개당 수량입니다\./);
  assert.match(section(a).textContent, /추가 부속은 저장된 프로젝트 견적에 바로 반영됩니다\(발행한 제안은 그대로\)\./);
  // The same numbers come out of the real quote.
  a.S.catalog = a.S.catalog.slice();
  const e = a.estimate({room: {w: 4000, d: 1800, h: 2700}, parts: ['A', 'B', 'C'].map((id, i) => ({id, type: 'post', x: 200 + i * 900, h: 2400, code: 'T-PO01', finish: 'titanium'})), acc: []});
  assert.deepEqual(plain(e.lines).map(L => [L.item.id, Math.round(L.qty * 1e6) / 1e6, L.amount]), [['c-post', 7.2, 720], ['kh-ac02', 6, 12000], ['c-brk', 12, null]]);
});

test('quantities: zero, a fraction of an each-unit accessory and more than 2 decimals block 제품 저장 and focus the field', async () => {
  const a = harness([Object.assign(post(), {accessories: [{ref: 'kh-ac02', qtyPer: 2}]}), cap()]);
  open(a, 'c-post');
  for(const [v, msg] of [[0, /수량은 0보다 커야 합니다/], [1.5, /개 단위 부속은 정수로 넣으세요/], ['', /수량은 0보다 커야 합니다/]]){
    await setQty(a, 0, v);
    const f = qtyInputs(a)[0];
    assert.equal(f['aria-invalid'], 'true');
    await save(a);
    assert.equal(a.saves.length, 0, 'not saved for ' + v);
    assert.match(dialog(a).textContent, msg);
    assert.equal(a.document.activeElement, qtyInputs(a)[0], 'focus moves to the wrong field');
  }
  await setQty(a, 0, 3);
  assert.equal(qtyInputs(a)[0]['aria-invalid'], 'false');
  await save(a);
  assert.deepEqual(a.saved('c-post').accessories, [{ref: 'kh-ac02', qtyPer: 3}]);
});

test('per metre: only a length (m) product offers 제품 1m당, which takes 0.01 steps and is counted per product', async () => {
  const a = harness([shelf(), clip(), Object.assign(cap(), {id: 'c-each', code: 'T-EA01', name: '개당 제품', key: 'acc', accessories: []})]);
  open(a, 'c-shelf');
  button(section(a), '+ 부속 연결').onclick();
  section(a).querySelector('#accSearch').value = 'T-CL01'; section(a).querySelector('#accSearch').oninput({target: {value: 'T-CL01'}});
  section(a).querySelector('#accSearch').onkeydown(key('Enter'));
  const per = section(a).querySelector('select');
  assert.ok(per, 'a length product shows the 개당/m당 choice');
  per.onchange({target: {value: 'm'}});
  await setQty(a, 0, 6.25);
  assert.equal(qtyInputs(a)[0]['aria-invalid'], 'false', 'per metre an each-unit accessory may be 6.25 per m');
  await setQty(a, 0, 6.255);
  await save(a); assert.equal(a.saves.length, 0);
  assert.match(dialog(a).textContent, /수량은 0\.01 단위까지 넣을 수 있습니다/);
  await setQty(a, 0, 3);
  assert.match(section(a).textContent, /m당 부속은 제품 길이 1m마다 셉니다\(기본 치수 400mm로 계산한 예\)\./);
  await save(a);
  assert.deepEqual(a.saved('c-shelf').accessories, [{ref: 'c-clip', qtyPer: 3, inheritFinish: true, per: 'm'}]);
  open(a, 'c-each');
  button(section(a), '+ 부속 연결').onclick();
  section(a).querySelector('#accSearch').onkeydown(key('Enter'));
  assert.equal(section(a).querySelector('select'), null, 'an each-unit product has no 개당/m당 choice');
});

test('a deleted accessory shows as 삭제된 제품, blocks 제품 저장 until removed with ×', async () => {
  const a = harness([Object.assign(post(), {accessories: [{ref: 'gone', qtyPer: 2}, {ref: 'kh-ac02', qtyPer: 2}]}), cap()]);
  open(a, 'c-post');
  assert.match(section(a).textContent, /삭제된 제품gone · Products에서 지워졌습니다/);
  assert.match(section(a).textContent, /연결한 부속이 삭제되었습니다\. 견적에는 미확정으로 남습니다\. ×로 빼세요\./);
  await save(a);
  assert.equal(a.saves.length, 0);
  button(section(a), '×').onclick();
  await save(a);
  assert.deepEqual(a.saved('c-post').accessories, [{ref: 'kh-ac02', qtyPer: 2}]);
});

test('stored links keep their own settings; a product nobody touched gets no accessories field', async () => {
  const a = harness([Object.assign(post(), {accessories: [{ref: 'kh-ac02', qtyPer: 2}]}), cap(), shelf()]);
  open(a, 'c-post');
  const box = section(a).querySelectorAll('input').find(x => x.type === 'checkbox');
  assert.equal(!!box.checked, false, '마감 따라감 is off when the data does not have it');
  await save(a);
  assert.deepEqual(a.saved('c-post').accessories, [{ref: 'kh-ac02', qtyPer: 2}], 'saving unchanged does not add inheritFinish');
  open(a, 'c-shelf'); await save(a);
  assert.equal('accessories' in a.saved('c-shelf'), false);
});

test('a link to the product itself, stored by other means, is shown as an error and blocks saving', async () => {
  const a = harness([Object.assign(cap(), {accessories: [{ref: 'kh-ac02', qtyPer: 1}]})]);
  open(a, 'kh-ac02');
  assert.match(section(a).textContent, /자기 자신을 부속으로 연결할 수 없습니다\./);
  await save(a);
  assert.equal(a.saves.length, 0);
  assert.match(dialog(a).textContent, /추가 부속: 자기 자신을 부속으로 연결할 수 없습니다\./);
});

test('deleting a product that other products use as an accessory names them before the second press', async () => {
  const a = harness([Object.assign(post(), {accessories: [{ref: 'kh-ac02', qtyPer: 2}]}), Object.assign(shelf(), {accessories: [{ref: 'kh-ac02', qtyPer: 1}]}), cap(), clip()]);
  a.renderProducts();
  const del = button(rowFor(a, 'kh-ac02'), '삭제');
  assert.match(del.title, /^이 제품을 부속으로 쓰는 제품 2개: (시험 포스트, 시험 목재 선반|시험 목재 선반, 시험 포스트)\. 지우면 그 제품이 들어간 견적에 부속이 미확정으로 남습니다\./);
  del.onclick();
  assert.equal(a.node('toast').textContent, del.title, 'the first press shows the same warning');
  assert.ok(a.saved('kh-ac02'), 'not deleted yet');
  del.onclick(); await flush();
  assert.equal(a.saved('kh-ac02'), undefined);
  assert.equal(button(rowFor(a, 'c-clip'), '삭제').title, undefined, 'an unused product has no warning');
});

test('the quote shows automatic accessories, 자동 N + 직접 M, and an overlap notice; only manual quantities get +/−', () => {
  const a = harness([Object.assign(post(), {accessories: [{ref: 'kh-ac02', qtyPer: 2}, {ref: 'c-clip', qtyPer: 1}]}), cap(), clip()]);
  a.S.cur = {id: 'p1', room: {w: 4000, d: 1800, h: 2700}, parts: ['A', 'B', 'C'].map((id, i) => ({id, type: 'post', x: 200 + i * 900, h: 2400, code: 'T-PO01', finish: 'titanium'})), acc: [{ref: 'kh-ac02', qty: 2}]};
  a.renderEst();
  const body = a.node('estBody'), text = body.textContent;
  assert.match(text, /포스트 엔드캡 · 추가 부속과 직접 넣은 부속이 겹칩니다추가 부속 6개 \+ 직접 넣은 부속 2개\. 예전 방식으로 직접 넣은 부속이면 직접 넣은 쪽을 빼세요\./);
  const lines = body.querySelectorAll('.line');
  const capLine = lines.find(l => /포스트 엔드캡/.test(l.textContent)), clipLine = lines.find(l => /시험 클립/.test(l.textContent));
  assert.match(capLine.textContent, /8 EA \(자동 6 \+ 직접 2\) × 2,000원/);
  assert.match(clipLine.textContent, /3 EA \(추가 부속 자동 3\) × 300원/);
  assert.equal(capLine.querySelectorAll('button').length, 2, 'the line with a manual quantity keeps +/−');
  assert.equal(clipLine.querySelectorAll('button').length, 0, 'an automatic-only line has no +/−');
  assert.equal(a.node('totalWon').textContent, '17,620원', '720 + 8 × 2,000 + 3 × 300');
});

test('a 마감 따라감 accessory line is separate from the manual one and has no +/−, and the overlap is still announced', () => {
  const a = harness([Object.assign(post(), {accessories: [{ref: 'kh-ac02', qtyPer: 2, inheritFinish: true}]}), cap()]);
  a.S.cur = {id: 'p1', room: {w: 4000, d: 1800, h: 2700}, parts: [{id: 'A', type: 'post', x: 200, h: 2400, code: 'T-PO01', finish: 'titanium'}], acc: [{ref: 'kh-ac02', qty: 1}]};
  a.renderEst();
  const lines = a.node('estBody').querySelectorAll('.line').filter(l => /포스트 엔드캡/.test(l.textContent));
  assert.equal(lines.length, 2);
  const auto = lines.find(l => /티타늄그레이/.test(l.textContent)), manual = lines.find(l => l !== auto);
  assert.match(auto.textContent, /2 EA \(추가 부속 자동 2\)/);
  assert.equal(auto.querySelectorAll('button').length, 0);
  assert.equal(manual.querySelectorAll('button').length, 2);
  assert.match(a.node('estBody').textContent, /포스트 엔드캡 · 추가 부속과 직접 넣은 부속이 겹칩니다추가 부속 2개 \+ 직접 넣은 부속 1개/, 'the same accessory on separate finish rows is still an overlap');
});
