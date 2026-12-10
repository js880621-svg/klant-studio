/* ───────── 도면: 첨부 → 범위·축척 검토 → 명시적 적용 ─────────
   PDF·이미지의 선/치수 읽기는 보조 후보일 뿐 CAD 자동 해석이 아니다.
   인식·OCR·영역 변경은 공간/부품을 바꾸지 않는다. 사용자가 검토하고 적용해야 반영된다.
   프로젝트에는 줄인 이미지와 검토 이력을 저장한다. 원본 CAD는 해석하지 않는다. */
const DKIND = {plan: {name: '평면도', what: '평면', a: '가로', b: '깊이', kb: 'd'}, elev: {name: '입면도', what: '입면', a: '가로', b: '높이', kb: 'h'}};
const DWALL = [['top', '위'], ['bottom', '아래'], ['left', '왼쪽'], ['right', '오른쪽']];
const DSLOT = ['elev', 'elev2', 'elev3', 'elev4'];
function dk(key){ return DKIND[key === 'plan' ? 'plan' : 'elev']; }
const DRAW = {tab: 'plan', es: 'elev', own: null, mem: {}, busy: {}, job: {plan: 0, elev: 0, elev2: 0, elev3: 0, elev4: 0}, pend: new Set(), trash: [], ocr: 0, ui: null, todo: false};
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
function dwgMarkEdited(){ S.dirty = true; if(typeof noteEdit === 'function') noteEdit(); if(typeof updateSaveStatus === 'function') updateSaveStatus(); }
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
function dwgCheck(kind){
  const K = dk(kind), D = dwgData(kind), dm = dwgDims(kind); if(!D) return;
  const ra = ROOMDIM.w, rb = ROOMDIM[K.kb];
  D.over = !dm ? '' : (dm[0] < ra.lo || dm[0] > ra.hi ? K.a : (dm[1] < rb.lo || dm[1] > rb.hi ? K.b : ''));
}
function eFront(p){ const d = p && p.draw; if(!d) return 'elev'; if(d.front && d[d.front] && d[d.front].rect) return d.front; return DSLOT.find(k => d[k] && d[k].rect) || 'elev'; }
function dwgCur(){ return DRAW.tab === 'elev' ? DRAW.es : DRAW.tab; }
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
/* 전체 실행도 바로 반영하지 않고 우선순위와 변경 범위를 검토한다. */
function dwgRunSignature(p){ return JSON.stringify([p.room,p.draw,p.walls,p.wallDraft]); }
function dwgRunCommit(p, signature, replaceManual){
  if(S.cur !== p || dwgRunSignature(p) !== signature){ toast('도면 또는 공간이 바뀌었습니다. 다시 검토하세요.'); return false; }
  const candidate=typeof wallCandidate==='function'?wallCandidate(p):null;if(candidate&&!wallValid(candidate))return false;
  const o = dwgWant(); if(!o.any || o.over) return false;
  if(wallCandidate(p) && p.room.walls && p.room.walls.length && !replaceManual) return false;
  const set = {}; ['w','d','h'].forEach(k=>{if(o[k]!=null)set[k]=o[k];});
  if(!Object.keys(set).length){ toast('실제 기준 길이로 축척을 먼저 맞춰 주세요.'); return false; }
  setRoom(set);
  if(wallCandidate(p)){ if(replaceManual) p.room.walls=[];p.walls=Object.assign(clone(wallCandidate(p)),{on:true});delete p.wallDraft; }
  if(o.src.includes('plan')){dwgCrop('plan');const D=dwgData('plan');D.appliedSignature=dwgSignature(D);D.appliedAt=Date.now();}
  if(o.src.includes('elev')){const k=eFront(p);dwgCrop(k);const D=dwgData(k);D.appliedSignature=dwgSignature(D);D.appliedAt=Date.now();}
  DRAW.todo=false;dwgMarkEdited();if(typeof changed==='function')changed({keepPal:true});
  renderDraw();if(V.ok){V.buildRoom();V.need=true;V.setCam('home');}toast('검토한 도면·벽체를 반영했습니다.');return true;
}
function dwgRun(){
  const p=S.cur,o=dwgWant();if(!p||!o.any)return false;
  if(typeof wallCandidate==='function'&&wallCandidate(p)&&!wallValid(wallCandidate(p))){toast('JSON 벽체가 유효하지 않습니다. 수정한 파일로 다시 등록하세요.');return false;}
  if(o.over){toast('공간 치수 범위를 벗어납니다. 후보 치수를 확인하세요.');return false;}
  if(!['w','d','h'].some(k=>o[k]!=null)){toast('실제 기준 길이로 축척을 먼저 맞춰 주세요.');return false;}
  const signature=dwgRunSignature(p), hasManual=!!(wallCandidate(p)&&p.room.walls&&p.room.walls.length),next=Object.assign({},p.room);
  ['w','d','h'].forEach(k=>{if(o[k]!=null)next[k]=o[k];});
  const accepted=h('input',{type:'checkbox'}), replace=h('input',{type:'checkbox'}), apply=h('button',{type:'button',class:'btn primary',text:'검토한 도면·벽체 반영',disabled:true,onclick:()=>{closeDlg();dwgRunCommit(p,signature,replace.checked);}});
  const ready=()=>{apply.disabled=!accepted.checked||(hasManual&&!replace.checked);};accepted.addEventListener('change',ready);replace.addEventListener('change',ready);
  const outside=p.parts.filter(x=>x.type==='post'?x.x+POST.w/2>next.w||x.h>next.h:x.x<0||x.x+x.w>next.w||num(x.y)+(x.type==='drawer'?num(x.h):0)>next.h);
  const body=h('div',{class:'dside'},h('p',{text:'현재 '+[p.room.w,p.room.d,p.room.h].map(fmt).join(' × ')+' mm'}),h('b',{text:'변경 '+[next.w,next.d,next.h].map(fmt).join(' × ')+' mm'}),
    h('p',{text:'적용 우선순위: 벽체 JSON → 평면도(폭·깊이) → 정면 입면도(높이).'}),
    h('p',{text:'선택된 자료: '+o.src.map(k=>({wall:'벽체 JSON',plan:'평면도',elev:'정면 입면도'}[k])).join(', ')}),
    wallCandidate(p)?h('p',{class:'note',text:'JSON에 기록된 좌표·높이·개구부를 사용합니다. 자동 CAD 해석이나 실측 검증이 아니므로 원본 도면과 대조하세요.'}):null,
    outside.length?h('p',{class:'note warn',text:'변경 후 공간을 벗어나는 부품 '+outside.length+'개가 있습니다. 부품 치수를 자동 축소하지 않습니다.'}):null,
    hasManual?h('label',{class:'check'},replace,'직접 등록한 벽 '+p.room.walls.length+'개를 비우고 JSON 벽체로 교체합니다.'):null,
    h('label',{class:'check'},accepted,'자료의 치수·축척·벽체 위치를 확인했습니다.'));
  openDlg('도면·벽체 전체 반영 전 검토',body,[h('button',{type:'button',class:'btn quiet',text:'취소',onclick:closeDlg}),apply]);return true;
}

