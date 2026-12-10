/* ───────── 도면: 평면도·입면도를 올려 공간 치수를 잡는다 ─────────
   올린 도면(PDF·이미지)을 그림으로 바꿔 긴 가로선·세로선을 찾고, 그 선으로 방(벽)의 사각형을 잡는다.
   축척은 도면 속 치수 글자와 그 치수선의 길이를 맞춰 구한다. 글자는 PDF에 들어 있으면 그대로 읽고, 없으면 OCR(Tesseract.js)로 읽는다.
   도면 원본은 어디에도 올리지 않는다. 프로젝트에는 줄인 그림과 사각형, 축척만 남고, 그것도 '프로젝트 저장'을 눌러야 저장된다. */
const DKIND = {plan: {name: '평면도', what: '평면', a: '가로', b: '깊이', kb: 'd'}, elev: {name: '입면도', what: '입면', a: '가로', b: '높이', kb: 'h'}};
const DWALL = [['top', '위'], ['bottom', '아래'], ['left', '왼쪽'], ['right', '오른쪽']];
const DSLOT = ['elev', 'elev2', 'elev3', 'elev4'];   /* 입면도 자리(최대 4장). 평면도 자리는 'plan' 하나다 */
function dk(key){ return DKIND[key === 'plan' ? 'plan' : 'elev']; }
const DRAW = {tab: 'plan', es: 'elev', own: null, mem: {}, busy: {}, job: {plan: 0, elev: 0, elev2: 0, elev3: 0, elev4: 0}, pend: new Set(), trash: [], ocr: 0, ui: null, todo: false};
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
const DPEN = 7;   /* 이 굵기(px) 이하는 펜으로 그은 선, 그보다 굵으면 채워 그린 벽으로 본다 */
function dwgData(kind, make){
  const p = S.cur; if(!p) return null;
  if(!p.draw){ if(!make) return null; p.draw = {}; }
  if(!p.draw[kind] && make) p.draw[kind] = {wall: 'top', under: true};
  return p.draw[kind] || null;
}
function dwgForget(){ Object.keys(DRAW.mem).forEach(k => { const m = DRAW.mem[k]; if(m && m.doc){ try{ m.doc.destroy(); }catch(e){} } }); DRAW.mem = {}; DRAW.busy = {}; DRAW.ui = null; DRAW.todo = false; DRAW.es = 'elev'; Object.keys(DRAW.job).forEach(k => DRAW.job[k]++); }

/* ── 1. 그림에서 긴 가로선·세로선 찾기 ── */
/* 한 줄씩 훑어 이어진 점(3점까지 끊겨도 잇는다)을 찾고, 위아래로 겹치는 것끼리 묶어 '굵기가 있는 선'으로 만든다 */
function dwgBars(ink, w, hh, minLen){
  const out = []; let act = [];
  for(let y = 0; y < hh; y++){
    const row = y * w, now = []; let x = 0;
    while(x < w){
      if(!ink[row + x]){ x++; continue; }
      const s = x; let e = x, gap = 0; x++;
      while(x < w && gap < 3){ if(ink[row + x]){ e = x; gap = 0; } else gap++; x++; }
      if(e - s + 1 < minLen) continue;
      let hit = null;
      for(let i = 0; i < act.length; i++){ const b = act[i]; if(b.p1 === y - 1 && Math.min(b.e, e) - Math.max(b.s, s) >= .7 * Math.min(b.e - b.s, e - s)){ hit = b; break; } }
      if(hit){ hit.p1 = y; if(s < hit.s) hit.s = s; if(e > hit.e) hit.e = e; } else { hit = {p0: y, p1: y, s, e}; out.push(hit); }
      now.push(hit);
    }
    act = now;
  }
  return out.filter(b => (b.p1 - b.p0 + 1) * 2 < b.e - b.s + 1);   /* 굵기가 길이의 절반을 넘으면 선이 아니라 면이다 */
}
function dwgAnalyze(cv){
  const w = cv.width, hh = cv.height, n = w * hh, d = cv.getContext('2d', {willReadFrequently: true}).getImageData(0, 0, w, hh).data, ink = new Uint8Array(n), inkT = new Uint8Array(n), hist = new Uint32Array(256);
  /* 바탕은 가장 흔한 밝기(대개 흰 종이)로 보고, 그보다 충분히 어둡거나 색이 있는 점을 선으로 본다 */
  for(let i = 0; i < n; i += 5){ const j = i * 4; hist[Math.min(d[j], d[j + 1], d[j + 2])]++; }
  let bg = 255, top = 0; for(let v = 110; v < 256; v++) if(hist[v] > top){ top = hist[v]; bg = v; }
  const thr = Math.max(50, bg - 70);
  for(let y = 0, i = 0; y < hh; y++) for(let x = 0; x < w; x++, i++){ const j = i * 4; if(Math.min(d[j], d[j + 1], d[j + 2]) < thr){ ink[i] = 1; inkT[x * hh + y] = 1; } }
  const minLen = Math.max(20, Math.round(Math.max(w, hh) * .012)), hb = dwgBars(ink, w, hh, minLen), vb = dwgBars(inkT, hh, w, minLen);
  const hs = hb.map(b => ({y0: b.p0, y1: b.p1, x0: b.s, x1: b.e, t: b.p1 - b.p0 + 1})), vs = vb.map(b => ({x0: b.p0, x1: b.p1, y0: b.s, y1: b.e, t: b.p1 - b.p0 + 1}));
  /* 도면 틀(종이 가장자리를 두르는 긴 선 넷)은 벽으로 보지 않는다. 네 변이 모두 있을 때만 틀로 본다 */
  const fh = hs.filter(L => L.x1 - L.x0 > w * .85 && (L.y1 < hh * .06 || L.y0 > hh * .94)), fv = vs.filter(L => L.y1 - L.y0 > hh * .85 && (L.x1 < w * .06 || L.x0 > w * .94));
  const frame = fh.some(L => L.y1 < hh * .06) && fh.some(L => L.y0 > hh * .94) && fv.some(L => L.x1 < w * .06) && fv.some(L => L.x0 > w * .94);
  if(frame) fh.concat(fv).forEach(L => { L.fr = 1; });
  return dwgIndex({w, h: hh, frame, ink, inkT, hb, vb, hs, vs});
}
/* 위치(줄 번호)로 선을 바로 찾는 색인과, 벽 후보 위치의 정렬된 목록을 만든다. all 이면 도면 틀로 본 선도 넣는다 */
function dwgIndex(A, all){
  const use = L => all || !L.fr;
  const index = (ls, size, a, b) => { const ix = new Array(size); ls.forEach(L => { if(!use(L)) return; for(let q = Math.max(0, L[a] - 2); q <= Math.min(size - 1, L[b] + 3); q++) (ix[q] || (ix[q] = [])).push(L); }); return ix; };
  const uniq = arr => { arr.sort((p, q) => p - q); const o = []; arr.forEach(v => { if(!o.length || v - o[o.length - 1] > 2) o.push(v); }); return o; };
  /* 벽 자리: 펜으로 그은 선(굵기 DPEN 이하)은 선의 가운데, 채워 그린 벽은 방 쪽 면 */
  const pos = minT => { const H = A.hs.filter(L => use(L) && L.t >= minT), Vv = A.vs.filter(L => use(L) && L.t >= minT), mid = (a, b) => (a + b + 1) / 2;
    return {t: uniq(H.map(L => L.t <= DPEN ? mid(L.y0, L.y1) : L.y1 + 1)), b: uniq(H.map(L => L.t <= DPEN ? mid(L.y0, L.y1) : L.y0)), l: uniq(Vv.map(L => L.t <= DPEN ? mid(L.x0, L.x1) : L.x1 + 1)), r: uniq(Vv.map(L => L.t <= DPEN ? mid(L.x0, L.x1) : L.x0))}; };
  A.all = !!all; A.hi = index(A.hs, A.h, 'y0', 'y1'); A.vi = index(A.vs, A.w, 'x0', 'x1'); A.pos = {3: pos(3), 1: pos(1)};
  return A;
}

