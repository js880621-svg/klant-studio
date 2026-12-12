'use strict';
// Render 무대(src/c_studio.js)의 순수 로직 검증: 다각형 상태기계, 내보내기 마스크(알파·16px 여백), 범위 마스크, 부위 마스크, 불러오기 검사, 첨부 축소 한도, 되돌리기 한도.
// DOM 없이 읽으므로 화면 부분은 실행되지 않는다(document 없음 → 순수 API만 돌려줌).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function load(){
  const ctx = {Math, Number, String, Array, Object, Set, Map, Uint8Array, Uint8ClampedArray, Float32Array, Date, parseInt, isNaN, console};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/c_studio.js'), 'utf8') + '\nthis.api = RenderStudio;', ctx);
  return ctx.api;
}
const R = load();
const arr = a => Array.from(a);

test('polygon: points add, closing needs 3 points (first-point click, Enter, double click), Esc cancels, Backspace removes, drag moves a point', () => {
  const P = R.Poly, p = P.create();
  assert.equal(P.click(p, 10, 10, 5), 'added'); assert.equal(P.click(p, 10, 10, 5), 'ignored', 'duplicate point ignored');
  assert.equal(P.click(p, 100, 10, 5), 'added'); assert.equal(P.enter(p), false, 'two points cannot close');
  assert.equal(P.click(p, 12, 12, 5), 'added', 'near the first point but fewer than 3 points → just a point'); assert.equal(p.pts.length, 3);
  assert.equal(P.backspace(p), true); assert.equal(p.pts.length, 2);
  assert.equal(P.click(p, 100, 100, 5), 'added'); assert.equal(P.click(p, 12, 13, 5), 'closed', 'first point within tolerance closes'); assert.equal(p.closed, true);
  assert.equal(P.click(p, 50, 50, 5), 'ignored'); assert.equal(P.backspace(p), false, 'closed polygon keeps its points');
  P.escape(p); assert.deepEqual(arr(p.pts), []); assert.equal(p.closed, false);
  // Enter
  [[0, 0], [50, 0], [50, 50]].forEach(q => P.click(p, q[0], q[1], 5)); assert.equal(P.enter(p), true); assert.equal(p.closed, true); P.escape(p);
  // 더블클릭: 두 번째 클릭의 중복 점을 빼고 닫는다
  [[0, 0], [50, 0], [50, 50], [51, 51]].forEach(q => P.click(p, q[0], q[1], 5)); assert.equal(p.pts.length, 4);
  assert.equal(P.dblclick(p, 51, 51, 5), true); assert.equal(p.pts.length, 3); assert.equal(p.closed, true); P.escape(p);
  // 끌기
  [[0, 0], [50, 0], [50, 50]].forEach(q => P.click(p, q[0], q[1], 5));
  assert.equal(P.dragStart(p, 49, 1, 5), 1); assert.equal(P.dragMove(p, 70, 5), true); assert.deepEqual(arr(p.pts[1]), [70, 5]); assert.equal(P.dragEnd(p), true);
  assert.equal(P.dragStart(p, 200, 200, 5), -1); assert.equal(P.dragMove(p, 1, 1), false); assert.equal(P.dragEnd(p), false);
  assert.equal(P.hit(p, 0, 0, 44), 0, 'touch tolerance');
});
test('export mask: edit region (not protected) is transparent, protected/unselected opaque, 16px alignment strips on the right/bottom stay opaque', () => {
  const w = 40, h = 20, edit = new Uint8Array(w * h), prot = new Uint8Array(w * h);
  for(let y = 0; y < h; y++) for(let x = 0; x < w; x++){ if(x >= 4 && x < 36) edit[y * w + x] = 255; if(x >= 10 && x < 14) prot[y * w + x] = 200; if(x === 20) edit[y * w + x] = 100; }
  const a = R.exportMaskAlpha(edit, prot, w, h), at = (x, y) => a[y * w + x];
  assert.deepEqual(arr(R.alignPad(w, h)), [8, 4]);
  assert.equal(at(5, 2), 0, 'edit → alpha 0'); assert.equal(at(0, 2), 255, 'outside edit'); assert.equal(at(11, 2), 255, 'protected wins over edit');
  assert.equal(at(20, 2), 255, 'coverage below 128 is not painted'); assert.equal(at(33, 2), 255, 'right alignment strip (x ≥ 32)'); assert.equal(at(31, 2), 0);
  assert.equal(at(5, 17), 255, 'bottom alignment strip (y ≥ 16)'); assert.equal(at(5, 15), 0);
  assert.ok(R.exportMaskAlpha(null, prot, w, h).every(v => v === 255), 'no edit region → fully opaque');
  const sq = R.exportMaskAlpha(edit, null, 32, 16); assert.equal(sq[5], 0); assert.equal(sq[0], 255);
});
test('scope mask: all = outside protection, selection = (parts ∪ edit) − protection, nothing → null', () => {
  const n = 6, parts = Uint8Array.from([255, 255, 0, 0, 0, 0]), edit = Uint8Array.from([0, 0, 255, 255, 0, 0]), prot = Uint8Array.from([0, 255, 0, 255, 0, 255]);
  assert.equal(R.scopeMaskU8('all', null, null, null, n), null);
  assert.equal(R.scopeMaskU8('sel', null, null, null, n), null, 'selection without anything selected = all without protection');
  assert.deepEqual(arr(R.scopeMaskU8('all', null, null, prot, n)), [255, 0, 255, 0, 255, 0]);
  assert.deepEqual(arr(R.scopeMaskU8('sel', parts, edit, prot, n)), [255, 0, 255, 0, 0, 0]);
  assert.deepEqual(arr(R.scopeMaskU8('sel', parts, null, null, n)), [255, 255, 0, 0, 0, 0]);
  assert.deepEqual(arr(R.scopeMaskU8('sel', null, null, prot, n)), [255, 0, 255, 0, 255, 0], 'selection empty but protection → protection only');
});
test('part mask from the ID map matches exact colors only; same-kind selection groups by part type', () => {
  const px = [[0, 0, 0], [0x12, 0x34, 0x56], [0x12, 0x34, 0x57], [0xab, 0xcd, 0xef], [0x12, 0x34, 0x56]], data = new Uint8ClampedArray(px.length * 4);
  px.forEach((c, i) => { data[i * 4] = c[0]; data[i * 4 + 1] = c[1]; data[i * 4 + 2] = c[2]; data[i * 4 + 3] = 255; });
  assert.deepEqual(arr(R.partMask(data, px.length, ['#123456'])), [0, 255, 0, 0, 255]);
  assert.deepEqual(arr(R.partMask(data, px.length, new Set(['#123456', '#abcdef']))), [0, 255, 0, 255, 255]);
  assert.deepEqual(arr(R.partMask(data, px.length, [])), [0, 0, 0, 0, 0]);
  assert.equal(R.hexOf(0x12, 0x34, 0x56), '#123456'); assert.equal(R.hexOf(0, 0, 0), '#000000');
  const parts = {s1: {type: 'shelf', mat: 'wood'}, s2: {type: 'shelf', mat: 'wood'}, s3: {type: 'shelf', mat: 'glass'}, p1: {type: 'post'}};
  const entries = [{hex: '#000001', id: 's1', kind: 'part', name: '선반 1'}, {hex: '#000002', id: 's2', kind: 'part', name: '선반 2'}, {hex: '#000003', id: 's3', kind: 'part', name: '선반 3'}, {hex: '#000004', id: 'p1', kind: 'part', name: '포스트 1'}, {hex: '#000005', id: 'wall:far', kind: 'wall', name: '정면 벽'}, {hex: '#000006', id: 'wall:left', kind: 'wall', name: '왼쪽 벽'}];
  const look = id => parts[id] || null;
  assert.deepEqual(arr(R.sameKindHexes(entries, entries[0], look)), ['#000001', '#000002']);
  assert.deepEqual(arr(R.sameKindHexes(entries, entries[4], look)), ['#000005', '#000006']);
  assert.deepEqual(arr(R.sameKindHexes(entries, entries[3], look)), ['#000004']);
  assert.deepEqual(arr(R.sameKindHexes(entries, entries[0], null)), ['#000001', '#000002', '#000003'], 'without a project lookup the name prefix groups all shelves');
  assert.equal(R.scopeLabel(new Set(['#000003']), entries, false), '선택 부위(선반 3)');
  assert.equal(R.scopeLabel(new Set(['#000003', '#000004']), entries, false), '선택 부위(2곳)');
  assert.equal(R.scopeLabel(new Set(), entries, true), '선택 영역'); assert.equal(R.scopeLabel(new Set(), entries, false), '전체');
});
test('import checks: type, 12MiB, exact pixel size (no resizing)', () => {
  assert.equal(R.checkImportFile({type: 'image/png', size: 1000}).ok, true);
  assert.equal(R.checkImportFile({type: 'image/webp', size: 12 * 1024 * 1024}).ok, true);
  assert.match(R.checkImportFile({type: 'image/gif', size: 10}).reason, /PNG·JPG·WEBP/);
  assert.match(R.checkImportFile({type: 'image/png', size: 12 * 1024 * 1024 + 1}).reason, /12MiB/);
  assert.equal(R.checkImportSize({w: 2048, h: 1536}, {w: 2048, h: 1536}).ok, true);
  const bad = R.checkImportSize({w: 1024, h: 768}, {w: 2048, h: 1536}); assert.equal(bad.ok, false); assert.match(bad.reason, /2048×1536/); assert.match(bad.reason, /1024×768/);
  assert.equal(R.checkImportSize({w: 0, h: 0}, {w: 2048, h: 1536}).ok, false);
});
test('attach shrink: longest side ≤ 1600 keeps the aspect ratio; fitUnder lowers quality first, then size, and gives up after 9 tries', () => {
  assert.deepEqual(Object.assign({}, R.shrinkPlan(2048, 1536, 1600)), {w: 1600, h: 1200, k: 1600 / 2048});
  assert.deepEqual(Object.assign({}, R.shrinkPlan(1200, 900, 1600)), {w: 1200, h: 900, k: 1});
  assert.equal(R.shrinkPlan(1536, 2048, 1600).h, 1600);
  const calls = [], enc = (side, q) => { calls.push([side, q]); return 'x'.repeat(Math.round(side * side * q)); };
  const fit = R.fitUnder(enc, {side: 1600, q: .84, maxLen: 700 * 1024});
  assert.ok(fit && fit.out.length <= 700 * 1024); assert.equal(calls[0][0], 1600); assert.equal(calls[0][1], .84);
  assert.deepEqual(calls.slice(0, 5).map(c => c[1]), [.84, .74, .64, .54, .54], 'quality steps down by .1 until it passes .6 (same rule as fileToDataUrl), then the side shrinks');
  assert.deepEqual(calls.slice(3, 6).map(c => c[0]), [1600, 1280, 1024]); assert.equal(fit.side, 1024); assert.ok(fit.tries <= 9);
  assert.equal(R.fitUnder(() => 'x'.repeat(10 * 1024 * 1024), {side: 1600, q: .84, maxLen: 700 * 1024}), null);
  assert.deepEqual(Object.assign({}, R.fitUnder(() => 'small', {side: 1600, maxLen: 10})), {out: 'small', side: 1600, q: .84, tries: 1});
  assert.equal(R.ATTACH_MAX, 700 * 1024); assert.equal(R.ATTACH_SIDE, 1600); assert.equal(R.PREVIEW_MAX, 1100);
});
test('undo history keeps at most 6 steps and returns the most recent first', () => {
  const H = R.createHistory(); assert.equal(H.cap, 6);
  for(let i = 1; i <= 8; i++) H.push({i});
  assert.equal(H.size, 6); assert.equal(H.undo().i, 8); assert.equal(H.undo().i, 7); assert.equal(H.size, 4);
  for(let i = 0; i < 4; i++) H.undo(); assert.equal(H.undo(), null); assert.equal(H.size, 0);
});
test('capture normalization and file stem', () => {
  assert.equal(R.normalizeCapture(null), null); assert.equal(R.normalizeCapture({beauty: 'data:image/jpeg;base64,xx'}), null);
  const c = R.normalizeCapture({beauty: 'data:image/png;base64,AAAA', id: 'data:image/png;base64,BBBB', map: {schema: 'klant-idmap/1', width: 16, height: 16, background: '#000000', entries: [{hex: '#ABCDEF', id: 'p1', kind: 'part', name: '선반 1'}, {hex: 'bad', id: 'x'}]}, cam: {pos: [0, 0, 0]}, meta: {projectName: '거실', capturedAt: '2026-12-11T14:03:00'}});
  assert.equal(c.map.entries.length, 1); assert.equal(c.map.entries[0].hex, '#abcdef'); assert.equal(c.id, 'data:image/png;base64,BBBB');
  assert.equal(R.normalizeCapture('data:image/png;base64,AAAA').id, null);
  assert.equal(R.normalizeCapture({beauty: 'data:image/png;base64,AAAA', id: 'data:image/png;base64,BBBB'}).id, null, 'ID 맵 설명(map)이 없으면 부위 선택 없음');
  assert.equal(R.fileStem(c.meta), '거실-261211-1403'); assert.equal(R.fileStem({}, 'Walk-In 12/A'), 'Walk-In 12A'); assert.equal(R.fileStem(null), 'klant');
  assert.equal(R.AI_BADGE, 'AI 실사화 · 실제 제품과 다를 수 있음'); assert.equal(R.pct(3, 12), 25);
});
test('id map skipped (parts > 128): normalizeCapture keeps beauty with id/map null, idInfo hides only the pick tool, export drops -id, note uses textContent-ready text with the count', () => {
  const cap = R.normalizeCapture({beauty: 'data:image/png;base64,AAAA', id: null, map: null, cam: {fov: 50}, meta: {idSkipped: {count: 143, limit: 128}, size: [2048, 1536]}});
  assert.ok(cap); assert.equal(cap.id, null); assert.equal(cap.map, null); assert.equal(cap.meta.idSkipped.count, 143);
  const info = R.idInfo(cap);
  assert.equal(info.pick, false); assert.equal(info.note, '부위 선택은 128개까지 · 이 캡처는 143개');
  assert.deepEqual(arr(info.files), ['beauty', 'mask', 'cam']);
  // id 문자열만 있고 map이 없어도 부위 선택은 숨긴다(계약상 둘은 같이 null)
  assert.equal(R.idInfo(R.normalizeCapture({beauty: 'data:image/png;base64,AAAA', id: 'data:image/png;base64,BBBB', map: null, meta: {}})).pick, false);
  const ok = R.normalizeCapture({beauty: 'data:image/png;base64,AAAA', id: 'data:image/png;base64,BBBB', map: {schema: 'klant-idmap/1', entries: [{hex: '#0A0B0C', id: 'p1', kind: 'shelf', name: '선반'}]}, meta: {}});
  const okInfo = R.idInfo(ok); assert.equal(okInfo.pick, true); assert.equal(okInfo.note, ''); assert.deepEqual(arr(okInfo.files), ['beauty', 'id', 'mask', 'cam']);
  assert.match(R.idInfo({beauty: 'x', id: null, map: null, meta: {}}).note, /부위 ID 맵이 없는/);
});
test('capture sync with KS.lastCapture: closed capture (space reset) clears the stage, a new capture opens, an older one picked from the list is kept', () => {
  assert.equal(R.captureSync(null, 'data:a', 'data:a'), 'clear', 'reset closed lastCapture → empty stage');
  assert.equal(R.captureSync(null, null, null), 'keep');
  assert.equal(R.captureSync({beauty: 'data:b'}, 'data:a', 'data:a'), 'open', 'new capture (incl. one with id/map null) → reopen, pick visibility recomputed');
  assert.equal(R.captureSync({beauty: 'data:a'}, null, null), 'open', 'undo of reset brings capture back');
  assert.equal(R.captureSync({beauty: 'data:a'}, 'data:a', 'data:a'), 'keep');
  assert.equal(R.captureSync({beauty: 'data:b'}, 'data:b', 'data:a'), 'keep', 'user chose an older capture from the list; same lastCapture does not pull it back');
});
test('memory limits: part outline cache is an LRU capped at 8, captures kept 4 (2 on touch devices)', () => {
  const m = new Map(); for(let i = 0; i < 20; i++){ R.lruSet(m, 'p' + i, i, 8); if(i === 10) R.lruGet(m, 'p5'); }
  assert.equal(m.size, 8); assert.deepEqual(arr(m.keys()), ['p12', 'p13', 'p14', 'p15', 'p16', 'p17', 'p18', 'p19']);
  const k = new Map(); ['a', 'b', 'c'].forEach(x => R.lruSet(k, x, x, 2)); R.lruGet(k, 'b'); R.lruSet(k, 'd', 'd', 2); assert.deepEqual(arr(k.keys()), ['b', 'd'], 'recently read entry survives');
  assert.equal(R.capsLimit(false), 4); assert.equal(R.capsLimit(true), 2);
});
test('renders attached in Render stay out of the design and the quote; AI renders (not 가구·소품 추가) go to proposal refs as 참고 (issueData allowlist)', () => {
  const core = fs.readFileSync(path.join(__dirname, '../src/a_core.js'), 'utf8'), wf = fs.readFileSync(path.join(__dirname, '../src/c_workflow.js'), 'utf8');
  const el = () => ({nodeType: 1, children: [], textContent: '', dataset: {}, append(){}, setAttribute(){}, addEventListener(){}, classList: {add(){}, remove(){}, toggle(){}}, querySelector(){ return null; }, querySelectorAll(){ return []; }});
  const ctx = {console, Map, Set, Date, JSON, Promise, TextEncoder, encodeURIComponent, unescape, setTimeout: () => 0, clearTimeout(){}, navigator: {}, window: {},
    localStorage: {getItem: () => null, setItem(){}, removeItem(){}}, document: {querySelector: el, querySelectorAll: () => [], createElement: el, createTextNode: t => ({nodeType: 3, textContent: String(t)})}, V: {ok: false}, toast(){}};
  vm.createContext(ctx); vm.runInContext(core + '\n' + wf + '\nglobalThis.api = {issueData, estimate};\n})();', ctx);
  const p = {id: 'p1', name: '드레스룸', revision: 2, line: '', manager: '', room: {w: 2400, d: 1800, h: 2400}, parts: [], acc: [], render: {}, walls: null,
    renders: [{id: 'r1', imageRef: 'img1', at: 1, ai: true, aiTask: 'photoreal', size: [1600, 1200], format: 'webp', bytes: 1000}]};
  const issued = ctx.api.issueData(p), text = JSON.stringify(issued);
  assert.equal(issued.design.renders, undefined); assert.equal('renders' in issued.design, false);
  // 2026-12-12 사장 결정: AI 이미지는 제안서에 "참고"로만(설계·견적에는 여전히 없음). 가구·소품 추가 결과는 제외
  const dq = JSON.stringify({design: issued.design, quote: issued.quote});
  assert.ok(!dq.includes('img1') && !dq.includes('"r1"'), 'no render reference in design + quote');
  assert.deepEqual(JSON.parse(JSON.stringify(issued.refs)).map(r => [r.imageRef, r.label]), [['img1', '참고(AI 실사화 · 실제 제품과 다를 수 있음)']]);
  p.renders.push({id: 'r2', imageRef: 'img2', ai: true, aiTask: 'add', noProposal: true}, {id: 'r3', imageRef: 'img3', ai: false}, {id: 'r4', imageRef: 'img4', ai: true, aiTask: null, noProposal: true}, {id: 'r5', imageRef: 'img5', ai: true});
  const again = ctx.api.issueData(p); assert.deepEqual(Array.from(again.refs, r => r.imageRef), ['img1']); assert.equal(JSON.stringify(again.quote), JSON.stringify(issued.quote), 'quote unchanged');
});
test('N3: imported external images stay out of proposal refs unless explicitly included; in-app AI keeps its task (add → noProposal)', () => {
  const F = R.aiAttachFlags;
  assert.deepEqual({...F(null, true)}, {ai: false, aiTask: null, noProposal: false, demo: false});
  assert.deepEqual({...F({external: true}, false)}, {ai: true, aiTask: null, noProposal: true, demo: false}, 'default: excluded');
  assert.deepEqual({...F({external: true}, true)}, {ai: true, aiTask: 'external', noProposal: false, demo: false}, 'explicit include');
  assert.deepEqual({...F({task: 'photoreal', demo: true}, true)}, {ai: true, aiTask: 'photoreal', noProposal: false, demo: true}, 'checkbox ignored for in-app results');
  assert.deepEqual({...F({task: 'add'}, true)}, {ai: true, aiTask: 'add', noProposal: true, demo: false});
  assert.deepEqual({...F({task: 'add', noProposal: true}, false)}.noProposal, true);
  const src = fs.readFileSync(path.join(__dirname, '../src/c_studio.js'), 'utf8');
  assert.match(src, /st\.ai = \{img, name: file\.name, size: file\.size, at: Date\.now\(\), task: null, external: true, noProposal: true\}/, 'import marks external');
  assert.match(src, /\.\.\.aiAttachFlags\(st\.ai, ui\.refChk\.checked\)/, 'attach uses the explicit checkbox');
  { const imp = src.slice(src.indexOf('async function importFile'), src.indexOf('external: true', src.indexOf('async function importFile')));
    assert.match(imp, /ui\.refChk\.checked = false/, 'B2: every new external import starts unchecked'); }
});
test('stage notifications: open capture → space reset → plan → undo restores capture → 3D → Render opens it again (seen updated only on Render)', () => {
  let seen = null, cur = null; const cap = {beauty: 'data:a'};
  const step = (last, stage) => { const r = R.captureStep(seen, last, cur, stage === 'studio'); seen = r.seen; if(r.act === 'clear') cur = null; if(r.act === 'open') cur = last.beauty; return r.act; };
  cur = 'data:a'; assert.equal(step(cap, 'studio'), 'keep', 'capture opened by sendToRender');
  assert.equal(step(null, 'design'), 'clear', 'space reset closes lastCapture → stage cleared even off Render');
  assert.equal(step(null, 'plan'), 'keep');
  assert.equal(step(cap, 'design'), 'keep', 'undo restored lastCapture; 3D notice must not mark it seen');
  assert.equal(step(cap, 'studio'), 'open', 'Render opens the restored capture'); assert.equal(cur, 'data:a');
  assert.equal(step(cap, 'studio'), 'keep');
  // 목록에서 고른 이전 캡처는 다른 무대를 다녀와도 유지
  cur = 'data:old'; assert.equal(step(cap, 'design'), 'keep'); assert.equal(step(cap, 'studio'), 'keep'); assert.equal(cur, 'data:old');
});

