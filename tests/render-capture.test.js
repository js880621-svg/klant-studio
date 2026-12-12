'use strict';
// Render Room 1단계(캡처 규격·부위 ID 맵·결과 무대 탭) 시험. 기준: work/web-3d-1/render-room-2026-12-11.md §1·§3·§8, work/web-design/render-room-2026-12-11.md §1.
// b_view.js는 THREE 없이 vm 안에서 돌리고, 캡처 경로는 렌더러·렌더타깃·캔버스를 작은 가짜로 바꿔 "같은 카메라로 2회 렌더 → 재질 교체 → 픽셀 Y 뒤집기 → 복원"을 확인한다. GPU 픽셀 값은 Playwright 확인(PR 본문)으로 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const plain = x => JSON.parse(JSON.stringify(x));   /* vm 영역 값은 prototype이 달라 deepEqual 전에 복사한다 */

function viewer(){
  const context = {ArrayBuffer, DataView, Uint8Array, Uint8ClampedArray, TextDecoder, Map, Set, Math, Number, Promise, Date, String, Object, Array, Error, JSON,
    S: {catalog: [], cur: {id: 'proj-1', name: '시험 방', room: {w: 3200, d: 2000, h: 2400}, parts: [], cameras: [], render: {}}}, MM: .001, POST: {w: 40, d: 30, gap: 10}, GLASS: {}, THICK: {},
    num: (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d, clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    rid: () => 'camera-test', lightingLength: p => p.ledLength || 0, THREE: {Vector2: class{}}};
  vm.createContext(context);
  vm.runInContext(read('src/b_view.js') + '\nthis.viewerAPI={V};', context);
  return Object.assign(context.viewerAPI, {context});
}

test('부위 ID 팔레트: 128개까지 두 색의 RGB 최대 채널 차 ≥ 11, 검정 없음, 소문자 #rrggbb', () => {
  const {V} = viewer(), N = V.idLimit, cs = [];
  assert.equal(N, 128);
  for(let i = 0; i < N; i++){ const hex = V.idColor(i); assert.match(hex, /^#[0-9a-f]{6}$/, hex); assert.notEqual(hex, '#000000'); cs.push(rgb(hex)); }
  let min = 999;
  for(let i = 0; i < N; i++) for(let j = i + 1; j < N; j++) min = Math.min(min, Math.max(...[0, 1, 2].map(k => Math.abs(cs[i][k] - cs[j][k]))));
  assert.ok(min >= 11, '최소 간격 ' + min);
  assert.ok(cs.every(c => Math.max(...c) >= 163), '모든 id 색은 한 채널이 163 이상(검정 배경과 구분)');
  assert.equal(V.idColor(0), '#ff0000'); assert.equal(V.idColor(1), '#00a330');   /* 3D디자인1팀 문서의 예시 색과 같다 */
  assert.equal(V.hslHex(0, 100, 50), '#ff0000'); assert.equal(V.hslHex(120, 100, 50), '#00ff00'); assert.equal(V.hslHex(240, 100, 50), '#0000ff');
});

test('캡처 크기 프리셋: 모두 16의 배수·긴 변 ≤ 2048, 기본 4:3 2048×1536, maxTextureSize < 4096이면 1536×1152 폴백', () => {
  const {V} = viewer();
  for(const [k, s] of Object.entries(V.snapSizes)){ assert.equal(s[0] % 16, 0, k); assert.equal(s[1] % 16, 0, k); assert.ok(Math.max(s[0], s[1]) <= 2048, k); }
  assert.deepEqual(plain(V.snapSizes)['4:3'], [2048, 1536]); assert.deepEqual(plain(V.snapSizes)['3:2'], [2048, 1360]); assert.deepEqual(plain(V.snapSizes)['16:10'], [2048, 1280]);
  assert.deepEqual(plain(V.snapSizes)['16:9'], [2048, 1152]); assert.deepEqual(plain(V.snapSizes).portrait, [1536, 2048]);
  assert.deepEqual(plain(V.snapSize('4:3', 16384)), {w: 2048, h: 1536, preset: '4:3', fallback: false});
  assert.deepEqual(plain(V.snapSize(undefined, 8192)), {w: 2048, h: 1536, preset: '4:3', fallback: false});
  assert.deepEqual(plain(V.snapSize('없는 프리셋', 8192)), {w: 2048, h: 1536, preset: '4:3', fallback: false});
  assert.deepEqual(plain(V.snapSize('16:9', 4096)), {w: 2048, h: 1152, preset: '16:9', fallback: false});
  assert.deepEqual(plain(V.snapSize('4:3', 2048)), {w: 1536, h: 1152, preset: '4:3', fallback: true});
  assert.deepEqual(plain(V.snapSize('portrait', 4095)), {w: 1536, h: 1152, preset: 'portrait', fallback: true});
  assert.deepEqual(plain(V.snapSize('4:3')), {w: 2048, h: 1536, preset: '4:3', fallback: false}, '3D가 없으면(시험) 한도를 모르니 기본 크기');
  assert.deepEqual(plain(V.snapFallback), [1536, 1152]);
});

test('장면 해시: 같은 장면이면 같고(부품 순서 무관), 치수·부품이 바뀌면 다르며 8자리 hex', () => {
  const {V} = viewer();
  const p = {room: {w: 3200, d: 2000, h: 2400}, parts: [{id: 'a', type: 'post', x: 0, h: 2400}, {id: 'b', type: 'shelf', x: 40, y: 900, w: 900, d: 400}]};
  const h1 = V.sceneHash(p);
  assert.match(h1, /^[0-9a-f]{8}$/);
  assert.equal(V.sceneHash(JSON.parse(JSON.stringify(p))), h1, '복사본도 같다');
  assert.equal(V.sceneHash({room: p.room, parts: p.parts.slice().reverse()}), h1, '부품 순서는 해시에 영향 없음');
  assert.notEqual(V.sceneHash({room: {w: 3200, d: 2000, h: 2500}, parts: p.parts}), h1, '천장 높이 변경');
  assert.notEqual(V.sceneHash({room: p.room, parts: [p.parts[0], Object.assign({}, p.parts[1], {w: 1000})]}), h1, '선반 폭 변경');
  assert.notEqual(V.sceneHash({room: p.room, parts: p.parts.slice(0, 1)}), h1, '부품 삭제');
  assert.equal(V.sceneHash({room: p.room, parts: [p.parts[0], Object.assign({}, p.parts[1], {mat: 'glass'})]}), h1, '재질은 치수가 아니므로 해시에 넣지 않는다');
  assert.match(V.sceneHash(null), /^[0-9a-f]{8}$/);
});

/* 작은 가짜 3D 장면: Group/Mesh/Line에 traverse와 visible만 있다 */
function fakeScene(){
  class Obj{ constructor(kind, userData){ this.children = []; this.parent = null; this.visible = true; this.userData = userData || {}; if(kind === 'mesh') this.isMesh = true; if(kind === 'line') this.isLine = true; this.material = {name: 'orig-' + (userData && (userData.idKey || userData.partId) || 'x')}; } add(...o){ o.forEach(c => { c.parent = this; this.children.push(c); }); return this; } traverse(f){ f(this); this.children.forEach(c => c.traverse(f)); } }
  const roomG = new Obj('group'), partsG = new Obj('group');
  const floor = new Obj('mesh', {idKey: 'floor'}), floor2 = new Obj('mesh', {idKey: 'floor'}), wall = new Obj('mesh', {idKey: 'wall:far'}), ceil = new Obj('mesh', {idKey: 'ceiling'}), base = new Obj('mesh', {idKey: 'base'});
  const disc = new Obj('mesh', {}), plan = new Obj('mesh', {overlay: true}), wire = new Obj('line', {overlay: true});
  roomG.add(floor, wall, ceil, floor2, base, disc, plan, wire);
  const part = new Obj('group', {partId: 'p-shelf'}), partMesh = new Obj('mesh', {}), ledBar = new Obj('mesh', {ledBar: true}), edge = new Obj('line', {});
  partMesh.add(edge); part.add(partMesh, ledBar); partsG.add(part);
  const post = new Obj('group', {partId: 'p-post'}), postMesh = new Obj('mesh', {}); post.add(postMesh); partsG.add(post);
  return {roomG, partsG, floor, floor2, wall, ceil, base, disc, plan, wire, part, partMesh, ledBar, edge, post, postMesh};
}
/* 가짜 렌더러·카메라·캔버스를 V에 붙인다. 렌더 호출마다 그때의 상태(크기·FOV·배경·타깃·재질 색)를 기록한다 */
function capturable(api, opt){
  const {V, context} = api, sc = fakeScene(), log = [], o = Object.assign({failAt: null}, opt);
  let size = {x: 800, y: 500}, pixel = 2, target = null;
  const vector = a => ({a, toArray(){ return this.a.slice(); }, fromArray(v){ this.a = v.slice(); }});
  class Color{ constructor(r, g, b){ if(typeof r === 'string'){ const c = rgb(r); this.r = c[0] / 255; this.g = c[1] / 255; this.b = c[2] / 255; } else if(g === undefined && typeof r === 'number'){ this.r = ((r >> 16) & 255) / 255; this.g = ((r >> 8) & 255) / 255; this.b = (r & 255) / 255; } else { this.r = r; this.g = g; this.b = b; } } getHexString(){ return [this.r, this.g, this.b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join(''); } }
  class Material{ constructor(p){ Object.assign(this, p); this.disposed = false; } dispose(){ this.disposed = true; } }
  class RT{ constructor(w, h, p){ Object.assign(this, {width: w, height: h, p, disposed: false}); } dispose(){ this.disposed = true; } }
  Object.assign(context.THREE, {Color, MeshBasicMaterial: Material, WebGLRenderTarget: RT, NearestFilter: 'nearest', RGBAFormat: 'rgba', UnsignedByteType: 'ubyte', LinearEncoding: 'linear', NoToneMapping: 'none', ACESFilmicToneMapping: 'aces'});
  const put = [];
  context.document = {createElement(tag){ assert.equal(tag, 'canvas'); return {width: 0, height: 0, getContext(){ return {createImageData(w, h){ return {width: w, height: h, data: new Uint8ClampedArray(w * h * 4)}; }, putImageData(img){ put.push(img); }}; }, toDataURL(type){ return 'data:' + type + ';base64,IDMAP'; }}; }};
  const applyMode = () => { log.push('applyMode:' + V.mode); V.scene.background = V.mode === 'render' ? 'bg-render' : 'bg-design'; };
  Object.assign(V, {ok: true, mode: 'design', scene: {background: 'bg-design'}, roomG: sc.roomG, partsG: sc.partsG, discs: [sc.disc], selObjs: [{visible: true}, {visible: false}], markG: {visible: true}, wallG: null,
    cam: {position: vector([1, 2, 3]), aspect: 1.6, fov: 36, updateProjectionMatrix(){}}, controls: {target: vector([0, 1, 0]), update(){}}, applyMode, applyLight(){},
    canvas: {toDataURL(type, q){ log.push('beauty:' + type); return 'data:' + type + ';base64,BEAUTY'; }},
    r: {toneMapping: 'aces', getSize(){ return Object.assign({}, size); }, getPixelRatio(){ return pixel; }, setPixelRatio(v){ pixel = v; }, setSize(x, y){ size = {x, y}; }, getRenderTarget(){ return target; }, setRenderTarget(t){ target = t; },
      render(scene, cam){
        if(o.failAt && o.failAt(size, log)) throw new Error('capture failure');
        log.push({render: true, size: Object.assign({}, size), pixel, fov: cam.fov, aspect: cam.aspect, bg: scene.background, target, tone: this.toneMapping,
          mats: {shelf: sc.partMesh.material.color ? sc.partMesh.material.color.getHexString() : sc.partMesh.material.name, post: sc.postMesh.material.color ? sc.postMesh.material.color.getHexString() : sc.postMesh.material.name, floor: sc.floor.material.color ? sc.floor.material.color.getHexString() : sc.floor.material.name},
          visible: {disc: sc.disc.visible, plan: sc.plan.visible, wire: sc.wire.visible, edge: sc.edge.visible, ledBar: sc.ledBar.visible, mark: V.markG.visible, sel: V.selObjs.map(x => x.visible)}});
      },
      readRenderTargetPixels(rt, x, y, w, h, buf){ assert.equal(rt, target); assert.equal(w, rt.width); assert.equal(h, rt.height); for(let row = 0; row < h; row++) for(let i = 0; i < w; i++){ const k = (row * w + i) * 4; buf[k] = row & 255; buf[k + 1] = i & 255; buf[k + 2] = 7; buf[k + 3] = 0; } }}
  });
  return {sc, log, put, sizeNow: () => size, pixelNow: () => pixel, targetNow: () => target};
}

test('V.snap(id:true): 같은 카메라로 2회 렌더(beauty → ID), 부위별 단색 재질·검정 배경·톤매핑 끔, 숨길 것 숨기고 끝나면 모두 복원', () => {
  const api = viewer(), {V, context} = api, f = capturable(api);
  context.S.cur.parts = [{id: 'p-shelf', type: 'shelf', x: 40, y: 900, w: 900, d: 400}, {id: 'p-post', type: 'post', x: 0, h: 2400}];
  const out = V.snap(256, 192, {mode: 'render', type: 'image/png', id: true, preset: '4:3'});
  /* 결과 모양 */
  assert.equal(out.beauty, 'data:image/png;base64,BEAUTY'); assert.equal(out.id, 'data:image/png;base64,IDMAP');
  assert.deepEqual(Object.keys(out.map), ['schema', 'width', 'height', 'background', 'entries']);
  assert.equal(out.map.schema, 'klant-idmap/1'); assert.equal(out.map.width, 256); assert.equal(out.map.height, 192); assert.equal(out.map.background, '#000000');
  assert.deepEqual(plain(out.map.entries.map(e => [e.id, e.kind, e.name])), [['floor', 'floor', '바닥'], ['wall:far', 'wall', '정면 벽'], ['ceiling', 'ceiling', '천장'], ['base', 'base', '걸레받이'], ['p-shelf', 'part', '선반 1'], ['p-post', 'part', '포스트 1']]);
  out.map.entries.forEach((e, i) => { assert.equal(e.hex, V.idColor(i)); assert.match(e.hex, /^#[0-9a-f]{6}$/); });
  assert.deepEqual(plain(out.cam), {pos: [1, 2, 3], tgt: [0, 1, 0], fov: 40, unit: 'm', mode: 'render'});
  assert.equal(out.meta.projectId, 'proj-1'); assert.equal(out.meta.projectName, '시험 방'); assert.ok(!isNaN(Date.parse(out.meta.capturedAt)) && /Z$/.test(out.meta.capturedAt));
  assert.deepEqual(plain(out.meta.camera), {pos: [1, 2, 3], tgt: [0, 1, 0], fov: 40, mm: {pos: [2600, 2000, 3000], tgt: [1600, 1000, 0]}}, '장면 m + 같은 시점의 방 좌표 mm(V.toMm)');
  assert.equal(out.meta.unit, 'm'); assert.deepEqual(plain(out.meta.room), {w: 3200, d: 2000, h: 2400}); assert.deepEqual(plain(out.cam).mm, undefined, 'cam(V.cameraSnapshot)은 바꾸지 않는다'); assert.deepEqual(plain(out.meta.size), [256, 192]); assert.equal(out.meta.sceneHash, V.sceneHash(context.S.cur));
  assert.equal(out.meta.preset, '4:3'); assert.equal(out.meta.fallback, false);
  /* 렌더 2회: 1회(beauty) 렌더 모드·회색 배경·FOV 40·픽셀비 1, 2회(ID) 렌더타깃·검정·톤매핑 끔·단색 재질 */
  const renders = f.log.filter(x => x.render); assert.equal(renders.length, 2);
  const [b, id] = renders;
  assert.deepEqual(b.size, {x: 256, y: 192}); assert.equal(b.pixel, 1); assert.equal(b.fov, 40); assert.equal(Math.round(b.aspect * 1000), 1333); assert.equal(b.target, null); assert.equal(b.tone, 'aces');
  assert.equal(b.bg.getHexString(), '8a8a8a', '바깥 배경은 변환 없는 중성 회색');
  assert.deepEqual(b.visible, {disc: false, plan: false, wire: false, edge: false, ledBar: true, mark: false, sel: [false, false]}, 'beauty: 디스크·평면도·윤곽·외곽선·선택 표시 숨김, LED 막대는 부품의 일부');
  assert.deepEqual(b.mats, {shelf: 'orig-x', post: 'orig-x', floor: 'orig-floor'}, 'beauty는 원래 재질');
  assert.equal(id.fov, 40); assert.equal(id.target.width, 256); assert.equal(id.target.height, 192); assert.equal(id.tone, 'none'); assert.equal(id.bg.getHexString(), '000000');
  assert.deepEqual(plain(id.target.p), {minFilter: 'nearest', magFilter: 'nearest', format: 'rgba', type: 'ubyte', encoding: 'linear', depthBuffer: true, stencilBuffer: false, samples: 0, generateMipmaps: false});
  assert.deepEqual(id.mats, {shelf: V.idColor(4).slice(1), post: V.idColor(5).slice(1), floor: V.idColor(0).slice(1)}, 'ID: 부품은 partId 색, 바닥은 floor 색');
  assert.deepEqual(id.visible, {disc: false, plan: false, wire: false, edge: false, ledBar: true, mark: false, sel: [false, false]});
  assert.equal(f.log.filter(x => x === 'beauty:image/png').length, 1);
  /* 픽셀 Y 뒤집기: WebGL 맨 아래 줄(row 0)이 PNG 맨 위 줄이 아니라 맨 아래 줄이 된다. 알파는 255 */
  assert.equal(f.put.length, 1); const img = f.put[0], row = 256 * 4;
  assert.equal(img.data[0], 191, '맨 위 줄 = WebGL row 191'); assert.equal(img.data[(191 * 256) * 4], 0, '맨 아래 줄 = WebGL row 0'); assert.equal(img.data[row * 5 + 4 * 9 + 1], 9, '열 순서는 그대로'); assert.equal(img.data[3], 255); assert.equal(img.data[img.data.length - 1], 255);
  /* 복원 */
  assert.equal(V.mode, 'design'); assert.equal(V.scene.background, 'bg-design'); assert.equal(V.r.toneMapping, 'aces'); assert.equal(f.targetNow(), null);
  assert.deepEqual(f.sizeNow(), {x: 800, y: 500}); assert.equal(f.pixelNow(), 2); assert.equal(V.cam.aspect, 1.6); assert.equal(V.cam.fov, 36);
  assert.deepEqual(V.selObjs.map(x => x.visible), [true, false]); assert.equal(V.markG.visible, true);
  const sc = f.sc; assert.deepEqual([sc.disc, sc.plan, sc.wire, sc.edge, sc.ledBar, sc.partMesh, sc.floor].map(x => x.visible), [true, true, true, true, true, true, true]);
  assert.equal(sc.partMesh.material.name, 'orig-x'); assert.equal(sc.floor.material.name, 'orig-floor'); assert.equal(sc.ledBar.material.name, 'orig-x');
  assert.ok(id.target.disposed, '렌더타깃 해제'); assert.equal(V.need, true);
  assert.deepEqual(f.log.filter(x => typeof x === 'string' && x.startsWith('applyMode')), ['applyMode:render', 'applyMode:design']);
});

test('V.snap(id:true): 2048×1536이 실패하면 1536×1152로 한 번 다시 찍고 meta.fallback=true, 폴백도 실패하면 오류·복원', () => {
  const api = viewer(), {V} = api, f = capturable(api, {failAt: size => size.x === 2048});
  const out = V.snap(2048, 1536, {mode: 'render', id: true, preset: '4:3'});
  assert.deepEqual(plain(out.meta.size), [1536, 1152]); assert.equal(out.meta.fallback, true); assert.equal(out.map.width, 1536); assert.equal(out.map.height, 1152);
  assert.equal(f.log.filter(x => x.render).length, 2); assert.deepEqual(f.sizeNow(), {x: 800, y: 500}); assert.equal(V.mode, 'design'); assert.equal(V.scene.background, 'bg-design');
  const api2 = viewer(), g = capturable(api2, {failAt: () => true});
  assert.throws(() => api2.V.snap(1536, 1152, {mode: 'render', id: true}), /capture failure/);
  assert.deepEqual(g.sizeNow(), {x: 800, y: 500}); assert.equal(api2.V.mode, 'design'); assert.equal(api2.V.scene.background, 'bg-design'); assert.equal(api2.V.r.toneMapping, 'aces'); assert.equal(g.sc.disc.visible, true);
});

test('V.snap(id:true): 16배수·긴 변 2048 검사, 부위 128개 초과면 ID 맵만 생략(meta.idSkipped), id 없는 호출은 예전처럼 문자열(jpeg 기본)', () => {
  const api = viewer(), {V, context} = api, f = capturable(api);
  assert.throws(() => V.snap(2050, 1536, {id: true}), /16의 배수/);
  assert.throws(() => V.snap(2048, 1540, {id: true}), /16의 배수/);
  assert.throws(() => V.snap(2064, 1536, {id: true}), /2048/);
  assert.throws(() => V.snap(4112, 1536, {id: true}), /4096/);
  assert.equal(f.log.filter(x => x.render).length, 0, '크기 검사에 걸리면 렌더하지 않는다');
  context.S.cur.parts = Array.from({length: 125}, (_, i) => ({id: 'p' + i, type: 'shelf', x: 0, y: i * 10, w: 900, d: 400}));   /* 면 4개 + 125 = 129 */
  const over = V.snap(2048, 1536, {mode: 'render', id: true, preset: '4:3'});
  assert.equal(over.beauty, 'data:image/png;base64,BEAUTY'); assert.equal(over.id, null); assert.equal(over.map, null); assert.deepEqual(plain(over.meta.idSkipped), {count: 129, limit: 128});
  assert.deepEqual(plain(over.meta.size), [2048, 1536]); assert.equal(over.cam.fov, 40);
  assert.equal(f.log.filter(x => x.render).length, 1, '한도 초과: beauty 1회만, ID 패스 없음'); assert.equal(f.put.length, 0); assert.equal(V.mode, 'design'); assert.equal(f.sc.disc.visible, true);
  context.S.cur.parts = context.S.cur.parts.slice(0, 124);
  const full = V.snap(2048, 1536, {mode: 'render', id: true}); assert.equal(full.map.entries.length, 128); assert.ok(!('idSkipped' in full.meta)); assert.equal(f.log.filter(x => x.render).length, 3);
  const u = V.snap(640, 400, {cam: {pos: [1, 2, 3], tgt: [0, 1, 0], fov: 36}, mode: 'render', q: .72});
  assert.equal(u, 'data:image/jpeg;base64,BEAUTY'); assert.equal(f.log.filter(x => x === 'beauty:image/jpeg').length, 1);
  assert.equal(V.snap(640, 400, {type: 'image/png'}), 'data:image/png;base64,BEAUTY');
});

test('idEntries: 공간 면(바닥·천장·벽·걸레받이) 다음 부품 순서, 같은 면의 여러 메쉬는 한 항목, 부품 이름은 종류별 번호', () => {
  const api = viewer(), {V, context} = api;
  context.S.cur.parts = [{id: 's1', type: 'shelf'}, {id: 'h1', type: 'hanger'}, {id: 's2', type: 'shelf'}, {id: 'd1', type: 'drawer'}, {id: 'x1', type: 'mystery'}];
  assert.deepEqual(plain(V.idEntries(context.S.cur)).map(e => e.id + '|' + e.kind + '|' + e.name), ['s1|part|선반 1', 'h1|part|행거바 1', 's2|part|선반 2', 'd1|part|서랍 1', 'x1|part|mystery 1'], '3D가 없으면 부품만');
  const sc = fakeScene(); Object.assign(V, {ok: true, roomG: sc.roomG});
  const list = V.idEntries(context.S.cur);
  assert.deepEqual(plain(list).slice(0, 4).map(e => e.id), ['floor', 'wall:far', 'ceiling', 'base'], 'floor 메쉬가 둘이어도 항목은 하나');
  assert.equal(list.length, 9); assert.ok(list.every(e => typeof e.id === 'string'));
  assert.deepEqual(plain(V.idEntries({parts: [{id: 7, type: 'post'}]})).slice(-1)[0], {id: '7', kind: 'part', name: '포스트 1'}, 'id는 문자열로');
});

test('가져온 벽(imported) 조각은 둘레 4면 외에 wall:inner 하나로 묶여 128 한도를 넘지 않는다', () => {
  const {V, context} = viewer();
  const position = () => ({x: 0, y: 0, z: 0, set(x, y, z){ Object.assign(this, {x, y, z}); }});
  class Group{ constructor(){ this.children = []; this.userData = {}; this.position = position(); this.visible = true; } add(...items){ items.forEach(i => { i.parent = this; }); this.children.push(...items); } remove(o){ this.children = this.children.filter(x => x !== o); } traverse(f){ f(this); this.children.forEach(x => x.traverse(f)); } }
  class Mesh extends Group{ constructor(geometry, material){ super(); this.isMesh = true; this.geometry = geometry; this.material = material; this.rotation = {}; } }
  class Geometry{ constructor(...dims){ this.dims = dims; this.attributes = {uv: {count: 0}}; } dispose(){} }
  class Material{ constructor(o){ Object.assign(this, o); this.userData = {}; } }
  class Light extends Group{ constructor(){ super(); this.target = {position: position()}; this.shadow = {mapSize: {set(){}}, camera: {}}; } }
  Object.assign(context.THREE, {Group, Mesh, LineSegments: Mesh, MeshStandardMaterial: Material, MeshBasicMaterial: Material, LineBasicMaterial: Material, PlaneGeometry: Geometry, BoxGeometry: Geometry, CircleGeometry: Geometry, EdgesGeometry: Geometry, SpotLight: Light, PointLight: Light});
  context.WALLS = {white: ['White', '#fff']}; context.col = x => x; context.floorTex = () => ({repeat: {set(){}}});
  const seg = (x0, x1, z0, z1, extra) => Object.assign({x0, x1, y0: 0, y1: 2700, z0, z1, g: 0}, extra);
  context.wallBoxes = () => [seg(-100, 4100, -120, 0, {far: true}), seg(-100, 0, 0, 3000, {left: true}), seg(1000, 1120, 0, 1500, {g: 0}), seg(1000, 1120, 1600, 3000, {g: 0}), seg(2000, 2100, 0, 3000, {g: 1}), seg(4000, 4100, 0, 3000, {right: true})];
  context.S.cur = {id: 'imp', wall: 'white', room: {w: 4000, d: 3000, h: 2700}, walls: {on: true}, parts: Array.from({length: 120}, (_, i) => ({id: 'p' + i, type: 'shelf'}))};
  Object.assign(V, {ok: true, ctx: {mats: new Map()}, roomG: new Group(), lightsG: new Group(), world: new Group(), key: {position: position(), target: {position: position()}, shadow: {camera: {updateProjectionMatrix(){}}}}, spots: [], applyMode(){}});
  V.buildRoom();
  assert.deepEqual(V.wallG.children.map(o => o.userData.idKey), ['wall:far', 'wall:left', 'wall:inner', 'wall:inner', 'wall:inner', 'wall:right'], '조각마다 번호가 아니라 둘레 4면 + 안쪽 하나');
  const list = plain(V.idEntries(context.S.cur)), walls = list.filter(e => e.kind === 'wall');
  assert.deepEqual(walls.map(e => e.id + '|' + e.name), ['wall:far|정면 벽', 'wall:left|왼쪽 벽', 'wall:inner|안쪽 벽', 'wall:right|오른쪽 벽']);
  assert.ok(list.length <= 128, '바닥·천장·벽 4 + 부품 120 = ' + list.length);
});

/* ───── 결과 무대(studio·video) — c_ui.js의 실제 applyStage·setStage·show를 가짜 화면 위에서 ───── */
const ui = read('src/c_ui.js'), head = read('src/head.html'), build = read('tools/build.js');
function sourceBetween(text, start, end){ const a = text.indexOf(start), b = text.indexOf(end, a + start.length); assert.ok(a >= 0 && b > a, 'actual source exists: ' + start); return text.slice(a, b); }
function stageHarness(){
  const calls = [], stages = [], node = () => ({hidden: false, dataset: {}, setAttribute(){}, removeAttribute(){}});
  const ctx = {
    S: {view: 'hub', stage: 'elev', stage3: 'design', cur: {id: 'p1', parts: []}, admin: true}, Site: {on: false},
    V: {ok: true, mode: 'design', applyMode(){ calls.push('applyMode:' + this.mode); }, applyLight(){}, getCam(){ return {pos: [1, 2, 3]}; }, putCam(c){ calls.push('putCam:' + c.pos[0]); }, fit(){}, load(){}},
    VIEWS: ['hub', 'projects', 'design', 'render', 'products', 'library', 'accounts', 'plugin'], PANE: {design: 'design', render: 'design'}, NAV: {design: 'design', render: 'render'},
    $$: () => [], $: () => node(), requestAnimationFrame(){}, drawNow(){}, renderDesign(){}, renderTop(){ calls.push('renderTop'); }, renderStage(){ calls.push('renderStage'); }, renderBar(){},
    renderHub(){}, renderProjects(){}, renderProducts(){}, renderLibrary(){}, renderAccounts(){}, renderPlug(){}, latestProject: () => null, setCur(){},
    window: {KS: {onStage: name => stages.push(name)}}, calls, stages
  };
  vm.createContext(ctx);
  vm.runInContext(sourceBetween(ui, 'function show(v){', 'function tidy(p)') + sourceBetween(ui, 'function applyStage(m){', '/* ───────── 치수 입력칸') + '\nthis.show = show; this.setStage = setStage; this.applyStage = applyStage;', ctx);
  return ctx;
}

test('Render 탭은 캡처(KS.lastCapture)가 있어야 열리고 VR은 아직 열리지 않는다. 무대가 바뀔 때마다 KS.onStage(name)이 불린다', () => {
  const a = stageHarness();
  a.show('design'); assert.deepEqual(a.stages, ['design']);
  assert.equal(a.setStage('studio'), false); assert.equal(a.S.stage, 'design', '캡처 없이는 Render로 가지 않는다');
  assert.equal(a.setStage('vr'), false); assert.equal(a.S.stage, 'design');
  a.window.KS.lastCapture = {beauty: 'data:image/png;base64,x'};
  assert.equal(a.setStage('studio'), true); assert.equal(a.S.stage, 'studio');
  assert.equal(a.setStage('video'), true); assert.equal(a.S.stage, 'video');
  assert.deepEqual(a.stages, ['design', 'studio', 'video']);
});

test('결과 무대는 3D 상태를 바꾸지 않는다: 렌더링 → Render → 3D 작업으로 돌아오면 렌더링에서 온 것처럼 카메라를 되돌린다', () => {
  const a = stageHarness(); a.window.KS.lastCapture = {};
  a.show('design'); a.setStage('render'); assert.equal(a.V.mode, 'render'); assert.deepEqual(plain(a.S.camDesign), {pos: [1, 2, 3]});
  a.calls.length = 0;
  a.setStage('studio'); assert.equal(a.S.stage, 'studio'); assert.equal(a.V.mode, 'render', 'Render 무대에서도 3D는 렌더링 모드 그대로'); assert.equal(a.S.stage3, 'render');
  assert.ok(!a.calls.some(c => c.startsWith('applyMode') || c.startsWith('putCam')), '결과 무대로 갈 때 3D 호출 없음');
  a.setStage('video'); assert.equal(a.V.mode, 'render'); assert.equal(a.S.stage3, 'render');
  a.setStage('design'); assert.equal(a.V.mode, 'design'); assert.ok(a.calls.includes('putCam:1'), '설계 카메라 복원'); assert.equal(a.S.camDesign, null);
  a.setStage('studio'); a.setStage('render'); assert.equal(a.V.mode, 'render'); assert.deepEqual(plain(a.S.camDesign), {pos: [1, 2, 3]}, '설계에서 렌더링으로 온 것으로 본다(결과 무대 경유)');
  a.setStage('elev'); assert.equal(a.S.stage, 'elev'); a.setStage('studio'); a.setStage('design'); assert.equal(a.V.mode, 'design');
  assert.ok(!('stage' in a.S.cur), '무대는 저장 값(S.cur)에 들어가지 않는다');
});

test('공간 초기화: 치수·벽·배치·campath를 비우고 캡처를 닫으며(KS.lastCapture null), 되돌리기로 같은 장면이 돌아오면 캡처가 되살아난다', () => {
  const calls = [], toasts = [], hash = p => JSON.stringify([p.room.w, p.room.d, p.room.h, (p.parts || []).map(x => x.id)]);
  const cap = {beauty: 'data:image/png;base64,x', meta: {projectId: 'p1'}};
  const ctx = {S: {stage: 'studio', stage3: 'render', cur: {id: 'p1', room: {w: 4000, d: 2500, h: 2600, walls: [{id: 'm1'}]}, wall: 'oak', walls: {on: true}, parts: [{id: 'a', type: 'post'}, {id: 'b', type: 'shelf'}], render: {cams: [{pos: [1]}]}, campath: {schema: 'klant-campath/1', points: [{t: 0}]}, acc: [{ref: 'x'}], name: '이름'}},
    V: {ok: false, sceneHash: hash}, window: {KS: {lastCapture: cap}}, calls, toasts,
    $$: () => [], inWork: () => true, blankProject: () => ({room: {w: 3200, d: 2000, h: 2400, left: true, right: true, base: 80, plan: null}, wall: 'white'}), fmt: String, h: (tag, a) => a,
    openDlg(title, body, foot){ ctx.dlg = {title, body, foot}; }, closeDlg(){ calls.push('closeDlg'); }, noteEdit(){ calls.push('noteEdit'); }, renderDesign(){ calls.push('renderDesign'); }, drawNow(){}, toast(m){ toasts.push(m); }, renderTop(){}
  };
  vm.createContext(ctx);
  vm.runInContext(sourceBetween(ui, 'function applyStage(m){', '/* ───────── 치수 입력칸') + sourceBetween(ui, 'function resetRoom(){', '/* 입면에서 끌어 옮기기') + '\nthis.resetRoom = resetRoom; this.reviveCapture = reviveCapture;', ctx);
  const before = JSON.parse(JSON.stringify(ctx.S.cur)), hashBefore = hash(before);
  ctx.resetRoom(); assert.equal(ctx.dlg.title, '현재 공간 초기화'); assert.match(ctx.dlg.body[0].text, /영상 경로가 지워지고[\s\S]*부품 2개[\s\S]*Render 캡처도 닫힙니다/);
  ctx.dlg.foot.find(b => b.text === '초기화').onclick();
  const p = ctx.S.cur;
  assert.deepEqual(plain(p.room), {w: 3200, d: 2000, h: 2400, left: true, right: true, base: 80, plan: null}); assert.equal(p.wall, 'white'); assert.ok(!('walls' in p)); assert.deepEqual(plain(p.parts), []); assert.deepEqual(plain(p.render.cams), []);
  assert.ok(!('campath' in p), 'Video 카메라 경로도 비운다'); assert.deepEqual(plain(p.acc), [{ref: 'x'}], '부속·이름은 둔다'); assert.equal(p.name, '이름');
  assert.equal(ctx.window.KS.lastCapture, null, '캡처는 닫힌다'); assert.equal(ctx.window.KS.captureUndo.capture, cap); assert.deepEqual(plain(ctx.window.KS.captureUndo), {capture: plain(cap), hash: hashBefore, projectId: 'p1'});
  assert.equal(ctx.S.stage, 'render', 'Render 무대에 있었으면 직전 3D 무대로'); assert.ok(calls.includes('noteEdit') && calls.includes('renderDesign') && calls.includes('closeDlg')); assert.match(toasts[0], /초기화했습니다/);
  /* 다른 장면에서는 되살지 않고, 되돌리기로 초기화 전 장면이 돌아오면 되살아난다 */
  assert.equal(ctx.reviveCapture(), false); assert.equal(ctx.window.KS.lastCapture, null);
  ctx.S.cur = Object.assign(before, {id: 'other'}); assert.equal(ctx.reviveCapture(), false, '다른 프로젝트면 안 살린다');
  ctx.S.cur.id = 'p1'; assert.equal(ctx.reviveCapture(), true); assert.equal(ctx.window.KS.lastCapture, cap); assert.equal(ctx.window.KS.captureUndo, null);
  assert.equal(ctx.reviveCapture(), false, '두 번 살리지 않는다');
});

test('프로젝트를 열면 다른 프로젝트의 캡처(lastCapture)·초기화 보관본(captureUndo)을 비운다(meta.projectId 기준), 초기화는 같은 프로젝트 캡처만 보관한다', () => {
  const ctx = {window: {KS: {}}};
  vm.createContext(ctx);
  vm.runInContext(sourceBetween(ui, 'function dropOtherCapture(id){', 'function openProject(p)') + '\nthis.drop = dropOtherCapture;', ctx);
  const K = ctx.window.KS, a = {beauty: 'data:image/png;base64,a', meta: {projectId: 'A'}};
  K.lastCapture = a; K.captureUndo = {capture: a, hash: 'h', projectId: 'A'};
  ctx.drop('A'); assert.equal(K.lastCapture, a, '같은 프로젝트를 다시 열면 둔다'); assert.ok(K.captureUndo);
  ctx.drop('B'); assert.equal(K.lastCapture, null, 'B를 열면 A 캡처를 닫는다'); assert.equal(K.captureUndo, null, 'A 보관본도 버린다(B에서 되살아나지 않게)');
  K.lastCapture = {beauty: 'x'}; ctx.drop('B'); assert.equal(K.lastCapture, null, 'projectId 없는 캡처도 비운다');
  /* setCur가 실제로 부른다 */
  assert.match(sourceBetween(ui, 'function setCur(p){', 'function dropOtherCapture'), /dropOtherCapture\(S\.cur\.id\)/);
  /* 초기화: 다른 프로젝트의 캡처가 남아 있으면 닫기만 하고 보관하지 않는다 */
  const ctx2 = {S: {stage: 'design', cur: {id: 'B', room: {}, parts: [], render: {cams: []}}}, V: {ok: false, sceneHash: () => 'h'}, window: {KS: {lastCapture: a}},
    $$: () => [], inWork: () => true, blankProject: () => ({room: {w: 3200, d: 2000, h: 2400}, wall: 'white'}), fmt: String, h: (tag, x) => x,
    openDlg(t, b, f){ ctx2.dlg = {f}; }, closeDlg(){}, noteEdit(){}, renderDesign(){}, drawNow(){}, toast(){}, renderTop(){}, applyStage(){}};
  vm.createContext(ctx2);
  vm.runInContext(sourceBetween(ui, 'function resetRoom(){', '/* 입면에서 끌어 옮기기') + '\nthis.resetRoom = resetRoom;', ctx2);
  ctx2.resetRoom(); ctx2.dlg.f.find(b => b.text === '초기화').onclick();
  assert.equal(ctx2.window.KS.lastCapture, null); assert.equal(ctx2.window.KS.captureUndo, undefined, '다른 프로젝트 캡처는 되살릴 보관본을 만들지 않는다');
});

test('Video 녹화 중(.vs-lock 있음)에는 문서 키 처리(Delete로 부품 삭제·Esc 선택 해제)를 전부 무시한다', () => {
  const src = sourceBetween(ui, "  document.addEventListener('keydown', e => {", "  window.addEventListener('pointermove'"), calls = [];
  const ctx = {lock: true, ELEV: {}, S: {sel: 'part-1', bay: null}, inWork: () => true, removePart: id => calls.push('remove:' + id), select: () => calls.push('select'), closeDlg(){}, renderElev(){},
    $: s => s === '.vs-lock' ? (ctx.lock ? {} : null) : (s === '#veil' ? {hidden: true} : null), document: {addEventListener: (t, f) => { ctx.handler = f; }}};
  vm.createContext(ctx); vm.runInContext(src, ctx);
  const key = k => ctx.handler({key: k, target: {tagName: 'BODY'}, preventDefault(){}});
  key('Delete'); key('Escape'); assert.deepEqual(calls, [], '녹화 중에는 삭제·선택 해제 없음');
  ctx.lock = false; key('Delete'); assert.deepEqual(calls, ['remove:part-1'], '잠금이 풀리면 Delete가 다시 동작');
});

test('WebGL이 없어도 결과 무대 전환은 터지지 않고 KS.onStage는 불린다', () => {
  const a = stageHarness(); a.V.ok = false; a.window.KS.lastCapture = {};
  a.show('design'); assert.equal(a.S.stage, 'elev');
  assert.equal(a.setStage('video'), true); assert.equal(a.S.stage, 'video'); assert.deepEqual(a.stages, ['elev', 'video']);
  delete a.window.KS.onStage; assert.equal(a.setStage('design'), true);   /* 결과 조각이 없으면 조용히 */
});

test('head.html: 결과 탭 두 묶음·마운트·캡처 주 버튼·공간 초기화 버튼·window.KS 선언, build.js: 새 조각이 c_ui.js 앞에', () => {
  assert.match(head, /<div class="seg" id="modeSeg"[^>]*>[\s\S]*?<\/div>\n\s*(<!--[^>]*-->\n\s*)?<div class="seg stage-tabs" id="resultTabs" aria-label="결과"><button type="button" data-stage="studio">Render<\/button><button type="button" data-stage="vr" disabled title="준비 중">VR<\/button><button type="button" data-stage="video">Video<\/button><\/div>/, '결과 묶음은 설계 묶음(#modeSeg) 바로 뒤');
  assert.ok(head.indexOf('id="stageTabs"') < head.indexOf('id="modeSeg"') && head.indexOf('id="modeSeg"') < head.indexOf('id="resultTabs"'));
  assert.match(head, /<div class="stage-body" id="stageBody">[\s\S]*<section id="stageStudio"[^>]*hidden[^>]*><\/section>\s*<section id="stageVideo"[^>]*hidden[^>]*><\/section>[\s\S]*<div class="rpanel" id="rpanel" hidden>/);
  assert.match(head, /<button type="button" class="btn" id="btnCapture"[^>]*>Render로 보내기\(캡처\)<\/button><button type="button" class="btn quiet" id="btnPng">PNG 저장<\/button>/);
  assert.match(head, /<div class="more-actions">[\s\S]*?<button type="button" class="btn quiet" id="roomReset">현재 공간 초기화<\/button><\/div><\/details>/);
  assert.ok(head.indexOf('<script>window.KS = window.KS || {};</script>') < head.indexOf('three@0.147.0/build/three.min.js'), 'KS는 three.js·조각보다 먼저');
  assert.match(head, /\.stage-body\.video #gl\{height:58%\}/); assert.match(head, /\.stage-video\{top:auto;height:42%/);
  assert.match(head, /\.design\[data-stage="studio"\] \.pal,\.design\[data-stage="studio"\] \.inspector\{display:none\}/, 'Render 무대는 양쪽 패널을 숨기고 전체 폭');
  assert.match(head, /\.design\[data-stage="studio"\] \.stage,[^{]*\{grid-column:1 \/ -1\}/); assert.match(ui, /dz\.dataset\.stage = st;/);
  const list = /let js = \[([^\]]+)\]/.exec(build)[1].split(',').map(s => s.trim().replace(/'/g, ''));
  assert.deepEqual(list, ['a_core.js', 'b_view.js', 'c_site.js', 'c_wall.js', 'c_draw.js', 'c_workflow.js', 'c_plug.js', 'c_adjust.js', 'c_studio.js', 'c_video.js', 'c_ai.js', 'c_ui.js']);
  list.forEach(f => assert.ok(fs.existsSync(path.join(root, 'src', f)), f));
  assert.match(ui, /window\.KS\.setStage = /); assert.match(ui, /K\.lastCapture = cap;[\s\S]*K\.studio\.open\(cap\); setStage\('studio'\)/);
  assert.match(ui, /function resetRoom\(\)[\s\S]*blankProject\(\)[\s\S]*delete p\.walls; p\.parts = \[\]; p\.render\.cams = \[\]; delete p\.campath;/);
  assert.match(head, /<p class="note" id="captureNote"><\/p>/); assert.ok(!/btnCapture" title="[^"]*2048/.test(head), '캡처 크기는 markup에 고정하지 않는다');
  assert.match(ui, /const sz = V\.snapSize\(rd\.size\); \$\('#btnCapture'\)\.title = '현재 구도를 ' \+ sz\.w \+ '×' \+ sz\.h/); assert.match(ui, /화각 40° 기준이라 지금 화면과 구도가 조금 다를 수 있습니다/);
  assert.match(ui, /부위가 ' \+ skip\.count \+ '개라 부위 선택은 쓸 수 없습니다\(한도 ' \+ skip\.limit \+ '\)\. 보정·저장은 됩니다\./); assert.match(ui, /function renderTop\(\)\{\n  reviveCapture\(\);/);
  assert.ok(!/S\.cur\.stage\s*=|cur\.stage\s*=/.test(ui), '무대는 저장 값에 넣지 않는다');
});
