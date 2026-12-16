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

/* ───────── 화면용 샘플 형상 상수(제조 규격이 아님) ───────── */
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
const TYPE = {post: '포스트', shelf: '선반', hanger: '행거바', drawer: '서랍', cabinet: '캐비닛'};
const KEYS = {post: '포스트', 'shelf-metal': '금속 선반', 'shelf-wood': '목재 선반', 'shelf-glass': '유리 선반', hanger: '행거바', drawer: '서랍', cabinet: '캐비닛', led: 'LED 조명', acc: '부속'};
/* 제품을 쓰는 파트(공간). 제품의 areas 배열에 여러 개 넣는다. 비어 있으면 '파트 미지정'이고 모든 파트에 보인다.
   프로젝트 분류(CATS, cat)는 지금 두 개 그대로다. Walk-In은 제품 파트에만 있다 */
const AREAS = {kitchen: 'Kitchen', walkin: 'Walk-In', wardrobe: 'Wardrobe'};   /* 화면 표기는 설계 첫 화면(Kitchen, Walk-In & Wardrobe)처럼 영문 첫 글자만 대문자 */
const areasOf = it => Array.isArray(it && it.areas) ? Object.keys(AREAS).filter(a => it.areas.includes(a)) : [];
/* 제품 관리 탭: all = 전체, none = 파트 미지정, 그 밖에는 그 파트가 켜진 제품 */
const inArea = (it, area) => area === 'all' || (area === 'none' ? !areasOf(it).length : areasOf(it).includes(area));
/* 파트 하나를 켜거나 끈 새 배열. 아는 파트는 kitchen·walkin·wardrobe 순서로, 이 화면이 모르는 값은 지우지 않고 뒤에 둔다 */
const withArea = (list, area, on) => { const raw = Array.isArray(list) ? list : []; return Object.keys(AREAS).filter(x => x === area ? on : raw.includes(x)).concat(raw.filter(x => !Object.prototype.hasOwnProperty.call(AREAS, x))); };
const GROUPS = [['base', '기본 구성', ['post']], ['mod', '모듈', ['shelf-metal', 'shelf-wood', 'shelf-glass', 'hanger', 'drawer']], ['cab', '캐비닛', ['cabinet']], ['led', '조명', ['led']], ['acc', '부속', ['acc']]];
const WALLS = {white: ['화이트', '#efede9'], warm: ['웜그레이', '#d6d0c5'], charcoal: ['차콜', '#3b3a38']};
const LINES = ['PAAVO', 'LASDUN', 'PAAVO+LASDUN'];
/* 제품군: Projects(#design)에서 먼저 고른다. 분류가 적히지 않은 예전 프로젝트는 Walk-In & Wardrobe로 본다 */
const CATS = {kitchen: 'Kitchen', wardrobe: 'Walk-In & Wardrobe'};
const catOf = p => (p && p.cat === 'kitchen') ? 'kitchen' : 'wardrobe';
/* 설계 화면에서 거를 때 쓸 규칙(다음 단계): kitchen 프로젝트 = kitchen 제품, wardrobe 프로젝트 = walkin·wardrobe 제품. 파트 미지정 제품은 늘 보인다 */
const AREA_OF_CAT = {kitchen: ['kitchen'], wardrobe: ['walkin', 'wardrobe']};
const visibleForProject = (it, p) => { const a = areasOf(it); return !a.length || a.some(x => AREA_OF_CAT[catOf(p)].includes(x)); };
/* 자료실 분류의 처음 값. 관리자가 이름을 바꾸거나 분류를 더하면 저장소의 library/_cats 문서에 적힌다 */
const LIB_CATS = [{id: 'site', name: '프로젝트 현장 이미지', folders: []}, {id: 'ref', name: '클란트 디테일 이미지', folders: []}, {id: 'doc', name: '설치시방서 자료', folders: []}];
const LIB_MAX = 10 * 1024 * 1024;   /* 자료실 파일 1개 크기 한도 */
/* 예시 3D 모델(저장소 models/examples/, 같은 출처 정적 파일). 파일은 덮어쓰지 않고 고칠 때 _vNN 새 이름으로 더한다.
   nominal = 카탈로그 치수(mm), 파일 바운딩 박스와 ±1mm(tests/example-models.test.js). example: 예시 모델은 규격이 안 맞거나 못 읽어도
   기본 형상으로 돌아갈 뿐 제안 발행을 막지 않는다. sizes: 고정 규격 여러 개 중 부품 치수에 맞는 파일을 고른다 */
const EXAMPLE_MODEL = (file, name, nominal, stretchAxes, sizes) => Object.assign({format: 'glb', url: 'models/examples/' + file, name, unit: 'm', rotation: [0, 0, 0], nominal, stretchAxes, revision: 1, source: '예시 모델', example: true}, sizes ? {sizes} : {});
const EXAMPLE_MODELS = {
  post: EXAMPLE_MODEL('example_post_h2400_v02_quantize.glb', '예시 포스트', {w: 40, h: 2400, d: 30}, ['h']),
  'shelf-metal': EXAMPLE_MODEL('example_shelf-metal_w900_v02_quantize.glb', '예시 금속 선반', {w: 900, h: 20, d: 400}, [],
    [{url: 'models/examples/example_shelf-metal_w600_v02_quantize.glb', nominal: {w: 600, h: 20, d: 400}}]),
  'shelf-wood': EXAMPLE_MODEL('example_shelf-wood_w900_v01_quantize.glb', '예시 목재 선반', {w: 900, h: 22, d: 400}, ['w', 'd']),
  hanger: EXAMPLE_MODEL('example_hanger_w900_v02_quantize.glb', '예시 행거바', {w: 900, h: 25, d: 25}, ['w']),
  drawer: Object.assign(EXAMPLE_MODEL('example_drawer-3tier_w900_v01_quantize.glb', '예시 서랍 유닛', {w: 900, h: 560, d: 400}, ['d']), {rows: 3}),
  /* 캐비닛(2단계): 폭·높이·깊이 모두 고정(model-spec 8.5). 문이 한쪽인 모델은 경첩 왼쪽(_l) 파일 하나만 두고 오른쪽은 앱이 거울로 그린다.
     싱크 하부장은 빈 노드 pt_faucet에 수전 GLB를 따로 붙인다(attach) */
  'base-2door': EXAMPLE_MODEL('example_base-2door_w1200_v01_quantize.glb', '예시 하부장 2문', {w: 1200, h: 850, d: 600}, []),
  'base-drawer': EXAMPLE_MODEL('example_base-drawer_w600_v01_quantize.glb', '예시 서랍 하부장', {w: 600, h: 850, d: 600}, []),
  'base-1door': EXAMPLE_MODEL('example_base-1door_w600_l_v01_quantize.glb', '예시 하부장 1문', {w: 600, h: 850, d: 600}, []),
  'base-sink': Object.assign(EXAMPLE_MODEL('example_base-sink_w1200_v02_quantize.glb', '예시 싱크 하부장', {w: 1200, h: 850, d: 600}, []),
    {attach: [{url: 'models/examples/example_faucet_h250_v01_quantize.glb', at: 'pt_faucet', name: '예시 수전'}]}),
  'base-hob': EXAMPLE_MODEL('example_base-hob_w600_v01_quantize.glb', '예시 쿡탑 하부장', {w: 600, h: 850, d: 600}, []),
  'wall-2door': EXAMPLE_MODEL('example_wall-2door_w800_v01_quantize.glb', '예시 상부장 2문', {w: 800, h: 720, d: 320}, []),
  'tall-pantry': EXAMPLE_MODEL('example_tall-pantry_w600_l_v01_quantize.glb', '예시 키큰장', {w: 600, h: 2100, d: 600}, []),
  'wardrobe-2door': EXAMPLE_MODEL('example_wardrobe-2door_w1000_v01_quantize.glb', '예시 옷장 2문', {w: 1000, h: 2200, d: 600}, []),
  'wardrobe-2door-w800': EXAMPLE_MODEL('example_wardrobe-2door_w800_v01_quantize.glb', '예시 옷장 2문', {w: 800, h: 2200, d: 600}, []),
  'wardrobe-2door-w1200': EXAMPLE_MODEL('example_wardrobe-2door_w1200_v01_quantize.glb', '예시 옷장 2문', {w: 1200, h: 2200, d: 600}, [])
};
/* 캐비닛(하부장·상부장·키큰장·옷장): 벽(정면 벽)에 붙고 폭·높이·깊이가 고정인 가구. 포스트·칸에 연결하지 않는다.
   품목: size {w,h,d}(mm, 없으면 model.nominal), mountY(바닥에서 아랫면까지, 0 = 바닥 설치, 상부장은 벽 걸이 높이), hinged(문이 한쪽 = 경첩 방향을 고른다).
   부품: {type:'cabinet', x(왼쪽 벽에서), y(바닥에서 아랫면), w, h, d, mount:'floor'|'wall', hand:'L'|'R'(hinged만)}. 견적은 개당(EA) */
const CABINET_WALL_Y = {min: 1200, def: 1400};   /* 상부장 바닥에서 아랫면까지(mm): 입력 범위 아래 끝과 기본값. 위 끝은 천장 - 높이 */
const HAND = {L: '왼쪽', R: '오른쪽'};
function cabinetSize(it){
  const ok = s => !!s && ['w', 'h', 'd'].every(k => registeredNumber(s[k]) && Number(s[k]) > 0);
  const s = it && ok(it.size) ? it.size : it && it.model && ok(it.model.nominal) ? it.model.nominal : null;
  return s ? {w: Number(s.w), h: Number(s.h), d: Number(s.d)} : null;
}
/* 예시 캐비닛 품목. 단가는 시연용 예시 값(sample: '샘플 단가'·'예시' 표시)이고 실제 단가가 아니다 */
const CAB = (id, code, name, spec, model, price, o) => Object.assign({id, code, name, key: 'cabinet', spec, dim: 0, unit: 'EA', price, line: '공통', model: EXAMPLE_MODELS[model], size: clone(EXAMPLE_MODELS[model].nominal), mountY: 0, hinged: false, areas: ['kitchen']}, o || {});
/* 실제 단가표가 등록되기 전까지 쓰는 예시 품목. 화면에 '샘플 단가'로 표시된다. */
const SAMPLE_CATALOG = [
  {id: 'kh-po01', code: 'KH-PO01', name: '포스트', key: 'post', spec: '알루미늄 40×30', dim: 2300, unit: 'M', price: 40000, line: '공통', model: EXAMPLE_MODELS['post']},
  {id: 'kh-sm40', code: 'KH-SM40', name: '금속 선반', key: 'shelf-metal', spec: '깊이 400', dim: 400, unit: 'M', price: 60000, line: '공통', model: EXAMPLE_MODELS['shelf-metal']},
  {id: 'kh-sw40', code: 'KH-SW40', name: '목재 선반', key: 'shelf-wood', spec: '깊이 400 · 22T', dim: 400, unit: 'M', price: 45000, line: '공통', model: EXAMPLE_MODELS['shelf-wood']},
  {id: 'kh-sg35', code: 'KH-SG35', name: '유리 선반', key: 'shelf-glass', spec: '깊이 350 · 10T', dim: 350, unit: 'M', price: 70000, line: '공통'},
  {id: 'kh-hb01', code: 'KH-HB01', name: '행거바', key: 'hanger', spec: 'Ø25', dim: 280, unit: 'M', price: 25000, line: '공통', model: EXAMPLE_MODELS['hanger']},
  {id: 'kh-dr03', code: 'KH-DR03', name: '서랍 유닛', key: 'drawer', spec: '3단 · 높이 560', dim: 560, unit: 'EA', price: 180000, line: '공통', model: EXAMPLE_MODELS['drawer']},
  {id: 'kh-led1', code: 'KH-LED1', name: 'LED 조명 12V', key: 'led', spec: '1M : 10W', dim: 0, unit: 'M', price: 20000, line: '공통'},
  {id: 'kh-ac01', code: 'KH-AC01', name: '조명 컨버터 12V', key: 'acc', spec: '60W', dim: 0, unit: 'EA', price: 30000, line: '공통'},
  {id: 'kh-ac02', code: 'KH-AC02', name: '포스트 엔드캡', key: 'acc', spec: '', dim: 0, unit: 'EA', price: 2000, line: '공통'},
  CAB('kh-kb12', 'KH-KB12', '하부장 2문', '1200×850×600 · 양문', 'base-2door', 420000),
  CAB('kh-kd06', 'KH-KD06', '서랍 하부장', '600×850×600 · 서랍 3단', 'base-drawer', 380000),
  CAB('kh-ko06', 'KH-KO06', '하부장 1문', '600×850×600 · 문 1짝', 'base-1door', 250000, {hinged: true}),
  CAB('kh-ks12', 'KH-KS12', '싱크 하부장', '1200×850×600 · 수전 포함', 'base-sink', 520000),
  CAB('kh-kh06', 'KH-KH06', '쿡탑 하부장', '600×850×600 · 쿡탑 자리', 'base-hob', 300000),
  CAB('kh-kw08', 'KH-KW08', '상부장 2문', '800×720×320 · 벽 걸이', 'wall-2door', 280000, {mountY: CABINET_WALL_Y.def}),
  CAB('kh-kt06', 'KH-KT06', '키큰장', '600×2100×600 · 문 2짝(같은 방향)', 'tall-pantry', 620000, {hinged: true}),
  CAB('kh-wr08', 'KH-WR08', '옷장 2문 800', '800×2200×600 · 양문', 'wardrobe-2door-w800', 650000, {areas: ['walkin', 'wardrobe']}),
  CAB('kh-wr10', 'KH-WR10', '옷장 2문 1000', '1000×2200×600 · 양문', 'wardrobe-2door', 750000, {areas: ['walkin', 'wardrobe']}),
  CAB('kh-wr12', 'KH-WR12', '옷장 2문 1200', '1200×2200×600 · 양문', 'wardrobe-2door-w1200', 850000, {areas: ['walkin', 'wardrobe']})
].map(x => Object.assign({sample: true}, x, x.model ? {model: clone(x.model)} : {}));

