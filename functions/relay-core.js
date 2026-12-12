'use strict';
/* AI 중계 서버의 요청 처리(순수 로직) — Render 2단계, 개발2팀 S2.
   플랫폼과 무관하다: Firebase Functions(index.js)든 Cloudflare Worker든 요청을 {method, path, headers, query, body(Uint8Array)}로 바꿔
   handle()에 넘기고, 돌려받은 {status, headers, body(문자열)}를 그대로 응답하면 된다. 외부 의존성 없음(Node 20·Workers 공통 API만).
   계약: 마스터 저장소 work/web-ai/relay-api-contract-2026-12-12.md (엔드포인트·인증·한도·오류 코드).
   주입(deps):
     verifyIdToken(token) → {uid}            Firebase ID 토큰 검증(서명·aud·iss·만료). 실패하면 throw.
     getMemberDocs(uid) → {setup, profile}   firestore.rules 와 같은 기준으로 판별할 문서 두 개(meta/setup, users/{uid}). 없으면 null.
     store                                   한도·예산 카운터(memoryStore 또는 firestore-store.js). read(uid, now), transact(uid, now, fn).
     provider.generate(input, {signal}) → {b64, mime, width, height, costUsd?, requestId?}   공급사 호출. 시험은 가짜 제공자.
     getApiKey() → 문자열                    회사 키(서버 비밀값에서만). 이 파일은 키를 읽기만 해서 제공자에 넘긴다.
     hashUid(uid) → 문자열                   로그용 uid 해시.
     log(entry)                              로그. 허용 필드만 넘긴다(이미지·마스크·프롬프트·camHint·parts·clientRef 본문 없음).
     now() → ms, jobs(선택, 기본 메모리)
   설정(config): 아래 DEFAULTS. 한도 숫자는 [추정] 초기 제안값(사장 결정 #2), 요율(rates)은 코드에 없고 설정으로만 받는다(없으면 maintenance). */

const DEFAULTS = {
  allowedOrigins: ['https://js880621-svg.github.io'],
  maxBody: 10 * 1024 * 1024,
  perMinute: 3, perDay: 30, globalPerDay: 100,          // [추정] 계약 §2 초기 제안값
  monthCapUsd: 75,                                      // [추정] 계약 §2 초기 제안값
  rates: null,                                          // {photoreal:{low,medium,high}, edit:{…}} USD/장(2048×1536 기준). 코드에 넣지 않는다.
  ratesBasePx: 2048 * 1536,
  model: '',                                            // 서버 설정값(응답 meta.model)
  provider: 'openai',
  timeoutMs: 90000,
  inflightStaleMs: 5 * 60 * 1000,                       // 서버가 죽어 inflight가 남았을 때 풀어 주는 시간
  jobTtlMs: 15 * 60 * 1000,
  tzOffsetMin: 9 * 60,                                  // 일·월 경계는 한국 시간
  settleTries: 3,                                       // 정산 트랜잭션 재시도 횟수
  readPerMinute: 30,                                    // estimate·jobs 조회 한도(uid당, 인스턴스 메모리) — 개발3팀 R3
  maintenance: false
};
const LIMIT = {prompt: 1000, camHint: 4096, clientRef: 1024, parts: 20, partName: 60, minPx: 655360, maxPx: 8294400};
const LIGHTS = ['day', 'evening', 'night'], QUALITY = ['low', 'medium', 'high'], TASKS = ['material', 'lighting', 'remove', 'add'];

