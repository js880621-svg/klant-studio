// Video 무대(src/c_video.js)의 순수 부분(CAMPATH): 보간, mm↔장면 m 변환, klant-campath/1 스키마 검증, 지점 수 2–8, 시간 배분.
// 브라우저 부분(window/document)은 실행되지 않는다. 좌표 규칙은 3D디자인1 §4: mm, x 0..W 왼→오, y 위, z 정면 벽 0 → 보는 사람 쪽.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

/* mm↔m 변환은 b_view.js의 V.toScene/V.toMm 하나뿐이다(3D디자인1 §4). CAMPATH는 그 별칭이라 시험 영역에도 실제 b_view.js 두 줄을 넣는다 */
const CONV = (/^V\.toScene = .*\nV\.toMm = .*$/m.exec(fs.readFileSync(path.join(__dirname, '../src/b_view.js'), 'utf8')) || [''])[0];
function api(){
  const context = {Math, Number, Array, Error, JSON, String, Object, V: {}};
  vm.createContext(context); vm.runInContext(CONV, context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/c_video.js'), 'utf8') + '\nthis.api = CAMPATH;', context);
  return context.api;
}
const ROOM = {w: 3200, d: 2000, h: 2400};
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, a + ' ≠ ' + b);
const nearVec = (a, b, eps = 1e-9) => { assert.equal(a.length, b.length); a.forEach((v, i) => near(v, b[i], eps)); };
/* vm 안에서 만든 배열·객체는 프로토타입이 다른 realm 이라 strict deepEqual 이 실패한다 → JSON 으로 옮겨 비교 */
const same = (a, b, msg) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg);

test('mm ↔ 장면 m 변환: (x·0.001 − W/2, y·0.001, z·0.001) 와 역변환이 정수 mm 로 되돌아온다', () => {
  const C = api();
  nearVec(C.toScene([1600, 1450, 1700], 3200), [0, 1.45, 1.7]);
  nearVec(C.toScene([0, 0, 0], 3200), [-1.6, 0, 0]);
  nearVec(C.toScene([3200, 2400, 2000], 3200), [1.6, 2.4, 2]);
  same(C.toMm([0, 1.45, 1.7], 3200), [1600, 1450, 1700]);
  for(const W of [600, 2437, 3200, 8000]) for(const mm of [[0, 0, 0], [W, 2400, 6000], [17, 1450, 1], [W - 1, 999, 2999], [1234, 1, 4321]]) same(C.toMm(C.toScene(mm, W), W), mm);
});

test('보간: 지점 2개면 정확히 직선, 지점 위에서는 값이 정확히 일치, 범위 밖은 끝값', () => {
  const C = api();
  const cp = C.create(ROOM); cp.points[0].pos = [400, 1450, 1700]; cp.points[1].pos = [2800, 1450, 1700]; cp.points[0].tgt = [0, 1128, 0]; cp.points[1].tgt = [3200, 1128, 0];
  for(const u of [0, .1, .25, .5, .75, .9, 1]){
    const s = C.sample(cp, u * cp.duration_s);
    nearVec(s.pos, [400 + 2400 * u, 1450, 1700]); nearVec(s.tgt, [3200 * u, 1128, 0]); near(s.fov, 40);
  }
  same(C.sample(cp, 0).pos, [400, 1450, 1700]); same(C.sample(cp, 30).pos, [2800, 1450, 1700]);
  same(C.sample(cp, -5).pos, [400, 1450, 1700]); same(C.sample(cp, 99).pos, [2800, 1450, 1700]);
  const four = C.create(ROOM); C.addPoint(four, ROOM, 3000, 300); C.addPoint(four, ROOM, 100, 100, {fov: 60}); four.points[1].pos = [1600, 1200, 1900];
  four.points.forEach(p => { same(C.sample(four, p.t).pos, p.pos); same(C.sample(four, p.t).tgt, p.tgt); near(C.sample(four, p.t).fov, p.fov); });
  const mid = C.sample(four, 5); mid.pos.forEach(v => assert.ok(Number.isFinite(v))); assert.ok(mid.fov >= C.FOV.min && mid.fov <= C.FOV.max);
  same(C.spline([0, 10], [[1, 2], [3, 4]], 5), [2, 3]);
  same(C.spline([0], [[7]], 3), [7]);
});

