'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const ui = read('src/c_ui.js'), head = read('src/head.html'), site = read('src/c_site.js'), plug = read('src/c_plug.js'), draw = read('src/c_draw.js');
function sourceBetween(text, start, end){
  const a = text.indexOf(start), b = text.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'actual source exists: ' + start);
  return text.slice(a, b);
}

// The real route table and show() run on a small stand-in page that only records which top-menu entry is marked as the current one.
function page(){
  const links = ['design', 'render', 'products', 'library', 'accounts', 'plugin'].map(nav => ({dataset: {nav}, current: false,
    setAttribute(k){ if(k === 'aria-current') this.current = true; }, removeAttribute(k){ if(k === 'aria-current') this.current = false; }}));
  const node = () => ({hidden: false, dataset: {}, setAttribute(){}, removeAttribute(){}});
  const ctx = {
    S: {view: 'hub', stage: 'elev', stage3: 'design', cur: {id: 'p1', parts: []}, admin: true, pcat: 'wardrobe', seg: 'B2C'}, Site: {on: false},
    CATS: {kitchen: 'Kitchen', wardrobe: 'Walk-In & Wardrobe'}, location: {hash: ''},
    V: {ok: true, mode: 'design', applyMode(){}, applyLight(){}, getCam(){ return {}; }, putCam(){}, fit(){}, load(){}},
    $$: sel => sel === '[data-nav]' ? links : [], $: () => node(), requestAnimationFrame(){}, drawNow(){},
    renderDesign(){}, renderTop(){}, renderStage(){}, renderBar(){},
    renderHub(){}, renderProjects(){}, renderProducts(){}, renderLibrary(){}, renderAccounts(){}, renderPlug(){},
    latestProject: () => null, setCur(){}, setLibFolder(){}
  };
  vm.createContext(ctx);
  vm.runInContext(sourceBetween(ui, 'const VIEWS = ', 'function tidy(p)') + sourceBetween(ui, 'function applyStage(m){', '/* ───────── 치수 입력칸') + '\nthis.show = show;', ctx);
  ctx.current = () => links.filter(a => a.current).map(a => a.dataset.nav);
  return ctx;
}

test('the second top-menu entry is named 2D·3D and keeps its address', () => {
  assert.match(head, /<a href="#render" data-nav="render">2D·3D<\/a>/);
  assert.doesNotMatch(head, />3D Render</);
});

test('the work screen belongs to the 2D·3D menu, whichever way it was opened', () => {
  const a = page();
  a.show('design'); assert.deepEqual(a.current(), ['render'], 'opened from the project list (#design/work)');
  a.show('render'); assert.deepEqual(a.current(), ['render'], 'opened from the 2D·3D menu (#render)');
});

test('choosing a product family or a project stays under the Projects menu', () => {
  const a = page();
  a.show('hub'); assert.deepEqual(a.current(), ['design']);
  a.show('projects'); assert.deepEqual(a.current(), ['design']);
});

test('buttons and notes use the new menu name', () => {
  assert.match(sourceBetween(ui, 'function renderHub(){', 'renderBoard();'), /text: '2D·3D로 보기', onclick: \(\) => go\('render'\)/);
  assert.match(site, /작업자는 Projects와 2D·3D를 쓰고/);
  assert.match(plug, /\['#render', '2D·3D'\]/);
  assert.doesNotMatch(draw, /3D Render/);
  assert.doesNotMatch(ui + site, /3D Render로 보기|Projects와 3D Render/);
  assert.doesNotMatch(plug, /3D Render/, 'the plug-in list uses the new menu name');
});