/* ── 2. 방(벽)의 사각형 잡기 ── */
/* P 위치의 선들이 [a, b] 구간을 얼마나 덮는지(0~1) */
function dwgCover(A, hor, P, a, b, minT){
  const ls = (hor ? A.hi : A.vi)[Math.round(P)]; if(!ls) return 0;
  const segs = [];
  for(let i = 0; i < ls.length; i++){ const L = ls[i]; if(L.t < minT) continue; const s = Math.max(a, hor ? L.x0 : L.y0), e = Math.min(b, hor ? L.x1 : L.y1); if(e > s) segs.push([s, e]); }
  segs.sort((u, v) => u[0] - v[0]);
  let sum = 0, at = a; for(let i = 0; i < segs.length; i++){ const s = Math.max(segs[i][0], at); if(segs[i][1] > s){ sum += segs[i][1] - s; at = segs[i][1]; } }
  return sum / Math.max(1, b - a);
}
/* 누른 자리에서 네 방향으로 가장 가까운 벽선을 찾는다. 처음에는 누른 자리 둘레의 좁은 폭만 보고, 그다음에는 잡힌 사각형의 변 길이를 기준으로 다시 고른다 */
function dwgFindPass(A, sx, sy, minT){
  const C = A.pos[minT], M = Math.max(A.w, A.h);
  const from = (list, v, back) => { let lo = 0, hi = list.length; while(lo < hi){ const mid = (lo + hi) >> 1; if(list[mid] < v) lo = mid + 1; else hi = mid; } return back ? list.slice(0, lo).reverse() : list.slice(lo); };
  const cand = {t: from(C.t, sy, true), b: from(C.b, sy + 1, false), l: from(C.l, sx, true), r: from(C.r, sx + 1, false)};
  const first = (list, hor, at) => { for(let i = 0; i < list.length && i < 300; i++) for(const f of [.015, .04, .08, .15]) if(dwgCover(A, hor, list[i], at - M * f, at + M * f, minT) >= .6) return list[i]; return null; };   /* 가까운 선 300개까지만 본다 */
  let T = first(cand.t, true, sx), B = first(cand.b, true, sx), L = first(cand.l, false, sy), R = first(cand.r, false, sy);
  if(T == null || B == null || L == null || R == null) return null;
  const near = (list, hor, a, b, keep) => { for(let i = 0; i < list.length && i < 300; i++) if(dwgCover(A, hor, list[i], a, b, minT) >= .5) return list[i]; return keep; };
  for(let i = 0; i < 4; i++){
    const t2 = near(cand.t, true, L, R, T), b2 = near(cand.b, true, L, R, B), l2 = near(cand.l, false, t2, b2, L), r2 = near(cand.r, false, t2, b2, R);
    if(t2 === T && b2 === B && l2 === L && r2 === R) break;
    T = t2; B = b2; L = l2; R = r2;
  }
  const q = Math.min(dwgCover(A, true, T, L, R, minT), dwgCover(A, true, B, L, R, minT), dwgCover(A, false, L, T, B, minT), dwgCover(A, false, R, T, B, minT));
  if(R - L < M * .04 || B - T < M * .04 || q < .45) return null;
  return {x0: L, y0: T, x1: R, y1: B, q, thick: minT > 1};
}
/* 굵은 선(벽)만으로 먼저 찾고, 없으면 가는 선까지 넣어 찾는다 */
function dwgFind(A, sx, sy){ return dwgFindPass(A, sx, sy, 3) || dwgFindPass(A, sx, sy, 1); }
/* 누르지 않았을 때: 도면 곳곳에서 찾아 본 사각형 가운데 가장 크고 벽선이 잘 둘러싼 것을 고른다 */
function dwgAuto(A){
  const scan = () => {
    let best = null; const seen = new Set();
    for(let gy = 1; gy < 9; gy++) for(let gx = 1; gx < 12; gx++){
      const r = dwgFind(A, A.w * gx / 12, A.h * gy / 9); if(!r) continue;
      const key = (r.x0 >> 2) + ',' + (r.y0 >> 2) + ',' + (r.x1 >> 2) + ',' + (r.y1 >> 2); if(seen.has(key)) continue; seen.add(key);
      r.sc = (r.x1 - r.x0) * (r.y1 - r.y0) * r.q * (r.thick ? 1.5 : 1); if(!best || r.sc > best.sc) best = r;
    }
    return best;
  };
  let best = scan();
  if(!best && A.frame && !A.all){ dwgIndex(A, true); best = scan(); }   /* 틀을 뺐더니 아무것도 없으면, 틀로 본 선이 방의 벽이었던 것이다(방만 잘라 낸 그림) */
  return best;
}

/* ── 3. 축척: 치수 글자와 치수선 ── */
const dwgTok = (v, ori, x0, y0, x1, y1, src) => ({v, ori, x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hgt: ori === 'h' ? y1 - y0 : x1 - x0, src});
const dwgNum = s => { const t = String(s || '').replace(/^[^\d]+|[^\d]+$/g, ''); if(!/^(\d{1,3}(,\d{3})+|\d{3,5})$/.test(t)) return 0; const v = Number(t.replace(/,/g, '')); return v >= 100 && v <= 60000 ? v : 0; };
/* 선 위의 눈금(치수 보조선·빗금·화살표)이 있는 자리. 선의 바로 위와 바로 아래 좁은 띠를 따로 세어, 양쪽에 모두 점이 있는 곳만 눈금으로 본다.
   치수 글자는 선의 한쪽에만 놓이므로 눈금으로 잘못 읽히지 않는다 */