test('camAt: 재생 시각 → 장면 좌표(m). in-out 은 양 끝·가운데에서 경로와 같고, linear 는 경로 시각 그대로', () => {
  const C = api();
  const cp = C.create(ROOM), W = ROOM.w;
  nearVec(C.camAt(cp, 0, W).pos, C.toScene(cp.points[0].pos, W)); nearVec(C.camAt(cp, 30, W).pos, C.toScene(cp.points[1].pos, W));
  nearVec(C.camAt(cp, 15, W).pos, C.toScene(C.sample(cp, 15).pos, W));
  const eased = C.camAt(cp, 3, W).pos, lin = C.toScene(C.sample(cp, 3).pos, W);
  assert.ok(Math.abs(eased[0] - C.camAt(cp, 0, W).pos[0]) < Math.abs(lin[0] - C.camAt(cp, 0, W).pos[0]), '시작 직후에는 느리게 움직인다');
  cp.ease = 'linear'; nearVec(C.camAt(cp, 3, W).pos, lin); near(C.ease(.5, 'in-out'), .5); near(C.ease(.25, 'in-out'), .15625);
  nearVec(C.camAt(cp, -1, W).pos, C.camAt(cp, 0, W).pos); nearVec(C.camAt(cp, 1000, W).pos, C.camAt(cp, 30, W).pos);
});

test('klant-campath/1 스키마 검증: 기본 경로는 통과, 깨진 값은 사유와 함께 실패', () => {
  const C = api();
  const good = C.create(ROOM); same(C.validate(good), {ok: true, errors: []});
  assert.equal(good.schema, 'klant-campath/1'); assert.equal(good.unit, 'mm'); assert.equal(good.duration_s, 30); assert.equal(good.fps, 30); assert.equal(good.interp, 'catmull-rom'); assert.equal(good.ease, 'in-out');
  assert.equal(good.points.length, 2); same(good.points[0].tgt, [1600, 1128, 0]); assert.equal(good.points[0].pos[1], 1450); assert.equal(good.points[0].fov, 40);
  assert.equal(C.validate(JSON.parse(JSON.stringify(good))).ok, true, 'JSON 으로 저장했다 읽어도 통과한다');
  const bad = (patch, re) => { const cp = JSON.parse(JSON.stringify(good)); patch(cp); const r = C.validate(cp); assert.equal(r.ok, false); assert.ok(r.errors.some(e => re.test(e)), r.errors.join(' | ')); };
  bad(cp => { cp.schema = 'klant-campath/2'; }, /schema/); bad(cp => { cp.unit = 'm'; }, /unit/);
  bad(cp => { cp.duration_s = 4; }, /duration_s/); bad(cp => { cp.duration_s = 61; }, /duration_s/); bad(cp => { cp.fps = 25; }, /fps/);
  bad(cp => { cp.interp = 'linear'; }, /interp/); bad(cp => { cp.ease = 'bounce'; }, /ease/);
  bad(cp => { cp.points.pop(); }, /2–8/); bad(cp => { while(cp.points.length < 9) cp.points.push(JSON.parse(JSON.stringify(cp.points[0]))); }, /2–8/);
  bad(cp => { cp.points[1].fov = 10; }, /fov/); bad(cp => { cp.points[1].fov = 70; }, /fov/);
  bad(cp => { cp.points[0].pos = [1, 2]; }, /pos/); bad(cp => { cp.points[0].tgt = ['a', 1, 2]; }, /tgt/);
  bad(cp => { cp.points[1].tgt = cp.points[1].pos.slice(); }, /같습니다/);
  bad(cp => { cp.points[0].t = 1; }, /t 는/); bad(cp => { cp.points[1].t = 0; }, /t 는/); bad(cp => { cp.points[1].t = 29; }, /마지막 t/);
  assert.equal(C.validate(null).ok, false); assert.equal(C.validate({}).ok, false);
});

