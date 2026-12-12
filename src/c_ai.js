/* ───────── AI 실사화·부분 수정 클라이언트(KS.ai) — Render 2단계, 개발2팀 S2 ─────────
   중계 서버(functions/, 계약: 마스터 저장소 work/web-ai/relay-api-contract-2026-12-12.md)에 요청만 보낸다. 회사 키는 서버에만 있고 이 파일에는 없다.
   중계 주소(window.KLANT_AI_RELAY 또는 KS.ai.configure({relay}))가 없으면 모든 호출이 "AI 기능은 아직 켜지지 않았습니다" 오류(code: ai_off)로 끝나고
   네트워크 요청은 0건이다. 자동 재시도 없음(사람이 버튼으로 다시 실행), 동시 실행 1건(진행 중 버튼 잠금).
   공개 API(window.KS.ai):
     enabled() → 중계 주소가 설정됐는지
     estimate({kind:'photoreal'|'edit', width, height, quality}) → Promise<{estimate:{cost_usd,basis,model}, budget}>  (비용·한도 소모 없음)
     label(est) → '실행 · 약 $0.25' (est 없으면 '실행 · 약 $—')
     photoreal({image, prompt, light, preset, mask, camHint, parts, clientRef, quality}) → Promise<결과>  (.jobId, .cancel())
     edit({…photoreal 필드, mask(필수), task:'material'|'lighting'|'remove'|'add'}) → Promise<결과>
       결과 = {jobId, image:{mime:'image/png', b64}, meta:{…, ai:true}, noProposal}. task='add'(가구·소품 추가)는 서버 응답과 관계없이 noProposal:true.
       image·mask: PNG(Uint8Array·ArrayBuffer·Blob·'data:image/png;base64,…'). 마스크 알파 0 = 수정 가능 영역(1단계 내보내기 마스크와 같음).
     cancel() → 진행 중 작업 취소(이미 서버에 도착한 요청은 비용이 들 수 있다)
     jobs.list() → 이 화면에서 실행한 작업 요약, jobs.get(id) → 서버의 작업 상태(연결이 끊긴 뒤 결과 회수, 결과는 서버에 15분·1회)
     on(type, fn) → 해제 함수. type: 'progress' {jobId, kind, phase:'checking'|'sending'|'receiving'} · 'done' {jobId, result} · 'cancel' {jobId} · 'error' {jobId, code, message}
     toDataUrl(result) → 'data:image/png;base64,…' — 화면 연결은 c_studio.js의 "완성 이미지 불러오기" 경로(같은 크기만, AI 배지·PNG 각인, 제안서 제외)로 넘긴다.
   오류 객체: Error{code, message(한국어), retryable:false, retryAfter?}. 서버·공급사 원문은 보여주지 않고 code에 맞는 문구만 쓴다.
   Render 무대(#stageStudio)의 "AI 수정" 칸에 실행 패널을 스스로 붙인다(KS.onStage 연결). 실행 버튼은 중계 주소가 있거나 미리보기 시연(AI_DEMO)일 때만 켜진다.
   결과는 KS.studio.aiInputs()/aiResult()/aiDecide()로 Render 무대에 올린다(After·Compare·AI 배지·각인·적용/취소).
   앞부분(순수 로직)은 DOM 없이 node 시험(tests/ai-client.test.js)으로 검증한다. 전역은 RenderAI 와 window.KS.ai 만 만든다. */
