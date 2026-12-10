(function(){
'use strict';
/* ───────── 도우미 ───────── */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const PROPS = {checked:1, disabled:1, hidden:1, selected:1, type:1, id:1, title:1, src:1, alt:1, href:1, placeholder:1, htmlFor:1, multiple:1, accept:1, name:1};
function h(tag, attrs){
  const e = document.createElement(tag); let val;
  if(attrs) for(const k in attrs){
    const v = attrs[k];
    if(v == null || v === false) continue;
    if(k === 'value'){ val = v; continue; }
    if(k === 'class') e.className = v;
    else if(k === 'text') e.textContent = v;
    else if(k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if(PROPS[k]) e[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for(let i = 2; i < arguments.length; i++) put(e, arguments[i]);
  if(val !== undefined) e.value = val;
  return e;
}
function put(e, c){ if(c == null || c === false) return; if(Array.isArray(c)){ c.forEach(x => put(e, x)); return; } e.append(c.nodeType ? c : document.createTextNode(String(c))); }
function svg(tag, attrs){
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  if(attrs) for(const k in attrs) if(attrs[k] != null) e.setAttribute(k, attrs[k]);
  for(let i = 2; i < arguments.length; i++){ const c = arguments[i]; if(c != null) e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}
const clone = o => JSON.parse(JSON.stringify(o));
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : (d === undefined ? 0 : d); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const snap10 = v => Math.round(v / 10) * 10;
const fmt = n => Math.round(num(n)).toLocaleString('ko-KR');
const won = n => fmt(n) + '원';
const rid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const day = t => { if(!t) return ''; const d = new Date(t); return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0'); };

/* ───────── 제품 상수 ───────── */
const MM = 0.001;
const POST = {w: 40, d: 30, gap: 10};
const THICK = {metal: 20, wood: 22, glass: 10};
const LED_W_PER_M = 10;
const FIN = {
  titanium: {name: '티타늄그레이', hex: '#8f8e8a'},
  rosegold: {name: '로즈골드', hex: '#c9a08d'},
  ral: {name: 'RAL 컬러(비규격)', hex: '#2f3a44'}
};
const GLASS = {
  clear: {name: '클리어글라스', opacity: .22, reflect: .45, tint: '#dfe9e6'},
  half: {name: '하프글라스', opacity: .55, reflect: .8, tint: '#7d8286'},
  mirror: {name: '미러글라스', opacity: 1, reflect: 1, tint: '#eef1f2'}
};
const MAT = {metal: '금속', wood: '목재', glass: '유리'};
const TYPE = {post: '포스트', shelf: '선반', hanger: '행거바', drawer: '서랍'};
const KEYS = {post: '포스트', 'shelf-metal': '금속 선반', 'shelf-wood': '목재 선반', 'shelf-glass': '유리 선반', hanger: '행거바', drawer: '서랍', led: 'LED 조명', acc: '부속'};
const GROUPS = [['base', '기본 구성', ['post']], ['mod', '모듈', ['shelf-metal', 'shelf-wood', 'shelf-glass', 'hanger', 'drawer']], ['led', '조명', ['led']], ['acc', '부속', ['acc']]];
const WALLS = {white: ['화이트', '#efede9'], warm: ['웜그레이', '#d6d0c5'], charcoal: ['차콜', '#3b3a38']};
const LINES = ['PAAVO', 'LASDUN', 'PAAVO+LASDUN'];
/* 제품군: Design에서 먼저 고른다. 분류가 적히지 않은 예전 프로젝트는 Walk-In & Wardrobe로 본다 */
const CATS = {kitchen: 'Kitchen', wardrobe: 'Walk-In & Wardrobe'};
const catOf = p => (p && p.cat === 'kitchen') ? 'kitchen' : 'wardrobe';
/* 자료실 분류의 처음 값. 관리자가 이름을 바꾸거나 분류를 더하면 저장소의 library/_cats 문서에 적힌다 */
const LIB_CATS = [{id: 'site', name: '프로젝트 현장 이미지', folders: []}, {id: 'ref', name: '클란트 디테일 이미지', folders: []}, {id: 'doc', name: '설치시방서 자료', folders: []}];
const LIB_MAX = 10 * 1024 * 1024;   /* 자료실 파일 1개 크기 한도 */
/* 실제 단가표가 등록되기 전까지 쓰는 예시 품목. 화면에 '샘플 단가'로 표시된다. */
const SAMPLE_CATALOG = [
  {id: 'kh-po01', code: 'KH-PO01', name: '포스트', key: 'post', spec: '알루미늄 40×30', dim: 2300, unit: 'M', price: 40000, line: '공통'},
  {id: 'kh-sm40', code: 'KH-SM40', name: '금속 선반', key: 'shelf-metal', spec: '깊이 400', dim: 400, unit: 'M', price: 60000, line: '공통'},
  {id: 'kh-sw40', code: 'KH-SW40', name: '목재 선반', key: 'shelf-wood', spec: '깊이 400 · 22T', dim: 400, unit: 'M', price: 45000, line: '공통'},
  {id: 'kh-sg35', code: 'KH-SG35', name: '유리 선반', key: 'shelf-glass', spec: '깊이 350 · 10T', dim: 350, unit: 'M', price: 70000, line: '공통'},
  {id: 'kh-hb01', code: 'KH-HB01', name: '행거바', key: 'hanger', spec: 'Ø25', dim: 280, unit: 'M', price: 25000, line: '공통'},
  {id: 'kh-dr03', code: 'KH-DR03', name: '서랍 유닛', key: 'drawer', spec: '3단 · 높이 560', dim: 560, unit: 'EA', price: 180000, line: '공통'},
  {id: 'kh-led1', code: 'KH-LED1', name: 'LED 조명 12V', key: 'led', spec: '1M : 10W', dim: 0, unit: 'M', price: 20000, line: '공통'},
  {id: 'kh-ac01', code: 'KH-AC01', name: '조명 컨버터 12V', key: 'acc', spec: '60W', dim: 0, unit: 'EA', price: 30000, line: '공통'},
  {id: 'kh-ac02', code: 'KH-AC02', name: '포스트 엔드캡', key: 'acc', spec: '', dim: 0, unit: 'EA', price: 2000, line: '공통'}
].map(x => Object.assign({sample: true}, x));

/* ───────── 상태 ───────── */
const S = {
  view: 'hub', pcat: 'wardrobe', seg: 'B2C', projects: [], pSel: null, example: null, stage: 'elev', stage3: 'design',
  catalog: SAMPLE_CATALOG, catalogDb: [], catSample: true, library: [], libCats: LIB_CATS, libFolder: null, libPick: null,
  cur: null, dirty: false, sel: null, bay: null, form: null,
  ptab: 'add', cat: 'all', fin: 'titanium', ral: '#2f3a44', ralCode: '', bayW: 900,
  admin: false, role: null, prod: 'items', lastGone: null, codeText: '', codeMsg: null
};

/* ───────── 설계 계산 ───────── */
const finHex = p => p.finish === 'ral' ? (p.ral || FIN.ral.hex) : (FIN[p.finish] || FIN.titanium).hex;
const finName = p => p.finish === 'ral' ? ('RAL ' + (p.ralCode || '비규격')) : (FIN[p.finish] || FIN.titanium).name;
const keyOf = p => p.type === 'shelf' ? 'shelf-' + p.mat : p.type;
const lenOf = p => p.type === 'post' ? p.h : p.w;
const partById = id => S.cur ? S.cur.parts.find(x => x.id === id) : null;
function posts(p){ return p.parts.filter(x => x.type === 'post').sort((a, b) => a.x - b.x); }
function bays(p){
  const ps = posts(p), out = [];
  for(let i = 0; i < ps.length - 1; i++){ const a = ps[i], b = ps[i + 1]; out.push({i, a, b, x: a.x + POST.w / 2, w: b.x - a.x - POST.w, x0: a.x, x1: b.x, top: Math.min(a.h, b.h)}); }
  return out;
}
const midX = x => x.x + (x.w || 0) / 2;
function inBay(p, bay){ return p.parts.filter(x => x.type !== 'post' && midX(x) >= bay.x0 && midX(x) < bay.x1); }
function bayOfPart(p, part){ return bays(p).find(b => midX(part) >= b.x0 && midX(part) < b.x1) || null; }
function describe(p){
  if(p.type === 'post') return '높이 ' + fmt(p.h) + ' · 왼쪽 벽에서 ' + fmt(p.x);
  if(p.type === 'shelf') return MAT[p.mat] + ' · ' + fmt(p.w) + ' × ' + fmt(p.d) + ' · 바닥에서 ' + fmt(p.y) + (p.led ? ' · 조명' : '');
  if(p.type === 'hanger') return fmt(p.w) + ' · 바닥에서 ' + fmt(p.y);
  return fmt(p.w) + ' × ' + fmt(p.h) + ' × ' + fmt(p.d) + ' · ' + p.rows + '단';
}
function catFind(key, code){ return S.catalog.find(i => i.key === key && i.code === code) || S.catalog.find(i => i.key === key) || null; }
function estimate(p){
  const by = new Map(), missing = new Set(); let ledLen = 0;
  const add = (it, qty) => { const L = by.get(it.id) || {item: it, qty: 0}; L.qty += qty; by.set(it.id, L); };
  for(const part of p.parts){
    const k = keyOf(part), it = catFind(k, part.code);
    if(it) add(it, it.unit === 'M' ? lenOf(part) / 1000 : 1); else missing.add(k);
    if(part.type === 'shelf' && part.led) ledLen += Math.max(0, part.w - 60);
  }
  if(ledLen > 0){ const it = catFind('led'); if(it) add(it, it.unit === 'M' ? ledLen / 1000 : 1); else missing.add('led'); }
  for(const a of (p.acc || [])){ const it = S.catalog.find(i => i.id === a.ref); if(it) add(it, num(a.qty, 1)); }
  const lines = Array.from(by.values()).map(L => Object.assign(L, {amount: Math.round(L.qty * num(L.item.price))}));
  return {lines, total: lines.reduce((s, l) => s + l.amount, 0), ledLen, ledW: ledLen / 1000 * LED_W_PER_M, missing: Array.from(missing)};
}
const qtyText = L => L.item.unit === 'M' ? (Math.round(L.qty * 100) / 100) + ' m' : fmt(L.qty) + ' EA';

function newPart(type, o){
  const base = {id: rid('q'), type, finish: S.fin, ral: S.ral, ralCode: S.ralCode, code: ''};
  if(type === 'post') return Object.assign(base, {x: 200, h: 2300}, o);
  if(type === 'shelf') return Object.assign(base, {x: 220, w: 860, y: 1800, d: 400, mat: 'metal', woodColor: '#b08d6a', woodTex: null, glass: 'clear', gOpacity: GLASS.clear.opacity, gReflect: GLASS.clear.reflect, led: false, ledOff: 30}, o);
  if(type === 'hanger') return Object.assign(base, {x: 220, w: 860, y: 1900, z: 280}, o);
  return Object.assign(base, {x: 220, w: 860, y: 150, h: 560, d: 450, rows: 3, mat: 'wood', woodColor: '#b08d6a', woodTex: null}, o);
}
/* 칸 추가: 필요한 포스트를 자동으로 세운다 */
function addBay(p, wInner){
  const ps = posts(p), r = p.room, hgt = ps.length ? ps[ps.length - 1].h : Math.min(2300, r.h - 50);
  if(!ps.length){
    const x0 = Math.min(200, Math.max(POST.w / 2, (r.w - wInner - POST.w) / 2));
    if(x0 + wInner + POST.w + POST.w / 2 > r.w) return false;
    p.parts.push(newPart('post', {x: snap10(x0), h: hgt, code: (catFind('post') || {}).code || ''}));
    p.parts.push(newPart('post', {x: snap10(x0) + wInner + POST.w, h: hgt, code: (catFind('post') || {}).code || ''}));
  } else {
    const nx = ps[ps.length - 1].x + wInner + POST.w;
    if(nx + POST.w / 2 > r.w) return false;
    p.parts.push(newPart('post', {x: nx, h: hgt, finish: ps[ps.length - 1].finish, ral: ps[ps.length - 1].ral, ralCode: ps[ps.length - 1].ralCode, code: ps[ps.length - 1].code}));
  }
  return true;
}
function setBayWidth(p, i, wInner){
  const b = bays(p)[i]; if(!b) return false;
  const delta = wInner - b.w; if(!delta) return true;
  const ps = posts(p); if(ps[ps.length - 1].x + delta + POST.w / 2 > p.room.w) return false;
  const inside = inBay(p, b), right = p.parts.filter(x => x.type !== 'post' && midX(x) >= b.x1);
  ps.filter(q => q.x >= b.x1).forEach(q => { q.x += delta; });
  inside.forEach(x => { x.w = Math.max(100, x.w + delta); });
  right.forEach(x => { x.x += delta; });
  return true;
}
function removeBay(p, i){
  const b = bays(p)[i]; if(!b) return;
  const ps = posts(p), gone = new Set(inBay(p, b).map(x => x.id));
  const span = b.x1 - b.x0;
  if(ps.length <= 2){ ps.forEach(q => gone.add(q.id)); }
  else if(i === 0){ gone.add(b.a.id); }
  else {
    gone.add(b.b.id);
    p.parts.forEach(x => { if(!gone.has(x.id)){ if(x.type === 'post' ? x.x > b.x1 : midX(x) >= b.x1) x.x -= span; } });
  }
  p.parts = p.parts.filter(x => !gone.has(x.id));
}
/* 자동 배치: 누른 품목을 선택한 칸의 빈 자리에 놓는다 */
function autoPlace(p, item, bayIndex){
  let bs = bays(p);
  if(!bs.length){ if(!addBay(p, S.bayW)) return {err: '공간 폭이 좁아 칸을 만들 수 없습니다. 프로젝트 정보에서 공간 치수를 확인하세요.'}; bs = bays(p); bayIndex = 0; }
  const bay = bs[clamp(num(bayIndex, 0), 0, bs.length - 1)], used = inBay(p, bay), top = bay.top;
  const base = {x: bay.x, w: bay.w, code: item.code};
  const key = item.key;
  if(key.indexOf('shelf') === 0){
    const mat = key.split('-')[1];
    /* 행거바 아래 1m는 옷이 걸리는 자리라 먼저 피하고, 자리가 없을 때만 허용한다 */
    const clear = hang => y => used.every(u => u.type === 'drawer' ? (y > u.y + u.h + 240 || y < u.y - 40) : (u.type === 'hanger' ? (y > u.y + 140 || y < u.y - hang) : Math.abs(u.y - y) >= 300));
    let y = null;
    for(const hang of [1000, 140]){ const ok = clear(hang); for(let c = top - 250; c >= 350; c -= 50){ if(ok(c)){ y = c; break; } } if(y != null) break; }
    if(y == null) return {err: '이 칸에는 선반을 더 넣을 자리가 없습니다.'};
    return {part: newPart('shelf', Object.assign(base, {y, d: num(item.dim, 400) || 400, mat}))};
  }
  if(key === 'hanger'){
    const shelves = used.filter(u => u.type === 'shelf').sort((a, b) => b.y - a.y), hangers = used.filter(u => u.type === 'hanger');
    const free = y => y > 700 && hangers.every(g => Math.abs(g.y - y) > 250) && used.every(u => u.type === 'drawer' ? y > u.y + u.h + 600 : (u.type !== 'shelf' || u.y < y || u.y - y >= 100));
    let y = null;
    for(const s of shelves){ const c = s.y - THICK[s.mat] - 100; if(free(c) && shelves.every(o => o === s || o.y > s.y || c - o.y > 700)){ y = c; break; } }
    if(y == null && !shelves.length && free(top - 350)) y = top - 350;
    if(y == null) return {err: '행거바를 걸 자리가 없습니다. 선반 아래에 700mm 이상 빈 공간이 필요합니다.'};
    return {part: newPart('hanger', Object.assign(base, {y, z: num(item.dim, 280) || 280}))};
  }
  if(key === 'drawer'){
    const hh = num(item.dim, 560) || 560, drs = used.filter(u => u.type === 'drawer');
    const y = drs.length ? Math.max.apply(null, drs.map(u => u.y + u.h)) + 10 : 150;
    if(used.some(u => u.type !== 'drawer' && u.y > y - 20 && u.y - (u.type === 'shelf' ? THICK[u.mat] : 20) < y + hh + 20) || y + hh > top - 200) return {err: '이 칸 아래쪽에 서랍을 넣을 자리가 없습니다.'};
    return {part: newPart('drawer', Object.assign(base, {y, h: hh}))};
  }
  return {err: '배치할 수 없는 품목입니다.'};
}
/* 코드 입력: 'KH-SM40*2, KH-HB01@2' 같은 글을 품목·수량·칸으로 푼다 */
const normCode = s => String(s == null ? '' : s).toUpperCase().replace(/[\s\-_.·]/g, '');
function matchItems(q){
  const k = normCode(q), t = String(q || '').toLowerCase().replace(/\s+/g, ''); if(!k && !t) return [];
  const rank = it => { const c = normCode(it.code), n = String(it.name || '').toLowerCase().replace(/\s+/g, ''); return k && c === k ? 0 : (k && c.indexOf(k) === 0 ? 1 : (k && c.indexOf(k) > 0 ? 2 : (t && n.indexOf(t) >= 0 ? 3 : -1))); };
  return S.catalog.map((it, i) => [rank(it), i, it]).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
}
function parseToken(raw){
  const exact = x => { const k = normCode(x); return k ? (S.catalog.find(i => normCode(i.code) === k) || null) : null; };
  let s = String(raw).trim(), qty = 1, bay = null, m, it = exact(s);
  if(!it){
    for(let k = 0; k < 2; k++){
      if((m = s.match(/^(.*?)\s*@\s*(\d{1,2})$/))){ s = m[1]; bay = Number(m[2]); }
      if((m = s.match(/^(.*?)(?:\s*[*×]\s*|\s+[xX]\s*)(\d{1,2})$/))){ s = m[1]; qty = Number(m[2]); }
    }
    s = s.trim(); it = exact(s);
    if(!it && (m = s.match(/^(.+?)[xX](\d{1,2})$/)) && exact(m[1])){ s = m[1]; qty = Number(m[2]); it = exact(s); }
  }
  let why = '';
  if(!it && s){ const c = matchItems(s); if(c.length === 1) it = c[0]; else why = c.length ? '맞는 품목이 ' + c.length + '개입니다. 코드를 더 적어 주세요.' : '등록되지 않은 코드입니다.'; }
  if(!it && !s) why = '코드가 비어 있습니다.';
  return {raw: String(raw).trim(), code: s, item: it, qty: clamp(qty || 1, 1, 20), bay, why};
}
function parseCodes(text){
  const out = [];
  String(text || '').split(/[,;\n]+/).forEach(chunk => {
    chunk = chunk.trim(); if(!chunk) return;
    const one = parseToken(chunk);
    if(one.item || !/\s/.test(chunk)){ out.push(one); return; }
    const many = chunk.split(/\s+/).map(parseToken);
    if(many.every(x => x.item)) many.forEach(x => out.push(x)); else out.push(one);
  });
  return out;
}
/* 지금 치고 있는 마지막 코드(수량·칸 표시는 뺀다): 목록을 좁히는 데 쓴다 */
const lastCode = text => { const a = String(text || '').split(/[,;\n]/); return a[a.length - 1].replace(/\s*@\s*\d*\s*$/, '').replace(/(?:\s*[*×]\s*|\s+[xX]\s*)\d*\s*$/, '').replace(/\s*@\s*\d*\s*$/, '').trim(); };
/* 선택한 부품을 다른 품목으로 바꾼다: 같은 종류면 그 자리에서, 다른 종류면 같은 칸에 다시 놓는다 */
function swapPart(p, part, it){
  const k = String(it.key);
  if(k === 'acc' || k === 'led') return {err: '부속과 조명은 바꾸기가 아니라 넣기로 추가합니다.'};
  if((part.type === 'post') !== (k === 'post')) return {err: part.type === 'post' ? '포스트는 포스트 품목으로만 바꿀 수 있습니다.' : '포스트 품목으로는 바꿀 수 없습니다. 칸 추가를 쓰세요.'};
  const type = k.indexOf('shelf') === 0 ? 'shelf' : k, d = num(it.dim);
  if(type === part.type){
    part.code = it.code;
    if(type === 'shelf'){ part.mat = k.split('-')[1]; if(d) part.d = d; }
    if(type === 'hanger' && d) part.z = d;
    if(type === 'drawer' && d) part.h = d;
    return {part};
  }
  const b = bayOfPart(p, part), i = p.parts.indexOf(part); let q;
  if(type === 'drawer'){
    /* 서랍은 바닥부터 쌓이므로 빈 자리를 다시 찾는다 */
    p.parts.splice(i, 1);
    const res = autoPlace(p, it, b ? b.i : 0);
    if(res.err){ p.parts.splice(i, 0, part); return res; }
    q = res.part; q.x = part.x; q.w = part.w; p.parts.push(q);
  } else {
    /* 선반·행거바는 바꾸기 전 부품이 있던 높이에 그대로 놓는다 */
    const y = part.type === 'drawer' ? part.y + part.h : part.y;
    q = type === 'shelf' ? newPart('shelf', {x: part.x, w: part.w, y, d: d || 400, mat: k.split('-')[1], code: it.code}) : newPart('hanger', {x: part.x, w: part.w, y, z: d || 280, code: it.code});
    p.parts.splice(i, 1, q);
  }
  q.finish = part.finish; q.ral = part.ral; q.ralCode = part.ralCode;
  return {part: q};
}
/* 공간 폭에 맞춰 칸을 나누고 기본 구성을 채운다 */
function autoLayout(p, bayW){
  const r = p.room, margin = Math.min(200, r.w * 0.08), span = r.w - margin * 2;
  const n = Math.max(1, Math.round(span / (bayW + POST.w))), pitch = Math.floor(span / n / 10) * 10;
  const x0 = Math.round((r.w - pitch * n) / 2 / 10) * 10, hgt = Math.min(2300, r.h - 50);
  const code = k => (catFind(k) || {}).code || '';
  p.parts = []; p.acc = p.acc || [];
  for(let i = 0; i <= n; i++) p.parts.push(newPart('post', {x: x0 + pitch * i, h: hgt, code: code('post')}));
  const T = hgt - 250;
  for(let i = 0; i < n; i++){
    const x = x0 + pitch * i + POST.w / 2, w = pitch - POST.w, kind = n === 1 ? 1 : i % 3;
    const sh = (y, mat, o) => p.parts.push(newPart('shelf', Object.assign({x, w, y, mat, d: mat === 'glass' ? 350 : 400, code: code('shelf-' + mat)}, o)));
    const hg = y => p.parts.push(newPart('hanger', {x, w, y, code: code('hanger')}));
    sh(T, 'metal', {led: true});
    if(kind === 0){ hg(T - 120); sh(450, 'wood', {d: 450}); }
    else if(kind === 1){ sh(T - 400, 'glass', {glass: 'half', gOpacity: GLASS.half.opacity, gReflect: GLASS.half.reflect}); sh(T - 750, 'glass', {glass: 'half', gOpacity: GLASS.half.opacity, gReflect: GLASS.half.reflect, led: true}); sh(T - 1100, 'wood', {}); p.parts.push(newPart('drawer', {x, w, y: 150, h: 560, code: code('drawer')})); }
    else { hg(T - 120); sh(Math.round((T - 120) / 2 / 10) * 10, 'metal', {led: true}); hg(Math.round((T - 120) / 2 / 10) * 10 - 120); }
  }
}
function blankProject(o){
  return Object.assign({id: rid('p'), kind: 'project', v: 1, name: '', manager: '', cat: S.pcat, seg: S.seg, line: S.pcat === 'kitchen' ? '' : 'PAAVO', wall: 'white',
    room: {w: 3200, d: 2000, h: 2400, left: true, right: true, base: 80, plan: null}, memo: '', photos: [], parts: [], acc: [],
    render: {kelvin: 3000, bright: 100, edges: false, cams: []}, thumb: '', total: 0, count: 0, createdAt: Date.now(), updatedAt: Date.now()}, o);
}
function makeExample(){
  const keep = [S.fin, S.ral, S.ralCode]; S.fin = 'titanium';
  const p = blankProject({id: 'example', example: true, name: '예시 구성', manager: '', cat: 'wardrobe', line: 'PAAVO+LASDUN'});
  autoLayout(p, 900); p.acc = [{ref: 'kh-ac01', qty: 1}];
  S.fin = keep[0]; S.ral = keep[1]; S.ralCode = keep[2];
  return p;
}
function stats(list){
  const n = list.length; if(!n) return null;
  const sum = {post: 0, shelf: 0, hanger: 0, drawer: 0, led: 0};
  list.forEach(p => (p.parts || []).forEach(x => { sum[x.type] = (sum[x.type] || 0) + 1; if(x.type === 'shelf' && x.led) sum.led += Math.max(0, x.w - 60) / 1000; }));
  return {n, rows: [['포스트', sum.post / n, '개'], ['선반', sum.shelf / n, '개'], ['행거바', sum.hanger / n, '개'], ['서랍', sum.drawer / n, '개'], ['조명', sum.led / n, 'm']]};
}

/* ───────── 이미지: 줄여서 데이터 URL로 ───────── */
function fileToDataUrl(file, maxSide, maxLen){
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let side = Math.min(maxSide, Math.max(img.width, img.height)), q = .84, out = '';
      for(let i = 0; i < 9; i++){
        const k = side / Math.max(img.width, img.height), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL('image/jpeg', q);
        if(out.length <= maxLen) break;
        if(q > .6) q -= .1; else side = Math.round(side * .8);
      }
      out.length <= maxLen ? res(out) : rej(new Error('too_large'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('unreadable')); };
    img.src = url;
  });
}

function fileToBase64(file){
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(new Error('unreadable')); r.readAsDataURL(file); });
}

/* ───────── 저장소: 계정(db) 우선, 안 되면 이 브라우저 ───────── */
const LS = {
  get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } }
};
const IMG = new Map();
const Store = {
  mode: 'pending', db: null, user: null, uid: null, dl: null, off: [], hooks: {},
  emit(n){ if(this.hooks[n]) this.hooks[n](); },
  async init(){
    /* 외부 사이트로 열렸으면 아이디·비밀번호 로그인부터 한다(c_site.js) */
    if(window.KLANT_FIREBASE && window.firebase){ Site.start(window.KLANT_FIREBASE); return; }
    const use = n => { try{ return (window.claude && typeof window.claude.use === 'function') ? Promise.resolve(window.claude.use(n)).catch(() => null) : Promise.resolve(null); }catch(e){ return Promise.resolve(null); } };
    const late = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(undefined), ms))]);
    use('downloads').then(d => { this.dl = d || null; this.emit('caps'); });
    const pdb = use('db'), pus = use('user');
    const got = await Promise.all([late(pdb, 8000), late(pus, 8000)]);
    if(got[0] === undefined || got[1] === undefined){
      this.goLocal();
      Promise.all([pdb, pus]).then(r => { if(r[0] && r[1]) this.goAccount(r[0], r[1]); });
      return;
    }
    if(got[0] && got[1]) await this.goAccount(got[0], got[1]); else this.goLocal();
  },
  goLocal(){
    this.mode = 'local'; S.admin = true;
    const m = LS.get('klant.projects.v1', {}); S.projects = Object.keys(m).map(k => m[k]);
    S.catalogDb = LS.get('klant.catalog.v1', []); this.useLibrary(LS.get('klant.library.v1', []));
    this.emit('mode'); this.emit('projects'); this.emit('catalog'); this.emit('library');
  },
  async goAccount(db, user){
    let uid = null, admin = false;
    try{ uid = await user.id(); }catch(e){}
    try{ admin = !!(await user.canEdit()); }catch(e){}
    if(!uid){ if(this.mode !== 'local') this.goLocal(); return; }
    this.db = db; this.user = user; this.uid = uid; this.mode = 'account'; S.admin = admin;
    this.emit('mode');
    const fresh = s => !(s.metadata && s.metadata.fromCache);
    let timer = setTimeout(() => { timer = null; this.emit('slow'); }, 10000);
    const done = () => { if(timer){ clearTimeout(timer); timer = null; } };
    try{
      this.off.push(db.collection('data/users/' + uid).onSnapshot(s => {
        if(fresh(s)) done();
        S.projects = s.docs.map(d => d.data()).filter(x => x && x.kind === 'project').map(clone); /* 받은 문서는 고정되어 있어 사본으로 다룬다 */
        this.emit('projects');
      }, () => { done(); if(this.db === db) this.emit('fail'); }));
      this.off.push(db.collection('parts').onSnapshot(s => {
        S.catalogDb = s.docs.map(d => Object.assign({}, d.data(), {id: d.id})); S.catFresh = fresh(s); this.emit('catalog');
      }, () => {}));
      this.off.push(db.collection('library').onSnapshot(s => {
        this.useLibrary(s.docs.map(d => Object.assign({}, d.data(), {id: d.id}))); this.emit('library');
      }, () => {}));
    }catch(e){ done(); if(this.db === db) this.emit('fail'); }
  },
  /* 로그아웃: 받아 둔 내용을 모두 비운다(같은 기기를 다음 사람이 쓸 수 있다) */
  leave(){
    this.off.forEach(f => { try{ f(); }catch(e){} }); this.off = []; this.db = null; this.user = null; this.uid = null; this.mode = 'pending';
    S.projects = []; S.catalogDb = []; S.library = []; S.libCats = LIB_CATS; S.admin = false; S.role = null; S.cur = null; S.dirty = false; S.pSel = null; IMG.clear();
    this.emit('catalog'); this.emit('projects'); this.emit('library');
  },
  mine(){ return this.db.collection('data/users/' + this.uid); },
  imgs(){ return this.db.collection('data/users/' + this.uid + '/lists/images'); },
  async saveProject(p){
    const body = clone(p); body.kind = 'project'; delete body.example;
    if(this.mode === 'account'){ await this.mine().doc(body.id).set(body); return; }
    const m = LS.get('klant.projects.v1', {}); m[body.id] = body;
    if(!LS.set('klant.projects.v1', m)) throw {code: 'quota_exceeded'};
    S.projects = Object.keys(m).map(k => m[k]); this.emit('projects');
  },
  async deleteProject(p){
    const ids = [].concat(p.photos || [], p.room && p.room.plan ? [p.room.plan] : [], (p.parts || []).map(x => x.woodTex).filter(Boolean), [p.room && p.room.face].concat(['plan', 'elev', 'elev2', 'elev3', 'elev4'].map(k => p.draw && p.draw[k] && p.draw[k].img)).filter(Boolean));
    if(this.mode === 'account'){
      await this.mine().doc(p.id).delete();
      ids.forEach(id => { this.imgs().doc(id).delete().catch(() => {}); });
      return;
    }
    const m = LS.get('klant.projects.v1', {}); delete m[p.id]; LS.set('klant.projects.v1', m);
    const im = LS.get('klant.images.v1', {}); ids.forEach(id => { delete im[id]; }); LS.set('klant.images.v1', im);
    S.projects = Object.keys(m).map(k => m[k]); this.emit('projects');
  },
  async putImage(dataUrl){ const id = rid('i'); await this.keepImage(id, dataUrl); return id; },
  /* 번호를 미리 정해 둔 이미지를 올린다(도면에서 만든 그림은 프로젝트를 저장할 때 올린다) */
  async keepImage(id, dataUrl){
    IMG.set(id, dataUrl);
    if(this.mode === 'account') await this.imgs().doc(id).set({kind: 'image', dataUrl, at: Date.now()});
    else { const im = LS.get('klant.images.v1', {}); im[id] = dataUrl; if(!LS.set('klant.images.v1', im)) throw {code: 'quota_exceeded'}; }
  },
  async getImage(id){
    if(!id) return null;
    if(IMG.has(id)) return IMG.get(id);
    let u = null;
    try{
      if(this.mode === 'account'){ const s = await this.imgs().doc(id).get(); u = s.exists ? (s.data() || {}).dataUrl || null : null; }
      else u = (LS.get('klant.images.v1', {}))[id] || null;
    }catch(e){ u = null; }
    if(u) IMG.set(id, u);
    return u;
  },
  dropImage(id){
    IMG.delete(id);
    if(this.mode === 'account') this.imgs().doc(id).delete().catch(() => {});
    else { const im = LS.get('klant.images.v1', {}); delete im[id]; LS.set('klant.images.v1', im); }
  },
  /* 제품·단가(공유): 관리자만 쓴다. 저장소가 비어 있으면 예시 품목을 함께 올린 뒤 고친다 */
  async saveItem(item){
    const body = clone(item); delete body.sample;
    if(this.mode === 'account'){
      if(!S.catalogDb.length){ for(const s of S.catalog){ if(s.id !== body.id){ const b = clone(s); await this.db.collection('parts').doc(b.id).set(b); } } }
      await this.db.collection('parts').doc(body.id).set(body); return;
    }
    let list = S.catalogDb.length ? clone(S.catalogDb) : clone(S.catalog);
    const i = list.findIndex(x => x.id === body.id); if(i >= 0) list[i] = body; else list.push(body);
    LS.set('klant.catalog.v1', list); S.catalogDb = list; this.emit('catalog');
  },
  async deleteItem(id){
    if(this.mode === 'account'){
      if(!S.catalogDb.length){ for(const s of S.catalog){ if(s.id !== id){ const b = clone(s); await this.db.collection('parts').doc(b.id).set(b); } } return; }
      await this.db.collection('parts').doc(id).delete(); return;
    }
    const list = (S.catalogDb.length ? clone(S.catalogDb) : clone(S.catalog)).filter(x => x.id !== id);
    LS.set('klant.catalog.v1', list); S.catalogDb = list; this.emit('catalog');
  },
  /* 자료실: 목록에 보이는 정보(library/<id>)와 내용 조각(library/<id>/chunks/<번호>)을 따로 둔다.
     목록을 열 때는 작은 미리보기만 받고, 원본은 누를 때 받는다. 분류와 그 안의 폴더 이름은 library/_cats 문서에 있다 */
  useLibrary(rows){
    const c = rows.find(x => x.id === '_cats'), named = x => x && x.id && typeof x.name === 'string' && x.name.trim(), tidy = x => ({id: String(x.id), name: x.name.trim().slice(0, 30)});
    const list = c && Array.isArray(c.list) ? c.list.filter(named).map(x => Object.assign(tidy(x), {folders: Array.isArray(x.folders) ? x.folders.filter(named).map(tidy) : []})) : [];
    S.libCats = list.length ? list : LIB_CATS; S.library = rows.filter(x => x.id !== '_cats');
  },
  libChunks(id){ return this.db.collection('library/' + id + '/chunks'); },
  async saveCats(list){
    const body = {kind: 'cats', list: list.map(x => ({id: x.id, name: x.name, folders: (x.folders || []).map(f => ({id: f.id, name: f.name}))})), at: Date.now()};
    if(this.mode === 'account'){ await this.db.collection('library').doc('_cats').set(body); return; }
    const rows = LS.get('klant.library.v1', []).filter(x => x.id !== '_cats'); rows.push(Object.assign({id: '_cats'}, body));
    if(!LS.set('klant.library.v1', rows)) throw {code: 'quota_exceeded'};
    this.useLibrary(rows); this.emit('library');
  },
  /* 내용(base64 글)을 문서 한 장에 들어가는 크기로 나눠 먼저 올리고, 목록 정보는 맨 끝에 적는다 */
  async saveLib(row, b64, onStep){
    if(this.mode === 'account'){
      const size = Site.on ? 900000 : 180000, n = Math.max(1, Math.ceil(b64.length / size)), ref = this.libChunks(row.id);
      try{
        for(let i = 0; i < n; i++){ await ref.doc(String(i)).set({d: b64.slice(i * size, (i + 1) * size)}); if(onStep) onStep(i + 1, n); }
        await this.db.collection('library').doc(row.id).set(Object.assign({}, row, {n}));
      }catch(e){ for(let i = 0; i < n; i++) ref.doc(String(i)).delete().catch(() => {}); throw e; }
      return;
    }
    const rows = LS.get('klant.library.v1', []); rows.push(Object.assign({}, row, {data: b64}));
    if(!LS.set('klant.library.v1', rows)) throw {code: 'quota_exceeded'};
    this.useLibrary(rows); this.emit('library');
  },
  /* 자료의 내용(base64 글). 예전에 올린 이미지는 목록 문서 안에 통째로 들어 있다 */
  async libData(row){
    if(row.dataUrl) return String(row.dataUrl).split(',')[1] || '';
    if(typeof row.data === 'string') return row.data;
    if(this.mode !== 'account') throw {code: 'not-found'};
    const n = clamp(Math.round(num(row.n, 1)), 1, 400), ref = this.libChunks(row.id), out = new Array(n); let next = 0;
    const run = async () => { while(next < n){ const i = next++, snap = await ref.doc(String(i)).get(); if(!snap.exists) throw {code: 'not-found'}; out[i] = String((snap.data() || {}).d || ''); } };
    await Promise.all([run(), run(), run(), run()]);
    return out.join('');
  },
  async deleteLib(row){
    if(this.mode === 'account'){
      await this.db.collection('library').doc(row.id).delete();
      if(!row.dataUrl){ const ref = this.libChunks(row.id), n = clamp(Math.round(num(row.n, 1)), 1, 400); for(let i = 0; i < n; i++) ref.doc(String(i)).delete().catch(() => {}); }
      return;
    }
    const rows = LS.get('klant.library.v1', []).filter(x => x.id !== row.id); LS.set('klant.library.v1', rows);
    this.useLibrary(rows); this.emit('library');
  }
};
function useCatalog(){
  const db = S.catalogDb || [];
  const ord = Object.keys(KEYS), rank = x => { const i = ord.indexOf(x.key); return i < 0 ? 99 : i; };
  if(db.length){ S.catalog = db.slice().sort((a, b) => rank(a) - rank(b) || String(a.code).localeCompare(String(b.code))); S.catSample = db.some(x => x.sample); }
  else { S.catalog = SAMPLE_CATALOG; S.catSample = true; }
}
function saveError(e){
  const c = e && e.code;
  if(c === 'quota_exceeded') return '저장 공간이 가득 찼습니다. 쓰지 않는 프로젝트나 이미지를 지운 뒤 다시 저장하세요.';
  if(c === 'invalid_argument') return '이 계정에는 저장 권한이 없습니다. 링크 소유자에게 기여자 이상 권한을 요청하세요.';
  if(c === 'permission-denied') return '이 계정에는 이 작업을 할 권한이 없습니다. 관리자에게 문의하세요.';
  if(c === 'resource-exhausted') return '오늘 쓸 수 있는 서버 사용량을 넘었습니다. 내일 다시 시도하거나 관리자에게 알려 주세요.';
  return '저장하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도하세요.';
}