const ERR = {
  bad_request: [400, '요청 내용이 빠졌거나 형식이 맞지 않습니다.'],
  bad_size: [400, '이미지 크기가 맞지 않습니다(가로·세로 16의 배수, 비율 1:3–3:1, 화소 수 범위).'],
  mask_mismatch: [400, '마스크와 이미지의 크기가 다릅니다.'],
  unauthenticated: [401, '로그인이 필요합니다.'],
  forbidden: [403, 'AI 기능은 관리자·작업자 계정만 쓸 수 있습니다.'],
  origin_blocked: [403, '허용되지 않은 주소에서 보낸 요청입니다.'],
  job_not_found: [404, '작업을 찾지 못했습니다.'],
  not_found: [404, '없는 기능입니다.'],
  busy: [409, '진행 중인 AI 작업이 있습니다.'],
  too_large: [413, '요청이 10MB를 넘습니다.'],
  bad_media: [415, 'PNG 이미지만 보낼 수 있습니다.'],
  rate_limited: [429, '요청이 너무 잦습니다. 잠시 뒤 다시 시도하세요.'],
  provider_error: [502, 'AI 서비스에서 오류가 났습니다. 이번 요청에도 비용이 들었을 수 있습니다. 필요하면 다시 실행하세요.'],
  provider_timeout: [504, 'AI 서비스가 제때 답하지 않았습니다. 이번 요청에도 비용이 들었을 수 있습니다. 필요하면 다시 실행하세요.'],
  budget_exhausted: [503, '이번 달 AI 예산을 다 썼습니다. 관리자에게 문의'],
  maintenance: [503, 'AI 기능 점검 중입니다.']
};
class RelayError extends Error { constructor(code, extra){ super(code); this.code = ERR[code] ? code : 'bad_request'; if(extra) Object.assign(this, extra); } }
const err = (code, extra) => new RelayError(code, extra);

/* ── 역할: firestore.rules 의 isOwner()/isActive()/isAdmin()/isMember() 와 같은 기준 ──
   isOwner  = meta/setup.owner == uid
   isActive = users/{uid} 가 있고 active == true
   isAdmin  = isOwner || (isActive && role == 'admin')
   isMember = isOwner || isActive          ← AI 사용 허용 기준(관리자·작업자) */
function memberOf(uid, setup, profile){
  const owner = !!(setup && typeof setup.owner === 'string' && setup.owner === uid);
  const active = !!(profile && profile.active === true);
  return {member: owner || active, admin: owner || (active && profile.role === 'admin')};
}

/* ── 크기·형식 ── */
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

/* ── multipart/form-data 해석(Uint8Array → {fields, files}). 파일 바이트는 복사하지 않고 잘라서 쓴다 ── */
const enc = new TextEncoder(), dec = new TextDecoder();
function indexOf(hay, needle, from){
  const n = needle.length, last = hay.length - n, f = needle[0];
  outer: for(let i = from; i <= last; i++){ if(hay[i] !== f) continue; for(let j = 1; j < n; j++) if(hay[i + j] !== needle[j]) continue outer; return i; }
  return -1;
}
function parseMultipart(body, contentType){
  const m = /^multipart\/form-data\s*;.*boundary=(?:"([^"]+)"|([^\s;]+))/i.exec(contentType || '');
  if(!m || !(body instanceof Uint8Array)) throw err('bad_request');
  const delim = enc.encode('--' + (m[1] || m[2])), fields = {}, files = {};
  let pos = indexOf(body, delim, 0); if(pos < 0) throw err('bad_request');
  for(let guard = 0; guard < 64; guard++){
    pos += delim.length;
    if(body[pos] === 0x2d && body[pos + 1] === 0x2d) return {fields, files};          // 끝 표시 "--"
    if(body[pos] === 0x0d && body[pos + 1] === 0x0a) pos += 2; else throw err('bad_request');
    const he = indexOf(body, enc.encode('\r\n\r\n'), pos); if(he < 0) throw err('bad_request');
    const head = dec.decode(body.subarray(pos, he)), start = he + 4;
    const next = indexOf(body, enc.encode('\r\n--' + (m[1] || m[2])), start); if(next < 0) throw err('bad_request');
    const cd = /content-disposition:\s*form-data\s*;([^\r\n]*)/i.exec(head); if(!cd) throw err('bad_request');
    const name = /\bname="([^"]*)"/i.exec(cd[1]), isFile = /\bfilename="/i.test(cd[1]);
    if(!name) throw err('bad_request');
    const part = body.subarray(start, next);
    if(Object.prototype.hasOwnProperty.call(fields, name[1]) || Object.prototype.hasOwnProperty.call(files, name[1])) throw err('bad_request');
    if(isFile) files[name[1]] = part; else fields[name[1]] = dec.decode(part);
    pos = next + 2;
  }
  throw err('bad_request');
}

