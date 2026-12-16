'use strict';
// 예시 모델 세트 2단계: 새 부품 종류 cabinet(하부장·상부장·키큰장·옷장). 저장 형식·배치·견적·문 방향(거울)·수전 부착·예시 모델 폴백.
// 실제 a_core.js·b_view.js를 vm으로 띄운다(example-models.test.js와 같은 방식).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const coreSource = fs.readFileSync(path.join(root, 'src/a_core.js'), 'utf8').split('/* ───────── 이미지:')[0];
const viewSource = fs.readFileSync(path.join(root, 'src/b_view.js'), 'utf8');
const plain = v => v === undefined ? v : JSON.parse(JSON.stringify(v));
const same = (x, y, m) => assert.deepEqual(plain(x), plain(y), m);

function core(){
  const ctx = {console, Date, Math};
  vm.createContext(ctx);
  vm.runInContext(coreSource + '\nglobalThis.api={S,SAMPLE_CATALOG,EXAMPLE_MODELS,CABINET_WALL_Y,modelSnapshot,makeExample,bays,estimate,validateDesign,catFind,newPart,placeCabinet,paletteShows,proposeCatalogPlacement,swapPart,blankProject,describe,missingInfo,copyItem,stats};})();', ctx);
  ctx.api.S.catalog = ctx.api.SAMPLE_CATALOG;
  return ctx.api;
}
/* THREE 없이 detailedPart의 배치 계산만 보려고 Object3D를 흉내 낸다 */
class V3{ constructor(){ this.x = 0; this.y = 0; this.z = 0; } set(x, y, z){ this.x = x; this.y = y; this.z = z; return this; } }
class Obj{
  constructor(name){ this.name = name || ''; this.children = []; this.position = new V3(); this.scale = new V3().set(1, 1, 1); this.userData = {}; }
  add(...c){ c.forEach(x => { x.parent = this; this.children.push(x); }); }
  traverse(fn){ fn(this); this.children.forEach(c => c.traverse(fn)); }
  getObjectByName(n){ if(this.name === n) return this; for(const c of this.children){ const f = c.getObjectByName(n); if(f) return f; } return null; }
  clone(){ const o = new Obj(this.name); Object.assign(o.userData, this.userData); this.children.forEach(c => o.add(c.clone())); return o; }
}
function viewer(extra){
  class Color{ constructor(h){ this.hex = h; } convertSRGBToLinear(){ return this; } }
  class MeshStandardMaterial{ constructor(o){ Object.assign(this, o); } }
  const context = Object.assign({ArrayBuffer, DataView, Uint8Array, TextDecoder, Map, Set, Math, Number, Promise, Error, console: {warn(){}},
    S: {catalog: [], cur: {parts: [], cameras: []}}, MM: .001, POST: {w: 40, d: 30, gap: 10}, GLASS: {}, THICK: {},
    FIN: {titanium: {hex: '#8f8e8a'}}, finHex: () => '#8f8e8a', PV: {ok: false},
    num: (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d, clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    rid: () => 'camera-test', lightingLength: p => p.ledLength || 0, THREE: {Vector2: class{}, Color, MeshStandardMaterial, Group: Obj}}, extra || {});
  vm.createContext(context);
  vm.runInContext(viewSource + '\nthis.viewerAPI={V,sizedModel,detailedPart,mirrored,attachModels,finishMaterial,MODEL_URL};', context);
  return Object.assign(context.viewerAPI, {context});
}
const tick = async () => { for(let i = 0; i < 4; i++) await new Promise(r => setTimeout(r, 0)); };
const kitchen = a => a.blankProject({cat: 'kitchen', line: ''});
const place = (a, p, code, sel) => { const it = a.SAMPLE_CATALOG.find(x => x.code === code); const r = a.proposeCatalogPlacement(p, it, null, sel); assert.equal(r.valid, true, code + ': ' + r.err); p.parts = r.project.parts; return r.part; };

test('existing part types do not change: the dressing-room example quote, checks and part fields are the same with or without cabinet items', () => {
  const a = core(), p = a.makeExample(), withCab = a.estimate(p), v1 = a.validateDesign(p);
  a.S.catalog = a.SAMPLE_CATALOG.filter(x => x.key !== 'cabinet');
  const q = a.makeExample(), without = a.estimate(q), v2 = a.validateDesign(q);
  const strip = e => JSON.stringify({total: e.total, lines: e.lines.map(l => [l.item.code, l.qty, l.amount, l.dimensions, l.finish, l.finishName, l.hand])});
  assert.equal(strip(withCab), strip(without));
  assert.equal(JSON.stringify(v1.errors.map(e => e.code)), JSON.stringify(v2.errors.map(e => e.code)));
  assert.ok(p.parts.every(x => x.type !== 'cabinet' && !('hand' in x) && !('mount' in x)), '기존 부품에 새 키가 붙지 않는다');
  for(const t of ['post', 'shelf', 'hanger', 'drawer']){ const k = Object.keys(a.newPart(t, {})); assert.ok(!k.includes('hand') && !k.includes('mount'), t); assert.notEqual(a.newPart(t, {}).finish, '', t + ' 마감 기본값 유지'); }
});

test('example cabinet items: fixed size from the model, EA unit, sample mark, only one-door models pick a hinge side', () => {
  const a = core(), cabs = a.SAMPLE_CATALOG.filter(x => x.key === 'cabinet');
  assert.equal(cabs.length, 10);
  same(cabs.filter(x => /^KH-WR/.test(x.code)).map(x => x.size.w), [800, 1000, 1200], '옷장 3폭');
  for(const it of cabs){
    assert.equal(it.unit, 'EA'); assert.equal(it.sample, true); assert.ok(it.price > 0);
    same(plain(it.size), plain(it.model.nominal), it.code); same(plain(it.model.stretchAxes), [], '늘이지 않는다');
    same(plain(a.missingInfo(it, a.SAMPLE_CATALOG).map(x => x.key)), ['sample'], it.code);
  }
  same(cabs.filter(x => x.hinged).map(x => x.code).sort(), ['KH-KO06', 'KH-KT06']);
  assert.ok(cabs.filter(x => x.hinged).every(x => /_l_v\d\d_quantize\.glb$/.test(x.model.url)), '문 한쪽 모델은 경첩 왼쪽 파일');
  same(cabs.filter(x => x.mountY > 0).map(x => [x.code, x.mountY]), [['KH-KW08', 1400]]);
  const noSize = Object.assign({}, cabs[0], {size: null, model: null});
  assert.ok(a.missingInfo(noSize, []).some(x => x.key === 'dim'), '치수 없는 캐비닛 품목은 치수 미등록');
});

test('placing cabinets: against the front wall from the left wall, side by side, wall cabinet at 1400, no posts or bays made', () => {
  const a = core(), p = kitchen(a);
  const b1 = place(a, p, 'KH-KB12'), b2 = place(a, p, 'KH-KS12', b1.id), w1 = place(a, p, 'KH-KW08'), t1 = place(a, p, 'KH-KO06', b2.id);
  assert.equal(a.bays(p).length, 0); assert.ok(p.parts.every(x => x.type === 'cabinet'));
  same([b1.x, b1.y, b1.w, b1.h, b1.d, b1.mount], [0, 0, 1200, 850, 600, 'floor']);
  same([b2.x, b2.y, b2.mount], [1200, 0, 'floor']);
  same([w1.x, w1.y, w1.w, w1.h, w1.d, w1.mount], [0, 1400, 800, 720, 320, 'wall'], '상부장은 하부장과 높이가 겹치지 않아 왼쪽 벽부터');
  same([t1.x, t1.hand], [2400, 'L']);
  assert.equal(b1.hand, undefined, '양문은 경첩 방향이 없다');
  assert.equal(b1.attachmentMode, 'free'); assert.equal(b1.finish, '', '공통 금속 마감 대상이 아니다');
  assert.equal(b2.model.url, a.EXAMPLE_MODELS['base-sink'].url); same(plain(b2.model.attach), plain(a.EXAMPLE_MODELS['base-sink'].attach), '수전 연결도 배치한 부품에 남는다');
  assert.equal(a.validateDesign(p).errors.length, 0);
  /* 저장 형식: JSON으로 왕복해도 같은 값 */
  const saved = JSON.parse(JSON.stringify(p.parts.find(x => x.id === t1.id)));
  for(const k of ['type', 'x', 'y', 'w', 'h', 'd', 'mount', 'hand', 'code', 'catalogId']) same(saved[k], t1[k], k);
  assert.equal(a.describe(t1), '600 × 850 × 600 · 왼쪽 벽에서 2,400 · 경첩 왼쪽');
  const r = a.proposeCatalogPlacement(p, a.SAMPLE_CATALOG.find(x => x.code === 'KH-KB12'), null, null);
  assert.equal(r.valid, false); assert.match(r.err, /빈 자리가 없습니다/);
});

test('cabinet quote: one per piece at the example price, separate lines per hinge side, no metal finish name', () => {
  const a = core(), p = kitchen(a);
  const o1 = place(a, p, 'KH-KO06'), o2 = place(a, p, 'KH-KO06', o1.id), o3 = place(a, p, 'KH-KO06', o2.id); place(a, p, 'KH-KW08');
  p.parts.find(x => x.id === o3.id).hand = 'R';
  const e = a.estimate(p), one = e.lines.filter(l => l.item.code === 'KH-KO06');
  same(one.map(l => [l.qty, l.hand, l.amount, l.finishName]).sort(), [[1, 'R', 250000, ''], [2, 'L', 500000, '']]);
  assert.equal(e.total, 250000 * 3 + 280000); assert.equal(e.isComplete, true); assert.equal(e.sample, true);
});

test('cabinet positions are checked: wall cabinets hang at 1200 mm or higher, floor cabinets stand on the floor, overlaps are caught', () => {
  const a = core(), p = kitchen(a), b = place(a, p, 'KH-KB12'), w = place(a, p, 'KH-KW08');
  const at = (id, patch) => { const q = JSON.parse(JSON.stringify(p)); Object.assign(q.parts.find(x => x.id === id), patch); return a.validateDesign(q).errors.map(e => e.code); };
  assert.ok(at(w.id, {y: 1100}).includes('cabinet-wall-height'));
  same(at(w.id, {y: 1200}), []);
  assert.ok(at(b.id, {y: 100}).includes('cabinet-floor'));
  assert.ok(at(w.id, {y: 1200, x: 0}).length === 0);
  assert.ok(at(w.id, {y: 1200, h: 720, x: 0, mount: 'wall'}).length === 0);
  assert.ok(at(b.id, {x: 2500}).includes('room-bounds'), '오른쪽 벽을 넘으면 오류');
  const c = place(a, p, 'KH-KD06'); assert.ok(at(c.id, {x: 600}).includes('collision'), '하부장끼리 겹치면 오류');
});

test('swapping: a cabinet changes only to another cabinet, keeping its place and taking the new fixed size', () => {
  const a = core(), p = kitchen(a), b = place(a, p, 'KH-KO06'); p.parts[0].hand = 'R';
  const r = a.swapPart(p, p.parts[0], a.SAMPLE_CATALOG.find(x => x.code === 'KH-KT06'));
  assert.equal(r.err, undefined); same([r.part.x, r.part.w, r.part.h, r.part.d, r.part.hand, r.part.code], [0, 600, 2100, 600, 'R', 'KH-KT06']);
  const r2 = a.swapPart(p, p.parts[0], a.SAMPLE_CATALOG.find(x => x.code === 'KH-KB12'));
  assert.equal(r2.part.hand, undefined, '양문으로 바꾸면 경첩 방향을 지운다'); assert.equal(r2.part.w, 1200);
  assert.match(a.swapPart(p, p.parts[0], a.SAMPLE_CATALOG.find(x => x.code === 'KH-SM40')).err, /Kitchen 프로젝트에는 주방 캐비닛/, '팔레트 임시 규칙');
  const w = a.makeExample(), shelf = w.parts.find(x => x.type === 'shelf');
  assert.match(a.swapPart(w, shelf, a.SAMPLE_CATALOG.find(x => x.code === 'KH-KB12')).err, /주방 캐비닛은 Kitchen 프로젝트에서/);
  assert.match(a.swapPart(w, shelf, a.SAMPLE_CATALOG.find(x => x.code === 'KH-WR10')).err, /캐비닛 품목으로는 바꿀 수 없습니다/);
  const wr = a.blankProject({cat: 'wardrobe'}); wr.room.w = 3000; const o = place(a, wr, 'KH-WR08');
  assert.match(a.swapPart(wr, wr.parts[0], a.SAMPLE_CATALOG.find(x => x.code === 'KH-SM40')).err, /캐비닛은 캐비닛 품목으로만/);
  assert.equal(a.swapPart(wr, wr.parts[0], a.SAMPLE_CATALOG.find(x => x.code === 'KH-WR12')).part.w, 1200); assert.ok(o);
  assert.equal(b.id, p.parts[0].id);
});

test('hinge right mirrors the left-hinge model inside its box (scale.x = -1), left and two-door models are not mirrored', async () => {
  const a = core(), m = a.EXAMPLE_MODELS['base-1door'];
  const {V, detailedPart, mirrored} = viewer();
  const scene = new Obj('root'); scene.add(new Obj('part_door'));
  V.modelCache.set(m.url, {status: 'ready', model: m, parsed: {scene, bounds: {min: {x: -.3, y: 0, z: -.3}, max: {x: .3, y: .85, z: .3}}, size: {x: .6, y: .85, z: .6}, finishSlots: ['mat_body']}});
  const part = hand => ({id: 'c', type: 'cabinet', x: 1000, y: 0, w: 600, h: 850, d: 600, mount: 'floor', hand, model: m});
  assert.equal(mirrored(part('R'), m), true); assert.equal(mirrored(part('L'), m), false); assert.equal(mirrored(part(undefined), m), false);
  assert.equal(mirrored(part('R'), Object.assign({}, m, {mirror: false})), false);
  const L = detailedPart(part('L')), R = detailedPart(part('R'));
  const local = w => w.children[0];
  assert.ok(Math.abs(local(L).scale.x - 1) < 1e-9); assert.ok(Math.abs(local(L).position.x - .3) < 1e-9);
  assert.ok(Math.abs(local(R).scale.x + 1) < 1e-9, '오른쪽 경첩은 x 반전');
  /* 반전 뒤에도 같은 상자 [x, x + w]를 차지한다: 꼭짓점 min·max가 0..0.6 으로 간다 */
  const span = l => [-.3, .3].map(v => v * l.scale.x + l.position.x).sort((p, q) => p - q);
  same(span(local(R)).map(v => +v.toFixed(6)), [0, .6]); same(span(local(L)).map(v => +v.toFixed(6)), [0, .6]);
  same([R.position.x, R.position.y, R.position.z].map(v => +v.toFixed(6)), [1, 0, 0], '정면 벽(z 0)에 붙고 왼쪽 벽에서 1000mm');
  same(plain(V.modelStatus(part('R'))), {status: 'ready', message: '예시 3D 모델 · 마감 색 적용'});
});

test('the sink cabinet carries the faucet GLB on its pt_faucet node; a missing faucet file leaves the sink shown without blocking', async () => {
  const a = core(), m = a.EXAMPLE_MODELS['base-sink'], faucetUrl = m.attach[0].url;
  const sinkScene = () => { const s = new Obj('root'); const body = new Obj('base-sink_w1200'); body.add(new Obj('part_body'), new Obj('pt_faucet')); s.add(body); return s; };
  for(const ok of [true, false]){
    const calls = [];
    const {V, detailedPart, context, MODEL_URL} = viewer({fetch: async url => { calls.push(url); return ok ? {ok: true, arrayBuffer: async () => new ArrayBuffer(8)} : {ok: false}; }});
    assert.match(faucetUrl, MODEL_URL);
    context.parseGlb = async () => { const f = new Obj('faucet-root'); f.add(new Obj('part_sink')); return {scene: f, bounds: {}, size: {x: .04, y: .25, z: .2}, finishSlots: []}; };
    V.modelCache.set(m.url, {status: 'ready', model: m, parsed: {scene: sinkScene(), bounds: {min: {x: -.6, y: 0, z: -.3}, max: {x: .6, y: .85, z: .3}}, size: {x: 1.2, y: .85, z: .6}, finishSlots: ['mat_body']}});
    const part = {id: 's', type: 'cabinet', x: 0, y: 0, w: 1200, h: 850, d: 600, mount: 'floor', model: m};
    const first = detailedPart(part);
    assert.ok(first, '본체는 수전을 기다리지 않고 바로 그린다');
    assert.equal(first.getObjectByName('pt_faucet').children.length, 0);
    await tick();
    same(calls, [faucetUrl]);
    assert.equal(V.modelCache.get(faucetUrl).status, ok ? 'ready' : 'error');
    const again = detailedPart(part), pt = again.getObjectByName('pt_faucet');
    assert.equal(pt.children.length, ok ? 1 : 0, ok ? '수전이 pt_faucet 아래에 붙는다' : '수전이 없어도 싱크 하부장은 그린다');
    if(ok) assert.ok(pt.getObjectByName('part_sink'));
    assert.equal(V.modelStatus(part).status, 'ready');
    detailedPart(part); assert.equal(calls.length, 1, '수전 파일은 한 번만 읽는다');
  }
});

test('a cabinet whose example model cannot be read falls back to the box shape and does not block', async () => {
  const a = core(), m = a.EXAMPLE_MODELS['tall-pantry'];
  const {V, detailedPart} = viewer({fetch: async () => ({ok: false, status: 404})});
  const part = {id: 't', type: 'cabinet', x: 0, y: 0, w: 600, h: 2100, d: 600, mount: 'floor', hand: 'R', model: m};
  assert.equal(detailedPart(part), null); await tick();
  assert.equal(V.modelCache.get(m.url).status, 'error');
  same(plain(V.modelStatus(part)), {status: 'procedural', message: '기본 검토 형상 · 예시 3D 모델을 읽지 못해 상자로 표시합니다'});
  assert.equal(V.modelStatus(Object.assign({}, part, {w: 700})).status, 'procedural', '규격이 다르면 상자, 막지 않음');
  assert.equal(a.modelSnapshot({model: m}).url, m.url);
});

test('palette rule for now: Kitchen shows only kitchen cabinets, Walk-In & Wardrobe shows the dressing-room modules and wardrobes', () => {
  const a = core(), kit = kitchen(a), ward = a.blankProject({cat: 'wardrobe'});
  const codes = p => a.SAMPLE_CATALOG.filter(it => a.paletteShows(it, p)).map(it => it.code);
  same(codes(kit), ['KH-KB12', 'KH-KD06', 'KH-KO06', 'KH-KS12', 'KH-KH06', 'KH-KW08', 'KH-KT06']);
  same(codes(ward), a.SAMPLE_CATALOG.filter(it => it.key !== 'cabinet').map(it => it.code).concat(['KH-WR08', 'KH-WR10', 'KH-WR12']));
  const loose = {id: 'x', code: 'X', key: 'cabinet'};
  assert.equal(a.paletteShows(loose, kit), true); assert.equal(a.paletteShows(loose, ward), true, '파트 미지정 캐비닛은 두 곳 모두');
});

test('cabinet tops keep the model material; body, door and leg take the cabinet colour; other part types still repaint the top', () => {
  const {finishMaterial} = viewer(), ctx = {mats: new Map(), grain: {}};
  const cab = {type: 'cabinet', mat: 'wood', woodColor: '#334455', woodTex: null, w: 600, d: 600};
  assert.equal(finishMaterial('mat_top', cab, ctx), null, '상판은 원본');
  for(const slot of ['mat_body', 'mat_door', 'mat_leg']) assert.equal(finishMaterial(slot, cab, ctx).color.hex, '#334455', slot);
  assert.equal(finishMaterial('mat_top', {type: 'drawer', mat: 'wood', woodColor: '#806040', woodTex: null, w: 900, d: 400}, ctx).color.hex, '#806040', '서랍(PR #30)은 그대로');
});

test('a wall cabinet added while a base cabinet is selected hangs right above it at 1400; if that spot is taken it is refused', () => {
  const a = core(), p = kitchen(a), b1 = place(a, p, 'KH-KB12'), b2 = place(a, p, 'KH-KS12', b1.id);
  const w = place(a, p, 'KH-KW08', b2.id);
  same([w.x, w.y, w.mount], [b2.x, 1400, 'wall']);
  const r = a.proposeCatalogPlacement(p, a.SAMPLE_CATALOG.find(x => x.code === 'KH-KW08'), null, b2.id);
  assert.equal(r.valid, false); assert.match(r.err, /선택한 하부장 위에 이 상부장/);
  const w2 = place(a, p, 'KH-KW08', w.id); assert.equal(w2.x, w.x + w.w, '상부장을 고른 채 넣으면 그 오른쪽');
  const w3 = place(a, p, 'KH-KW08'); assert.equal(w3.x, 0, '선택이 없으면 왼쪽 벽부터');
});

test('typed codes follow the palette rule too, and a missing spot or a low ceiling says exactly why', () => {
  const a = core(), kit = kitchen(a), ward = a.makeExample(), it = c => a.SAMPLE_CATALOG.find(x => x.code === c);
  const r1 = a.proposeCatalogPlacement(ward, it('KH-KB12'), 0, null); assert.equal(r1.valid, false); assert.match(r1.err, /주방 캐비닛은 Kitchen 프로젝트에서 넣습니다/);
  const r2 = a.proposeCatalogPlacement(kit, it('KH-SM40'), 0, null); assert.equal(r2.valid, false); assert.match(r2.err, /Kitchen 프로젝트에는 주방 캐비닛\(하부장·상부장·키큰장\)만/);
  assert.equal(kit.parts.length, 0, '거절하면 바꾸지 않는다');
  const r3 = a.proposeCatalogPlacement(ward, it('KH-WR08'), 0, null); assert.equal(r3.valid, false);
  assert.match(r3.err, /빈 자리가 없습니다\. 칸을 지우거나 공간 폭을 늘린 뒤 다시 놓으세요\./, '예시 구성은 벽이 칸으로 다 찬다(자리 찾기 규칙은 맞음)');
  const wide = a.makeExample(); wide.room.w = 5000; assert.equal(a.proposeCatalogPlacement(wide, it('KH-WR08'), 0, null).valid, true, '공간을 넓히면 놓인다');
  const low = kitchen(a); low.room.h = 2000;
  assert.equal(a.proposeCatalogPlacement(low, it('KH-KW08'), null, null).err, '천장 높이가 부족합니다. 이 캐비닛은 바닥에서 아랫면 1,400 + 높이 720 = 2,120mm가 필요한데 공간 높이는 2,000mm입니다.');
  assert.match(a.proposeCatalogPlacement(low, it('KH-KT06'), null, null).err, /^천장 높이가 부족합니다\. 이 캐비닛은 높이 2,100mm가 필요한데/);
  assert.equal(a.proposeCatalogPlacement(low, it('KH-KB12'), null, null).valid, true);
});

/* 카탈로그·견적데이터팀 사례 K01–K04(work/web-data/klant-cabinet-cases-2026-12-16.json 사본): 줄 금액과 합계 단계 */
test('cabinet quote cases K01-K04 from the data team match estimate()', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/klant-cabinet-cases.json'), 'utf8'));
  assert.deepEqual(data.cases.map(c => c.id), ['K01', 'K02', 'K03', 'K04']);
  for(const c of data.cases){
    const a = core(), p = a.blankProject({cat: 'kitchen'}); p.terms = c.input.project.terms;
    for(const L of c.input.lines){
      const it = a.SAMPLE_CATALOG.find(x => x.code === L.code); assert.ok(it, c.id + ' ' + L.code);
      assert.equal(it.price, L.price, c.id + ' ' + L.code + ' 단가'); assert.equal(it.unit, L.unit);
      if(it.key === 'acc'){ p.acc.push({ref: it.id, qty: L.qty}); continue; }
      const type = it.key.indexOf('shelf') === 0 ? 'shelf' : it.key, base = {code: it.code, catalogId: it.id};
      if(L.unit === 'M'){ const len = type === 'post' ? {h: L.lengthMm} : {w: L.lengthMm}; p.parts.push(a.newPart(type, Object.assign(base, len, type === 'shelf' ? {mat: it.key.split('-')[1]} : {}))); }
      else for(let i = 0; i < L.qty; i++) p.parts.push(a.newPart(type, Object.assign({}, base, L.hand ? {hand: L.hand} : {})));
    }
    const e = a.estimate(p), amt = x => x.slice().sort((m, n) => m - n);
    same(amt(e.lines.map(l => l.amount)), amt(c.expected.lineAmounts), c.id + ' 줄 금액');
    assert.equal(e.unresolved.length, c.expected.unresolvedCount, c.id); assert.equal(e.isComplete, c.expected.isComplete, c.id);
    const s = e.summary; same({subtotal: s.subtotal, discount: s.discount, supply: s.supply, vat: s.vat, grand: s.grand, provisional: s.provisional, errors: s.errors},
      {subtotal: c.expected.summary.subtotal, discount: c.expected.summary.discount, supply: c.expected.summary.supply, vat: c.expected.summary.vat, grand: c.expected.summary.grand, provisional: c.expected.summary.provisional, errors: c.expected.summary.errors}, c.id + ' 합계');
    for(const L of c.input.lines.filter(x => x.hand)) assert.ok(e.lines.some(l => l.item.code === L.code && l.hand === L.hand && l.qty === L.qty), c.id + ' 경첩 줄');
  }
});
