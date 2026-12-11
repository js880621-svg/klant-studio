'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const ui = read('src/c_ui.js'), view = read('src/b_view.js'), workflow = read('src/c_workflow.js');
function sourceBetween(text, start, end){
  const a = text.indexOf(start), b = text.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'actual source exists: ' + start);
  return text.slice(a, b);
}

// 실제 onCatalog·PROD_PRESS·prodPressWire 소스를 작은 가짜 DOM 위에서 돌린다.
function harness(){
  const node = name => ({name, kids: [], contains(n){ return n === this || this.kids.includes(n); }});
  const table = node('prodTable'), cards = node('prodCards'), find = node('prodFind'), cell = node('input'), button = node('button'), outside = node('body');
  table.kids.push(cell, button);
  const listeners = {}, timers = [];
  const document = {activeElement: outside, addEventListener(k, fn){ (listeners[k] = listeners[k] || []).push(fn); }};
  const ctx = {document, S: {view: 'products'}, renders: 0, timers,
    $: s => ({'#prodTable': table, '#prodCards': cards, '#prodFind': find})[s] || null,
    useCatalog(){}, inWork: () => false, renderProducts(){ ctx.renders++; }, renderProjects(){},
    setTimeout: fn => timers.push(fn)};
  vm.createContext(ctx);
  vm.runInContext(sourceBetween(ui, 'const PROD_PRESS', 'function start(data)') + '\nthis.onCatalog = onCatalog; this.wire = prodPressWire;', ctx);
  ctx.wire(document);
  const fire = (k, target) => (listeners[k] || []).forEach(fn => fn({target}));
  return {ctx, fire, cell, button, outside};
}

test('칸 입력 뒤 바로 행 버튼을 누르는 동안 저장 알림이 와도 표를 다시 그리지 않고, 손을 뗀 뒤 다시 그린다', () => {
  const {ctx, fire, button} = harness();
  fire('pointerdown', button);           // 버튼을 누름 → 브라우저가 칸의 blur·change를 일으킴
  ctx.onCatalog();                        // change 저장 → emit('catalog')
  assert.equal(ctx.renders, 0, '누르는 중에는 버튼을 새 요소로 바꾸지 않는다(첫 클릭 보존)');
  fire('pointerup', button);
  assert.equal(ctx.renders, 0, '클릭이 처리되기 전에는 다시 그리지 않는다');
  assert.equal(ctx.timers.length, 1); ctx.timers.shift()();
  assert.equal(ctx.renders, 1, '클릭 뒤에 미뤄 둔 다시 그리기를 한 번 한다');
});

test('표 밖을 누르거나 누르지 않은 상태의 저장 알림은 바로 다시 그린다', () => {
  const {ctx, fire, outside} = harness();
  ctx.onCatalog(); assert.equal(ctx.renders, 1);
  fire('pointerdown', outside); ctx.onCatalog(); assert.equal(ctx.renders, 2);
  fire('pointerup', outside); assert.equal(ctx.timers.length, 0, '미룬 것이 없으면 아무것도 예약하지 않는다');
});

test('누르는 중 취소(pointercancel)도 미룬 다시 그리기를 풀어 준다', () => {
  const {ctx, fire, cell} = harness();
  fire('pointerdown', cell); ctx.onCatalog(); assert.equal(ctx.renders, 0);
  fire('pointercancel', cell); ctx.timers.shift()(); assert.equal(ctx.renders, 1);
  ctx.onCatalog(); assert.equal(ctx.renders, 2, '다음 알림은 다시 바로 그린다');
});

test('행 버튼(표·단가표·카드)은 그린 시점의 행이 아니라 지금 목록의 행으로 창을 연다', () => {
  const ctx = {S: {catalog: [{id: 'p1', name: '고친 이름'}]}};
  vm.createContext(ctx);
  vm.runInContext(sourceBetween(ui, 'function currentItem', '/* 표의') + '\nthis.currentItem = currentItem;', ctx);
  assert.equal(ctx.currentItem({id: 'p1', name: '옛 이름'}).name, '고친 이름');
  const gone = {id: 'x', name: '목록에 없음'}; assert.equal(ctx.currentItem(gone), gone);
  const products = sourceBetween(ui, '/* ───────── 제품 관리', '/* ───────── 자료실');
  assert.equal((products.match(/catalogueSpecs\(currentItem\(it\)\)/g) || []).length, 2, '표와 카드의 사양·3D');
  assert.equal((products.match(/copyDialog\(currentItem\(it\)\)/g) || []).length, 2, '표와 카드의 복사 등록');
  assert.doesNotMatch(products, /catalogueSpecs\(it\)|copyDialog\(it\)/);
});

test('GLB 단위 의심: 모든 축 10mm 미만 또는 한 축이라도 10m 초과면 확인을 받는다', () => {
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(sourceBetween(view, 'function glbUnitDoubt', 'V.importModel') + '\nthis.f = glbUnitDoubt;', ctx);
  assert.equal(ctx.f({w: 0.9, h: 0.3, d: 0.4}), true, '미터 GLB를 밀리미터로 고른 경우');
  assert.equal(ctx.f({w: 40, h: 2400, d: 30}), false, '포스트 40×2400×30mm');
  assert.equal(ctx.f({w: 9, h: 9, d: 12}), false, '한 축이라도 10mm 이상이면 작은 부속으로 본다');
  assert.equal(ctx.f({w: 12000, h: 30, d: 30}), true, '10m 초과');
  assert.equal(ctx.f({w: 10000, h: 30, d: 30}), false);
});

test('사양 창은 단위가 의심되면 모델을 저장(putModel)하기 전에 확인을 받고, 취소하면 저장하지 않는다', () => {
  const at = workflow.indexOf('glbUnitDoubt(model.nominal)'), put = workflow.indexOf('Store.putModel(model)');
  assert.ok(at > 0 && put > at, '확인이 저장보다 먼저');
  assert.match(workflow.slice(at, put), /unitAsk\(unitBox,model\.nominal,unit\)\)\)\)\{err\.textContent='등록하지 않았습니다[^']*';return;\}/);
});
