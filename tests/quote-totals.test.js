'use strict';
// 견적 합계 단계(소계 → 할인 → 공급가 → 부가세 → 합계), 2026-12-15 사장 결정.
// 사례 C01-C16은 카탈로그·견적데이터팀 사례(tests/fixtures/klant-quote-totals-cases.json, 시험용 가공 단가).
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/a_core.js'), 'utf8').split('/* ───────── 이미지:')[0];
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/klant-quote-totals-cases.json'), 'utf8'));
function app(){
  const ctx = {console, Date, Math};
  vm.createContext(ctx);
  vm.runInContext(source + '\nglobalThis.api={S,estimate,quoteSummary};})();', ctx);
  return ctx.api;
}
const plain = o => JSON.parse(JSON.stringify(o));
// 사례의 줄을 카탈로그 품목 + 직접 넣은 부속(p.acc)으로 만든다. M 단위는 qty = 길이mm / 1000
function build(c){
  const catalog = [], acc = [];
  c.input.lines.forEach((l, i) => {
    const id = 'c' + i;
    catalog.push({id, code: l.code + '-' + i, name: l.code, key: 'acc', unit: l.unit, price: l.price, line: '공통', constraints: {}});
    acc.push({id: 'a' + i, ref: id, qty: l.unit === 'M' ? l.lengthMm / 1000 : l.qty});
  });
  return {catalog, project: Object.assign({parts: [], acc}, plain(c.input.project))};
}
const SUMMARY_KEYS = ['subtotal', 'discount', 'supply', 'vat', 'grand', 'provisional', 'errors'];

for(const c of cases.cases){
  test('data team case ' + c.id + ': ' + c.title, () => {
    const a = app(), {catalog, project} = build(c); a.S.catalog = catalog;
    const before = JSON.stringify(project), e = plain(a.estimate(project)), x = c.expected;
    assert.equal(JSON.stringify(project), before, 'estimate() does not change the project');
    assert.deepEqual(e.lines.map(l => l.amount), x.lineAmounts, 'line amounts');
    assert.equal(e.unresolved.length, x.unresolvedCount, 'unresolved count');
    assert.equal(e.isComplete, x.isComplete, 'isComplete');
    assert.equal(e.total, x.summary.subtotal, 'total stays the confirmed subtotal');
    for(const k of SUMMARY_KEYS) assert.deepEqual(e.summary[k], x.summary[k], 'summary.' + k);
    const s = e.summary;
    assert.equal(s.supply, s.subtotal - s.discount, 'supply = subtotal - discount');
    assert.equal(s.grand, s.supply + s.vat, 'grand = supply + vat');
  });
}

test('without terms the summary equals the old total (existing projects unchanged)', () => {
  const a = app();
  for(const terms of [undefined, null, {}, {discountRate: '', discountAmount: null, vatRate: undefined}, 'junk']){
    const s = plain(a.quoteSummary(373200, terms, true));
    assert.deepEqual(s, {subtotal: 373200, discount: 0, discountMode: null, discountRate: 0, supply: 373200, vatRate: 0, vat: 0, grand: 373200, provisional: false, errors: []});
  }
});

test('bad inputs are reported and treated safely', () => {
  const a = app();
  let s = plain(a.quoteSummary(10000, {discountRate: 150}, true));
  assert.equal(s.discount, 10000); assert.deepEqual(s.errors, ['discountRate']);
  s = plain(a.quoteSummary(10000, {discountRate: 'abc', vatRate: -1}, true));
  assert.equal(s.discount, 0); assert.equal(s.vat, 0); assert.deepEqual(s.errors, ['discountRate', 'vatRate']);
  s = plain(a.quoteSummary(10000, {discountAmount: -500}, true));
  assert.equal(s.discount, 0); assert.deepEqual(s.errors, ['discountAmount']);
  s = plain(a.quoteSummary(10000, {discountRate: '10', vatRate: '10'}, true));
  assert.equal(s.discount, 1000); assert.equal(s.vat, 900); assert.equal(s.grand, 9900); assert.deepEqual(s.errors, []);
});

test('VAT rate above 100% is capped at 100% and reported, like the discount rate', () => {
  const a = app(), s = plain(a.quoteSummary(10000, {vatRate: 1000}, true));
  assert.equal(s.vatRate, 100); assert.equal(s.vat, 10000); assert.equal(s.grand, 20000); assert.deepEqual(s.errors, ['vatRate']);
});

test('integer rounding: discount rounds half up, VAT is truncated, at large amounts too', () => {
  const a = app();
  // 0.1% 단위·큰 금액에서도 정수 식과 같은지 무작위 대조
  let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for(let i = 0; i < 2000; i++){
    const sub = rnd(2000000000), rateBp = rnd(10001), vatBp = rnd(2001);
    const s = a.quoteSummary(sub, {discountRate: rateBp / 100, vatRate: vatBp / 100}, true);
    const d = Number((BigInt(sub) * BigInt(rateBp) * 2n + 10000n) / 20000n);
    const supply = sub - Math.min(d, sub), vat = Number(BigInt(supply) * BigInt(vatBp) / 10000n);
    assert.equal(s.discount, Math.min(d, sub), 'discount ' + sub + ' @' + rateBp);
    assert.equal(s.vat, vat, 'vat ' + supply + ' @' + vatBp);
  }
});

// 견적 패널: 실제 renderEst()(c_ui.js)를 화면 대역으로 돌린다. 필드가 없으면 예전 표시 그대로.
test('the quote panel shows the steps only when terms exist; the label says provisional when items are unresolved', () => {
  const {harness} = require('./support/admin-harness');
  const item = {id: 'c-shelf', code: 'T-SH01', name: '시험 선반', key: 'acc', unit: 'EA', price: 10005, line: '공통', constraints: {}, sample: true};
  const a = harness([item]);
  for(const id of ['quoteTerms', 'discModeRate', 'discModeAmt', 'discUnit', 'discValue', 'vatRateIn', 'termsNote', 'totalLabel', 'stageQuoteLabel']){ const e = a.document.createElement(id === 'discValue' || id === 'vatRateIn' ? 'input' : 'span'); e.id = id; a.document.body.append(e); }
  a.S.cur = {id: 'p1', room: {w: 3000, d: 1800, h: 2400}, parts: [], acc: [{ref: 'c-shelf', qty: 1}]};
  a.renderEst();
  assert.equal(a.node('totalWon').textContent, '10,005원'); assert.equal(a.node('totalLabel').textContent, '확정 단가 소계');
  assert.equal(a.node('estBody').querySelectorAll('.qsum').length, 0, 'no step block without terms');
  assert.equal(a.node('discValue').value, ''); assert.equal(a.node('vatRateIn').value, '', 'VAT rate starts empty');
  a.S.cur.terms = {discountRate: 5, discountAmount: 0, vatRate: 10};
  a.renderEst();
  const block = a.node('estBody').querySelector('.qsum').textContent;
  assert.equal(block, '확정 소계10,005원할인 5%−500원공급가9,505원부가세 10%950원합계10,455원');
  assert.equal(a.node('totalWon').textContent, '10,455원'); assert.equal(a.node('totalLabel').textContent, '합계');
  assert.equal(a.node('discValue').value, '5'); assert.equal(a.node('vatRateIn').value, '10');
  a.S.cur.acc.push({ref: 'missing', qty: 1});
  a.renderEst();
  assert.equal(a.node('totalLabel').textContent, '확정 합계(잠정)');
  assert.match(a.node('estBody').querySelector('.qsum').textContent, /미확정 1건은 합계에 포함되지 않았습니다/);
  a.S.cur.terms = {discountRate: 10, discountAmount: 300, vatRate: 0};
  a.renderEst();
  assert.equal(a.node('discUnit').textContent, '원', 'a stored amount switches the field to amount');
  assert.match(a.node('termsNote').textContent, /금액을 적용했습니다/);
});

// 후속 묶음 1(웹디자인팀 명세 1-1·1-2·1-3, 개발3팀 PR #26 R3·R4·R5): 견적 조건 입력칸의 실제 commitTerms·termsWire를 화면 대역으로 돌린다.
function termsPanel(){
  const {harness} = require('./support/admin-harness');
  const item = {id: 'c-shelf', code: 'T-SH01', name: '시험 선반', key: 'acc', unit: 'EA', price: 100000, line: '공통', constraints: {}};
  const a = harness([item]);
  for(const id of ['quoteTerms', 'discModeRate', 'discModeAmt', 'discUnit', 'discValue', 'vatRateIn', 'termsNote', 'termsHint', 'totalLabel', 'stageQuoteLabel']){ const e = a.document.createElement(id === 'discValue' || id === 'vatRateIn' ? 'input' : 'span'); e.id = id; a.document.body.append(e); }
  a.S.cur = {id: 'p1', room: {w: 3000, d: 1800, h: 2400}, parts: [], acc: [{ref: 'c-shelf', qty: 1}]};
  let saves = 0; a.context.changed = () => { saves++; a.renderEst(); };
  a.termsWire(); a.renderEst();
  const type = (id, v) => { a.node(id).value = v; a.node(id).onchange(); };
  const click = id => a.node(id).onclick();
  return {a, type, click, saves: () => saves, total: () => a.node('totalWon').textContent, note: () => a.node('termsNote').textContent, hint: () => a.node('termsHint').textContent};
}

test('rates take two decimal places at most: 12.345 is refused and the field goes back to the saved value (spec 1-1)', () => {
  const t = termsPanel();
  t.type('discValue', '12.5');
  assert.deepEqual(plain(t.a.S.cur.terms), {discountRate: 12.5, discountAmount: 0, vatRate: 0});
  assert.equal(t.a.node('discValue').value, '12.5'); assert.equal(t.total(), '87,500원');
  t.type('discValue', '12.345');
  assert.equal(t.a.S.cur.terms.discountRate, 12.5, 'not saved');
  assert.equal(t.note(), '율은 소수 둘째 자리까지 입력하세요. 합계는 이전 값입니다.');
  assert.equal(t.a.node('discValue').value, '12.5', 'field shows the previous value again');
  assert.equal(t.a.node('discValue')['aria-invalid'], 'true');
  for(const bad of ['1.005', '0.001']){ t.type('discValue', bad); assert.equal(t.a.S.cur.terms.discountRate, 12.5, bad); }
  t.type('discValue', '12.35'); assert.equal(t.a.S.cur.terms.discountRate, 12.35); assert.equal(t.note(), ''); assert.equal(t.a.node('discValue')['aria-invalid'], undefined);
  t.type('vatRateIn', '10.125'); assert.equal(t.a.S.cur.terms.vatRate, 0, 'VAT rate follows the same rule'); assert.equal(t.a.node('vatRateIn').value, '');
  t.type('vatRateIn', '10'); assert.equal(t.a.S.cur.terms.vatRate, 10);
  assert.match(t.a.node('estBody').querySelector('.qsum').textContent, /할인 12\.35%/);
});

test('an old saved rate with three decimals is shown as the rate used, and is not rewritten by other edits', () => {
  const t = termsPanel();
  t.a.S.cur.terms = {discountRate: 12.345, discountAmount: 0, vatRate: 0}; t.a.renderEst();
  const used = t.a.estimate(t.a.S.cur).summary.discountRate;
  assert.equal(t.a.node('discValue').value, String(used), 'field = the rate in the step line');
  t.type('vatRateIn', '10');
  assert.equal(t.a.S.cur.terms.discountRate, 12.345, 'saved value untouched');
  assert.equal(t.a.S.cur.terms.vatRate, 10);
});

test('switching rate/amount only changes the view; the saved discount stays until a new value is entered (spec 1-2)', () => {
  const t = termsPanel();
  t.type('discValue', '10'); const n = t.saves(); assert.equal(t.total(), '90,000원');
  t.click('discModeAmt');
  assert.equal(t.saves(), n, 'no save on switch'); assert.deepEqual(plain(t.a.S.cur.terms), {discountRate: 10, discountAmount: 0, vatRate: 0});
  assert.equal(t.total(), '90,000원'); assert.equal(t.a.node('discValue').value, ''); assert.equal(t.a.node('discUnit').textContent, '원');
  assert.equal(t.hint(), '지금은 할인 율 10%가 적용 중입니다. 금액을 입력하면 율 대신 적용됩니다.');
  t.type('vatRateIn', '10');
  assert.deepEqual(plain(t.a.S.cur.terms), {discountRate: 10, discountAmount: 0, vatRate: 10}, 'other edits keep the rate while the amount field is empty');
  assert.equal(t.a.node('discUnit').textContent, '원', 'still looking at the amount field');
  t.click('discModeRate');
  assert.equal(t.hint(), '', 'back to the saved way: no hint'); assert.equal(t.a.node('discValue').value, '10');
  t.click('discModeAmt'); t.type('discValue', '20,000');
  assert.deepEqual(plain(t.a.S.cur.terms), {discountRate: 0, discountAmount: 20000, vatRate: 10}, 'the new amount replaces the rate');
  assert.equal(t.hint(), ''); assert.equal(t.total(), '88,000원');
  t.click('discModeRate');
  assert.equal(t.hint(), '지금은 할인 금액 20,000원이 적용 중입니다. 율을 입력하면 금액 대신 적용됩니다.');
  assert.equal(t.a.S.cur.terms.discountAmount, 20000);
  t.type('discValue', '0');
  assert.deepEqual(plain(t.a.S.cur.terms), {discountRate: 0, discountAmount: 0, vatRate: 10}, 'an entered 0 clears the discount');
});

test('no hint when there is no discount to keep', () => {
  const t = termsPanel();
  t.click('discModeAmt'); assert.equal(t.hint(), ''); assert.equal(t.a.node('discUnit').textContent, '원');
  t.type('discValue', '5000'); assert.equal(t.a.S.cur.terms.discountAmount, 5000);
});

test('undo/redo after a refused value clears the error and refills the fields (spec 1-3)', () => {
  const t = termsPanel();
  t.type('discValue', '10');
  t.type('discValue', '150');
  assert.match(t.note(), /할인 율은 0–100% 사이 숫자로 입력하세요\. 합계는 이전 값입니다\./); assert.equal(t.a.node('discValue').value, '150');
  // historyStep()와 같은 순서: 저장 값을 바꾼 뒤 HISTORY.applying 상태에서 다시 그린다
  t.a.S.cur.terms = {discountRate: 5, discountAmount: 0, vatRate: 0};
  t.a.HISTORY.applying = true; t.a.renderEst(); t.a.HISTORY.applying = false;
  assert.equal(t.a.node('discValue').value, '5'); assert.equal(t.note(), ''); assert.equal(t.a.node('discValue')['aria-invalid'], undefined);
  assert.equal(t.total(), '95,000원');
});

test('case C16 on screen: a VAT rate of 150 is refused at input, the saved rate stays (S3: 0–100 kept)', () => {
  const t = termsPanel();
  t.type('vatRateIn', '10'); t.type('vatRateIn', '150');
  assert.equal(t.a.S.cur.terms.vatRate, 10); assert.match(t.note(), /^부가세 율은 0–100% 사이 숫자로 입력하세요\./);
  assert.equal(t.a.node('vatRateIn')['aria-invalid'], 'true');
});
