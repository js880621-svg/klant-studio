'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
// The words an administrator sees on the product-management screen: one sold unit is a "제품" (product), not a "품목" (item).
const head = read('src/head.html'), ui = read('src/c_ui.js'), flow = read('src/c_workflow.js');
const between = (text, from, to) => { const a = text.indexOf(from), b = text.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, 'source block exists: ' + from); return text.slice(a, b); };
const pageHead = between(head, 'id="v-products"', 'id="prodNote"');
const screen = between(ui, '/* ───────── 제품 관리', '/* ───────── 자료실');
const specDialog = between(flow, 'function catalogueSpecs', 'function showAdminProjects');

test('the product-management header offers 카드 / 표 / 단가표 (D-1) and a 제품 추가 button', () => {
  assert.match(pageHead, /data-prod="cards">카드<\/button><button type="button" data-prod="items">표</);
  assert.match(pageHead, /data-prod="prices">단가표</);
  assert.match(pageHead, /id="btnAddItem">제품 추가</);
  assert.doesNotMatch(pageHead, /품목 단가|품목 등록/);
});

test('the product table names its columns 제품명 and 종류, and marks example rows 예시', () => {
  assert.match(screen, /'코드', '제품명', '종류', '쓰는 파트', '규격'/);
  assert.match(screen, /'코드', '제품명', '쓰는 파트', '단위', '단가\(원\)'/);
  assert.match(screen, /class: 'tag', text: '예시'/);
  assert.doesNotMatch(screen, /품목명|연결 부품|text: '샘플'/);
});

test('messages on the product-management screen say 제품, not 품목', () => {
  assert.match(screen, /등록된 제품이 없습니다\. '제품 추가'를 눌러 넣으세요\./);
  assert.match(screen, /name: '새 제품'/);
  assert.doesNotMatch(screen, /품목/);
});

test('the specification dialog is titled and saved as a product', () => {
  assert.match(specDialog, /'제품 사양 수정 · '/);
  assert.match(specDialog, /text:'제품 저장'/);
  assert.match(specDialog, /제품을 저장했습니다\. 이미 놓인 제품의 형상은 바꾸지 않습니다\./);
  assert.doesNotMatch(specDialog, /사양 저장|품목에 연결/);
});

test('the specification dialog asks to save the product while a model is uploading, and has no sample checkbox', () => {
  assert.match(specDialog, /모델을 저장하는 중입니다\. 완료 후 제품을 저장하세요\./);
  assert.match(specDialog, /모델 저장 완료 · 아래 '제품 저장'을 눌러 이 제품에 연결하세요\./);
  assert.doesNotMatch(specDialog, /사양을 저장하세요|샘플 사양|예시 사양/);
});
