'use strict';
// Render 탭 보정 수학(src/c_adjust.js)의 JS 참조 구현 검증. GLSL 셰이더는 같은 수식을 쓰며(FS_COLOR·FS_DETAIL), 브라우저 대조는 개발2팀 확인 기록에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function load(){
  const ctx = {Math, Number, Float32Array, Uint8Array, Uint8ClampedArray, Array, Object, console};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/c_adjust.js'), 'utf8') + '\nthis.api = RenderAdjust;', ctx);
  return ctx.api;
}
const A = load();
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, (msg || '') + ' got ' + a + ' expected ' + b);
const flatImage = (w, h, v) => { const buf = new Uint8ClampedArray(w * h * 4).fill(v); for(let i = 3; i < buf.length; i += 4) buf[i] = 255; return buf; };

test('neutral parameters leave every pixel unchanged (color + detail pass, 8-bit exact)', () => {
  const U = A.prepare(A.defaults()); assert.ok(A.isNeutral(U));
  const w = 7, h = 5, src = new Uint8ClampedArray(w * h * 4); for(let i = 0; i < src.length; i++) src[i] = (i * 37) % 256; for(let i = 3; i < src.length; i += 4) src[i] = 255;
  assert.deepEqual(Array.from(A.applyCPU(src, w, h, U, 1, null)), Array.from(src));
  for(const v of [0, .2, .5, .73, 1]) near(A.colorPixel(v, v, v, U)[0], v, 0, 'identity');
});
test('exposure +1 EV doubles linear light, -1 EV halves it, a disabled group is ignored, white stays clipped', () => {
  const U = A.prepare({exposure: 1});
  for(const v of [.1, .2, .35]) near(A.s2l(A.colorPixel(v, v, v, U)[0]), 2 * A.s2l(v), 1e-9, '+1EV');
  near(A.s2l(A.colorPixel(.5, .5, .5, A.prepare({exposure: -1}))[0]), A.s2l(.5) / 2, 1e-9, '-1EV');
  near(A.colorPixel(.3, .3, .3, A.prepare({exposure: 1}, {exposure: false}))[0], .3, 1e-12, 'disabled');
  near(A.colorPixel(1, 1, 1, U)[0], 1, 1e-12, 'white');
});
test('temperature warms (red up, blue down) and tint shifts green, symmetric in sign, linear gain 1.3 at +100', () => {
  const warm = A.colorPixel(.5, .5, .5, A.prepare({temp: 60})), cool = A.colorPixel(.5, .5, .5, A.prepare({temp: -60}));
  assert.ok(warm[0] > .5 && warm[2] < .5); near(warm[1], .5, 1e-9); assert.ok(cool[0] < .5 && cool[2] > .5);
  const mag = A.colorPixel(.5, .5, .5, A.prepare({tint: 50})), grn = A.colorPixel(.5, .5, .5, A.prepare({tint: -50}));
  assert.ok(mag[1] < .5 && grn[1] > .5); near(mag[0], .5, 1e-9); near(grn[2], .5, 1e-9);
  near(A.s2l(A.colorPixel(.4, .4, .4, A.prepare({temp: 100}))[0]), A.s2l(.4) * 1.3, 1e-9);
});
test('contrast expands around mid gray (0.5 fixed), negative contrast compresses', () => {
  const up = A.prepare({contrast: 50}), dn = A.prepare({contrast: -100});
  near(A.colorPixel(.5, .5, .5, up)[0], .5, 1e-9); near(A.colorPixel(.7, .7, .7, up)[0], .8, 1e-9); near(A.colorPixel(.3, .3, .3, up)[0], .2, 1e-9);
  near(A.colorPixel(.9, .9, .9, dn)[0], .7, 1e-9); near(A.colorPixel(.1, .1, .1, dn)[0], .3, 1e-9);
});
test('shadows lift dark pixels (formula value), highlights lower bright pixels, black and white stay in range', () => {
  const sh = A.prepare({shadows: 100}), hl = A.prepare({highlights: -100});
  const dark = A.colorPixel(.1, .1, .1, sh)[0], bright = A.colorPixel(.9, .9, .9, sh)[0];
  near(dark, .1 + .35 * .81 * .9, 1e-9); assert.ok(bright - .9 < dark - .1);
  const brightHL = A.colorPixel(.9, .9, .9, hl)[0], darkHL = A.colorPixel(.1, .1, .1, hl)[0];
  assert.ok(brightHL < .9); assert.ok(.1 - darkHL < .9 - brightHL);
  for(const v of [0, 1]) for(const U of [sh, hl]){ const o = A.colorPixel(v, v, v, U)[0]; assert.ok(o >= 0 && o <= 1); }
});
test('color balance acts on its own luminance zone; the mid zone leaves black and white alone', () => {
  const U = A.prepare({balance: {shadows: [0, 0, 0], mids: [100, 0, 0], highs: [0, 0, 0]}});
  near(A.colorPixel(0, 0, 0, U)[0], 0, 1e-9); near(A.colorPixel(1, 1, 1, U)[0], 1, 1e-9);
  const mid = A.colorPixel(.5, .5, .5, U); near(mid[0], .5 + .25 * .5, 1e-9); near(mid[1], .5, 1e-9);
  const S = A.prepare({balance: {shadows: [0, 0, 100], mids: [0, 0, 0], highs: [0, 0, 0]}});
  assert.ok(A.colorPixel(.2, .2, .2, S)[2] - .2 > A.colorPixel(.8, .8, .8, S)[2] - .8);
});
test('saturation -100 gives gray with the same luma, +100 doubles chroma, hue 180° turns red toward cyan, hue 0 is identity', () => {
  const g = A.colorPixel(.8, .3, .2, A.prepare({sat: -100})); near(g[0], g[1], 1e-9); near(g[1], g[2], 1e-9); near(g[0], A.luma(.8, .3, .2), 1e-9);
  const s = A.colorPixel(.6, .5, .5, A.prepare({sat: 100})); near(s[0] - s[1], 2 * (.6 - .5), 1e-9);
  const c = A.colorPixel(1, 0, 0, A.prepare({hue: 180})); assert.ok(c[0] < .05 && c[1] > .5 && c[2] > .5); near(c[1], c[2], .01);
  const z = A.colorPixel(.7, .2, .4, A.prepare({hue: 0})); near(z[0], .7, 1e-9); near(z[2], .4, 1e-9);
});
test('curve: identity points give an identity LUT (and no LUT at all), a raised mid point lifts mid tones and stays monotone', () => {
  const id = A.curveLUT([[0, 0], [1, 1]]); for(let i = 0; i < 256; i++) near(id[i], i / 255, 1e-6);   /* Float32 저장 오차 */
  assert.equal(A.prepare({curve: [[0, 0], [1, 1]]}).lut, null);
  const lut = A.curveLUT([[0, 0], [.5, .65], [1, 1]]); near(lut[128], .65, .01); for(let i = 1; i < 256; i++) assert.ok(lut[i] >= lut[i - 1], 'monotone at ' + i);
  assert.equal(lut[0], 0); assert.equal(lut[255], 1);
  const p = .5 * 255, i = Math.floor(p); near(A.lutAt(lut, .5), lut[i] + (lut[i + 1] - lut[i]) * (p - i), 1e-9);
  const U = A.prepare({curve: [[0, 0], [.5, .65], [1, 1]]}); near(A.colorPixel(.5, .5, .5, U)[0], .65, .01); near(A.colorPixel(1, 1, 1, U)[0], 1, 1e-12); near(A.colorPixel(0, 0, 0, U)[0], 0, 1e-12);
  // 켜기 끔 → 커브 무시
  assert.equal(A.prepare({curve: [[0, 0], [.5, .65], [1, 1]]}, {curve: false}).lut, null);
});
test('sharpen and toon leave a flat image unchanged; sharpen halos a step; toon darkens the step (overlay) or draws it on white (sketch); width 3 widens the line', () => {
  const w = 12, h = 6, flat = flatImage(w, h, 120);
  const U1 = A.prepare({sharpen: 100}), U2 = A.prepare({toon: {on: true, mode: 'overlay', strength: 100, threshold: 20, width: 1}});
  assert.deepEqual(Array.from(A.applyCPU(flat, w, h, U1, 1, null)), Array.from(flat));
  assert.deepEqual(Array.from(A.applyCPU(flat, w, h, U2, 1, null)), Array.from(flat));
  const step = new Uint8ClampedArray(w * h * 4); for(let y = 0; y < h; y++) for(let x = 0; x < w; x++){ const i = (y * w + x) * 4, v = x < 6 ? 40 : 200; step[i] = step[i + 1] = step[i + 2] = v; step[i + 3] = 255; }
  const at = (buf, x, y) => buf[(y * w + x) * 4];
  const sh = A.applyCPU(step, w, h, U1, 1, null); assert.ok(at(sh, 6, 2) > 200 && at(sh, 5, 2) < 40, 'sharpen halo'); assert.equal(at(sh, 0, 2), 40); assert.equal(at(sh, 11, 2), 200);
  const ov = A.applyCPU(step, w, h, U2, 1, null); assert.ok(at(ov, 6, 2) < 200 && at(ov, 5, 2) < 40, 'overlay darkens edge'); assert.equal(at(ov, 0, 2), 40);
  const U3 = A.prepare({toon: {on: true, mode: 'sketch', strength: 100, threshold: 20, width: 1}}), sk = A.applyCPU(step, w, h, U3, 1, null);
  assert.equal(at(sk, 0, 2), 255); assert.ok(at(sk, 6, 2) < 128, 'sketch line dark');
  const U4 = A.prepare({toon: {on: true, mode: 'sketch', strength: 100, threshold: 20, width: 3}}), wide = A.applyCPU(step, w, h, U4, 1, null);
  assert.ok(at(wide, 3, 2) < 255 && at(sk, 3, 2) === 255, 'width 3 widens the line');
  // toon.on=false 면 꺼짐
  assert.equal(A.prepare({toon: {on: false, mode: 'sketch', strength: 100, threshold: 20, width: 1}}).toon, null);
});
test('scope mask: coverage 0 pixels are byte-identical to the base, 255 equals the adjusted result, partial coverage lies between', () => {
  const w = 10, h = 4, n = w * h, base = new Uint8ClampedArray(n * 4); for(let i = 0; i < base.length; i++) base[i] = (i * 53) % 256; for(let i = 3; i < base.length; i += 4) base[i] = 255;
  const U = A.prepare({exposure: 1.5, contrast: 40, sat: 30, sharpen: 60, toon: {on: true, mode: 'overlay', strength: 80, threshold: 10, width: 2}});
  const full = A.applyCPU(base, w, h, U, 1, null), mask = new Uint8Array(n); for(let i = 0; i < n; i++) mask[i] = i % 3 === 0 ? 255 : (i % 3 === 1 ? 0 : 128);
  const out = A.applyCPU(base, w, h, U, 1, mask); let changedOutside = 0, changedInside = 0;
  for(let i = 0; i < n; i++) for(let c = 0; c < 3; c++){
    const j = i * 4 + c;
    if(mask[i] === 0 && out[j] !== base[j]) changedOutside++;
    if(mask[i] === 255){ assert.equal(out[j], full[j]); if(out[j] !== base[j]) changedInside++; }
    if(mask[i] === 128){ const lo = Math.min(base[j], full[j]), hi = Math.max(base[j], full[j]); assert.ok(out[j] >= lo - 1 && out[j] <= hi + 1); }
  }
  assert.equal(changedOutside, 0); assert.ok(changedInside > 0, 'adjustment really changed selected pixels');
});
test('featherMask keeps far pixels at 0, spreads the edge, r=0 copies', () => {
  const w = 20, h = 1, m = new Uint8Array(w); for(let x = 0; x < 8; x++) m[x] = 255;
  const f = A.featherMask(m, w, h, 3); assert.equal(f[0], 255); assert.ok(f[8] > 0 && f[8] < 255); assert.equal(f[11], 0); assert.equal(f[19], 0); assert.ok(f[7] >= f[8]);
  assert.deepEqual(Array.from(A.featherMask(m, w, h, 0)), Array.from(m));
});
test('GLSL sources carry the same constants as the reference implementation; group list and resetGroup', () => {
  for(const s of ['0.04045', '12.92', '0.055', '1.055', '2.4', '0.0031308', '0.2126,0.7152,0.0722', '0.35*uShadows', '0.25*(wS*uBalS', '0.299,0.587,0.114', '0.956', '0.621', '0.272', '0.647', '1.106', '1.703', '(x*255.0+0.5)/256.0']) assert.ok(A.FS_COLOR.includes(s), 'FS_COLOR has ' + s);
  for(const s of ['/16.0', 'sqrt(gx*gx+gy*gy)/4.0', 'uThreshold+0.15', 'b+(c-b)*m', 'texture2D(uMask,vUv).a']) assert.ok(A.FS_DETAIL.includes(s), 'FS_DETAIL has ' + s);
  assert.deepEqual(Array.from(A.GROUPS.map(g => g.k)), ['exposure', 'contrast', 'light', 'wb', 'balance', 'curve', 'hsl', 'sharpen', 'toon']);
  const P = Object.assign(A.defaults(), {exposure: 2, temp: 30, tint: -10, toon: {on: true, mode: 'sketch', strength: 10, threshold: 5, width: 2}});
  A.resetGroup(P, 'wb'); assert.equal(P.temp, 0); assert.equal(P.tint, 0); assert.equal(P.exposure, 2);
  A.resetGroup(P, 'toon'); assert.equal(P.toon.on, false); assert.equal(P.toon.mode, 'overlay');
});
test('protect boundary: feather only the selection, then subtract protection — protected pixels (>=128) never change, CPU path (scopeMaskFeathered + featherMask + applyCPU)', () => {
  const ctx = {Math, Number, String, Array, Object, Set, Map, Uint8Array, Uint8ClampedArray, Float32Array, Date, parseInt, isNaN, console};
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/c_studio.js'), 'utf8') + '\nthis.api = RenderStudio;', ctx); const R = ctx.api;
  const w = 64, h = 48, n = w * h, base = new Uint8ClampedArray(n * 4);
  for(let i = 0; i < n; i++){ const x = i % w, y = (i / w) | 0; base[i * 4] = (x * 4) & 255; base[i * 4 + 1] = (y * 5) & 255; base[i * 4 + 2] = ((x * y) >> 2) & 255; base[i * 4 + 3] = 255; }
  const prot = new Uint8Array(n); for(let y = 10; y < 30; y++) for(let x = 10; x < 30; x++) prot[y * w + x] = y === 10 ? 160 : 255;   // 위 가장자리는 부분 알파(≥128)
  const edit = new Uint8Array(n); for(let y = 20; y < 44; y++) for(let x = 20; x < 60; x++) edit[y * w + x] = 255;   // 보호와 겹치는 수정 영역
  const U = A.prepare({exposure: 1, temp: 30, sat: 40, sharpen: 60});
  const changed = (out, i) => [0, 1, 2].some(c => out[i * 4 + c] !== base[i * 4 + c]);
  for(const [scope, ed] of [['all', null], ['sel', edit]]){
    const mask = R.scopeMaskFeathered(scope, null, ed, prot, w, h, 3, A.featherMask), out = A.applyCPU(base, w, h, U, 1, mask);
    let protChanged = 0; for(let i = 0; i < n; i++) if(prot[i] >= 128 && changed(out, i)) protChanged++;
    assert.equal(protChanged, 0, scope + ': protected pixels changed');
    if(scope === 'sel'){
      let farOut = 0, inside = 0; for(let i = 0; i < n; i++){ const x = i % w, y = (i / w) | 0, d = Math.max(20 - x, x - 59, 20 - y, y - 43); if(d > 3 && changed(out, i)) farOut++; if(edit[i] && prot[i] < 128 && mask[i] === 255) inside++; }
      assert.equal(farOut, 0, 'nothing changes beyond 3px outside the selection'); assert.ok(inside > 300, 'selection interior gets full strength');
    }
  }
  assert.equal(R.scopeMaskFeathered('all', null, null, null, w, h, 3, A.featherMask), null, 'no mask at all = fast path');
});
test('노출 표기는 한글 단위(단): +0.50단, 0.00단, -1.00단 — 화면 안에 EV 영문 없음', () => {
  assert.equal(A.ITEMS.exposure.text(.5), '+0.50단'); assert.equal(A.ITEMS.exposure.text(0), '0.00단'); assert.equal(A.ITEMS.exposure.text(-1), '-1.00단');
  assert.doesNotMatch(A.ITEMS.exposure.text(1), /EV/);
});