/* ───────── 상태 ───────── */
const S = {
  view: 'hub', pcat: 'wardrobe', seg: 'B2C', projects: [], pSel: null, example: null, stage: 'elev', stage3: 'design',
  catalog: SAMPLE_CATALOG, catalogDb: [], catalogInitialized: false, catSample: true, library: [], libCats: LIB_CATS, libFolder: null, libPick: null,
  cur: null, dirty: false, sel: null, bay: null, form: null,
  ptab: 'add', cat: 'all', bayW: 900,
  admin: false, role: null, prod: 'items', prodZone: 'all', prodQ: '', prodMiss: false, lastGone: null, codeText: '', codeMsg: null
};

/* ───────── 설계 계산 ───────── */
const finHex = p => p.finish === 'ral' ? (p.ral || FIN.ral.hex) : (FIN[p.finish] || FIN.titanium).hex;
const finName = p => p.finish === 'ral' ? ('RAL ' + (p.ralCode || '비규격')) : (FIN[p.finish] || FIN.titanium).name;
const keyOf = p => p.type === 'shelf' ? 'shelf-' + p.mat : p.type;
const lenOf = p => p.type === 'post' ? p.h : p.w;
/* 바닥(y)에서 높이(h)만큼 서는 상자 모양 부품: 서랍·캐비닛 */
const boxType = p => p.type === 'drawer' || p.type === 'cabinet';
const partById = id => S.cur ? S.cur.parts.find(x => x.id === id) : null;
function posts(p){ return p.parts.filter(x => x.type === 'post').sort((a, b) => a.x - b.x); }
function bays(p){
  const ps = posts(p), out = [];
  for(let i = 0; i < ps.length - 1; i++){ const a = ps[i], b = ps[i + 1]; out.push({i, a, b, x: a.x + POST.w / 2, w: b.x - a.x - POST.w, x0: a.x, x1: b.x, top: Math.min(a.h, b.h)}); }
  return out;
}
const midX = x => x.x + (x.w || 0) / 2;
function inBay(p, bay){ return p.parts.filter(x => x.type !== 'post' && (x.leftPostId || x.rightPostId ? x.leftPostId === bay.a.id && x.rightPostId === bay.b.id : midX(x) >= bay.x0 && midX(x) < bay.x1)); }
function bayOfPart(p, part){ return bays(p).find(b => part.leftPostId || part.rightPostId ? part.leftPostId === b.a.id && part.rightPostId === b.b.id : midX(part) >= b.x0 && midX(part) < b.x1) || null; }
function describe(p){
  if(p.type === 'post') return '높이 ' + fmt(p.h) + ' · 왼쪽 벽에서 ' + fmt(p.x);
  if(p.type === 'shelf') return MAT[p.mat] + ' · ' + fmt(p.w) + ' × ' + fmt(p.d) + ' · 바닥에서 ' + fmt(p.y) + (p.led ? ' · 조명' : '');
  if(p.type === 'hanger') return fmt(p.w) + ' · 바닥에서 ' + fmt(p.y);
  if(p.type === 'cabinet') return fmt(p.w) + ' × ' + fmt(p.h) + ' × ' + fmt(p.d) + ' · 왼쪽 벽에서 ' + fmt(p.x) + (p.mount === 'wall' ? ' · 바닥에서 ' + fmt(p.y) : '') + (HAND[p.hand] ? ' · 경첩 ' + HAND[p.hand] : '');
  return fmt(p.w) + ' × ' + fmt(p.h) + ' × ' + fmt(p.d) + ' · ' + p.rows + '단';
}
/* 식별자를 지정했으면 다른 품목으로 대체하지 않는다. 식별자 없는 기본 선택은 단일 후보일 때만 가능하다. */
function catFind(key, code, catalogId){
  const rows = S.catalog.filter(i => i.key === key);
  if(catalogId) return rows.find(i => i.id === catalogId) || null;
  const exact = String(code == null ? '' : code).trim();
  const matches = exact ? rows.filter(i => String(i.code || '').trim() === exact) : rows;
  return matches.length === 1 ? matches[0] : null;
}
const registeredNumber = v => v !== null && v !== undefined && String(v).trim() !== '' && Number.isFinite(Number(v));
/* 품목 단가 표시. 등록된 0원과 단가 미등록을 구분한다(비어 있는 단가를 0원으로 보이지 않게) */
const priceText = it => registeredNumber(it && it.price) ? won(it.price) + (it.unit === 'M' ? ' / m' : ' / 개') : '단가 미등록';
function lightingLength(part){
  if(registeredNumber(part.ledLength)) return Number(part.ledLength);
  /* 기존 프로젝트의 30mm 양끝 여유는 시각 배치 샘플 값이다. 실제 길이를 입력하면 이를 우선한다. */
  return Math.max(0, num(part.w) - 2 * (registeredNumber(part.ledEndOffset) ? Number(part.ledEndOffset) : 30));
}
function lightingIssue(part){
  if(part.ledLength != null && !registeredNumber(part.ledLength)) return '조명 길이를 숫자로 입력하세요.';
  if(part.ledEndOffset != null && (!registeredNumber(part.ledEndOffset) || Number(part.ledEndOffset) < 0)) return '조명 끝 여유는 0mm 이상이어야 합니다.';
  const length = lightingLength(part);
  if(!Number.isFinite(length) || length <= 0) return '조명 길이는 0mm보다 커야 합니다.';
  if(length > num(part.w) + .01) return '조명 길이가 선반 폭을 넘습니다.';
  if(part.ledOff != null && (!registeredNumber(part.ledOff) || Number(part.ledOff) < 0 || Number(part.ledOff) > num(part.d))) return '조명 깊이 위치는 선반 앞쪽부터 깊이 범위 안에 입력하세요.';
  return '';
}
/* ───────── 추가 부속 ─────────
   제품(accessories: [{ref, qtyPer, per?: 'piece'|'m', inheritFinish?}])에 딸린 부속을 견적에 자동으로 더한다.
   놓은 제품 1개마다(per 'm'이면 그 제품 길이 1m마다) 더한다. 부속의 부속, LED와 직접 넣은 부속(p.acc)의 부속은 펼치지 않는다.
   자동 부속은 프로젝트에 저장하지 않고 견적 때마다 배치에서 계산한다. 규칙: 카탈로그·견적데이터팀 klant-accessories-parts 2절 */
const ACC_PER = ['piece', 'm'];
const round6 = x => Math.round(x * 1e6) / 1e6;
const accLinks = it => Array.isArray(it && it.accessories) ? it.accessories : [];
const unitWord = it => it && it.unit === 'M' ? 'm' : '개';
const qtyFmt = n => (Math.round(num(n) * 100) / 100).toLocaleString('ko-KR');   /* 부속 수량(0.01 단위까지) */
/* 표·단가표의 읽기 전용 요약: "포스트 엔드캡 ×2 · 클립 ×3/m" */
const accSummary = it => accLinks(it).map(l => { const a = S.catalog.find(i => i.id === l.ref); return (a ? a.name || a.code : '삭제된 제품') + ' ×' + qtyFmt(l.qtyPer) + (l.per === 'm' ? '/m' : ''); }).join(' · ');
function accessoryLinkIssue(parent, link){
  if(!link || typeof link !== 'object' || Array.isArray(link)) return '추가 부속 연결 형식이 올바르지 않습니다.';
  const per = link.per == null || link.per === '' ? 'piece' : link.per;
  if(!ACC_PER.includes(per)) return '추가 부속 기준(개당/m당)을 확인하세요.';
  if(!registeredNumber(link.qtyPer) || Number(link.qtyPer) <= 0) return '추가 부속 수량을 확인하세요.';
  if(per === 'm' && parent.unit !== 'M') return 'm당 부속은 길이(M) 단위 제품에만 연결할 수 있습니다.';
  if(link.ref === parent.id) return '자기 자신을 부속으로 연결할 수 없습니다.';
  const it = S.catalog.find(i => i.id === link.ref);
  if(!it) return '연결된 부속 품목이 없습니다.';
  if(it.key !== 'acc') return '추가 부속은 부속(acc) 품목만 연결할 수 있습니다.';
  if(per === 'piece' && it.unit === 'EA' && !Number.isInteger(Number(link.qtyPer))) return '개 단위 부속의 개당 수량은 정수여야 합니다.';
  return '';
}
/* 놓은 제품 1개에 붙는 부속 수량. m당이면 제품마다 길이(mm 정수)로 계산하고, 개 단위 부속은 제품마다 올린다 */
function accessoryQty(link, part, acc){
  const q = Number(link.qtyPer);
  if((link.per || 'piece') === 'piece') return q;
  const raw = round6(q * Math.round(num(lenOf(part))) / 1000);
  return acc.unit === 'EA' ? Math.ceil(raw) : raw;
}
/* ───────── 제품 관리 카드 보기·복사 등록(5단계) ─────────
   웹디자인팀 참조 구현(tools/klant-cards-rules.js)을 옮겼다. 3·4단계가 들어와 있으므로 '파트 미지정'(areas)과 '연결 부속 삭제됨'을 늘 본다.
   category(분류)·maker(제조사·공급사)·supplyType(공급 구분 ''|'make'|'buy')는 보여 주기·찾기 전용이고 배치·견적을 바꾸지 않는다 */
const SUPPLY = {'': '정하지 않음', make: '자체 제작', buy: '외부 구매'};   /* 값은 그대로, 화면 글만(명세 4절). 선택지는 데이터팀 D-7 확인 전 */
const PROD_VIEWS = ['cards', 'items', 'prices'];
/* 치수(dim)를 3D 형상에 쓰는 종류. 없으면 partFromItem이 기본값으로 그린다 */
const NEEDS_DIM = ['post', 'shelf-metal', 'shelf-wood', 'shelf-glass', 'hanger', 'drawer'];   /* 캐비닛은 dim 하나가 아니라 size(폭·높이·깊이)가 필요하다(missingInfo) */
/* 코드가 비었거나 'KH-' 머리만 있으면 아직 정하지 않은 코드다(addCatalogItem 기본값). 정하지 않은 코드끼리는 중복으로 보지 않는다 */
const codeUnset = c => /^\s*(KH-?)?\s*$/i.test(String(c == null ? '' : c));
const codeNorm = c => String(c == null ? '' : c).trim().toUpperCase();
function codeOwner(code, all, selfId){
  if(codeUnset(code)) return null;
  const k = codeNorm(code);
  return (all || []).find(x => x && x.id !== selfId && x.id !== '_meta' && codeNorm(x.code) === k) || null;
}
function hasPrice(it){
  if(registeredNumber(it.price)) return true;
  const fp = it.pricing && it.pricing.finishPrices;
  return !!fp && Object.keys(fp).some(k => registeredNumber(fp[k]));
}
/* 빠진 정보: 견적·배치를 막는 것부터. key는 시험·거르기용, text는 화면 문구 */
function missingInfo(it, all){
  const out = [], name = String(it.name == null ? '' : it.name).trim();
  if(codeUnset(it.code)) out.push({key: 'code', text: '코드 확인 필요'});
  else if(codeOwner(it.code, all, it.id)) out.push({key: 'code-dup', text: '코드 중복'});
  if(!name || /^새 (제품|품목)$/.test(name) || /\(복사\)$/.test(name)) out.push({key: 'name', text: '이름 확인 필요'});
  if(NEEDS_DIM.includes(it.key) && !(Number(it.dim) > 0) && !(it.model && it.model.nominal)) out.push({key: 'dim', text: '치수 미등록'});
  if(it.key === 'cabinet' && !cabinetSize(it)) out.push({key: 'dim', text: '치수 미등록'});
  if(!hasPrice(it)) out.push({key: 'price', text: '단가 확인 필요'});
  if(!['M', 'EA'].includes(it.unit)) out.push({key: 'unit', text: '단위 확인 필요'});
  if(it.sample) out.push({key: 'sample', text: '예시 값'});
  if(!areasOf(it).length) out.push({key: 'areas', text: '파트 미지정'});
  const gone = accLinks(it).filter(a => !(all || []).some(x => x && a && x.id === a.ref));
  if(gone.length) out.push({key: 'acc-gone', text: '연결 부속 삭제됨 ' + gone.length + '개'});
  return out;
}
/* 화면에 '빠진 정보 N'으로 세는 목록. 표·카드·'빠진 정보만'이 모두 이 함수를 쓴다.
   예시 값은 '예시' 꼬리표로, 파트 미지정은 쓰는 파트 칸·줄로 따로 보이므로 여기서는 세지 않는다 */