/* ── 요청 검사(클라이언트 src/c_ai.js 와 같은 규칙) → 공급사 입력 ── */
const textLen = s => enc.encode(s).length;
function checkInput(kind, form){
  const f = form.fields, image = form.files.image, mask = form.files.mask || null;
  const allowed = ['prompt', 'light', 'preset', 'camHint', 'parts', 'clientRef', 'quality', 'jobId', 'task'];
  if(Object.keys(f).some(k => !allowed.includes(k)) || Object.keys(form.files).some(k => k !== 'image' && k !== 'mask')) throw err('bad_request');
  if(!image) throw err('bad_request');
  const prompt = f.prompt == null ? '' : f.prompt; if(prompt.length > LIMIT.prompt) throw err('bad_request');
  const light = f.light == null ? 'day' : f.light; if(!LIGHTS.includes(light)) throw err('bad_request');
  const quality = f.quality == null ? 'high' : f.quality; if(!QUALITY.includes(quality)) throw err('bad_request');
  const preset = f.preset == null ? null : f.preset; if(preset != null && !/^[a-z0-9_-]{1,32}$/.test(preset)) throw err('bad_request');
  let camHint = null; if(f.camHint != null){ if(textLen(f.camHint) > LIMIT.camHint) throw err('bad_request'); try{ camHint = JSON.parse(f.camHint); }catch(e){ throw err('bad_request'); } }
  let parts = []; if(f.parts != null){ try{ parts = JSON.parse(f.parts); }catch(e){ throw err('bad_request'); } if(!Array.isArray(parts) || parts.length > LIMIT.parts || parts.some(p => typeof p !== 'string' || !p || p.length > LIMIT.partName)) throw err('bad_request'); }
  const clientRef = f.clientRef == null ? null : f.clientRef; if(clientRef != null && textLen(clientRef) > LIMIT.clientRef) throw err('bad_request');
  const jobId = f.jobId == null ? null : f.jobId; if(jobId != null && !/^j[0-9a-z]{6,40}$/.test(jobId)) throw err('bad_request');
  let task = null;
  if(kind === 'edit'){ task = f.task; if(!TASKS.includes(task)) throw err('bad_request'); if(!mask) throw err('bad_request'); }
  else if(f.task != null) throw err('bad_request');
  const dim = pngSize(image); if(!dim) throw err('bad_media');
  if(!sizeOk(dim.w, dim.h)) throw err('bad_size');
  if(mask){ const md = pngSize(mask); if(!md) throw err('bad_media'); if(md.w !== dim.w || md.h !== dim.h) throw err('mask_mismatch'); }
  return {kind, task, image, mask, width: dim.w, height: dim.h, prompt, light, quality, preset, camHint, parts, clientRef, jobId};
}

/* 서버가 붙이는 고정 앞머리(클라이언트가 뺄 수 없다)와 보조 문장. camHint는 숫자 몇 개만 문장으로 바꾸고 좌표·프로젝트 정보는 보내지 않는다 */
const PREFIX = 'Keep every object exactly as given: the same shapes, dimensions, positions, layout and colors. Do not move, resize, add or remove furniture unless the task below says so. Photorealistic interior photograph.';
const LIGHT_TXT = {day: 'Soft natural daylight.', evening: 'Warm evening light, lamps on.', night: 'Night, interior lighting only.'};
const TASK_TXT = {material: 'Task: change only the material or finish inside the editable area.', lighting: 'Task: change only the lighting inside the editable area.', remove: 'Task: remove the object inside the editable area and fill in the background naturally.', add: 'Task: add the described furniture or decor inside the editable area.'};
function camText(c){
  if(!c || typeof c !== 'object') return '';
  const out = [], n = v => typeof v === 'number' && Number.isFinite(v);
  if(n(c.fov) && c.fov >= 10 && c.fov <= 120) out.push('vertical field of view ' + Math.round(c.fov) + ' degrees');
  const eye = n(c.eyeHeightMm) ? c.eyeHeightMm : (n(c.eye_mm) ? c.eye_mm : null); if(eye != null && eye >= 0 && eye <= 5000) out.push('camera height ' + Math.round(eye) + ' mm');
  if(typeof c.view === 'string' && /^[a-z-]{1,20}$/.test(c.view)) out.push(c.view + ' view');
  return out.length ? 'Camera: ' + out.join(', ') + '.' : '';
}
function buildPrompt(input){
  const p = [PREFIX, LIGHT_TXT[input.light] || ''];
  if(input.task) p.push(TASK_TXT[input.task]);
  if(input.preset) p.push('Style preset: ' + input.preset + '.');
  const cam = camText(input.camHint); if(cam) p.push(cam);
  if(input.parts && input.parts.length) p.push('Parts in the editable area: ' + input.parts.join(', ') + '.');
  if(input.prompt.trim()) p.push('Request: ' + input.prompt.trim());
  return p.filter(Boolean).join(' ');
}