function dwgTicks(ink, w, hh, L, band){
  const xs = Math.max(0, L.s - band), xe = Math.min(w - 1, L.e + band), n = xe - xs + 1, up = new Uint16Array(n), dn = new Uint16Array(n);
  for(let y = Math.max(0, L.p0 - band); y < L.p0 - 1; y++){ const row = y * w; for(let x = xs; x <= xe; x++) if(ink[row + x]) up[x - xs]++; }
  for(let y = L.p1 + 2; y <= Math.min(hh - 1, L.p1 + band); y++){ const row = y * w; for(let x = xs; x <= xe; x++) if(ink[row + x]) dn[x - xs]++; }
  const half = Math.max(3, Math.round(band / 2)), thr = Math.max(3, band * .35), out = [];   /* 빗금은 선 위쪽과 아래쪽 조각이 옆으로 어긋나 있어, 띠 높이의 절반만큼 좌우를 함께 본다 */
  const win = a => { const o = new Float32Array(n); let acc = 0; for(let i = 0; i < n + half; i++){ if(i < n) acc += a[i]; if(i - 2 * half - 1 >= 0) acc -= a[i - 2 * half - 1]; if(i - half >= 0) o[i - half] = acc; } return o; };
  const su = win(up), sd = win(dn);
  for(let i = 0; i < n; i++){
    if(Math.min(su[i], sd[i]) < thr) continue;
    let j = i, ws = 0, xsum = 0; while(j < n && Math.min(su[j], sd[j]) >= thr){ const v = Math.min(su[j], sd[j]); ws += v; xsum += v * j; j++; }
    out.push(xs + xsum / ws); i = j;
  }
  return out;
}
/* 치수 글자 하나가 가리키는 길이(px). 글자 곁을 지나는 가는 선을 치수선으로 보고, 글자 양옆에서 가장 가까운 눈금 사이를 잰다 */
function dwgSpan(A, t){
  const hor = t.ori === 'h', ink = hor ? A.ink : A.inkT, w = hor ? A.w : A.h, hh = hor ? A.h : A.w, lines = hor ? A.hb : A.vb;
  const u0 = hor ? t.x0 : t.y0, u1 = hor ? t.x1 : t.y1, vc = hor ? t.cy : t.cx, hg = Math.max(4, t.hgt), band = clamp(Math.round(hg * .7), 4, 16);
  let line = null, bd = 1e9, a, b;
  for(let i = 0; i < lines.length; i++){ const L = lines[i]; if(L.p1 - L.p0 > 4 || L.s > u0 - 2 || L.e < u1 + 2) continue; const dd = Math.abs((L.p0 + L.p1) / 2 - vc); if(dd < hg * 2.6 && dd < bd){ bd = dd; line = L; } }
  if(line){
    a = line.s; b = line.e;
    dwgTicks(ink, w, hh, line, band).forEach(x => { if(x <= u0 + 1 && x > a) a = x; if(x >= u1 - 1 && x < b) b = x; });
  } else {
    /* 글자가 치수선을 끊고 그 사이에 놓인 방식 */
    let lf = null, rt = null;
    for(let i = 0; i < lines.length; i++){ const L = lines[i]; if(L.p1 - L.p0 > 4 || Math.abs((L.p0 + L.p1) / 2 - vc) > hg * .8) continue; if(L.e <= u0 + 2 && u0 - L.e < hg * 2.5 && (!lf || L.e > lf.e)) lf = L; if(L.s >= u1 - 2 && L.s - u1 < hg * 2.5 && (!rt || L.s < rt.s)) rt = L; }
    if(!lf || !rt) return 0;
    a = lf.s; b = rt.e;
    dwgTicks(ink, w, hh, lf, band).forEach(x => { if(x <= u0 && x > a) a = x; });
    dwgTicks(ink, w, hh, rt, band).forEach(x => { if(x >= u1 && x < b) b = x; });
  }
  const len = b - a; return len > (u1 - u0) * 1.05 && len > 12 ? len : 0;
}
/* 치수 글자마다 '적힌 값 ÷ 잰 길이'를 내고, 서로 3% 안에서 가장 많이 일치하는 값을 축척(mm/px)으로 삼는다 */
function dwgScale(A, nums){
  const c = []; nums.forEach(t => { t.used = false; const len = dwgSpan(A, t); if(len) c.push({s: t.v / len, len, t}); });
  if(!c.length) return null;
  c.sort((p, q) => p.s - q.s);
  let best = null;
  /* 같은 수가 일치하면 잰 길이의 합이 긴 쪽을 믿는다(긴 치수일수록 눈금을 정확히 잰다) */
  for(let i = 0; i < c.length; i++){ let j = i, sum = c[i].len; while(j + 1 < c.length && c[j + 1].s <= c[i].s * 1.03){ j++; sum += c[j].len; } if(!best || j - i + 1 > best.n || (j - i + 1 === best.n && sum > best.sum)) best = {i, n: j - i + 1, sum}; }
  let grp = c.slice(best.i, best.i + best.n);
  if(best.n < 2 && c.length > 1) grp = [c.slice().sort((p, q) => q.len - p.len)[0]];   /* 서로 맞는 치수가 없으면 가장 긴 치수 하나만 믿는다 */
  grp.forEach(g => { g.t.used = true; });
  return {s: grp[grp.length >> 1].s, n: grp.length, total: c.length};
}
/* PDF에 들어 있는 글자에서 치수 숫자와 '1/50' 같은 축척 표기를 찾는다 */
async function dwgPdfText(lib, page, vp){
  const tc = await page.getTextContent(), nums = [], scales = new Set();
  tc.items.forEach(it => {
    const str = String(it.str || ''); if(!str.trim()) return;
    const m = lib.Util.transform(vp.transform, it.transform), ang = Math.atan2(m[1], m[0]), fh = Math.hypot(m[2], m[3]) * .75, wpx = it.width * vp.scale, len = str.length;
    const sm = str.match(/(?:^|[^\d.])1\s*[:\/]\s*(\d{1,3})(?![\d.])/); if(sm && [10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 150, 200].indexOf(Number(sm[1])) >= 0) scales.add(Number(sm[1]));
    const hor = Math.abs(ang) < .26, up = Math.abs(ang + Math.PI / 2) < .26, down = Math.abs(ang - Math.PI / 2) < .26; if(!hor && !up && !down) return;
    const re = /\S+/g; let k;
    while((k = re.exec(str))){
      const v = dwgNum(k[0]); if(!v) continue;
      const a = wpx * k.index / len, b = wpx * (k.index + k[0].length) / len;   /* 글자 폭이 고르다고 보고 낱말의 자리를 어림한다 */
      if(hor) nums.push(dwgTok(v, 'h', m[4] + a, m[5] - fh, m[4] + b, m[5], 'text'));
      else if(up) nums.push(dwgTok(v, 'v', m[4] - fh, m[5] - b, m[4], m[5] - a, 'text'));
      else nums.push(dwgTok(v, 'v', m[4], m[5] + a, m[4] + fh, m[5] + b, 'text'));
    }
  });
  return {nums, scale: scales.size === 1 ? Array.from(scales)[0] : 0};
}
/* OCR: 긴 선을 지운 그림에서 숫자만 읽는다. 세로로 쓴 치수는 그림을 90° 돌려 한 번 더 읽는다 */
let dwgTess = null;
function dwgOcrWorker(){
  if(!dwgTess){
    dwgTess = (async () => {
      if(!window.Tesseract) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = TESS; s.onload = res; s.onerror = () => rej(new Error('load')); document.head.append(s); });
      const w = await window.Tesseract.createWorker('eng', 1);
      await w.setParameters({tessedit_pageseg_mode: '11', tessedit_char_whitelist: '0123456789,', user_defined_dpi: '150'});
      return w;
    })();
    dwgTess.catch(() => { dwgTess = null; });
  }
  return dwgTess;
}
async function dwgOcr(m){
  DRAW.ocr++;
  try{ return await dwgOcrRun(m); }
  finally{ if(--DRAW.ocr === 0 && dwgTess){ const t = dwgTess; dwgTess = null; t.then(w => w.terminate()).catch(() => {}); } }
}
async function dwgOcrRun(m){
  const w = await dwgOcrWorker(), A = m.A, src = document.createElement('canvas'), out = []; src.width = A.w; src.height = A.h;
  const g = src.getContext('2d'); g.drawImage(m.cv, 0, 0); g.fillStyle = '#fff';
  A.hb.forEach(L => { if(L.e - L.s > 50 && L.p1 - L.p0 < 6) g.fillRect(L.s - 1, L.p0 - 1, L.e - L.s + 3, L.p1 - L.p0 + 3); });
  A.vb.forEach(L => { if(L.e - L.s > 50 && L.p1 - L.p0 < 6) g.fillRect(L.p0 - 1, L.s - 1, L.p1 - L.p0 + 3, L.e - L.s + 3); });
  const take = (data, turned) => (data.blocks || []).forEach(b => (b.paragraphs || []).forEach(pg => (pg.lines || []).forEach(ln => (ln.words || []).forEach(wd => {
    const v = dwgNum(wd.text), bb = wd.bbox; if(!v || !bb || wd.confidence < 60) return;
    if(bb.x1 - bb.x0 < (bb.y1 - bb.y0) * 1.1) return;   /* 숫자 여러 자리는 옆으로 길다. 세워진 글자를 잘못 읽은 것은 버린다 */
    out.push(turned ? dwgTok(v, 'v', bb.y0, A.h - bb.x1, bb.y1, A.h - bb.x0, 'ocr') : dwgTok(v, 'h', bb.x0, bb.y0, bb.x1, bb.y1, 'ocr'));
  }))));
  take((await w.recognize(src, {}, {blocks: true, text: false})).data, false);
  const rot = document.createElement('canvas'); rot.width = A.h; rot.height = A.w;
  const g2 = rot.getContext('2d'); g2.translate(A.h, 0); g2.rotate(Math.PI / 2); g2.drawImage(src, 0, 0);
  take((await w.recognize(rot, {}, {blocks: true, text: false})).data, true);
  return out;
}