/* 후보 변경과 확정 반영을 분리한다. */
function dwgSignature(D){ return JSON.stringify([D.rect, D.mmw, D.wall, D.how, D.calibration]); }
function dwgPending(kind){ const D = dwgData(kind); return !!D && D.appliedSignature !== dwgSignature(D); }
function dwgCalibration(points, length, width){
  if(!Array.isArray(points) || points.length !== 2 || !Number.isFinite(length) || length <= 0 || !Number.isFinite(width) || width <= 0) return null;
  if(points.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  const pixels = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y);
  return pixels >= 8 ? {pixels, mmw: length / pixels * width} : null;
}
function dwgProposal(kind){
  const p = S.cur, K = dk(kind), D = dwgData(kind), dm = dwgDims(kind);
  if(kind !== 'plan' && eFront(p) !== kind) return {valid:false,reason:'공간 높이에 반영하려면 이 입면도를 정면으로 선택하세요.'};
  if(!p || !D || !dm) return {valid: false, reason: '먼저 범위와 기준 길이를 확인하세요.'};
  const ra = ROOMDIM.w, rb = ROOMDIM[K.kb];
  D.over = dm[0] < ra.lo || dm[0] > ra.hi ? K.a : (dm[1] < rb.lo || dm[1] > rb.hi ? K.b : '');
  if(D.over) return {valid: false, reason: D.over + ' 값이 지원하는 공간 범위를 벗어납니다.'};
  const room = Object.assign({}, p.room, {w: dm[0]}); room[K.kb] = dm[1];
  const outside = p.parts.filter(x => x.type === 'post' ? x.x + POST.w / 2 > room.w || x.h > room.h : x.x < 0 || x.x + x.w > room.w || num(x.y) + (x.type === 'drawer' ? num(x.h) : 0) > room.h);
  return {valid: true, room, dims: dm, outside, signature: dwgSignature(D)};
}
function dwgApply(kind){
  const p = S.cur, D = dwgData(kind), q = dwgProposal(kind); if(!q.valid) return false;
  const before = clone(p.room), signature = q.signature;
  setRoom({w: q.room.w, [dk(kind).kb]: q.room[dk(kind).kb]});
  D.appliedSignature = signature; D.appliedAt = Date.now();
  D.applied = {w: p.room.w, d: p.room.d, h: p.room.h, how: D.how, baseline: D.calibration || null};
  dwgCrop(kind); dwgMarkEdited();
  if(typeof changed === 'function') changed({keepPal: true});
  toast('검토한 도면 치수를 공간에 반영했습니다.' + (q.outside.length ? ' 공간을 벗어나는 부품 ' + q.outside.length + '개를 확인하세요.' : ''), '치수 되돌리기', () => { setRoom({w: before.w, d: before.d, h: before.h}); D.appliedSignature = null; renderDraw(); });
  if(V.ok) V.setCam('home'); renderDraw(); return true;
}
function dwgReview(kind){
  if(typeof wallCandidate==='function'&&wallCandidate(S.cur))return dwgRun();
  const p = S.cur, D = dwgData(kind), K = dk(kind), q = dwgProposal(kind);
  if(!q.valid){ toast(q.reason); dwgPaint(); return; }
  const source = D.how === 'user' ? '직접 입력한 기준 길이' : D.how === 'ocr' ? 'OCR 보조 인식 (실측 확인 필요)' : D.how === 'paper' ? '도면 표기 축척 1/' + D.declared : 'PDF 치수 글자 보조 인식';
  const body = h('div', {class: 'dside'}, h('p', {text: (D.name || K.name) + ' · ' + (D.page || 1) + '쪽'}),
    h('p', {text: '축척 근거: ' + source}),
    h('p', {text: '선 일치도: ' + (D.lineMatch != null ? Math.round(D.lineMatch * 100) + '% (정확도 보증 아님)' : '직접 지정한 범위')}),
    h('p', {text: '현재 공간: ' + [p.room.w, p.room.d, p.room.h].map(fmt).join(' × ') + ' mm'}),
    h('p', null, h('b', {text: '반영할 공간: ' + [q.room.w, q.room.d, q.room.h].map(fmt).join(' × ') + ' mm'})),
    h('p', {class: 'note', text: '도면의 사각 범위와 축척을 반영합니다. 문·창·벽 두께·CAD 객체는 자동 생성하지 않습니다. 확정한 치수도 현장 실측과 대조하세요.'}),
    q.outside.length ? h('p', {class: 'note warn', text: '변경 후 공간을 벗어나는 부품 ' + q.outside.length + '개가 있습니다. 부품 치수는 자동으로 줄이지 않으므로 반영 후 검토가 필요합니다.'}) : null);
  const accepted = h('input', {type: 'checkbox'}), apply = h('button', {type: 'button', class: 'btn', disabled: true, text: '검토한 치수 반영', onclick: () => {
    if(S.cur !== p || dwgSignature(D) !== q.signature){ toast('도면 후보가 바뀌었습니다. 다시 검토하세요.'); closeDlg(); return; }
    closeDlg(); dwgApply(kind);
  }});
  accepted.addEventListener('change', () => { apply.disabled = !accepted.checked; });
  body.append(h('label', {class: 'check'}, accepted, '도면 범위와 기준 치수를 확인했습니다.'));
  openDlg('도면 치수 반영 전 검토', body, [h('button', {type: 'button', class: 'btn quiet', text: '돌아가기', onclick: closeDlg}), apply]);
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
/* 그림에 번호를 붙인다. 과거 저장본이 참조할 수 있으므로 교체한 이미지를 즉시 지우지 않는다. */
function dwgKeep(url, old){
  if(old) DRAW.trash.push(old);   /* 버전·실행 취소가 가리킬 수 있어 즉시 삭제하지 않는다. */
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
  dwgMarkEdited();
}
function dwgFaceUrl(p){
  const D = p.draw && p.draw[eFront(p)], id = p.room && p.room.face; if(!D || !id || D.under === false) return '';
  if(IMG.has(id)) return safeImg(IMG.get(id));
  if(DRAW.faceWait !== id){ DRAW.faceWait = id; Store.getImage(id).then(u => { if(u && S.cur === p && S.stage === 'elev' && inWork()) renderElev(); }); }
  return '';
}
function dwgPlanUrl(p){
  const D = p.draw && p.draw.plan, id = p.room && p.room.plan; if(!D || !id || D.under === false) return '';
  if(IMG.has(id)) return safeImg(IMG.get(id));
  if(DRAW.planWait !== id){ DRAW.planWait = id; Store.getImage(id).then(u => { if(u && S.cur === p && S.stage === 'elev' && inWork()) renderElev(); }); }
  return '';
}
function dwgImages(p){ return [p.room && p.room.face].concat(['plan'].concat(DSLOT).map(k => p.draw && p.draw[k] && p.draw[k].img)).filter(Boolean); }
async function dwgFlush(p,owner){
  const ids = dwgImages(p).concat(p.room && p.room.plan ? [p.room.plan] : []);
  for(const id of ids){ if(owner && Store.ownerKey()!==owner)throw {code:'session-changed'};if(DRAW.pend.has(id) && IMG.has(id)){ await Store.keepImage(id, IMG.get(id)); DRAW.pend.delete(id); } }
}
function dwgSaved(p){ DRAW.trash.splice(0); /* 이전 저장본의 이미지 참조를 보존한다. 참조 기반 정리는 별도 관리 작업에서만 한다. */ }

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
  Object.assign(D, {name: m.name, page: n, pages: m.pages, ar: cv.height / cv.width, rect: [r.x0 / cv.width, r.y0 / cv.height, r.x1 / cv.width, r.y1 / cv.height], found: !r.guess, lineMatch: r.q == null ? null : r.q, appliedSignature: null, calibration: null, mmw: null, how: null, n: 0, declared: 0, over: ''});
  D.img = dwgKeep(dwgShrink(cv, 1600, 230000), D.img);
  const sc = dwgScale(m.A, m.nums);
  if(sc){ D.mmw = sc.s * cv.width; D.how = 'text'; D.n = sc.n; }
  else if(paper){ D.mmw = paper * cv.width; D.how = 'paper'; D.declared = declared; }
  dwgMarkEdited(); DRAW.busy[kind] = ''; m.full = false; dwgZoom(kind);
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
    if(sc && D && D.how !== 'user'){ D.mmw = sc.s * m.cv.width; D.how = 'ocr'; D.n = sc.n; dwgMarkEdited(); DRAW.busy[kind] = ''; dwgSettle(kind); renderDraw(); return; }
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
/* 후보만 갱신한다. 공간 치수와 밑그림은 검토 버튼으로 확정할 때 바뀐다. */
function dwgSettle(kind){ DRAW.todo = true; dwgRunBtn(); const D = dwgData(kind); if(D) D.over = dwgProposal(kind).valid ? '' : D.over; dwgPaint(); }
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
  dwgMarkEdited(); renderDraw(); if(S.stage === 'elev') renderElev();
  toast(dk(kind).name + '를 뺐습니다. 공간 치수는 그대로 둡니다.');
}

