/* ───────── Render 무대(#stageStudio: 캡처 원본 · 부위 선택 · 영역 도구 · 브라우저 보정 · 내보내기/불러오기 · 프로젝트 첨부) — KS.studio ─────────
   개발2팀 B 담당. 연결점(c_ui.js): window.KS — KS.onStage(name) 알림(무대가 바뀔 때마다), KS.setStage(name), KS.lastCapture.
   capture = {beauty: dataURL(PNG), id: dataURL(같은 크기, 배경 #000000, 1색 = 1부위), map: {schema:'klant-idmap/1', width, height, background, entries:[{hex, id, kind, name}]},
              cam: V.cameraSnapshot(), meta: {projectId, projectName, capturedAt(ISO), camera, size:[w,h], sceneHash}}
   1단계: 유료 AI 호출 없음("AI 수정" 탭은 안내만). 보정은 c_adjust.js(KS.adjust) 엔진이 미리보기(≤1100px)와 Save PNG(원본 크기)를 같은 수식으로 만든다.
   마스크 2장(보호 = 검정 45% + 흰 1px 테두리, 수정 = --danger 40%)은 이미지 해상도 캔버스. 겹치면 보호 우선. 보호 픽셀은 보정에서도 원본을 유지한다.
   프로젝트 첨부는 축소본(긴 변 1600px, WebP/JPEG ≤ 0.7MB)만 S.cur.renders 에 참조를 두고, 이미지는 프로젝트를 저장할 때 Store.keepImage 로 올린다(flushPending). 제안서(proposal)에는 넣지 않는다(사장 결정 전).
   앞부분(순수 로직)은 DOM 없이 node 시험(tests/render-studio.test.js)으로 검증하고, 뒷부분이 화면이다. 전역은 RenderStudio 와 window.KS.studio 만 만든다. */