test('render.byteSize = dataURL 실제 바이트(base64 글자 수 × 3/4 − 채움), 글자 수가 아님', () => {
  const raw = Buffer.from('abcdefghij'), u = 'data:image/webp;base64,' + raw.toString('base64');
  assert.equal(R.dataUrlBytes(u), 10); assert.notEqual(R.dataUrlBytes(u), u.length);
  for(const n of [0, 1, 2, 3, 1000, 716799]) assert.equal(R.dataUrlBytes('data:image/jpeg;base64,' + Buffer.alloc(n).toString('base64')), n, n + '바이트');
  assert.equal(R.dataUrlBytes(''), 0); assert.equal(R.dataUrlBytes('없음'), 0);
  const src = fs.readFileSync(path.join(__dirname, '../src/c_studio.js'), 'utf8'); assert.match(src, /byteSize: dataUrlBytes\(fit\.out\)/); assert.doesNotMatch(src, /[^e]bytes: /, '옛 이름 bytes(글자 수)는 쓰지 않는다');
});

test('경계 규칙 하나(≥128): 보정 범위는 수정·보호를 ≥128 이진으로 바꾼 뒤 계산, % 표시 개수(onCount)도 같은 규칙', () => {
  const arr = a => Array.from(a);
  assert.deepEqual(arr(R.binMask(Uint8Array.from([0, 1, 127, 128, 200, 255]))), [0, 0, 0, 255, 255, 255]);
  assert.equal(R.binMask(null), null); assert.equal(R.onCount(Uint8Array.from([0, 127, 128, 255])), 2); assert.equal(R.onCount(null), 0);
  const prot = Uint8Array.from([0, 100, 128, 255, 0, 0]), edit = Uint8Array.from([255, 255, 255, 255, 127, 128]);
  /* 페더 없이(r 0): 선택 = 수정 ≥128, 보호 ≥128은 0, 보호 100(<128)은 보호 아님 */
  assert.deepEqual(arr(R.scopeMaskFeathered('sel', null, edit, prot, 6, 1, 0)), [255, 255, 0, 0, 0, 255]);
  assert.deepEqual(arr(R.scopeMaskFeathered('all', null, null, prot, 6, 1, 0)), [255, 255, 0, 0, 255, 255]);
  /* 내보내기 마스크와 같은 판정: 수정(투명) = 보정 범위 255인 곳(16px 여백 없는 16×1 크기로 비교) */
  const w = 16, n = w * w, p16 = new Uint8Array(n), e16 = new Uint8Array(n); for(let i = 0; i < n; i++){ p16[i] = (i * 37) & 255; e16[i] = (i * 91) & 255; }
  const ex = R.exportMaskAlpha(e16, p16, w, w), sc = R.scopeMaskFeathered('sel', null, e16, p16, w, w, 0);
  for(let i = 0; i < n; i++) assert.equal(ex[i] === 0, sc[i] === 255, 'px ' + i);
});

