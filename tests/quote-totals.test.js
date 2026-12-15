'use strict';
// 견적 합계 단계(소계 → 할인 → 공급가 → 부가세 → 합계), 2026-12-15 사장 결정.
// 사례 C01-C15는 카탈로그·견적데이터팀 사례(tests/fixtures/klant-quote-totals-cases.json, 시험용 가공 단가).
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