/* ── 4. 치수 계산과 공간에 넣기 ── */
/* 사각형의 두 변 길이(쪽 폭을 1로 본 값): [가로, 깊이 또는 높이]. 평면도는 설치 벽이 옆변이면 둘을 맞바꾼다 */
function dwgSides(kind){
  const D = dwgData(kind); if(!D || !D.rect) return null;
  const r = D.rect, a = r[2] - r[0], b = (r[3] - r[1]) * D.ar;
  return kind === 'plan' && (D.wall === 'left' || D.wall === 'right') ? [b, a] : [a, b];
}
/* 잰 값을 다듬는다: 도면에서 읽은 치수와 거의 같으면 그 숫자를 그대로 쓰고, 아니면 10mm 단위로 맞춘다 */
function dwgNice(mm, kind, i){
  const m = DRAW.mem[kind], D = dwgData(kind); let best = 0, bd = Math.max(mm * .006, m ? 3 * D.mmw / m.cv.width : 0);
  if(D.how === 'user') return D.fix === i ? Math.round(mm) : Math.round(mm / 10) * 10;   /* 직접 넣은 변은 그 값 그대로 */
  if(m) m.nums.forEach(t => { const dd = Math.abs(t.v - mm); if(dd <= bd){ bd = dd; best = t.v; } });
  return best || Math.round(mm / 10) * 10;
}
function dwgDims(kind){ const D = dwgData(kind), n = dwgSides(kind); return n && D.mmw ? [dwgNice(n[0] * D.mmw, kind, 0), dwgNice(n[1] * D.mmw, kind, 1)] : null; }
/* 도면에서 잰 값이 넣을 수 있는 범위인지 본다(공간은 바꾸지 않는다) */
function dwgCheck(kind){
  const K = dk(kind), D = dwgData(kind), dm = dwgDims(kind); if(!D) return;
  const ra = ROOMDIM.w, rb = ROOMDIM[K.kb];
  D.over = !dm ? '' : (dm[0] < ra.lo || dm[0] > ra.hi ? K.a : (dm[1] < rb.lo || dm[1] > rb.hi ? K.b : ''));
}
/* 정면으로 쓰는 입면도 자리 */
function eFront(p){ const d = p && p.draw; if(!d) return 'elev'; if(d.front && d[d.front] && d[d.front].rect) return d.front; return DSLOT.find(k => d[k] && d[k].rect) || 'elev'; }
/* 지금 도면 칸에서 보고 있는 자리 */
function dwgCur(){ return DRAW.tab === 'elev' ? DRAW.es : DRAW.tab; }
/* 실행을 누르면 공간에 넣을 값: 벽체 > 평면도(가로·깊이) > 정면 입면도(높이, 평면도가 없으면 가로도) */
function dwgWant(){
  const p = S.cur, o = {any: false, over: '', src: []}; if(!p) return o;
  const ek = eFront(p), pl = dwgData('plan'), el = dwgData(ek);
  const dp = pl && pl.rect ? dwgDims('plan') : null, de = el && el.rect ? dwgDims(ek) : null;
  const wd = typeof wallWant === 'function' ? wallWant(p) : null;
  if(wd){ o.w = wd.w; o.d = wd.d; o.h = wd.h; o.src.push('wall'); }
  if(pl && pl.rect){ o.src.push('plan'); if(dp && !wd){ o.w = dp[0]; o.d = dp[1]; } }
  if(el && el.rect){ o.src.push('elev'); if(de && !wd){ if(o.w == null) o.w = de[0]; o.h = de[1]; } }
  o.any = o.src.length > 0;
  ['w', 'd', 'h'].some(k => { if(o[k] != null && (o[k] < ROOMDIM[k].lo || o[k] > ROOMDIM[k].hi)){ o.over = k; return true; } return false; });
  return o;
}
function dwgRunBtn(){
  const b = $('#dwgRun'); if(!b) return; const o = dwgWant();
  b.disabled = !o.any; b.classList.toggle('todo', o.any && !!DRAW.todo);
  b.title = !o.any ? '도면이나 벽체를 먼저 넣어 주세요.' : (DRAW.todo ? '넣은 도면과 벽체를 공간과 3D Render에 반영합니다.' : '반영했습니다.');
}
/* 실행: 도면과 벽체를 공간과 3D Render에 반영한다. 범위를 벗어나면 아무것도 바꾸지 않는다 */
function dwgRun(){
  const p = S.cur, o = dwgWant(); if(!p || !o.any) return false;
  if(o.over){ const R = ROOMDIM[o.over], nm = {w: '가로', d: '깊이', h: '높이'}[o.over]; toast(nm + ' 값이 넣을 수 있는 범위(' + fmt(R.lo) + '~' + fmt(R.hi) + 'mm)를 벗어나 반영하지 않았습니다. 사각형이나 치수를 맞춰 주세요.'); return false; }
  const was = {w: p.room.w, d: p.room.d, h: p.room.h}, wasOn = !!(p.walls && p.walls.on), set = {}, said = [];
  [['w', '가로'], ['d', '깊이'], ['h', '높이']].forEach(a => { if(o[a[0]] != null){ set[a[0]] = o[a[0]]; said.push(a[1] + ' ' + fmt(o[a[0]])); } });
  if(said.length) setRoom(set);
  if(p.walls) p.walls.on = true;
  if(o.src.indexOf('plan') >= 0) dwgCrop('plan');
  if(o.src.indexOf('elev') >= 0) dwgCrop(eFront(p));
  DRAW.todo = false; S.dirty = true;
  const redraw = () => { renderDraw(); if(S.stage === 'elev') renderElev(); if(V.ok){ V.buildRoom(); V.need = true; V.setCam('home'); } };
  redraw();
  const wide = p.parts.some(x => (x.type === 'post' ? x.x : x.x + x.w) > p.room.w);
  toast((p.walls ? '벽체를 세우고 ' : '') + (said.length ? '공간을 ' + said.join(' × ') + 'mm로 맞췄습니다.' : '도면을 밑그림으로 깔았습니다.') + (wide ? ' 공간 폭을 넘는 부품이 있으니 위치를 확인하세요.' : ''),
    '되돌리기', () => { setRoom(was); if(p.walls) p.walls.on = wasOn; DRAW.todo = true; redraw(); });
  return true;
}

