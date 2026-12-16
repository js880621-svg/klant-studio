'use strict';
// 예시 모델 세트 1단계: 저장소 models/examples/*.glb 정적 파일을 예시 카탈로그(SAMPLE_CATALOG)에서 model.url로 읽는다.
// 실제 a_core.js·b_view.js를 vm으로 띄우고, 파일은 저장소의 실제 GLB를 읽는다(GLB는 3D디자인 기준 1 = 1 m).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const DIR = path.join(root, 'models/examples');
const coreSource = fs.readFileSync(path.join(root, 'src/a_core.js'), 'utf8').split('/* ───────── 이미지:')[0];
const viewSource = fs.readFileSync(path.join(root, 'src/b_view.js'), 'utf8');

function core(){
  const ctx = {console, Date, Math};
  vm.createContext(ctx);
  vm.runInContext(coreSource + '\nglobalThis.api={S,SAMPLE_CATALOG,EXAMPLE_MODELS,modelSnapshot,makeExample,bays,estimate,validateDesign,catFind,addBay,blankProject,copyItem:typeof copyItem==="function"?copyItem:undefined};})();', ctx);
  return ctx.api;
}
/* b_view.js를 THREE 없이 띄운다. 재질 확인용으로 THREE.Color·MeshStandardMaterial만 흉내 낸다 */
function viewer(extra){
  class Color{ constructor(h){ this.hex = h; } convertSRGBToLinear(){ return this; } }
  class MeshStandardMaterial{ constructor(o){ Object.assign(this, o); } }
  const context = Object.assign({ArrayBuffer, DataView, Uint8Array, TextDecoder, Map, Set, Math, Number, Promise, Error,
    S: {catalog: [], cur: {parts: [], cameras: []}}, MM: .001, POST: {w: 40, d: 30, gap: 10}, GLASS: {}, THICK: {},
    FIN: {titanium: {hex: '#8f8e8a'}, rosegold: {hex: '#c9a08d'}}, finHex: p => p.finish === 'rosegold' ? '#c9a08d' : '#8f8e8a',
    num: (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d, clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    rid: () => 'camera-test', lightingLength: p => p.ledLength || 0, THREE: {Vector2: class{}, Color, MeshStandardMaterial}}, extra || {});
  vm.createContext(context);
  vm.runInContext(viewSource + '\nthis.viewerAPI={V,checkedGlb,MODEL_URL,fetchModel,sizedModel,finishModel,finishMaterial,detailedPart};', context);
  return Object.assign(context.viewerAPI, {context});
}
const files = () => fs.readdirSync(DIR).filter(f => f.endsWith('.glb')).sort();
const arrayBuffer = file => { const b = fs.readFileSync(file); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
function glbJson(buf){ const d = new DataView(buf), n = d.getUint32(12, true); return JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n))); }
/* 노드 변환(TRS)을 곱해 POSITION 접근자 min/max 꼭짓점 8개의 바운딩 박스를 mm로 낸다(양자화 정규화 값 복원 포함) */
function bboxMm(json){
  const mul = (a, b) => { const o = new Array(16).fill(0); for(let c = 0; c < 4; c++) for(let r = 0; r < 4; r++) for(let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const trs = n => { if(n.matrix) return n.matrix; const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
    return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0, 2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1]; };
  const deq = (a, v) => !a.normalized ? v : ({5120: Math.max(v / 127, -1), 5121: v / 255, 5122: Math.max(v / 32767, -1), 5123: v / 65535})[a.componentType];
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const visit = (i, parent) => { const n = json.nodes[i], m = mul(parent, trs(n));
    if(n.mesh != null) json.meshes[n.mesh].primitives.forEach(p => { const a = json.accessors[p.attributes.POSITION], mn = a.min.map(v => deq(a, v)), mx = a.max.map(v => deq(a, v));
      for(let c = 0; c < 8; c++){ const v = [c & 1 ? mx[0] : mn[0], c & 2 ? mx[1] : mn[1], c & 4 ? mx[2] : mn[2]]; for(let k = 0; k < 3; k++){ const w = m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]; lo[k] = Math.min(lo[k], w); hi[k] = Math.max(hi[k], w); } } });
    (n.children || []).forEach(c => visit(c, m)); };
  json.scenes[json.scene || 0].nodes.forEach(i => visit(i, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  return {w: (hi[0] - lo[0]) * 1000, h: (hi[1] - lo[1]) * 1000, d: (hi[2] - lo[2]) * 1000};
}
const plain = v => JSON.parse(JSON.stringify(v));
const modelsOf = m => [m].concat((m.sizes || []).map(s => Object.assign({}, m, s)));

test('every example GLB in models/examples passes the app GLB check, stays under 1 MB and needs only mesh quantization', () => {
  const {checkedGlb} = viewer(), list = files();
  assert.equal(list.length, 17, '1단계 6개 + 2단계 캐비닛 10개·수전 1개');
  for(const f of list){
    assert.match(f, /^example_[a-z0-9-]+_[a-z0-9-]+(_[lr])?_v\d\d_quantize\.glb$/, f + ': 파일 이름 규칙');
    const buf = arrayBuffer(path.join(DIR, f));
    assert.ok(buf.byteLength <= 1024 * 1024, f + ': 1 MB 이하');
    const json = checkedGlb(buf);
    assert.deepEqual(plain(json.extensionsRequired || []), ['KHR_mesh_quantization'], f);
  }
  const total = list.reduce((s, f) => s + fs.statSync(path.join(DIR, f)).size, 0);
  assert.ok(total <= 6 * 1024 * 1024, '세트 합계 6 MB 이하');
});

test('example catalogue models point at files that exist, and each file box matches the written nominal size within 1 mm', () => {
  const a = core(), {MODEL_URL} = viewer(), used = new Set();
  const withModel = a.SAMPLE_CATALOG.filter(x => x.model);
  assert.deepEqual([...new Set(withModel.map(x => x.key))].sort(), ['cabinet', 'drawer', 'hanger', 'post', 'shelf-metal', 'shelf-wood']);
  for(const it of withModel){
    assert.equal(it.sample, true, it.code + ': 예시 꼬리표 유지');
    assert.equal(it.model.example, true); assert.equal(it.model.format, 'glb'); assert.equal(it.model.data, undefined, 'base64 본문을 품목에 두지 않는다');
    for(const m of modelsOf(it.model)){
      assert.match(m.url, MODEL_URL, m.url);
      const file = path.join(root, m.url); assert.ok(fs.existsSync(file), m.url + ' 파일 있음'); used.add(path.basename(file));
      const box = bboxMm(glbJson(arrayBuffer(file)));
      for(const k of ['w', 'h', 'd']) assert.ok(Math.abs(box[k] - m.nominal[k]) <= 1, `${m.url} ${k}: 파일 ${box[k].toFixed(2)} / 카탈로그 ${m.nominal[k]}`);
    }
    /* 붙는 모델(싱크 수전): 같은 예시 폴더의 파일이 있어야 한다 */
    for(const at of it.model.attach || []){ assert.match(at.url, MODEL_URL, at.url); assert.ok(fs.existsSync(path.join(root, at.url)), at.url); used.add(path.basename(at.url)); }
  }
  assert.deepEqual([...used].sort(), files(), '폴더의 파일을 모두 카탈로그가 쓴다');
});

test('static model paths are limited to the example folder: no scheme, parent folder, absolute path or query', async () => {
  const {MODEL_URL, fetchModel} = viewer({fetch: () => { throw new Error('fetch must not be called'); }});
  for(const bad of ['https://evil.example/models/examples/a.glb', '../x.glb', 'models/examples/../x.glb', '/models/examples/a.glb', 'models/examples/a.glb?x=1', 'models/examples/A.glb', 'models/examples/a.gltf', 'models/other/a.glb', '//evil.example/a.glb', 'data:model/gltf-binary;base64,AA'])
    assert.equal(MODEL_URL.test(bad), false, bad);
  await assert.rejects(fetchModel('https://evil.example/a.glb'), /허용하지 않는 모델 경로/);
  assert.equal(MODEL_URL.test('models/examples/example_post_h2400_v02_quantize.glb'), true);
});

test('a part reads its example model from the static path once, by same-origin fetch, through the GLB parser', async () => {
  const calls = [], buf = arrayBuffer(path.join(DIR, 'example_shelf-wood_w900_v01_quantize.glb'));
  const {V, detailedPart, context} = viewer({fetch: async (url, opts) => { calls.push([url, opts && opts.credentials]); return {ok: true, arrayBuffer: async () => buf}; }});
  const parsed = [];
  context.parseGlb = async (b, meta) => { parsed.push([b.byteLength, meta.url]); return {scene: {}, bounds: {}, size: {x: .9, y: .022, z: .4}, finishSlots: ['mat_body']}; };
  const model = core().EXAMPLE_MODELS['shelf-wood'];
  const part = {id: 's1', type: 'shelf', mat: 'wood', x: 220, w: 900, y: 1800, d: 400, model};
  assert.equal(detailedPart(part), null, '처음에는 읽는 동안 상자로 그린다');
  assert.equal(V.modelStatus(part).status, 'procedural', '예시 모델은 읽는 동안 다음 단계를 막지 않는다');
  await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(calls, [[model.url, 'same-origin']]);
  assert.deepEqual(parsed, [[buf.byteLength, model.url]]);
  assert.equal(V.modelCache.get(model.url).status, 'ready');
  assert.deepEqual(plain(V.modelStatus(part)), {status: 'ready', message: '예시 3D 모델 · 마감 색 적용'});
  assert.equal(V.modelStatus(Object.assign({}, part, {id: 's2', w: 600})).status, 'ready', '같은 파일은 다시 읽지 않고 늘이기 축(폭)만 맞춘다');
  assert.equal(calls.length, 1);
});

test('a missing example file falls back to the plain box without blocking, a registered model error still blocks', async () => {
  const {V, detailedPart} = viewer({fetch: async () => ({ok: false, status: 404})});
  const model = core().EXAMPLE_MODELS.hanger, part = {id: 'h', type: 'hanger', x: 220, w: 900, y: 1900, z: 280, model};
  detailedPart(part); await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0));
  assert.equal(V.modelCache.get(model.url).status, 'error');
  const s = V.modelStatus(part); assert.equal(s.status, 'procedural'); assert.equal(s.message, '기본 검토 형상 · 예시 3D 모델을 읽지 못해 상자로 표시합니다', '오류 원문(영어)은 화면에 내지 않는다');
  const own = Object.assign({}, model, {example: undefined});
  assert.equal(V.modelStatus(Object.assign({}, part, {model: own})).status, 'error');
});

