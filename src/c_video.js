/* ───────── Video 탭 (개발2팀 작업자 C): 평면 미니맵에 카메라 지점 2–8개 → three.js 미리보기 재생 → WebM 녹화. 비용 0, 외부 호출 없음.
   데이터: S.cur.campath = {schema:'klant-campath/1', unit:'mm', duration_s:30(5–60), fps:30, interp:'catmull-rom', ease:'in-out',
           points:[{t:초(0 = 시작, 마지막 = duration_s), pos:[x,y,z], tgt:[x,y,z], fov:40}, … 2–8개]} — 프로젝트와 함께 저장된다(견적·치수 값은 건드리지 않음).
   좌표(3D디자인1 §4): mm. x 정면 벽을 따라 0..W(보는 사람 기준 왼→오), y 위 0..H, z 정면 벽 0에서 보는 사람 쪽으로 0..D. 평면은 정면 벽이 위.
   3D 장면(m) = (x·0.001 − W·0.001/2, y·0.001, z·0.001). 변환은 b_view.js V.toScene / V.toMm 한 쌍(CAMPATH.toScene/toMm는 그 별칭)만 쓴다.
   공개 API만 쓴다: V.toScene, V.toMm, V.putCam, V.getCam, V.need, V.canvas, V.r, V.cam, V.controls, V.fit, V.markG, V.selObjs. */
