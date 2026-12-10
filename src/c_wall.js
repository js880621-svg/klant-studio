/* ───────── 벽체 JSON: 외부에서 작성한 좌표를 검토하고 반영한다 ─────────
   파일은 도면 작성자 또는 외부 도구가 만든 보조 자료다. 파일 등록만으로 CAD를 자동 해석하거나 실측을 검증하지 않는다.
   좌표는 mm이고 위에서 본 그림 기준이다: X 오른쪽, Y 위쪽. room 은 제품을 놓는 방의 안쪽 사각형, front 는 정면 벽이다.
   프로젝트에는 p.walls = {name, h, room, front, walls: [{g, r}], opens: [{n, r, sill, head}], on} 으로 둔다(on = 실행으로 반영했는지). */
const WALLG = ['구조벽', '경량벽·마감'];
const WALL_NOT = '지원하는 벽체 JSON 형식이 아닙니다. 단위·공간·벽체 좌표 형식을 확인하세요.';
function wallRect(r){ return Array.isArray(r) && r.length === 4 && r.every(v => typeof v === 'number' && isFinite(v) && Math.abs(v) < 1e6) && r[2] > r[0] && r[3] > r[1]; }
/* 정면 벽에 따라 가로·깊이가 바뀐다 */
function wallDims(W){
  const a = W.room[2] - W.room[0], b = W.room[3] - W.room[1], side = W.front === 'left' || W.front === 'right';
  return {w: Math.round(side ? b : a), d: Math.round(side ? a : b), h: Math.round(W.h)};
}
function wallOver(W){
  const d = wallDims(W), nm = {w: '가로', d: '깊이', h: '높이'};
  for(const k of ['w', 'd', 'h']){ const R = ROOMDIM[k]; if(d[k] < R.lo || d[k] > R.hi) return '공간 ' + nm[k] + ' ' + fmt(d[k]) + 'mm가 넣을 수 있는 범위(' + fmt(R.lo) + '~' + fmt(R.hi) + 'mm)를 벗어납니다.'; }
  return '';
}
function wallParse(text){
  let j; try{ j = JSON.parse(text); }catch(e){ return {ok: false, why: WALL_NOT}; }
  if(!j || typeof j !== 'object' || !Array.isArray(j.walls)) return {ok: false, why: WALL_NOT};
  if(j.unit !== 'mm') return {ok: false, why: '단위가 mm인 벽체 파일만 넣을 수 있습니다.'};
  if(!j.walls.length || j.walls.length > 300) return {ok: false, why: '벽은 1개에서 300개까지 넣을 수 있습니다.'};
  if(typeof j.wall_height !== 'number' || !isFinite(j.wall_height)) return {ok: false, why: '벽체 파일에 벽 높이(wall_height)가 없습니다.'};
  if(!wallRect(j.room)) return {ok: false, why: '벽체 파일에 방의 안쪽 사각형(room)이 없습니다.'};
  const walls = [], opens = [], list = Array.isArray(j.openings) ? j.openings : [];
  for(let i = 0; i < j.walls.length; i++){
    const w = j.walls[i]; if(!w || !wallRect(w.rect)) return {ok: false, why: (i + 1) + '번째 벽의 좌표가 숫자가 아니거나 뒤집혀 있습니다.'};
    walls.push({g: w.group === WALLG[0] ? 0 : 1, r: w.rect.map(Math.round)});
  }
  if(list.length > 100) return {ok: false, why: '문·창 자리는 100곳까지 넣을 수 있습니다.'};
  for(let i = 0; i < list.length; i++){
    const o = list[i]; if(!o || !wallRect(o.rect)) return {ok: false, why: (i + 1) + '번째 문·창 자리의 좌표가 숫자가 아니거나 뒤집혀 있습니다.'};
    if(!Number.isFinite(o.sill)||!Number.isFinite(o.head)||o.sill<0||o.head<=o.sill||o.head>j.wall_height) return {ok:false,why:(i+1)+'번째 문·창의 하단(sill)과 상단(head)을 실제 mm 값으로 입력하세요.'};
    opens.push({n: String(o.name || '').slice(0, 40), r: o.rect.map(Math.round), sill: Math.round(o.sill), head: Math.round(o.head)});
  }
  const W = {name: String(j.name || '벽체').slice(0, 60), h: Math.round(j.wall_height), room: j.room.map(Math.round), front: ['top', 'bottom', 'left', 'right'].indexOf(j.front) >= 0 ? j.front : 'top', walls, opens};
  const over = wallOver(W); if(over) return {ok: false, why: over};
  if(!wallValid(W))return {ok:false,why:'정수 mm로 변환한 벽체 좌표·개구부를 확인하세요.'};
  wallBoxes(W);if(wallBoxes.lastError)return {ok:false,why:wallBoxes.lastError};
  return {ok: true, data: W};
}
function wallCandidate(p){ return p && (p.wallDraft || p.walls) || null; }
function wallValid(W){
  if(!W||!wallRect(W.room)||!Number.isFinite(W.h)||W.h<=0||!Array.isArray(W.walls)||!W.walls.length||W.walls.length>300||!Array.isArray(W.opens)||W.opens.length>100||!['top','bottom','left','right'].includes(W.front))return false;
  if(W.walls.some(w=>!w||!wallRect(w.r)||![0,1].includes(w.g)))return false;
  if(W.opens.some(o=>!o||!wallRect(o.r)||!Number.isFinite(o.sill)||!Number.isFinite(o.head)||o.sill<0||o.head<=o.sill||o.head>W.h))return false;
  return !wallOver(W);
}
/* 검토 후보 치수. 유효하지 않은 기존 데이터는 보존하되 실행하지 않는다. */
function wallWant(p){ const W=wallCandidate(p);return W&&wallValid(W)?wallDims(W):null; }
/* 파일 좌표(X, Y) → 방 좌표(x: 정면 벽을 따라 0..가로, z: 정면 벽 0에서 앞쪽으로 0..깊이) */
function wallTo(W){
  const r = W.room;
  return {top: (X, Y) => [X - r[0], r[3] - Y], bottom: (X, Y) => [r[2] - X, Y - r[1]], left: (X, Y) => [Y - r[1], X - r[0]], right: (X, Y) => [r[3] - Y, r[2] - X]}[W.front] || ((X, Y) => [X - r[0], r[3] - Y]);
}
function wallSpan(W, r){ const f = wallTo(W), a = f(r[0], r[1]), b = f(r[2], r[3]); return {x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1])}; }
/* 3D와 평면 그림에 쓰는 상자들. g: 0 구조벽, 1 경량벽·마감, 2 문·창 위 벽. far/near/left/right = 방의 어느 쪽 밖에 있는지 */
function wallBoxes(W){
  wallBoxes.lastError='';if(!wallValid(W))return [];
  const d=wallDims(W),out=[],open=W.opens.map(o=>Object.assign(wallSpan(W,o.r),{y0:o.sill,y1:o.head}));
  const subtract=(b,o)=>{
    const x0=Math.max(b.x0,o.x0),x1=Math.min(b.x1,o.x1),z0=Math.max(b.z0,o.z0),z1=Math.min(b.z1,o.z1),y0=Math.max(b.y0,o.y0),y1=Math.min(b.y1,o.y1);
    if(x0>=x1||z0>=z1||y0>=y1)return [b];
    const pieces=[],add=(a,c,e,f,g,h)=>{if(c>a&&f>e&&h>g)pieces.push({x0:a,x1:c,z0:e,z1:f,y0:g,y1:h,g:b.g});};
    add(b.x0,x0,b.z0,b.z1,b.y0,b.y1);add(x1,b.x1,b.z0,b.z1,b.y0,b.y1);
    add(x0,x1,b.z0,z0,b.y0,b.y1);add(x0,x1,z1,b.z1,b.y0,b.y1);
    add(x0,x1,z0,z1,b.y0,y0);add(x0,x1,z0,z1,y1,b.y1);
    return pieces;
  };
  for(const w of W.walls){
    let pieces=[Object.assign(wallSpan(W,w.r),{g:w.g,y0:0,y1:W.h})];
    for(const o of open){pieces=pieces.flatMap(b=>subtract(b,o));if(pieces.length+out.length>4000){wallBoxes.lastError='문·창을 나눈 벽체가 4,000조각을 넘습니다. 파일을 단순화하세요.';return [];}}
    if(pieces.length+out.length>4000){wallBoxes.lastError='벽체가 4,000조각을 넘습니다. 파일을 단순화하세요.';return [];}
    pieces.forEach(b=>out.push(Object.assign(b,{far:b.z1<=1,near:b.z0>=d.d-1,left:b.x1<=1,right:b.x0>=d.w-1})));
  }return out;
}