const missCore = (it, all) => missingInfo(it, all).filter(x => x.key !== 'sample' && x.key !== 'areas');
/* 찾기: 코드·이름·분류(없으면 종류)의 일부. 대소문자 무시 */
const categoryOf = it => String(it.category || '').trim() || KEYS[it.key] || '';
function prodMatch(it, q){
  const k = String(q || '').trim().toLowerCase(); if(!k) return true;
  return [it.code, it.name, categoryOf(it)].some(v => String(v || '').toLowerCase().includes(k));
}
/* 복사 등록: opts는 복사 창의 체크. 단가는 기본 끔(D-5), GLB는 참조(ref)만 새 객체로 가져온다 */
const COPY_DEFAULTS = {model: true, areas: true, accessories: true, rules: true, price: false};
const COPY_ALWAYS = ['key', 'unit', 'line', 'spec', 'dim', 'size', 'mountY', 'hinged', 'brand', 'modelName', 'category', 'supplyType', 'maker'];
function copyItem(src, input, all, newId){
  const o = Object.assign({}, COPY_DEFAULTS, input && input.opts), code = String(input && input.code || '').trim(), errors = [];
  if(codeUnset(code)) errors.push({field: 'code', text: '새 제품 코드를 넣으세요.'});
  else { const own = codeOwner(code, all, null); if(own) errors.push({field: 'code', text: "이미 '" + (own.name || own.code) + "'에 쓰는 코드입니다."}); }
  const name = String(input && input.name != null ? input.name : (src.name || '') + ' (복사)').trim();
  if(!name) errors.push({field: 'name', text: '제품명을 넣으세요.'});
  if(errors.length) return {errors};
  const copy = v => v == null ? v : JSON.parse(JSON.stringify(v));
  const it = {id: newId, code, name}, notes = [];
  COPY_ALWAYS.forEach(k => { if(src[k] !== undefined) it[k] = copy(src[k]); });
  if(o.model && src.model){
    if((src.model.ref || src.model.url) && !src.model.data && !src.model.dataUrl) it.model = copy(src.model);
    else notes.push('3D 파일은 옛 형식이라 가져오지 않았습니다. 사양·3D에서 다시 등록하세요.');
  }
  if(o.model && src.modelRef) it.modelRef = src.modelRef;
  if(o.areas && src.areas) it.areas = copy(src.areas);
  if(o.accessories && src.accessories) it.accessories = copy(src.accessories).filter(a => a && a.ref !== newId);
  if(o.rules){ it.constraints = copy(src.constraints || {}); if(src.source != null) it.source = src.source; }
  else it.constraints = {};
  if(o.price){ it.price = registeredNumber(src.price) ? Number(src.price) : null; if(src.pricing) it.pricing = copy(src.pricing); if(src.priceSource != null) it.priceSource = src.priceSource; }
  else it.price = null;
  /* 예시를 복사하면 예시로 남는다. 예시 표시는 사양 창 '제품 저장' 때만 풀린다 */
  if(src.sample) it.sample = true;
  return {item: it, notes};
}
function estimate(p){
  const by = new Map(), missing = new Set(), unresolved = [], autoBy = new Map(), manualBy = new Map(); let ledLen = 0;
  const issue = (key, part, reason) => { missing.add(key); unresolved.push({partId: part && part.id || null, key, code: part && part.code || '', reason}); };
  /* src: 'auto' = 추가 부속, 'manual' = 직접 넣은 부속. 자동 부속이 들어간 줄에만 autoQty·manualQty를 남긴다 */
  /* 길이 품목(M)은 mm 정수로 더한 뒤 m로 바꾼다(버그 8번, 2026-12-11 결정 2-4). m로 더하면 0.83m 다섯 번이 4.1499999999999995가 된다 */
  const lengthMm = new Map();
  const add = (it, qty, part, key, src) => {
    const dims = part && part.type ? {w: part.w == null ? null : part.w, h: part.h == null ? null : part.h, d: part.d == null ? null : part.d} : null;
    const finish = part && part.finish || '', hand = part && part.type === 'cabinet' && HAND[part.hand] ? part.hand : '', lineKey = [it.id, dims, finish, part && part.ralCode || ''];
    /* 캐비닛은 경첩 방향이 다르면 다른 줄(제작 수량을 방향별로 센다). 다른 부품의 줄 열쇠는 그대로 */
    if(hand) lineKey.push(hand);
    const token = JSON.stringify(lineKey);
    const L = by.get(token) || Object.assign({item: clone(it), qty: 0, partIds: [], dimensions: dims, finish, finishName: part && (part.type || part.finishOf) && part.type !== 'cabinet' ? finName(part) : '', sample: !!it.sample}, hand ? {hand} : {});
    if(!registeredNumber(qty) || Number(qty) <= 0){ issue(key, part, '수량 또는 길이를 확인하세요.'); return; }
    if(it.unit === 'M'){ const mm = (lengthMm.get(token) || 0) + Math.round(Number(qty) * 1000); lengthMm.set(token, mm); L.qty = mm / 1000; }
    else L.qty += Number(qty);
    if(part && part.id) L.partIds.push(part.id);
    const tally = src === 'auto' ? autoBy : src === 'manual' ? manualBy : null; if(tally) tally.set(it.id, round6((tally.get(it.id) || 0) + Number(qty)));
    if(src === 'auto' || L.autoQty != null){
      if(L.autoQty == null){ L.autoQty = 0; L.manualQty = round6(L.qty - Number(qty)); }
      if(src === 'auto') L.autoQty = round6(L.autoQty + Number(qty)); else if(src === 'manual') L.manualQty = round6(L.manualQty + Number(qty));
      L.qty = round6(L.qty);
    }
    by.set(token, L);
  };
  for(const part of p.parts || []){
    const key = keyOf(part), it = part.catalogId || String(part.code || '').trim() ? catFind(key, part.code, part.catalogId) : null;
    if(it) add(it, it.unit === 'M' ? lenOf(part) / 1000 : 1, part, key);
    else issue(key, part, part.catalogId || part.code ? '연결된 품목이 없거나 같은 코드가 중복됩니다.' : '견적 품목을 선택하세요.');
    /* 추가 부속: 놓은 제품 1개마다. 제품을 찾지 못한 부품은 무엇이 붙는지 모르므로 만들지 않는다 */
    if(it) for(const link of accLinks(it)){
      const why = accessoryLinkIssue(it, link);
      if(why){ issue('acc', {id: part.id, code: it.code}, why); continue; }
      const acc = S.catalog.find(i => i.id === link.ref);
      const who = link.inheritFinish ? {id: part.id, code: acc.code, finish: part.finish, ral: part.ral, ralCode: part.ralCode, finishOf: true} : {id: part.id, code: acc.code};
      add(acc, accessoryQty(link, part, acc), who, 'acc', 'auto');
    }
    if(part.type === 'shelf' && part.led){
      const lightingError = lightingIssue(part);
      if(lightingError){ issue('led', part, lightingError); continue; }
      const length = lightingLength(part); ledLen += length;
      const ref = part.ledCatalogId || p.ledCatalogId, code = part.ledCode || p.ledCode;
      const led = catFind('led', code, ref);
      if(led) add(led, led.unit === 'M' ? length / 1000 : 1, {id: part.id, code: code || led.code}, 'led');
      else issue('led', part, 'LED 견적 품목을 선택하세요. 여러 LED 품목을 임의로 대체하지 않습니다.');
    }
  }
  for(const a of p.acc || []){
    const it = S.catalog.find(i => i.id === a.ref);
    if(it) add(it, a.qty, {id: a.id || a.ref, code: it.code}, it.key, 'manual');
    else issue('acc', {id: a.id || a.ref, code: a.code || a.ref}, '등록되지 않은 부속입니다.');
  }
  const lines = Array.from(by.values()).map(L => {
    const it = L.item, reasons = [];
    if(it.pricing && it.pricing.finishPrices && L.finish){
      const finishKey = L.finish === 'ral' ? 'ral' : L.finish;
      if(Object.prototype.hasOwnProperty.call(it.pricing.finishPrices, finishKey)) it.price = it.pricing.finishPrices[finishKey];
      else it.price = null;
    }
    if(!registeredNumber(it.price) || Number(it.price) < 0) reasons.push('단가 확인 필요');
    if(!['M', 'EA'].includes(it.unit)) reasons.push('산정 단위 확인 필요');
    if(reasons.length){ L.amount = null; L.status = 'unresolved'; reasons.forEach(reason => issue(it.key, {id: L.partIds[0], code: it.code}, reason)); }
    else { L.amount = Math.round(L.qty * Number(it.price)); L.status = 'confirmed'; }
    return L;
  });
  /* 같은 부속을 자동과 직접 양쪽에서 넣었으면 더하고(직접 = 여분) 알린다. 완료(isComplete)는 막지 않는다.
     '마감 따라감' 자동 줄은 마감별로 따로 서서 직접 넣은 줄과 합쳐지지 않으므로, 줄이 아니라 부속(품목 id)마다 센다 */
  const accessoryOverlap = Array.from(autoBy.keys()).filter(id => manualBy.get(id) > 0).map(id => { const it = S.catalog.find(i => i.id === id) || {}, autoQty = autoBy.get(id), manualQty = manualBy.get(id);
    return {ref: id, code: it.code || '', autoQty, manualQty, message: '자동 부속 ' + autoQty + '개에 직접 넣은 ' + manualQty + '개가 더해졌습니다. 여분이 아니면 직접 넣은 수량을 지우세요.'}; });
  const out = {lines, total: lines.reduce((sum, l) => sum + (l.amount == null ? 0 : l.amount), 0), ledLen, ledW: ledLen / 1000 * LED_W_PER_M,
    missing: Array.from(missing), unresolved, confirmedCount: lines.filter(l => l.status === 'confirmed').length,
    isComplete: unresolved.length === 0, sample: lines.some(l => l.sample), accessoryOverlap, summary: null};
  out.summary = quoteSummary(out.total, p.terms, out.isComplete);
  return out;
}
/* 견적 합계 단계(2026-12-15 사장 결정): 소계 → 할인 → 공급가 → 부가세 → 합계. 단가는 부가세 별도.
   규칙·사례: 카탈로그·견적데이터팀 klant-quote-totals-rules / tests/fixtures/klant-quote-totals-cases.json.
   p.terms = {discountRate(%), discountAmount(원), vatRate(%)}. 없음·빈 값 = 0 → 할인 0, 부가세 0, 합계 = 소계(기존과 같음).
   율은 0.01% 단위 정수(bp)로 바꿔 정수로만 계산한다(.5 경계 오차 방지). 할인은 반올림(.5 올림), 부가세는 원 미만 절사.
   금액·율 상수는 코드에 두지 않고 프로젝트 데이터에서만 읽는다. 둘 다 있으면 금액 우선 + 오류 discountBothSet */
function quoteTermValue(v, max, errors, code){
  if(v == null || v === '') return 0;
  const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
  if(!Number.isFinite(n) || n < 0){ errors.push(code); return 0; }
  if(max != null && n > max){ errors.push(code); return max; }
  return n;
}
function quoteSummary(subtotal, terms, isComplete){
  const t = terms && typeof terms === 'object' ? terms : {}, errors = [];
  const sub = Math.max(0, Math.round(Number(subtotal) || 0));
  const rateBp = Math.round(quoteTermValue(t.discountRate, 100, errors, 'discountRate') * 100);
  const amount = Math.round(quoteTermValue(t.discountAmount, null, errors, 'discountAmount'));
  const vatBp = Math.round(quoteTermValue(t.vatRate, 100, errors, 'vatRate') * 100);
  const div = (x, d) => (x - x % d) / d; /* 0 이상 정수의 몫 */
  let discount = 0, discountMode = null;
  if(amount > 0){ discount = amount; discountMode = 'amount'; if(rateBp > 0) errors.push('discountBothSet'); }
  else if(rateBp > 0){ const x = sub * rateBp, q = div(x, 10000); discount = (x - q * 10000) * 2 >= 10000 ? q + 1 : q; discountMode = 'rate'; }
  discount = Math.min(discount, sub);
  const supply = sub - discount, vat = div(supply * vatBp, 10000);
  return {subtotal: sub, discount, discountMode, discountRate: rateBp / 100, supply, vatRate: vatBp / 100, vat, grand: supply + vat,
    provisional: isComplete === false, errors};
}
/* 합계 단계 표시 줄(견적 패널·인쇄·CSV·고객 제안 공용). 할인·부가세가 모두 없으면 소계 한 줄(기존 표시와 같음).
   showDiscount=false(고객 제안에서 할인 줄 숨김)면 소계·할인 줄을 빼고 공급가부터 보인다 */
function quoteTermsActive(s){ return !!s && (s.discount > 0 || s.vatRate > 0); }
/* 목록 카드·요약 금액: 할인·부가세가 있으면 합계, 없으면 확정 소계(예전 그대로). estimate()가 summary를 함께 내므로 추가 계산 없음 */
function quoteShown(e){ return quoteTermsActive(e && e.summary) ? e.summary.grand : e.total; }
function quoteSummaryRows(s, showDiscount){
  if(!s) return [];
  const rows = [], hideDisc = showDiscount === false && s.discount > 0;
  if(!hideDisc) rows.push({key: 'subtotal', label: '확정 소계', value: s.subtotal});
  if(!quoteTermsActive(s)) return rows;
  if(s.discount > 0 && !hideDisc) rows.push({key: 'discount', label: '할인' + (s.discountMode === 'rate' ? ' ' + s.discountRate + '%' : ''), value: -s.discount});
  rows.push({key: 'supply', label: '공급가', value: s.supply});
  if(s.vatRate > 0) rows.push({key: 'vat', label: '부가세 ' + s.vatRate + '%', value: s.vat});
  rows.push({key: 'grand', label: s.provisional ? '확정 합계(잠정)' : '합계', value: s.grand});
  return rows;
}
const QUOTE_TERM_ERRORS = {discountRate: '할인 율은 0–100% 사이 숫자로 입력하세요.', discountAmount: '할인 금액은 0원 이상 숫자로 입력하세요.', vatRate: '부가세 율은 0–100% 사이 숫자로 입력하세요.',
  discountBothSet: '할인 율과 금액이 함께 저장돼 있습니다. 금액을 적용했습니다. 하나만 남기세요.'};

