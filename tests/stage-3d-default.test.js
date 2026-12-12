'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const ui = read('src/c_ui.js'), head = read('src/head.html');
function sourceBetween(text, start, end){
  const a = text.indexOf(start), b = text.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'actual source exists: ' + start);
  return text.slice(a, b);
}

// 실제 show()·applyStage()·setStage()·setCur()와 '2D 도면 보기' 버튼 처리 코드를 작은 가짜 화면 위에서 돌린다.
function harness(glOk){
  const calls = [];
  const node = () => ({hidden: false, dataset: {}, setAttribute(){}, removeAttribute(){}});
  const ctx = {
    S: {view: 'hub', stage: 'elev', stage3: 'design', cur: {id: 'p1', parts: []}, admin: true}, Site: {on: false},
    V: {ok: glOk, mode: 'design', applyMode(){}, applyLight(){}, getCam(){ return {}; }, putCam(){}, fit(){}, load(){}},
    VIEWS: ['hub', 'projects', 'design', 'render', 'products', 'library', 'accounts', 'plugin'],
    PANE: {design: 'design', render: 'design'}, NAV: {design: 'design', render: 'render'},
    $$: () => [], $: () => node(), requestAnimationFrame(){}, drawNow(){},
    renderDesign(){ calls.push('renderDesign'); }, renderTop(){}, renderStage(){}, renderBar(){},
    renderHub(){}, renderProjects(){}, renderProducts(){}, renderLibrary(){}, renderAccounts(){}, renderPlug(){},
    latestProject: () => null, setCur(){}, calls
  };
  vm.createContext(ctx);
  vm.runInContext(sourceBetween(ui, 'function show(v){', 'function tidy(p)') + sourceBetween(ui, 'function applyStage(m){', '/* ───────── 치수 입력칸') +
    '\nthis.show = show; this.setStage = setStage;', ctx);
  return ctx;
}

test('Projects(#design)로 들어가면 3D 작업 무대가 기본이다', () => {
  const a = harness(true);
  a.show('design');
  assert.equal(a.S.stage, 'design');
  assert.equal(a.V.mode, 'design');
});

test('WebGL을 못 쓰면 Projects와 3D Render 모두 2D 입면을 자동으로 보여 준다', () => {
  for(const v of ['design', 'render']){
    const a = harness(false);
    a.show(v);
    assert.equal(a.S.stage, 'elev', v);
  }
});

test("'2D 도면 보기'를 누르면 입면이 열리고, 다시 누르면 직전 3D 무대로 돌아간다", () => {
  const a = harness(true);
  const line = ui.split('\n').find(l => l.includes("$('#btnSwap').addEventListener('click'"));
  const click = vm.runInContext('(' + line.slice(line.indexOf('() =>'), line.lastIndexOf(')')) + ')', a);
  a.show('design'); assert.equal(a.S.stage, 'design');
  click(); assert.equal(a.S.stage, 'elev', '2D 도면 보기 → 입면');
  click(); assert.equal(a.S.stage, 'design', '3D로 돌아가기 → 3D 작업');
  a.setStage('render'); click(); assert.equal(a.S.stage, 'elev');
  click(); assert.equal(a.S.stage, 'render', '렌더링에서 왔으면 렌더링으로 돌아간다');
  a.setStage('plan'); click(); assert.equal(a.S.stage, 'render', '평면에서도 3D로 돌아간다');
});

test('새 프로젝트를 열 때(setCur) 무대 기본값도 WebGL이 있으면 3D, 없으면 입면', () => {
  for(const [ok, want] of [[true, 'design'], [false, 'elev']]){
    const ctx = {S: {}, V: {ok, load(){}}, Store: {mode: 'pending', ownerKey: () => 'x'}, LS: {set(){}},
      clone: x => JSON.parse(JSON.stringify(x)), reconcileAssembly(){}, bays: () => [], historyBegin(){}};
    vm.createContext(ctx);
    vm.runInContext(sourceBetween(ui, 'function tidy(p)', 'function openProject(p)') + '\nthis.setCur = setCur;', ctx);
    ctx.setCur({id: 'p1', parts: []});
    assert.equal(ctx.S.stage, want);
  }
});

test('평면·입면 탭은 처음에 숨겨 두고 2D 도면을 연 동안에만 보인다. 버튼 이름은 2D 도면 보기 / 3D로 돌아가기', () => {
  assert.match(head, /<div class="seg stage-tabs" id="stageTabs" aria-label="2D 도면 보기" hidden>/);
  assert.match(head, /id="btnSwap">2D 도면 보기<\/button>/);
  const top = sourceBetween(ui, 'function renderTop(){', 'function renderStage(){');
  assert.match(top, /\$\('#stageTabs'\)\.hidden = !flat;/);
  assert.match(top, /\$\('#btnSwap'\)\.textContent = flat \? '3D로 돌아가기' : '2D 도면 보기';/);
  assert.doesNotMatch(ui + head, /2D Design으로 돌아가기|3D Render로 보기<\/button>/);
});