test('fixed-size example models pick the file that fits the bay, otherwise show a box without the blocking fixed status', () => {
  const {V, sizedModel} = viewer(), m = core().EXAMPLE_MODELS['shelf-metal'];
  const shelf = w => ({id: 'm', type: 'shelf', mat: 'metal', x: 220, w, y: 1800, d: 400, model: m});
  assert.match(sizedModel(shelf(600), m).url, /shelf-metal_w600_v02/);
  assert.match(sizedModel(shelf(900), m).url, /shelf-metal_w900_v02/);
  for(const f of ['models/examples/example_shelf-metal_w600_v02_quantize.glb', 'models/examples/example_shelf-metal_w900_v02_quantize.glb']) V.modelCache.set(f, {status: 'ready', parsed: {finishSlots: ['mat_frame']}});
  assert.equal(V.modelStatus(shelf(600)).status, 'ready'); assert.equal(V.modelStatus(shelf(900)).status, 'ready');
  const odd = V.modelStatus(shelf(890));
  assert.equal(odd.status, 'procedural'); assert.equal(odd.message, '기본 검토 형상 · 예시 3D 모델은 폭 600 또는 900mm일 때만 보여 상자로 표시합니다');
  /* 예시가 아닌 등록 모델의 고정 규격 판정은 그대로 */
  assert.equal(V.modelStatus(Object.assign(shelf(890), {model: Object.assign({}, m, {example: false, sizes: undefined})})).status, 'fixed');
  const drawer = core().EXAMPLE_MODELS.drawer;
  V.modelCache.set(drawer.url, {status: 'ready', parsed: {finishSlots: ['mat_body', 'mat_door']}});
  assert.equal(V.modelStatus({type: 'drawer', w: 900, h: 560, d: 450, model: drawer}).status, 'ready', '서랍 깊이는 부품 값(기본 450)으로 늘린다');
  assert.equal(V.modelStatus({type: 'drawer', w: 600, h: 560, d: 450, model: drawer}).status, 'procedural');
});