test('지점 수 2–8: 8개를 넘겨 추가하거나 2개 아래로 지우면 거부, 추가 지점은 카메라 범위로 잘리고 기본 눈높이 1450·주시점 0.47H', () => {
  const C = api();
  const cp = C.create(ROOM);
  for(let i = 2; i < 8; i++) C.addPoint(cp, ROOM, 100 * i, 1900 - 100 * i);
  assert.equal(cp.points.length, 8); assert.throws(() => C.addPoint(cp, ROOM, 1, 1), /최대 8개/); assert.equal(cp.points.length, 8);
  assert.equal(C.validate(cp).ok, true);
  for(let i = 8; i > 2; i--) C.removePoint(cp, 0);
  assert.equal(cp.points.length, 2); assert.throws(() => C.removePoint(cp, 0), /최소 2개/); assert.equal(cp.points.length, 2);
  assert.throws(() => C.removePoint(C.addPoint(C.create(ROOM), ROOM, 1, 1), 9), /없는 지점/);
  const p = C.point(ROOM, -500, 9999); same(p.pos, [-500, 1450, 7000], '방 밖도 허용(z 는 D+5000 까지)'); same(p.tgt, [1600, 1128, 0]); assert.equal(p.fov, 40);
  same(C.point(ROOM, -9999, -5).pos, [-3200, 1450, 0]); same(C.point(ROOM, 99999, 1).pos, [6400, 1450, 1]); same(C.bounds(ROOM), {x: [-3200, 6400], y: [0, 2400], z: [0, 7000]});
  const q = C.point(ROOM, 100, 200, {y: 5000, fov: 99, tgt: [10, 20, 30]}); same(q.pos, [100, 2400, 200]); assert.equal(q.fov, 65); same(q.tgt, [10, 20, 30]);
  assert.equal(C.clampFov('abc'), 40); assert.equal(C.clampFov(19.4), 20); assert.equal(C.clampDuration(3), 5); assert.equal(C.clampDuration(90), 60); assert.equal(C.clampDuration('x'), 30);
});

test('시간 배분: 등간격, 첫 지점 0, 마지막 지점 = duration_s, 길이를 바꾸면 다시 배분', () => {
  const C = api();
  const cp = C.create(ROOM); C.addPoint(cp, ROOM, 1000, 1000); C.addPoint(cp, ROOM, 2000, 1000);
  same(cp.points.map(p => p.t), [0, 10, 20, 30]);
  cp.duration_s = 45; C.retime(cp); same(cp.points.map(p => p.t), [0, 15, 30, 45]);
  cp.duration_s = 5; C.retime(cp); const ts = cp.points.map(p => p.t); assert.equal(ts[0], 0); assert.equal(ts[3], 5);
  for(let i = 1; i < ts.length; i++) near(ts[i] - ts[i - 1], 5 / 3, .002);
  C.removePoint(cp, 1); same(cp.points.map(p => p.t), [0, 2.5, 5]);
  for(let i = 3; i < 8; i++) C.addPoint(cp, ROOM, 50 * i, 50 * i);
  const t8 = cp.points.map(p => p.t); assert.equal(t8.length, 8); assert.equal(t8[7], 5); for(let i = 1; i < 8; i++){ assert.ok(t8[i] > t8[i - 1]); near(t8[i] - t8[i - 1], 5 / 7, .002); }
  assert.equal(C.validate(cp).ok, true);
});