/* 포스트 ID를 보관해 좌표 추정과 치수 증분 누적 없이 연결 부품을 다시 계산한다. */
function attachToBay(part, bay){
  part.leftPostId = bay.a.id; part.rightPostId = bay.b.id;
  part.attachmentMode = 'span'; part.x = bay.x; part.w = bay.w;
  delete part.attachmentReview; return part;
}
function reconcileAssembly(p){
  if(!p || !Array.isArray(p.parts)) return p;
  const bs = bays(p), map = new Map(p.parts.map(part => [part.id, part]));
  for(const part of p.parts){
    if(part.type === 'post') continue;
    if(!part.leftPostId && !part.rightPostId && part.attachmentMode !== 'free'){
      const b = bs.find(b => Math.abs(b.x - num(part.x)) < .5 && Math.abs(b.w - num(part.w)) < .5);
      if(b){ attachToBay(part, b); part.attachmentReview = true; }
    }
    if(!part.leftPostId || !part.rightPostId) continue;
    const left = map.get(part.leftPostId), right = map.get(part.rightPostId);
    if(!left || !right || left.type !== 'post' || right.type !== 'post') continue;
    part.x = num(left.x) + POST.w / 2;
    /* 고정 규격 부품은 폭을 늘리지 않고 제작 검토에서 불일치를 알린다. */
    const it = catFind(keyOf(part), part.code, part.catalogId), fixed = it && it.constraints && it.constraints.fixed;
    if(!(fixed && registeredNumber(fixed.w))) part.w = num(right.x) - num(left.x) - POST.w;
  }
  return p;
}
function validateDesign(p){
  const errors = [], warnings = [], checks = [], push = (list, part, code, message) => list.push({partId: part && part.id || null, code, message});
  const r = p && p.room || {}, all = p && p.parts || [], map = new Map(all.map(part => [part.id, part]));
  if(!['w', 'd', 'h'].every(k => registeredNumber(r[k]) && Number(r[k]) > 0)) push(errors, null, 'room-dimensions', '공간의 폭·깊이·높이는 0보다 큰 실제 치수여야 합니다.');
  const ids = new Set();
  for(const part of all){
    if(!part.id || ids.has(part.id)) push(errors, part, 'duplicate-id', '부품 ID가 없거나 중복됩니다.'); ids.add(part.id);
    const isPost = part.type === 'post', y = num(part.y), w = isPost ? POST.w : num(part.w), low = isPost ? 0 : (part.type === 'shelf' ? y - (THICK[part.mat] || THICK.metal) : part.type === 'hanger' ? y - 12.5 : y), high = isPost ? num(part.h) : boxType(part) ? y + num(part.h) : part.type === 'hanger' ? y + 12.5 : y;
    const x = isPost ? num(part.x) - POST.w / 2 : num(part.x);
    const required = isPost ? ['x', 'h'] : boxType(part) ? ['x', 'y', 'w', 'h', 'd'] : part.type === 'shelf' ? ['x', 'y', 'w', 'd'] : ['x', 'y', 'w', 'z'];
    if(!TYPE[part.type] || !required.every(k => registeredNumber(part[k])) || w <= 0 || high <= low || (part.d != null && num(part.d) <= 0) || (part.z != null && num(part.z) <= 0)) push(errors, part, 'part-dimensions', '부품 치수가 비어 있거나 올바르지 않습니다.');
    if(x < -.5 || x + w > num(r.w) + .5 || low < -.5 || high > num(r.h) + .5 || num(part.d || part.z) > num(r.d) + .5) push(errors, part, 'room-bounds', '부품이 공간 경계를 벗어납니다.');
    const left = map.get(part.leftPostId), right = map.get(part.rightPostId);
    if(part.leftPostId || part.rightPostId){
      if(!left || !right || left.type !== 'post' || right.type !== 'post' || right.x <= left.x) push(errors, part, 'attachment-missing', '연결된 좌우 포스트를 확인하세요.');
      else {
        if(high > Math.min(left.h, right.h) + .5) push(errors, part, 'parent-height', '부품이 연결된 포스트 높이를 넘습니다.');
        if(Math.abs(part.x - (left.x + POST.w / 2)) > .5 || Math.abs(part.w - (right.x - left.x - POST.w)) > .5) push(errors, part, 'attachment-span', '좌우 포스트 사이 폭과 부품 폭이 다릅니다. 고정 규격을 확인하세요.');
      }
    }
    if(part.type === 'shelf' && part.led){ const why = lightingIssue(part); if(why) push(errors, part, 'lighting-limits', why); }
    if(part.type === 'cabinet' && part.mount === 'wall' && y < CABINET_WALL_Y.min - .5) push(errors, part, 'cabinet-wall-height', '상부장은 바닥에서 아랫면까지 ' + fmt(CABINET_WALL_Y.min) + 'mm 이상에 겁니다.');
    if(part.type === 'cabinet' && part.mount !== 'wall' && Math.abs(y) > .5) push(errors, part, 'cabinet-floor', '바닥에 놓는 캐비닛은 바닥 높이 0mm에 둡니다.');
    if(part.attachmentReview) push(warnings, part, 'attachment-review', '이전 배치를 포스트에 연결했습니다. 연결 위치를 확인하세요.');
    const it = catFind(keyOf(part), part.code, part.catalogId), c = it && it.constraints;
    if(!c || !Object.keys(c).length){ push(warnings, part, 'production-unregistered', '제작 확인 필요: 허용 치수·마감·조합 기준이 등록되지 않았습니다.'); continue; }
    checks.push({partId: part.id, catalogId: it.id, source: c.source || it.source || '', status: 'registered'});
    if(!c.source && !it.source) push(warnings, part, 'constraint-source', '등록된 제작 기준의 출처를 확인하세요.');
    ['w', 'h', 'd', 'y', 'z'].forEach(k => {
      const rule = c[k]; if(!rule || !registeredNumber(part[k])) return; const value = Number(part[k]);
      if(registeredNumber(rule.min) && value < Number(rule.min) - .01 || registeredNumber(rule.max) && value > Number(rule.max) + .01) push(errors, part, 'constraint-' + k, k.toUpperCase() + ' 허용 치수 범위를 벗어납니다.');
      if(registeredNumber(rule.step) && Number(rule.step) > 0){ const base = registeredNumber(rule.base) ? Number(rule.base) : registeredNumber(rule.min) ? Number(rule.min) : 0, q = (value - base) / Number(rule.step); if(Math.abs(q - Math.round(q)) > .001) push(errors, part, 'step-' + k, k.toUpperCase() + ' 변경 단위는 ' + rule.step + 'mm입니다.'); }
    });
    if(c.fixed) Object.keys(c.fixed).forEach(k => { if(registeredNumber(c.fixed[k]) && Math.abs(num(part[k]) - Number(c.fixed[k])) > .01) push(errors, part, 'fixed-' + k, k.toUpperCase() + ' 고정 규격 ' + c.fixed[k] + 'mm를 유지해야 합니다.'); });
    /* constraints.hardware는 검사하지 않는다(값은 보존). 부품에 하드웨어를 고르는 자리가 없어 목록을 넣으면 모든 부품이 오류가 됐다. 따라붙는 수량은 추가 부속이 맡는다 */
    [['finishes', 'finish', '마감'], ['materials', 'mat', '재질']].forEach(([key, field, label]) => { if(Array.isArray(c[key]) && c[key].length && !c[key].includes(part[field])) push(errors, part, 'option-' + field, '등록된 ' + label + ' 옵션을 선택하세요.'); });
    if(Array.isArray(c.incompatibleKeys) && c.incompatibleKeys.length){ const b = bayOfPart(p, part); if(b && inBay(p, b).some(q => q.id !== part.id && c.incompatibleKeys.includes(keyOf(q)))) push(errors, part, 'combination', '같은 칸의 부품 조합이 등록된 조건과 맞지 않습니다.'); }
    if(registeredNumber(c.mountPitch) && Number(c.mountPitch) > 0 && !isPost){ const q = (y - num(c.mountOrigin)) / Number(c.mountPitch); if(Math.abs(q - Math.round(q)) > .001) push(errors, part, 'mount-pitch', '등록된 설치 간격 ' + c.mountPitch + 'mm에 맞춰 위치를 지정하세요.'); }
  }
  /* 겹침 검사(입면 기준 x·높이, mm). 모든 부품이 같은 뒷벽에 붙으므로 깊이는 보지 않는다. 접촉(0.5mm 이하)은 겹침이 아니다.
     오류마다 겹친 자리 overlap {x0,x1,y0,y1,w,h}를 붙여 평면·입면·3D가 같은 결과로 표시한다 */
  const box = part => { if(part.type === 'post') return [num(part.x) - POST.w / 2, num(part.x) + POST.w / 2, 0, num(part.h)]; const y = num(part.y), low = part.type === 'shelf' ? y - (THICK[part.mat] || THICK.metal) : part.type === 'hanger' ? y - 12.5 : y; return [num(part.x), num(part.x) + num(part.w), low, boxType(part) ? y + num(part.h) : part.type === 'hanger' ? y + 12.5 : y]; };
  const overlapOf = (a, b) => { const x0 = Math.max(a[0], b[0]), x1 = Math.min(a[1], b[1]), y0 = Math.max(a[2], b[2]), y1 = Math.min(a[3], b[3]); return x1 - x0 > .5 && y1 - y0 > .5 ? {x0, x1, y0, y1, w: Math.round((x1 - x0) * 10) / 10, h: Math.round((y1 - y0) * 10) / 10} : null; };
  const nameOf = part => part.code || TYPE[part.type] || '부품', sizeText = o => '(겹친 자리 가로 ' + fmt(o.w) + ' × 높이 ' + fmt(o.h) + 'mm).';
  const collide = (list, part, other, code, message, o) => { push(list, part, code, message + sizeText(o)); Object.assign(list[list.length - 1], {relatedPartId: other.id, overlap: o}); };
  const solids = all.filter(x => x.type !== 'post'), postList = all.filter(x => x.type === 'post');
  for(let i = 0; i < solids.length; i++) for(let j = i + 1; j < solids.length; j++){
    const o = overlapOf(box(solids[i]), box(solids[j]));
    if(o) collide(errors, solids[i], solids[j], 'collision', '다른 부품(' + nameOf(solids[j]) + ')과 겹칩니다', o);
  }
  /* 부품 ↔ 포스트: 예전에는 보지 않아 포스트를 가로지르는 자유 배치 부품이 오류 0건이었다.
     자기 연결 포스트(leftPostId/rightPostId)와의 폭 불일치는 attachment-span이 알리므로 여기서 빼고 */
  for(const part of solids) for(const post of postList){
    if(part.leftPostId === post.id || part.rightPostId === post.id) continue;
    const o = overlapOf(box(part), box(post));
    if(o) collide(errors, part, post, 'collision', '포스트(' + nameOf(post) + ')와 겹칩니다', o);
  }
  const ps = posts(p);
  for(let i = 1; i < ps.length; i++) if(ps[i].x - ps[i - 1].x < POST.w - .5){ const o = overlapOf(box(ps[i]), box(ps[i - 1])) || {x0: ps[i].x - POST.w / 2, x1: ps[i - 1].x + POST.w / 2, y0: 0, y1: Math.min(num(ps[i].h), num(ps[i - 1].h)), w: 0, h: 0}; collide(errors, ps[i], ps[i - 1], 'post-collision', '포스트가 다른 포스트(' + nameOf(ps[i - 1]) + ')와 겹칩니다', o); }
  return {valid: errors.length === 0, errors, warnings, checks, issues: errors.concat(warnings)};
}
/* 겹침 오류(collision·post-collision)를 화면 표시용 쌍으로 모은다. 같은 쌍은 한 번만 */
function overlapMarks(v){
  const seen = new Set();
  return ((v && v.errors) || []).filter(e => (e.code === 'collision' || e.code === 'post-collision') && e.relatedPartId && e.overlap).filter(e => { const k = [e.partId, e.relatedPartId].sort().join('|'); if(seen.has(k)) return false; seen.add(k); return true; })
    .map(e => ({aId: e.partId, bId: e.relatedPartId, code: e.code, message: e.message, overlap: e.overlap}));
}
function proposalMove(p, id, patch){
  const baseline = clone(p); reconcileAssembly(baseline);
  const before = validateDesign(baseline), project = clone(baseline); let part = project.parts.find(x => x.id === id);
  /* 복제 배치도 동일한 검증 경로를 쓴다. 새 부품은 전체 ID·종류를 명시했을 때만 후보에 추가한다. */
  if(!part && patch && patch.id === id && TYPE[patch.type]){ part = clone(patch); project.parts.push(part); }
  if(!part){ const errors = [{partId: id, code: 'missing-part', message: '이 부품이 없습니다.'}]; return {valid: false, projectValid: false, project, part: null, errors, warnings: [], issues: errors, newErrors: errors, blockingErrors: errors}; }
  if(part.type !== 'post' && ('x' in patch || 'w' in patch) && !('leftPostId' in patch || 'rightPostId' in patch)){ delete part.leftPostId; delete part.rightPostId; delete part.attachmentReview; part.attachmentMode = 'free'; }
  Object.assign(part, patch); reconcileAssembly(project);
  const result = validateDesign(project), affected = new Set([id]);
  baseline.parts.concat(project.parts).forEach(q => { if(q.leftPostId === id || q.rightPostId === id) affected.add(q.id); });
  const fingerprint = issueKey;
  const known = new Set(before.errors.map(fingerprint));
  const newErrors = result.errors.filter(e => !known.has(fingerprint(e)));
  const touches = e => affected.has(e.partId) || affected.has(e.relatedPartId);
  const oldAffected = before.errors.filter(touches), blockingErrors = result.errors.filter(touches);
  /* 기존의 다른 칸 오류가 수정 작업을 막지 않는다. 새 오류는 허용하지 않으며,
     선택 부품·연결 부품의 남은 오류는 모두 해소되거나 개수가 줄어야 한다. */
  const accepted = !newErrors.length && (!blockingErrors.length || blockingErrors.length < oldAffected.length);
  return Object.assign({project, part}, result, {projectValid: result.valid, valid: accepted, newErrors, blockingErrors});
}
const qtyText = L => L.item.unit === 'M' ? (Math.round(L.qty * 100) / 100) + ' m' : fmt(L.qty) + ' EA';