test('the 3-tier example drawer model is used only for 3-tier drawers; 2- and 4-tier drawers show the box without blocking', () => {
  const {V} = viewer(), drawer = core().EXAMPLE_MODELS.drawer;
  assert.equal(drawer.rows, 3);
  V.modelCache.set(drawer.url, {status: 'ready', parsed: {finishSlots: ['mat_body']}});
  const part = rows => Object.assign({type: 'drawer', mat: 'wood', w: 900, h: 560, d: 450, model: drawer}, rows == null ? {} : {rows});
  assert.equal(V.modelStatus(part(3)).status, 'ready');
  assert.equal(V.modelStatus(part()).status, 'ready', '단 수가 없으면 기본 3단');
  for(const rows of [2, 4]){ const s = V.modelStatus(part(rows)); assert.equal(s.status, 'procedural', rows + '단'); assert.match(s.message, /예시 3D 모델은 3단일 때만 보여/); }
  const own = Object.assign({}, drawer, {example: false});
  assert.equal(V.modelStatus(Object.assign(part(2), {model: own})).status, 'fixed', '등록 모델은 고정 규격으로 알린다');
  assert.equal(core().modelSnapshot({model: drawer}).rows, 3, '배치한 부품에도 단 수 규격이 남는다');
});

test('placed parts keep the static model reference, sizes and example mark; copying a product keeps it too', () => {
  const a = core(), it = a.SAMPLE_CATALOG.find(x => x.key === 'shelf-metal'), snap = a.modelSnapshot(it);
  assert.equal(snap.url, it.model.url); assert.deepEqual(plain(snap.sizes), plain(it.model.sizes)); assert.equal(snap.example, true);
  snap.sizes[0].nominal.w = 1; assert.equal(it.model.sizes[0].nominal.w, 600, '스냅샷은 사본');
  const src = fs.readFileSync(path.join(root, 'src/a_core.js'), 'utf8');
  assert.match(src, /if\(\(src\.model\.ref \|\| src\.model\.url\) && !src\.model\.data && !src\.model\.dataUrl\) it\.model = copy\(src\.model\);/);
});