const RenderStudio = (() => {
'use strict';
const MAX_UNDO = 6, PREVIEW_MAX = 1100, IMPORT_MAX = 12 * 1024 * 1024, ATTACH_SIDE = 1600, ATTACH_MAX = 700 * 1024, FEATHER = 3, ALIGN = 16, MAX_CAPS = 4, MAX_CAPS_TOUCH = 2, DISP_LRU = 8;
const AI_BADGE = 'AI 실사화 · 실제 제품과 다를 수 있음';
/* 미리보기판 시연(c_ai.js 가짜 제공자) 결과에는 배지·각인에 시연 표시를 더한다 */
const AI_DEMO_MARK = ' · 시연(실제 AI 아님)';
const badgeText = ai => AI_BADGE + (ai && ai.demo ? AI_DEMO_MARK : '');
const EXPORT_NOTE = withId => (withId ? '원본·부위 ID·마스크 PNG와 cam.json 4개' : '원본·마스크 PNG와 cam.json 3개(부위 ID 없음)') + ' 파일을 내려받습니다. 마스크는 수정 영역만 투명(알파 0), 보호·비선택은 불투명입니다. 브라우저가 여러 파일 다운로드 허용을 물을 수 있습니다.';
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const hexOf = (r, g, b) => '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
/* ── 순수 로직(DOM 없음) ── */
/* 점-점 다각형 상태기계. pts 는 이미지 픽셀 좌표. 첫 점 클릭·Enter·더블클릭으로 닫기, Esc 취소, Backspace 마지막 점 삭제, 점 끌어 수정 */
const Poly = {
  create: () => ({pts: [], closed: false, drag: -1}),
  hit(p, x, y, tol){ let best = -1, bd = tol * tol; p.pts.forEach((q, i) => { const d = (q[0] - x) * (q[0] - x) + (q[1] - y) * (q[1] - y); if(d <= bd){ bd = d; best = i; } }); return best; },
  click(p, x, y, tol){
    if(p.closed) return 'ignored';
    if(p.pts.length >= 3 && dist(p.pts[0], [x, y]) <= tol){ p.closed = true; return 'closed'; }
    if(p.pts.length && dist(p.pts[p.pts.length - 1], [x, y]) < 1) return 'ignored';
    p.pts.push([x, y]); return 'added';
  },
  enter(p){ if(p.closed || p.pts.length < 3) return false; p.closed = true; return true; },
  dblclick(p, x, y, tol){ if(p.closed) return false; if(p.pts.length >= 2 && dist(p.pts[p.pts.length - 1], p.pts[p.pts.length - 2]) <= tol) p.pts.pop(); return Poly.enter(p); },
  escape(p){ p.pts = []; p.closed = false; p.drag = -1; return p; },
  backspace(p){ if(p.closed || !p.pts.length) return false; p.pts.pop(); return true; },
  dragStart(p, x, y, tol){ p.drag = p.closed ? -1 : Poly.hit(p, x, y, tol); return p.drag; },
  dragMove(p, x, y){ if(p.drag < 0) return false; p.pts[p.drag] = [x, y]; return true; },
  dragEnd(p){ const was = p.drag >= 0; p.drag = -1; return was; }
};
/* 내보내기 마스크(README 규칙): 수정 영역(보호 아님) = 알파 0(투명), 그 밖(보호·비선택) = 255. 16px 정렬은 오른쪽·아래 여백(w%16, h%16)을 보호로 둔다. 덮임 128 이상을 '칠해짐'으로 본다 */
const alignPad = (w, h) => [w % ALIGN, h % ALIGN];
function exportMaskAlpha(edit, protect, w, h){
  const out = new Uint8Array(w * h).fill(255); if(!edit) return out;
  const pad = alignPad(w, h), xEnd = w - pad[0], yEnd = h - pad[1];
  for(let y = 0; y < yEnd; y++) for(let x = 0; x < xEnd; x++){ const i = y * w + x; if(edit[i] >= 128 && !(protect && protect[i] >= 128)) out[i] = 0; }
  return out;
}
/* 보정 범위(0~255): 전체 = 보호 밖, 선택 = (부위 ∪ 수정 영역) − 보호. 아무 마스크도 없으면 null(마스크 없음 = 빠른 길) */
function scopeMaskU8(scope, parts, edit, protect, n){
  const hasSel = !!(parts || edit);
  if(scope === 'sel' && !hasSel) scope = 'all';
  if(scope !== 'sel' && !protect) return null;
  const out = new Uint8Array(n);
  for(let i = 0; i < n; i++){
    let v = scope === 'sel' ? Math.max(parts ? parts[i] : 0, edit ? edit[i] : 0) : 255;
    if(protect) v = Math.min(v, 255 - protect[i]);
    out[i] = v;
  }
  return out;
}
/* 실제 보정에 쓰는 범위: 수정·보호 마스크를 ≥128 이진으로 바꾼 뒤, 페더(경계 r px)는 (부위 ∪ 수정) 선택에만 걸고, 그 뒤 보호를 다시 뺀다.
   보호 ≥128(내보내기와 같은 기준)은 0 → 보호 픽셀은 절대 바뀌지 않는다. 선택 바깥 r px는 부드럽게 섞인다(안내문에 명시) */
/* 경계 규칙 하나(내보내기와 같음): 마스크 알파 ≥ 128 = 칠해짐, 그 아래 = 안 칠해짐. 보정 범위·% 표시·내보내기가 모두 이 규칙을 쓴다(겹침 표시만 원래 알파로 부드럽게 그림) */
const ON = 128, binMask = u8 => u8 ? Uint8Array.from(u8, v => v >= ON ? 255 : 0) : null, onCount = u8 => { let c = 0; if(u8) for(let i = 0; i < u8.length; i++) if(u8[i] >= ON) c++; return c; };
function scopeMaskFeathered(scope, parts, edit, protect, w, h, r, feather){
  edit = binMask(edit); protect = binMask(protect);   /* ≥128 이진 → 선택에만 페더 → 보호 빼기 */
  const n = w * h, sel = scope === 'sel' && (parts || edit) ? scopeMaskU8('sel', parts, edit, null, n) : null;
  if(!sel && !protect) return null;
  const out = sel ? (r > 0 && typeof feather === 'function' ? feather(sel, w, h, r) : sel) : new Uint8Array(n).fill(255);
  if(protect) for(let i = 0; i < n; i++) if(protect[i]) out[i] = 0;
  return out;
}
/* 작은 LRU(Map 순서 = 최근 사용 순). 부위 윤곽 캔버스 캐시에 쓴다 */
function lruGet(m, k){ if(!m.has(k)) return undefined; const v = m.get(k); m.delete(k); m.set(k, v); return v; }
function lruSet(m, k, v, max){ m.delete(k); m.set(k, v); while(m.size > max) m.delete(m.keys().next().value); return v; }
const capsLimit = coarse => coarse ? MAX_CAPS_TOUCH : MAX_CAPS;
/* ID 맵 픽셀(RGBA 바이트) 가운데 색이 집합에 든 픽셀 → 255 */
function partMask(data, n, hexes){
  const out = new Uint8Array(n), ints = new Set(Array.from(hexes || []).map(hx => parseInt(String(hx).slice(1), 16)).filter(v => Number.isFinite(v)));
  if(!ints.size) return out;
  for(let i = 0; i < n; i++){ const j = i * 4; if(ints.has((data[j] << 16) | (data[j + 1] << 8) | data[j + 2])) out[i] = 255; }
  return out;
}
/* "같은 종류 모두": 부품은 부품 종류(선반은 재질까지), 그 밖은 kind(바닥·천장·벽…). lookup(id) 은 partById */
function kindKey(entry, lookup){
  if(!entry) return '';
  if(entry.kind === 'part'){
    const p = typeof lookup === 'function' ? lookup(entry.id) : null;
    if(p && p.type) return 'part:' + p.type + (p.type === 'shelf' && p.mat ? ':' + p.mat : '');
    return 'part:' + String(entry.name || '').split(/[\s·\d]/)[0];
  }
  return String(entry.kind || entry.id || '');
}
const sameKindHexes = (entries, entry, lookup) => { const k = kindKey(entry, lookup); return (entries || []).filter(e => kindKey(e, lookup) === k).map(e => e.hex); };
/* 범위 칩 글 */
function scopeLabel(sel, entries, hasRegion){
  const names = Array.from(sel || []).map(hx => { const e = (entries || []).find(x => x.hex === hx); return e ? e.name : null; }).filter(Boolean);
  const n = names.length + (hasRegion ? 1 : 0); if(!n) return '전체';
  if(names.length === 1 && !hasRegion) return '선택 부위(' + names[0] + ')';
  if(!names.length) return '선택 영역';
  return '선택 부위(' + n + '곳)';
}
/* 완성 이미지 불러오기 검사: 종류·바이트·픽셀 크기(다르면 거절, 자동 확대·축소 없음) */
function checkImportFile(file){
  if(!file) return {ok: false, reason: '파일이 없습니다.'};
  if(!/^image\/(png|jpeg|webp)$/.test(file.type || '')) return {ok: false, reason: 'PNG·JPG·WEBP만 불러올 수 있습니다.'};
  if(file.size > IMPORT_MAX) return {ok: false, reason: '12MiB 이하 파일만 불러올 수 있습니다.'};
  return {ok: true};
}
function checkImportSize(dims, orig){
  if(!dims || !orig || !(dims.w > 0 && dims.h > 0)) return {ok: false, reason: '이미지 크기를 읽지 못했습니다.'};
  if(dims.w !== orig.w || dims.h !== orig.h) return {ok: false, reason: '원본(' + orig.w + '×' + orig.h + ')과 크기가 다릅니다(' + dims.w + '×' + dims.h + '). 같은 픽셀 크기로 저장한 완성 이미지만 받습니다. 자동으로 늘리거나 줄이지 않습니다.'};
  return {ok: true};
}
/* 첨부 축소 계획과 한도 맞추기(a_core fileToDataUrl 과 같은 규칙: 품질 .84→.6, 그 뒤 변 0.8배, 최대 9회) */
function shrinkPlan(w, h, maxSide){ const k = Math.min(1, maxSide / Math.max(w, h)); return {w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), k}; }
function fitUnder(encode, o){
  let side = o.side, q = o.q == null ? .84 : o.q;
  for(let i = 0; i < 9; i++){
    const out = encode(side, q); if(typeof out === 'string' && out.length <= o.maxLen) return {out, side, q, tries: i + 1};
    if(q > .6) q = Math.round((q - .1) * 100) / 100; else side = Math.round(side * .8);
  }
  return null;
}
/* dataURL(base64)의 실제 바이너리 바이트 수(글자 수의 약 3/4). render.byteSize 는 이 값이다(옛 render.bytes 는 글자 수라 쓰지 않음). ATTACH_MAX 는 Firestore 문서 한도 때문에 글자 수 기준 그대로 */
function dataUrlBytes(u){
  const s = String(u || ''), i = s.indexOf(','); if(i < 0) return 0;
  const b = s.slice(i + 1), pad = b.endsWith('==') ? 2 : b.endsWith('=') ? 1 : 0;
  return /;base64$/.test(s.slice(0, i)) ? Math.max(0, Math.floor(b.length * 3 / 4) - pad) : b.length;
}
/* 되돌리기 ≤ 6: push(바꾸기 전 상태) → undo() 가 되돌릴 상태를 준다 */
function createHistory(cap){
  const st = []; cap = cap || MAX_UNDO;
  return {push(snap){ st.push(snap); while(st.length > cap) st.shift(); return st.length; }, undo(){ return st.pop() || null; }, clear(){ st.length = 0; }, get size(){ return st.length; }, cap};
}
/* 내보내기 파일 이름 줄기: 프로젝트 이름 + 캡처 시각(yymmdd-HHMM) */
function fileStem(meta, fallback){
  const base = String((meta && meta.projectName) || fallback || 'klant').replace(/[^0-9A-Za-z가-힣 _-]/g, '').trim() || 'klant';
  const d = meta && meta.capturedAt ? new Date(meta.capturedAt) : null, two = n => String(n).padStart(2, '0');
  const stamp = d && !isNaN(d) ? String(d.getFullYear()).slice(2) + two(d.getMonth() + 1) + two(d.getDate()) + '-' + two(d.getHours()) + two(d.getMinutes()) : '';
  return base + (stamp ? '-' + stamp : '');
}
/* 캡처 정규화: 문자열이면 beauty 만, map 이 없으면 부위 선택 없음 */
function normalizeCapture(c){
  if(typeof c === 'string') c = {beauty: c};
  if(!c || typeof c.beauty !== 'string' || !/^data:image\/png;base64,/.test(c.beauty)) return null;
  const map = c.map && c.map.schema === 'klant-idmap/1' && Array.isArray(c.map.entries) ? c.map : null;
  const entries = map ? map.entries.filter(e => e && /^#[0-9a-f]{6}$/i.test(String(e.hex))).map(e => Object.assign({}, e, {hex: String(e.hex).toLowerCase()})) : [];
  return {beauty: c.beauty, id: typeof c.id === 'string' && map && /^data:image\/png;base64,/.test(c.id) ? c.id : null, map: map ? Object.assign({}, map, {entries}) : null, cam: c.cam || null, meta: Object.assign({}, c.meta || {})};
}
const pct = (count, n) => n ? Math.round(count / n * 100) : 0;
/* 부위 ID 맵 상태(V.snap 계약: 부위가 한도를 넘으면 id·map = null, meta.idSkipped = {count, limit}).
   pick = 부위 선택 도구를 보일지, note = 그 자리에 보일 안내 한 줄(textContent), files = 내보내기 파일 접미사 */
function idInfo(cap){
  const ok = !!(cap && cap.id && cap.map), sk = cap && cap.meta && cap.meta.idSkipped;
  const note = ok ? '' : sk && Number.isFinite(Number(sk.count)) ? '부위 선택은 ' + (Number(sk.limit) || 128) + '개까지 · 이 캡처는 ' + Number(sk.count) + '개' : '부위 ID 맵이 없는 캡처라 부위 선택은 쓸 수 없습니다';
  return {pick: ok, note, files: ok ? ['beauty', 'id', 'mask', 'cam'] : ['beauty', 'mask', 'cam']};
}
/* Render 무대와 KS.lastCapture 맞추기: 캡처가 닫혔으면(공간 초기화 등) 비우고, 새 캡처가 들어왔으면(지난번 본 것과 다르면) 연다.
   같은 lastCapture면 사용자가 목록에서 고른 이전 캡처를 그대로 둔다 */
const captureSync = (last, seen, curBeauty) => !last || !last.beauty ? (curBeauty ? 'clear' : 'keep') : last.beauty !== seen && last.beauty !== curBeauty ? 'open' : 'keep';
/* 무대 알림 1회의 처리: 'seen'(본 lastCapture)은 Render 무대에서 실제로 맞췄을 때만 갱신한다.
   다른 무대에서는 닫힘(clear)만 처리하고 open은 미룬다 → 초기화 → 되돌리기 → 3D → Render 순서에서도 캡처가 열린다 */
function captureStep(seen, last, curBeauty, isStudio){
  const act = captureSync(last, seen, curBeauty);
  if(!isStudio) return {act: act === 'clear' ? 'clear' : 'keep', seen: act === 'clear' ? null : seen};
  return {act, seen: last && last.beauty || null};
}
/* 첨부 이미지는 "프로젝트 저장" 때 저장소에 올린다(c_draw.js dwgFlush와 같은 방식). 저장하지 않고 닫으면 메모리(IMG)에만 있다가 사라져 고아 이미지 문서가 남지 않는다.
   PEND = 아직 안 올라간 첨부의 imageRef. 임시 저장본(Store.saveDraft)에는 PEND 첨부를 넣지 않고(stripPending), 저장할 때 이미지가 없는 보류 참조는 빼서 없는 이미지를 가리키는 참조가 저장되지 않게 한다 */
const PEND = new Set();
const memImg = () => typeof IMG !== 'undefined' ? IMG : null;
function stripPending(p){ if(p && Array.isArray(p.renders)) p.renders = p.renders.filter(r => !(r && PEND.has(r.imageRef))); return p; }
async function flushPending(p, owner){
  const dropped = []; if(!p || !Array.isArray(p.renders)) return dropped; const M = memImg();
  for(const r of p.renders.slice()){
    const id = r && r.imageRef; if(!PEND.has(id)) continue;
    if(owner && Store.ownerKey() !== owner) throw {code: 'session-changed'};
    if(M && M.has(id)){ await Store.keepImage(id, M.get(id)); PEND.delete(id); }
    else { PEND.delete(id); p.renders = p.renders.filter(x => x !== r); dropped.push(id); }   /* 이미지가 사라진 보류 첨부(로그아웃 등)는 참조째 뺀다 */
  }
  return dropped;
}
/* flushPending 은 뺀 imageRef 목록을 돌려준다.
   임시 저장본 복원 등으로 들어온 첨부 가운데 이미지가 어디에도 없는 것(보류도 아니고 저장소에도 없음)을 뺀다. 뺀 개수를 돌려준다 */
async function pruneMissing(p){
  if(!p || !Array.isArray(p.renders) || !p.renders.length) return 0; const keep = [];
  for(const r of p.renders){   /* 문서가 확실히 없을 때(false)만 뺀다. 읽기 오류·권한 등으로 모르면(null) 남긴다 → 오프라인에서 정상 첨부를 지우지 않음 */
    const id = r && r.imageRef; let ex = false;
    if(id && PEND.has(id)) ex = true; else if(id){ try{ ex = await Store.imageExists(id, p.ownerUid); }catch(e){ ex = null; } }
    if(ex !== false) keep.push(r);
  }
  const n = p.renders.length - keep.length; p.renders = keep; return n;
}
function dropAttached(id){ const M = memImg(); if(PEND.has(id)){ PEND.delete(id); if(M) M.delete(id); } else Store.dropImage(id); }
/* 첨부 기록의 AI 표시(개발3팀 N3): "완성 이미지 불러오기"로 가져온 외부 이미지는 무엇을 한 결과인지 모르므로 기본으로 제안서 참고에서 뺀다.
   사람이 "제안서 참고로 넣기"를 체크했을 때만 aiTask 'external'로 넣는다. 앱 안 AI 결과는 작업 종류를 그대로(가구·소품 추가는 noProposal) */
function aiAttachFlags(ai, includeExternal){
  if(!ai) return {ai: false, aiTask: null, noProposal: false, demo: false};
  if(ai.external) return {ai: true, aiTask: includeExternal ? 'external' : null, noProposal: !includeExternal, demo: false};
  return {ai: true, aiTask: ai.task || null, noProposal: !!ai.noProposal || ai.task === 'add', demo: !!ai.demo};
}
const API = {MAX_UNDO, aiAttachFlags, PREVIEW_MAX, IMPORT_MAX, ATTACH_SIDE, ATTACH_MAX, FEATHER, ALIGN, AI_BADGE, hexOf, Poly, alignPad, exportMaskAlpha, scopeMaskU8, partMask, kindKey, sameKindHexes, scopeLabel, checkImportFile, checkImportSize, shrinkPlan, fitUnder, createHistory, dataUrlBytes, fileStem, normalizeCapture, pct, idInfo, captureSync, captureStep, scopeMaskFeathered, binMask, onCount, PEND, stripPending, flushPending, pruneMissing, lruGet, lruSet, capsLimit};
if(typeof document === 'undefined') return API;

/* ── 화면 ── */
const CSS = `
#stageStudio{padding:0;container-type:inline-size;container-name:studio}
.studio{display:grid;grid-template-columns:280px minmax(0,1fr) 320px;height:100%;min-height:0;background:var(--paper)}
.st-left,.st-right{min-height:0;overflow:auto;font-size:var(--fs-small)}
.st-left{border-right:1px solid var(--line);padding:12px 16px 16px;display:grid;gap:10px;align-content:start}
.st-srcbox{display:grid;gap:10px;align-content:start}
.st-left h2,.st-right h2{font-size:var(--fs-small);font-weight:800;padding-top:8px}
.st-right{border-left:1px solid var(--line);display:grid;grid-template-rows:auto minmax(0,1fr);align-content:start}
.st-center{display:grid;grid-template-rows:auto minmax(0,1fr) auto auto;min-height:0;min-width:0;background:var(--mist)}
.st-bar,.st-foot{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:8px 12px;background:var(--paper);font-size:var(--fs-small)}
.st-bar{border-bottom:1px solid var(--line)} .st-foot{border-top:1px solid var(--line)} .st-foot .note{flex-basis:100%}
.st-bar .seg button,.st-foot .seg button{height:34px;padding:0 10px;font-size:var(--fs-small);white-space:nowrap}
.st-bar .range{width:150px;grid-template-columns:auto minmax(0,1fr) 36px} .st-bar .range span{color:var(--mute)}
.st-stage{position:relative;display:grid;place-items:center;min-height:0;min-width:0;padding:12px;overflow:hidden}
.st-view{position:relative;outline:0;touch-action:none;background:var(--paper);box-shadow:0 0 0 1px var(--line)}
.st-view canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.st-view .st-ovl{cursor:crosshair} .st-view[data-tool="pick"] .st-ovl{cursor:pointer} .st-view[data-view="before"] .st-ovl{cursor:default}
.st-badge{position:absolute;left:10px;top:10px;max-width:55%;background:var(--paper);border:1px solid var(--ink);border-radius:4px;padding:2px 8px;font-weight:600;font-size:var(--fs-small);pointer-events:none;z-index:2}
.st-legend{position:absolute;right:10px;top:10px;display:flex;gap:10px;background:rgba(255,255,255,.92);border-radius:4px;padding:2px 8px;font-size:var(--fs-small);pointer-events:none;z-index:2;white-space:nowrap}
.st-legend i{display:inline-block;width:10px;height:10px;border:1px solid var(--ink);vertical-align:-1px;margin-right:4px} .st-legend i.p{background:rgba(0,0,0,.45)} .st-legend i.e{background:rgba(179,38,30,.4);border-color:var(--danger)}
.st-tip{position:absolute;pointer-events:none;background:var(--ink);color:var(--paper);border-radius:4px;padding:1px 6px;white-space:nowrap;font-size:var(--fs-small);z-index:3;transform:translate(12px,12px)}
.st-cmp{display:flex;gap:8px;align-items:center;padding:6px 12px;background:var(--paper);border-top:1px solid var(--line);font-size:var(--fs-small)} .st-cmp input{flex:1;accent-color:#000;min-width:0}
.st-src{display:flex;gap:10px;align-items:center;min-width:0} .st-src img{width:96px;height:72px;object-fit:cover;border:1px solid var(--line);border-radius:5px;background:var(--mist);flex:none} .st-src b{display:block;font-weight:800} .st-src span{display:block;color:var(--mute);overflow-wrap:anywhere}
.st-left .btn{justify-self:start;max-width:100%;white-space:normal;text-align:left;height:auto;min-height:40px;padding:6px 14px}
.st-attach{list-style:none;margin:0;padding:0;display:grid;gap:8px} .st-attach li{display:flex;gap:8px;align-items:center;min-width:0} .st-attach img{width:64px;height:48px;object-fit:cover;border:1px solid var(--line);border-radius:4px;background:var(--mist);flex:none} .st-attach li>div{flex:1;min-width:0} .st-attach b{display:block;font-weight:600}
.st-right .tabs button{flex:1} .st-pane{min-height:0;overflow:auto;padding-bottom:16px}
.st-scope{padding:12px 16px 4px;display:grid;gap:6px}
.st-group{border-top:1px solid var(--line);padding:8px 16px;display:grid;gap:6px} .st-group header{display:flex;align-items:center;gap:8px;min-height:34px} .st-group header .check{margin-right:auto} .st-group header b{font-weight:800}
.st-group[data-off="true"] .st-row,.st-group[data-off="true"] .st-curve,.st-group[data-off="true"] .seg,.st-group[data-off="true"] .st-zone{opacity:.4}
.st-row{display:grid;grid-template-columns:64px minmax(0,1fr) 62px;gap:8px;align-items:center;min-height:28px} .st-row input[type=range]{width:100%;accent-color:#000;margin:0} .st-row b{text-align:right;font-weight:600;white-space:nowrap}
.st-row span{color:var(--soft)} .st-sub{display:flex;gap:8px;align-items:center;flex-wrap:wrap} .st-sub .seg button{height:30px;padding:0 10px;font-size:var(--fs-small)}
.st-curve{width:100%;max-width:220px;aspect-ratio:1;border:1px solid var(--line);border-radius:6px;background:var(--paper);touch-action:none;display:block;cursor:crosshair}
.st-ai{padding:12px 16px;display:grid;gap:10px}
.st-temp-note{position:sticky;top:0;z-index:5;background:var(--mist);border-bottom:1px solid var(--line);padding:6px 12px;font-size:var(--fs-small)}
/* 마운트 폭이 좁으면(설계 화면 가운데 무대 안에 붙을 때 등) 이미지를 위에, 두 패널을 아래 두 칸으로. 더 좁으면(휴대폰) 한 칸: 이미지 → 보정 → 원본·첨부 */
@container studio (max-width:1099px){.studio{grid-template-columns:minmax(0,1fr) minmax(0,1fr);height:auto;min-height:100%}.st-center{grid-column:1/-1;order:-1}.st-stage{height:min(46dvh,440px)}.st-left{border-top:1px solid var(--line)}.st-right{border-left:0;border-top:1px solid var(--line);grid-template-rows:auto auto}.st-pane{overflow:visible}}
@container studio (max-width:759px){.studio{grid-template-columns:minmax(0,1fr)}.st-stage{height:min(56dvh,420px);padding:8px}
  /* 휴대폰 한 칸: 이미지 → 원본·캡처 목록(바로 아래) → 보정 → 주고받기·첨부. .st-left를 풀어(display:contents) 원본 묶음만 앞으로 */
  .st-left{display:contents}.st-srcbox{order:0;padding:12px 16px;border-top:1px solid var(--line)}.st-right{order:1}.st-left>:not(.st-srcbox){order:2;margin:0 16px 10px}.st-left>h2{padding-top:12px;border-top:1px solid var(--line);margin:0;padding-left:16px;padding-right:16px}.st-left>.st-attach{margin-bottom:16px}}
@media (pointer:coarse){.st-bar .seg button{min-height:44px}}`;
const OFFS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const FONT = '"Malgun Gothic","맑은 고딕","Apple SD Gothic Neo",sans-serif';
let root = null, ui = null, engine = null, hooked = false, cur = null, raf = 0, drag = null, tmp = null;
const CAPS = [];
const cvs = (w, hh) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; return c; };
const loadImg = url => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('image')); im.src = url; });
function blobOf(u){ const i = u.indexOf(','), bin = atob(u.slice(i + 1)), a = new Uint8Array(bin.length); for(let k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k); return new Blob([a], {type: u.slice(5, u.indexOf(';'))}); }
async function download(blob, name){
  if(typeof Store !== 'undefined' && Store.dl){ try{ await Store.dl.save({filename: name, data: blob}); return true; }catch(e){ if(e && e.code === 'declined') return false; } }
  const u = URL.createObjectURL(blob), a = h('a', {href: u, download: name}); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); return true;
}
const projName = () => (typeof S !== 'undefined' && S.cur && S.cur.name) || '';
const lookupPart = id => (typeof partById === 'function' ? partById(id) : null);
const supportsWebp = () => { try{ return cvs(1, 1).toDataURL('image/webp').indexOf('data:image/webp') === 0; }catch(e){ return false; } };
const say = msg => { if(typeof toast === 'function') toast(msg); };
/* ── 캡처 상태 ── */
function newState(cap){
  return {cap, W: 0, H: 0, img: null, idImg: null, idFull: null, entries: cap.map ? cap.map.entries : [], byHex: new Map(), ai: null,
    P: RenderAdjust.defaults(), en: RenderAdjust.allOn(), scope: 'all', sel: new Set(), sameKind: false, tool: cap.id ? 'pick' : 'poly', maskType: 'protect', brush: 40, view: 'after', cmp: .5, zone: 'mids',
    mProtect: null, mEdit: null, pctx: null, ectx: null, pRev: 0, eRev: 0, poly: Poly.create(), hist: createHistory(MAX_UNDO), snapCache: {}, pending: null,
    prevW: 0, prevH: 0, prevOrig: null, prevBase: null, engineDirty: true, scopeRev: '', hover: null, cursor: null, dispKey: '', dispCache: new Map(), idDispData: null};
}
async function prepareState(st){
  st.img = await loadImg(st.cap.beauty); st.W = st.img.naturalWidth; st.H = st.img.naturalHeight;
  if(!(st.W > 0 && st.H > 0)) throw new Error('size');
  if(st.cap.id){
    try{
      const im = await loadImg(st.cap.id);
      if(im.naturalWidth === st.W && im.naturalHeight === st.H){ st.idImg = im; const c = cvs(st.W, st.H), x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(im, 0, 0); st.idFull = x.getImageData(0, 0, st.W, st.H); st.entries.forEach(e => st.byHex.set(e.hex, e)); }
    }catch(e){ st.idImg = null; }
    if(!st.idImg){ st.cap.id = null; st.entries = []; st.tool = 'poly'; }
  }
  st.mProtect = cvs(st.W, st.H); st.mEdit = cvs(st.W, st.H); st.pctx = st.mProtect.getContext('2d', {willReadFrequently: true}); st.ectx = st.mEdit.getContext('2d', {willReadFrequently: true});
  buildPreview(st);
}
function buildPreview(st){
  const k = Math.min(1, PREVIEW_MAX / Math.max(st.W, st.H)); st.prevW = Math.max(1, Math.round(st.W * k)); st.prevH = Math.max(1, Math.round(st.H * k));
  st.prevOrig = cvs(st.prevW, st.prevH); st.prevOrig.getContext('2d').drawImage(st.img, 0, 0, st.prevW, st.prevH);
  if(st.ai){ st.prevBase = cvs(st.prevW, st.prevH); st.prevBase.getContext('2d').drawImage(st.ai.img, 0, 0, st.prevW, st.prevH); } else st.prevBase = st.prevOrig;
  st.engineDirty = true; st.scopeRev = '';
}
/* 마스크 읽기(알파 → Uint8), rev 로 캐시 */
function maskU8(st, type){
  const key = type === 'protect' ? 'p' : 'e', rev = type === 'protect' ? st.pRev : st.eRev, c = st.snapCache;
  if(c[key] && c[key].rev === rev) return c[key];
  let u8 = null, any = 0;
  if(rev > 0){ const d = (type === 'protect' ? st.pctx : st.ectx).getImageData(0, 0, st.W, st.H).data; u8 = new Uint8Array(st.W * st.H); for(let i = 0; i < u8.length; i++){ const a = d[i * 4 + 3]; u8[i] = a; if(a) any++; } if(!any) u8 = null; }
  return (c[key] = {rev, u8, any, count: onCount(u8)});   /* any = 조금이라도 칠한 픽셀(그리기·보관용), count = ≥128(경계 규칙: 범위·%·내보내기) */
}
/* 내보내기 마스크의 수정(투명) 픽셀 수 = 수정 ≥128 − 보호 ≥128 − 16px 정렬 여백. % 표시용, 두 마스크 rev로 캐시 */
function exportEditCount(st){
  const k = st.pRev + ':' + st.eRev; if(st.expEdit && st.expEdit.k === k) return st.expEdit.n;
  const e = maskU8(st, 'edit'); let n = 0;
  if(e.count){ const a = exportMaskAlpha(e.u8, maskU8(st, 'protect').u8, st.W, st.H); for(let i = 0; i < a.length; i++) if(!a[i]) n++; }
  st.expEdit = {k, n}; return n;
}
function restoreMask(st, type, u8){
  const x = type === 'protect' ? st.pctx : st.ectx; x.clearRect(0, 0, st.W, st.H);
  if(u8){ const im = x.createImageData(st.W, st.H), d = im.data; for(let i = 0; i < u8.length; i++){ if(u8[i]){ const j = i * 4; d[j] = d[j + 1] = d[j + 2] = 255; d[j + 3] = u8[i]; } } x.putImageData(im, 0, 0); }
  if(type === 'protect') st.pRev++; else st.eRev++;
  let any = 0; if(u8) for(let i = 0; i < u8.length; i++) if(u8[i]) any++;   /* % 표시가 되돌리기 뒤에도 맞도록 실제 개수 */
  st.snapCache[type === 'protect' ? 'p' : 'e'] = {rev: type === 'protect' ? st.pRev : st.eRev, u8: any ? u8 : null, any, count: onCount(u8)};
}
const snapshot = st => { const p = maskU8(st, 'protect'), e = maskU8(st, 'edit'); return {P: clone(st.P), en: Object.assign({}, st.en), scope: st.scope, sel: Array.from(st.sel), sameKind: st.sameKind, protect: p.u8, edit: e.u8, ai: st.ai, view: st.view}; };
function commit(st, before){ if(before) st.hist.push(before); }
function undo(st){
  const s = st.hist.undo(); if(!s) return;
  st.P = clone(s.P); st.en = Object.assign({}, s.en); st.scope = s.scope; st.sel = new Set(s.sel); st.sameKind = s.sameKind; st.view = s.view;
  restoreMask(st, 'protect', s.protect); restoreMask(st, 'edit', s.edit);
  if(s.ai !== st.ai){ st.ai = s.ai; buildPreview(st); }
  Poly.escape(st.poly); st.pending = null; renderAll(st);
}
/* 범위 마스크(원본 해상도, 선택에만 페더 3px, 보호는 그 뒤에 뺀다) */
const scopeKey = st => st.scope + '|' + Array.from(st.sel).sort().join(',') + '|' + st.pRev + '|' + st.eRev;
function scopeFull(st){
  const n = st.W * st.H, prot = maskU8(st, 'protect'), edit = maskU8(st, 'edit');
  const parts = st.scope === 'sel' && st.sel.size && st.idFull ? partMask(st.idFull.data, n, st.sel) : null;
  return scopeMaskFeathered(st.scope, parts, edit.u8, prot.u8, st.W, st.H, FEATHER, RenderAdjust.featherMask);
}
function downMask(u8, st){
  if(st.prevW === st.W && st.prevH === st.H) return u8;
  const src = cvs(st.W, st.H), sx = src.getContext('2d'), im = sx.createImageData(st.W, st.H), d = im.data;
  for(let i = 0; i < u8.length; i++){ const j = i * 4; d[j] = d[j + 1] = d[j + 2] = 255; d[j + 3] = u8[i]; }
  sx.putImageData(im, 0, 0);
  const dst = cvs(st.prevW, st.prevH), dx = dst.getContext('2d', {willReadFrequently: true}); dx.drawImage(src, 0, 0, st.prevW, st.prevH);
  const out = dx.getImageData(0, 0, st.prevW, st.prevH).data, m = new Uint8Array(st.prevW * st.prevH); for(let i = 0; i < m.length; i++) m[i] = out[i * 4 + 3]; return m;
}
function getEngine(){ if(!engine || engine.lost){ if(engine) engine.dispose(); engine = RenderAdjust.createEngine(); } return engine; }
function syncEngine(st){
  let E = getEngine(); if(!E) return null;
  if(st.engineDirty || E.owner !== st){
    try{ E.setBase(st.prevBase, st.prevW, st.prevH); }catch(e){ E.dispose(); engine = E = RenderAdjust.createCPU(); E.setBase(st.prevBase, st.prevW, st.prevH); }
    E.owner = st; st.engineDirty = false; st.scopeRev = '';
  }
  const rev = scopeKey(st); if(st.scopeRev !== rev){ const full = scopeFull(st); E.setMask(full ? downMask(full, st) : null); st.scopeRev = rev; }
  return E;
}
/* 원본 크기 결과(보정 + AI 각인 여백) — Save PNG 와 프로젝트 첨부가 같이 쓴다 */
function renderFull(st){
  const base = st.ai ? st.ai.img : st.img; let E = RenderAdjust.createEngine(), out = null;
  try{ try{ E.setBase(base, st.W, st.H); }catch(e){ E.dispose(); E = RenderAdjust.createCPU(); E.setBase(base, st.W, st.H); }
    E.setMask(scopeFull(st)); out = E.render(st.P, st.en, Math.max(1, Math.round(st.W / st.prevW)));
    const band = st.ai ? Math.round(st.H * .03) + 8 : 0, c = cvs(st.W, st.H + band), x = c.getContext('2d'); x.drawImage(out, 0, 0);
    if(band){ x.fillStyle = '#fff'; x.fillRect(0, st.H, st.W, band); x.fillStyle = '#171819'; x.font = '600 ' + Math.max(10, Math.round(band * .5)) + 'px ' + FONT; x.textBaseline = 'middle'; x.fillText(badgeText(st.ai), Math.round(st.W * .012), st.H + band / 2); }
    return c;
  } finally { E.dispose(); }
}
/* ── 마운트 ── */
function ensureMounted(){
  if(root && root.isConnected) return root;
  let el = document.getElementById('stageStudio');
  if(!el){ el = h('section', {id: 'stageStudio', class: 'stage-mount st-temp', 'aria-label': 'Render', style: 'position:fixed;inset:57px 0 0 0;z-index:40;background:#fff;overflow:auto'}); el.append(h('p', {class: 'st-temp-note', text: '임시 마운트: 골격(#stageStudio)이 없어 Render 화면을 body에 띄웠습니다(개발용).'})); document.body.append(el); }
  mount(el); return root;
}
function mount(el){
  if(!el || (root === el && ui)) return root;
  if(!document.getElementById('stStyle')) document.head.append(h('style', {id: 'stStyle', text: CSS}));
  root = el; ui = {};
  const sel = (label, opts, cur, fn) => h('div', {class: 'seg', role: 'group', 'aria-label': label}, opts.map(([v, t, extra]) => h('button', Object.assign({type: 'button', 'data-v': v, text: t, 'aria-pressed': v === cur ? 'true' : 'false', onclick: () => fn(v)}, extra || {}))));
  /* 왼쪽: 원본 · 주고받기 · 첨부 */
  ui.thumb = h('img', {alt: '캡처 원본 미리보기'}); ui.srcName = h('b'); ui.srcInfo = h('span');
  ui.capList = h('select', {'aria-label': '캡처 목록', onchange: e => { const st = CAPS[Number(e.target.value)]; if(st) activate(st).catch(() => say('캡처 이미지를 읽지 못했습니다.')); }});
  ui.fileIn = h('input', {type: 'file', id: 'stImport', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if(cur && f) importFile(cur, f); }});
  ui.attach = h('button', {type: 'button', class: 'btn sm', text: '프로젝트에 첨부', onclick: () => cur && attach(cur)});
  ui.refChk = h('input', {type: 'checkbox', id: 'stRefExternal'});
  ui.refRow = h('div', {class: 'st-refrow', hidden: true}, h('label', {class: 'check', for: 'stRefExternal'}, ui.refChk, h('span', {text: '불러온 이미지를 제안서 참고로 넣기'})),
    h('p', {class: 'note', text: '불러온 외부 이미지는 기본으로 제안서에 넣지 않습니다. 가구·소품을 추가한 결과가 아닐 때만 체크하세요. 넣으면 "참고(AI 실사화 · 실제 제품과 다를 수 있음)"로 표시됩니다.'}));
  ui.attachList = h('ul', {class: 'st-attach', 'aria-label': 'Render 첨부 목록'});
  const left = h('aside', {class: 'st-left', 'aria-label': '원본과 주고받기'},
    h('div', {class: 'st-srcbox'}, h('h2', {text: '원본'}), h('div', {class: 'st-src'}, ui.thumb, h('div', null, ui.srcName, ui.srcInfo)),
      h('label', {class: 'fld'}, h('span', {text: '캡처 목록'}), h('span', {class: 'inp'}, ui.capList)),
      h('p', {class: 'note', text: '원본은 3D 화면의 캡처입니다. 파일 열기는 없습니다.'})),
    h('h2', {text: '외부 보정 앱(Render Room)과 주고받기'}),
    h('button', {type: 'button', class: 'btn sm', text: '내보내기', onclick: () => cur && exportAll(cur)}),
    ui.exportNote = h('p', {class: 'note', text: EXPORT_NOTE(true)}),
    h('button', {type: 'button', class: 'btn sm', text: '완성 이미지 불러오기', onclick: () => { if(cur) ui.fileIn.click(); }}), ui.fileIn,
    h('p', {class: 'note', text: 'PNG·JPG·WEBP, 12MiB 이하, 원본과 같은 픽셀 크기만 받습니다. 불러온 이미지는 After에 놓이고 AI 배지가 붙습니다.'}),
    h('h2', {text: '프로젝트 첨부'}), ui.refRow, ui.attach,
    h('p', {class: 'note', text: '긴 변 1600px·0.7MB 이하 축소본만 프로젝트에 저장합니다. 원본 PNG는 Save PNG로 내려받습니다. 제안서에는 넣지 않습니다.'}),
    ui.attachList);
  /* 가운데: 보기 전환 · 도구 · 이미지 · 비교 · 아래 줄 */
  ui.viewSeg = sel('보기', [['before', 'Before'], ['after', 'After'], ['compare', 'Compare']], 'after', v => { if(!cur) return; cur.view = v; renderAll(cur); });
  ui.toolSeg = sel('도구', [['pick', '부위 선택'], ['poly', '다각형'], ['brush', '브러시'], ['erase', '지우개']], 'pick', v => { if(!cur) return; if(v === 'pick' && !cur.idImg) return; cur.tool = v; Poly.escape(cur.poly); cur.hover = null; renderAll(cur); });
  ui.maskSeg = sel('그릴 영역 종류', [['protect', '보호'], ['edit', '수정']], 'protect', v => { if(!cur) return; cur.maskType = v; syncPanel(cur); });
  ui.sameKind = h('input', {type: 'checkbox', onchange: e => { if(cur) cur.sameKind = e.target.checked; }});
  ui.brush = h('input', {type: 'range', min: 8, max: 200, step: 2, value: 40, 'aria-label': '브러시 크기', oninput: e => { if(cur){ cur.brush = Number(e.target.value); ui.brushVal.textContent = cur.brush; redrawOverlay(cur); } }}); ui.brushVal = h('b', {text: '40'});
  const bar = h('div', {class: 'st-bar'}, ui.viewSeg, ui.toolSeg, ui.maskSeg,
    h('button', {type: 'button', class: 'btn sm quiet', text: '선택 해제', onclick: () => cur && clearSelection(cur)}),
    ui.sameKindLab = h('label', {class: 'check'}, ui.sameKind, '같은 종류 모두'), ui.idNote = h('span', {class: 'note st-idnote', hidden: true}),
    h('label', {class: 'range'}, h('span', {text: '브러시'}), ui.brush, ui.brushVal));
  ui.img = h('canvas', {class: 'st-img', 'aria-label': 'Render 결과'}); ui.ictx = ui.img.getContext('2d');
  ui.ovl = h('canvas', {class: 'st-ovl', tabindex: '0', 'aria-label': '선택과 영역. 부위 선택: 누르면 선택, Shift+누르기 추가. 다각형: 누르면 점 추가, 첫 점·Enter·두 번 누르기로 닫기, Esc 취소, Backspace 마지막 점 삭제'}); ui.octx = ui.ovl.getContext('2d');
  ui.badge = h('div', {class: 'st-badge', text: AI_BADGE, hidden: true});
  ui.tip = h('div', {class: 'st-tip', hidden: true});
  ui.view = h('div', {class: 'st-view', 'data-tool': 'pick'}, ui.img, ui.ovl, ui.badge, h('div', {class: 'st-legend'}, h('span', null, h('i', {class: 'p'}), '검정=보호(원본 유지)'), h('span', null, h('i', {class: 'e'}), '빨강=수정')), ui.tip);
  ui.empty = h('p', {class: 'note st-empty', text: '캡처가 없습니다. 3D 화면에서 "Render로 보내기(캡처)"를 누르면 여기에 열립니다.'});
  ui.stage = h('div', {class: 'st-stage'}, ui.view, ui.empty);
  ui.cmp = h('input', {type: 'range', min: 0, max: 1000, value: 500, 'aria-label': '원본과 결과 비교 위치', oninput: e => { if(cur){ cur.cmp = Number(e.target.value) / 1000; scheduleRender(cur); redrawOverlay(cur); } }});
  ui.cmpRow = h('div', {class: 'st-cmp', hidden: true}, h('span', {text: '원본'}), ui.cmp, h('span', {text: '결과'}));
  ui.undo = h('button', {type: 'button', class: 'btn sm quiet', text: '되돌리기 0/' + MAX_UNDO, onclick: () => cur && undo(cur)});
  ui.save = h('button', {type: 'button', class: 'btn sm primary', text: 'Save PNG', onclick: () => cur && savePng(cur)});
  ui.foot = h('div', {class: 'st-foot'}, ui.undo, ui.save, h('button', {type: 'button', class: 'btn sm quiet', text: 'Video로 보내기', disabled: true, title: '준비 중'}), ui.footNote = h('span', {class: 'note'}));
  const center = h('div', {class: 'st-center'}, bar, ui.stage, ui.cmpRow, ui.foot);
  /* 오른쪽: 보정 · AI 수정 */
  ui.tabAdj = h('button', {type: 'button', 'aria-pressed': 'true', text: '보정', onclick: () => showTab('adjust')});
  ui.tabAi = h('button', {type: 'button', 'aria-pressed': 'false', text: 'AI 수정', onclick: () => showTab('ai')});
  ui.adjust = h('div', {class: 'st-pane'}); ui.aiStat = h('p', {class: 'note'});
  /* AI 실행 패널은 c_ai.js(KS.ai)가 이 칸 끝에 붙인다. 여기서는 Render Room 경로 안내와 마스크 현황만 */
  ui.ai = h('div', {class: 'st-pane st-ai', hidden: true}, h('p', {class: 'note', text: '수정할 곳은 이미지 위에서 보호(검정)·수정(빨강)으로 칠합니다. 외부 Render Room을 쓸 때는 "내보내기"로 보내고 결과를 "완성 이미지 불러오기"로 받습니다.'}), ui.aiStat);
  const right = h('aside', {class: 'st-right', 'aria-label': '보정과 AI 수정'}, h('div', {class: 'tabs', role: 'tablist'}, ui.tabAdj, ui.tabAi), ui.adjust, ui.ai);
  buildAdjustPanel();
  root.textContent = ''; root.append(h('div', {class: 'studio'}, left, center, right));
  bindPointer();
  if(typeof ResizeObserver === 'function'){ const ro = new ResizeObserver(() => fit()); ro.observe(ui.stage); } else window.addEventListener('resize', fit);
  renderCapList(); renderAttachList(); return root;
}
function showTab(t){ const a = t === 'adjust'; ui.adjust.hidden = !a; ui.ai.hidden = a; ui.tabAdj.setAttribute('aria-pressed', a ? 'true' : 'false'); ui.tabAi.setAttribute('aria-pressed', a ? 'false' : 'true'); }
const fmtVal = (spec, v) => spec.text ? spec.text(v) : ((v > 0 ? '+' : '') + v);
function sliderRow(spec, get, set){
  const val = h('b');
  const inp = h('input', {type: 'range', min: spec.min, max: spec.max, step: spec.step, value: 0, 'aria-label': spec.name,
    oninput: e => { const st = cur; if(!st) return; if(!st.pending) st.pending = snapshot(st); set(st, Number(e.target.value)); val.textContent = fmtVal(spec, Number(e.target.value)); scheduleRender(st); },
    onchange: () => { const st = cur; if(!st) return; if(st.pending){ commit(st, st.pending); st.pending = null; } syncPanel(st); }});
  const row = h('div', {class: 'st-row'}, h('span', {text: spec.name, title: spec.low ? spec.low + ' ← → ' + spec.high : null}), inp, val);
  row._sync = st => { const v = get(st); inp.value = v; val.textContent = fmtVal(spec, v); }; return row;
}
function buildAdjustPanel(){
  const box = ui.adjust; box.textContent = ''; ui.rows = [];
  ui.scope = h('select', {'aria-label': '보정 범위', onchange: e => { const st = cur; if(!st) return; const before = snapshot(st); st.scope = e.target.value; commit(st, before); renderAll(st); }}, h('option', {value: 'all', text: '전체'}), h('option', {value: 'sel', text: '선택 부위'}));
  box.append(h('div', {class: 'st-scope'}, h('label', {class: 'fld'}, h('span', {text: '범위'}), h('span', {class: 'inp'}, ui.scope)), h('p', {class: 'note', text: '부위를 누르거나 수정 영역을 그리면 그 안에만 보정합니다. 선택 가장자리 3px는 부드럽게 섞입니다. 보호(검정) 영역은 언제나 원본을 유지합니다. 움직이는 즉시 반영됩니다.'})));
  RenderAdjust.GROUPS.forEach(g => box.append(buildGroup(g)));
  ui.glNote = h('p', {class: 'note'});
  box.append(h('div', {class: 'st-group'}, h('button', {type: 'button', class: 'btn sm', text: '모두 초기화', onclick: () => { const st = cur; if(!st) return; const before = snapshot(st); st.P = RenderAdjust.defaults(); st.en = RenderAdjust.allOn(); commit(st, before); renderAll(st); }}), ui.glNote));
}
function buildGroup(g){
  const sec = h('section', {class: 'st-group', 'data-g': g.k});
  const onBox = h('input', {type: 'checkbox', checked: true, 'aria-label': g.name + ' 켜기', onchange: e => { const st = cur; if(!st) return; const before = snapshot(st); if(g.k === 'toon') st.P.toon.on = e.target.checked; else st.en[g.k] = e.target.checked; commit(st, before); renderAll(st); }});
  sec.append(h('header', null, h('label', {class: 'check'}, onBox, h('b', {text: g.name})), h('button', {type: 'button', class: 'btn sm quiet', text: '초기화', onclick: () => { const st = cur; if(!st) return; const before = snapshot(st); RenderAdjust.resetGroup(st.P, g.k); if(g.k !== 'toon') st.en[g.k] = true; commit(st, before); renderAll(st); }})));
  ui.rows.push({_sync: st => { const on = g.k === 'toon' ? !!st.P.toon.on : st.en[g.k] !== false; onBox.checked = on; sec.dataset.off = on ? 'false' : 'true'; }});
  const add = r => { sec.append(r); ui.rows.push(r); };
  g.items.forEach(k => add(sliderRow(RenderAdjust.ITEMS[k], st => st.P[k], (st, v) => { st.P[k] = v; })));
  if(g.k === 'balance'){
    const zoneSeg = h('div', {class: 'seg st-zone', role: 'group', 'aria-label': '밝기 범위'}, RenderAdjust.ZONES.map(([z, name]) => h('button', {type: 'button', 'data-v': z, text: name, 'aria-pressed': z === 'mids' ? 'true' : 'false', onclick: () => { if(!cur) return; cur.zone = z; syncPanel(cur); }})));
    sec.append(h('div', {class: 'st-sub'}, zoneSeg)); ui.rows.push({_sync: st => Array.from(zoneSeg.children).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === st.zone ? 'true' : 'false'))});
    [['빨강', 0], ['초록', 1], ['파랑', 2]].forEach(([name, i]) => add(sliderRow({name, min: -100, max: 100, step: 1}, st => st.P.balance[st.zone][i], (st, v) => { st.P.balance[st.zone][i] = v; })));
  }
  if(g.k === 'curve'){ const c = curveEditor(); sec.append(c); ui.rows.push(c); sec.append(h('p', {class: 'note', text: '누르면 점 추가, 끌어 이동, 밖으로 끌어내면 삭제.'})); }
  if(g.k === 'toon'){
    const modeSeg = h('div', {class: 'seg', role: 'group', 'aria-label': '툰 방식'}, [['overlay', '오버레이'], ['sketch', '스케치']].map(([v, t]) => h('button', {type: 'button', 'data-v': v, text: t, 'aria-pressed': v === 'overlay' ? 'true' : 'false', onclick: () => { const st = cur; if(!st) return; const before = snapshot(st); st.P.toon.mode = v; commit(st, before); renderAll(st); }})));
    sec.append(h('div', {class: 'st-sub'}, modeSeg)); ui.rows.push({_sync: st => Array.from(modeSeg.children).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === st.P.toon.mode ? 'true' : 'false'))});
    add(sliderRow({name: '선 강도', min: 0, max: 100, step: 1}, st => st.P.toon.strength, (st, v) => { st.P.toon.strength = v; }));
    add(sliderRow({name: '임계', min: 0, max: 100, step: 1}, st => st.P.toon.threshold, (st, v) => { st.P.toon.threshold = v; }));
    add(sliderRow({name: '두께', min: 1, max: 3, step: 1, text: v => v + 'px'}, st => st.P.toon.width, (st, v) => { st.P.toon.width = v; }));
    sec.append(h('p', {class: 'note', text: '2D 윤곽 검출입니다. 3D 툰 셰이더와 다를 수 있습니다.'}));
  }
  return sec;
}
function curveEditor(){
  const c = h('canvas', {class: 'st-curve', width: 220, height: 220, 'aria-label': '커브'}), x = c.getContext('2d'); let di = -1;
  const pos = ev => { const r = c.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width, 1 - (ev.clientY - r.top) / r.height]; };
  const clip = v => Math.min(1, Math.max(0, v));
  c.addEventListener('pointerdown', ev => {
    const st = cur; if(!st || ev.button !== 0) return; c.setPointerCapture(ev.pointerId); st.pending = snapshot(st);
    const [px, py] = pos(ev).map(clip), pts = st.P.curve; let best = -1, bd = .07 * .07;
    pts.forEach((p, i) => { const d = (p[0] - px) * (p[0] - px) + (p[1] - py) * (p[1] - py); if(d < bd){ bd = d; best = i; } });
    if(best < 0){ const np = [px, py]; pts.push(np); pts.sort((a, b) => a[0] - b[0]); best = pts.indexOf(np); }
    di = best; draw(); scheduleRender(st);
  });
  c.addEventListener('pointermove', ev => {
    const st = cur; if(!st || di < 0) return; const pts = st.P.curve, end = di === 0 || di === pts.length - 1, [px, py] = pos(ev).map(clip);
    const lo = di > 0 ? pts[di - 1][0] + .01 : 0, hi = di < pts.length - 1 ? pts[di + 1][0] - .01 : 1;
    pts[di] = [end ? pts[di][0] : Math.min(hi, Math.max(lo, px)), py]; draw(); scheduleRender(st);
  });
  const up = ev => {
    const st = cur; if(!st || di < 0) return; const [rx, ry] = pos(ev), pts = st.P.curve;
    if(di > 0 && di < pts.length - 1 && (rx < -.15 || rx > 1.15 || ry < -.15 || ry > 1.15)) pts.splice(di, 1);
    di = -1; commit(st, st.pending); st.pending = null; draw(); scheduleRender(st); syncPanel(st);
  };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  function draw(){
    const st = cur, w = c.width, pts = st ? st.P.curve : [[0, 0], [1, 1]]; x.clearRect(0, 0, w, w);
    x.strokeStyle = '#dedfdd'; x.lineWidth = 1; x.beginPath(); for(let i = 1; i < 4; i++){ x.moveTo(i * w / 4, 0); x.lineTo(i * w / 4, w); x.moveTo(0, i * w / 4); x.lineTo(w, i * w / 4); } x.stroke();
    const lut = RenderAdjust.curveLUT(pts); x.strokeStyle = '#171819'; x.lineWidth = 2; x.beginPath(); for(let i = 0; i < 256; i++){ const px = i / 255 * w, py = (1 - lut[i]) * w; if(i) x.lineTo(px, py); else x.moveTo(px, py); } x.stroke();
    pts.forEach(p => { x.beginPath(); x.arc(p[0] * w, (1 - p[1]) * w, 5, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill(); x.stroke(); });
  }
  c._sync = () => draw(); return c;
}
/* ── 현재 캡처 · 패널 동기화 ── */
/* 메모리: 현재 캡처만 비트맵·마스크 캔버스를 들고, 나머지는 dataURL(원본·ID·마스크 PNG)과 보정 값만 둔다. 고를 때 다시 준비한다.
   (되돌리기 기록은 마스크 배열을 들고 있어 함께 비운다) */