function modelSnapshot(item){
  if(!item || !item.model) return null;
  const out = {}, model = item.model;
  /* 파일 본문은 별도 저장소에 둔다. 프로젝트에는 당시 모델의 참조·규격만 고정한다. */
  ['format', 'ref', 'url', 'name', 'unit', 'rotation', 'nominal', 'stretchAxes', 'sizes', 'rows', 'attach', 'mirror', 'revision', 'hash', 'source', 'example'].forEach(k => { if(model[k] !== undefined) out[k] = clone(model[k]); });
  return out;
}
/* ───────── 프로젝트 공통 사양(마감) ─────────
   p.defaults = {finish, ral, ralCode}. 새 부품은 이 값으로 시작한다.
   예외는 부품에 따로 저장하지 않고 공통값과 비교해 계산한다.
   새 프로젝트는 만들 때 p.defaults를 쓴다. p.defaults가 없는 옛 프로젝트는 읽기만 해서는 저장 값을 바꾸지 않고
   가장 왼쪽 포스트의 마감을 공통값으로 보며, 첫 편집 때 편집 전 상태의 이 추정값을 p.defaults로 고정한다(noteEdit). */
const FIN_DEFAULT = {finish: 'titanium', ral: FIN.ral.hex, ralCode: ''};
/* 마감(티타늄그레이·로즈골드·RAL)이 붙는 품목: 포스트, 행거, 금속 선반, 금속 서랍. 목재·유리 선반(받침 마감)과 목재 서랍은 일괄 변경 대상이 아니다. */
const finishTarget = x => !!x && (x.type === 'post' || x.type === 'hanger' || ((x.type === 'shelf' || x.type === 'drawer') && x.mat === 'metal'));
const finishOf = x => ({finish: x.finish, ral: x.ral || FIN.ral.hex, ralCode: String(x.ralCode || '').trim()});
function projectFinish(p){
  const d = p && p.defaults;
  if(d && Object.prototype.hasOwnProperty.call(FIN, d.finish)) return finishOf(d);
  const parts = p && Array.isArray(p.parts) ? p.parts : [];
  const known = parts.filter(x => finishTarget(x) && Object.prototype.hasOwnProperty.call(FIN, x.finish));
  const left = known.filter(x => x.type === 'post').sort((a, b) => num(a.x) - num(b.x))[0], first = left || known[0];
  return first ? finishOf(first) : Object.assign({}, FIN_DEFAULT);
}
/* 같은 마감인가: RAL이면 색과 번호까지 같아야 같다 */
function sameFinish(a, b){
  if(!a || !b || a.finish !== b.finish) return false;
  return a.finish !== 'ral' || (String(a.ral || FIN.ral.hex).toLowerCase() === String(b.ral || FIN.ral.hex).toLowerCase() && String(a.ralCode || '').trim() === String(b.ralCode || '').trim());
}
const finishException = (p, x) => finishTarget(x) && !sameFinish(x, projectFinish(p));
function finishCounts(p){
  const d = projectFinish(p), list = (p && p.parts || []).filter(finishTarget);
  const exceptions = list.filter(x => !sameFinish(x, d));
  return {target: list.length, follow: list.length - exceptions.length, exceptions: exceptions.length};
}
const setFinish = (x, d) => { x.finish = d.finish; x.ral = d.ral; x.ralCode = d.ralCode; };
/* 공통값 바꾸기: 옛 공통값을 따르던 대상 부품만 새 값으로 바꾸고 예외는 둔다 */
function setProjectFinish(p, next){
  const old = projectFinish(p), d = finishOf(Object.assign({}, old, next));
  if(!Object.prototype.hasOwnProperty.call(FIN, d.finish)) return {changed: 0, kept: 0, defaults: old};
  let changed = 0, kept = 0;
  (p.parts || []).forEach(x => { if(!finishTarget(x)) return; if(sameFinish(x, old)){ if(!sameFinish(x, d)) changed++; setFinish(x, d); } else kept++; });
  p.defaults = Object.assign({}, p.defaults || {}, d);
  return {changed, kept, defaults: d};
}
/* 전체에 적용: 예외를 포함한 대상 부품 모두를 공통값으로 */
function applyFinishAll(p){
  const d = projectFinish(p); let changed = 0;
  (p.parts || []).forEach(x => { if(finishTarget(x) && !sameFinish(x, d)){ setFinish(x, d); changed++; } });
  return changed;
}
/* 새 부품 마감의 기준 프로젝트(정하지 않으면 지금 연 프로젝트) */
let finSource = null;
function withFinishSource(p, fn){ const prev = finSource; finSource = {defaults: projectFinish(p)}; try{ return fn(); } finally { finSource = prev; } }
function newPart(type, o){
  o = o || {};
  const fin = projectFinish(finSource || S.cur);
  const key = type === 'shelf' ? 'shelf-' + (o.mat || 'metal') : type;
  const item = o.catalogId || o.code ? catFind(key, o.code, o.catalogId) : null;
  const model = Object.prototype.hasOwnProperty.call(o, 'model') ? modelSnapshot({model: o.model}) : modelSnapshot(item);
  o = Object.assign({}, o, {model});
  const base = {id: rid('q'), type, finish: fin.finish, ral: fin.ral, ralCode: fin.ralCode, code: '', model: null, brand: item && item.brand || '', modelName: item && (item.modelName || item.line) || '', catalogSource: item && item.source || ''};
  if(type === 'post') return Object.assign(base, {x: 200, h: 2300}, o);
  if(type === 'shelf') return Object.assign(base, {x: 220, w: 860, y: 1800, d: 400, mat: 'metal', woodColor: '#b08d6a', woodTex: null, glass: 'clear', gOpacity: GLASS.clear.opacity, gReflect: GLASS.clear.reflect, led: false, ledOff: 30}, o);
  if(type === 'hanger') return Object.assign(base, {x: 220, w: 860, y: 1900, z: 280}, o);
  if(type === 'cabinet'){
    /* 캐비닛은 공통 금속 마감 대상이 아니다(finish 비움). 몸통·문은 목재 색(기본 흰색), 치수는 품목 규격 */
    const size = cabinetSize(item) || {w: 600, h: 850, d: 600}, y = item && registeredNumber(item.mountY) ? Number(item.mountY) : 0;
    const c = Object.assign(base, {finish: '', ral: '', ralCode: '', x: 0, y, w: size.w, h: size.h, d: size.d, mount: y > 0 ? 'wall' : 'floor', mat: 'wood', woodColor: '#f2f0eb', woodTex: null, attachmentMode: 'free'}, item && item.hinged ? {hand: 'L'} : {}, o);
    if(!HAND[c.hand]) delete c.hand;
    return c;
  }
  return Object.assign(base, {x: 220, w: 860, y: 150, h: 560, d: 450, rows: 3, mat: 'wood', woodColor: '#b08d6a', woodTex: null}, o);
}
/* 칸 추가: 필요한 포스트를 자동으로 세운다 */
function addBay(p, wInner, selectedItem){ return withFinishSource(p, () => addBayParts(p, wInner, selectedItem)); }
function addBayParts(p, wInner, selectedItem){
  addBay.lastError = '';
  if(!registeredNumber(wInner) || Number(wInner) <= 0){ addBay.lastError = '칸 폭은 0보다 커야 합니다.'; return false; }
  const next = clone(p), ps = posts(next), r = next.room;
  const item = selectedItem ? catFind('post', selectedItem.code, selectedItem.id) : (ps.length ? catFind('post', ps[ps.length - 1].code, ps[ps.length - 1].catalogId) : catFind('post'));
  const hgt = item && registeredNumber(item.dim) && Number(item.dim) > 0 ? Number(item.dim) : ps.length ? ps[ps.length - 1].h : Math.min(2300, r.h - 50);
  const ref = {code: item && item.code || '', catalogId: item && item.id || null};
  if(selectedItem && !item){ addBay.lastError = '선택한 포스트 품목을 찾을 수 없습니다.'; return false; }
  if(!ps.length){
    const x0 = snap10(Math.min(200, Math.max(POST.w / 2, (r.w - Number(wInner) - POST.w) / 2)));
    next.parts.push(newPart('post', Object.assign({x: x0, h: hgt}, ref)));
    next.parts.push(newPart('post', Object.assign({x: x0 + Number(wInner) + POST.w, h: hgt}, ref)));
  } else {
    const last = ps[ps.length - 1], nx = last.x + Number(wInner) + POST.w;
    next.parts.push(newPart('post', Object.assign({x: nx, h: hgt}, ref)));
  }
  /* 이미 있던 오류(예: 다른 칸의 옛 겹침)는 칸 추가를 막지 않는다. 새로 생기는 오류만 막는다(proposalMove와 같은 규칙) */
  const added = newIssues(p, next);
  if(added.length){ const hit = added.find(e => /collision/.test(e.code)) || added[0]; addBay.lastError = issueText(next, hit, /collision/.test(hit.code) ? '칸을 추가할 수 없습니다. ' : ''); return false; }
  p.parts = next.parts; return true;
}
/* 바꾸기 전 배치(연결 재계산 뒤)에 없던 오류만 돌려준다. 겹침처럼 상대가 있는 오류는 두 부품 쌍으로 비교한다 */
function issueKey(e){ return JSON.stringify([e.code, e.relatedPartId ? [e.partId, e.relatedPartId].sort() : e.partId, e.relatedPartId ? null : e.message]); }
function newIssues(before, after){
  const base = clone(before); reconcileAssembly(base);
  const known = new Set(validateDesign(base).errors.map(issueKey));
  return validateDesign(after).errors.filter(e => !known.has(issueKey(e)));
}
/* 안내 문구: 겹침이면 어느 부품이 무엇과 겹치는지 */
function issueText(project, e, lead){ const part = (project.parts || []).find(q => q.id === e.partId), name = part ? (part.code ? TYPE[part.type] + ' ' + part.code : TYPE[part.type]) : '';
  return lead + (name && /collision/.test(e.code) ? name + ': ' : '') + e.message; }