/* ── 5. 그림 보관: 줄인 도면과 잘라 낸 밑그림. 프로젝트를 저장할 때 함께 올린다 ── */
function dwgShrink(src, maxSide, maxLen){
  let side = Math.min(maxSide, Math.max(src.width, src.height)), q = .8, out = '';
  for(let i = 0; i < 10; i++){
    const k = side / Math.max(src.width, src.height), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height);
    out = c.toDataURL('image/jpeg', q); if(out.length <= maxLen) return out;
    if(q > .5) q -= .1; else side = Math.round(side * .82);
  }
  return out.length <= maxLen ? out : '';
}
/* 새 그림에 번호를 붙여 기억해 둔다. 바뀌어 쓸모없어진 그림은, 아직 올리지 않은 것이면 바로 버리고 이미 올린 것이면 다음 저장 때 지운다 */
function dwgKeep(url, old){
  if(old){ if(DRAW.pend.has(old)){ DRAW.pend.delete(old); IMG.delete(old); } else DRAW.trash.push(old); }
  if(!url) return null;
  const id = rid('i'); IMG.set(id, url); DRAW.pend.add(id); return id;
}
/* 사각형 안쪽을 잘라 밑그림으로 쓴다: 평면도는 설치 벽이 위로 오게 돌려 3D 바닥에, 입면도는 2D 입면 화면 뒤에 깐다 */
function dwgCrop(kind){
  const p = S.cur, D = dwgData(kind), m = DRAW.mem[kind]; if(!D || !D.rect || !m) return;
  const cv = m.cv, r = D.rect, x = Math.round(r[0] * cv.width), y = Math.round(r[1] * cv.height), w = Math.max(2, Math.round((r[2] - r[0]) * cv.width)), hh = Math.max(2, Math.round((r[3] - r[1]) * cv.height));
  const turn = kind === 'plan' ? {top: 0, right: 3, bottom: 2, left: 1}[D.wall] || 0 : 0, c = document.createElement('canvas'); c.width = turn % 2 ? hh : w; c.height = turn % 2 ? w : hh;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.translate(c.width / 2, c.height / 2); g.rotate(turn * Math.PI / 2); g.drawImage(cv, x, y, w, hh, -w / 2, -hh / 2, w, hh);
  const url = dwgShrink(c, 1280, 230000);
  if(kind === 'plan'){ p.room.plan = dwgKeep(url, p.room.plan); if(V.ok){ V.buildRoom(); V.need = true; } }
  else { p.room.face = dwgKeep(url, p.room.face); if(S.stage === 'elev') renderElev(); }
  S.dirty = true;
}
function dwgFaceUrl(p){
  const D = p.draw && p.draw[eFront(p)], id = p.room && p.room.face; if(!D || !id || D.under === false) return '';
  if(IMG.has(id)) return safeImg(IMG.get(id));
  if(DRAW.faceWait !== id){ DRAW.faceWait = id; Store.getImage(id).then(u => { if(u && S.cur === p && S.stage === 'elev' && inWork()) renderElev(); }); }
  return '';
}
/* 평면 그림 밑에 까는 평면도(반영한 것) */
function dwgPlanUrl(p){
  const D = p.draw && p.draw.plan, id = p.room && p.room.plan; if(!D || !id || D.under === false) return '';
  if(IMG.has(id)) return safeImg(IMG.get(id));
  if(DRAW.planWait !== id){ DRAW.planWait = id; Store.getImage(id).then(u => { if(u && S.cur === p && S.stage === 'elev' && inWork()) renderElev(); }); }
  return '';
}
function dwgImages(p){ return [p.room && p.room.face].concat(['plan'].concat(DSLOT).map(k => p.draw && p.draw[k] && p.draw[k].img)).filter(Boolean); }
async function dwgFlush(p){
  const ids = dwgImages(p).concat(p.room && p.room.plan ? [p.room.plan] : []);
  for(const id of ids){ if(DRAW.pend.has(id) && IMG.has(id)){ await Store.keepImage(id, IMG.get(id)); DRAW.pend.delete(id); } }
}
function dwgSaved(p){ const live = new Set(dwgImages(p).concat([p.room.plan])); DRAW.trash.splice(0).forEach(id => { if(!live.has(id)){ DRAW.pend.delete(id); Store.dropImage(id); } }); }