test('파일 이름: <이름>-camera-<길이>s.webm, 파일에 못 쓰는 글자는 - 로', () => {
  const C = api();
  assert.equal(C.fileName('김 고객 드레스룸', 30), '김-고객-드레스룸-camera-30s.webm');
  assert.equal(C.fileName('a/b:c*d?e"f<g>h|i', 10), 'a-b-c-d-e-f-g-h-i-camera-10s.webm');
  assert.equal(C.fileName('', 15), '프로젝트-camera-15s.webm'); assert.equal(C.fileName(null, undefined), '프로젝트-camera-30s.webm');
  assert.equal(C.fileName('x'.repeat(80), 5).length, 40 + '-camera-5s.webm'.length);
});

test('묶음(tools/build.js)에 c_video.js 가 c_ui.js 앞에 들어 있다', () => {
  const build = fs.readFileSync(path.join(__dirname, '../tools/build.js'), 'utf8');
  const list = /\[\s*'a_core\.js'[^\]]*\]/.exec(build); assert.ok(list, '조각 목록');
  const names = list[0].match(/'[^']+'/g).map(s => s.slice(1, -1));
  assert.ok(names.indexOf('c_video.js') >= 0 && names.indexOf('c_video.js') < names.indexOf('c_ui.js'), names.join(','));
});

