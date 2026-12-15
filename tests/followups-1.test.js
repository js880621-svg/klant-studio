'use strict';
/* 후속 묶음 1(2026-12-15, 웹디자인팀 명세 work/web-design/ada-followups-1-spec-2026-12-15.md):
   1-4 고객 제안에서 할인 줄을 끌 때 설명 한 줄, 2-1 사양 요약(S-SUMMARY)과 제안 한 줄, 3-1 겹침이 남은 부품의 세로 끌기·입력 막힘 안내, 3-2 휴대폰 도면 칸 높이.
   실제 a_core.js·c_workflow.js·c_ui.js(견적·제안·안내 부분)를 화면 대역으로 돌린다. 단가는 시험용 가공값 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {harness} = require('./support/admin-harness');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

const ITEMS = [
  {id: 'c-acc', code: 'T-AC01', name: '시험 부속', key: 'acc', unit: 'EA', price: 100000, line: '공통', constraints: {}},
  {id: 'c-post', code: 'POST', name: '시험 포스트', key: 'post', unit: 'M', price: 10000, line: '공통', constraints: {}},
  {id: 'c-shelf', code: 'SH', name: '시험 금속 선반', key: 'shelf-metal', unit: 'EA', price: 20000, line: '공통', constraints: {}}
];
function app(){
  const a = harness(ITEMS);
  a.context.saveCurrent = () => {}; a.context.select = () => {}; a.context.changed = () => a.renderEst(); a.context.THUMBS = new Map();
  return a;
}
const room = () => ({w: 3000, d: 1800, h: 2400});
const shelfProject = () => ({id: 'p1', name: '시험', manager: '개발2', room: room(), render: {kelvin: 3000, cams: []}, acc: [],
  defaults: {finish: 'titanium', ral: '#2f3a44', ralCode: ''},
  parts: [{id: 'L', type: 'post', x: 200, h: 2400, code: 'POST', finish: 'titanium'}, {id: 'R', type: 'post', x: 1100, h: 2400, code: 'POST', finish: 'titanium'},
    {id: 'S', type: 'shelf', x: 220, w: 860, y: 1800, d: 400, mat: 'metal', code: 'SH', finish: 'titanium', leftPostId: 'L', rightPostId: 'R', attachmentMode: 'span'}]});

test('1-4: a proposal with the discount line off says the item sum is before adjustment; on or zero discount shows nothing', () => {
  const a = app();
  const p = {id: 'p1', name: '시험', manager: '개발2', room: room(), parts: [], acc: [{ref: 'c-acc', qty: 1}], render: {kelvin: 3000, cams: []}, terms: {discountRate: 5, discountAmount: 0, vatRate: 10}};
  a.S.cur = p; const pr = a.issueData(p);
  const NOTE = '품목 금액의 합은 조정 전 금액입니다. 공급가는 조정 후 금액입니다.';
  pr.showDiscount = false; a.showProposal(pr);
  const off = a.node('veil').textContent;
  assert.ok(off.includes(NOTE + '공급가95,000원'), 'note sits right above the totals block');
  assert.doesNotMatch(off.split(NOTE)[0] + off.split(NOTE)[1].split('고객 제안에 할인')[0], /할인 5%/, 'the word discount is not added');
  delete pr.showDiscount; a.showProposal(pr);
  assert.ok(!a.node('veil').textContent.includes(NOTE), 'discount line shown: no note');
  p.terms = {vatRate: 10}; const pr2 = a.issueData(p); pr2.showDiscount = false; a.showProposal(pr2);
  assert.ok(!a.node('veil').textContent.includes(NOTE), 'no discount: no note');
  assert.match(read('src/c_workflow.js'), /const PROPOSAL_HIDDEN_DISCOUNT_NOTE='품목 금액의 합은 조정 전 금액입니다\. 공급가는 조정 후 금액입니다\.';/, 'one constant');
});

test('2-1: the spec summary under the quote counts followers and lists exceptions; empty project has the empty note', () => {
  const a = app(), p = shelfProject(); p.parts.push({id: 'S2', type: 'shelf', x: 220, w: 860, y: 1200, d: 400, mat: 'metal', code: 'SH', finish: 'rosegold', leftPostId: 'L', rightPostId: 'R', attachmentMode: 'span'});
  a.S.cur = p; a.renderEst();
  const box = a.node('estBody').querySelector('#S-SUMMARY');
  assert.ok(box, 'S-SUMMARY is in the quote panel'); assert.equal(box.open, false, 'starts folded');
  assert.match(box.textContent, /^사양 요약마감 티타늄그레이 · 공통 따름 3개 · 예외 1개/);
  assert.match(box.textContent, /항목공통값따르는 부품예외마감티타늄그레이3개선반 금속 1번 칸 · 로즈골드공통으로 되돌리기/);
  assert.ok(box.querySelectorAll('button').some(b => b.textContent === '전체에 적용'));
  const keep = JSON.stringify(p);
  a.renderEst(); assert.equal(JSON.stringify(p), keep, 'drawing the summary changes nothing');
  const revert = box.querySelectorAll('button').find(b => b.textContent === '공통으로 되돌리기'); revert.onclick();
  assert.equal(p.parts.find(x => x.id === 'S2').finish, 'titanium');
  assert.match(a.node('estBody').querySelector('#S-SUMMARY').textContent, /예외 0개.*없음/);
  a.S.cur = {id: 'p2', room: room(), parts: [], acc: [], render: {kelvin: 3000, cams: []}}; a.renderEst();
  assert.match(a.node('estBody').querySelector('#S-SUMMARY').textContent, /부품을 넣으면 공통 사양이 적용됩니다\./);
});

test('2-1: the customer proposal shows the spec as one line; the staff print opens the full table without buttons', () => {
  const a = app(), p = shelfProject(); p.parts[2].finish = 'rosegold';
  a.S.cur = p; const pr = a.issueData(p); a.showProposal(pr);
  const txt = a.node('veil').textContent;
  assert.ok(txt.includes('마감표마감: 티타늄그레이, 예외 1개'), txt.slice(0, 300));
  assert.ok(!txt.includes('따르는 부품'), 'no full table in the customer proposal');
  const ui = read('src/c_ui.js'), pq = ui.slice(ui.indexOf('function printQuote(){'), ui.indexOf('document.body.classList.add(\'print-estimate\')'));
  assert.match(pq, /querySelectorAll\('\.step,\.no-print'\)/); assert.match(pq, /querySelectorAll\('details'\)\.forEach\(el => \{ el\.open = true; \}\)/);
});

test('3-1: a part still overlapping a post is "blocked": vertical drag explains why (8 s), resolution steps, fields other than x/w disabled', () => {
  const a = app(), p = shelfProject();
  p.parts.push({id: 'F', type: 'shelf', x: 1000, w: 400, y: 1200, d: 400, mat: 'metal', code: 'SH', finish: 'titanium', attachmentMode: 'free'});
  a.S.cur = p;
  const api = a;
  assert.equal(api.overlapBlocked(p, p.parts.find(x => x.id === 'F')), true);
  assert.equal(api.overlapBlocked(p, p.parts.find(x => x.id === 'S')), false, 'parts without overlap are not affected');
  assert.equal(api.overlapBlocked(p, p.parts.find(x => x.id === 'R')), false, 'the post itself can still move');
  api.overlapDropNote(p, p.parts.find(x => x.id === 'F'), 'other');
  assert.equal(a.node('toast').textContent, '겹침이 남아 있어 위아래로 옮길 수 없습니다. 아래 방법으로 겹침을 먼저 해소하세요.');
  assert.ok(!a.node('toast').querySelectorAll('button').length, 'no undo button');
  api.overlapDropNote(p, p.parts.find(x => x.id === 'S'), '다른 이유'); assert.equal(a.node('toast').textContent, '다른 이유');
  assert.equal(api.overlapFixNote(p.parts[3]).textContent, '겹침 해소: ① 가로 위치나 폭 고치기 ② 포스트 사이에 맞추기 ③ 부품 삭제.');
  const ui = read('src/c_ui.js');
  assert.match(ui, /toast\(OVERLAP_DRAG_MSG, null, null, 8000\)/);
  assert.match(ui, /disabled: locked && \['y', 'h', 'd', 'z'\]\.includes\(k\), title: locked && \['y', 'h', 'd', 'z'\]\.includes\(k\) \? OVERLAP_FIELD_TITLE : null/);
  assert.match(ui, /V\.onInvalidMove = issues => overlapDropNote\(/, '3D drop failure is no longer silent');
  assert.match(read('src/c_workflow.js'), /overlapBlocked\(S\.cur,part\)\)body\.append\(overlapFixNote\(part\)\)/);
  p.parts.find(x => x.id === 'F').x = 1120; /* 오른쪽 포스트 밖으로: 겹침 해소 */
  assert.equal(api.overlapBlocked(p, p.parts.find(x => x.id === 'F')), false, 'after resolving, nothing is blocked');
});

test('3-2 and 2-5: phone layout gives the 2D drawing at least 240px; swatch names wrap; touch quote inputs 44px', () => {
  const head = read('src/head.html');
  assert.match(head, /@media \(max-width:480px\)\{\.stage\{height:auto;min-height:0;grid-template-rows:auto max\(348px,calc\(40dvh \+ 108px\)\) auto\}\}/);
  assert.match(head, /\.sw button\{[^}]*white-space:normal;word-break:keep-all/);
  assert.match(head, /@media \(max-width:768px\)\{\.quote-terms \.seg button,\.quote-terms \.dimin\{height:44px\}\}/);
  assert.match(head, /<p class="note" id="termsHint"><\/p>/);
});