/* ── 비용(마이크로달러 정수로 계산해 소수 오차를 막는다) ── */
const toMicro = usd => Math.round(usd * 1e6), toUsd = mu => Math.round(mu) / 1e6;
function estimateMicro(cfg, kind, quality, w, h){
  const r = cfg.rates && cfg.rates[kind] && cfg.rates[kind][quality];
  if(typeof r !== 'number' || !Number.isFinite(r) || r <= 0) return null;
  return Math.max(1, Math.round(toMicro(r) * (w * h) / cfg.ratesBasePx));       // [추정] 화소 비례
}

/* ── 한도·예산 정책(순수). state = {global:{month, used, reserved, day, dayCount}, user:{day, dayCount, minute, minuteCount, inflight, inflightAt}} ── */
function keys(now, tzOffsetMin){
  const d = new Date(now + tzOffsetMin * 60000).toISOString();
  return {month: d.slice(0, 7), day: d.slice(0, 10), minute: Math.floor(now / 60000)};
}
function fresh(state, k){
  const g = Object.assign({month: k.month, used: 0, reserved: 0, day: k.day, dayCount: 0}, state && state.global);
  const u = Object.assign({day: k.day, dayCount: 0, minute: k.minute, minuteCount: 0, inflight: 0, inflightAt: 0}, state && state.user);
  if(g.month !== k.month){ g.month = k.month; g.used = 0; g.reserved = 0; }
  if(g.day !== k.day){ g.day = k.day; g.dayCount = 0; }
  if(u.day !== k.day){ u.day = k.day; u.dayCount = 0; }
  if(u.minute !== k.minute){ u.minute = k.minute; u.minuteCount = 0; }
  return {global: g, user: u};
}
function secondsToNextDay(now, tzOffsetMin){ const local = now + tzOffsetMin * 60000; return Math.max(1, Math.ceil((86400000 - (local % 86400000)) / 1000)); }
function reserve(state, now, costMicro, cfg, ticketId){
  const k = keys(now, cfg.tzOffsetMin), s = fresh(state, k), g = s.global, u = s.user;
  if(u.inflight && now - u.inflightAt < cfg.inflightStaleMs) return {ok: false, code: 'busy', state: s};
  if(u.minuteCount >= cfg.perMinute) return {ok: false, code: 'rate_limited', retryAfter: Math.max(1, 60 - Math.floor((now % 60000) / 1000)), state: s};
  if(u.dayCount >= cfg.perDay || g.dayCount >= cfg.globalPerDay) return {ok: false, code: 'rate_limited', retryAfter: secondsToNextDay(now, cfg.tzOffsetMin), state: s};
  if(g.used + g.reserved + costMicro > toMicro(cfg.monthCapUsd)) return {ok: false, code: 'budget_exhausted', state: s};
  g.reserved += costMicro; g.dayCount++; u.dayCount++; u.minuteCount++; u.inflight = 1; u.inflightAt = now; u.inflightTicket = ticketId || null;
  return {ok: true, state: s, ticket: {month: g.month, cost: costMicro, id: ticketId || null}};
}
/* 정산: 예약을 풀고 실제 비용을 더한다. refund면 비용 0(공급사 오류·시간 초과). 달이 바뀌었으면 예약은 이미 없어졌다 */
/* 멱등(개발3팀 A2): 커밋 결과가 불확실한 오류 뒤 재시도로 같은 정산이 두 번 들어와도 한 번만 반영한다(사용자 문서에 최근 정산 티켓 id 20개).
   진행 중 표시는 이 티켓이 건 것일 때만 푼다(그 사이 다른 요청이 건 표시를 풀지 않음) */