/* 위에서 본 벽체 그림(정면 벽이 위) */
function wallSvg(W){
  const d = wallDims(W), bs = wallBoxes(W).filter(b => b.g < 2), os = W.opens.map(o => wallSpan(W, o.r));
  const all = bs.concat(os, [{x0: 0, x1: d.w, z0: 0, z1: d.d}]), m = 200;
  const x0 = Math.min.apply(null, all.map(b => b.x0)) - m, x1 = Math.max.apply(null, all.map(b => b.x1)) + m, z0 = Math.min.apply(null, all.map(b => b.z0)) - m, z1 = Math.max.apply(null, all.map(b => b.z1)) + m;
  const root = svg('svg', {viewBox: [x0, z0, x1 - x0, z1 - z0].join(' '), role: 'img', 'aria-label': '위에서 본 벽체. 굵은 주황 선이 정면 벽입니다.', preserveAspectRatio: 'xMidYMid meet'});
  root.append(svg('rect', {x: x0, y: z0, width: x1 - x0, height: z1 - z0, fill: '#fff'}));
  root.append(svg('rect', {x: 0, y: 0, width: d.w, height: d.d, fill: '#e9a23b', 'fill-opacity': .12}));
  bs.slice().sort((a, b) => b.g - a.g).forEach(b => root.append(svg('rect', {x: b.x0, y: b.z0, width: b.x1 - b.x0, height: b.z1 - b.z0, fill: b.g ? '#b9b4aa' : '#55585c'})));
  os.forEach(o => root.append(svg('rect', {x: o.x0, y: o.z0, width: o.x1 - o.x0, height: o.z1 - o.z0, fill: '#2f9e5a', 'fill-opacity': .55})));
  root.append(svg('line', {x1: 0, y1: 0, x2: d.w, y2: 0, stroke: '#e9a23b', 'stroke-width': 7, 'vector-effect': 'non-scaling-stroke'}));
  return root;
}
function wallShow(){ renderDraw(); if(V.ok && S.cur){ V.buildRoom(); V.need = true; } if(inWork()){if(typeof redrawFlat==='function')redrawFlat();else if(S.stage==='elev')renderElev();} }
async function wallAttach(file){
  const p = S.cur; if(!p || !file) return;
  if(file.size > 1048576){ toast('1MB를 넘는 파일은 벽체 파일이 아닙니다.'); return; }
  let text = ''; try{ text = await file.text(); }catch(e){ toast(WALL_NOT); return; }
  if(S.cur !== p) return;
  const res = wallParse(text); if(!res.ok){ toast(res.why); return; }
  p.wallDraft = Object.assign(res.data, {on: false,sourceName:String(file.name||'벽체 JSON').slice(0,120),importedAt:Date.now()}); dwgMarkEdited(); DRAW.todo = true; wallShow();
  toast('벽체 후보를 등록했습니다. 실행에서 검토 후 반영하면 현재 벽체를 교체합니다.');
}
function wallFront(k){
  const p = S.cur, W = wallCandidate(p); if(!W || W.front === k) return;
  const next = Object.assign({}, W, {front: k}), over = wallOver(next); if(over){ toast(over); return; }
  p.wallDraft=Object.assign(clone(W),{front:k,on:false}); dwgMarkEdited(); DRAW.todo = true; wallShow();
}
function wallRemove(){
  const p=S.cur;if(!p||(!p.walls&&!p.wallDraft))return;
  openDlg('JSON 벽체 제거',h('p',{text:'적용한 JSON 벽체와 새 후보를 제거합니다. 공간 치수와 직접 등록한 벽은 유지합니다.'}),[
    h('button',{type:'button',class:'btn quiet',text:'취소',onclick:closeDlg}),
    h('button',{type:'button',class:'btn danger',text:'JSON 벽체 제거',onclick:()=>{if(S.cur!==p)return;delete p.walls;delete p.wallDraft;dwgMarkEdited();closeDlg();wallShow();toast('JSON 벽체를 제거했습니다. 공간 치수는 유지합니다.');}})
  ]);
}