const CAMPATH = (() => {
  const SCHEMA = 'klant-campath/1', MIN_POINTS = 2, MAX_POINTS = 8, FPS = 30, EYE_MM = 1450, TARGET_H = .47;
  const DURATION = {min: 5, max: 60, def: 30}, FOV = {min: 20, max: 65, def: 40};
  const fin = v => { const n = Number(v); return Number.isFinite(n) ? n : NaN; };
  const lim = (v, a, b) => Math.min(b, Math.max(a, v));
  const vec3 = a => Array.isArray(a) && a.length === 3 && a.every(n => Number.isFinite(n));
  const toScene = (mm, roomW) => V.toScene(mm, roomW), toMm = (m, roomW) => V.toMm(m, roomW);   /* 변환 함수는 b_view.js V.toScene/V.toMm 하나 */
  const clampDuration = v => { const n = fin(v); return Number.isFinite(n) ? lim(Math.round(n), DURATION.min, DURATION.max) : DURATION.def; };
  const clampFov = v => { const n = fin(v); return Number.isFinite(n) ? lim(Math.round(n), FOV.min, FOV.max) : FOV.def; };
  /* 등간격 시간 배분: t_i = i · duration_s / (n − 1). 첫 지점 0, 마지막 지점은 정확히 duration_s. */
  function retime(cp){ const n = cp.points.length; cp.points.forEach((p, i) => { p.t = n < 2 || i === n - 1 ? (i ? cp.duration_s : 0) : Math.round(cp.duration_s * i / (n - 1) * 1000) / 1000; }); return cp; }
  const defaultTarget = room => [Math.round(room.w / 2), Math.round(room.h * TARGET_H), 0];
  /* 카메라가 설 수 있는 범위: 방 안 + 방 밖(보는 사람 쪽 z 최대 D+5000, 좌우 W 만큼). 3D 기본 시점('기본'·'정면')은 방 밖에 있어서 방 안으로만 자르면 "현재 3D 시점 추가"가 틀어진다 */
  const bounds = room => ({x: [-room.w, 2 * room.w], y: [0, room.h], z: [0, room.d + 5000]});
  function point(room, x, z, o){
    o = o || {}; const b = bounds(room);
    return {t: 0, pos: [Math.round(lim(fin(x) || 0, b.x[0], b.x[1])), Math.round(o.y == null ? EYE_MM : lim(fin(o.y) || 0, b.y[0], b.y[1])), Math.round(lim(fin(z) || 0, b.z[0], b.z[1]))],
      tgt: vec3(o.tgt) ? o.tgt.map(Math.round) : defaultTarget(room), fov: clampFov(o.fov)};
  }
  /* 기본 경로: 방 앞쪽(보는 사람 쪽)에서 왼→오로 지나가며 정면 벽 가운데를 본다. */
  function create(room){
    const cp = {schema: SCHEMA, unit: 'mm', duration_s: DURATION.def, fps: FPS, interp: 'catmull-rom', ease: 'in-out', points: []};
    cp.points.push(point(room, room.w * .2, room.d * .85), point(room, room.w * .8, room.d * .85)); return retime(cp);
  }
  function addPoint(cp, room, x, z, o){ if(cp.points.length >= MAX_POINTS) throw new Error('카메라 지점은 최대 ' + MAX_POINTS + '개입니다. 기존 지점을 지운 뒤 추가하세요.'); cp.points.push(point(room, x, z, o)); return retime(cp); }
  function removePoint(cp, i){ if(cp.points.length <= MIN_POINTS) throw new Error('카메라 지점은 최소 ' + MIN_POINTS + '개가 필요합니다.'); if(!(i >= 0 && i < cp.points.length)) throw new Error('없는 지점입니다.'); cp.points.splice(i, 1); return retime(cp); }
  function validate(cp){
    if(!cp || typeof cp !== 'object') return {ok: false, errors: ['카메라 경로 데이터가 없습니다.']};
    const errors = [], d = fin(cp.duration_s);
    if(cp.schema !== SCHEMA) errors.push('schema 는 ' + SCHEMA + ' 이어야 합니다.');
    if(cp.unit !== 'mm') errors.push('unit 은 mm 이어야 합니다.');
    if(!(d >= DURATION.min && d <= DURATION.max)) errors.push('duration_s 는 ' + DURATION.min + '–' + DURATION.max + '초여야 합니다.');
    if(fin(cp.fps) !== FPS) errors.push('fps 는 ' + FPS + ' 이어야 합니다.');
    if(cp.interp !== 'catmull-rom') errors.push("interp 는 'catmull-rom' 이어야 합니다.");
    if(cp.ease !== 'in-out' && cp.ease !== 'linear') errors.push("ease 는 'in-out' 또는 'linear' 여야 합니다.");
    const pts = Array.isArray(cp.points) ? cp.points : null;
    if(!pts || pts.length < MIN_POINTS || pts.length > MAX_POINTS) errors.push('카메라 지점은 ' + MIN_POINTS + '–' + MAX_POINTS + '개여야 합니다.');
    else pts.forEach((p, i) => {
      const n = (i + 1) + '번 지점: ', ok = p && typeof p === 'object';
      if(!ok || !vec3(p.pos)) errors.push(n + 'pos 는 숫자 3개여야 합니다.');
      if(!ok || !vec3(p.tgt)) errors.push(n + 'tgt 는 숫자 3개여야 합니다.');
      if(ok && vec3(p.pos) && vec3(p.tgt) && p.pos.every((v, k) => Math.abs(v - p.tgt[k]) < 1)) errors.push(n + '카메라 위치와 주시점이 같습니다.');
      const f = ok ? fin(p.fov) : NaN; if(!(f >= FOV.min && f <= FOV.max)) errors.push(n + 'fov 는 ' + FOV.min + '–' + FOV.max + ' 이어야 합니다.');
      const t = ok ? fin(p.t) : NaN;
      if(!Number.isFinite(t) || (i === 0 && t !== 0) || (i > 0 && !(t > fin(pts[i - 1] && pts[i - 1].t)))) errors.push(n + 't 는 0에서 시작해 커져야 합니다.');
      if(i === pts.length - 1 && Number.isFinite(d) && Math.abs(t - d) > .001) errors.push(n + '마지막 t 는 duration_s 와 같아야 합니다.');
    });
    return {ok: !errors.length, errors};
  }
  /* 시간 매개 Catmull-Rom(3차 Hermite, 접선 = 이웃 지점 차분 ÷ 시간 차). 양 끝 밖의 가상 지점은 선형 외삽
     → 지점이 2개면 정확히 직선, 지점 위(t = t_i)에서는 값이 정확히 일치. values: 지점마다 숫자 배열(길이 같음). */
  function spline(times, values, t){
    const n = times.length; if(!n) return null;
    if(n === 1 || t <= times[0]) return values[0].slice(); if(t >= times[n - 1]) return values[n - 1].slice();
    let i = 0; while(i < n - 2 && t >= times[i + 1]) i++;
    const T = k => k < 0 ? 2 * times[0] - times[1] : k >= n ? 2 * times[n - 1] - times[n - 2] : times[k];
    const P = k => k < 0 ? values[0].map((v, c) => 2 * v - values[1][c]) : k >= n ? values[n - 1].map((v, c) => 2 * v - values[n - 2][c]) : values[k];
    const h = times[i + 1] - times[i], u = (t - times[i]) / h, p0 = P(i), p1 = P(i + 1), pa = P(i - 1), pb = P(i + 2), ta = T(i - 1), tb = T(i + 2);
    const h00 = 2 * u * u * u - 3 * u * u + 1, h10 = u * u * u - 2 * u * u + u, h01 = -2 * u * u * u + 3 * u * u, h11 = u * u * u - u * u;
    return p0.map((v, c) => { const m0 = (p1[c] - pa[c]) / (times[i + 1] - ta), m1 = (pb[c] - p0[c]) / (tb - times[i]); return h00 * v + h10 * h * m0 + h01 * p1[c] + h11 * h * m1; });
  }
  const ease = (x, kind) => kind === 'linear' ? x : x * x * (3 - 2 * x);   /* in-out: 전체 구간의 양 끝에서 느리게 */
  /* 경로 시각 t(초, ease 적용 전) → {pos, tgt, fov} (mm·도) */
  function sample(cp, t){
    const pts = cp.points, times = pts.map(p => fin(p.t));
    return {pos: spline(times, pts.map(p => p.pos), t), tgt: spline(times, pts.map(p => p.tgt), t), fov: lim(spline(times, pts.map(p => [fin(p.fov)]), t)[0], FOV.min, FOV.max)};
  }
  /* 재생 시각(초) → V.putCam 에 바로 넣는 장면 좌표(m). ease 를 거친다. */
  function camAt(cp, sec, roomW){
    const d = fin(cp.duration_s), s = sample(cp, ease(lim(sec / d, 0, 1), cp.ease) * d);
    return {pos: toScene(s.pos, roomW), tgt: toScene(s.tgt, roomW), fov: s.fov};
  }
  const fileName = (name, duration) => (String(name || '').trim().replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || '프로젝트') + '-camera-' + Math.round(fin(duration) || DURATION.def) + 's.webm';
  /* 보관 카메라 = {cam, p(프로젝트 객체), id(프로젝트 id)}. 같은 프로젝트(같은 id, id 가 없으면 같은 객체)일 때만 되돌린다
     → 프로젝트 A 에서 보관한 카메라가 B 를 연 뒤 B 에 덮어써지지 않는다(개발3 재검토 필수 1). 실행 취소로 S.cur 객체만 바뀐 같은 프로젝트는 되돌린다 */
  const holdCam = (cam, p) => ({cam: cam || null, p: p || null, id: p && p.id != null ? p.id : null});
  const sameProject = (hold, p) => !!(hold && p && (hold.p === p || (hold.id != null && p.id === hold.id)));
  return {SCHEMA, MIN_POINTS, MAX_POINTS, FPS, EYE_MM, TARGET_H, DURATION, FOV, toScene, toMm, clampDuration, clampFov, defaultTarget, bounds, point, create, addPoint, removePoint, retime, validate, spline, ease, sample, camAt, fileName, holdCam, sameProject};
})();