function releaseFull(st){
  if(!st.img) return;
  const keep = t => maskU8(st, t).any ? (t === 'protect' ? st.mProtect : st.mEdit).toDataURL('image/png') : null;
  st.saved = {p: keep('protect'), e: keep('edit')};
  st.img = st.idImg = st.idFull = st.mProtect = st.mEdit = st.pctx = st.ectx = st.prevOrig = st.prevBase = st.idDispData = null;
  st.dispCache = new Map(); st.dispKey = ''; st.snapCache = {}; st.hist = createHistory(MAX_UNDO); st.pending = null; st.hover = null; Poly.escape(st.poly);
}
async function readyState(st){
  if(st.img) return st;
  st.byHex = new Map(); await prepareState(st);
  const sv = st.saved; st.saved = null;
  if(sv) for(const [t, u] of [['protect', sv.p], ['edit', sv.e]]) if(u){ const im = await loadImg(u), x = t === 'protect' ? st.pctx : st.ectx; x.drawImage(im, 0, 0); if(t === 'protect') st.pRev++; else st.eRev++; }
  return st;
}
async function activate(st){ await readyState(st); CAPS.forEach(c => { if(c !== st) releaseFull(c); }); setCurrent(st); }
/* 결과 무대를 떠나면 GL 엔진·미리보기 캔버스·윤곽 캐시를 놓는다(돌아오면 다시 만든다) */
function releasePreview(){
  if(engine){ try{ engine.dispose(); }catch(e){} engine = null; }
  const st = cur; if(st){ st.prevOrig = st.prevBase = st.idDispData = null; st.dispCache = new Map(); st.dispKey = ''; st.engineDirty = true; st.scopeRev = ''; }
  if(raf){ cancelAnimationFrame(raf); raf = 0; } drag = null;
  if(ui){ ui.img.width = ui.img.height = 1; ui.ovl.width = ui.ovl.height = 1; }
}
const maxCaps = () => capsLimit(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
function setCurrent(st){
  cur = st; showEmpty(false); st.engineDirty = true; st.dispKey = ''; st.hover = null; drag = null;
  ui.thumb.src = st.cap.beauty; const m = st.cap.meta, when = m.capturedAt ? new Date(m.capturedAt) : null;
  ui.srcName.textContent = '3D 캡처' + (when && !isNaN(when) ? ' ' + when.toLocaleString('ko-KR', {month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'}) : '');
  ui.srcInfo.textContent = st.W + '×' + st.H + ' px' + (m.projectName ? ' · ' + m.projectName : '') + (st.idImg ? ' · 부위 ' + st.entries.length + '개' : ' · 부위 ID 맵 없음(부위 선택 불가)');
  renderCapList(); renderAll(st); requestAnimationFrame(fit);
}
function showEmpty(on){ if(!ui) return; ui.view.hidden = on; ui.empty.hidden = !on; }
/* 캡처가 닫히면(공간 초기화가 KS.lastCapture를 null로) 무대를 빈 상태로: 목록도 비운다(되돌리기로 캡처가 돌아오면 다시 연다) */
function clearCurrent(){
  cur = null; drag = null; CAPS.length = 0; if(!ui) return;
  showEmpty(true); ui.thumb.removeAttribute('src'); ui.srcName.textContent = '캡처 없음'; ui.srcInfo.textContent = ''; ui.idNote.hidden = true; ui.idNote.textContent = '';
  ui.badge.hidden = true; ui.refRow.hidden = true; ui.refChk.checked = false; ui.cmpRow.hidden = true; ui.footNote.textContent = ''; ui.exportNote.textContent = EXPORT_NOTE(true); renderCapList();
}
function renderCapList(){ if(!ui) return; ui.capList.textContent = ''; CAPS.forEach((st, i) => ui.capList.append(h('option', {value: String(i), text: '캡처 ' + (i + 1) + ' · ' + st.W + '×' + st.H + (st.cap.meta.capturedAt ? ' · ' + String(st.cap.meta.capturedAt).replace('T', ' ').slice(5, 16) : ''), selected: st === cur}))); if(!CAPS.length) ui.capList.append(h('option', {value: '', text: '3D에서 캡처하면 열립니다'})); }
function syncPanel(st){
  if(!ui || !st) return;
  Array.from(ui.viewSeg.children).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === st.view ? 'true' : 'false'));
  Array.from(ui.toolSeg.children).forEach(b => { b.setAttribute('aria-pressed', b.dataset.v === st.tool ? 'true' : 'false'); if(b.dataset.v === 'pick'){ b.hidden = !st.idImg; b.disabled = !st.idImg; } });
  const info = idInfo(st.cap); ui.sameKindLab.hidden = !st.idImg; ui.idNote.hidden = !info.note; ui.idNote.textContent = info.note; ui.exportNote.textContent = EXPORT_NOTE(!!st.idImg);
  Array.from(ui.maskSeg.children).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === st.maskType ? 'true' : 'false'));
  ui.sameKind.checked = st.sameKind; ui.brush.value = st.brush; ui.brushVal.textContent = st.brush;
  ui.view.dataset.tool = st.tool; ui.view.dataset.view = st.view; ui.cmpRow.hidden = st.view !== 'compare'; ui.cmp.value = Math.round(st.cmp * 1000);
  ui.badge.hidden = !st.ai; ui.undo.textContent = '되돌리기 ' + st.hist.size + '/' + MAX_UNDO; ui.undo.disabled = !st.hist.size;
  if(st.ai) ui.badge.textContent = badgeText(st.ai);
  const ext = !!(st.ai && st.ai.external); if(ui.refRow.hidden === ext){ ui.refRow.hidden = !ext; ui.refChk.checked = false; }
  ui.footNote.textContent = (st.ai ? 'Save PNG는 아래 여백에 "' + badgeText(st.ai) + '"을 함께 새깁니다. ' : '') + 'Save PNG는 원본 픽셀 크기로 같은 보정을 적용해 내려받습니다(프로젝트에는 저장하지 않음).';
  const hasRegion = maskU8(st, 'edit').count > 0, lab = scopeLabel(st.sel, st.entries, hasRegion), canSel = lab !== '전체';
  ui.scope.options[1].textContent = canSel ? lab : '선택 부위(없음)'; ui.scope.options[1].disabled = !canSel; ui.scope.value = canSel && st.scope === 'sel' ? 'sel' : 'all';
  ui.rows.forEach(r => r._sync && r._sync(st));
  const E = engine; ui.glNote.textContent = E && !E.gl ? 'WebGL을 쓸 수 없어 2D(JS)로 계산합니다. 반영이 느릴 수 있습니다.' : 'WebGL 보정 · 슬라이더를 움직이는 즉시 반영, 저장은 원본 크기에 같은 수식.';
  const n = st.W * st.H; ui.aiStat.textContent = '보호 ' + pct(maskU8(st, 'protect').count, n) + '% · 수정 ' + pct(exportEditCount(st), n) + '% (내보내기 마스크 기준)';
}
function renderAll(st){ if(!ui || st !== cur || !st.prevOrig) return; syncPanel(st); scheduleRender(st); redrawOverlay(st); }
function scheduleRender(st){ if(raf) return; raf = requestAnimationFrame(() => { raf = 0; if(st === cur && st.prevOrig) renderImage(st); }); }
function renderImage(st){
  const cv = ui.img, x = ui.ictx; if(cv.width !== st.prevW || cv.height !== st.prevH){ cv.width = st.prevW; cv.height = st.prevH; }
  if(st.view === 'before'){ x.drawImage(st.prevOrig, 0, 0); return; }
  let out = null;
  try{ const E = syncEngine(st); out = E && E.render(st.P, st.en, 1); }catch(e){ engine = null; try{ const E = syncEngine(st); out = E && E.render(st.P, st.en, 1); }catch(e2){ out = null; } }
  x.drawImage(out || st.prevBase, 0, 0);
  if(st.view === 'compare'){ const cx = Math.round(st.cmp * st.prevW); x.save(); x.beginPath(); x.rect(0, 0, cx, st.prevH); x.clip(); x.drawImage(st.prevOrig, 0, 0); x.restore(); }
  if(ui.glNote && engine) syncGlNote();
}
function syncGlNote(){ const E = engine; ui.glNote.textContent = E && !E.gl ? 'WebGL을 쓸 수 없어 2D(JS)로 계산합니다. 반영이 느릴 수 있습니다.' : 'WebGL 보정 · 슬라이더를 움직이는 즉시 반영, 저장은 원본 크기에 같은 수식.'; }
function fit(){
  const st = cur; if(!st || !ui || !root.isConnected || !st.prevOrig) return; const bw = ui.stage.clientWidth - 24, bh = ui.stage.clientHeight - 24; if(bw <= 0 || bh <= 0) return;
  const k = Math.min(bw / st.W, bh / st.H), cw = Math.max(1, Math.floor(st.W * k)), ch = Math.max(1, Math.floor(st.H * k));
  ui.view.style.width = cw + 'px'; ui.view.style.height = ch + 'px';
  const dpr = Math.min(2, window.devicePixelRatio || 1), ow = Math.round(cw * dpr), oh = Math.round(ch * dpr);
  if(ui.ovl.width !== ow || ui.ovl.height !== oh){ ui.ovl.width = ow; ui.ovl.height = oh; }
  redrawOverlay(st);
}
/* ── 겹침 그림: 마스크 색칠·테두리, 부위 윤곽, 다각형, 브러시 원, 비교 선 ── */
function idDisp(st){
  const o = ui.ovl, key = o.width + 'x' + o.height;
  if(st.dispKey !== key){ st.dispKey = key; st.dispCache = new Map(); const c = cvs(o.width, o.height), x = c.getContext('2d', {willReadFrequently: true}); x.imageSmoothingEnabled = false; x.drawImage(st.idImg, 0, 0, o.width, o.height); st.idDispData = x.getImageData(0, 0, o.width, o.height); }
  return st.idDispData;
}
function partDisp(st, hex){
  if(!st.idImg) return null; const d = idDisp(st); if(st.dispCache.has(hex)) return lruGet(st.dispCache, hex);
  const n = d.width * d.height, m = partMask(d.data, n, [hex]), im = new ImageData(d.width, d.height); let any = false;
  for(let i = 0; i < n; i++) if(m[i]){ any = true; const j = i * 4; im.data[j] = im.data[j + 1] = im.data[j + 2] = 255; im.data[j + 3] = 255; }
  const c = any ? cvs(d.width, d.height) : null; if(c) c.getContext('2d').putImageData(im, 0, 0); return lruSet(st.dispCache, hex, c, DISP_LRU);   /* 윤곽 캔버스는 최근 8부위만 */
}
function redrawOverlay(st){
  if(!ui) return; const o = ui.ovl, x = ui.octx, w = o.width, hh = o.height; x.clearRect(0, 0, w, hh); if(!st || !w || !hh) return;
  if(!tmp || tmp.width !== w || tmp.height !== hh) tmp = cvs(w, hh); const t = tmp.getContext('2d'), dpr = w / Math.max(1, o.clientWidth || w);
  const paint = (mask, color) => { t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, w, hh); t.drawImage(mask, 0, 0, w, hh); t.globalCompositeOperation = 'source-in'; t.fillStyle = color; t.fillRect(0, 0, w, hh); x.drawImage(tmp, 0, 0); };
  const ring = (mask, color, px) => { t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, w, hh); OFFS.forEach(([dx, dy]) => t.drawImage(mask, dx * px, dy * px, w, hh)); t.globalCompositeOperation = 'destination-out'; t.drawImage(mask, 0, 0, w, hh); t.globalCompositeOperation = 'source-in'; t.fillStyle = color; t.fillRect(0, 0, w, hh); x.drawImage(tmp, 0, 0); };
  const pOn = maskU8(st, 'protect').any > 0, eOn = maskU8(st, 'edit').any > 0;
  if(eOn) paint(st.mEdit, 'rgba(179,38,30,.4)');
  if(pOn){ x.globalCompositeOperation = 'destination-out'; x.drawImage(st.mProtect, 0, 0, w, hh); x.globalCompositeOperation = 'source-over'; paint(st.mProtect, 'rgba(0,0,0,.45)'); }   /* 겹치면 보호 우선 */
  if(eOn) ring(st.mEdit, '#b3261e', dpr);
  if(pOn) ring(st.mProtect, '#ffffff', dpr);
  st.sel.forEach(hx => { const m = partDisp(st, hx); if(m) ring(m, '#171819', 2 * dpr); });
  if(st.hover && !st.sel.has(st.hover.hex)){ const m = partDisp(st, st.hover.hex); if(m) ring(m, '#171819', dpr); }
  const sx = w / st.W, sy = hh / st.H, P = st.poly;
  if(P.pts.length){
    x.lineWidth = 1.5 * dpr; x.strokeStyle = '#171819'; x.setLineDash([6 * dpr, 4 * dpr]); x.beginPath(); P.pts.forEach((p, i) => i ? x.lineTo(p[0] * sx, p[1] * sy) : x.moveTo(p[0] * sx, p[1] * sy)); if(st.cursor && st.tool === 'poly') x.lineTo(st.cursor[0] * sx, st.cursor[1] * sy); x.stroke(); x.setLineDash([]);
    P.pts.forEach((p, i) => { x.beginPath(); x.arc(p[0] * sx, p[1] * sy, (i ? 6 : 8) * dpr, 0, Math.PI * 2); x.fillStyle = i ? '#fff' : '#171819'; x.fill(); x.lineWidth = 1.5 * dpr; x.strokeStyle = i ? '#171819' : '#fff'; x.stroke(); });
  }
  if((st.tool === 'brush' || st.tool === 'erase') && st.cursor){ x.beginPath(); x.arc(st.cursor[0] * sx, st.cursor[1] * sy, st.brush / 2 * sx, 0, Math.PI * 2); x.lineWidth = dpr; x.strokeStyle = st.tool === 'erase' ? '#b3261e' : '#171819'; x.stroke(); }
  if(st.view === 'compare'){ const cx = st.cmp * w; x.fillStyle = '#fff'; x.fillRect(cx - 1.5 * dpr, 0, 3 * dpr, hh); x.fillStyle = '#171819'; x.fillRect(cx - .5 * dpr, 0, dpr, hh); }
}
/* ── 포인터·키 ── */
const imgXY = (st, ev) => { const r = ui.ovl.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * st.W, (ev.clientY - r.top) / r.height * st.H]; };
const tolOf = (st, ev) => { const r = ui.ovl.getBoundingClientRect(); return (ev.pointerType === 'touch' ? 22 : 8) * st.W / Math.max(1, r.width); };   /* 터치 손잡이 44px */
function entryAt(st, x, y){ if(!st.idFull) return null; const px = Math.min(st.W - 1, Math.max(0, Math.round(x))), py = Math.min(st.H - 1, Math.max(0, Math.round(y))), j = (py * st.W + px) * 4, d = st.idFull.data; return st.byHex.get(hexOf(d[j], d[j + 1], d[j + 2])) || null; }
function maskCtx(st, type){ return type === 'protect' ? st.pctx : st.ectx; }
function dot(st, type, erase, p, size){ const x = maskCtx(st, type); x.save(); x.globalCompositeOperation = erase ? 'destination-out' : 'source-over'; x.fillStyle = '#fff'; x.beginPath(); x.arc(p[0], p[1], size / 2, 0, Math.PI * 2); x.fill(); x.restore(); }
function strokeTo(st, type, erase, a, b, size){ const x = maskCtx(st, type); x.save(); x.globalCompositeOperation = erase ? 'destination-out' : 'source-over'; x.strokeStyle = '#fff'; x.lineWidth = size; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); x.restore(); }
function bump(st, type){ if(type === 'protect') st.pRev++; else st.eRev++; }
function fillPoly(st, type, pts){ const x = maskCtx(st, type); x.save(); x.globalCompositeOperation = 'source-over'; x.fillStyle = '#fff'; x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); x.fill(); x.restore(); bump(st, type); }
function applyPoly(st){ const before = snapshot(st); fillPoly(st, st.maskType, st.poly.pts); Poly.escape(st.poly); if(st.maskType === 'edit') st.scope = 'sel'; commit(st, before); renderAll(st); }
function pickAt(st, x, y, shift){
  const e = entryAt(st, x, y), before = snapshot(st);
  if(!e){ if(!shift && st.sel.size){ st.sel.clear(); commit(st, before); renderAll(st); } return; }
  const hexes = st.sameKind ? sameKindHexes(st.entries, e, lookupPart) : [e.hex];
  if(shift){ const all = hexes.every(hx => st.sel.has(hx)); hexes.forEach(hx => all ? st.sel.delete(hx) : st.sel.add(hx)); } else st.sel = new Set(hexes);
  if(st.sel.size) st.scope = 'sel'; commit(st, before); renderAll(st);
}
function clearSelection(st){ const before = snapshot(st); st.sel.clear(); Poly.escape(st.poly); if(st.pRev){ st.pctx.clearRect(0, 0, st.W, st.H); bump(st, 'protect'); } if(st.eRev){ st.ectx.clearRect(0, 0, st.W, st.H); bump(st, 'edit'); } st.scope = 'all'; commit(st, before); renderAll(st); }
function bindPointer(){
  const o = ui.ovl;
  o.addEventListener('pointerdown', ev => {
    const st = cur; if(!st || ev.button !== 0 || st.view === 'before') return; try{ o.focus({preventScroll: true}); }catch(e){} const p = imgXY(st, ev); try{ o.setPointerCapture(ev.pointerId); }catch(e){}
    if(st.tool === 'poly') drag = {kind: 'poly', i: Poly.dragStart(st.poly, p[0], p[1], tolOf(st, ev)), moved: false, start: p};
    else if(st.tool === 'brush' || st.tool === 'erase'){ drag = {kind: 'brush', before: snapshot(st), last: p}; dot(st, st.maskType, st.tool === 'erase', p, st.brush); bump(st, st.maskType); redrawOverlay(st); }
    else if(st.tool === 'pick') drag = {kind: 'pick', start: p, moved: false, shift: ev.shiftKey};
    ev.preventDefault();
  });
  o.addEventListener('pointermove', ev => {
    const st = cur; if(!st) return; const p = imgXY(st, ev); st.cursor = p;
    if(drag){
      if(drag.kind === 'poly' && drag.i >= 0){ if(drag.moved || dist(drag.start, p) > tolOf(st, ev) / 2){ drag.moved = true; Poly.dragMove(st.poly, p[0], p[1]); } }
      else if(drag.kind === 'brush'){ strokeTo(st, st.maskType, st.tool === 'erase', drag.last, p, st.brush); drag.last = p; bump(st, st.maskType); }
      else if(dist(drag.start, p) > tolOf(st, ev)) drag.moved = true;
      redrawOverlay(st); return;
    }
    if(st.tool === 'pick' && st.idFull){
      const e = entryAt(st, p[0], p[1]); if(e !== st.hover){ st.hover = e; redrawOverlay(st); }
      ui.tip.hidden = !e; if(e){ const r = ui.view.getBoundingClientRect(); ui.tip.textContent = e.name || e.id; ui.tip.style.left = (ev.clientX - r.left) + 'px'; ui.tip.style.top = (ev.clientY - r.top) + 'px'; }
    } else if(st.tool === 'brush' || st.tool === 'erase' || (st.tool === 'poly' && st.poly.pts.length)) redrawOverlay(st);
  });
  const up = ev => {
    const st = cur; if(!st || !drag) return; const d = drag; drag = null; const p = imgXY(st, ev);
    if(d.kind === 'poly'){
      if(d.i >= 0){ Poly.dragEnd(st.poly); /* 점 위에서 움직이지 않고 뗀 것은 클릭: 첫 점이면 닫는다 */ if(!d.moved && d.i === 0 && ev.type === 'pointerup' && Poly.click(st.poly, p[0], p[1], tolOf(st, ev)) === 'closed'){ applyPoly(st); return; } redrawOverlay(st); }
      else if(ev.type === 'pointerup'){ const r = Poly.click(st.poly, p[0], p[1], tolOf(st, ev)); if(r === 'closed') applyPoly(st); else redrawOverlay(st); }
    } else if(d.kind === 'brush'){ st.snapCache = {}; const before = d.before; if(st.maskType === 'edit' && !(st.tool === 'erase')) st.scope = 'sel'; commit(st, before); renderAll(st); }
    else if(d.kind === 'pick' && !d.moved && ev.type === 'pointerup') pickAt(st, p[0], p[1], d.shift);
  };
  o.addEventListener('pointerup', up); o.addEventListener('pointercancel', up);
  o.addEventListener('pointerleave', () => { const st = cur; if(!st) return; st.cursor = null; if(st.hover){ st.hover = null; } ui.tip.hidden = true; redrawOverlay(st); });
  o.addEventListener('dblclick', ev => { const st = cur; if(!st || st.tool !== 'poly') return; const p = imgXY(st, ev); if(Poly.dblclick(st.poly, p[0], p[1], tolOf(st, ev))) applyPoly(st); ev.preventDefault(); });
  o.addEventListener('keydown', ev => {
    const st = cur; if(!st) return;
    if(ev.key === 'Enter' && st.tool === 'poly'){ if(Poly.enter(st.poly)) applyPoly(st); ev.preventDefault(); }
    else if(ev.key === 'Escape'){ Poly.escape(st.poly); st.hover = null; ui.tip.hidden = true; redrawOverlay(st); ev.preventDefault(); }
    else if((ev.key === 'Backspace' || ev.key === 'Delete') && st.tool === 'poly'){ Poly.backspace(st.poly); redrawOverlay(st); ev.preventDefault(); }
  });
}
/* ── Save PNG · 내보내기 · 불러오기 · 첨부 ── */
async function savePng(st){
  ui.save.disabled = true; if(engine && !engine.gl) say('WebGL이 없어 원본 크기 계산이 느립니다. 잠시 기다려 주세요.');
  try{
    await new Promise(r => setTimeout(r, 30));
    const c = renderFull(st), blob = await new Promise(r => c.toBlob(r, 'image/png')); if(!blob) throw new Error('blob');
    if(await download(blob, fileStem(st.cap.meta, projName()) + '-render.png')) say('PNG를 내려받았습니다(원본 크기 ' + st.W + '×' + st.H + ', 프로젝트에는 저장하지 않음).');
  }catch(e){ say('PNG를 만들지 못했습니다.'); } finally { ui.save.disabled = false; }
}
async function exportAll(st){
  try{
    const stem = fileStem(st.cap.meta, projName()), prot = maskU8(st, 'protect'), edit = maskU8(st, 'edit'), alpha = exportMaskAlpha(edit.u8, prot.u8, st.W, st.H);
    const mc = cvs(st.W, st.H), mx = mc.getContext('2d'), im = mx.createImageData(st.W, st.H); let editPx = 0; for(let i = 0; i < alpha.length; i++){ im.data[i * 4 + 3] = alpha[i]; if(!alpha[i]) editPx++; } mx.putImageData(im, 0, 0);
    const maskBlob = await new Promise(r => mc.toBlob(r, 'image/png'));
    const cam = {schema: 'klant-render-cam/1', name: stem, size: [st.W, st.H], cam: st.cap.cam, meta: st.cap.meta, idmap: st.cap.map, mask: {editPixels: editPx, protectPixels: prot.count, align16Pad: alignPad(st.W, st.H), rule: '알파 0 = 수정 영역(보호 제외), 255 = 보호·비선택·16px 정렬 여백(오른쪽·아래)'}, selectedParts: Array.from(st.sel), exportedAt: new Date().toISOString()};
    const files = [[blobOf(st.cap.beauty), stem + '-beauty.png'], st.cap.id ? [blobOf(st.cap.id), stem + '-id.png'] : null, [maskBlob, stem + '-mask.png'], [new Blob([JSON.stringify(cam, null, 1)], {type: 'application/json'}), stem + '-cam.json']].filter(Boolean);
    let n = 0; for(const [b, name] of files){ if(!(await download(b, name))) break; n++; }
    say(n + '개 파일을 내려받았습니다' + (editPx ? '' : ' (수정 영역이 없어 마스크는 전부 불투명)') + '.');
  }catch(e){ say('내보내기에 실패했습니다.'); }
}
async function importFile(st, file){
  const chk = checkImportFile(file); if(!chk.ok){ say(chk.reason); return; }
  let img = null; const url = URL.createObjectURL(file); try{ img = await loadImg(url); }catch(e){ img = null; } finally { URL.revokeObjectURL(url); }
  if(!img){ say('이미지를 읽지 못했습니다.'); return; }
  const sz = checkImportSize({w: img.naturalWidth, h: img.naturalHeight}, {w: st.W, h: st.H}); if(!sz.ok){ say(sz.reason); return; }
  if(ui && ui.refChk) ui.refChk.checked = false;   /* 새로 불러온 이미지는 매번 다시 고르게: '제안서 참고로 넣기' 체크를 푼다(개발3팀 B2) */
  const before = snapshot(st); st.ai = {img, name: file.name, size: file.size, at: Date.now(), task: null, external: true, noProposal: true}; buildPreview(st); st.view = 'compare'; commit(st, before); renderAll(st);
  say('완성 이미지를 After로 불러왔습니다. 원본과 대조해 가구 형상이 유지됐는지 확인하세요.');
}
async function attach(st){
  if(typeof S === 'undefined' || !S.cur){ say('열린 프로젝트가 없습니다.'); return; }
  ui.attach.disabled = true;
  try{
    await new Promise(r => setTimeout(r, 30));
    const full = renderFull(st), webp = supportsWebp(), type = webp ? 'image/webp' : 'image/jpeg';
    const enc = (side, q) => { const p = shrinkPlan(full.width, full.height, side), c = cvs(p.w, p.h), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, p.w, p.h); x.drawImage(full, 0, 0, p.w, p.h); return c.toDataURL(type, q); };
    const fit = fitUnder(enc, {side: ATTACH_SIDE, q: .84, maxLen: ATTACH_MAX}); if(!fit){ say('0.7MB 아래로 줄이지 못했습니다.'); return; }
    const plan = shrinkPlan(full.width, full.height, fit.side), imageRef = rid('i'); IMG.set(imageRef, fit.out); PEND.add(imageRef);   /* 저장소에는 프로젝트를 저장할 때 올린다(flushPending) */
    S.cur.renders = Array.isArray(S.cur.renders) ? S.cur.renders : [];
    S.cur.renders.push({id: rid('r'), imageRef, at: Date.now(), model: null, ...aiAttachFlags(st.ai, ui.refChk.checked), size: [plan.w, plan.h], format: webp ? 'webp' : 'jpeg', byteSize: dataUrlBytes(fit.out),   /* 실제 바이트. 옛 저장분의 bytes(글자 수)는 읽지 않는다 */
      source: {capturedAt: st.cap.meta.capturedAt || null, camera: st.cap.meta.camera || st.cap.cam || null, size: [st.W, st.H], sceneHash: st.cap.meta.sceneHash || null, projectId: st.cap.meta.projectId || null},
      adjust: {params: clone(st.P), enabled: Object.assign({}, st.en), scope: st.scope}});
    markEdited(); renderAttachList();
    say('프로젝트에 첨부했습니다(' + plan.w + '×' + plan.h + ', ' + Math.round(dataUrlBytes(fit.out) / 1024) + 'KB). "프로젝트 저장"을 눌러야 계정에 저장됩니다. ' + (!st.ai ? '제안서에는 넣지 않습니다.' : S.cur.renders[S.cur.renders.length - 1].noProposal ? (st.ai.external ? '불러온 이미지라 제안서에는 넣지 않습니다.' : '가구·소품 추가 결과라 제안서에는 넣지 않습니다.') : '다음 고객 제안부터 "참고(AI 실사화 · 실제 제품과 다를 수 있음)"로 들어갑니다.'));
  }catch(e){ say(e && e.code === 'quota_exceeded' ? '이 브라우저 저장 공간이 부족합니다.' : '첨부하지 못했습니다.'); } finally { ui.attach.disabled = false; }
}
/* 첨부·빼기 뒤 저장 상태 글까지 갱신(c_draw.js dwgMarkEdited와 같은 방식) */
function markEdited(){ if(typeof S !== 'undefined') S.dirty = true; if(typeof noteEdit === 'function') noteEdit(); if(typeof updateSaveStatus === 'function') updateSaveStatus(); }
function renderAttachList(){
  if(!ui) return; const ul = ui.attachList; ul.textContent = '';
  const list = (typeof S !== 'undefined' && S.cur && Array.isArray(S.cur.renders)) ? S.cur.renders : [];
  if(!list.length){ ul.append(h('li', {class: 'note', text: '첨부한 이미지가 없습니다.'})); return; }
  list.slice().reverse().forEach(r => {
    const im = h('img', {alt: 'Render 첨부'}); Store.getImage(r.imageRef).then(u => { if(safeImg(u)) im.src = u; }).catch(() => {});
    ul.append(h('li', null, im, h('div', null, h('b', {text: (r.ai ? 'AI 실사화' : '3D 보정') + ' · ' + day(r.at)}), h('span', {class: 'note', text: (Array.isArray(r.size) ? r.size.join('×') : '') + (r.ai ? ' · 실제 제품과 다를 수 있음' + (r.noProposal || !r.aiTask || r.aiTask === 'add' ? ' · 제안서 제외' : ' · 제안서 참고') : '')})),
      h('button', {type: 'button', class: 'btn sm quiet', text: '빼기', onclick: () => { S.cur.renders = S.cur.renders.filter(x => x !== r); markEdited(); dropAttached(r.imageRef); renderAttachList(); }})));
  });
}
/* ── AI 실행 연결(c_ai.js 패널이 부른다) ── */
/* 실행 입력: 원본 beauty PNG, 내보내기와 같은 마스크(알파 0 = 수정 영역), 선택 부위 이름, 카메라 보조값, 캡처 meta */
async function aiInputs(){
  const st = cur; if(!st || !st.img) return null;
  const prot = maskU8(st, 'protect'), edit = maskU8(st, 'edit'), alpha = exportMaskAlpha(edit.u8, prot.u8, st.W, st.H);
  const mc = cvs(st.W, st.H), mx = mc.getContext('2d'), im = mx.createImageData(st.W, st.H); let editPx = 0;
  for(let i = 0; i < alpha.length; i++){ im.data[i * 4 + 3] = alpha[i]; if(!alpha[i]) editPx++; } mx.putImageData(im, 0, 0);
  const mask = await new Promise(r => mc.toBlob(r, 'image/png'));
  const names = Array.from(st.sel).map(hx => { const e = (st.entries || []).find(x => x.hex === hx); return e && e.name; }).filter(x => typeof x === 'string' && x).map(x => x.slice(0, 60)).slice(0, 20);
  const fov = st.cap.cam && Number(st.cap.cam.fov), camHint = Number.isFinite(fov) ? {fov} : null;   /* 카메라는 화각만 보조값으로(좌표·프로젝트 정보는 보내지 않음) */
  return {image: st.cap.beauty, mask, editPx, W: st.W, H: st.H, parts: names, camHint, clientRef: {capturedAt: st.cap.meta.capturedAt || null, sceneHash: st.cap.meta.sceneHash || null, projectId: st.cap.meta.projectId || null}};
}
/* 결과 받기: 같은 크기만 After로, 기본 보기 Compare, 되돌리기 가능. 적용/취소 전까지 aiPending에 이전 상태를 둔다 */
async function aiResult(dataUrl, info){
  const st = cur; if(!st || typeof dataUrl !== 'string' || !/^data:image\/png;base64,/.test(dataUrl)) return false;
  let img = null; try{ img = await loadImg(dataUrl); }catch(e){ img = null; }
  if(!img || st !== cur){ say('AI 결과 이미지를 읽지 못했습니다.'); return false; }
  const sz = checkImportSize({w: img.naturalWidth, h: img.naturalHeight}, {w: st.W, h: st.H}); if(!sz.ok){ say(sz.reason); return false; }
  info = info || {};
  const before = snapshot(st); st.aiPending = before;
  st.ai = {img, name: 'AI', size: 0, at: Date.now(), task: info.task || 'photoreal', noProposal: !!info.noProposal, demo: !!info.demo, cost: Number(info.cost) || 0};
  buildPreview(st); st.view = 'compare'; commit(st, before); renderAll(st);
  return true;
}
/* 적용: 그대로 둔다. 취소: AI 결과 전 상태(이미지·보기)로 돌아간다(되돌리기 기록에 남김) */
function aiDecide(keep){
  const st = cur; if(!st || !st.aiPending) return false;
  const before = st.aiPending; st.aiPending = null;
  if(!keep){ const now = snapshot(st); st.ai = before.ai; st.view = before.view; buildPreview(st); commit(st, now); renderAll(st); }
  return true;
}
/* ── 공개 API ── */
/* 같은 캡처를 두 번 여는 경쟁(sendToRender의 open 직후 onStage('studio')가 KS.lastCapture로 다시 여는 경우)은 한 번으로 합친다 */
let opening = null;
function open(capture){
  const b = capture && (typeof capture === 'string' ? capture : capture.beauty);
  if(opening && opening.beauty === b) return opening.p;
  const p = openNow(capture), o = {beauty: b, p}; opening = o;
  return p.finally(() => { if(opening === o) opening = null; });
}
async function openNow(capture){
  const cap = normalizeCapture(capture); if(!cap){ say('캡처 자료가 없습니다.'); return false; }
  ensureMounted();
  let st = CAPS.find(c => c.cap.beauty === cap.beauty);
  if(!st){
    st = newState(cap);
    try{ await prepareState(st); }catch(e){ say('캡처 이미지를 읽지 못했습니다.'); return false; }
    CAPS.push(st); const lim = maxCaps(); while(CAPS.length > lim) CAPS.shift();
  }
  try{ await activate(st); }catch(e){ say('캡처 이미지를 읽지 못했습니다.'); return false; } if(root.classList.contains('st-temp')) root.hidden = false;
  return true;
}
let seenCapture = null;
const lastCap = () => typeof window !== 'undefined' && window.KS ? window.KS.lastCapture : null;
function capSync(isStudio){
  const last = lastCap(), r = captureStep(seenCapture, last, cur && cur.cap.beauty, isStudio);
  seenCapture = r.seen; return {act: r.act, last};
}
async function syncCapture(){
  const {act, last} = capSync(true);
  if(act === 'clear') clearCurrent(); else if(act === 'open') await open(last);
  return act;
}
function onStage(name){
  const {act, last} = capSync(name === 'studio');
  if(act === 'clear') clearCurrent();
  if(name !== 'studio'){ releasePreview(); return; }
  ensureMounted(); renderAttachList();
  if(cur && cur.img && !cur.prevOrig) buildPreview(cur);
  if(act === 'open') open(last); else if(cur) renderAll(cur); else showEmpty(true);
  requestAnimationFrame(fit);
}
function hookStage(){
  if(hooked || typeof window === 'undefined') return; hooked = true;
  const K = window.KS = window.KS || {}, prev = K.onStage;
  K.onStage = function(name){ if(typeof prev === 'function'){ try{ prev.apply(this, arguments); }catch(e){} } onStage(name); };
}
hookStage();
return Object.assign(API, {open, mount, onStage, syncCapture, aiInputs, aiResult, aiDecide, pending: PEND, current: () => cur, captures: CAPS});
})();
if(typeof window !== 'undefined'){ window.KS = window.KS || {}; window.KS.studio = RenderStudio; }