function renderWall(body){
  const p = S.cur, W = wallCandidate(p);
  $('#dwgUp').textContent = W ? '벽체 파일 바꾸기' : '벽체 파일 넣기';
  if(!W){ body.append(h('p', {class: 'dempty', text: '벽체 JSON 파일을 등록하세요. 좌표와 공간 치수를 미리보기에서 확인한 뒤 실행에서 검토·반영할 수 있습니다. 도면 첨부와 CAD 자동 해석은 별개입니다.'})); return; }
  if(!wallValid(W)){body.append(h('p',{class:'dempty',text:'저장된 JSON 벽체에 유효하지 않은 좌표·높이·개구부가 있습니다. 원자료를 유지한 상태이며 3D에는 반영하지 않습니다.'}),h('button',{type:'button',class:'btn sm quiet',text:'JSON 벽체 제거',onclick:wallRemove}));return;}
  const d = wallDims(W), view = h('div', {class: 'dview wview'}); view.append(wallSvg(W));
  const side = h('div', {class: 'dside'},
    h('div', {class: 'file'}, h('b', {text: W.name, title: W.name})),
    h('div', null, h('h3', {text: '읽은 벽체'}), h('p', {class: 'wsum', text: '벽 ' + W.walls.length + '조각 · 문·통로 ' + W.opens.length + '곳 · 공간 ' + fmt(d.w) + ' × ' + fmt(d.d) + ' × ' + fmt(d.h)}),
      h('p', {class: 'note', text: (!p.wallDraft&&W.on) ? '검토한 벽체가 3D에 반영되어 있습니다.' : '검토 대기 후보입니다. 실행에서 확인한 뒤 반영하세요.'})),
    h('div', null, h('h3', {text: '정면 벽 (제품을 놓는 벽)'}), h('div', {class: 'chips', role: 'group', 'aria-label': '정면 벽'}, DWALL.map(w => chip(w[1], W.front === w[0], () => wallFront(w[0]))))),
    h('p', {class: 'note', text: '짙은 회색은 구조벽, 옅은 회색은 경량벽·마감, 초록은 문·통로 자리, 굵은 주황 선은 정면 벽입니다.'}),
    h('div', {class: 'file'}, h('button', {type: 'button', class: 'btn sm quiet', text: '벽체 빼기', onclick: wallRemove})));
  body.append(h('div', {class: 'dgrid'}, view, side));
}