/* ── 7. 화면 ── */
function dwgDimSpec(kind, i){
  const K = dk(kind), R = i ? ROOMDIM[K.kb] : ROOMDIM.w;
  return {lo: R.lo, hi: R.hi, label: K.name + ' ' + (i ? K.b : K.a), apply: v => {
    const D = dwgData(kind), n = dwgSides(kind); if(!D || !n || !(n[i] > 0)) return false;
    D.mmw = v / n[i]; D.how = 'user'; D.fix = i; D.n = 0; D.calibration = null; dwgMarkEdited(); dwgPaint();
  }, done: () => dwgPaint()};
}
function dwgNote(){
  const u = DRAW.ui; if(!u) return;
  const D = dwgData(u.kind), K = dk(u.kind), m = DRAW.mem[u.kind], busy = DRAW.busy[u.kind]; if(!D) return;
  const one = D.n === 1 ? ' 치수가 하나뿐이니 값을 확인해 주세요.' : '';
  u.note.textContent = busy ? busy
    : D.how === 'text' ? '검토 후보 · PDF 치수 글자 ' + D.n + '개로 계산했습니다.' + one
    : D.how === 'ocr' ? '검토 후보 · OCR 치수 ' + D.n + '개로 계산했습니다.' + one
    : D.how === 'paper' ? '검토 후보 · 도면의 1/' + D.declared + ' 표기로 맞췄습니다. 출력 배율이 다르면 틀릴 수 있으니 치수를 확인해 주세요.'
    : D.how === 'user' ? '검토 후보 · 직접 입력한 기준 길이입니다.'
    : (m && m.ocrFail ? '글자 인식을 불러오지 못했습니다. ' : '치수 글자를 찾지 못했습니다. ') + K.a + ' 치수를 입력하면 ' + K.b + '도 따라 맞춰집니다.';
  const R = D.over === K.a ? ROOMDIM.w : ROOMDIM[K.kb];
  u.warn.textContent = D.over ? D.over + ' 값이 넣을 수 있는 범위(' + fmt(R.lo) + '~' + fmt(R.hi) + 'mm)를 벗어나 공간 치수에 넣지 않았습니다. 사각형이나 치수를 맞춰 주세요.'
    : (!D.found && !busy ? '벽선을 찾지 못해 임시 사각형을 두었습니다. 방 안쪽을 누르거나 변을 끌어 맞춰 주세요.' : '');
  u.warn.hidden = !u.warn.textContent;
  if(u.apply){ u.apply.disabled = !dwgProposal(u.kind).valid || !!busy; u.apply.textContent = dwgPending(u.kind) ? '치수 검토 후 공간에 반영' : '반영 완료 · 다시 검토'; }
  if(u.status) u.status.textContent = dwgPending(u.kind) ? '공간에는 아직 반영하지 않았습니다.' : '검토한 치수를 공간에 반영했습니다.';
}
function dwgUseCalibration(kind){
  const m = DRAW.mem[kind], D = dwgData(kind), u = DRAW.ui;
  if(!m || !D || !u) return;
  const mm = Number(u.known.value), c = dwgCalibration(m.calPoints, mm, m.cv.width);
  if(!c){ toast('도면에서 서로 떨어진 두 점을 선택하고 실제 길이(mm)를 입력하세요.'); return; }
  D.mmw = c.mmw; D.how = 'user'; D.fix = -1; D.n = 0;
  D.calibration = {length: mm, points: m.calPoints.map(p => ({x: p.x / m.cv.width, y: p.y / m.cv.height}))};
  m.calibrating = false; dwgMarkEdited(); dwgPaint(); toast('기준 길이를 계산했습니다. 후보 치수를 확인한 뒤 반영하세요.');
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
  if(u.calMarks){
    u.calMarks.textContent = ''; const m = DRAW.mem[u.kind];
    (m.calPoints || []).forEach((pt, i) => { u.calMarks.append(svg('circle', {cx: pt.x, cy: pt.y, r: 6 * k, fill: '#1683cf', stroke: '#fff', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke'})); });
    if(m.calPoints && m.calPoints.length === 2) u.calMarks.append(svg('line', {x1: m.calPoints[0].x, y1: m.calPoints[0].y, x2: m.calPoints[1].x, y2: m.calPoints[1].y, stroke: '#1683cf', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke'}));
    u.pointStatus.textContent = m.calibrating ? (m.calPoints.length ? '두 번째 점을 선택하세요.' : '도면에서 첫 번째 점을 선택하세요.') : m.calPoints && m.calPoints.length === 2 ? '두 점 선택 완료 · 실제 길이를 입력하세요.' : '두 점을 선택하면 축척을 직접 맞출 수 있습니다.';
  }
  const dm = dwgDims(u.kind); dimShow(u.ia, dm ? dm[0] : null); dimShow(u.ib, dm ? dm[1] : null);
  dwgNote();
}
function renderDraw(){
  const p = S.cur, body = $('#dwgBody'); if(!p || !body) return;
  if(DRAW.own !== p){ dwgForget(); DRAW.own = p; DRAW.es = eFront(p); }
  $$('#dwgTabs button').forEach(b => { const k = b.dataset.dk, on = k === 'wall' ? !!(p.walls||p.wallDraft) : (k === 'elev' ? DSLOT : [k]).some(q => p.draw && p.draw[q] && p.draw[q].rect); b.textContent = k === 'wall' ? '벽체' : DKIND[k].name; if(on) b.append(h('i', {title: '첨부됨'})); press(b, k === DRAW.tab); });
  $('#dwgFile').accept = DRAW.tab === 'wall' ? '.json,application/json' : 'application/pdf,image/png,image/jpeg,image/webp';
  body.textContent = ''; DRAW.ui = null; dwgRunBtn();
  if(DRAW.tab === 'wall'){ renderWall(body); return; }
  const kind = dwgCur(), K = dk(kind), D = dwgData(kind), m = DRAW.mem[kind], busy = DRAW.busy[kind];
  $('#dwgUp').textContent = K.name + (D && D.rect ? ' 바꾸기' : ' 첨부');
  if(kind !== 'plan'){
    const has = k => !!(p.draw && p.draw[k] && p.draw[k].rect), used = DSLOT.filter(k => has(k) || DRAW.busy[k] || k === kind), fr = eFront(p), any = DSLOT.some(has), free = DSLOT.find(k => used.indexOf(k) < 0);
    const bar = h('div', {class: 'eslots chips', role: 'group', 'aria-label': '입면도 목록'}, used.map(k => chip('입면도 ' + (DSLOT.indexOf(k) + 1) + (any && k === fr ? ' · 정면' : ''), k === kind, () => { DRAW.es = k; renderDraw(); })));
    if(free && has(kind)) bar.append(h('button', {type: 'button', class: 'btn sm quiet', text: '입면도 추가', onclick: () => { DRAW.es = free; renderDraw(); $('#dwgFile').click(); }}));
    body.append(bar);
  }
  if(!D || !D.rect){
    body.append(h('p', {class: 'dempty', text: busy || (kind === 'plan' ? '1. 평면도 PDF·이미지를 첨부하세요. 2. 범위를 지정하고 두 점의 실제 길이를 입력하세요. 3. 치수를 검토한 뒤 공간에 반영하세요.' : '1. 입면도 PDF·이미지를 첨부하세요. 2. 범위를 지정하고 기준 길이를 입력하세요. 3. 검토 후 공간 높이에 반영하세요.')}));
    body.append(h('button', {type: 'button', class: 'btn sm quiet', text: '벽·문·창 직접 등록', onclick: dwgWallEditor})); return;
  }
  if(!m || !m.cv){ body.append(h('p', {class: 'dempty', text: busy || (D.img ? '도면을 불러오는 중입니다.' : '도면 그림이 남아 있지 않습니다. 다시 첨부해 주세요.')})); if(!m && D.img) dwgRestore(kind); return; }
  if(!m.roi) dwgZoom(kind);
  const cv = m.cv, roi = m.roi, view = h('div', {class: 'dview', role: 'group', 'aria-label': K.name + '. 방 안쪽을 누르면 그 방에 맞추고, 사각형 변을 끌면 벽선에 달라붙습니다.'});
  view.style.width = 'min(100%, ' + Math.round(520 * roi.w / roi.h) + 'px)'; view.style.aspectRatio = roi.w + ' / ' + roi.h;
  Object.assign(cv.style, {left: (-roi.x / roi.w * 100) + '%', top: (-roi.y / roi.h * 100) + '%', width: (cv.width / roi.w * 100) + '%', height: (cv.height / roi.h * 100) + '%'});
  const ov = svg('svg', {viewBox: roi.x + ' ' + roi.y + ' ' + roi.w + ' ' + roi.h, preserveAspectRatio: 'none', 'aria-hidden': 'true'}), used = svg('g'), grips = svg('g'), calMarks = svg('g');
  const box = svg('rect', {fill: '#e9a23b', 'fill-opacity': .16, stroke: '#e9a23b', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke'});
  const wall = svg('line', {stroke: '#e9a23b', 'stroke-width': 7, 'vector-effect': 'non-scaling-stroke'});   /* 설치 벽은 굵게 표시한다 */ wall.style.display = kind === 'plan' ? '' : 'none';
  m.nums.forEach(t => { if(t.used) used.append(svg('rect', {x: t.x0 - 3, y: t.y0 - 3, width: t.x1 - t.x0 + 6, height: t.y1 - t.y0 + 6, fill: 'none', stroke: '#e9a23b', 'stroke-width': 1.5, 'vector-effect': 'non-scaling-stroke'})); });
  ov.append(used, box, wall, grips, calMarks); view.append(cv, ov);
  const mk = lab => h('input', {class: 'dimin', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '치수', 'aria-label': K.name + ' ' + lab + ' mm'});
  const ia = mk(K.a), ib = mk(K.b), note = h('p', {class: 'note', 'aria-live': 'polite'}), warn = h('p', {class: 'note warn', role: 'alert'});
  dimWire(ia, () => dwgDimSpec(kind, 0)); dimWire(ib, () => dwgDimSpec(kind, 1));
  const pager = m.doc && m.pages > 1 ? h('span', {class: 'pager'},
    h('button', {type: 'button', class: 'btn sm quiet', 'aria-label': '앞 쪽', text: '‹', disabled: m.page <= 1, onclick: () => dwgPage(kind, m.page - 1)}), m.page + ' / ' + m.pages + '쪽',
    h('button', {type: 'button', class: 'btn sm quiet', 'aria-label': '다음 쪽', text: '›', disabled: m.page >= m.pages, onclick: () => dwgPage(kind, m.page + 1)})) : null;
  const pointStatus = h('p', {class: 'note', 'aria-live': 'polite'}), status = h('p', {class: 'note', 'aria-live': 'polite'});
  const known = h('input', {type: 'number', min: 1, step: 1, inputmode: 'decimal', placeholder: '예: 도면에 적힌 길이', value: D.calibration ? D.calibration.length : '', 'aria-label': '두 점 사이 실제 길이 mm'});
  const apply = h('button', {type: 'button', class: 'btn', text: '치수 검토 후 공간에 반영', onclick: () => dwgReview(kind)});
  const calibration = h('div', {class: 'group'}, h('h3', {text: '2. 기준 길이 맞추기'}),
    h('button', {type: 'button', class: 'btn sm quiet', text: '도면에서 두 점 선택', onclick: () => { m.calPoints = []; m.calibrating = true; dwgPaint(); }}), pointStatus,
    h('label', {class: 'fld'}, h('span', {text: '두 점 사이 실제 길이 · mm'}), h('span', {class: 'inp'}, known)),
    h('button', {type: 'button', class: 'btn sm quiet', text: '이 길이로 축척 계산', onclick: () => dwgUseCalibration(kind)}));
  const side = h('div', {class: 'dside'},
    h('div', {class: 'file'}, h('b', {text: D.name || K.name, title: D.name || ''}), pager),
    h('div', null, h('h3', {text: '1. 범위와 치수 후보 확인'}), h('div', {class: 'big'}, h('span', {text: K.a}), ia, h('span', {text: '×'}), h('span', {text: K.b}), ib, h('span', {text: 'mm'})), note, warn),
    kind === 'plan' ? h('div', null, h('h3', {text: '설치 벽 (2D 화면에서 정면으로 보는 벽)'}), h('div', {class: 'chips', role: 'group', 'aria-label': '설치 벽'}, DWALL.map(w => chip(w[1], (D.wall || 'top') === w[0], () => { D.wall = w[0]; dwgMarkEdited(); dwgSettle(kind, true); renderDraw(); }))))
      : h('label', {class: 'check'}, h('input', {type: 'checkbox', checked: D.under !== false, onchange: e => { D.under = e.target.checked; dwgMarkEdited(); if(S.stage === 'elev') renderElev(); }}), '2D 화면에 밑그림으로 깔기'),
    kind !== 'plan' && kind !== eFront(p) ? h('button', {type:'button',class:'btn sm quiet',text:'정면으로 쓰기',onclick:()=>{p.draw.front=kind;DRAW.todo=true;dwgMarkEdited();renderDraw();}}) : null,
    kind === 'plan' ? h('label',{class:'check'},h('input',{type:'checkbox',checked:D.under!==false,onchange:e=>{D.under=e.target.checked;dwgMarkEdited();if(S.stage==='elev')renderElev();}}),'평면 화면에 밑그림 표시') : null,
    calibration, h('div', null, h('h3', {text: '3. 검토 후 반영'}), status, apply),
    h('p', {class: 'note', text: '범위 변경은 후보만 바꿉니다. 방 안쪽을 누르거나 모서리를 끌어 맞춘 뒤 검토 버튼을 누르세요.'}),
    h('button', {type: 'button', class: 'btn sm quiet', text: '벽·문·창 직접 등록', onclick: dwgWallEditor}),
    h('div', {class: 'file'}, D.found ? h('button', {type: 'button', class: 'btn sm quiet', text: m.full ? '잡힌 곳 크게 보기' : '전체 도면 보기', onclick: () => { m.full = !m.full; dwgZoom(kind); renderDraw(); }}) : null,
      h('button', {type: 'button', class: 'btn sm quiet', text: K.name + ' 빼기', onclick: () => dwgRemove(kind)})));
  body.append(h('div', {class: 'dgrid'}, view, side));
  DRAW.ui = {kind, view, cv, roi, box, wall, grips, calMarks, ia, ib, note, warn, apply, status, known, pointStatus};
  if(!m.calPoints) m.calPoints = D.calibration ? D.calibration.points.map(pt => ({x: pt.x * cv.width, y: pt.y * cv.height})) : [];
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
    if(ev.button !== 0 || m.calibrating) return; const pt = at(ev), e = edges(pt);
    drag = {x: ev.clientX, y: ev.clientY, e, grab: e.l || e.r || e.t || e.b, moved: false, before: clone(dwgData(kind).rect),beforeFound:dwgData(kind).found};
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
    D.rect = [r.x0 / cv.width, r.y0 / cv.height, r.x1 / cv.width, r.y1 / cv.height]; D.found = true;
    /* 범위를 끄는 중에는 후보 표시만 바꾼다. */
    dwgPaint();
  });
  const up = ev => {
    if(m.calibrating){ const pt = at(ev); if(pt.x >= 0 && pt.y >= 0 && pt.x <= cv.width && pt.y <= cv.height){ m.calPoints.push({x: pt.x, y: pt.y}); if(m.calPoints.length > 2) m.calPoints = [m.calPoints[m.calPoints.length - 1]]; if(m.calPoints.length === 2) m.calibrating = false; dwgPaint(); } return; }
    const d = drag; drag = null; if(!d) return;
    if(d.moved){ if(d.grab){ dwgMarkEdited();dwgSettle(kind, true); dwgPaint(); if(V.ok) V.setCam('home'); } return; }
    if(d.grab) return;
    const pt = at(ev), r = dwgFind(A, pt.x, pt.y);
    if(!r){ toast('이 자리에서는 벽선을 찾지 못했습니다. 사각형 변을 끌어 맞춰 주세요.'); return; }
    const D = dwgData(kind); D.rect = [r.x0 / cv.width, r.y0 / cv.height, r.x1 / cv.width, r.y1 / cv.height]; D.found = true; D.lineMatch = r.q; dwgMarkEdited();
    dwgSettle(kind, false); if(!m.full){ dwgZoom(kind); renderDraw(); } else dwgPaint();
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', () => { if(drag && drag.before){ dwgData(kind).rect = drag.before;dwgData(kind).found=drag.beforeFound; dwgPaint(); } drag = null; });
}
/* 수동 벽·개구부: 실측값만 저장한다. 자동 CAD 해석 결과와 구분한다. */
function dwgValidateWalls(room, walls){
  const errors = [], ids = new Set();
  if(!Array.isArray(walls) || walls.length > 100) return ['벽은 최대 100개까지 등록할 수 있습니다.'];
  walls.forEach((w, i) => {
    const label = '벽 ' + (i + 1), vals = ['x1', 'z1', 'x2', 'z2', 'thickness', 'height'];
    if(!w.id || ids.has(w.id)) errors.push(label + ': 식별자가 없거나 중복됩니다.'); ids.add(w.id);
    if(vals.some(k => !Number.isFinite(w[k]))){ errors.push(label + ': 좌표·두께·높이를 숫자로 입력하세요.'); return; }
    const length = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
    if(length <= 0) errors.push(label + ': 시작점과 끝점이 같을 수 없습니다.');
    if(w.x1 < 0 || w.x2 < 0 || w.x1 > room.w || w.x2 > room.w || w.z1 < 0 || w.z2 < 0 || w.z1 > room.d || w.z2 > room.d) errors.push(label + ': 벽 중심선 좌표가 공간 범위를 벗어납니다.');
    if(w.thickness <= 0 || w.thickness > Math.min(room.w, room.d) || w.height <= 0 || w.height > room.h) errors.push(label + ': 두께는 양수, 높이는 천장 높이 이내로 입력하세요.');
    const opened = [], openingIds = new Set();
    if(!Array.isArray(w.openings || []) || (w.openings || []).length > 50){ errors.push(label + ': 개구부는 최대 50개까지 등록할 수 있습니다.'); return; }
    (w.openings || []).forEach((o, j) => {
      const name = label + ' 개구부 ' + (j + 1);
      if(!o.id || openingIds.has(o.id)) errors.push(name + ': 식별자가 없거나 중복됩니다.'); openingIds.add(o.id);
      if(!['door', 'window'].includes(o.type) || ['offset', 'width', 'height', 'sill'].some(k => !Number.isFinite(o[k]))){ errors.push(name + ': 유형과 치수를 입력하세요.'); return; }
      if(o.offset < 0 || o.width <= 0 || o.offset + o.width > length || o.height <= 0 || o.sill < 0 || o.sill + o.height > w.height) errors.push(name + ': 벽 길이·높이 범위를 벗어납니다.');
      if(o.type === 'door' && o.sill !== 0) errors.push(name + ': 출입문 하단 높이는 0으로 입력하세요.');
      if(opened.some(a => o.offset < a.offset + a.width && o.offset + o.width > a.offset && o.sill < a.sill + a.height && o.sill + o.height > a.sill)) errors.push(name + ': 다른 개구부와 겹칩니다.');
      opened.push(o);
    });
  });
  return errors;
}
function dwgWallPreview(room, walls){
  const pad = Math.max(room.w, room.d) * .05, out = svg('svg', {viewBox: [-pad, -pad, room.w + pad * 2, room.d + pad * 2].join(' '), role: 'img', 'aria-label': '벽과 문·창 위치 평면 미리보기'});
  out.style.cssText = 'width:100%;max-height:340px;min-height:180px;background:#f3f4f5;border:1px solid #d8dcdf;border-radius:6px;';
  out.append(svg('rect', {x: 0, y: 0, width: room.w, height: room.d, fill: '#fff', stroke: '#b7bfc5', 'stroke-width': 1, 'stroke-dasharray': '6 4', 'vector-effect': 'non-scaling-stroke'}));
  walls.forEach((w, i) => {
    const length = Math.hypot(w.x2 - w.x1, w.z2 - w.z1); if(!length || ['x1', 'z1', 'x2', 'z2', 'thickness'].some(k => !Number.isFinite(w[k]))) return;
    out.append(svg('line', {x1: w.x1, y1: w.z1, x2: w.x2, y2: w.z2, stroke: '#515b64', 'stroke-width': Math.max(1, w.thickness), 'stroke-linecap': 'butt'}));
    (w.openings || []).forEach(o => {
      if(['offset', 'width'].some(k => !Number.isFinite(o[k]))) return;
      const a = o.offset / length, b = (o.offset + o.width) / length;
      out.append(svg('line', {x1: w.x1 + (w.x2 - w.x1) * a, y1: w.z1 + (w.z2 - w.z1) * a, x2: w.x1 + (w.x2 - w.x1) * b, y2: w.z1 + (w.z2 - w.z1) * b, stroke: o.type === 'door' ? '#fafafa' : '#79b9d6', 'stroke-width': Math.max(1, w.thickness) + 1}));
    });
    out.append(svg('text', {x: (w.x1 + w.x2) / 2, y: (w.z1 + w.z2) / 2 - 60, fill: '#17212b', 'font-size': Math.max(room.w, room.d) / 45, 'text-anchor': 'middle'}, '벽 ' + (i + 1)));
  });
  return out;
}
function dwgWallEditor(){
  const p = S.cur; if(!p) return;
  const original = JSON.stringify(p.room), room = clone(p.room), walls = clone(room.walls || []), jsonActive=!!(p.walls&&p.walls.on), replaceJson=h('input',{type:'checkbox'});
  let selected = walls.length ? walls[0].id : null;
  const box = h('div', {class: 'dside'}), preview = h('div'), details = h('div'), error = h('p', {class: 'note warn', role: 'alert'});
  const save = h('button', {type: 'button', class: 'btn', text: '벽·개구부 반영', onclick: () => {
    if(jsonActive&&!replaceJson.checked){error.textContent='JSON 벽체 대신 직접 등록한 벽을 사용한다는 항목을 확인하세요.';return;}
    const errors = dwgValidateWalls(room, walls); if(errors.length){ error.textContent = errors.join(' '); return; }
    if(S.cur !== p || JSON.stringify(p.room) !== original){ error.textContent = '공간 설정이 바뀌었습니다. 닫고 다시 열어 주세요.'; return; }
    p.room.walls = clone(walls); if(jsonActive)p.walls.on=false; closeDlg(); dwgMarkEdited();
    if(V.ok){ V.buildRoom(); V.need = true; }
    if(typeof changed === 'function') changed({keepPal: true});
    toast(walls.length ? '직접 입력한 벽·개구부를 반영했습니다.' : '기본 사각 공간 벽으로 돌아갔습니다.');
  }});
  const paint = () => {
    preview.textContent = ''; preview.append(dwgWallPreview(room, walls));
    const errs = dwgValidateWalls(room, walls); error.textContent = errs.length ? errs[0] + (errs.length > 1 ? ' 외 ' + (errs.length - 1) + '건' : '') : (walls.length ? '입력한 벽 ' + walls.length + '개 · 문·창 개구부 ' + walls.reduce((n, w) => n + (w.openings || []).length, 0) + '개' : '등록한 벽이 없으면 기본 사각 공간 벽을 사용합니다.');
    save.disabled = !!errs.length;
  };
  const field = (label, obj, key, max) => h('label', {class: 'fld'}, h('span', {text: label + ' · mm'}), h('span', {class: 'inp'}, h('input', {type: 'number', min: 0, max, step: 1, inputmode: 'decimal', value: Number.isFinite(obj[key]) ? obj[key] : '', oninput: e => { obj[key] = e.target.value.trim() === '' ? null : Number(e.target.value); paint(); }})));
  const render = () => {
    details.textContent = '';
    details.append(h('label', {class: 'fld'}, h('span', {text: '수정할 벽'}), h('span', {class: 'inp'}, h('select', {value: selected || '', onchange: e => { selected = e.target.value; render(); }}, h('option', {value: '', text: '벽 선택'}), walls.map((w, i) => h('option', {value: w.id, text: '벽 ' + (i + 1) + ' · ' + (Number.isFinite(w.x1) ? fmt(w.x1) : '?') + ', ' + (Number.isFinite(w.z1) ? fmt(w.z1) : '?')}))))));
    const w = walls.find(v => v.id === selected);
    if(w){
      details.append(h('div', {class: 'grid2'}, field('시작 X', w, 'x1', room.w), field('시작 Z', w, 'z1', room.d), field('끝 X', w, 'x2', room.w), field('끝 Z', w, 'z2', room.d), field('벽 두께', w, 'thickness', Math.min(room.w, room.d)), field('벽 높이', w, 'height', room.h)));
      details.append(h('button', {type: 'button', class: 'btn sm quiet danger', text: '선택한 벽 삭제', onclick: () => { walls.splice(walls.indexOf(w), 1); selected = walls.length ? walls[0].id : null; render(); }}));
      details.append(h('h3', {text: '문·창 개구부'}), h('p', {class: 'note', text: '시작점에서의 거리, 폭, 높이를 실측값으로 입력합니다. 문짝·창틀·유리는 자동 생성하지 않습니다.'}));
      (w.openings || []).forEach((o, i) => {
        details.append(h('div', {class: 'group'}, h('b', {text: '개구부 ' + (i + 1)}),
          h('label', {class: 'fld'}, h('span', {text: '유형'}), h('span', {class: 'inp'}, h('select', {value: o.type, onchange: e => { o.type = e.target.value; if(o.type === 'door') o.sill = 0; render(); }}, h('option', {value: 'door', text: '출입문'}), h('option', {value: 'window', text: '창'})))),
          h('div', {class: 'grid2'}, field('벽 시작점에서', o, 'offset'), field('개구부 폭', o, 'width'), field('개구부 높이', o, 'height', w.height), o.type === 'window' ? field('바닥에서 창 하단', o, 'sill', w.height) : h('p', {class: 'note', text: '출입문 하단: 바닥 0 mm'})),
          h('button', {type: 'button', class: 'btn sm quiet danger', text: '개구부 삭제', onclick: () => { w.openings.splice(i, 1); render(); }})));
      });
      details.append(h('button', {type: 'button', class: 'btn sm quiet', disabled: (w.openings || []).length >= 50, text: '개구부 추가', onclick: () => { (w.openings || (w.openings = [])).push({id: rid('opening'), type: 'door', offset: null, width: null, height: null, sill: 0}); render(); }}));
    }
    paint();
  };
  box.append(h('p', {text: '공간 ' + [room.w, room.d, room.h].map(fmt).join(' × ') + ' mm · 중심선 좌표 기준'}),
    h('p', {class: 'note', text: '도면을 참고해 벽 중심선의 시작·끝 좌표와 실제 두께를 입력하세요. 모든 외곽 벽을 직접 등록하면 기존 사각 벽 대신 사용합니다. 파란 구간은 창, 비어 있는 구간은 출입문입니다.'}), preview,
    jsonActive?h('label',{class:'check'},replaceJson,'현재 JSON 벽체를 비활성화하고 직접 등록한 벽을 사용합니다.'):null,
    h('button', {type: 'button', class: 'btn sm quiet', text: '벽 추가', onclick: () => { if(walls.length >= 100) return; const w = {id: rid('wall'), x1: null, z1: null, x2: null, z2: null, thickness: null, height: room.h, openings: []}; walls.push(w); selected = w.id; render(); }}), details, error);
  openDlg('벽·문·창 직접 등록', box, [h('button', {type: 'button', class: 'btn quiet', text: '취소', onclick: closeDlg}), save]); render();
}
function dwgInit(){
  $$('#dwgTabs button').forEach(b => b.addEventListener('click', () => { DRAW.tab = b.dataset.dk; renderDraw(); }));
  $('#dwgFile').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if(f) (DRAW.tab === 'wall' ? wallAttach(f) : dwgAttach(f)); });
  const run = $('#dwgRun'); if(run) run.addEventListener('click', dwgRun);
  const sec = $('#dwgSec');
  sec.addEventListener('dragover', e => { if(e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0) e.preventDefault(); });
  sec.addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if(f){ e.preventDefault(); (DRAW.tab === 'wall' ? wallAttach(f) : dwgAttach(f)); } });
}