function setBayWidth(p, i, wInner){
  setBayWidth.lastError = '';
  if(!registeredNumber(wInner) || Number(wInner) <= 0) return false;
  const next = clone(p); reconcileAssembly(next); const b = bays(next)[i]; if(!b) return false;
  const delta = Number(wInner) - b.w; if(!delta) return true;
  const detachedRight = next.parts.filter(x => x.type !== 'post' && !x.leftPostId && midX(x) >= b.x1);
  posts(next).filter(q => q.x >= b.x1).forEach(q => { q.x += delta; });
  detachedRight.forEach(q => { q.x += delta; }); reconcileAssembly(next);
  /* 다른 칸의 옛 오류는 막지 않고 새 오류만 막는다. 새 겹침이 원인이면 그 문구(상대 부품 이름 포함)를 알린다 */
  const added = newIssues(p, next);
  if(added.length){ const hit = added.find(e => e.code === 'collision' || e.code === 'post-collision'); setBayWidth.lastError = hit ? issueText(next, hit, '칸 폭을 바꿀 수 없습니다. ') : ''; return false; }
  p.parts = next.parts; return true;
}
function removeBay(p, i){
  reconcileAssembly(p);
  const b = bays(p)[i]; if(!b) return;
  const ps = posts(p), gone = new Set(inBay(p, b).map(x => x.id));
  const span = b.x1 - b.x0;
  if(ps.length <= 2){ ps.forEach(q => gone.add(q.id)); }
  else if(i === 0){ gone.add(b.a.id); }
  else {
    gone.add(b.b.id);
    p.parts.forEach(x => { if(!gone.has(x.id)){ if(x.type === 'post' ? x.x > b.x1 : midX(x) >= b.x1) x.x -= span; if(x.leftPostId === b.b.id) x.leftPostId = b.a.id; } });
  }
  p.parts = p.parts.filter(x => !gone.has(x.id)); reconcileAssembly(p);
}
/* 자동 배치: 누른 품목을 선택한 칸의 빈 자리에 놓는다 */
function autoPlace(p, item, bayIndex){
  let bs = bays(p);
  if(!bs.length){ if(!addBay(p, S.bayW)) return {err: '공간 폭이 좁아 칸을 만들 수 없습니다. 프로젝트 정보에서 공간 치수를 확인하세요.'}; bs = bays(p); bayIndex = 0; }
  const bay = bs[clamp(num(bayIndex, 0), 0, bs.length - 1)], used = inBay(p, bay), top = bay.top;
  const base = {x: bay.x, w: bay.w, code: item.code, catalogId: item.id, leftPostId: bay.a.id, rightPostId: bay.b.id, attachmentMode: 'span'};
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
/* 팔레트 임시 규칙(2026-12-16 마스터 판단 ④, 묶음 3분리는 사장 결정 후): Kitchen = 주방 캐비닛만, Walk-In & Wardrobe = 드레스룸 모듈 + 옷장.
   캐비닛은 품목의 쓰는 파트(areas)로 가르고, 파트 미지정 캐비닛은 두 팔레트에 모두 보인다 */
function paletteShows(it, p){
  if(catOf(p) === 'kitchen') return it.key === 'cabinet' && visibleForProject(it, p);
  return it.key !== 'cabinet' || visibleForProject(it, p);
}
const paletteRefusal = p => catOf(p) === 'kitchen' ? 'Kitchen 프로젝트에는 주방 캐비닛(하부장·상부장·키큰장)만 넣을 수 있습니다.' : '주방 캐비닛은 Kitchen 프로젝트에서 넣습니다. 이 프로젝트에는 드레스룸 모듈과 옷장만 넣을 수 있습니다.';
/* 캐비닛 자동 배치: 정면 벽에 붙여, 왼쪽 벽부터 다른 부품과 겹치지 않는 첫 자리에 놓는다(선택한 캐비닛이 있으면 그 오른쪽부터).
   상부장은 품목의 벽 걸이 높이(mountY), 나머지는 바닥. 자리가 없으면 {err} */
function placeCabinet(p, item, selectedId){
  const size = cabinetSize(item); if(!size) return {err: '캐비닛 품목의 폭·높이·깊이가 등록되지 않았습니다. Products에서 치수를 확인하세요.'};
  const part = newPart('cabinet', {code: item.code, catalogId: item.id}), W = num(p.room && p.room.w);
  if(part.y + size.h > num(p.room && p.room.h) + .5) return {err: '천장 높이가 부족합니다. 이 캐비닛은 ' + (part.y ? '바닥에서 아랫면 ' + fmt(part.y) + ' + 높이 ' + fmt(size.h) + ' = ' : '높이 ') + fmt(part.y + size.h) + 'mm가 필요한데 공간 높이는 ' + fmt(p.room && p.room.h) + 'mm입니다.'};
  const others = (p.parts || []).filter(q => q.id !== part.id), sel = others.find(q => q.id === selectedId && q.type === 'cabinet');
  const edges = [0].concat(others.map(q => q.type === 'post' ? num(q.x) + POST.w / 2 : num(q.x) + num(q.w))).filter(x => x >= 0).sort((a, b) => a - b);
  /* 하부장(바닥 캐비닛)을 선택한 채 상부장을 넣으면 그 하부장 위(같은 x, 품목의 벽 걸이 높이)에만 놓는다. 겹치거나 벽을 넘으면 거절(2026-12-16 마스터 판단 ⑦) */
  const above = sel && part.mount === 'wall' && sel.mount !== 'wall';
  const xs = above ? [num(sel.x)] : (sel ? [num(sel.x) + num(sel.w)] : []).concat(edges);
  for(const x of xs){
    if(x + size.w > W + .5) continue;
    const cand = clone(p); part.x = x; cand.parts.push(clone(part));
    if(!validateDesign(cand).errors.some(e => e.partId === part.id || e.relatedPartId === part.id)) return {part};
  }
  if(above) return {err: '선택한 하부장 위에 이 상부장(폭 ' + fmt(size.w) + 'mm)을 놓을 수 없습니다. 다른 부품과 겹치거나 오른쪽 벽을 넘습니다.'};
  return {err: '벽을 따라 이 캐비닛(폭 ' + fmt(size.w) + 'mm)을 놓을 빈 자리가 없습니다. ' + (posts(p).length ? '칸을 지우거나 공간 폭을 늘린 뒤 다시 놓으세요.' : '다른 캐비닛을 옮기거나 공간 폭을 늘린 뒤 다시 놓으세요.')};
}
/* 코드 입력: 'KH-SM40*2, KH-HB01@2' 같은 글을 품목·수량·칸으로 푼다 */
const normCode = s => String(s == null ? '' : s).toUpperCase().replace(/[\s\-_.·]/g, '');
function matchItems(q){
  const k = normCode(q), t = String(q || '').toLowerCase().replace(/\s+/g, ''); if(!k && !t) return [];
  const rank = it => { const c = normCode(it.code), n = String(it.name || '').toLowerCase().replace(/\s+/g, ''); return k && c === k ? 0 : (k && c.indexOf(k) === 0 ? 1 : (k && c.indexOf(k) > 0 ? 2 : (t && n.indexOf(t) >= 0 ? 3 : -1))); };
  return S.catalog.map((it, i) => [rank(it), i, it]).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
}
/* 검색은 문장부호를 생략해도 되지만 실행할 때는 등록된 코드 그대로 확인한다. */
const exactCode = s => String(s == null ? '' : s).trim().toUpperCase();
const exactCodeItems = code => { const key = exactCode(code); return key ? S.catalog.filter(it => exactCode(it.code) === key) : []; };
function parseToken(raw){
  const text = String(raw == null ? '' : raw).trim();
  let code = text, qty = 1, bay = null, qtySpecified = false, baySpecified = false;
  const result = (rows, why) => ({raw: text, code, item: !why && rows.length === 1 ? rows[0] : null, qty, bay, qtySpecified, baySpecified, why: why || ''});
  const choose = rows => rows.length > 1 ? '같은 코드가 ' + rows.length + '개 등록되어 있습니다. Products에서 중복 코드를 확인하세요.' : '';
  if(!text) return result([], '코드가 비어 있습니다.');
  let rows = exactCodeItems(text);
  /* *와 @가 들어 있는 실제 품목 코드도 전체가 일치하면 코드 자체로 우선한다. */
  if(rows.length) return result(rows, choose(rows));
  let suffix = null;
  for(let i = text.length - 1; i >= 0; i--){
    if(!/[*×@]/.test(text[i])) continue;
    const found = exactCodeItems(text.slice(0, i));
    if(found.length){ code = text.slice(0, i).trim(); rows = found; suffix = text.slice(i); break; }
  }
  if(suffix == null) return result([], '등록되지 않은 코드입니다. 검색 목록에서 정확한 코드를 확인하세요.');
  if(rows.length > 1) return result(rows, choose(rows));
  const m = suffix.match(/^\s*(?:[*×]\s*([^@*×]+))?(?:\s*@\s*([^@*×]+))?\s*$/);
  if(!m || (m[1] == null && m[2] == null)) return result([], '입력 형식을 확인하세요. 코드*수량@칸 순서로 각각 한 번만 적습니다.');
  if(m[1] != null){
    qtySpecified = true; const value = m[1].trim(); qty = Number(value);
    if(!/^\d+$/.test(value) || !Number.isSafeInteger(qty) || qty < 1 || qty > 20) return result([], '수량은 1~20 사이의 정수로 입력하세요.');
  }
  if(m[2] != null){
    baySpecified = true; const value = m[2].trim(); bay = Number(value);
    if(!/^\d+$/.test(value) || !Number.isSafeInteger(bay) || bay < 1) return result([], '칸 번호는 1 이상의 정수로 입력하세요.');
  }
  return result(rows);
}
function parseCodes(text){
  return String(text || '').split(/[,;\n]+/).map(chunk => chunk.trim()).filter(Boolean).map(parseToken);
}
/* 지금 치고 있는 마지막 코드(수량·칸 표시는 뺀다): 목록을 좁히는 데 쓴다 */
const lastCode = text => { const a = String(text || '').split(/[,;\n]/); return a[a.length - 1].replace(/\s*@\s*\d*\s*$/, '').replace(/(?:\s*[*×]\s*|\s+[xX]\s*)\d*\s*$/, '').replace(/\s*@\s*\d*\s*$/, '').trim(); };
function currentCatalogItem(item){
  if(!item) return {err: '등록된 품목을 선택하세요.'};
  const rows = item.id ? S.catalog.filter(it => it.id === item.id) : exactCodeItems(item.code);
  if(rows.length !== 1) return {err: rows.length ? '품목이 중복되어 있습니다. 정확한 품목을 다시 선택하세요.' : '선택한 품목이 카탈로그에 없습니다. 목록을 다시 확인하세요.'};
  const current = rows[0];
  if(typeof current.id !== 'string' || !current.id) return {err: '등록된 품목 ID가 없습니다. 카탈로그를 확인하세요.'};
  if(!exactCode(current.code) || exactCode(current.code) !== exactCode(item.code) || current.key !== item.key) return {err: '품목 코드나 종류가 변경되었습니다. 카탈로그에서 다시 선택하세요.'};
  return {item: current};
}
/* 기존의 다른 부품 오류는 보존하되 새 오류와 작업 대상의 오류는 허용하지 않는다. */
function catalogCandidateCheck(baseline, project, affectedIds){
  const before = validateDesign(baseline), checked = validateDesign(project), affected = new Set(affectedIds);
  project.parts.forEach(part => { if(affected.has(part.leftPostId) || affected.has(part.rightPostId)) affected.add(part.id); });
  const fingerprint = issueKey;
  const known = new Set(before.errors.map(fingerprint));
  const errors = checked.errors.filter(e => !known.has(fingerprint(e)) || affected.has(e.partId) || affected.has(e.relatedPartId));
  return {valid: !errors.length, errors, warnings: checked.warnings};
}
/* 후보만 돌려준다. 호출자는 성공한 project의 parts/acc를 한 번에 반영한다. */
function proposeCatalogPlacement(p, item, bayIndex, selectedId){
  const baseline = clone(p), project = clone(p), resolved = currentCatalogItem(item);
  const fail = (err, errors, warnings) => ({valid: false, project: clone(baseline), err, errors: errors || [], warnings: warnings || []});
  if(resolved.err) return fail(resolved.err);
  const it = resolved.item, priorIds = new Set(project.parts.map(part => part.id));
  /* 팔레트 임시 규칙(마스터 판단 ④)을 코드 입력에도: 이 프로젝트 팔레트에 없는 품목은 넣지 않는다 */
  if(!paletteShows(it, project)) return fail(paletteRefusal(project));
  /* 조명·부속 자체의 치수·재질·조합 조건을 선반 치수나 임의 형상으로 대신 검증하지 않는다.
     전용 조건 검토가 구현되기 전에는 출처만 기록된 경우 외의 개별 조건을 차단한다. */
  if(it.key === 'led' || it.key === 'acc'){
    const rules = it.constraints;
    if(rules != null && (typeof rules !== 'object' || Array.isArray(rules) || Object.keys(rules).some(key => key !== 'source')))
      return fail((it.key === 'led' ? '조명' : '부속') + ' 품목의 개별 제작 조건은 전용 검증이 필요합니다. 현재 배치 검토에서 지원하지 않아 추가하지 않았습니다.');
  }
  let part = null, selection = selectedId && project.parts.some(part => part.id === selectedId) ? selectedId : null, index = bayIndex == null ? 0 : bayIndex, acc = false;
  const validBay = () => Number.isSafeInteger(index) && index >= 0 && (bays(project).length ? index < bays(project).length : index === 0);
  if(it.key === 'post'){
    if(!addBay(project, S.bayW, it)) return fail(addBay.lastError || '칸을 추가할 수 없습니다. 공간과 포스트 제작 조건을 확인하세요.');
    selection = null; index = bays(project).length - 1;
  } else if(it.key === 'acc'){
    const row = project.acc.find(row => row.ref === it.id);
    if(row){ if(!registeredNumber(row.qty) || Number(row.qty) <= 0) return fail('기존 부속 수량을 확인하세요.'); row.qty = Number(row.qty) + 1; }
    else project.acc.push({ref: it.id, qty: 1});
    acc = true; index = bays(project).length && validBay() ? index : null;
  } else if(it.key === 'led'){
    part = project.parts.find(part => part.id === selectedId && part.type === 'shelf' && !part.led);
    if(!part){
      if(!validBay()) return fail('지정한 칸이 없습니다. 칸 번호를 확인하세요.');
      const bay = bays(project)[index];
      part = bay ? inBay(project, bay).filter(part => part.type === 'shelf' && !part.led).sort((a, b) => b.y - a.y)[0] : null;
    }
    if(!part) return fail('조명을 넣을 선반이 없습니다. 선반을 먼저 넣으세요.');
    part.led = true; part.ledCatalogId = it.id; part.ledCode = it.code; selection = part.id;
    const bay = bayOfPart(project, part); index = bay ? bay.i : null;
  } else if(it.key === 'cabinet'){
    /* 캐비닛은 칸·포스트 없이 벽을 따라 놓는다. 칸 선택은 그대로 둔다 */
    const placed = placeCabinet(project, it, selectedId);
    if(placed.err) return fail(placed.err);
    part = placed.part; project.parts.push(part); selection = part.id;
  } else {
    if(!['shelf-metal', 'shelf-wood', 'shelf-glass', 'hanger', 'drawer'].includes(it.key)) return fail('배치할 수 없는 품목 종류입니다.');
    if(!validBay()) return fail('지정한 칸이 없습니다. 칸 번호를 확인하세요.');
    const placed = autoPlace(project, it, index);
    if(placed.err) return fail(placed.err);
    part = placed.part; project.parts.push(part); selection = part.id;
    const bay = bayOfPart(project, part); index = bay ? bay.i : null;
  }
  const affected = project.parts.filter(part => !priorIds.has(part.id)).map(part => part.id);
  if(part) affected.push(part.id);
  const checked = catalogCandidateCheck(baseline, project, affected);
  if(!checked.valid) return fail(checked.errors[0].message, checked.errors, checked.warnings);
  return Object.assign({valid: true, project, selection, bayIndex: index}, part ? {part} : {}, acc ? {acc: true} : {}, checked);
}
/* 위치와 연결을 보존한 교체 후보를 검증한 뒤에만 원본 부품 목록을 바꾼다. */
function swapPart(p, part, it){
  const resolved = currentCatalogItem(it); if(resolved.err) return {err: resolved.err}; it = resolved.item;
  const index = p.parts.findIndex(q => part && q.id === part.id);
  if(index < 0) return {err: '바꿀 부품이 없습니다. 부품을 다시 선택하세요.'};
  const baseline = clone(p), project = clone(p), old = project.parts[index], k = String(it.key);
  if(!paletteShows(it, p)) return {err: paletteRefusal(p)};
  if(k === 'acc' || k === 'led') return {err: '부속과 조명은 바꾸기가 아니라 넣기로 추가합니다.'};
  if(!['post', 'shelf-metal', 'shelf-wood', 'shelf-glass', 'hanger', 'drawer', 'cabinet'].includes(k)) return {err: '바꿀 수 없는 품목 종류입니다.'};
  if((old.type === 'cabinet') !== (k === 'cabinet')) return {err: old.type === 'cabinet' ? '캐비닛은 캐비닛 품목으로만 바꿀 수 있습니다.' : '캐비닛 품목으로는 바꿀 수 없습니다. 넣기로 추가하세요.'};
  if((old.type === 'post') !== (k === 'post')) return {err: old.type === 'post' ? '포스트는 포스트 품목으로만 바꿀 수 있습니다.' : '포스트 품목으로는 바꿀 수 없습니다. 칸 추가를 쓰세요.'};
  const type = k.indexOf('shelf') === 0 ? 'shelf' : k, d = num(it.dim);
  let q = type === old.type ? old : newPart(type, {id: old.id, x: old.x, y: old.y, w: old.w, finish: old.finish, ral: old.ral, ralCode: old.ralCode, code: it.code, catalogId: it.id});
  if(type === 'shelf'){ q.mat = k.split('-')[1]; if(d) q.d = d; }
  if(type === 'hanger' && d) q.z = d;
  if(type === 'drawer' && d) q.h = d;
  if(type === 'cabinet'){
    /* 왼쪽 벽에서의 위치는 그대로, 치수·설치 높이·경첩은 새 품목 규격으로(경첩 방향은 가능하면 유지) */
    const size = cabinetSize(it); if(!size) return {err: '캐비닛 품목의 폭·높이·깊이가 등록되지 않았습니다. Products에서 치수를 확인하세요.'};
    const fresh = newPart('cabinet', {code: it.code, catalogId: it.id});
    Object.assign(q, {w: size.w, h: size.h, d: size.d, mount: fresh.mount, y: fresh.mount === old.mount ? old.y : fresh.y});
    if(it.hinged) q.hand = HAND[old.hand] ? old.hand : 'L'; else delete q.hand;
  }
  ['leftPostId', 'rightPostId', 'attachmentMode', 'attachmentReview'].forEach(key => { if(old[key] !== undefined) q[key] = old[key]; });
  q.code = it.code; q.catalogId = it.id; q.model = modelSnapshot(it); q.brand = it.brand || ''; q.modelName = it.modelName || it.line || ''; q.catalogSource = it.source || '';
  project.parts[index] = q;
  const checked = catalogCandidateCheck(baseline, project, [q.id]);
  if(!checked.valid) return {err: checked.errors[0].message, errors: checked.errors, warnings: checked.warnings};
  p.parts = project.parts; return {part: q, errors: [], warnings: checked.warnings};
}
/* 공간 폭에 맞춰 칸을 나누고 기본 구성을 채운다 */
function autoLayout(p, bayW){ return withFinishSource(p, () => autoLayoutParts(p, bayW)); }
function autoLayoutParts(p, bayW){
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
  const bs = bays(p); p.parts.forEach(part => { const it = catFind(keyOf(part), part.code); if(it){ part.catalogId = it.id; part.model = modelSnapshot(it); part.brand = it.brand || ''; part.modelName = it.modelName || it.line || ''; part.catalogSource = it.source || ''; } if(part.type !== 'post'){ const b = bs.find(b => Math.abs(b.x - part.x) < .5); if(b) attachToBay(part, b); } });
}
function blankProject(o){
  return Object.assign({id: rid('p'), kind: 'project', v: 1, name: '', manager: '', cat: S.pcat, seg: S.seg, line: S.pcat === 'kitchen' ? '' : 'PAAVO', wall: 'white',
    room: {w: 3200, d: 2000, h: 2400, left: true, right: true, base: 80, plan: null}, memo: '', photos: [], parts: [], acc: [],
    render: {kelvin: 3000, bright: 100, edges: false, cams: []}, defaults: Object.assign({}, FIN_DEFAULT), thumb: '', total: 0, count: 0, createdAt: Date.now(), updatedAt: Date.now()}, o);
}
function makeExample(){
  const p = blankProject({id: 'example', example: true, name: '예시 구성', manager: '', cat: 'wardrobe', line: 'PAAVO+LASDUN'});
  /* 공간 폭 3240: 칸 피치가 940(포스트 40 + 안쪽 900)으로 떨어져 고정 규격 예시 모델(서랍·금속 선반 폭 900)이 그대로 3D로 보인다. 3200이면 안쪽 890 */
  p.room.w = 3240; autoLayout(p, 900); p.acc = [{ref: 'kh-ac01', qty: 1}];
  return p;
}
function stats(list){
  const n = list.length; if(!n) return null;
  const sum = {post: 0, shelf: 0, hanger: 0, drawer: 0, led: 0};
  list.forEach(p => (p.parts || []).forEach(x => { sum[x.type] = (sum[x.type] || 0) + 1; if(x.type === 'shelf' && x.led) sum.led += lightingLength(x) / 1000; }));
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
  mode: 'pending', db: null, user: null, uid: null, dl: null, off: [], hooks: {}, protectedImages: new Set(),
  emit(n){ if(this.hooks[n]) this.hooks[n](); },
  async init(){
    /* 외부 사이트로 열렸으면 아이디·비밀번호 로그인부터 한다(c_site.js) */
    if(window.KLANT_FIREBASE){ Site.start(window.KLANT_FIREBASE); return; } /* 서버 설정이 있는 배포본은 SDK 오류 때 로컬 관리자 모드로 내려가지 않는다 */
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
    const m = LS.get('klant.projects.v1', {}); this.useProjects(Object.keys(m).map(k => m[k]));
    this.useCatalogRows(LS.get('klant.catalog.v1', [])); this.useLibrary(LS.get('klant.library.v1', [])); S.plugDb = LS.get('klant.plugins.v1', null);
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
        this.useProjects(s.docs.map(d => Object.assign({id: d.id}, d.data())).filter(x => x && x.kind === 'project').map(clone)); /* 받은 문서는 고정되어 있어 사본으로 다룬다 */
        this.emit('projects');
      }, () => { done(); if(this.db === db) this.emit('fail'); }));
      this.off.push(db.collection('parts').onSnapshot(s => {
        this.useCatalogRows(s.docs.map(d => Object.assign({}, d.data(), {id: d.id}))); S.catFresh = fresh(s); this.emit('catalog');
      }, () => {}));
      this.off.push(db.collection('library').onSnapshot(s => {
        this.useLibrary(s.docs.map(d => Object.assign({}, d.data(), {id: d.id}))); this.emit('library');
      }, () => {}));
      /* Plug-in 목록은 관리자만 읽을 수 있다(서버 규칙도 같다) */
      if(admin) this.off.push(db.collection('plugins').onSnapshot(s => { const d = s.docs.find(x => x.id === 'list'); S.plugDb = d ? d.data() : null; this.emit('plugins'); }, () => {}));
    }catch(e){ done(); if(this.db === db) this.emit('fail'); }
  },
  /* 로그아웃: 받아 둔 내용을 모두 비운다(같은 기기를 다음 사람이 쓸 수 있다) */
  leave(){
    if(typeof closeDlg==='function')closeDlg();
    if(typeof HISTORY!=='undefined')clearTimeout(HISTORY.timer);
    this.off.forEach(f => { try{ f(); }catch(e){} }); this.off = []; this.db = null; this.user = null; this.uid = null; this.mode = 'pending';
    this.protectedImages.clear(); S.projects = []; S.trashProjects = []; S.catalogDb = []; S.catalogInitialized = false; S.library = []; S.libCats = LIB_CATS; S.plugDb = null; S.admin = false; S.role = null; S.cur = null; S.dirty = false; S.pSel = null; IMG.clear();
    this.emit('catalog'); this.emit('projects'); this.emit('library');
  },
  mine(){ return this.db.collection('data/users/' + this.uid); },
  imgs(){ return this.db.collection('data/users/' + this.uid + '/lists/images'); },
  /* 프로젝트 ID와 소유자는 저장·복원·임시 저장 모두 같은 범위로 검사한다. */
  projectId(p){ const id = typeof p === 'string' ? p : p && p.id; if(typeof id !== 'string' || !id || id.length > 180 || /[\/]/.test(id)) throw {code: 'invalid-project'}; return id; },
  ownerKey(){ if(this.mode === 'account'){ if(!this.uid) throw {code: 'permission-denied'}; return this.uid; } if(this.mode === 'local') return 'local'; throw {code: 'permission-denied'}; },
  pinProject(p){ const walk = v => { if(typeof v === 'string'){ if(v.length < 200) this.protectedImages.add(v); } else if(Array.isArray(v)) v.forEach(walk); else if(v && typeof v === 'object') Object.values(v).forEach(walk); }; walk(p); },
  useProjects(rows){
    rows.forEach(p => this.pinProject(p));
    S.projects = rows.filter(p => !p.deletedAt);
    S.trashProjects = rows.filter(p => !!p.deletedAt);
  },
  async getProject(id, ownerUid){
    id = this.projectId(id); const owner = ownerUid || this.ownerKey();
    if(owner !== this.ownerKey() && !S.admin) throw {code: 'permission-denied'};
    if(this.mode === 'account'){ const snap = await this.db.collection('data/users/' + owner).doc(id).get(); return snap.exists ? Object.assign({id, ownerUid: owner}, clone(snap.data())) : null; }
    return clone(LS.get('klant.projects.v1', {})[id] || null);
  },
  async listProjects(ownerUid, options){
    const owner = ownerUid || this.ownerKey(), includeDeleted = !!(options && options.includeDeleted);
    if(owner !== this.ownerKey() && !S.admin) throw {code: 'permission-denied'};
    let rows;
    if(this.mode === 'account'){ const snap = await this.db.collection('data/users/' + owner).get(); rows = snap.docs.map(d => Object.assign({id: d.id}, clone(d.data()), {ownerUid: owner})).filter(p => p.kind === 'project'); }
    else rows = Object.values(LS.get('klant.projects.v1', {}));
    return rows.filter(p => includeDeleted || !p.deletedAt);
  },
  /* 관리자 취합은 명시적으로 요청할 때만. 다른 사람의 설계는 이 API에서 읽기만 한다. */
  async listAdminProjects(options){
    if(!S.admin || this.mode !== 'account') throw {code: 'permission-denied'};
    const users = await this.db.collection('users').get(), out = [];
    for(const u of users.docs){ const profile = u.data() || {}; const rows = await this.listProjects(u.id, options); rows.forEach(p => out.push(Object.assign(p, {ownerName: profile.name || profile.loginId || u.id}))); }
    return out;
  },
  versionSnapshot(p){
    const copy = clone(p); delete copy.versions; delete copy.thumb; delete copy.example; delete copy.proposals; delete copy.requests;
    return copy;
  },
  projectBody(p, previous, expectedRevision){
    const revision = previous ? num(previous.revision, 0) : 0;
    if(revision !== expectedRevision) throw {code: 'conflict', remote: previous ? clone(previous) : null};
    const body = clone(p); body.id = this.projectId(body); body.kind = 'project'; body.ownerUid = this.ownerKey(); delete body.example;
    body.revision = revision + 1; body.updatedAt = Date.now();
    const versions = previous && Array.isArray(previous.versions) ? clone(previous.versions) : [];
    if(previous) versions.push({revision, savedAt: previous.updatedAt || 0, snapshot: this.versionSnapshot(previous)});
    body.versions = versions.slice(-8);
    /* Firestore 한 문서 한도를 넘으면 기존 저장을 덮지 않고 명확히 실패한다. */
    const encoded = JSON.stringify(body), bytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(encoded).byteLength : unescape(encodeURIComponent(encoded)).length;
    if(bytes > 850 * 1024) throw {code: 'project-too-large'};
    this.pinProject(body); return body;
  },
  async saveProject(p, options){
    const owner = this.ownerKey(), id = this.projectId(p);
    if(p.ownerUid && p.ownerUid !== owner) throw {code: 'permission-denied'};
    const expectedRevision = options && options.expectedRevision != null ? Number(options.expectedRevision) : num(p.revision, 0);
    if(!Number.isInteger(expectedRevision) || expectedRevision < 0) throw {code: 'invalid-project'};
    if(this.mode === 'account'){
      if(typeof this.db.runTransaction !== 'function') throw {code: 'atomic-unavailable'};
      const db=this.db,ref = this.mine().doc(id);
      return db.runTransaction(async tx => {
        const snap = await tx.get(ref), previous = snap.exists ? snap.data() : null;
        if(this.mode!=='account'||this.db!==db||this.ownerKey()!==owner)throw {code:'session-changed'};
        const body = this.projectBody(p, previous, expectedRevision); tx.set(ref, body); return clone(body);
      });
    }
    const write = () => {
      if(this.mode!=='local'||this.ownerKey()!==owner)throw {code:'session-changed'};
      const m = LS.get('klant.projects.v1', {}), body = this.projectBody(p, m[id] || null, expectedRevision); m[id] = body;
      if(!LS.set('klant.projects.v1', m)) throw {code: 'quota_exceeded'};
      this.useProjects(Object.values(m)); this.emit('projects'); return clone(body);
    };
    /* Web Locks는 같은 브라우저의 두 탭 저장을 직렬화한다. 이전 브라우저도 revision을 확인한다. */
    if(typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') return navigator.locks.request('klant-projects-' + owner, write);
    return write();
  },
  draftKey(id){ return 'klant.draft.v2.' + encodeURIComponent(this.ownerKey()) + '.' + encodeURIComponent(this.projectId(id)); },
  saveDraft(p){ const snapshot = clone(p); delete snapshot.versions; delete snapshot.thumb; if(typeof RenderStudio !== 'undefined' && RenderStudio.stripPending) RenderStudio.stripPending(snapshot);   /* 아직 안 올라간 Render 첨부는 임시 저장본에 넣지 않는다(복원하면 이미지가 없음) */ return LS.set(this.draftKey(p), {projectId: p.id, ownerUid: this.ownerKey(), baseRevision: num(p.revision, 0), changedAt: Date.now(), snapshot}); },
  loadDraft(id){ const row = LS.get(this.draftKey(id), null); return row && row.ownerUid === this.ownerKey() ? row : null; },
  clearDraft(id){ try{ localStorage.removeItem(this.draftKey(id)); return true; }catch(e){ return false; } },
  async listVersions(id){ const p = await this.getProject(id); return p && Array.isArray(p.versions) ? clone(p.versions) : []; },
  async restoreVersion(id, revision, expectedRevision){
    const current = await this.getProject(id); if(!current) throw {code: 'not-found'};
    const old = (current.versions || []).find(v => v.revision === revision); if(!old || !old.snapshot) throw {code: 'not-found'};
    const body = Object.assign(clone(old.snapshot), {id, ownerUid: this.ownerKey(), revision: current.revision, restoredFrom: revision, proposals: current.proposals || [], requests: current.requests || []});
    return this.saveProject(body, {expectedRevision: expectedRevision == null ? current.revision : expectedRevision});
  },
  /* 삭제는 휴지통으로 이동한다. 첨부 이미지는 복원·이전 저장본에서 계속 사용하므로 지우지 않는다. */
  async deleteProject(p){
    const current = await this.getProject(this.projectId(p)); if(!current) throw {code: 'not-found'};
    const expected = p.revision == null ? num(current.revision, 0) : num(p.revision, 0);
    const body = Object.assign(clone(current), {deletedAt: Date.now()});
    const saved = await this.saveProject(body, {expectedRevision: expected}); this.clearDraft(p.id); return saved;
  },
  async restoreProject(p){
    const current = await this.getProject(this.projectId(p)); if(!current) throw {code: 'not-found'};
    const body = clone(current); delete body.deletedAt;
    return this.saveProject(body, {expectedRevision: p.revision == null ? num(current.revision, 0) : num(p.revision, 0)});
  },
  async putImage(dataUrl){ const id = rid('i'); await this.keepImage(id, dataUrl); return id; },
  /* 번호를 미리 정해 둔 이미지를 올린다(도면에서 만든 그림은 프로젝트를 저장할 때 올린다) */
  async keepImage(id, dataUrl){
    IMG.set(id, dataUrl);
    if(this.mode === 'account') await this.imgs().doc(id).set({kind: 'image', dataUrl, at: Date.now()});
    else { const im = LS.get('klant.images.v1', {}); im[id] = dataUrl; if(!LS.set('klant.images.v1', im)) throw {code: 'quota_exceeded'}; }
  },
  async getImage(id, ownerUid){
    if(!id) return null;
    const owner = ownerUid || (this.mode === 'account' && S.cur && S.cur.ownerUid) || this.uid;
    if(this.mode === 'account' && owner !== this.uid && !S.admin) return null;
    const key = this.mode === 'account' && owner !== this.uid ? owner + '::' + id : id;
    if(IMG.has(key)) return IMG.get(key);
    let u = null;
    try{
      if(this.mode === 'account'){ const s = await this.db.collection('data/users/' + owner + '/lists/images').doc(id).get(); u = s.exists ? (s.data() || {}).dataUrl || null : null; }
      else u = (LS.get('klant.images.v1', {}))[id] || null;
    }catch(e){ u = null; }
    if(u) IMG.set(key, u);
    return u;
  },
  /* 이미지 문서가 있는지: true(있음) · false(문서가 확실히 없음) · null(읽기 오류·권한 등으로 모름). getImage와 달리 오류를 "없음"으로 삼키지 않는다(Render 첨부 정리용) */
  async imageExists(id, ownerUid){
    if(!id) return false;
    const owner = ownerUid || (this.mode === 'account' && S.cur && S.cur.ownerUid) || this.uid;
    if(this.mode === 'account' && owner !== this.uid && !S.admin) return null;
    const key = this.mode === 'account' && owner !== this.uid ? owner + '::' + id : id;
    if(IMG.has(key)) return true;
    try{
      if(this.mode === 'account'){ const s = await this.db.collection('data/users/' + owner + '/lists/images').doc(id).get(); return s.exists ? true : false; }
      const raw = localStorage.getItem('klant.images.v1'); if(raw == null) return false; const im = JSON.parse(raw); return !!(im && im[id]);
    }catch(e){ return null; }
  },
  dropImage(id){
    /* 저장 이력·제안·휴지통에서 참조하는 원본은 보존한다. */
    const known = [].concat(S.projects || [], S.trashProjects || [], S.cur ? [S.cur] : []);
    if(this.protectedImages.has(id) || known.some(p => JSON.stringify(p).includes(JSON.stringify(id)))) return;
    IMG.delete(id);
    if(this.mode === 'account') this.imgs().doc(id).delete().catch(() => {});
    else { const im = LS.get('klant.images.v1', {}); delete im[id]; LS.set('klant.images.v1', im); }
  },
  /* _meta는 품목이 아니다. 최초 관리 이후 빈 카탈로그도 모든 계정에서 빈 상태로 유지한다. */
  useCatalogRows(rows){
    rows = Array.isArray(rows) ? rows : [];
    const meta = rows.find(row => row && row.id === '_meta');
    S.catalogDb = rows.filter(row => row && row.id !== '_meta');
    S.catalogInitialized = !!(meta && meta.initialized === true) || S.catalogDb.length > 0;
  },
  async writeCatalogItem(body, deletedId){
    if(!S.admin) throw {code: 'permission-denied'};
    const id = body ? body.id : deletedId;
    if(typeof id !== 'string' || !id || id === '_meta' || /[\/]/.test(id)) throw {code: 'invalid_argument'};
    const meta = {id: '_meta', kind: 'catalog-meta', initialized: true, schema: 1, updatedAt: Date.now()};
    if(this.mode === 'account'){
      const collection = this.db.collection('parts'), marker = collection.doc('_meta'), ref = collection.doc(id);
      /* Firebase에서는 메타와 변경을 한 번에 반영한다. 다른 저장소는 메타 저장 성공 후에만 품목을 변경한다. */
      if(typeof this.db.batch === 'function'){
        const batch = this.db.batch(); batch.set(marker, meta); if(body) batch.set(ref, body); else batch.delete(ref); await batch.commit();
      } else {
        await marker.set(meta); if(body) await ref.set(body); else await ref.delete();
      }
      return;
    }
    const list = clone(S.catalogDb || []).filter(row => row.id !== id && row.id !== '_meta');
    if(body) list.push(body);
    /* 기존 배열 안에 메타를 함께 보관하여 목록·초기화 여부가 한 localStorage 쓰기로 저장된다. */
    if(!LS.set('klant.catalog.v1', [meta].concat(list))) throw {code: 'quota_exceeded'};
    this.useCatalogRows([meta].concat(list)); this.emit('catalog');
  },
  /* 실제로 저장한 품목만 등록한다. 화면용 예시를 전체 복제하거나 자동으로 되살리지 않는다. */
  async saveItem(item){
    const body = clone(item); /* sample 값은 받은 그대로 저장한다. 예시를 실제 제품으로 바꾸는 명시적 전환은 사양 창의 '제품 저장'(catalogueSpecs)뿐이다. */
    return this.writeCatalogItem(body);
  },
  async deleteItem(id){ return this.writeCatalogItem(null, id); },
  /* GLB 원본은 공유 자료의 조각 저장소에 한 번만 보관한다. 프로젝트에는 modelRef만 저장한다. */
  async putModel(descriptor){
    if(!S.admin) throw {code: 'permission-denied'};
    const body = clone(descriptor), raw = body.data || body.dataUrl;
    if(body.format !== 'glb' || typeof raw !== 'string' || !/^data:(model\/gltf-binary|application\/octet-stream);base64,/.test(raw)) throw {code: 'invalid-model'};
    const json = JSON.stringify(body);
    if(json.length > 8 * 1024 * 1024) throw {code: 'model-too-large'};
    const id = rid('model_'), row = {id, kind: 'model', name: String(body.name || 'GLB 모델').slice(0, 100), at: Date.now(), format: 'glb', modelEncoding: 'json'};
    /* saveLib는 base64 문자열에 국한되지 않고 UTF-8 JSON 문자열도 그대로 나눠 저장한다. */
    await this.saveLib(row, json); return id;
  },
  async getModel(id){
    id = this.projectId(id);
    let row;
    if(this.mode === 'account'){ const snap = await this.db.collection('library').doc(id).get(); row = snap.exists ? Object.assign({id}, snap.data()) : null; }
    else row = LS.get('klant.library.v1', []).find(x => x.id === id);
    if(!row || row.kind !== 'model') throw {code: 'not-found'};
    const text = await this.libData(row); let body;
    try{ body = JSON.parse(text); }catch(e){ throw {code: 'invalid-model'}; }
    if(body.format !== 'glb' || typeof (body.data || body.dataUrl) !== 'string') throw {code: 'invalid-model'};
    return body;
  },
  /* 자료실: 목록에 보이는 정보(library/<id>)와 내용 조각(library/<id>/chunks/<번호>)을 따로 둔다.
     목록을 열 때는 작은 미리보기만 받고, 원본은 누를 때 받는다. 분류와 그 안의 폴더 이름은 library/_cats 문서에 있다 */
  useLibrary(rows){
    const c = rows.find(x => x.id === '_cats'), named = x => x && x.id && typeof x.name === 'string' && x.name.trim(), tidy = x => ({id: String(x.id), name: x.name.trim().slice(0, 30)});
    const list = c && Array.isArray(c.list) ? c.list.filter(named).map(x => Object.assign(tidy(x), {folders: Array.isArray(x.folders) ? x.folders.filter(named).map(tidy) : []})) : [];
    S.libCats = list.length ? list : LIB_CATS; S.library = rows.filter(x => x.id !== '_cats' && x.kind !== 'model');
  },
  libChunks(id){ return this.db.collection('library/' + id + '/chunks'); },
  /* Plug-in 목록(관리자만): 서버에서는 plugins/list 문서 하나에 둔다. 저장된 내용을 돌려준다 */
  async savePlugs(body){
    const o = Object.assign({}, body, {at: Date.now()});
    if(this.mode === 'account'){ await this.db.collection('plugins').doc('list').set(o); return S.plugDb; }
    if(!LS.set('klant.plugins.v1', o)) throw {code: 'quota_exceeded'};
    S.plugDb = o; return o;
  },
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
      const size = row.kind === 'model' ? 600000 : (Site.on ? 900000 : 180000), n = Math.max(1, Math.ceil(b64.length / size)), ref = this.libChunks(row.id);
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
  const rows = S.catalogDb || [], meta = rows.find(x => x && x.id === '_meta');
  const db = rows.filter(x => x && x.id !== '_meta');
  if(meta && meta.initialized === true) S.catalogInitialized = true;
  const ord = Object.keys(KEYS), rank = x => { const i = ord.indexOf(x.key); return i < 0 ? 99 : i; };
  if(S.catalogInitialized || db.length){ S.catalog = db.slice().sort((a, b) => rank(a) - rank(b) || String(a.code).localeCompare(String(b.code))); S.catSample = db.some(x => x.sample); }
  else { S.catalog = SAMPLE_CATALOG; S.catSample = true; }
}
function saveError(e){
  const c = e && e.code;
  if(c==='session-changed')return '로그인 계정이 변경되어 저장을 중단했습니다. 원래 계정에서 프로젝트를 다시 열어 주세요.';
  if(c==='project-too-large')return '프로젝트 저장 크기를 초과했습니다. 제안 이력을 별도 파일로 보관한 뒤 정리해 주세요.';
  if(c==='atomic-unavailable')return '현재 저장소는 동시 저장 검증을 지원하지 않습니다. 계정 저장소 연결을 확인하세요.';
  if(c==='conflict')return '다른 탭 또는 기기에서 먼저 저장했습니다. 최신 저장본을 확인하세요.';
  if(c === 'model-too-large') return '3D 모델이 저장 한도를 넘었습니다. 텍스처와 메시를 최적화한 5MB 이하 GLB로 다시 시도하세요.';
  if(c === 'invalid-model') return 'GLB 모델 형식이나 저장 데이터가 올바르지 않습니다.';
  if(c === 'conflict') return '다른 탭에서 먼저 저장했습니다. 현재 변경은 임시 저장에 남아 있습니다. 최신 저장본을 열거나 별도 사본으로 저장하세요.';
  if(c === 'atomic-unavailable') return '이 저장소는 동시 저장 충돌 검사를 지원하지 않습니다. 백업 파일로 보관한 뒤 관리자에게 문의하세요.';
  if(c === 'project-too-large') return '프로젝트와 저장 이력이 문서 한도를 넘었습니다. 원본 이미지 크기를 줄인 사본을 저장하거나 관리자에게 문의하세요.';
  if(c === 'quota_exceeded') return '저장 공간이 가득 찼습니다. 쓰지 않는 프로젝트나 이미지를 지운 뒤 다시 저장하세요.';
  if(c === 'invalid_argument') return '이 계정에는 저장 권한이 없습니다. 링크 소유자에게 기여자 이상 권한을 요청하세요.';
  if(c === 'permission-denied') return '이 계정에는 이 작업을 할 권한이 없습니다. 관리자에게 문의하세요.';
  if(c === 'resource-exhausted') return '오늘 쓸 수 있는 서버 사용량을 넘었습니다. 내일 다시 시도하거나 관리자에게 알려 주세요.';
  return '저장하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도하세요.';
}