/* ── 6. 올리기 ── */
function dwgBusy(kind, text){ DRAW.busy[kind] = text || ''; const u = DRAW.ui; if(u && u.kind === kind) dwgNote(); else if(dwgCur() === kind && S.cur && inWork()) renderDraw(); }
async function dwgAttach(file){
  const kind = dwgCur(), p = S.cur; if(!p || !file) return;
  const pdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name), pic = /^image\/(png|jpeg|webp)$/.test(file.type);
  if(!pdf && !pic){ toast('PDF나 이미지(JPG, PNG) 도면을 올려 주세요.'); return; }
  if(file.size > 60 * 1048576){ toast('60MB를 넘는 파일은 올릴 수 없습니다.'); return; }
  if(DRAW.own !== p){ dwgForget(); DRAW.own = p; }
  const my = ++DRAW.job[kind], m = {kind, name: file.name, page: 1, pages: 1, nums: [], src: pdf ? 'pdf' : 'image'};
  dwgBusy(kind, '도면을 읽는 중입니다.');
  try{
    if(pdf){
      const lib = await loadPdfjs();
      m.lib = lib; m.doc = await lib.getDocument({data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, cMapUrl: PDFJS + 'cmaps/', cMapPacked: true, standardFontDataUrl: PDFJS + 'standard_fonts/'}).promise; m.pages = m.doc.numPages;
    } else {
      m.pic = await new Promise((res, rej) => { const im = new Image(), u = URL.createObjectURL(file); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('unreadable')); }; im.src = u; });
    }
    if(my !== DRAW.job[kind] || S.cur !== p){ if(m.doc) m.doc.destroy(); return; }
    const old = DRAW.mem[kind]; if(old && old.doc){ try{ old.doc.destroy(); }catch(e){} }
    DRAW.mem[kind] = m;
    await dwgPage(kind, 1);
  }catch(e){ console.error('[도면]', e); DRAW.busy[kind] = ''; toast('도면을 읽지 못했습니다. 다른 파일로 올려 주세요.'); if(S.cur === p && inWork()) renderDraw(); }
}
/* 한 쪽을 그림으로 바꿔 선을 찾고, 사각형과 축척을 잡아 공간에 넣는다 */
async function dwgPage(kind, n){
  const m = DRAW.mem[kind], p = S.cur, my = ++DRAW.job[kind]; if(!m || !p) return;
  dwgBusy(kind, '도면을 읽는 중입니다.');
  const cv = document.createElement('canvas'), g = cv.getContext('2d', {willReadFrequently: true}); let paper = 0, declared = 0;
  if(m.doc){
    const page = await m.doc.getPage(n), v1 = page.getViewport({scale: 1}), longPt = Math.max(v1.width, v1.height), long = clamp(Math.round(longPt / 72 * 25.4 * 5.5), 2000, 4000), vp = page.getViewport({scale: long / longPt});
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    await page.render({canvasContext: g, viewport: vp}).promise;
    const tx = await dwgPdfText(m.lib, page, vp); m.nums = tx.nums; declared = tx.scale; paper = tx.scale ? tx.scale * 25.4 / 72 / vp.scale : 0;
  } else {
    const k = Math.min(1, 3200 / Math.max(m.pic.naturalWidth, m.pic.naturalHeight)); cv.width = Math.max(1, Math.round(m.pic.naturalWidth * k)); cv.height = Math.max(1, Math.round(m.pic.naturalHeight * k));
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(m.pic, 0, 0, cv.width, cv.height); m.nums = [];
  }
  if(my !== DRAW.job[kind] || S.cur !== p) return;
  m.cv = cv; m.page = n; m.A = dwgAnalyze(cv);
  const D = dwgData(kind, true), r = dwgAuto(m.A) || {x0: cv.width * .2, y0: cv.height * .2, x1: cv.width * .8, y1: cv.height * .8, guess: true};
  Object.assign(D, {name: m.name, page: n, pages: m.pages, ar: cv.height / cv.width, rect: [r.x0 / cv.width, r.y0 / cv.height, r.x1 / cv.width, r.y1 / cv.height], found: !r.guess, mmw: null, how: null, n: 0, declared: 0, over: ''});
  D.img = dwgKeep(dwgShrink(cv, 1600, 230000), D.img);
  const sc = dwgScale(m.A, m.nums);
  if(sc){ D.mmw = sc.s * cv.width; D.how = 'text'; D.n = sc.n; }
  else if(paper){ D.mmw = paper * cv.width; D.how = 'paper'; D.declared = declared; }
  S.dirty = true; DRAW.busy[kind] = ''; m.full = false; dwgZoom(kind);
  dwgSettle(kind); renderDraw();
  if(!sc) dwgReadMore(kind, my);
}
/* PDF에 글자가 없으면 OCR로 치수 숫자를 읽어 축척을 다시 맞춘다 */
async function dwgReadMore(kind, my){
  const m = DRAW.mem[kind], p = S.cur;
  dwgBusy(kind, '치수 글자를 읽는 중입니다(OCR). 처음에는 준비에 시간이 걸립니다.');
  try{
    /* 2분 안에 끝나지 않으면(연결이 끊겼을 때 등) 기다리지 않고 직접 넣는 방식으로 넘어간다 */
    const nums = await Promise.race([dwgOcr(m), new Promise((res, rej) => setTimeout(() => rej(new Error('timeout')), 120000))]); if(my !== DRAW.job[kind] || S.cur !== p || DRAW.mem[kind] !== m) return;
    m.nums = m.nums.concat(nums); m.ocr = true;
    const sc = dwgScale(m.A, m.nums), D = dwgData(kind);
    if(sc && D && D.how !== 'user'){ D.mmw = sc.s * m.cv.width; D.how = 'ocr'; D.n = sc.n; S.dirty = true; DRAW.busy[kind] = ''; dwgSettle(kind); renderDraw(); return; }
  }catch(e){ console.error('[도면 OCR]', e); if(my === DRAW.job[kind]) m.ocrFail = true; }
  if(my === DRAW.job[kind] && S.cur === p) dwgBusy(kind, '');
}
/* 도면에서 보여 줄 부분: 잡힌 사각형과 그 둘레(치수선이 보이도록 넉넉히). 전체 보기에서는 쪽 전체 */
function dwgZoom(kind){
  const m = DRAW.mem[kind], D = dwgData(kind); if(!m || !m.cv) return;
  const W = m.cv.width, H = m.cv.height, r = D && D.rect;
  if(!r || !D.found || m.full){ m.roi = {x: 0, y: 0, w: W, h: H}; return; }
  const bw = (r[2] - r[0]) * W, bh = (r[3] - r[1]) * H, mx = Math.max(60, bw * .45), my = Math.max(60, bh * .45);
  const x = Math.max(0, r[0] * W - mx), y = Math.max(0, r[1] * H - my);
  m.roi = {x, y, w: Math.min(W, r[2] * W + mx) - x, h: Math.min(H, r[3] * H + my) - y};
}
/* 사각형이나 축척이 정해졌을 때: 공간은 그대로 두고, 실행을 눌러야 함을 표시한다 */
function dwgSettle(kind){ dwgCheck(kind); DRAW.todo = true; dwgRunBtn(); }
/* 저장된 프로젝트를 다시 열었을 때: 줄여 둔 도면 그림을 불러와 사각형을 다시 맞출 수 있게 한다 */
async function dwgRestore(kind){
  const p = S.cur, D = dwgData(kind); if(!D || !D.img || DRAW.busy[kind]) return;
  DRAW.busy[kind] = '도면을 불러오는 중입니다.';
  try{
    const u = safeImg(await Store.getImage(D.img)); if(!u) throw new Error('none');
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
    if(S.cur !== p) return;
    const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.getContext('2d', {willReadFrequently: true}).drawImage(im, 0, 0);
    DRAW.mem[kind] = {kind, name: D.name, page: D.page || 1, pages: 1, nums: [], src: 'saved', cv, A: dwgAnalyze(cv)}; dwgZoom(kind);
  }catch(e){ if(S.cur === p) D.img = null; }
  DRAW.busy[kind] = ''; if(S.cur === p && inWork()) renderDraw();
}
function dwgRemove(kind){
  const p = S.cur, D = dwgData(kind), m = DRAW.mem[kind]; if(!D) return;
  if(m && m.doc){ try{ m.doc.destroy(); }catch(e){} }
  delete DRAW.mem[kind]; DRAW.job[kind]++; DRAW.busy[kind] = '';
  dwgKeep('', D.img);
  const front = kind !== 'plan' && eFront(p) === kind;
  if(kind === 'plan'){ p.room.plan = dwgKeep('', p.room.plan); if(V.ok){ V.buildRoom(); V.need = true; } } else if(front) p.room.face = dwgKeep('', p.room.face);
  delete p.draw[kind];
  if(kind !== 'plan'){   /* 정면 입면도를 빼면 남은 첫 장이 정면이 된다(밑그림은 실행할 때 다시 깐다) */
    if(p.draw.front === kind) delete p.draw.front;
    if(front && DSLOT.some(k => p.draw[k] && p.draw[k].rect)) DRAW.todo = true;
    if(DRAW.es === kind) DRAW.es = eFront(p);
  }
  S.dirty = true; renderDraw(); if(S.stage === 'elev') renderElev();
  toast(dk(kind).name + '를 뺐습니다. 공간 치수는 그대로 둡니다.');
}