function settle(state, now, ticket, actualMicro, cfg){
  const s = fresh(state, keys(now, cfg.tzOffsetMin)), g = s.global, u = s.user;
  const done = Array.isArray(u.settled) ? u.settled : [];
  if(ticket.id && done.includes(ticket.id)) return s;
  if(g.month === ticket.month){ g.reserved = Math.max(0, g.reserved - ticket.cost); g.used += Math.max(0, actualMicro); }
  else g.used += Math.max(0, actualMicro);
  if(!ticket.id || !u.inflightTicket || u.inflightTicket === ticket.id){ u.inflight = 0; u.inflightAt = 0; u.inflightTicket = null; }
  if(ticket.id) u.settled = done.concat(ticket.id).slice(-20);
  return s;
}
const newTicket = () => { const b = new Uint8Array(9); globalThis.crypto.getRandomValues(b); return 't' + Array.from(b, x => x.toString(16).padStart(2, '0')).join(''); };
function budgetView(state, now, cfg){
  const s = fresh(state, keys(now, cfg.tzOffsetMin));
  return {month_used_usd: toUsd(s.global.used + s.global.reserved), month_cap_usd: cfg.monthCapUsd,
    uid_day_left: Math.max(0, cfg.perDay - s.user.dayCount), global_day_left: Math.max(0, cfg.globalPerDay - s.global.dayCount)};
}

/* 메모리 카운터(시험·로컬용). Firestore 판은 firestore-store.js — 같은 transact(uid, now, fn) 모양 */
function memoryStore(){
  let global = null; const users = new Map(); let chain = Promise.resolve();
  return {
    async read(uid){ return {global, user: users.get(uid) || null}; },
    transact(uid, now, fn){
      const run = chain.then(() => { const out = fn({global, user: users.get(uid) || null}); global = out.state.global; users.set(uid, out.state.user); return out; });
      chain = run.catch(() => {}); return run;
    },
    dump: () => ({global, users: Object.fromEntries(users)})
  };
}
/* 결과 보관(동기 응답이 끊겼을 때 회수용): uid+jobId, 15분, 1회 조회 후 삭제. 인스턴스 메모리(여러 인스턴스 사이에는 공유 안 됨) */
function memoryJobs(){
  const m = new Map();
  const sweep = now => { for(const [k, v] of m) if(v.exp <= now) m.delete(k); };
  return {
    put(uid, id, rec, now, ttl){ sweep(now); m.set(uid + '/' + id, Object.assign({}, rec, {exp: now + ttl})); },
    take(uid, id, now){ sweep(now); const k = uid + '/' + id, v = m.get(k); if(!v) return null; if(v.status === 'done' || v.status === 'failed') m.delete(k); return v; },
    size: () => m.size
  };
}