/* ── 브라우저 부분(카메라 보관·복원)을 가짜 DOM·V·MediaRecorder 로 실행한다. rAF·onstop 은 직접 돌린다 ── */
function browser(){
  const fake = () => { const t = function(){}; t.isConnected = false; return new Proxy(t, {
    get: (o, k) => k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? [][Symbol.iterator].bind([]) : k in o ? o[k] : (o[k] = fake()),
    apply: () => fake(), set: (o, k, v) => { o[k] = v; return true; }}); };
  const raf = [], later = [];
  const view = {pos: [0, 1.5, 4], tgt: [0, 1, 0], fov: 40};
  const canvas = {width: 800, height: 450, hidden: false, clientWidth: 800, clientHeight: 450, captureStream: () => ({getTracks: () => []})};
  const V = {ok: true, mode: 'design', need: false, canvas, markG: {visible: true}, selObjs: [], controls: {enabled: true},
    cam: {aspect: 16 / 9, fov: 40, updateProjectionMatrix(){}}, fitThrows: false,
    r: {pr: 1, setPixelRatio(v){ this.pr = v; }, getPixelRatio(){ return this.pr; }, setSize(w, h){ canvas.width = w; canvas.height = h; }, getSize(v){ v.x = canvas.width; v.y = canvas.height; return v; }},
    getCam: () => JSON.parse(JSON.stringify(view)), putCam: c => { if(!c) return false; Object.assign(view, JSON.parse(JSON.stringify(c))); return true; },
    fit(){ if(V.fitThrows) throw new Error('fit'); }};
  class MediaRecorder { constructor(){ this.state = 'inactive'; } static isTypeSupported(m){ return m === 'video/webm'; }
    start(){ this.state = 'recording'; this.ondataavailable({data: {size: 10}}); } stop(){ this.state = 'inactive'; later.push(() => this.onstop()); } }
  const A = {id: 'pA', name: 'A', room: {...ROOM}, render: {camera: {pos: [1, 1.4, 3], tgt: [0, 1, 0], fov: 40}}};
  const B = {id: 'pB', name: 'B', room: {...ROOM}, render: {camera: {pos: [-2, 1.2, 5], tgt: [.5, 1, 0], fov: 35}}};
  const S = {cur: A, stage: 'video', dirty: false};
  const topBar = {inert: false}, panel = {inert: true}, body = {children: [topBar, panel], append(x){ this.children.push(x); x.remove = () => { this.children = this.children.filter(y => y !== x); }; }};
  const document = {hidden: false, head: fake(), body, addEventListener(){}, getElementById: id => id === 'stageVideo' || id === 'stageBody' ? fake() : null};
  const ctx = {Math, Number, Array, Error, JSON, String, Object, Proxy, Symbol, Blob: class { constructor(c, o){ this.size = 10; this.type = o.type; } },
    URL: {createObjectURL: () => 'blob:x', revokeObjectURL(){}}, performance: {now: () => ctx.now}, now: 0,
    requestAnimationFrame: f => { raf.push(f); return raf.length; }, cancelAnimationFrame(){}, MediaRecorder, HTMLCanvasElement: {prototype: {captureStream(){}}},
    THREE: {Vector2: class { constructor(){ this.x = 0; this.y = 0; } }}, h: () => fake(), toast(){}, document, V, S};
  ctx.window = ctx; vm.createContext(ctx); vm.runInContext(CONV, ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/c_video.js'), 'utf8'), ctx);
  const K = ctx.KS.video;
  const frames = (n, dt = .2) => { for(let i = 0; i < n && raf.length; i++){ ctx.now += dt * 1000; raf.splice(0).forEach(f => f()); } };
  const flush = () => later.splice(0).forEach(f => f());
  /* 프로젝트를 여는 것(setCur → V.load)을 흉내: S.cur 교체 + 저장 카메라를 놓는다 */
  const open = p => { S.cur = p; V.putCam(p.render.camera); };
  K.onStage('video');
  return {K, V, S, A, B, view, frames, flush, open, body, topBar, panel, cam: () => JSON.parse(JSON.stringify(view))};
}

test('녹화 전 카메라 = 녹화 후 카메라: 정상 종료·취소(무대 전환) 모두, 잠금도 풀린다', () => {
  for(const how of ['end', 'cancel']){
    const b = browser(); b.open(b.A); const before = b.cam();
    b.K.record(); assert.equal(b.K.state().recording, true, how); assert.equal(b.K.state().locked, true);
    b.frames(how === 'end' ? 400 : 5); assert.notDeepEqual(b.cam(), before, '녹화 중에는 경로를 따라 움직인다');
    if(how === 'cancel') b.K.onStage('design'); b.flush();
    assert.equal(b.K.state().recording, false, how); assert.equal(b.K.state().locked, false, how);
    same(b.cam(), before, how + ': 녹화 뒤 카메라가 녹화 전과 같다');
    if(how === 'end') assert.equal(b.K.state().last.name, 'A-camera-30s.webm');
  }
});

test('finish 안에서 예외가 나도 잠금이 풀리고 다시 녹화할 수 있다', () => {
  const b = browser(); b.K.record(); b.frames(3); b.V.fitThrows = true; b.K.onStage('design'); b.flush();
  assert.equal(b.K.state().recording, false); assert.equal(b.K.state().locked, false); assert.match(b.K.state().last.error, /취소|마무리/);
  b.V.fitThrows = false; b.K.onStage('video'); b.K.record(); assert.equal(b.K.state().recording, true);
});

test('다른 프로젝트로 바뀌면 A 의 보관 카메라를 B 에 덮어쓰지 않는다(탐색·재생·녹화 중 Projects 로 나가 B 열기)', () => {
  /* ① A 에서 처음으로(탐색) → hide 없이 B 열기 → design 무대로(hide) → B 카메라 그대로 */
  let b = browser(); b.K.home(); assert.equal(b.K.state().keep, true); b.open(b.B); b.K.onStage('design');
  same(b.cam(), b.B.render.camera, '탐색 뒤 B 를 열어도 B.render.camera 유지'); assert.equal(b.K.state().keep, false);
  /* ② 재생 중 B 열기 → 다음 프레임에서 멈추고 B 카메라를 건드리지 않는다 */
  b = browser(); b.K.play(); b.frames(3); b.open(b.B); b.frames(3); b.K.onStage('design');
  assert.equal(b.K.state().playing, false); same(b.cam(), b.B.render.camera, '재생 중 B 를 열어도 B 카메라 유지');
  /* ③ 녹화 중 B 열기 → 다음 프레임에서 녹화 취소, 녹화 전 A 카메라를 B 에 놓지 않는다 */
  b = browser(); b.K.record(); b.frames(5); b.open(b.B); b.frames(3); b.flush(); b.K.onStage('design'); b.flush();
  assert.equal(b.K.state().recording, false); assert.equal(b.K.state().locked, false); assert.match(b.K.state().last.error, /프로젝트가 바뀌어/);
  same(b.cam(), b.B.render.camera, '녹화 중 B 를 열어도 B 카메라 유지');
  /* ④ 녹화 중 B 열기 → 프레임 전에 바로 무대 전환(hide) → 취소, B 카메라 유지 */
  b = browser(); b.K.record(); b.frames(5); b.open(b.B); b.K.onStage('design'); b.frames(3); b.flush();
  assert.equal(b.K.state().recording, false); same(b.cam(), b.B.render.camera, 'hide 경로에서도 B 카메라 유지');
  /* ⑤ 같은 프로젝트(실행 취소 등으로 S.cur 객체만 교체, id 같음)는 되돌린다 */
  b = browser(); b.open(b.A); const before = b.cam(); b.K.home(); b.S.cur = JSON.parse(JSON.stringify(b.A)); b.K.onStage('design'); same(b.cam(), before, '같은 id 면 설계 카메라로 복원');
});

test('sameProject/holdCam: 같은 id 또는 같은 객체만 같은 프로젝트', () => {
  const C = api(), a = {id: 'a'}, a2 = {id: 'a'}, noId = {}, b = {id: 'b'};
  assert.equal(C.sameProject(C.holdCam({}, a), a2), true); assert.equal(C.sameProject(C.holdCam({}, a), b), false);
  assert.equal(C.sameProject(C.holdCam({}, noId), noId), true); assert.equal(C.sameProject(C.holdCam({}, noId), {}), false);
  assert.equal(C.sameProject(null, a), false); assert.equal(C.sameProject(C.holdCam({}, a), null), false);
});

test('mm↔m 변환은 b_view.js 한 곳: CAMPATH.toScene/toMm은 V.toScene/V.toMm 별칭, c_video.js에 자체 식 없음', () => {
  assert.ok(CONV, 'b_view.js에 V.toScene·V.toMm 두 줄이 있다');
  const src = fs.readFileSync(path.join(__dirname, '../src/c_video.js'), 'utf8');
  assert.doesNotMatch(src, /roomW \* \.001|m\[0\] \* 1000/, 'c_video.js는 0.001·1000 환산식을 직접 쓰지 않는다');
  const bv = fs.readFileSync(path.join(__dirname, '../src/b_view.js'), 'utf8');
  assert.doesNotMatch(bv, /position\.x\) \/ MM|position\.z \/ MM/, 'b_view.js 인라인 역변환 없음');
  const C = api(); for(const W of [600, 3200]) assert.deepEqual(JSON.parse(JSON.stringify(C.toMm(C.toScene([10, 20, 30], W), W))), [10, 20, 30]);
});

test('녹화 잠금 덮개는 body 전체(상단 바·패널 포함)를 막고, 끝나면 원래 inert 상태로 돌린다', () => {
  const b = browser(); b.K.record();
  assert.equal(b.body.children.length, 3, '덮개를 body에 붙인다'); assert.equal(b.topBar.inert, true, '상단 바도 막힘'); assert.equal(b.panel.inert, true);
  b.K.onStage('design'); b.flush();
  assert.equal(b.K.state().locked, false); assert.equal(b.body.children.length, 2, '덮개 제거'); assert.equal(b.topBar.inert, false, '상단 바 다시 사용'); assert.equal(b.panel.inert, true, '원래 inert였던 것은 그대로');
  const src = fs.readFileSync(path.join(__dirname, '../src/c_video.js'), 'utf8'); assert.match(src, /\.vs-lock\{position:fixed;inset:0/);
  assert.match(fs.readFileSync(path.join(__dirname, '../src/c_workflow.js'), 'utf8'), /\$\('\.vs-lock'\)\)return;/, '녹화 중 Ctrl+Z·Ctrl+S 무시');
});