if(typeof window !== 'undefined' && typeof document !== 'undefined') (function(){
  const KS = window.KS = window.KS || {};
  const MIMES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'], REC_W = 1280, REC_H = 720;
  const VS = {el: null, ui: null, proj: null, cp: null, sel: -1, drag: null, t: 0, playing: false, raf: 0, rec: null, lockEl: null, url: null, last: null, keep: null, visible: false};
  const CSS = `
.vs{display:flex;flex-wrap:wrap;gap:12px;padding:12px;background:var(--paper);color:var(--ink);font-size:var(--fs-small);line-height:1.5}
.vs-map{flex:1 1 260px;min-width:220px;max-width:440px;display:grid;gap:6px;align-content:start}
.vs-map canvas{display:block;width:100%;height:200px;border:1px solid var(--line);border-radius:6px;background:var(--paper);touch-action:none;cursor:crosshair}
.vs-map canvas:focus-visible{outline:2px solid var(--ink);outline-offset:1px}
.vs-side{flex:2 1 320px;min-width:0;display:grid;gap:8px;align-content:start;overflow-x:auto}
.vs-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.vs-row .grow{flex:1 1 120px;min-width:80px;margin:0}
.vs label{display:inline-flex;align-items:center;gap:6px}
.vs table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
.vs th,.vs td{padding:2px 5px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap;font-weight:400}
.vs th{font-weight:600;color:var(--mute);background:var(--mist)}
.vs tr.vs-pt{cursor:pointer}
.vs tr[aria-selected="true"] td{background:var(--mist)}
.vs tr[aria-selected="true"] td:first-child{font-weight:800}
.vs .dimin{width:52px;height:26px}
.vs select{height:34px;border:1px solid var(--line);border-radius:6px;background:var(--paper);padding:0 6px;font:inherit}
.vs .note{color:var(--mute);margin:0}
.vs .err{color:var(--danger);margin:0;white-space:pre-line}
.vs .vs-time{font-variant-numeric:tabular-nums;white-space:nowrap}
.vs video{display:block;width:100%;max-width:360px;max-height:200px;background:#000;border-radius:6px}
.vs-out{display:grid;gap:6px}
.vs-lock{position:fixed;inset:0;z-index:60;display:grid;place-content:center;gap:10px;text-align:center;background:rgba(255,255,255,.3);color:var(--ink);font-size:var(--fs-big);cursor:progress}
.vs-lock b{font-weight:800}.vs-lock span{font-size:var(--fs-small)}`;
  const vec3 = a => Array.isArray(a) && a.length === 3 && a.every(n => Number.isFinite(n));
  const cur = () => (typeof S !== 'undefined' && S.cur) || null;
  const room = () => cur().room;
  const glOk = () => typeof V !== 'undefined' && V.ok;
  const say = msg => { if(typeof toast === 'function') toast(msg); else window.alert(msg); };
  const el = function(){ return h.apply(null, arguments); };   /* a_core.js 의 h(tag, attrs, ...children) */

  function recSupport(){
    if(typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return null;
    return MIMES.find(m => { try{ return MediaRecorder.isTypeSupported(m); }catch(e){ return false; } }) || null;
  }
  /* S.cur 가 바뀌었으면(다른 프로젝트·실행 취소) 경로를 다시 읽는다. 저장된 경로가 없으면 기본 경로를 메모리에만 두고, 사용자가 바꿀 때 commit() 으로 프로젝트에 붙인다.
     다른 프로젝트로 바뀌었으면 녹화를 취소하고 보관 카메라를 버린다(c_ui 가 Projects 로 나갈 때 hide 를 부르지 않는 경로 대비) */
  function projectChanged(p){
    if(VS.rec && !CAMPATH.sameProject(VS.rec.hold, p)) cancelRec('프로젝트가 바뀌어 녹화를 취소했습니다.');
    if(VS.playing && !VS.rec && !CAMPATH.sameProject(VS.keep, p)) stop();
    if(VS.keep && !CAMPATH.sameProject(VS.keep, p)) VS.keep = null;
  }
  function sync(){
    const p = cur(); projectChanged(p); if(!p){ VS.proj = null; VS.cp = null; VS.sel = -1; return null; }
    if(VS.proj !== p || (p.campath && VS.cp !== p.campath)){ VS.proj = p; VS.cp = p.campath || CAMPATH.create(p.room); VS.sel = -1; VS.t = 0; }
    return VS.cp;
  }
  function commit(){
    const p = cur(); if(!p || !VS.cp) return; p.campath = VS.cp;
    if(typeof noteEdit === 'function') noteEdit(); else S.dirty = true;
    if(typeof updateSaveStatus === 'function') updateSaveStatus();
    refresh();
  }
  function problems(){ const r = CAMPATH.validate(VS.cp); return r.ok ? [] : r.errors; }
  function ready(quiet){
    if(!sync()) return false;
    const errs = problems(); if(errs.length){ if(!quiet) say('카메라 경로를 확인하세요: ' + errs[0]); return false; }
    if(!glOk()){ if(!quiet) say('3D 화면을 쓸 수 없어 재생·녹화를 할 수 없습니다.'); return false; }
    if(V.canvas.hidden){ if(!quiet) say('3D 화면이 보일 때만 재생·녹화할 수 있습니다.'); return false; }
    return true;
  }

  /* ── 화면 ── */
  function mount(target){
    if(!target) return false;
    if(VS.el === target && VS.ui){ refresh(); return true; }
    if(!document.getElementById('vsStyle')) document.head.append(el('style', {id: 'vsStyle', text: CSS}));
    VS.el = target; target.textContent = ''; target.classList.add('vs');
    const ui = VS.ui = {};
    ui.map = el('canvas', {class: 'vs-canvas', tabindex: '0', 'aria-label': '평면 미니맵. 정면 벽이 위입니다. 빈 곳을 누르면 카메라 지점이 추가되고, 번호를 끌면 위치가, 화살표 끝을 끌면 주시점이 바뀝니다. 지점을 고른 뒤 Delete 키로 지웁니다.'});
    ui.mapNote = el('p', {class: 'note', text: '정면 벽이 위, 단위 mm. 빈 곳 누르기 = 지점 추가 · 번호 끌기 = 이동 · 화살표 끝 끌기 = 주시점 · Delete = 삭제'});
    const map = el('div', {class: 'vs-map'}, ui.map, ui.mapNote);
    ui.dur = el('select', {id: 'vsDur', 'aria-label': '영상 길이(초)'});
    [5, 10, 15, 20, 30, 45, 60].forEach(s => ui.dur.append(el('option', {value: String(s), text: s + '초'})));
    ui.dur.addEventListener('change', () => { if(!sync()) return; VS.cp.duration_s = CAMPATH.clampDuration(ui.dur.value); CAMPATH.retime(VS.cp); VS.t = 0; commit(); });
    ui.count = el('b');
    ui.addCam = el('button', {type: 'button', class: 'btn sm quiet', text: '현재 3D 시점 추가', title: '지금 3D 화면에 보이는 시점을 지점으로 추가합니다'});
    ui.addCam.addEventListener('click', addFromView);
    ui.reset = el('button', {type: 'button', class: 'btn sm quiet', text: '기본 경로로'});
    ui.reset.addEventListener('click', () => { if(!cur()) return; VS.cp = CAMPATH.create(room()); VS.sel = -1; VS.t = 0; commit(); });
    ui.body = el('tbody');
    const table = el('table', {'aria-label': '카메라 지점'}, el('thead', null, el('tr', null, el('th', {text: '번'}), el('th', {text: '위치 x · z', title: '카메라 위치(mm). 주시점은 미니맵의 화살표 끝'}), el('th', {text: '높이'}), el('th', {text: '화각'}), el('th', {text: '시각'}), el('th', {text: ''}))), ui.body);
    ui.play = el('button', {type: 'button', class: 'btn sm', text: '재생'}); ui.play.addEventListener('click', play);
    ui.stop = el('button', {type: 'button', class: 'btn sm quiet', text: '정지'}); ui.stop.addEventListener('click', () => stop());
    ui.home = el('button', {type: 'button', class: 'btn sm quiet', text: '처음으로'}); ui.home.addEventListener('click', home);
    ui.seek = el('input', {type: 'range', class: 'grow', min: '0', max: '1000', value: '0', 'aria-label': '재생 위치'});
    ui.seek.addEventListener('input', () => { if(!ready(true)) return; stop(); keepCam(); applyFrame(Number(ui.seek.value) / 1000 * VS.cp.duration_s); draw(); });
    ui.time = el('b', {class: 'vs-time', text: '0.0 / 30초'});
    ui.rec = el('button', {type: 'button', class: 'btn primary', text: '영상 만들기(무료)'}); ui.rec.addEventListener('click', record);
    ui.prog = el('span', {role: 'status', 'aria-live': 'polite'});
    ui.recNote = el('p', {class: 'note'});
    ui.err = el('p', {class: 'err', hidden: true});
    ui.video = el('video', {controls: true, playsinline: true, muted: true, 'aria-label': '녹화한 영상 미리 보기'});
    ui.dl = el('a', {class: 'btn sm', text: '다시 내려받기', href: '#'});
    ui.out = el('div', {class: 'vs-out', hidden: true}, ui.video, el('div', {class: 'vs-row'}, ui.dl));
    const side = el('div', {class: 'vs-side'},
      el('div', {class: 'vs-row'}, el('label', null, '길이 ', ui.dur), el('span', null, '지점 ', ui.count, ' / ' + CAMPATH.MAX_POINTS), ui.addCam, ui.reset),
      table, ui.err,
      el('div', {class: 'vs-row'}, ui.play, ui.stop, ui.home, ui.seek, ui.time),
      el('div', {class: 'vs-row'}, ui.rec, ui.prog),
      ui.recNote, ui.out,
      el('p', {class: 'note', text: '이 영상은 3D 장면을 그대로 녹화한 것입니다(비용 없음). 사람·연출이 들어간 AI 영상은 다음 단계입니다.'}));
    target.append(map, side);
    ui.map.addEventListener('pointerdown', onDown); ui.map.addEventListener('pointermove', onMove);
    ui.map.addEventListener('pointerup', onUp); ui.map.addEventListener('pointercancel', onCancel); ui.map.addEventListener('lostpointercapture', onCancel);
    ui.map.addEventListener('keydown', ev => { if((ev.key === 'Delete' || ev.key === 'Backspace') && VS.sel >= 0){ ev.preventDefault(); removeAt(VS.sel); } });
    if(window.ResizeObserver) new ResizeObserver(() => draw()).observe(map);
    const mime = recSupport();
    if(!mime){ ui.rec.disabled = true; ui.recNote.textContent = '이 브라우저는 영상 녹화(MediaRecorder·WebM)를 지원하지 않습니다. iPhone·iPad의 Safari가 그렇습니다. PC의 Chrome이나 Edge에서 열어 주세요.'; }
    else ui.recNote.textContent = '녹화 크기 ' + REC_W + '×' + REC_H + ', WebM(' + (mime.includes('vp9') ? 'VP9' : 'VP8') + '), 파일 이름 <프로젝트 이름>-camera-<길이>s.webm. 녹화 중에는 화면 조작이 잠깁니다.';
    refresh(); return true;
  }
  function refresh(){ if(!VS.ui) return; sync(); renderList(); buttons(); draw(); }
  function buttons(){
    const ui = VS.ui, ok = !!VS.cp, errs = ok ? problems() : ['프로젝트를 먼저 여세요.'], gl = glOk();
    ui.err.hidden = !errs.length; ui.err.textContent = errs.join('\n');
    const busy = !!VS.rec, can = ok && !errs.length && gl && !busy;
    ui.play.disabled = !can || VS.playing; ui.stop.disabled = !can || !VS.playing; ui.home.disabled = !can; ui.seek.disabled = !can;
    ui.rec.disabled = !can || !recSupport(); ui.dur.disabled = busy || !ok; ui.addCam.disabled = busy || !ok || !gl; ui.reset.disabled = busy || !ok;
    if(ok){ ui.dur.value = String(VS.cp.duration_s); if(ui.dur.value !== String(VS.cp.duration_s)){ ui.dur.append(el('option', {value: String(VS.cp.duration_s), text: VS.cp.duration_s + '초'})); ui.dur.value = String(VS.cp.duration_s); } ui.count.textContent = VS.cp.points.length; ui.time.textContent = VS.t.toFixed(1) + ' / ' + VS.cp.duration_s + '초'; }
    if(!gl && ok) ui.recNote.textContent = '3D 화면을 쓸 수 없어 재생·녹화를 할 수 없습니다. 경로 편집과 저장은 됩니다.';
  }
  function renderList(){
    const ui = VS.ui, body = ui.body; body.textContent = ''; if(!VS.cp) return;
    const n = v => Math.round(v).toLocaleString('ko-KR');
    VS.cp.points.forEach((p, i) => {
      const y = el('input', {class: 'dimin', type: 'text', inputmode: 'numeric', autocomplete: 'off', value: String(p.pos[1]), 'aria-label': (i + 1) + '번 지점 카메라 높이 mm'});
      y.addEventListener('change', () => { const v = Number(y.value); p.pos[1] = Math.round(Number.isFinite(v) ? Math.min(room().h, Math.max(0, v)) : CAMPATH.EYE_MM); commit(); });
      const f = el('input', {class: 'dimin', type: 'text', inputmode: 'numeric', autocomplete: 'off', value: String(p.fov), 'aria-label': (i + 1) + '번 지점 화각(도)'});
      f.addEventListener('change', () => { p.fov = CAMPATH.clampFov(f.value); commit(); });
      const del = el('button', {type: 'button', class: 'btn sm quiet', text: '삭제', 'aria-label': (i + 1) + '번 지점 삭제'});
      del.addEventListener('click', ev => { ev.stopPropagation(); removeAt(i); });
      const tr = el('tr', {class: 'vs-pt', 'aria-selected': VS.sel === i ? 'true' : 'false'},
        el('td', {text: String(i + 1)}), el('td', {text: n(p.pos[0]) + ' · ' + n(p.pos[2]), title: '주시점 ' + n(p.tgt[0]) + ' · ' + n(p.tgt[1]) + ' · ' + n(p.tgt[2]) + ' mm'}), el('td', null, y), el('td', null, f), el('td', {text: p.t.toFixed(1) + '초'}), el('td', null, del));
      tr.addEventListener('click', ev => { if(ev.target && ev.target.tagName === 'INPUT') return; select(i, true); });
      body.append(tr);
    });
  }
  function select(i, look){
    VS.sel = i; renderList(); draw();
    if(look && i >= 0 && !VS.playing && !VS.rec && ready(true)){ const p = VS.cp.points[i], W = room().w; keepCam(); if(V.putCam({pos: CAMPATH.toScene(p.pos, W), tgt: CAMPATH.toScene(p.tgt, W), fov: p.fov})) V.need = true; VS.t = p.t; buttons(); VS.ui.seek.value = String(Math.round(p.t / VS.cp.duration_s * 1000)); }
  }
  function removeAt(i){ if(!sync() || VS.rec) return; try{ CAMPATH.removePoint(VS.cp, i); VS.sel = -1; commit(); }catch(e){ say(e.message); } }
  function addFromView(){
    if(!sync() || VS.rec || !glOk()) return; const c = V.getCam(); if(!c) return; const W = room().w, pos = CAMPATH.toMm(c.pos, W), tgt = CAMPATH.toMm(c.tgt, W);
    try{ CAMPATH.addPoint(VS.cp, room(), pos[0], pos[2], {y: pos[1], tgt, fov: c.fov}); VS.sel = VS.cp.points.length - 1; commit(); }catch(e){ say(e.message); }
  }

  /* ── 미니맵 ── */
  function layout(){
    const c = VS.ui.map, r = room(), w = c.clientWidth || 300, hh = c.clientHeight || 220, dpr = Math.min(2, window.devicePixelRatio || 1);
    if(c.width !== Math.round(w * dpr) || c.height !== Math.round(hh * dpr)){ c.width = Math.round(w * dpr); c.height = Math.round(hh * dpr); }
    /* 방 전체 + 방 밖에 있는 지점·주시점까지 들어오게 맞춘다 */
    let x0 = 0, x1 = r.w, z0 = 0, z1 = r.d;
    if(VS.cp) VS.cp.points.forEach(p => { [p.pos, p.tgt].forEach(v => { if(vec3(v)){ x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); z0 = Math.min(z0, v[2]); z1 = Math.max(z1, v[2]); } }); });
    const pad = 22, k = Math.min((w - pad * 2) / Math.max(1, x1 - x0), (hh - pad * 2) / Math.max(1, z1 - z0)), ox = (w - (x1 + x0) * k) / 2, oy = (hh - (z1 + z0) * k) / 2;
    return {w, hh, dpr, k, ox, oy, toPx: (x, z) => [ox + x * k, oy + z * k], toMm: (px, py) => [(px - ox) / k, (py - oy) / k]};
  }
  const tgtPx = (L, p) => L.toPx(p.tgt[0], p.tgt[2]);
  function pick(L, px, py){
    for(let i = VS.cp.points.length - 1; i >= 0; i--){ const p = VS.cp.points[i], a = L.toPx(p.pos[0], p.pos[2]); if(Math.hypot(a[0] - px, a[1] - py) <= 12) return {kind: 'pos', i}; }
    for(let i = VS.cp.points.length - 1; i >= 0; i--){ const b = tgtPx(L, VS.cp.points[i]); if(Math.hypot(b[0] - px, b[1] - py) <= 10) return {kind: 'tgt', i}; }
    return null;
  }
  function draw(){
    const ui = VS.ui; if(!ui || !ui.map.isConnected) return; const g = ui.map.getContext('2d'); if(!g) return;
    const p = cur(); const L = layout(); g.setTransform(L.dpr, 0, 0, L.dpr, 0, 0); g.clearRect(0, 0, L.w, L.hh);
    const font = getComputedStyle(ui.map).fontFamily || 'sans-serif';
    if(!p || !VS.cp){ g.fillStyle = '#666c68'; g.font = '400 12pt ' + font; g.textAlign = 'center'; g.fillText('프로젝트를 열면 평면이 보입니다.', L.w / 2, L.hh / 2); return; }
    const r = p.room, [x0, y0] = L.toPx(0, 0), [x1, y1] = L.toPx(r.w, r.d);
    g.fillStyle = '#f5f5f3'; g.fillRect(x0, y0, x1 - x0, y1 - y0); g.strokeStyle = '#171819'; g.lineWidth = 1; g.strokeRect(x0 + .5, y0 + .5, x1 - x0 - 1, y1 - y0 - 1);
    g.strokeStyle = '#e9a23b'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y0 + 1.5); g.lineTo(x1, y0 + 1.5); g.stroke();   /* 정면 벽(조명 색) */
    g.fillStyle = '#666c68'; g.font = '400 10pt ' + font; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText('정면 벽 · ' + Math.round(r.w).toLocaleString('ko-KR') + ' mm', (x0 + x1) / 2, y0 - 6); g.fillText('깊이 ' + Math.round(r.d).toLocaleString('ko-KR') + ' mm', (x0 + x1) / 2, y1 + 16);
    /* 부품: 평면도(c_workflow.js svgPlan)와 같은 자리 규칙 */
    const post = typeof POST !== 'undefined' ? POST : {w: 40, d: 30, gap: 10};
    (p.parts || []).forEach(q => {
      const isPost = q.type === 'post', d = isPost ? post.d : (q.type === 'hanger' ? 26 : Number(q.d) || 30), x = isPost ? q.x - post.w / 2 : q.x, z = post.gap + (isPost ? 0 : post.d) + (q.type === 'hanger' ? (Number(q.z) || 280) - 13 : 0), w = isPost ? post.w : q.w;
      if(!Number.isFinite(x) || !Number.isFinite(w)) return; const a = L.toPx(x, z);
      g.fillStyle = typeof finHex === 'function' ? finHex(q) : '#9a9a9a'; g.globalAlpha = q.type === 'shelf' ? .35 : .7; g.fillRect(a[0], a[1], Math.max(1, w * L.k), Math.max(1, d * L.k)); g.globalAlpha = 1;
    });
    /* 경로(보간 결과) */
    const cp = VS.cp, ok = CAMPATH.validate(cp).ok, d = cp.duration_s;
    if(ok){ g.strokeStyle = '#666c68'; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath();
      for(let i = 0; i <= 80; i++){ const s = CAMPATH.sample(cp, d * i / 80), a = L.toPx(s.pos[0], s.pos[2]); if(i) g.lineTo(a[0], a[1]); else g.moveTo(a[0], a[1]); } g.stroke(); g.setLineDash([]); }
    /* 지점·주시점 */
    cp.points.forEach((pt, i) => {
      const a = L.toPx(pt.pos[0], pt.pos[2]), b = tgtPx(L, pt), on = i === VS.sel, ink = on ? '#e9a23b' : '#171819';
      g.strokeStyle = ink; g.lineWidth = on ? 2 : 1; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]); g.fillStyle = ink; g.beginPath(); g.moveTo(b[0], b[1]);
      g.lineTo(b[0] - 9 * Math.cos(ang - .45), b[1] - 9 * Math.sin(ang - .45)); g.lineTo(b[0] - 9 * Math.cos(ang + .45), b[1] - 9 * Math.sin(ang + .45)); g.closePath(); g.fill();
    });
    cp.points.forEach((pt, i) => {
      const a = L.toPx(pt.pos[0], pt.pos[2]), on = i === VS.sel;
      g.beginPath(); g.arc(a[0], a[1], 10, 0, Math.PI * 2); g.fillStyle = on ? '#171819' : '#ffffff'; g.fill(); g.strokeStyle = '#171819'; g.lineWidth = on ? 2 : 1; g.stroke();
      g.fillStyle = on ? '#ffffff' : '#171819'; g.font = '600 10pt ' + font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), a[0], a[1] + .5);
    });
    /* 지금 카메라(재생·탐색 위치) */
    if(ok && (VS.playing || VS.t > 0)){ const s = CAMPATH.sample(cp, CAMPATH.ease(Math.min(1, VS.t / d), cp.ease) * d), a = L.toPx(s.pos[0], s.pos[2]), b = L.toPx(s.tgt[0], s.tgt[2]);
      g.strokeStyle = '#e9a23b'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.beginPath(); g.arc(a[0], a[1], 5, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill(); g.stroke(); }
  }
  const local = ev => { const rc = VS.ui.map.getBoundingClientRect(); return [ev.clientX - rc.left, ev.clientY - rc.top]; };
  function onDown(ev){
    if(!sync() || VS.rec || ev.button !== 0) return; VS.ui.map.focus({preventScroll: true});
    const L = layout(), [px, py] = local(ev), hit = pick(L, px, py);
    VS.drag = hit ? {kind: hit.kind, i: hit.i, px, py, moved: false, id: ev.pointerId} : {kind: 'add', px, py, moved: false, id: ev.pointerId};
    if(hit){ VS.sel = hit.i; renderList(); draw(); }
    try{ VS.ui.map.setPointerCapture(ev.pointerId); }catch(e){}
  }
  function onMove(ev){
    const d = VS.drag; if(!d || !VS.cp) return; const [px, py] = local(ev); if(Math.hypot(px - d.px, py - d.py) > 4) d.moved = true;
    if(d.kind === 'add' || !d.moved) return;
    const L = layout(), b = CAMPATH.bounds(room()), m = L.toMm(px, py), x = Math.round(Math.min(b.x[1], Math.max(b.x[0], m[0]))), z = Math.round(Math.min(b.z[1], Math.max(b.z[0], m[1]))), p = VS.cp.points[d.i]; if(!p) return;
    if(d.kind === 'pos'){ p.pos[0] = x; p.pos[2] = z; } else { p.tgt[0] = x; p.tgt[2] = z; }
    draw();
  }
  function onUp(ev){
    const d = VS.drag; if(!d) return; VS.drag = null; try{ if(VS.ui.map.hasPointerCapture(d.id)) VS.ui.map.releasePointerCapture(d.id); }catch(e){}
    if(!VS.cp) return;
    if(d.kind === 'add'){ if(!d.moved){ const L = layout(), m = L.toMm(d.px, d.py); try{ CAMPATH.addPoint(VS.cp, room(), m[0], m[1]); VS.sel = VS.cp.points.length - 1; commit(); }catch(e){ say(e.message); } } return; }
    if(d.moved){ VS.t = 0; commit(); } else select(d.i, true);
  }
  function onCancel(){ if(VS.drag){ VS.drag = null; refresh(); } }

  /* ── 재생 ── */
  function applyFrame(sec){
    const cp = VS.cp; if(!glOk() || !cur() || !cp) return; VS.t = sec;
    if(V.putCam(CAMPATH.camAt(cp, sec, room().w))) V.need = true;
    VS.ui.seek.value = String(Math.round(sec / cp.duration_s * 1000)); VS.ui.time.textContent = sec.toFixed(1) + ' / ' + cp.duration_s + '초';
  }
  function marks(show){ if(!glOk()) return; const on = show && V.mode !== 'render'; V.markG.visible = on; V.selObjs.forEach(o => { o.visible = on; }); V.need = true; }
  /* 미리보기(재생·탐색·처음으로·행 클릭)가 3D 카메라를 움직이기 전의 설계 카메라를 한 번 보관하고, 재생이 끝나면(stop) 또 Video 무대를 떠나면(hide) 되돌린다.
     녹화는 record()에서 보관해 finish()에서 되돌린다 → 그 뒤 [프로젝트 저장]을 눌러도 저장 카메라(render.camera = V.getCam(), c_ui.js saveCurrent)가 경로 끝으로 바뀌지 않는다(개발3 지적) */
  function keepCam(){ if(glOk() && !CAMPATH.sameProject(VS.keep, cur())) VS.keep = CAMPATH.holdCam(V.getCam(), cur()); }
  function restoreCam(){ const k = VS.keep; VS.keep = null; if(k && k.cam && CAMPATH.sameProject(k, cur()) && glOk() && V.putCam(k.cam)) V.need = true; }
  function play(){
    if(!ready() || VS.rec) return; if(VS.t >= VS.cp.duration_s) VS.t = 0;
    keepCam(); VS.playing = true; V.controls.enabled = false; marks(false); const start = performance.now() - VS.t * 1000;
    const step = () => {
      if(!VS.playing || VS.rec) return;
      if(!CAMPATH.sameProject(VS.keep, cur())){ stop(); return; }   /* 프로젝트가 바뀌었으면 그 프로젝트 카메라를 건드리지 않는다 */
      try{ const sec = (performance.now() - start) / 1000, d = VS.cp.duration_s; if(sec >= d){ applyFrame(d); stop(); return; } applyFrame(sec); draw(); VS.raf = requestAnimationFrame(step); }
      catch(e){ stop(); say('미리보기 재생 중 오류가 나 멈췄습니다.'); }
    };
    VS.raf = requestAnimationFrame(step); buttons();
  }
  function stop(){ const was = VS.playing; VS.playing = false; cancelAnimationFrame(VS.raf); if(!VS.rec && glOk()){ V.controls.enabled = true; marks(true); if(was) restoreCam(); } buttons(); draw(); }
  function home(){ stop(); if(ready(true)){ keepCam(); applyFrame(0); } draw(); buttons(); }

  /* ── 녹화: 캔버스를 1280×720으로 고정해 captureStream + MediaRecorder(WebM). 끝나면 크기 복원·내려받기·미리 재생 ── */
  /* 녹화 잠금: 덮개를 body에 고정(position:fixed)으로 깔아 상단 바·양쪽 패널까지 막고, 나머지 body 자식은 inert(키보드 Tab 포커스도 막음).
     덮개는 DOM이라 캔버스 captureStream 프레임에는 들어가지 않는다. 바로가기 키(Ctrl+Z·Ctrl+S)는 c_workflow.js가 .vs-lock이 있으면 무시한다 */
  function lock(on){
    VS.el.classList.toggle('vs-busy', on); Array.from(VS.el.querySelectorAll('button,input,select')).forEach(x => { x.disabled = on; });
    const body = document.body;
    if(on && body && !VS.lockEl){
      const cancel = el('button', {type: 'button', class: 'btn sm', text: '녹화 취소'}); cancel.addEventListener('click', () => cancelRec('녹화를 취소했습니다.'));
      VS.lockEl = el('div', {class: 'vs-lock', role: 'status', 'aria-live': 'polite'}, el('b', {text: '녹화 중'}), el('span', {id: 'vsLockText', text: '끝날 때까지 화면을 건드리지 마세요.'}), cancel);
      VS.inert = Array.from(body.children || []).filter(x => !x.inert); VS.inert.forEach(x => { x.inert = true; });
      body.append(VS.lockEl); try{ cancel.focus(); }catch(e){}
    }
    if(!on && VS.lockEl){ VS.lockEl.remove(); VS.lockEl = null; (VS.inert || []).forEach(x => { x.inert = false; }); VS.inert = null; }
    if(!on) buttons();
  }
  function progress(sec, d){ const t = '녹화 중 ' + Math.min(d, Math.floor(sec)) + ' / ' + d + '초'; VS.ui.prog.textContent = t; const s = document.getElementById('vsLockText'); if(s) s.textContent = t + ' · 끝날 때까지 화면을 건드리지 마세요.'; }
  function stopRecorder(){ const rec = VS.rec; if(!rec) return; if(!rec.mr){ finish(null, rec.why || '녹화를 취소했습니다.'); return; } try{ if(rec.mr.state !== 'inactive') rec.mr.stop(); else finish(null, rec.why || '녹화를 취소했습니다.'); }catch(e){ finish(null, '녹화를 끝내지 못했습니다.'); } }
  function cancelRec(why){ if(!VS.rec) return; VS.rec.cancel = true; VS.rec.why = why; stopRecorder(); }
  function fixSize(){ if(V.canvas.width !== REC_W || V.canvas.height !== REC_H){ V.r.setPixelRatio(1); V.r.setSize(REC_W, REC_H, false); V.cam.aspect = REC_W / REC_H; V.cam.updateProjectionMatrix(); V.need = true; } }
  function record(){
    const mime = recSupport(); if(!mime || VS.rec || !ready()) return; stop();
    const rec = VS.rec = {chunks: [], size: V.r.getSize(new THREE.Vector2()), pr: V.r.getPixelRatio(), hold: CAMPATH.holdCam(V.getCam(), cur()), mime, cancel: false, why: ''};   /* hold: 녹화 전 카메라·프로젝트, finish()에서 같은 프로젝트일 때만 되돌린다 */
    lock(true); V.controls.enabled = false; marks(false); VS.ui.out.hidden = true; VS.ui.prog.textContent = '녹화 준비 중';
    fixSize(); applyFrame(0);
    try{ rec.stream = V.canvas.captureStream(CAMPATH.FPS); rec.mr = new MediaRecorder(rec.stream, {mimeType: mime, videoBitsPerSecond: 8e6}); }
    catch(e){ finish(null, '이 브라우저에서 녹화를 시작할 수 없습니다.'); return; }
    rec.mr.ondataavailable = e => { if(e.data && e.data.size) rec.chunks.push(e.data); };
    rec.mr.onerror = () => finish(null, '녹화 중 오류가 났습니다. 다시 시도해 주세요.');
    rec.mr.onstop = () => { if(VS.rec !== rec) return; finish(rec.cancel ? null : new Blob(rec.chunks, {type: mime.split(';')[0]}), rec.cancel ? (rec.why || '녹화를 취소했습니다.') : null); };
    requestAnimationFrame(() => requestAnimationFrame(() => {   /* 첫 프레임이 1280×720으로 그려진 뒤 시작 */
      if(VS.rec !== rec) return;
      try{ rec.mr.start(1000); }catch(e){ finish(null, '녹화를 시작할 수 없습니다.'); return; }
      const d = VS.cp.duration_s, t0 = performance.now(); VS.playing = true;
      const step = () => {   /* 예외가 나면 잠긴 채 멈추지 않고 녹화를 끝낸다(개발3 권고) */
        if(VS.rec !== rec || rec.cancel) return;   /* 취소 뒤 onstop 을 기다리는 동안 카메라를 더 움직이지 않는다 */
        if(!CAMPATH.sameProject(rec.hold, cur())){ cancelRec('프로젝트가 바뀌어 녹화를 취소했습니다.'); return; }
        try{
          fixSize(); const sec = (performance.now() - t0) / 1000;
          if(sec >= d){ applyFrame(d); progress(d, d); draw(); requestAnimationFrame(() => { if(VS.rec === rec) stopRecorder(); }); return; }
          applyFrame(sec); progress(sec, d); draw(); VS.raf = requestAnimationFrame(step);
        }catch(e){ cancelRec('녹화 중 오류가 나 중단했습니다. 다시 시도해 주세요.'); }
      };
      VS.raf = requestAnimationFrame(step);
    }));
  }
  function finish(blob, err){
    const rec = VS.rec; if(!rec) return; VS.rec = null; VS.playing = false; cancelAnimationFrame(VS.raf);
    try{ if(rec.stream) rec.stream.getTracks().forEach(t => t.stop()); }catch(e){}
    try{   /* 여기서 예외가 나도 잠금은 항상 푼다(개발3 권고) */
      if(glOk()){ V.r.setPixelRatio(rec.pr); V.r.setSize(rec.size.x, rec.size.y, false); V.cam.aspect = rec.size.x / Math.max(1, rec.size.y); V.cam.updateProjectionMatrix(); V.controls.enabled = true; marks(true);
        if(rec.hold.cam && CAMPATH.sameProject(rec.hold, cur())) V.putCam(rec.hold.cam); if(!VS.visible) restoreCam(); V.need = true; V.fit(); }
      VS.t = 0; if(VS.ui) VS.ui.seek.value = '0';
    }catch(e){ if(!err){ err = '녹화를 마무리하지 못했습니다. 다시 시도해 주세요.'; blob = null; } }
    finally{ lock(false); }
    draw();
    if(err || !blob || !blob.size){ VS.ui.prog.textContent = err || '녹화된 내용이 없습니다. 다시 시도해 주세요.'; VS.last = {error: VS.ui.prog.textContent}; return; }
    if(VS.url) URL.revokeObjectURL(VS.url); VS.url = URL.createObjectURL(blob);
    const name = CAMPATH.fileName(cur() && cur().name, VS.cp.duration_s);
    VS.ui.video.src = VS.url; VS.ui.dl.href = VS.url; VS.ui.dl.download = name; VS.ui.out.hidden = false;
    VS.ui.prog.textContent = name + ' · ' + (blob.size / 1048576).toFixed(1) + ' MB · 내려받기가 시작됩니다.';
    VS.last = {name, size: blob.size, type: blob.type, width: REC_W, height: REC_H};
    try{ VS.ui.dl.click(); }catch(e){}
  }

  /* 연결(c_ui.js, 작업자 A 골격): c_ui는 Video 탭에서 #stageVideo 의 hidden 만 풀고 KS.onStage('video') 를 부른다(mount 는 부르지 않음).
     → 첫 onStage('video') 에서 #stageVideo 에 멱등으로 그린다. 다른 무대로 가면 onStage(그 이름) 만 온다(hidden 은 c_ui 가 건다). KS.onStage 는 B(c_studio.js)와 같이 쓰는 훅이라 기존 값을 체인한다. */
  const api = {mount, refresh, show(){ VS.visible = true; mount(document.getElementById('stageVideo')); refresh(); },
    hide(){ VS.visible = false; if(VS.playing && !VS.rec) stop(); if(VS.rec) cancelRec('무대를 바꿔 녹화를 취소했습니다.'); else restoreCam(); },   /* 녹화 중이면 finish()가 카메라를 되돌린다 */
    onStage(name){ if(name === 'video') api.show(); else api.hide(); },
    play, stop, home, record,
    /* 읽기 전용 상태(화면 시험·다른 조각 확인용). 묶음 전체가 IIFE 안이라 S·V 는 밖에서 직접 볼 수 없다 */
    state(){ const p = cur(); return {playing: VS.playing, recording: !!VS.rec, t: VS.t, sel: VS.sel, last: VS.last, support: recSupport(), mounted: !!VS.ui, valid: !!(VS.cp && !problems().length),
      stage: typeof S !== 'undefined' ? S.stage : null, dirty: typeof S !== 'undefined' ? !!S.dirty : null, room: p ? {w: p.room.w, d: p.room.d, h: p.room.h} : null,
      campath: p && p.campath ? JSON.parse(JSON.stringify(p.campath)) : null, cam: glOk() ? V.getCam() : null, locked: !!VS.lockEl, keep: !!VS.keep, canvas: glOk() ? [V.canvas.width, V.canvas.height] : null, controls: glOk() ? !!V.controls.enabled : null}; }};
  KS.video = api;
  const prevOnStage = KS.onStage; KS.onStage = name => { if(typeof prevOnStage === 'function') prevOnStage(name); api.onStage(name); };
  /* 탭이 가려지면 requestAnimationFrame 이 멈춰 영상이 짧아진다 → 녹화를 취소하고 안내한다(개발3 권고) */
  document.addEventListener('visibilitychange', () => { if(document.hidden && VS.rec) cancelRec('탭이 가려져 녹화를 취소했습니다. 녹화가 끝날 때까지 이 탭을 보이게 두세요.'); });
})();