/* ── 응답 ── */
function cors(origin, cfg){
  if(!origin || !cfg.allowedOrigins.includes(origin)) return {};
  return {'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '600', 'Access-Control-Expose-Headers': 'Retry-After'};
}
const json = (status, obj, extra) => ({status, headers: Object.assign({'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'}, extra || {}), body: JSON.stringify(obj)});
function errorRes(e, ch){
  const code = e instanceof RelayError ? e.code : 'provider_error';
  const [status, message_ko] = ERR[code], h = Object.assign({}, ch);
  if(e && e.retryAfter) h['Retry-After'] = String(e.retryAfter);
  return json(status, {error: {code, message_ko, retryable: false}}, h);
}
const header = (headers, name) => { if(!headers) return ''; if(typeof headers.get === 'function') return headers.get(name) || ''; const k = Object.keys(headers).find(x => x.toLowerCase() === name); const v = k ? headers[k] : ''; return Array.isArray(v) ? v[0] : (v || ''); };

function createRelay(deps, config){
  const cfg = Object.assign({}, DEFAULTS, config || {});
  const now = deps.now || (() => Date.now()), jobs = deps.jobs || memoryJobs();
  /* 조회(estimate·jobs) 한도: uid당 분당 readPerMinute건, 인스턴스 메모리(가볍게 — 생성 한도는 Firestore 트랜잭션) */
  const reads = new Map();
  function readGate(uid){
    const t = now(), m = Math.floor(t / 60000), c = reads.get(uid);
    if(reads.size > 5000) for(const [k, v] of reads) if(v.m !== m) reads.delete(k);
    if(!c || c.m !== m){ reads.set(uid, {m, n: 1}); return; }
    if(++c.n > cfg.readPerMinute) throw err('rate_limited', {retryAfter: Math.max(1, 60 - Math.floor((t % 60000) / 1000))});
  }
  const log = entry => { try{ if(deps.log) deps.log(entry); }catch(e){} };
  const hashUid = uid => { try{ return deps.hashUid ? deps.hashUid(uid) : 'uid'; }catch(e){ return 'uid'; } };

  async function auth(headers){
    const m = /^Bearer\s+([A-Za-z0-9._-]{20,4096})$/.exec(header(headers, 'authorization'));
    if(!m) throw err('unauthenticated');
    let tok; try{ tok = await deps.verifyIdToken(m[1]); }catch(e){ throw err('unauthenticated'); }
    if(!tok || typeof tok.uid !== 'string' || !tok.uid) throw err('unauthenticated');
    let docs; try{ docs = await deps.getMemberDocs(tok.uid); }catch(e){ throw err('maintenance'); }
    const who = memberOf(tok.uid, docs && docs.setup, docs && docs.profile);
    if(!who.member) throw err('forbidden');
    return {uid: tok.uid, admin: who.admin};
  }

  async function generate(kind, req, uid, entry){
    const len = Number(header(req.headers, 'content-length'));
    if((Number.isFinite(len) && len > cfg.maxBody) || (req.body && req.body.length > cfg.maxBody)) throw err('too_large');
    if(cfg.maintenance) throw err('maintenance');
    const input = checkInput(kind, parseMultipart(req.body, header(req.headers, 'content-type')));
    entry.width = input.width; entry.height = input.height; entry.bytes = req.body.length;
    const est = estimateMicro(cfg, kind, input.quality, input.width, input.height); if(est == null) throw err('maintenance');
    const t0 = now();
    const tid = newTicket(); let r; try{ r = await deps.store.transact(uid, t0, st => reserve(st, t0, est, cfg, tid)); }catch(e){ entry.store = 'reserve_failed'; throw err('maintenance'); }
    if(!r.ok) throw err(r.code, r.retryAfter ? {retryAfter: r.retryAfter} : null);
    if(input.jobId) jobs.put(uid, input.jobId, {status: 'running'}, now(), cfg.jobTtlMs);
    /* 청구 규칙(개발3팀 M1): 공급사에 요청을 보내기 전 실패, 또는 공급사가 "청구 안 됨"을 분명히 알린 실패(제공자가 noCharge:true, 예: 4xx)만 0.
       요청을 보낸 뒤의 시간 초과·중단·깨진 응답·5xx는 과금됐을 수 있으므로 추정 비용(est)을 청구한다(월 상한이 실제 지출을 놓치지 않게). */
    let out = null, ok = false, sent = false, noCharge = false, failure = null;
    try{
      const key = deps.getApiKey ? deps.getApiKey() : ''; if(!key) throw err('maintenance');
      const ctl = new AbortController(); let timer;
      const timeout = new Promise((_, rej) => { timer = setTimeout(() => { ctl.abort(); rej(err('provider_timeout')); }, cfg.timeoutMs); });
      try{
        sent = true;
        out = await Promise.race([deps.provider.generate({kind, task: input.task, image: input.image, mask: input.mask, prompt: buildPrompt(input), width: input.width, height: input.height, quality: input.quality, model: cfg.model, apiKey: key, n: 1}, {signal: ctl.signal}), timeout]);
      }catch(e){ if(e && e.noCharge === true) noCharge = true; throw e instanceof RelayError ? e : err('provider_error'); }
      finally{ clearTimeout(timer); }
      if(!out || typeof out.b64 !== 'string' || !out.b64 || (out.mime && out.mime !== 'image/png')) throw err('provider_error');
      ok = true;
    }catch(e){ failure = e; }
    const charged = ok ? (Number.isFinite(out.costUsd) && out.costUsd >= 0 ? toMicro(out.costUsd) : est) : (sent && !noCharge ? est : 0);
    entry.cost_usd = toUsd(charged); entry.provider_request_id = ok && typeof out.requestId === 'string' ? out.requestId.slice(0, 80) : undefined;
    if(!ok && sent) entry.charged_on_failure = !noCharge;
    /* 정산(개발3팀 M3): 실패해도 결과를 버리지 않는다. 몇 번 다시 시도하고, 끝내 안 되면 로그(store:'settle_failed')만 남긴다 —
       이때 예약금·진행 중 표시는 남지만 안전한 쪽(상한을 더 일찍 막음)이고, 진행 중 표시는 inflightStaleMs 뒤 풀린다. */
    let settled = false;
    for(let i = 0; i < cfg.settleTries && !settled; i++){
      try{ const t1 = now(); await deps.store.transact(uid, t1, st => ({state: settle(st, t1, r.ticket, charged, cfg)})); settled = true; }catch(e){}
    }
    if(!settled) entry.store = 'settle_failed';
    if(!ok){ if(input.jobId) jobs.put(uid, input.jobId, {status: 'failed'}, now(), cfg.jobTtlMs); throw failure; }
    const meta = {provider: cfg.provider, model: cfg.model, cost_usd: entry.cost_usd, cost_basis: Number.isFinite(out.costUsd) ? 'usage' : 'estimate',
      width: Number.isInteger(out.width) ? out.width : input.width, height: Number.isInteger(out.height) ? out.height : input.height, ai: true, clientRef: input.clientRef};
    if(input.jobId) meta.jobId = input.jobId;
    const body = {image: {mime: 'image/png', b64: out.b64}, meta};
    if(kind === 'edit') body.noProposal = input.task === 'add';
    if(input.jobId) jobs.put(uid, input.jobId, {status: 'done', result: {image: body.image, meta, noProposal: body.noProposal}}, now(), cfg.jobTtlMs);
    return json(200, body);
  }

  async function handle(req){
    const t0 = now(), origin = header(req.headers, 'origin'), ch = cors(origin, cfg);
    const path = String(req.path || '').replace(/\/+$/, ''), method = String(req.method || 'GET').toUpperCase();
    const entry = {endpoint: path.replace(/^(\/v1\/jobs\/).+$/, '$1:id').slice(0, 40), method, status: 0, uid: undefined};
    let res;
    try{
      if(origin && !ch['Access-Control-Allow-Origin']) throw err('origin_blocked');
      if(method === 'OPTIONS') res = {status: 204, headers: ch, body: ''};
      else{
        const route = /^\/v1\/(photoreal|edit|estimate|jobs\/(j[0-9a-z]{6,40}))$/.exec(path);
        if(!route) throw err('not_found');
        const kind = route[1].startsWith('jobs/') ? 'jobs' : route[1];
        if((kind === 'photoreal' || kind === 'edit') !== (method === 'POST') || (method !== 'POST' && method !== 'GET')) throw err('not_found');
        const who = await auth(req.headers); entry.uid = hashUid(who.uid);
        if(kind === 'estimate' || kind === 'jobs') readGate(who.uid);
        if(kind === 'estimate') res = await estimateRes(req.query || {}, who.uid);
        else if(kind === 'jobs'){ const j = jobs.take(who.uid, route[2], now()); if(!j) throw err('job_not_found'); res = json(200, j.result ? {status: j.status, result: j.result} : {status: j.status}); }
        else res = await generate(kind, req, who.uid, entry);
        res.headers = Object.assign({}, res.headers, ch);
      }
    }catch(e){ res = errorRes(e, ch); entry.error = e instanceof RelayError ? e.code : 'internal'; }
    entry.status = res.status; entry.ms = now() - t0;
    log(entry);
    return res;
  }

  async function estimateRes(q, uid){
    const kind = q.kind, quality = q.quality || 'high', w = Number(q.width || 2048), h = Number(q.height || 1536);
    if(kind !== 'photoreal' && kind !== 'edit') throw err('bad_request');
    if(!QUALITY.includes(quality)) throw err('bad_request');
    if(!sizeOk(w, h)) throw err('bad_size');
    const est = estimateMicro(cfg, kind, quality, w, h); if(est == null) throw err('maintenance');
    const t = now(), st = await deps.store.read(uid, t);
    return json(200, {estimate: {cost_usd: toUsd(est), basis: 'table', model: cfg.model}, budget: budgetView(st, t, cfg)});
  }

  return {handle, config: cfg};
}

module.exports = {createRelay, memoryStore, memoryJobs, memberOf, parseMultipart, checkInput, buildPrompt, pngSize, sizeOk, reserve, settle, budgetView, keys, estimateMicro, ERR, LIMIT, DEFAULTS, PREFIX, RelayError};
