/* ───────── Render 탭 보정 엔진(KS.adjust) ─────────
   브라우저 보정: 노출·대비·하이라이트/섀도·색온도/틴트·색 균형(밝기 3단)·커브·색조/채도·선명도·툰 윤곽.
   같은 수식을 두 곳에 둔다. (1) JS 참조 구현 colorPixel()/detailPass() — node 시험(tests/render-adjust.test.js)이 검증한다.
   (2) GLSL 셰이더 2패스(1패스 색, 2패스 선명도·툰·범위 합성) — 미리보기(≤1100px)와 Save PNG(원본 크기)가 모두 이 엔진을 지난다(CSS 효과 저장이 아니다).
   WebGL이 없으면 같은 JS 함수로 2D 캔버스에 계산한다(느림). 범위 마스크(0~255 덮임)가 있으면 마스크 0인 픽셀은 바탕 픽셀을 그대로 둔다(변화 0).
   유료 API 호출 없음. 전역은 RenderAdjust 하나와 window.KS.adjust 만 만든다. */
const RenderAdjust = (() => {
'use strict';
const clamp01 = v => v < 0 ? 0 : (v > 1 ? 1 : v);
const clampN = (v, a, b) => { v = Number(v); if(!Number.isFinite(v)) v = 0; return v < a ? a : (v > b ? b : v); };
/* 패널 항목(슬라이더) 범위. 값은 UI 단위(EV, %, °)로 두고 prepare()에서 셰이더 단위로 바꾼다 */
const ITEMS = {
  exposure: {name: '노출', min: -3, max: 3, step: .05, text: v => (v > 0 ? '+' : '') + Number(v).toFixed(2) + '단'},   /* 1단 = 1 EV(빛 2배). 화면 글은 한글(DESIGN.md) */
  contrast: {name: '대비', min: -100, max: 100, step: 1},
  highlights: {name: '하이라이트', min: -100, max: 100, step: 1},
  shadows: {name: '섀도', min: -100, max: 100, step: 1},
  temp: {name: '색온도', min: -100, max: 100, step: 1, low: '차갑게', high: '따뜻하게'},
  tint: {name: '틴트', min: -100, max: 100, step: 1, low: '초록', high: '자홍'},
  hue: {name: '색조', min: -180, max: 180, step: 1, text: v => v + '°'},
  sat: {name: '채도', min: -100, max: 100, step: 1},
  sharpen: {name: '선명도', min: 0, max: 100, step: 1}
};
/* 항목별 켜기/초기화 단위 */
const GROUPS = [
  {k: 'exposure', name: '노출', items: ['exposure']},
  {k: 'contrast', name: '대비', items: ['contrast']},
  {k: 'light', name: '하이라이트 · 섀도', items: ['highlights', 'shadows']},
  {k: 'wb', name: '색온도 · 틴트', items: ['temp', 'tint']},
  {k: 'balance', name: '색 균형', items: []},
  {k: 'curve', name: '커브', items: []},
  {k: 'hsl', name: '색조 · 채도', items: ['hue', 'sat']},
  {k: 'sharpen', name: '선명도', items: ['sharpen']},
  {k: 'toon', name: '툰 윤곽', items: []}
];
const ZONES = [['shadows', '어두운 곳'], ['mids', '중간'], ['highs', '밝은 곳']];
const defaults = () => ({exposure: 0, contrast: 0, highlights: 0, shadows: 0, temp: 0, tint: 0, hue: 0, sat: 0, sharpen: 0,
  balance: {shadows: [0, 0, 0], mids: [0, 0, 0], highs: [0, 0, 0]}, curve: [[0, 0], [1, 1]],
  toon: {on: false, mode: 'overlay', strength: 60, threshold: 25, width: 1}});
const allOn = () => { const e = {}; GROUPS.forEach(g => { e[g.k] = true; }); return e; };
/* 그룹 하나만 기본값으로 */
function resetGroup(P, k){
  const d = defaults(), g = GROUPS.find(x => x.k === k); if(!g) return P;
  g.items.forEach(i => { P[i] = d[i]; });
  if(k === 'balance') P.balance = d.balance; if(k === 'curve') P.curve = d.curve; if(k === 'toon') P.toon = d.toon;
  return P;
}
const isIdentityCurve = pts => !Array.isArray(pts) || pts.length < 2 || (pts.length === 2 && Math.abs(pts[0][0]) < 1e-9 && Math.abs(pts[0][1]) < 1e-9 && Math.abs(pts[1][0] - 1) < 1e-9 && Math.abs(pts[1][1] - 1) < 1e-9);
/* 커브 → 256칸 LUT. 단조 3차(Fritsch–Carlson) 보간, 값은 8비트로 양자화해 GL LUT 텍스처와 같은 값이 되게 한다 */
function curveLUT(points){
  let pts = (Array.isArray(points) ? points : []).filter(p => Array.isArray(p) && p.length >= 2).map(p => [clamp01(Number(p[0]) || 0), clamp01(Number(p[1]) || 0)]).sort((a, b) => a[0] - b[0]);
  if(!pts.length) pts = [[0, 0], [1, 1]];
  if(pts[0][0] > 0) pts.unshift([0, pts[0][1]]); if(pts[pts.length - 1][0] < 1) pts.push([1, pts[pts.length - 1][1]]);
  const xs = [], ys = []; pts.forEach(p => { if(xs.length && p[0] - xs[xs.length - 1] < 1e-6) ys[ys.length - 1] = p[1]; else { xs.push(p[0]); ys.push(p[1]); } });
  const n = xs.length, lut = new Float32Array(256), q = v => Math.round(clamp01(v) * 255) / 255;
  if(n < 2){ lut.fill(q(ys[0])); return lut; }
  const d = [], m = new Array(n);
  for(let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for(let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for(let i = 0; i < n - 1; i++){
    if(d[i] === 0){ m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if(s > 9){ const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  for(let i = 0; i < 256; i++){
    const x = i / 255; let j = 0; while(j < n - 2 && x > xs[j + 1]) j++;
    const hgt = xs[j + 1] - xs[j], t = hgt > 0 ? (x - xs[j]) / hgt : 0, t2 = t * t, t3 = t2 * t;
    lut[i] = q((2 * t3 - 3 * t2 + 1) * ys[j] + (t3 - 2 * t2 + t) * hgt * m[j] + (-2 * t3 + 3 * t2) * ys[j + 1] + (t3 - t2) * hgt * m[j + 1]);
  }
  return lut;
}
/* GL의 256폭 LINEAR 텍스처를 (x*255+.5)/256 에서 읽는 것과 같은 보간 */
function lutAt(lut, x){ const p = clamp01(x) * 255, i = Math.floor(p); if(i >= 255) return lut[255]; const f = p - i; return lut[i] + (lut[i + 1] - lut[i]) * f; }
/* UI 값(P)과 켜기 상태(enabled) → 셰이더·참조 구현이 같이 쓰는 계수 */
function prepare(P, enabled){
  P = Object.assign(defaults(), P || {}); const on = Object.assign(allOn(), enabled || {});
  const t = on.wb ? clampN(P.temp, -100, 100) / 100 : 0, u = on.wb ? clampN(P.tint, -100, 100) / 100 : 0, k = on.contrast ? clampN(P.contrast, -100, 100) / 100 : 0;
  const bal = ['shadows', 'mids', 'highs'].map(z => (on.balance && P.balance && Array.isArray(P.balance[z]) ? P.balance[z] : [0, 0, 0]).map(v => clampN(v, -100, 100) / 100));
  const hue = on.hsl ? clampN(P.hue, -180, 180) * Math.PI / 180 : 0;
  const curve = on.curve ? P.curve : null, toon = on.toon && P.toon && P.toon.on ? P.toon : null;
  return {
    gain: on.exposure ? Math.pow(2, clampN(P.exposure, -3, 3)) : 1,
    wb: [1 + .3 * t, 1 - .2 * u, 1 - .3 * t],
    contrast: k >= 0 ? 1 + k : 1 + .5 * k,
    shadows: on.light ? clampN(P.shadows, -100, 100) / 100 : 0, highlights: on.light ? clampN(P.highlights, -100, 100) / 100 : 0,
    bal, sat: on.hsl ? 1 + clampN(P.sat, -100, 100) / 100 : 1, hueCos: Math.cos(hue), hueSin: Math.sin(hue), hueOn: hue !== 0,
    lut: curve && !isIdentityCurve(curve) ? curveLUT(curve) : null,
    sharpen: on.sharpen ? clampN(P.sharpen, 0, 100) / 100 * 1.2 : 0,
    toon: toon ? {mode: toon.mode === 'sketch' ? 'sketch' : 'overlay', strength: clampN(toon.strength, 0, 100) / 100, threshold: clampN(toon.threshold, 0, 100) / 100, width: Math.round(clampN(toon.width, 1, 3))} : null
  };
}
const isNeutralColor = U => U.gain === 1 && U.wb[0] === 1 && U.wb[1] === 1 && U.wb[2] === 1 && U.contrast === 1 && U.shadows === 0 && U.highlights === 0 && U.bal.every(z => z.every(v => v === 0)) && U.sat === 1 && !U.hueOn && !U.lut;
const isNeutral = U => isNeutralColor(U) && U.sharpen === 0 && !U.toon;
/* ── 참조 구현(1패스: 색). 입력·출력 0~1 sRGB. GLSL FS_COLOR 와 같은 순서·수식 ── */
const s2l = c => c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4);
const l2s = c => c <= .0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - .055;
const luma = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;
const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function colorPixel(r, g, b, U, out){
  out = out || [0, 0, 0];
  if(isNeutralColor(U)){ out[0] = r; out[1] = g; out[2] = b; return out; }
  r = l2s(clamp01(s2l(r) * U.gain * U.wb[0])); g = l2s(clamp01(s2l(g) * U.gain * U.wb[1])); b = l2s(clamp01(s2l(b) * U.gain * U.wb[2]));
  r = clamp01(.5 + (r - .5) * U.contrast); g = clamp01(.5 + (g - .5) * U.contrast); b = clamp01(.5 + (b - .5) * U.contrast);
  const Y = luma(r, g, b), wS = (1 - Y) * (1 - Y), wH = Y * Y, wM = Math.max(0, 1 - wS - wH);
  const dS = .35 * U.shadows * wS, dH = .35 * U.highlights * wH;
  r += dS * (dS > 0 ? 1 - r : r); g += dS * (dS > 0 ? 1 - g : g); b += dS * (dS > 0 ? 1 - b : b);
  r += dH * (dH > 0 ? 1 - r : r); g += dH * (dH > 0 ? 1 - g : g); b += dH * (dH > 0 ? 1 - b : b);
  const B = U.bal;
  r += .25 * (wS * B[0][0] + wM * B[1][0] + wH * B[2][0]); g += .25 * (wS * B[0][1] + wM * B[1][1] + wH * B[2][1]); b += .25 * (wS * B[0][2] + wM * B[1][2] + wH * B[2][2]);
  const Y2 = luma(r, g, b); r = Y2 + (r - Y2) * U.sat; g = Y2 + (g - Y2) * U.sat; b = Y2 + (b - Y2) * U.sat;
  if(U.hueOn){
    const Yq = .299 * r + .587 * g + .114 * b, I = .596 * r - .274 * g - .322 * b, Q = .211 * r - .523 * g + .312 * b;
    const I2 = I * U.hueCos - Q * U.hueSin, Q2 = I * U.hueSin + Q * U.hueCos;
    r = Yq + .956 * I2 + .621 * Q2; g = Yq - .272 * I2 - .647 * Q2; b = Yq - 1.106 * I2 + 1.703 * Q2;
  }
  r = clamp01(r); g = clamp01(g); b = clamp01(b);
  if(U.lut){ r = lutAt(U.lut, r); g = lutAt(U.lut, g); b = lutAt(U.lut, b); }
  out[0] = clamp01(r); out[1] = clamp01(g); out[2] = clamp01(b); return out;
}
/* src → dst (RGBA 바이트, 길이 n*4). 8비트 양자화는 GL 1패스 렌더타깃(RGBA8)과 같다 */
function colorPass(src, dst, n, U){
  const o = [0, 0, 0], bypass = isNeutralColor(U);
  for(let i = 0; i < n * 4; i += 4){
    if(bypass){ dst[i] = src[i]; dst[i + 1] = src[i + 1]; dst[i + 2] = src[i + 2]; dst[i + 3] = 255; continue; }
    colorPixel(src[i] / 255, src[i + 1] / 255, src[i + 2] / 255, U, o);
    dst[i] = Math.round(o[0] * 255); dst[i + 1] = Math.round(o[1] * 255); dst[i + 2] = Math.round(o[2] * 255); dst[i + 3] = 255;
  }
  return dst;
}
/* ── 참조 구현(2패스: 선명도 → 툰 윤곽 → 범위 합성). col=1패스 결과, base=바탕(보정 전) 픽셀, mask=0~255 덮임(없으면 null). rad=표본 간격(px, 정수) ── */
function detailPass(col, base, dst, w, h, U, rad, mask){
  rad = Math.max(1, Math.round(rad || 1));
  const toon = U.toon, sharp = U.sharpen, L = toon ? new Float32Array(w * h) : null;
  if(L) for(let i = 0, n = w * h; i < n; i++) L[i] = luma(col[i * 4] / 255, col[i * 4 + 1] / 255, col[i * 4 + 2] / 255);
  const idx = (x, y) => { x = x < 0 ? 0 : (x >= w ? w - 1 : x); y = y < 0 ? 0 : (y >= h ? h - 1 : y); return y * w + x; };
  const edge = (x, y) => {
    const l = (dx, dy) => L[idx(x + dx * rad, y + dy * rad)];
    const gx = -l(-1, -1) - 2 * l(-1, 0) - l(-1, 1) + l(1, -1) + 2 * l(1, 0) + l(1, 1);
    const gy = -l(-1, -1) - 2 * l(0, -1) - l(1, -1) + l(-1, 1) + 2 * l(0, 1) + l(1, 1);
    return Math.sqrt(gx * gx + gy * gy) / 4;
  };
  const W9 = [1, 2, 1, 2, 4, 2, 1, 2, 1];
  for(let y = 0; y < h; y++) for(let x = 0; x < w; x++){
    const i = (y * w + x) * 4; let r = col[i] / 255, g = col[i + 1] / 255, b = col[i + 2] / 255;
    if(sharp > 0){
      let br = 0, bg = 0, bb = 0, k = 0;
      for(let dy = -1; dy <= 1; dy++) for(let dx = -1; dx <= 1; dx++){ const j = idx(x + dx * rad, y + dy * rad) * 4, wgt = W9[k++]; br += col[j] * wgt; bg += col[j + 1] * wgt; bb += col[j + 2] * wgt; }
      br /= 16 * 255; bg /= 16 * 255; bb /= 16 * 255;
      r += sharp * (r - br); g += sharp * (g - bg); b += sharp * (b - bb);
    }
    if(toon){
      let e = edge(x, y);
      if(toon.width > 1){ const d = (toon.width - 1) * rad; e = Math.max(e, edge(x + d, y), edge(x - d, y), edge(x, y + d), edge(x, y - d)); }
      const ed = smoothstep(toon.threshold, toon.threshold + .15, e) * toon.strength;
      if(toon.mode === 'overlay'){ r *= 1 - ed; g *= 1 - ed; b *= 1 - ed; } else { r = g = b = 1 - ed; }
    }
    r = clamp01(r); g = clamp01(g); b = clamp01(b);
    if(mask){ const m = mask[y * w + x] / 255, pr = base[i] / 255, pg = base[i + 1] / 255, pb = base[i + 2] / 255; r = pr + (r - pr) * m; g = pg + (g - pg) * m; b = pb + (b - pb) * m; }
    dst[i] = Math.round(r * 255); dst[i + 1] = Math.round(g * 255); dst[i + 2] = Math.round(b * 255); dst[i + 3] = 255;
  }
  return dst;
}
/* 2D 폴백·시험용: base(RGBA 바이트) 전체를 한 번에 */
function applyCPU(base, w, h, U, rad, mask){
  const n = w * h, mid = new Uint8ClampedArray(n * 4), out = new Uint8ClampedArray(n * 4);
  colorPass(base, mid, n, U); detailPass(mid, base, out, w, h, U, rad, mask); return out;
}
/* 마스크 페더(상자 흐림 r px, 분리 가능 2축). 0~255 Uint8Array → 새 배열. 선택에서 r px 넘게 떨어진 픽셀은 0 그대로 */
function featherMask(src, w, h, r){
  r = Math.max(0, Math.round(r || 0)); if(!r) return Uint8Array.from(src);
  const tmp = new Float32Array(w * h), out = new Uint8Array(w * h), k = 1 / (2 * r + 1);
  for(let y = 0; y < h; y++){ let s = 0; for(let x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))]; for(let x = 0; x < w; x++){ tmp[y * w + x] = s * k; s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)]; } }
  for(let x = 0; x < w; x++){ let s = 0; for(let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]; for(let y = 0; y < h; y++){ out[y * w + x] = Math.round(s * k); s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; } }
  return out;
}
/* ── GLSL(참조 구현과 같은 수식) ── */
const VS = 'attribute vec2 aPos;uniform float uFlip;varying vec2 vUv;void main(){vec2 uv=(aPos+1.0)*0.5;vUv=vec2(uv.x,uFlip>0.5?1.0-uv.y:uv.y);gl_Position=vec4(aPos,0.0,1.0);}';
const PREC = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
const FS_COLOR = PREC + `varying vec2 vUv;uniform sampler2D uBase,uLut;uniform float uGain,uContrast,uShadows,uHighlights,uSat,uHueCos,uHueSin;uniform vec3 uWb,uBalS,uBalM,uBalH;uniform int uHueOn,uLutOn,uBypass;
float s2l(float c){return c<=0.04045?c/12.92:pow((c+0.055)/1.055,2.4);}
float l2s(float c){return c<=0.0031308?c*12.92:1.055*pow(c,1.0/2.4)-0.055;}
float luma(vec3 c){return dot(c,vec3(0.2126,0.7152,0.0722));}
float lut(float x){return texture2D(uLut,vec2((x*255.0+0.5)/256.0,0.5)).r;}
void main(){vec3 src=texture2D(uBase,vUv).rgb;if(uBypass==1){gl_FragColor=vec4(src,1.0);return;}
vec3 lin=clamp(vec3(s2l(src.r),s2l(src.g),s2l(src.b))*uGain*uWb,0.0,1.0);vec3 c=vec3(l2s(lin.r),l2s(lin.g),l2s(lin.b));
c=clamp(0.5+(c-0.5)*uContrast,0.0,1.0);
float Y=luma(c),wS=(1.0-Y)*(1.0-Y),wH=Y*Y,wM=max(0.0,1.0-wS-wH);float dS=0.35*uShadows*wS,dH=0.35*uHighlights*wH;
c+=dS*(dS>0.0?(1.0-c):c);c+=dH*(dH>0.0?(1.0-c):c);
c+=0.25*(wS*uBalS+wM*uBalM+wH*uBalH);
float Y2=luma(c);c=Y2+(c-Y2)*uSat;
if(uHueOn==1){float Yq=dot(c,vec3(0.299,0.587,0.114));float I=dot(c,vec3(0.596,-0.274,-0.322));float Q=dot(c,vec3(0.211,-0.523,0.312));float I2=I*uHueCos-Q*uHueSin,Q2=I*uHueSin+Q*uHueCos;c=vec3(Yq+0.956*I2+0.621*Q2,Yq-0.272*I2-0.647*Q2,Yq-1.106*I2+1.703*Q2);}
c=clamp(c,0.0,1.0);if(uLutOn==1){c=vec3(lut(c.r),lut(c.g),lut(c.b));}
gl_FragColor=vec4(clamp(c,0.0,1.0),1.0);}`;
const FS_DETAIL = PREC + `varying vec2 vUv;uniform sampler2D uTex,uBase,uMask;uniform vec2 uPx;uniform float uRad,uSharpen,uStrength,uThreshold;uniform int uToonMode,uWidth,uMaskOn;
float luma(vec3 c){return dot(c,vec3(0.2126,0.7152,0.0722));}
vec3 at(float dx,float dy){return texture2D(uTex,vUv+vec2(dx,dy)*uPx*uRad).rgb;}
float lum(vec2 o,float dx,float dy){return luma(texture2D(uTex,vUv+(o+vec2(dx,dy))*uPx*uRad).rgb);}
float edgeAt(vec2 o){float gx=-lum(o,-1.0,-1.0)-2.0*lum(o,-1.0,0.0)-lum(o,-1.0,1.0)+lum(o,1.0,-1.0)+2.0*lum(o,1.0,0.0)+lum(o,1.0,1.0);
float gy=-lum(o,-1.0,-1.0)-2.0*lum(o,0.0,-1.0)-lum(o,1.0,-1.0)+lum(o,-1.0,1.0)+2.0*lum(o,0.0,1.0)+lum(o,1.0,1.0);return sqrt(gx*gx+gy*gy)/4.0;}
void main(){vec3 c=texture2D(uTex,vUv).rgb;
if(uSharpen>0.0){vec3 bl=(at(-1.0,-1.0)+2.0*at(0.0,-1.0)+at(1.0,-1.0)+2.0*at(-1.0,0.0)+4.0*c+2.0*at(1.0,0.0)+at(-1.0,1.0)+2.0*at(0.0,1.0)+at(1.0,1.0))/16.0;c=c+uSharpen*(c-bl);}
if(uToonMode>0){float e=edgeAt(vec2(0.0));if(uWidth>1){float d=float(uWidth-1);e=max(e,max(max(edgeAt(vec2(d,0.0)),edgeAt(vec2(-d,0.0))),max(edgeAt(vec2(0.0,d)),edgeAt(vec2(0.0,-d)))));}
float ed=smoothstep(uThreshold,uThreshold+0.15,e)*uStrength;c=uToonMode==1?c*(1.0-ed):vec3(1.0-ed);}
c=clamp(c,0.0,1.0);
if(uMaskOn==1){float m=texture2D(uMask,vUv).a;vec3 b=texture2D(uBase,vUv).rgb;c=b+(c-b)*m;}
gl_FragColor=vec4(c,1.0);}`;
/* ── 엔진: setBase(source,w,h) → setMask(u8|null) → render(P,enabled,rad) → canvas(w×h). 호출 직후 drawImage로 복사한다 ── */
function createGL(){
  if(typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  let gl = null; try{ gl = canvas.getContext('webgl', {alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false}); }catch(e){ gl = null; }
  if(!gl) return null;
  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s)); return s; };
  const link = fs => { const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if(!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p)); return p; };
  let p1, p2; try{ p1 = link(FS_COLOR); p2 = link(FS_DETAIL); }catch(e){ return null; }
  const loc = (p, names) => { const o = {}; names.forEach(n => { o[n] = gl.getUniformLocation(p, n); }); o.aPos = gl.getAttribLocation(p, 'aPos'); return o; };
  const L1 = loc(p1, ['uFlip', 'uBase', 'uLut', 'uGain', 'uContrast', 'uShadows', 'uHighlights', 'uSat', 'uHueCos', 'uHueSin', 'uWb', 'uBalS', 'uBalM', 'uBalH', 'uHueOn', 'uLutOn', 'uBypass']);
  const L2 = loc(p2, ['uFlip', 'uTex', 'uBase', 'uMask', 'uPx', 'uRad', 'uSharpen', 'uStrength', 'uThreshold', 'uToonMode', 'uWidth', 'uMaskOn']);
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const tex = filter => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter); return t; };
  const tBase = tex(gl.NEAREST), tMid = tex(gl.NEAREST), tMask = tex(gl.NEAREST), tLut = tex(gl.LINEAR), fbo = gl.createFramebuffer();
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE), maxVp = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  const E = {gl: true, canvas, w: 0, h: 0, lost: false, maskOn: false, maxSize: Math.min(maxTex, maxVp[0], maxVp[1])};
  canvas.addEventListener('webglcontextlost', ev => { ev.preventDefault(); E.lost = true; });
  const unpack = () => { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); };
  E.setBase = function(source, w, h){
    if(w > E.maxSize || h > E.maxSize) throw new Error('too-large');
    E.w = w; E.h = h; canvas.width = w; canvas.height = h; unpack();
    gl.bindTexture(gl.TEXTURE_2D, tBase);
    if(source instanceof Uint8ClampedArray || source instanceof Uint8Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.bindTexture(gl.TEXTURE_2D, tMid); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tMid, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if(!ok) throw new Error('framebuffer');
    E.maskOn = false; return E;
  };
  E.setMask = function(u8){
    if(!u8){ E.maskOn = false; return E; }
    if(u8.length !== E.w * E.h) throw new Error('mask-size');
    unpack(); gl.bindTexture(gl.TEXTURE_2D, tMask); gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, E.w, E.h, 0, gl.ALPHA, gl.UNSIGNED_BYTE, u8); E.maskOn = true; return E;
  };
  const draw = (p, L, flip) => { gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(L.aPos); gl.vertexAttribPointer(L.aPos, 2, gl.FLOAT, false, 0, 0); gl.uniform1f(L.uFlip, flip); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
  E.render = function(P, enabled, rad){
    if(E.lost) throw new Error('context-lost');
    const U = prepare(P, enabled); gl.viewport(0, 0, E.w, E.h);
    /* 1패스: 색 → tMid */
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.useProgram(p1);
    /* LUT는 유닛 1에서 올린다(유닛 0의 베이스 바인딩을 덮지 않게 먼저) */
    bind(1, tLut); if(U.lut){ const px = new Uint8Array(256 * 4); for(let i = 0; i < 256; i++){ const v = Math.round(U.lut[i] * 255); px[i * 4] = v; px[i * 4 + 1] = v; px[i * 4 + 2] = v; px[i * 4 + 3] = 255; } unpack(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); } gl.uniform1i(L1.uLut, 1);
    bind(0, tBase); gl.uniform1i(L1.uBase, 0);
    gl.uniform1f(L1.uGain, U.gain); gl.uniform1f(L1.uContrast, U.contrast); gl.uniform1f(L1.uShadows, U.shadows); gl.uniform1f(L1.uHighlights, U.highlights); gl.uniform1f(L1.uSat, U.sat); gl.uniform1f(L1.uHueCos, U.hueCos); gl.uniform1f(L1.uHueSin, U.hueSin);
    gl.uniform3fv(L1.uWb, U.wb); gl.uniform3fv(L1.uBalS, U.bal[0]); gl.uniform3fv(L1.uBalM, U.bal[1]); gl.uniform3fv(L1.uBalH, U.bal[2]);
    gl.uniform1i(L1.uHueOn, U.hueOn ? 1 : 0); gl.uniform1i(L1.uLutOn, U.lut ? 1 : 0); gl.uniform1i(L1.uBypass, isNeutralColor(U) ? 1 : 0);
    draw(p1, L1, 0);
    /* 2패스: 선명도·툰·범위 합성 → 캔버스 */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(p2);
    bind(0, tMid); gl.uniform1i(L2.uTex, 0); bind(1, tBase); gl.uniform1i(L2.uBase, 1); bind(2, tMask); gl.uniform1i(L2.uMask, 2);
    gl.uniform2f(L2.uPx, 1 / E.w, 1 / E.h); gl.uniform1f(L2.uRad, Math.max(1, Math.round(rad || 1))); gl.uniform1f(L2.uSharpen, U.sharpen);
    gl.uniform1f(L2.uStrength, U.toon ? U.toon.strength : 0); gl.uniform1f(L2.uThreshold, U.toon ? U.toon.threshold : 0);
    gl.uniform1i(L2.uToonMode, U.toon ? (U.toon.mode === 'sketch' ? 2 : 1) : 0); gl.uniform1i(L2.uWidth, U.toon ? U.toon.width : 1); gl.uniform1i(L2.uMaskOn, E.maskOn ? 1 : 0);
    draw(p2, L2, 1);
    return canvas;
  };
  E.dispose = function(){ try{ const x = gl.getExtension('WEBGL_lose_context'); if(x) x.loseContext(); }catch(e){} };
  return E;
}
function createCPU(){
  if(typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  const E = {gl: false, canvas, w: 0, h: 0, lost: false, base: null, mask: null, maxSize: 8192};
  E.setBase = function(source, w, h){
    E.w = w; E.h = h; canvas.width = w; canvas.height = h;
    if(source instanceof Uint8ClampedArray) E.base = source;
    else if(source instanceof Uint8Array) E.base = new Uint8ClampedArray(source.buffer, source.byteOffset, source.length);
    else { ctx.drawImage(source, 0, 0, w, h); E.base = ctx.getImageData(0, 0, w, h).data; }
    E.mask = null; return E;
  };
  E.setMask = function(u8){ if(u8 && u8.length !== E.w * E.h) throw new Error('mask-size'); E.mask = u8 || null; return E; };
  E.render = function(P, enabled, rad){
    const U = prepare(P, enabled), out = applyCPU(E.base, E.w, E.h, U, rad, E.mask);
    ctx.putImageData(new ImageData(out, E.w, E.h), 0, 0); return canvas;
  };
  E.dispose = function(){};
  return E;
}
/* WebGL 우선, 없으면 2D(JS) — 호출 쪽은 E.gl 로 '느림' 안내를 띄운다 */
const createEngine = o => (o && o.cpu ? null : createGL()) || createCPU();
return {ITEMS, GROUPS, ZONES, defaults, allOn, resetGroup, prepare, isNeutral, isNeutralColor, isIdentityCurve, curveLUT, lutAt, s2l, l2s, luma, smoothstep, colorPixel, colorPass, detailPass, applyCPU, featherMask, createEngine, createGL, createCPU, VS, FS_COLOR, FS_DETAIL};
})();
if(typeof window !== 'undefined'){ window.KS = window.KS || {}; window.KS.adjust = RenderAdjust; }