const RenderAI = (() => {
/* 미리보기판 시연 표시. tools/build.js 가 --preview 빌드에서만 아래 주석 뒤 false를 true로 바꾼다(운영 빌드는 그대로 false — 시험이 확인).
   true이면: 서버·토큰·네트워크 없이 브라우저 안의 가짜 제공자가 원본에 톤 변환을 한 "예시 결과"를 만든다. 비용 0, "미리보기 시연 · 실제 AI 아님" 표시. */
const AI_DEMO = /*@ai-demo*/false;
const DEMO_NOTE = '미리보기 시연 · 실제 AI 아님';
const OFF = 'AI 기능은 아직 켜지지 않았습니다';
const LIMIT = {body: 10 * 1024 * 1024, prompt: 1000, camHint: 4096, clientRef: 1024, parts: 20, partName: 60, minPx: 655360, maxPx: 8294400};
const LIGHTS = ['day', 'evening', 'night'], QUALITY = ['low', 'medium', 'high'], TASKS = ['material', 'lighting', 'remove', 'add'], KINDS = ['photoreal', 'edit'];
const MSG = {
  ai_off: OFF + '. 중계 서버가 준비되면 켜집니다.',
  bad_request: '요청 내용이 빠졌거나 형식이 맞지 않습니다.',
  bad_size: '이미지 크기가 맞지 않습니다(가로·세로 16의 배수, 비율 1:3–3:1, 약 0.66–8.3백만 화소).',
  mask_mismatch: '마스크와 이미지의 크기가 다릅니다. 같은 캡처에서 만든 마스크를 쓰세요.',
  unauthenticated: '로그인이 필요합니다. 다시 로그인한 뒤 실행하세요.',
  forbidden: 'AI 기능은 관리자·작업자 계정만 쓸 수 있습니다.',
  origin_blocked: '허용되지 않은 주소에서 보낸 요청입니다.',
  job_not_found: '작업을 찾지 못했습니다(결과는 15분 동안 한 번만 받을 수 있습니다).',
  not_found: '중계 서버에 없는 기능입니다.',
  busy: '진행 중인 AI 작업이 있습니다. 끝난 뒤 다시 실행하세요.',
  too_large: '보낼 자료가 10MB를 넘습니다.',
  bad_media: 'PNG 이미지만 보낼 수 있습니다.',
  rate_limited: '요청이 너무 잦습니다. 잠시 뒤 다시 실행하세요.',
  provider_error: 'AI 서비스에서 오류가 났습니다. 이번 요청에도 비용이 들었을 수 있습니다. 필요하면 다시 실행하세요.',
  provider_timeout: 'AI 서비스가 제때 답하지 않았습니다. 이번 요청에도 비용이 들었을 수 있습니다. 필요하면 다시 실행하세요.',
  budget_exhausted: '이번 달 AI 예산을 다 썼습니다. 관리자에게 문의',
  maintenance: 'AI 기능 점검 중입니다. 잠시 뒤 다시 실행하세요.',
  cancelled: '취소했습니다. 이미 서버에 도착한 요청은 비용이 들 수 있습니다.',
  network: '중계 서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요.',
  bad_response: '중계 서버의 답을 읽지 못했습니다.',
  unknown: 'AI 작업을 처리하지 못했습니다.'
};
let cfg = {relay: null, fetch: null, getToken: null, demoRender: null};
const relayUrl = () => {
  const r = cfg.relay != null ? cfg.relay : (typeof window !== 'undefined' ? window.KLANT_AI_RELAY : null);
  if(typeof r !== 'string') return null; const t = r.trim();
  return /^https:\/\/[^\s/?#]+(\/[^\s?#]*)?$/.test(t) ? t.replace(/\/+$/, '') : null;
};
function fail(code, extra){ const e = new Error(MSG[code] || MSG.unknown); e.code = MSG[code] ? code : 'unknown'; e.retryable = false; if(extra) Object.assign(e, extra); return e; }

/* ── 이벤트 ── */
const LS = {progress: new Set(), done: new Set(), cancel: new Set(), error: new Set()};
function on(type, fn){ const s = LS[type]; if(!s || typeof fn !== 'function') return () => {}; s.add(fn); return () => s.delete(fn); }
function emit(type, d){ LS[type].forEach(fn => { try{ fn(d); }catch(e){} }); }

/* ── 입력 검사(서버 relay-core.js와 같은 규칙. 시험이 두 쪽을 같은 표로 대조한다) ── */
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
function pngSize(u8){
  if(!u8 || u8.length < 24 || PNG_SIG.some((b, i) => u8[i] !== b)) return null;
  if(String.fromCharCode(u8[12], u8[13], u8[14], u8[15]) !== 'IHDR') return null;
  const u32 = o => ((u8[o] << 24) >>> 0) + (u8[o + 1] << 16) + (u8[o + 2] << 8) + u8[o + 3];
  return {w: u32(16), h: u32(20)};
}
function sizeOk(w, h){
  if(!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0) return false;
  if(w % 16 || h % 16) return false; if(w > h * 3 || h > w * 3) return false;
  const px = w * h; return px >= LIMIT.minPx && px <= LIMIT.maxPx;
}
async function toBytes(x){
  if(x == null) return null;
  if(x instanceof Uint8Array) return x;
  if(x instanceof ArrayBuffer) return new Uint8Array(x);
  if(typeof x === 'string'){
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(x); if(!m) return new Uint8Array(0);
    const s = atob(m[1]), u = new Uint8Array(s.length); for(let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u;
  }
  if(typeof x.arrayBuffer === 'function') return new Uint8Array(await x.arrayBuffer());
  return new Uint8Array(0);
}
const textLen = s => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : String(s).length);
/* 텍스트 필드 검사 → 보낼 문자열 표(없는 필드는 빼고). 틀리면 fail('bad_request') */
function fieldsOf(kind, o){
  const f = {};
  if(o.prompt != null){ if(typeof o.prompt !== 'string' || o.prompt.length > LIMIT.prompt) throw fail('bad_request'); if(o.prompt.trim()) f.prompt = o.prompt; }
  const light = o.light == null ? 'day' : o.light; if(!LIGHTS.includes(light)) throw fail('bad_request'); f.light = light;
  const q = o.quality == null ? 'high' : o.quality; if(!QUALITY.includes(q)) throw fail('bad_request'); f.quality = q;
  if(o.preset != null){ if(typeof o.preset !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(o.preset)) throw fail('bad_request'); f.preset = o.preset; }
  if(o.camHint != null){ const s = typeof o.camHint === 'string' ? o.camHint : JSON.stringify(o.camHint); if(textLen(s) > LIMIT.camHint) throw fail('bad_request'); try{ JSON.parse(s); }catch(e){ throw fail('bad_request'); } f.camHint = s; }
  if(o.parts != null){ if(!Array.isArray(o.parts) || o.parts.length > LIMIT.parts || o.parts.some(p => typeof p !== 'string' || !p || p.length > LIMIT.partName)) throw fail('bad_request'); f.parts = JSON.stringify(o.parts); }
  if(o.clientRef != null){ const s = typeof o.clientRef === 'string' ? o.clientRef : JSON.stringify(o.clientRef); if(textLen(s) > LIMIT.clientRef) throw fail('bad_request'); f.clientRef = s; }
  if(kind === 'edit'){ if(!TASKS.includes(o.task)) throw fail('bad_request'); f.task = o.task; }
  return f;
}
/* 전체 검사: 텍스트 → 이미지(PNG·크기 규칙) → 마스크(PNG·같은 크기) → 10MB */
async function check(kind, o){
  if(!KINDS.includes(kind) || !o || typeof o !== 'object') throw fail('bad_request');
  const fields = fieldsOf(kind, o);
  if(o.image == null) throw fail('bad_request');
  const image = await toBytes(o.image), dim = pngSize(image); if(!dim) throw fail('bad_media');
  if(!sizeOk(dim.w, dim.h)) throw fail('bad_size');
  let mask = null;
  if(o.mask != null){ mask = await toBytes(o.mask); const md = pngSize(mask); if(!md) throw fail('bad_media'); if(md.w !== dim.w || md.h !== dim.h) throw fail('mask_mismatch'); }
  else if(kind === 'edit') throw fail('bad_request');
  let total = image.length + (mask ? mask.length : 0); for(const k in fields) total += textLen(fields[k]) + 200;
  if(total > LIMIT.body) throw fail('too_large');
  return {fields, image, mask, width: dim.w, height: dim.h};
}

/* ── 네트워크(중계 주소가 있을 때만) ── */
async function token(){
  let t = null;
  try{
    if(typeof cfg.getToken === 'function') t = await cfg.getToken();
    else if(typeof window !== 'undefined' && window.firebase && typeof window.firebase.auth === 'function'){
      const u = window.firebase.auth().currentUser; t = u ? await u.getIdToken() : null;
    }
  }catch(e){ t = null; }
  if(typeof t !== 'string' || !t) throw fail('unauthenticated');
  return t;
}
const fetchFn = () => { const f = cfg.fetch || (typeof fetch === 'function' ? fetch : null); if(!f) throw fail('network'); return f; };
async function readError(res){
  let code = 'unknown';
  try{ const b = await res.json(); if(b && b.error && typeof b.error.code === 'string' && MSG[b.error.code]) code = b.error.code; }catch(e){}
  if(code === 'unknown') code = ({401: 'unauthenticated', 403: 'forbidden', 404: 'not_found', 409: 'busy', 413: 'too_large', 415: 'bad_media', 429: 'rate_limited', 502: 'provider_error', 504: 'provider_timeout'})[res.status] || 'unknown';
  const ra = Number(res.headers && res.headers.get ? res.headers.get('Retry-After') : NaN);
  return fail(code, Number.isFinite(ra) && ra > 0 ? {retryAfter: ra} : null);
}
async function getJson(path){
  const base = relayUrl(); if(!base) throw fail('ai_off');
  const t = await token();
  let res; try{ res = await fetchFn()(base + path, {method: 'GET', headers: {Authorization: 'Bearer ' + t}}); }catch(e){ throw e && e.code ? e : fail('network'); }
  if(!res.ok) throw await readError(res);
  try{ return await res.json(); }catch(e){ throw fail('bad_response'); }
}

async function estimate(o){
  o = o || {};
  if(AI_DEMO) return {estimate: {cost_usd: 0, basis: 'demo', model: 'preview-demo'}, budget: null};
  if(!relayUrl()) throw fail('ai_off');
  const kind = o.kind || 'photoreal', w = o.width == null ? 2048 : o.width, h = o.height == null ? 1536 : o.height, q = o.quality || 'high';
  if(!KINDS.includes(kind) || !QUALITY.includes(q)) throw fail('bad_request');
  if(!sizeOk(w, h)) throw fail('bad_size');
  const b = await getJson('/v1/estimate?kind=' + kind + '&width=' + w + '&height=' + h + '&quality=' + q);
  if(!b || !b.estimate || !Number.isFinite(b.estimate.cost_usd)) throw fail('bad_response');
  return b;
}
const label = est => {
  if(AI_DEMO || (est && est.estimate && est.estimate.basis === 'demo')) return '실행 · 예시 · 실제 비용 아님';
  const c = est && (est.estimate ? est.estimate.cost_usd : est.cost_usd);
  return '실행 · 약 $' + (Number.isFinite(c) ? c.toFixed(2) : '—');
};

/* ── 미리보기 시연용 가짜 제공자(AI_DEMO일 때만). 네트워크 없음: 원본에 브라우저 필터로 톤을 바꾼 이미지를 만든다.
   부분 수정은 마스크의 수정 영역(알파 0)에만 적용한다. 진짜 AI가 아니므로 결과에 meta.demo=true, 비용 0 ── */
const DEMO_FILTER = {day: 'saturate(1.12) contrast(1.06) brightness(1.04)', evening: 'sepia(.35) saturate(1.2) brightness(.96)', night: 'brightness(.62) contrast(1.15) saturate(.85) hue-rotate(-12deg)',
  material: 'hue-rotate(28deg) saturate(1.3)', lighting: 'brightness(1.25) contrast(1.05)', remove: 'blur(6px) brightness(1.02)', add: 'sepia(.5) saturate(1.4)'};
const wait = (ms, isCancelled) => new Promise((res, rej) => { const t0 = Date.now(), tick = () => { if(isCancelled()) return rej(fail('cancelled')); if(Date.now() - t0 >= ms) return res(); setTimeout(tick, 50); }; tick(); });
async function demoRenderCanvas(req, light, task){
  const load = bytes => new Promise((res, rej) => { const u = URL.createObjectURL(new Blob([bytes], {type: 'image/png'})), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(fail('bad_response')); }; im.src = u; });
  const base = await load(req.image), W = req.width, H = req.height, cv = n => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const out = cv(), x = out.getContext('2d'); x.drawImage(base, 0, 0, W, H);
  const fx = cv(), fxx = fx.getContext('2d'); fxx.filter = DEMO_FILTER[task] || DEMO_FILTER[light] || DEMO_FILTER.day; fxx.drawImage(base, 0, 0, W, H); fxx.filter = 'none';
  if(req.mask){ const m = await load(req.mask); fxx.globalCompositeOperation = 'destination-out'; fxx.drawImage(m, 0, 0, W, H); fxx.globalCompositeOperation = 'source-over'; }
  x.drawImage(fx, 0, 0);
  return out.toDataURL('image/png').split(',')[1];
}
async function demoGenerate(kind, req, job, isCancelled){
  await wait(500, isCancelled); job.status = 'sending'; emit('progress', {jobId: job.id, kind, phase: 'sending'});
  await wait(1200, isCancelled); job.status = 'receiving'; emit('progress', {jobId: job.id, kind, phase: 'receiving'});
  const b64 = await (cfg.demoRender || demoRenderCanvas)(req, req.fields.light, req.fields.task);
  if(isCancelled()) throw fail('cancelled');
  if(typeof b64 !== 'string' || !b64) throw fail('bad_response');
  return {image: {mime: 'image/png', b64}, meta: {provider: 'demo', model: 'preview-demo', cost_usd: 0, cost_basis: 'demo', width: req.width, height: req.height, ai: true, demo: true, clientRef: req.fields.clientRef || null}};
}

/* ── 실행 ── */
const JOBS = []; let active = null, seq = 0;
const newId = () => {
  const c = typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto.getRandomValues(new Uint8Array(12)) : null;
  return 'j' + (c ? Array.from(c, b => b.toString(16).padStart(2, '0')).join('') : Date.now().toString(36) + (++seq).toString(36) + Math.random().toString(36).slice(2, 10));
};
function run(kind, o){
  const job = {id: newId(), kind, task: o && o.task, status: 'checking', at: Date.now(), code: null};
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null; let userCancel = false;
  const p = (async () => {
    if(!AI_DEMO && !relayUrl()) throw fail('ai_off');
    if(active) throw fail('busy');
    active = job; JOBS.push(job); while(JOBS.length > 20) JOBS.shift();
    emit('progress', {jobId: job.id, kind, phase: 'checking'});
    const req = await check(kind, o);
    if(AI_DEMO){ const b = await demoGenerate(kind, req, job, () => userCancel); return {jobId: job.id, image: b.image, meta: b.meta, noProposal: kind === 'edit' && o.task === 'add'}; }
    const t = await token();
    if(userCancel) throw fail('cancelled');
    const fd = new FormData();
    fd.append('image', new Blob([req.image], {type: 'image/png'}), 'image.png');
    if(req.mask) fd.append('mask', new Blob([req.mask], {type: 'image/png'}), 'mask.png');
    for(const k in req.fields) fd.append(k, req.fields[k]);
    fd.append('jobId', job.id);
    job.status = 'sending'; emit('progress', {jobId: job.id, kind, phase: 'sending'});
    let res;
    try{ res = await fetchFn()(relayUrl() + '/v1/' + kind, {method: 'POST', headers: {Authorization: 'Bearer ' + t}, body: fd, signal: ctl ? ctl.signal : undefined}); }
    catch(e){ throw userCancel ? fail('cancelled') : (e && e.code ? e : fail('network')); }
    job.status = 'receiving'; emit('progress', {jobId: job.id, kind, phase: 'receiving'});
    if(!res.ok) throw await readError(res);
    let b; try{ b = await res.json(); }catch(e){ throw userCancel ? fail('cancelled') : fail('bad_response'); }
    if(!b || !b.image || b.image.mime !== 'image/png' || typeof b.image.b64 !== 'string' || !b.image.b64 || !b.meta || typeof b.meta !== 'object') throw fail('bad_response');
    const meta = Object.assign({}, b.meta, {ai: true});
    const noProposal = kind === 'edit' && (o.task === 'add' || b.noProposal === true);
    return {jobId: job.id, image: {mime: 'image/png', b64: b.image.b64}, meta, noProposal};
  })();
  const out = p.then(r => { job.status = 'done'; if(active === job) active = null; emit('done', {jobId: job.id, result: r}); return r; },
    e => {
      const err = e && e.code ? e : fail('unknown');
      /* 이 작업이 실제로 시작됐으면(목록에 있음) 서버 409 busy를 포함해 어떤 오류든 진행 중 표시를 푼다. 탭 안 잠금(시작 전 busy)·ai_off는 다른 작업을 건드리지 않는다 */
      if(active === job) active = null;
      if(JOBS.includes(job)){ job.status = err.code === 'cancelled' ? 'cancelled' : 'failed'; job.code = err.code; }
      if(err.code === 'cancelled') emit('cancel', {jobId: job.id}); else emit('error', {jobId: job.id, code: err.code, message: err.message});
      throw err;
    });
  out.jobId = job.id;
  out.cancel = () => { if(job.status === 'done' || job.status === 'failed' || job.status === 'cancelled') return false; userCancel = true; if(ctl) ctl.abort(); return true; };
  job.cancel = out.cancel;
  return out;
}
const photoreal = o => run('photoreal', o), edit = o => run('edit', o);
function cancel(){ return active && typeof active.cancel === 'function' ? active.cancel() : false; }
const jobs = {
  list: () => JOBS.map(j => ({id: j.id, kind: j.kind, task: j.task, status: j.status, at: j.at, code: j.code})),
  get: async id => {
    if(AI_DEMO || !relayUrl()) throw fail(AI_DEMO ? 'job_not_found' : 'ai_off');
    if(typeof id !== 'string' || !/^j[0-9a-z]{6,40}$/.test(id)) throw fail('job_not_found');
    return getJson('/v1/jobs/' + id);
  }
};
const toDataUrl = r => 'data:image/png;base64,' + (r && r.image ? r.image.b64 : '');
function configure(o){ o = o || {}; cfg = Object.assign({}, cfg, o); return API; }
const API = {OFF, MSG, LIMIT, LIGHTS, QUALITY, TASKS, DEMO: AI_DEMO, DEMO_NOTE, enabled: () => AI_DEMO || !!relayUrl(), configure, estimate, label, photoreal, edit, cancel, jobs, on, toDataUrl, pngSize, sizeOk, check};
if(typeof document === 'undefined') return API;

/* ── 화면: Render 무대의 "AI 수정" 칸 끝에 붙는 실행 패널 ──
   중계 주소가 있거나(운영) 미리보기 시연일 때만 실행 버튼이 켜진다. 결과는 KS.studio.aiResult로 After·Compare에 올리고 적용/취소를 고른다. */
const KINDS_UI = [['photoreal', '실사화(전체)'], ['material', '부분 수정 · 재질'], ['lighting', '부분 수정 · 조명'], ['remove', '부분 수정 · 지우기'], ['add', '부분 수정 · 가구·소품 추가']];
let panel = null, runP = null;
const studio = () => (typeof window !== 'undefined' && window.KS && window.KS.studio) || null;
function mountPanel(){
  const host = document.querySelector('#stageStudio .st-ai') || document.querySelector('#stageStudio');
  if(!host) return null;
  if(panel && host.contains(panel.root)) return panel;
  const P = {};
  P.demo = h('p', {id: 'aiDemoMark', role: 'note', style: 'border:1px solid var(--ink);border-radius:4px;padding:4px 8px;font-weight:600;font-size:var(--fs-small);margin:0 0 8px', text: DEMO_NOTE + ' — 브라우저에서 원본 톤만 바꾼 예시 결과입니다. 비용 없음.'});
  P.title = h('h3', {id: 'aiRelayTitle', style: 'font-size:var(--fs-big);font-weight:600;margin:0 0 6px'});
  P.st = h('p', {class: 'note', id: 'aiRelayState', role: 'status'});
  P.kind = h('select', {class: 'inp', id: 'aiKind', 'aria-label': 'AI 작업 종류', style: 'width:100%'}); KINDS_UI.forEach(([v, t]) => P.kind.append(h('option', {value: v, text: t})));
  P.light = h('select', {class: 'inp', id: 'aiLight', 'aria-label': '조명', style: 'width:100%'}); [['day', '낮'], ['evening', '저녁'], ['night', '밤']].forEach(([v, t]) => P.light.append(h('option', {value: v, text: t})));
  P.prompt = h('textarea', {class: 'area', id: 'aiPrompt', maxlength: 1000, rows: 3, placeholder: '요청(선택): 예) 오크 원목 질감, 따뜻한 저녁 분위기', style: 'width:100%;font-size:var(--fs-small)'});
  P.kindNote = h('p', {class: 'note'});
  P.cost = h('p', {class: 'note', id: 'aiRelayCost'});
  P.run = h('button', {type: 'button', class: 'btn sm primary', id: 'aiRelayRun', disabled: true, text: label(null), onclick: () => start()});
  P.stop = h('button', {type: 'button', class: 'btn sm quiet', id: 'aiRelayCancel', hidden: true, text: '실행 취소', onclick: () => cancel()});
  P.prog = h('p', {class: 'note', id: 'aiRelayProgress', role: 'status', 'aria-live': 'polite'});
  P.keep = h('button', {type: 'button', class: 'btn sm primary', id: 'aiKeep', text: '적용', onclick: () => decide(true)});
  P.drop = h('button', {type: 'button', class: 'btn sm', id: 'aiDrop', text: '취소(원래대로)', onclick: () => decide(false)});
  P.decide = h('div', {id: 'aiDecide', hidden: true, style: 'display:flex;gap:8px;margin-top:6px'}, P.keep, P.drop);
  P.kind.addEventListener('change', syncKind);
  const field = (t, el) => h('label', {style: 'display:block;margin:6px 0;font-size:var(--fs-small)'}, h('span', {class: 'note', text: t}), el);
  P.root = h('section', {id: 'aiRelayPanel', class: 'ai-relay', 'aria-labelledby': 'aiRelayTitle', style: 'margin-top:16px;padding-top:12px;border-top:1px solid var(--line)'},
    P.demo, P.title, P.st, field('작업', P.kind), field('조명', P.light), field('요청', P.prompt), P.kindNote, P.cost,
    h('div', {style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap'}, P.run, P.stop), P.prog, P.decide,
    h('p', {class: 'note', text: '결과에는 AI 배지가 붙고 저장 PNG에 표시가 새겨집니다. 프로젝트에 첨부한 AI 이미지는 고객 제안에 "참고(AI 실사화 · 실제 제품과 다를 수 있음)"로 들어가며, "가구·소품 추가" 결과는 제안서·견적에 넣지 않습니다.'}));
  host.append(P.root); panel = P; syncKind(); return panel;
}
function syncKind(){
  if(!panel) return; const k = panel.kind.value;
  panel.kindNote.textContent = k === 'photoreal' ? '전체 이미지를 실사처럼 바꿉니다. 가구의 형태·치수·배치·색은 유지하도록 요청합니다.'
    : '이미지 위에 칠한 수정(빨강) 영역만 바꿉니다. 보호(검정)는 그대로 둡니다.' + (k === 'add' ? ' 가구·소품 추가 결과는 제안서·견적에 넣지 않습니다.' : '');
}
const busyUi = on => { if(!panel) return; panel.run.disabled = on || !API.enabled();   /* 캡처가 없으면 start()가 안내한다 */ panel.stop.hidden = !on; panel.kind.disabled = panel.light.disabled = panel.prompt.disabled = on; };
const PHASE = {checking: '입력 확인 중…', sending: AI_DEMO ? '예시 결과 만드는 중…' : '보내는 중…', receiving: AI_DEMO ? '마무리 중…' : 'AI가 만드는 중(10–60초)…'};
async function start(){
  const S2 = studio(); if(!panel || runP || !S2) return;
  const k = panel.kind.value, edit = k !== 'photoreal';
  panel.decide.hidden = true; panel.prog.textContent = PHASE.checking; busyUi(true);
  let inp = null; try{ inp = await S2.aiInputs(); }catch(e){ inp = null; }
  if(!inp){ panel.prog.textContent = '열린 캡처가 없습니다.'; busyUi(false); return; }
  if(edit && !inp.editPx){ panel.prog.textContent = '부분 수정은 먼저 이미지 위에 수정(빨강) 영역을 칠하세요.'; busyUi(false); return; }
  const o = {image: inp.image, light: panel.light.value, prompt: panel.prompt.value || undefined, clientRef: inp.clientRef, camHint: inp.camHint || undefined, parts: inp.parts && inp.parts.length ? inp.parts : undefined};
  if(edit){ o.mask = inp.mask; o.task = k; }
  const p = edit ? API.edit(o) : API.photoreal(o); runP = p;
  try{
    const r = await p;
    const ok = await S2.aiResult(toDataUrl(r), {task: edit ? k : 'photoreal', noProposal: r.noProposal, demo: !!r.meta.demo, cost: r.meta.cost_usd});
    panel.prog.textContent = ok ? (r.meta.demo ? '예시 결과를 After에 올렸습니다(' + DEMO_NOTE + ', 비용 0). Compare로 원본과 대조한 뒤 적용 또는 취소하세요.'
      : '결과를 After에 올렸습니다(비용 약 $' + Number(r.meta.cost_usd || 0).toFixed(2) + '). Compare로 원본과 대조한 뒤 적용 또는 취소하세요.') : '결과를 화면에 올리지 못했습니다.';
    panel.decide.hidden = !ok;
  }catch(e){ panel.prog.textContent = e && e.message ? e.message : MSG.unknown; }
  finally{ if(runP === p) runP = null; busyUi(false); }
}
function decide(keep){ const S2 = studio(); if(S2 && S2.aiDecide(keep)){ panel.decide.hidden = true; panel.prog.textContent = keep ? '적용했습니다. "프로젝트에 첨부"로 저장할 수 있습니다.' : '취소했습니다. 원래 이미지로 돌아갔습니다.'; } }
on('progress', d => { if(panel && runP && PHASE[d.phase]) panel.prog.textContent = PHASE[d.phase]; });
let reqSeq = 0;
function refreshPanel(){
  const p = mountPanel(); if(!p) return;
  const on = API.enabled();
  p.demo.hidden = !AI_DEMO; p.title.textContent = on ? 'AI 실사화' : 'AI 실사화 (준비 중)';
  busyUi(!!runP);
  if(!on){ p.st.textContent = OFF + '(중계 서버 주소 미설정).'; p.cost.textContent = '예상 비용: 중계 서버 연결 뒤 표시합니다.'; p.run.textContent = label(null); return; }
  p.st.textContent = AI_DEMO ? '미리보기 시연: 서버에 보내지 않고 이 브라우저 안에서 예시 결과를 만듭니다.' : '실행 버튼을 누를 때만 비용이 듭니다(진행 중에는 버튼이 잠깁니다).';
  if(AI_DEMO){ p.run.textContent = label(null); p.cost.textContent = '비용: 예시 · 실제 비용 아님'; return; }
  p.cost.textContent = '예상 비용을 확인하는 중…'; const my = ++reqSeq;
  estimate({kind: 'photoreal'}).then(e => { if(my !== reqSeq) return; p.run.textContent = label(e); p.cost.textContent = '예상 비용(2048×1536, 추정): 약 $' + e.estimate.cost_usd.toFixed(2); },
    e => { if(my === reqSeq){ p.cost.textContent = '예상 비용을 받지 못했습니다: ' + e.message; p.run.textContent = label(null); } });
}
(function hookStage(){
  if(typeof window === 'undefined') return;
  const K = window.KS = window.KS || {}, prev = K.onStage;
  K.onStage = function(name){ if(typeof prev === 'function'){ try{ prev.apply(this, arguments); }catch(e){} } if(name === 'studio'){ try{ refreshPanel(); }catch(e){} } };
})();
return API;
})();
if(typeof window !== 'undefined'){ window.KS = window.KS || {}; window.KS.ai = RenderAI; }