/* ── 7. 화면 ── */
function dwgDimSpec(kind, i){
  const K = dk(kind), R = i ? ROOMDIM[K.kb] : ROOMDIM.w;
  return {lo: R.lo, hi: R.hi, label: K.name + ' ' + (i ? K.b : K.a), apply: v => {
    const D = dwgData(kind), n = dwgSides(kind); if(!D || !n || !(n[i] > 0)) return false;
    D.mmw = v / n[i]; D.how = 'user'; D.fix = i; D.n = 0; S.dirty = true; dwgSettle(kind); dwgPaint();
  }};
}
function dwgNote(){
  const u = DRAW.ui; if(!u) return;
  const D = dwgData(u.kind), K = dk(u.kind), m = DRAW.mem[u.kind], busy = DRAW.busy[u.kind]; if(!D) return;
  const one = D.n === 1 ? ' 치수가 하나뿐이니 값을 확인해 주세요.' : '';
  u.note.textContent = busy ? busy
    : D.how === 'text' ? '축척: 도면 속 치수 글자 ' + D.n + '개로 맞췄습니다.' + one
    : D.how === 'ocr' ? '축척: 글자 인식(OCR)으로 읽은 치수 ' + D.n + '개로 맞췄습니다.' + one
    : D.how === 'paper' ? '축척: 도면에 적힌 1/' + D.declared + ' 표기로 맞췄습니다. 출력 배율이 다르면 틀릴 수 있으니 치수를 확인해 주세요.'
    : D.how === 'user' ? '축척: 입력한 치수 기준입니다.'
    : (m && m.ocrFail ? '글자 인식을 불러오지 못했습니다. ' : '치수 글자를 찾지 못했습니다. ') + K.a + ' 치수를 입력하면 ' + K.b + '도 따라 맞춰집니다.';
  const R = D.over === K.a ? ROOMDIM.w : ROOMDIM[K.kb];
  u.warn.textContent = D.over ? D.over + ' 값이 넣을 수 있는 범위(' + fmt(R.lo) + '~' + fmt(R.hi) + 'mm)를 벗어나 공간 치수에 넣지 않았습니다. 사각형이나 치수를 맞춰 주세요.'
    : (!D.found && !busy ? '벽선을 찾지 못해 임시 사각형을 두었습니다. 방 안쪽을 누르거나 변을 끌어 맞춰 주세요.' : '');
  u.warn.hidden = !u.warn.textContent;
}
/* 사각형·설치 벽 표시·치수 칸을 지금 값으로 다시 그린다(끄는 동안에도 부른다) */
function dwgPaint(){
  const u = DRAW.ui; if(!u) return;
  const D = dwgData(u.kind); if(!D || !D.rect) return;
  const W = u.cv.width, H = u.cv.height, r = D.rect, x0 = r[0] * W, y0 = r[1] * H, x1 = r[2] * W, y1 = r[3] * H, k = u.roi.w / Math.max(1, u.view.clientWidth), s = 9 * k;
  [['x', x0], ['y', y0], ['width', x1 - x0], ['height', y1 - y0]].forEach(a => u.box.setAttribute(a[0], a[1]));
  if(u.kind === 'plan'){ const e = {top: [x0, y0, x1, y0], bottom: [x0, y1, x1, y1], left: [x0, y0, x0, y1], right: [x1, y0, x1, y1]}[D.wall] || [x0, y0, x1, y0]; ['x1', 'y1', 'x2', 'y2'].forEach((a, i) => u.wall.setAttribute(a, e[i])); }
  u.grips.textContent = '';
  [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1], [x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]].forEach(c => u.grips.append(svg('rect', {x: c[0] - s / 2, y: c[1] - s / 2, width: s, height: s, fill: '#fff', stroke: '#000', 'stroke-width': 1.5, 'vector-effect': 'non-scaling-stroke'})));
  const dm = dwgDims(u.kind); dimShow(u.ia, dm ? dm[0] : null); dimShow(u.ib, dm ? dm[1] : null);
  dwgNote();
}
function renderDraw(){
  const p = S.cur, body = $('#dwgBody'); if(!p || !body) return;
  if(DRAW.own !== p){ dwgForget(); DRAW.own = p; DRAW.es = eFront(p); }
  $$('#dwgTabs button').forEach(b => { const k = b.dataset.dk, on = k === 'wall' ? !!p.walls : (k === 'elev' ? DSLOT : [k]).some(q => p.draw && p.draw[q] && p.draw[q].rect); b.textContent = k === 'wall' ? '벽체' : DKIND[k].name; if(on) b.append(h('i', {title: '첨부됨'})); press(b, k === DRAW.tab); });
  $('#dwgFile').accept = DRAW.tab === 'wall' ? '.json,application/json' : 'application/pdf,image/png,image/jpeg,image/webp';
  if(DRAW.tab === 'wall'){ body.textContent = ''; DRAW.ui = null; dwgRunBtn(); renderWall(body); return; }
  const kind = dwgCur(), K = dk(kind), D = dwgData(kind), m = DRAW.mem[kind], busy = DRAW.busy[kind];
  $('#dwgUp').textContent = K.name + (D && D.rect ? ' 바꾸기' : ' 첨부');
  body.textContent = ''; DRAW.ui = null; dwgRunBtn();
  if(kind !== 'plan'){   /* 입면도는 여러 장: 이름표로 고르고, 한 장을 정면으로 쓴다 */
    const has = k => !!(p.draw && p.draw[k] && p.draw[k].rect), used = DSLOT.filter(k => has(k) || DRAW.busy[k] || k === kind), fr = eFront(p), any = DSLOT.some(has), free = DSLOT.find(k => used.indexOf(k) < 0);
    const bar = h('div', {class: 'eslots chips', role: 'group', 'aria-label': '입면도 목록'}, used.map(k => chip('입면도 ' + (DSLOT.indexOf(k) + 1) + (any && k === fr ? ' · 정면' : ''), k === kind, () => { DRAW.es = k; renderDraw(); })));
    if(free && has(kind)) bar.append(h('button', {type: 'button', class: 'btn sm quiet', text: '입면도 추가', onclick: () => { DRAW.es = free; renderDraw(); $('#dwgFile').click(); }}));
    body.append(bar);
  }
  if(!D || !D.rect){
    body.append(h('p', {class: 'dempty', text: busy || (kind === 'plan' ? '평면도 PDF를 올리면 방의 벽선을 찾아 가로 × 깊이를 읽습니다. 실행을 누르면 공간 치수에 넣고 3D 바닥에 도면을 깝니다.' : '입면도 PDF를 올리면 벽의 가로 × 높이를 읽습니다. 실행을 누르면 공간 치수에 넣고 2D 화면 뒤에 밑그림으로 깝니다.')}));
    return;
  }
  if(!m || !m.cv){ body.append(h('p', {class: 'dempty', text: busy || (D.img ? '도면을 불러오는 중입니다.' : '도면 그림이 남아 있지 않습니다. 다시 첨부해 주세요.')})); if(!m && D.img) dwgRestore(kind); return; }
  if(!m.roi) dwgZoom(kind);
  const cv = m.cv, roi = m.roi, view = h('div', {class: 'dview', role: 'group', 'aria-label': K.name + '. 방 안쪽을 누르면 그 방에 맞추고, 사각형 변을 끌면 벽선에 달라붙습니다.'});
  view.style.width = 'min(100%, ' + Math.round(520 * roi.w / roi.h) + 'px)'; view.style.aspectRatio = roi.w + ' / ' + roi.h;
  Object.assign(cv.style, {left: (-roi.x / roi.w * 100) + '%', top: (-roi.y / roi.h * 100) + '%', width: (cv.width / roi.w * 100) + '%', height: (cv.height / roi.h * 100) + '%'});
  const ov = svg('svg', {viewBox: roi.x + ' ' + roi.y + ' ' + roi.w + ' ' + roi.h, preserveAspectRatio: 'none', 'aria-hidden': 'true'}), used = svg('g'), grips = svg('g');
  const box = svg('rect', {fill: '#e9a23b', 'fill-opacity': .16, stroke: '#e9a23b', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke'});
  const wall = svg('line', {stroke: '#e9a23b', 'stroke-width': 7, 'vector-effect': 'non-scaling-stroke'});   /* 설치 벽은 굵게 표시한다 */ wall.style.display = kind === 'plan' ? '' : 'none';
  m.nums.forEach(t => { if(t.used) used.append(svg('rect', {x: t.x0 - 3, y: t.y0 - 3, width: t.x1 - t.x0 + 6, height: t.y1 - t.y0 + 6, fill: 'none', stroke: '#e9a23b', 'stroke-width': 1.5, 'vector-effect': 'non-scaling-stroke'})); });
  ov.append(used, box, wall, grips); view.append(cv, ov);
  const mk = lab => h('input', {class: 'dimin', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '치수', 'aria-label': K.name + ' ' + lab + ' mm'});
  const ia = mk(K.a), ib = mk(K.b), note = h('p', {class: 'note', 'aria-live': 'polite'}), warn = h('p', {class: 'note warn', role: 'alert'});
  dimWire(ia, () => dwgDimSpec(kind, 0)); dimWire(ib, () => dwgDimSpec(kind, 1));
  const pager = m.doc && m.pages > 1 ? h('span', {class: 'pager'},
    h('button', {type: 'button', class: 'btn sm quiet', 'aria-label': '앞 쪽', text: '‹', disabled: m.page <= 1, onclick: () => dwgPage(kind, m.page - 1)}), m.page + ' / ' + m.pages + '쪽',
    h('button', {type: 'button', class: 'btn sm quiet', 'aria-label': '다음 쪽', text: '›', disabled: m.page >= m.pages, onclick: () => dwgPage(kind, m.page + 1)})) : null;
  const side = h('div', {class: 'dside'},
    h('div', {class: 'file'}, h('b', {text: D.name || K.name, title: D.name || ''}), pager),
    h('div', null, h('h3', {text: '인식한 ' + K.what}), h('div', {class: 'big'}, h('span', {text: K.a}), ia, h('span', {text: '×'}), h('span', {text: K.b}), ib, h('span', {text: 'mm'})), note, warn),
    kind === 'plan' ? h('div', null, h('h3', {text: '설치 벽 (2D 화면에서 정면으로 보는 벽)'}), h('div', {class: 'chips', role: 'group', 'aria-label': '설치 벽'}, DWALL.map(w => chip(w[1], (D.wall || 'top') === w[0], () => { D.wall = w[0]; S.dirty = true; dwgSettle(kind); renderDraw(); }))))
      : (kind === eFront(p) ? h('label', {class: 'check'}, h('input', {type: 'checkbox', checked: D.under !== false, onchange: e => { D.under = e.target.checked; S.dirty = true; if(S.stage === 'elev') renderElev(); }}), '2D 화면에 밑그림으로 깔기')
        : h('div', null, h('button', {type: 'button', class: 'btn sm', text: '정면으로 쓰기', onclick: () => { p.draw.front = kind; p.room.face = dwgKeep('', p.room.face); S.dirty = true; DRAW.todo = true; renderDraw(); if(S.stage === 'elev') renderElev(); }}), h('p', {class: 'note', text: '정면으로 쓰는 입면도만 2D 화면 밑에 깔리고 높이 인식에 쓰입니다.'}))),
    kind === 'plan' ? h('label', {class: 'check'}, h('input', {type: 'checkbox', checked: D.under !== false, onchange: e => { D.under = e.target.checked; S.dirty = true; if(S.stage === 'elev') renderElev(); }}), '평면 화면에 밑그림으로 깔기') : null,
    h('p', {class: 'note', text: '방 안쪽을 누르면 그 방에 맞추고, 사각형 변을 끌면 벽선에 달라붙습니다.'}),
    h('div', {class: 'file'}, D.found ? h('button', {type: 'button', class: 'btn sm quiet', text: m.full ? '잡힌 곳 크게 보기' : '전체 도면 보기', onclick: () => { m.full = !m.full; dwgZoom(kind); renderDraw(); }}) : null,
      h('button', {type: 'button', class: 'btn sm quiet', text: K.name + ' 빼기', onclick: () => dwgRemove(kind)})));
  body.append(h('div', {class: 'dgrid'}, view, side));
  DRAW.ui = {kind, view, cv, roi, box, wall, grips, ia, ib, note, warn};
  dwgPaint(); dwgWire(view, kind);
}
/* 도면 위에서 누르기·끌기 */
function dwgWire(view, kind){
  const m = DRAW.mem[kind], A = m.A, cv = m.cv; let drag = null, last = 0;
  const roi = m.roi, at = ev => { const b = view.getBoundingClientRect(); return {x: roi.x + (ev.clientX - b.left) / b.width * roi.w, y: roi.y + (ev.clientY - b.top) / b.height * roi.h, k: roi.w / b.width}; };
  const px = () => { const r = dwgData(kind).rect; return {x0: r[0] * cv.width, y0: r[1] * cv.height, x1: r[2] * cv.width, y1: r[3] * cv.height}; };
  const edges = pt => {
    const r = px(), tol = 12 * pt.k, inY = pt.y > r.y0 - tol && pt.y < r.y1 + tol, inX = pt.x > r.x0 - tol && pt.x < r.x1 + tol, dl = Math.abs(pt.x - r.x0), dr = Math.abs(pt.x - r.x1), dt = Math.abs(pt.y - r.y0), db = Math.abs(pt.y - r.y1);
    return {l: inY && dl < tol && dl <= dr, r: inY && dr < tol && dr < dl, t: inX && dt < tol && dt <= db, b: inX && db < tol && db < dt};
  };
  /* 끄는 변을 가까운 벽선에 붙인다 */
  const snap = (v, vert, lo, hi, tol) => {
    let best = v, bd = tol;
    (vert ? A.vs : A.hs).forEach(L => { if(L.fr && !A.all) return; const a = vert ? L.y0 : L.x0, b = vert ? L.y1 : L.x1; if(Math.min(b, hi) - Math.max(a, lo) < (hi - lo) * .2) return; const p0 = vert ? L.x0 : L.y0, p1 = vert ? L.x1 : L.y1; (L.t <= DPEN ? [(p0 + p1 + 1) / 2] : [p0, p1 + 1]).forEach(q => { const dd = Math.abs(q - v); if(dd < bd){ bd = dd; best = q; } }); });
    return best;
  };
  view.addEventListener('pointerdown', ev => {
    if(ev.button !== 0) return; const pt = at(ev), e = edges(pt);
    drag = {x: ev.clientX, y: ev.clientY, e, grab: e.l || e.r || e.t || e.b, moved: false};
    try{ view.setPointerCapture(ev.pointerId); }catch(er){}
  });
  view.addEventListener('pointermove', ev => {
    const pt = at(ev);
    if(!drag){ const e = edges(pt); view.style.cursor = (e.l || e.r) && (e.t || e.b) ? 'move' : (e.l || e.r ? 'ew-resize' : (e.t || e.b ? 'ns-resize' : 'crosshair')); return; }
    if(!drag.moved && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 4) return;
    drag.moved = true; if(!drag.grab) return;
    const D = dwgData(kind), r = px(), tol = 10 * pt.k, min = 24, e = drag.e;
    if(e.l) r.x0 = clamp(snap(pt.x, true, r.y0, r.y1, tol), 0, r.x1 - min);
    if(e.r) r.x1 = clamp(snap(pt.x, true, r.y0, r.y1, tol), r.x0 + min, cv.width);
    if(e.t) r.y0 = clamp(snap(pt.y, false, r.x0, r.x1, tol), 0, r.y1 - min);
    if(e.b) r.y1 = clamp(snap(pt.y, false, r.x0, r.x1, tol), r.y0 + min, cv.height);
    D.rect = [r.x0 / cv.width, r.y0 / cv.height, r.x1 / cv.width, r.y1 / cv.height]; D.found = true; S.dirty = true;
    dwgPaint();
  });
  const up = ev => {
    const d = drag; drag = null; if(!d) return;
    if(d.moved){ if(d.grab){ dwgSettle(kind); dwgPaint(); } return; }
    if(d.grab) return;
    const pt = at(ev), r = dwgFind(A, pt.x, pt.y);
    if(!r){ toast('이 자리에서는 벽선을 찾지 못했습니다. 사각형 변을 끌어 맞춰 주세요.'); return; }
    const D = dwgData(kind); D.rect = [r.x0 / cv.width, r.y0 / cv.height, r.x1 / cv.width, r.y1 / cv.height]; D.found = true; S.dirty = true;
    dwgSettle(kind); if(!m.full){ dwgZoom(kind); renderDraw(); } else dwgPaint();
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', () => { drag = null; });
}
function dwgInit(){
  $$('#dwgTabs button').forEach(b => b.addEventListener('click', () => { DRAW.tab = b.dataset.dk; renderDraw(); }));
  $('#dwgFile').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if(f) (DRAW.tab === 'wall' ? wallAttach(f) : dwgAttach(f)); });
  $('#dwgRun').addEventListener('click', dwgRun);
  const sec = $('#dwgSec');
  sec.addEventListener('dragover', e => { if(e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0) e.preventDefault(); });
  sec.addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if(f){ e.preventDefault(); (DRAW.tab === 'wall' ? wallAttach(f) : dwgAttach(f)); } });
}