test('the example project has 900 mm bays so every example model shows in 3D, and no part is blocked', () => {
  const a = core(), {V} = viewer();
  a.S.catalog = a.SAMPLE_CATALOG; a.S.fin = 'titanium';
  const p = a.makeExample();
  assert.ok(a.bays(p).length >= 3); assert.ok(a.bays(p).every(b => b.w === 900), JSON.stringify(a.bays(p).map(b => b.w)));
  assert.equal(a.validateDesign(p).errors.length, 0);
  for(const part of p.parts) if(part.model) for(const m of modelsOf(part.model)) V.modelCache.set(m.url, {status: 'ready', parsed: {finishSlots: []}});
  const status = p.parts.map(part => [part.type + (part.mat ? '-' + part.mat : ''), V.modelStatus(Object.assign({}, part, {}))]);
  const ready = new Set(status.filter(([, s]) => s.status === 'ready').map(([k]) => k));
  assert.deepEqual([...ready].sort(), ['drawer-wood', 'hanger', 'post', 'shelf-metal', 'shelf-wood']);
  assert.ok(status.every(([k, s]) => s.status === 'ready' || (k === 'shelf-glass' && s.status === 'procedural')), JSON.stringify(status));
});

test('example models change only the 3D shape: the quote is the same with or without them', () => {
  const a = core(); a.S.fin = 'titanium';
  a.S.catalog = a.SAMPLE_CATALOG; const p = a.makeExample(), withModels = a.estimate(p);
  a.S.catalog = a.SAMPLE_CATALOG.map(x => Object.assign({}, x, {model: undefined}));
  const q = JSON.parse(JSON.stringify(p)); q.parts.forEach(x => { x.model = null; });
  const without = a.estimate(q), strip = e => JSON.stringify({total: e.total, lines: e.lines.map(l => [l.item.code, l.qty, l.amount, l.dimensions, l.finish])});
  assert.equal(strip(withModels), strip(without));
  assert.ok(withModels.total > 0);
});

test('material names apply the part finish: frame takes the metal finish, body and door take the part material, others stay', () => {
  const {finishModel, finishMaterial} = viewer();
  const ctx = {mats: new Map(), grain: {}};
  const mesh = names => ({isMesh: true, material: names.length === 1 ? {name: names[0]} : names.map(n => ({name: n}))});
  const tree = list => ({traverse(fn){ list.forEach(fn); }});
  const post = [mesh(['mat_frame']), mesh(['mat_seam'])], part = {type: 'post', finish: 'rosegold'};
  finishModel(tree(post), part, ctx);
  assert.equal(post[0].material.color.hex, '#c9a08d'); assert.equal(post[0].material.metalness, .82, '기본 상자 금속과 같은 재질');
  assert.equal(post[1].material.name, 'mat_seam', '어두운 띠는 원본');
  const drawer = [mesh(['mat_body', 'mat_door']), mesh(['mat_handle'])];
  finishModel(tree(drawer), {type: 'drawer', mat: 'wood', woodColor: '#806040', woodTex: null, w: 900, d: 400}, ctx);
  assert.equal(drawer[0].material[0].color.hex, '#806040'); assert.equal(drawer[0].material[1], drawer[0].material[0], '같은 마감은 재질 하나를 함께 쓴다');
  assert.equal(drawer[1].material.name, 'mat_handle', '손잡이는 원본');
  const top = [mesh(['mat_top']), mesh(['mat_leg'])];
  finishModel(tree(top), {type: 'drawer', mat: 'wood', woodColor: '#806040', woodTex: null, w: 900, d: 400}, ctx);
  assert.equal(top[0].material.color.hex, '#806040', '상판은 따로 고른 옵션이 없으면 몸통과 같은 마감'); assert.equal(top[1].material.color.hex, '#806040');
  assert.equal(finishMaterial('mat_glass', {mat: 'glass'}, ctx), null);
  assert.equal(finishMaterial('mat_body', {mat: 'glass'}, ctx), null);
  assert.equal(finishMaterial('mat_frame', {}, null), null, '재질 묶음이 없으면 원본 유지');
  /* 기본 상자(모델 없음)는 모델 경로를 타지 않는다 */
  const {detailedPart} = viewer();
  assert.equal(detailedPart({type: 'shelf', mat: 'wood', model: null}, ctx), null);
});