test('Save PNG 파일 이름 = <프로젝트 이름>-yymmdd-HHMM-render.png(내려받기 a 요소에 download 속성으로 지정)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/c_studio.js'), 'utf8');
  assert.match(src, /download\(blob, fileStem\(st\.cap\.meta, projName\(\)\) \+ '-render\.png'\)/);
  assert.match(src, /h\('a', \{href: u, download: name\}\)/);
  const d = new Date(2026, 11, 12, 9, 5);
  assert.equal(R.fileStem({projectName: '김 고객 드레스룸', capturedAt: d.toISOString()}) + '-render.png', '김 고객 드레스룸-261212-0905-render.png');
  assert.equal(R.fileStem({}, '') + '-render.png', 'klant-render.png', '이름이 없어도 download 가 아닌 이름');
});

/* 보류 첨부(PEND)·임시 저장본·저장: Store·IMG를 가짜로 둔 영역에서 실제 함수를 돌린다 */
function pendCtx(stored){
  const ctx = {Math, Number, String, Array, Object, Set, Map, Uint8Array, Uint8ClampedArray, Float32Array, Date, parseInt, isNaN, console, Promise, IMG: new Map(), kept: [],
    Store: {ownerKey: () => 'u1', keepImage: async (id, u) => { ctx.kept.push(id); stored[id] = u; }, getImage: async id => stored[id] || null, imageExists: async id => ctx.readError ? (() => { throw new Error('offline'); })() : ctx.unknown ? null : !!stored[id], dropImage(){}}};
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/c_studio.js'), 'utf8') + '\nthis.api = RenderStudio;', ctx); return ctx;
}
test('임시 저장본에는 아직 안 올라간 첨부를 넣지 않고(a_core saveDraft → stripPending), 복원 때 이미지 없는 첨부는 빼며, 없는 이미지를 가리키는 참조는 저장되지 않는다', async () => {
  const stored = {iOld: 'data:image/webp;base64,AA'}, ctx = pendCtx(stored), R2 = ctx.api;
  ctx.IMG.set('iNew', 'data:image/webp;base64,BB'); R2.PEND.add('iNew');
  const p = {id: 'p1', renders: [{id: 'r1', imageRef: 'iOld'}, {id: 'r2', imageRef: 'iNew'}]};
  const draft = R2.stripPending(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(JSON.parse(JSON.stringify(draft.renders.map(r => r.id))), ['r1'], '임시 저장본에는 저장소에 있는 첨부만');
  assert.match(fs.readFileSync(path.join(__dirname, '../src/a_core.js'), 'utf8'), /saveDraft\(p\)\{[^\n]*RenderStudio\.stripPending\(snapshot\)/, 'saveDraft가 stripPending을 부른다');
  /* 옛 임시 저장본(이 PR 전 형식 또는 다른 세션)에 사라진 이미지 참조가 있으면 복원 때 뺀다 */
  const old = {renders: [{id: 'r1', imageRef: 'iOld'}, {id: 'r3', imageRef: 'iGone'}, {id: 'r2', imageRef: 'iNew'}]};
  assert.equal(await R2.pruneMissing(old), 1); assert.deepEqual(JSON.parse(JSON.stringify(old.renders.map(r => r.id))), ['r1', 'r2'], '보류 중(iNew)은 두고, 어디에도 없는 iGone만 뺀다');
  assert.match(fs.readFileSync(path.join(__dirname, '../src/c_ui.js'), 'utf8'), /async function restoreDraft[\s\S]*?pruneMissing\(p\)[\s\S]*?사라졌습니다/, '복원 경로가 pruneMissing과 안내 한 줄을 쓴다');
  /* 저장: 보류 첨부는 올리고, 메모리에서도 사라진 보류 첨부는 참조째 뺀다 → 저장본의 모든 참조가 저장소에 있다 */
  R2.PEND.add('iLost'); const snap = {renders: [{id: 'r1', imageRef: 'iOld'}, {id: 'r2', imageRef: 'iNew'}, {id: 'r4', imageRef: 'iLost'}]};
  assert.deepEqual(JSON.parse(JSON.stringify(await R2.flushPending(snap, 'u1'))), ['iLost'], '뺀 imageRef 목록');
  assert.deepEqual(JSON.parse(JSON.stringify(snap.renders.map(r => r.id))), ['r1', 'r2']); assert.deepEqual(JSON.parse(JSON.stringify(ctx.kept)), ['iNew']); assert.equal(R2.PEND.size, 0);
  for(const r of snap.renders) assert.ok(stored[r.imageRef], r.imageRef + ' 저장소에 있음');
});

test('첨부 정리는 문서가 확실히 없을 때만 뺀다: 읽기 오류(오프라인)·권한 모름(null)이면 정상 첨부를 남긴다', async () => {
  const ctx = pendCtx({iOk: 'data:x'}), R2 = ctx.api, mk = () => ({ownerUid: 'u1', renders: [{id: 'a', imageRef: 'iOk'}, {id: 'b', imageRef: 'iMissing'}]});
  ctx.readError = true; let p = mk(); assert.equal(await R2.pruneMissing(p), 0, '읽기 예외'); assert.equal(p.renders.length, 2);
  ctx.readError = false; ctx.unknown = true; p = mk(); assert.equal(await R2.pruneMissing(p), 0, '모름(null)'); assert.equal(p.renders.length, 2);
  ctx.unknown = false; p = mk(); assert.equal(await R2.pruneMissing(p), 1, '문서 없음(false)만 뺀다'); assert.equal(p.renders[0].id, 'a');
  /* a_core Store.imageExists: 계정 모드 읽기 예외는 null, 문서 없음은 false, 있음은 true (실제 함수를 가짜 db로) */
  const core = fs.readFileSync(path.join(__dirname, '../src/a_core.js'), 'utf8'), a = core.indexOf('  async imageExists(id, ownerUid){'), b = core.indexOf('  dropImage(id){', a);
  const c2 = {IMG: new Map(), S: {cur: {ownerUid: 'u1'}, admin: false}, localStorage: {getItem: () => null}, JSON};
  vm.createContext(c2); vm.runInContext('this.St = {' + core.slice(a, b) + '};', c2); const St = c2.St;
  Object.assign(St, {mode: 'account', uid: 'u1', db: {collection: () => ({doc: id => ({get: async () => { if(id === 'boom') throw new Error('unavailable'); return {exists: id === 'yes'}; }})})}});
  assert.equal(await St.imageExists('yes'), true); assert.equal(await St.imageExists('no'), false); assert.equal(await St.imageExists('boom'), null, '읽기 오류는 모름');
  St.mode = 'local'; assert.equal(await St.imageExists('x'), false, '로컬 저장소가 비면 없음');
  c2.localStorage.getItem = () => '{"x":"data:y"}'; assert.equal(await St.imageExists('x'), true);
  c2.localStorage.getItem = () => { throw new Error('denied'); }; assert.equal(await St.imageExists('x'), null, '로컬 읽기 오류도 모름');
});
