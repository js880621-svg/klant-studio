'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
// Run the actual screen-switching code (address -> screen, and the four views of the work screen). Only the browser is replaced.
const ui = fs.readFileSync(path.join(root, 'src/c_ui.js'), 'utf8');
const head = fs.readFileSync(path.join(root, 'src/head.html'), 'utf8');
const routeStart = ui.indexOf('/* ───────── 화면 전환');
const routeEnd = ui.indexOf('function tidy(p)', routeStart);
const stageStart = ui.indexOf('/* 무대 종류');
const stageEnd = ui.indexOf('function setStage(', stageStart);
assert.ok(routeStart > 0 && routeEnd > routeStart && stageStart > 0 && stageEnd > stageStart, 'actual route and stage source blocks exist');

function app(opt = {}){
  const memory = opt.memory || new Map(), toasts = [], camLog = [];
  // Like a browser: the address always reads back with its leading '#'.
  const location = {text: opt.hash || '', get hash(){ return this.text; }, set hash(v){ v = String(v); this.text = v && v[0] !== '#' ? '#' + v : v; }};
  const context = {
    console,
    S: {view: 'hub', stage: 'elev', cur: {id: 'p1', parts: []}, example: null, pcat: 'wardrobe', seg: 'B2C', admin: false, libFolder: null, camDesign: null},
    CATS: {kitchen: 'Kitchen', wardrobe: 'Walk-In & Wardrobe'},
    Site: opt.site || {on: false, me: null},
    LS: {get: (k, d) => memory.has(k) ? memory.get(k) : d, set: (k, v) => { memory.set(k, v); return true; }},
    location,
    history: {replaceState(_state, _title, url){ location.hash = url; }},
    $$: () => [],
    V: {ok: true, mode: 'design', cam: 'camera-A', camPending: 'pending',
      getCam(){ return this.cam; }, putCam(c){ this.cam = c; camLog.push(c); }, applyMode(){}, applyLight(){}, fit(){}},
    requestAnimationFrame: fn => fn(),
    setCur(p){ context.S.cur = p; context.S.stage = 'elev'; }, latestProject: () => null, setLibFolder(){},
    toast: (...args) => toasts.push(args),
    renderHub(){}, renderProjects(){}, renderDesign(){}, renderProducts(){}, renderLibrary(){}, renderAccounts(){}, renderPlug(){}, drawNow(){},
  };
  vm.createContext(context);
  vm.runInContext(ui.slice(routeStart, routeEnd) + '\n' + ui.slice(stageStart, stageEnd)
    + '\nthis.api = {VIEWS, NAV, parseRoute, hashOf, go, show, showHash, applyStage};', context);
  return Object.assign(context.api, {S: context.S, V: context.V, Site: context.Site, location, toasts, camLog});
}

test('the old #render address opens the Design work screen in 3D and becomes #design/work', () => {
  const a = app({hash: '#render'});
  a.showHash();
  assert.deepEqual([a.S.view, a.S.stage, a.location.hash], ['design', 'design', '#design/work']);
});

test('render is no longer a separate screen or menu', () => {
  const a = app();
  assert.equal(a.VIEWS.includes('render'), false);
  assert.equal(Object.values(a.NAV).includes('render'), false);
  assert.equal(a.hashOf('design'), 'design/work');
});

test('a screen name saved before the merge still opens the work screen in 3D', () => {
  const a = app();
  a.show('render');
  assert.deepEqual([a.S.view, a.S.stage], ['design', 'design']);
});

test('the work screen opens at the elevation unless a view is asked for', () => {
  const a = app();
  a.go('design');
  assert.deepEqual([a.S.view, a.S.stage, a.location.hash], ['design', 'elev', '#design/work']);
});

test('opening in 3D from the first screen stays in 3D when the address change arrives', () => {
  const a = app();
  a.go('design', 'design');
  assert.equal(a.S.stage, 'design');
  a.showHash();   // the browser reports the address change after go() has returned
  assert.deepEqual([a.S.view, a.S.stage], ['design', 'design']);
});

test('coming back from another menu starts at the elevation again', () => {
  const a = app();
  a.go('design', 'render');
  assert.equal(a.S.stage, 'render');
  a.show('products'); a.show('design');
  assert.equal(a.S.stage, 'elev');
});

test('an unknown view name falls back to the elevation', () => {
  const a = app();
  a.go('design', 'sideways');
  assert.equal(a.S.stage, 'elev');
});

test('entering rendering remembers the 3D working camera and leaving puts it back', () => {
  const a = app(); a.S.stage = 'design';
  a.applyStage('render');
  assert.deepEqual([a.S.camDesign, a.V.camPending, a.V.mode], ['camera-A', null, 'render']);
  a.V.cam = 'camera-moved-in-rendering';
  a.applyStage('design');
  assert.deepEqual([a.V.cam, a.S.camDesign, a.V.mode], ['camera-A', null, 'design']);
});

test('leaving rendering for a flat view also puts the working camera back', () => {
  const a = app(); a.S.stage = 'design';
  a.applyStage('render'); a.V.cam = 'camera-moved-in-rendering';
  a.applyStage('plan');
  assert.deepEqual(a.camLog, ['camera-A']);
  assert.equal(a.S.stage, 'plan');
});

test('pressing rendering twice keeps the first remembered camera', () => {
  const a = app(); a.S.stage = 'design';
  a.applyStage('render'); a.V.cam = 'camera-moved-in-rendering'; a.applyStage('render');
  assert.equal(a.S.camDesign, 'camera-A');
});

test('moving between flat views and 3D leaves the camera alone', () => {
  const a = app(); a.S.stage = 'design';
  a.applyStage('elev'); a.applyStage('plan'); a.applyStage('design');
  assert.deepEqual(a.camLog, []);
  assert.equal(a.V.mode, 'design');
});

test('the moved-menu notice appears once per browser', () => {
  const memory = new Map(), first = app({memory});
  first.show('hub'); first.show('design');
  assert.equal(first.toasts.length, 1);
  assert.match(first.toasts[0][0], /3D Render.*렌더링/);
  const again = app({memory});
  again.show('hub');
  assert.equal(again.toasts.length, 0);
});

test('on the server site the notice and the old address wait until someone has signed in', () => {
  const a = app({hash: '#render', site: {on: true, me: null}});
  a.showHash();
  assert.deepEqual([a.toasts.length, a.S.view, a.location.hash], [0, 'hub', '#render']);
  a.Site.me = {uid: 'u1'};
  a.showHash();
  assert.deepEqual([a.toasts.length, a.S.view, a.S.stage, a.location.hash], [1, 'design', 'design', '#design/work']);
});

test('the header has no 3D Render menu and the work screen has four view tabs', () => {
  assert.equal(/data-nav="render"/.test(head), false);
  const at = head.indexOf('id="stageTabs"'), tabs = head.slice(at, head.indexOf('</div>', at));
  assert.deepEqual(Array.from(tabs.matchAll(/data-stage="(\w+)"/g), m => m[1]), ['plan', 'elev', 'design', 'render']);
  assert.equal(/id="modeSeg"|id="btnSwap"/.test(head), false);
});
