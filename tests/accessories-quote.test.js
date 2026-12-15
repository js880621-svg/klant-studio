'use strict';
// Stage 4: accessories that come with a product (accessories: [{ref, qtyPer, per?, inheritFinish?}]) are added to the quote.
// Cases KA01-KA15 are the catalogue/quote data team's cases (tests/fixtures/klant-accessory-cases.json, test prices only).
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/a_core.js'), 'utf8').split('/* ───────── 이미지:')[0];
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/klant-accessory-cases.json'), 'utf8'));
function app(){
  const ctx = {console, Date, Math};
  vm.createContext(ctx);
  vm.runInContext(source + '\nglobalThis.api={S,estimate,validateDesign};})();', ctx);
  return ctx.api;
}
const plain = o => JSON.parse(JSON.stringify(o));
// What estimate() returned before accessories existed: these keys only, and no autoQty / manualQty on any line.
const OLD_RESULT_KEYS = ['lines', 'total', 'ledLen', 'ledW', 'missing', 'unresolved', 'confirmedCount', 'isComplete', 'sample'].sort();
const OLD_LINE_KEYS = ['item', 'qty', 'partIds', 'dimensions', 'finish', 'finishName', 'sample', 'amount', 'status'].sort();

for(const c of cases.estimateCases){
  test('data team case ' + c.id + ': ' + c.name, () => {
    const a = app(); a.S.catalog = plain(c.catalog);
    const project = plain(c.project), before = JSON.stringify(project);
    const e = plain(a.estimate(project)), x = c.expected;
    assert.equal(JSON.stringify(project), before, 'the project is not changed: accessories are computed, not stored');
    assert.equal(e.total, x.total, 'total');
    assert.equal(e.isComplete, x.isComplete, 'isComplete');
    assert.equal(e.lines.length, x.lines.length, 'line count');
    for(const xl of x.lines){
      const L = e.lines.find(l => l.item.id === xl.ref && (xl.finish == null || l.finish === xl.finish) && (xl.dimensions === undefined || JSON.stringify(l.dimensions) === JSON.stringify(xl.dimensions)));
      assert.ok(L, 'line ' + xl.ref + ' missing');
      for(const k of ['qty', 'amount', 'status', 'autoQty', 'manualQty']) if(k in xl) assert.deepEqual(L[k], xl[k], xl.ref + '.' + k);
    }
    assert.equal(e.unresolved.length, x.unresolvedCount, 'unresolved count');
    for(const r of x.unresolvedReasons || []) assert.ok(e.unresolved.some(u => u.reason === r), 'reason ' + r);
    assert.equal(e.accessoryOverlap.length, x.overlapCount || 0, 'overlap count');
    if(x.sameAsCurrentEstimate){
      assert.deepEqual(Object.keys(e).filter(k => k !== 'accessoryOverlap' && k !== 'summary').sort(), OLD_RESULT_KEYS, 'only accessoryOverlap and summary are new');
      for(const L of e.lines) assert.deepEqual(Object.keys(L).sort(), OLD_LINE_KEYS, 'no automatic-accessory fields on ' + L.item.id);
    }
  });
}

test('the three products on the live site (no accessories field) quote exactly as before', () => {
  const a = app();
  a.S.catalog = [
    {id: 'c-live1', code: 'KH-', name: '새 품목', key: 'acc', unit: 'M', price: null, line: '공통', constraints: {}},
    {id: 'c-live2', code: 'KH-', name: '새 제품', key: 'acc', unit: 'EA', price: null, line: '공통', constraints: {}},
    {id: 'kh-ac02', code: 'KH-AC02', name: '포스트 엔드캡', key: 'acc', dim: 0, unit: 'EA', price: 2000, line: '공통', sample: true}];
  const e = plain(a.estimate({room: {w: 3000, d: 1800, h: 2700}, parts: [], acc: [{ref: 'kh-ac02', qty: 3}]}));
  assert.equal(e.total, 6000);
  assert.deepEqual(e.accessoryOverlap, []);
  assert.deepEqual(Object.keys(e.lines[0]).sort(), OLD_LINE_KEYS);
});

test('a registered hardware list no longer blocks every placed part; the stored list is kept', () => {
  const a = app();
  const item = {id: 'post', key: 'post', code: 'POST', unit: 'M', price: 100, constraints: {source: '시험', hardware: ['bracket-a']}};
  a.S.catalog = [item];
  const v = a.validateDesign({room: {w: 3000, d: 1800, h: 2700}, parts: [{id: 'L', type: 'post', x: 200, h: 2400, code: 'POST', finish: 'titanium'}], acc: []});
  assert.equal(v.errors.some(x => x.code === 'option-hardware'), false);
  assert.deepEqual(a.S.catalog[0].constraints.hardware, ['bracket-a']);
  item.constraints.finishes = ['rosegold'];
  const w = a.validateDesign({room: {w: 3000, d: 1800, h: 2700}, parts: [{id: 'L', type: 'post', x: 200, h: 2400, code: 'POST', finish: 'titanium'}], acc: []});
  assert.equal(w.errors.some(x => x.code === 'option-finish'), true, 'the finish check is still there');
});

test('마감 따라감 accessories on their own finish rows still count as an overlap with the same accessory put in by hand', () => {
  const a = app();
  a.S.catalog = [{id: 'post', key: 'post', code: 'POST', unit: 'M', price: 100, accessories: [{ref: 'cap', qtyPer: 2, inheritFinish: true}]},
    {id: 'cap', key: 'acc', code: 'CAP', unit: 'EA', price: 2000, pricing: {finishPrices: {titanium: 2000, rosegold: 2500}}}];
  const e = plain(a.estimate({room: {w: 3000, d: 1800, h: 2700}, parts: [{id: 'L', type: 'post', x: 200, h: 2400, code: 'POST', finish: 'titanium'}, {id: 'R', type: 'post', x: 1100, h: 2400, code: 'POST', finish: 'rosegold'}], acc: [{ref: 'cap', qty: 2}]}));
  assert.deepEqual(e.lines.filter(L => L.item.id === 'cap').map(L => [L.finish, L.qty, L.amount]).sort(), [['', 2, 4000], ['rosegold', 2, 5000], ['titanium', 2, 4000]]);
  assert.deepEqual(e.accessoryOverlap.map(o => [o.ref, o.autoQty, o.manualQty]), [['cap', 4, 2]]);
  assert.equal(e.isComplete, true, 'the notice does not block completion');
  assert.equal(e.total, 480 + 4000 + 5000 + 4000);
});
