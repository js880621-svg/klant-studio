
/* ───────── 공통 UI ───────── */
let toastTimer = null;
function toast(msg, act, fn, ms){
  const t = $('#toast'); t.textContent = ''; t.append(h('span', {text: msg}));
  if(act) t.append(h('button', {type: 'button', text: act, onclick: () => { t.hidden = true; fn(); }}));
  t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms || (act ? 8000 : 3800));
}
/* 겹침이 남은 부품(포스트와 겹친 선반·행거·서랍)은 가로 위치·폭 외 수정·세로 끌기가 막힌다(개발3팀 PR #28 R3, 웹디자인 명세 3-1).
   조용히 되돌리지 않고 이유와 해소 방법을 알린다 */
const OVERLAP_DRAG_MSG = '겹침이 남아 있어 위아래로 옮길 수 없습니다. 아래 방법으로 겹침을 먼저 해소하세요.';
const OVERLAP_FIELD_TITLE = '겹침이 있어 지금은 바꿀 수 없습니다.';
function overlapBlocked(p, part){ return !!(p && part && part.type !== 'post' && validateDesign(p).errors.some(e => e.partId === part.id && e.code === 'collision')); }
/* 속성 패널 겹침 줄 아래 해소 방법(겹침이 남은 동안 항상). ②는 포스트 사이에 맞추기 칸으로 데려간다 */
function overlapFixNote(part){
  const go = h('button', {type: 'button', class: 'btn sm quiet', text: '포스트 사이에 맞추기', onclick: () => { S.inspectorTab = 'size'; renderInspector(); const el = $('#f_bay'); if(el) el.focus(); }});
  return h('p', {class: 'note overlap-fix', id: 'P-OVERLAP-FIX'}, '겹침 해소: ① 가로 위치나 폭 고치기 ② ', go, ' ③ 부품 삭제.');
}
function overlapDropNote(p, part, fallback){
  if(overlapBlocked(p, part)){ toast(OVERLAP_DRAG_MSG, null, null, 8000); return; }
  if(fallback) toast(fallback);
}
const press = (el, on) => el.setAttribute('aria-pressed', on ? 'true' : 'false');
const chip = (label, on, fn) => h('button', {type: 'button', 'aria-pressed': on ? 'true' : 'false', text: label, onclick: fn});
const chipset = (label, values, cur, fn) => h('div', {class: 'chips', role: 'group', 'aria-label': label}, h('span', {class: 'note', text: label}), values.map(v => chip(fmt(v), v === cur, () => fn(v))));
const sep = () => h('span', {class: 'sep', 'aria-hidden': 'true'});
const safeImg = u => (typeof u === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(u)) ? u : '';
const safeName = s => (String(s || 'klant').replace(/[^0-9A-Za-z가-힣 _-]/g, '').trim() || 'klant');
function delBtn(fn, label, warn){
  let armed = false, timer = null;
  const b = h('button', {type: 'button', class: 'btn sm quiet', text: label || '삭제', title: warn || null, onclick: () => {
    if(!armed){ armed = true; b.textContent = '지우기'; b.classList.add('danger'); if(warn) toast(warn); timer = setTimeout(() => { armed = false; b.textContent = label || '삭제'; b.classList.remove('danger'); }, 4000); return; }
    clearTimeout(timer); b.disabled = true; Promise.resolve(fn()).catch(e => { toast(saveError(e)); b.disabled = false; });
  }});
  return b;
}
function swatches(cur, ral, onPick){
  return h('div', {class: 'sw', role: 'group', 'aria-label': '마감'}, Object.keys(FIN).map(k => h('button', {type: 'button', title: FIN[k].name, 'aria-pressed': cur === k ? 'true' : 'false', onclick: () => onPick(k)},
    h('i', {style: 'background:' + (k === 'ral' ? (ral || FIN.ral.hex) : FIN[k].hex)}), h('span', {text: FIN[k].name}))));
}
function ralFields(o, done){
  return h('div', {class: 'grid2'},
    h('label', {class: 'fld'}, h('span', {text: '색상'}), h('span', {class: 'inp'}, h('input', {type: 'color', 'aria-label': 'RAL 색상', value: o.ral || FIN.ral.hex, onchange: e => { o.ral = e.target.value; done(); }}))),
    h('label', {class: 'fld'}, h('span', {text: 'RAL 번호'}), h('span', {class: 'inp'}, h('input', {type: 'text', placeholder: '예: 7016', maxlength: 12, value: o.ralCode || '', onchange: e => { o.ralCode = e.target.value.trim(); done(); }}))));
}
/* 대화상자 */
function openDlg(title, body, foot, cls){
  const v = $('#veil'); dlgBye(v); v.textContent = '';
  const d = h('div', {class: 'dlg' + (cls ? ' ' + cls : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title}, h('header', null, h('h2', {text: title}), h('button', {type: 'button', class: 'btn sm quiet', text: '닫기', onclick: closeDlg})), h('div', {class: 'body'}, body), foot ? h('footer', null, foot) : null);
  v.append(d); v.hidden = false; const f = d.querySelector('input,select,textarea'); if(f) f.focus();
}
function dlgBye(v){ if(v._bye){ const f = v._bye; v._bye = null; try{ f(); }catch(e){} } }   /* 창이 닫힐 때 할 일(미리보기 정리 등) */
function closeDlg(){ const v = $('#veil'); dlgBye(v); v.hidden = true; v.textContent = ''; }
function bigImage(u, title){ openDlg(title || '이미지', [h('img', {class: 'bigimg', src: u, alt: title || ''})]); }

/* ───────── 화면 전환 ─────────
   hub = Projects 첫 화면(제품군 고르기, 주소는 #design 그대로), projects = 고른 제품군·구분의 프로젝트 목록,
   design = 프로젝트 목록에서 연 작업 화면, render = 2D·3D 메뉴로 연 작업 화면. design과 render는 같은 작업 화면(#v-design)을 쓴다.
   주소: #design → hub, #design/<제품군>/<b2c|b2b> → projects, #design/work → design, #render → render, #library/<폴더> → 자료실의 폴더 안
   위쪽 메뉴: 프로젝트를 고르는 화면(hub, projects)은 Projects, 작업 화면(design, render)은 어느 길로 열었든 2D·3D에 불이 들어온다 */
const VIEWS = ['hub', 'projects', 'design', 'render', 'products', 'library', 'accounts', 'plugin'];
const PANE = {hub: 'hub', projects: 'projects', design: 'design', render: 'design', products: 'products', library: 'library', accounts: 'accounts', plugin: 'plugin'};
const NAV = {hub: 'design', projects: 'design', design: 'render', render: 'render', products: 'products', library: 'library', accounts: 'accounts', plugin: 'plugin'};
const inWork = () => S.view === 'design' || S.view === 'render';
function parseRoute(s){
  const a = String(s || '').replace(/^#/, '').split('/');
  if(a[0] === 'design'){
    if(a[1] === 'work') return {v: 'design'};
    if(CATS[a[1]]) return {v: 'projects', cat: a[1], seg: String(a[2] || '').toUpperCase() === 'B2B' ? 'B2B' : 'B2C'};
    return {v: 'hub'};
  }
  if(a[0] === 'library') return {v: 'library', folder: a[1] || null};
  return {v: a[0] !== 'hub' && a[0] !== 'projects' && VIEWS.indexOf(a[0]) >= 0 ? a[0] : 'hub'};
}
const listHash = (cat, seg) => 'design/' + cat + '/' + String(seg).toLowerCase();
const hashOf = v => v === 'hub' ? 'design' : (v === 'projects' ? listHash(S.pcat, S.seg) : (v === 'design' ? 'design/work' : (v === 'library' && S.libFolder ? 'library/' + S.libFolder : v)));
function go(v){ const hs = hashOf(v); if((location.hash || '').slice(1) !== hs){ try{ location.hash = hs; }catch(e){} } show(v); }
function showHash(){
  const r = parseRoute((location.hash || '').slice(1));
  if(r.v === 'projects'){ if(r.cat !== S.pcat || r.seg !== S.seg) S.pSel = null; S.pcat = r.cat; S.seg = r.seg; }
  if(r.v === 'library') setLibFolder(r.folder);
  show(r.v);
}
function openList(cat, seg){ if(cat !== S.pcat || seg !== S.seg) S.pSel = null; S.pcat = cat; S.seg = seg; go('projects'); }
function show(v){
  if(VIEWS.indexOf(v) < 0) v = 'hub';
  if(Site.on && !Site.me) return;                          /* 로그인 전에는 아무 화면도 그리지 않는다 */
  if(v === 'accounts' && !(Site.on && S.admin)) v = 'hub';  /* 계정 관리는 외부 사이트의 관리자만 */
  if(v === 'plugin' && !S.admin) v = 'hub';                  /* Plug-in 목록은 관리자만 */
  const work = v === 'design' || v === 'render';
  if(work && !S.cur) setCur(latestProject() || S.example);
  S.view = v;
  $$('#main > .view').forEach(el => { el.hidden = el.id !== 'v-' + PANE[v]; });
  $$('[data-nav]').forEach(a => { if(a.dataset.nav === NAV[v]) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if(v === 'hub') renderHub();
  if(v === 'projects') renderProjects();
  /* 설계 화면은 3D가 기본이다(2026-12-11 2D 숨기기). WebGL을 못 쓰면 2D 입면을 자동으로 보여 준다 */
  if(work){ applyStage(!V.ok ? 'elev' : v === 'design' ? 'design' : (S.stage3 === 'render' ? 'render' : 'design')); renderDesign(); requestAnimationFrame(() => { V.fit(); drawNow(); }); }
  if(v === 'products') renderProducts();
  if(v === 'library') renderLibrary();
  if(v === 'accounts') renderAccounts();
  if(v === 'plugin') renderPlug();
}
function tidy(p){
  p.parts = p.parts || []; p.acc = p.acc || []; p.photos = p.photos || []; p.wall = p.wall || 'white';
  p.render = Object.assign({kelvin: 3000, bright: 100, edges: false, cams: []}, p.render || {});
  p.room = Object.assign({w: 3200, d: 2000, h: 2400, left: true, right: true, base: 80, plan: null}, p.room || {});
  if(p.walls&&typeof wallValid==='function'&&!wallValid(p.walls))p.walls.on=false;
  reconcileAssembly(p); return p;
}
function setCur(p){
  S.cur = tidy(clone(p)); S.sel = null; S.bay = bays(S.cur).length ? 0 : null; S.editing = false; S.dirty = false; S.ptab = 'add'; S.stage = typeof V !== 'undefined' && V.ok ? 'design' : 'elev'; S.stage3 = 'design'; S.camDesign = null; S.codeText = ''; S.codeMsg = null;
  historyBegin(); if(V.ok){ V.mode = 'design'; V.load(); }
  dropOtherCapture(S.cur.id);
  if(!S.cur.example && Store.mode!=='pending')LS.set('klant.lastProject.'+Store.ownerKey(),S.cur.id);
}
/* 다른 프로젝트를 열면 그 프로젝트의 캡처(KS.lastCapture)와 초기화로 치운 캡처(KS.captureUndo)를 비운다(meta.projectId 기준). 같은 프로젝트를 다시 열면 둔다 */
function dropOtherCapture(id){
  const K = typeof window !== 'undefined' && window.KS; if(!K) return;
  const capId = c => c && c.meta ? c.meta.projectId : undefined;
  if(K.lastCapture && capId(K.lastCapture) !== id) K.lastCapture = null;
  if(K.captureUndo && K.captureUndo.projectId !== id) K.captureUndo = null;
}
/* 임시 저장본 복원: 이미지가 없는 Render 첨부 참조(저장 전에 닫혀 사라진 것)는 빼고 한 줄로 알린다 */
async function restoreDraft(draft){
  const revision=S.cur.revision, p=tidy(clone(draft.snapshot)); p.revision=revision;
  const lost = typeof RenderStudio!=='undefined'&&RenderStudio.pruneMissing ? await RenderStudio.pruneMissing(p) : 0;
  S.cur=p; changed(); if(lost) toast('저장하기 전에 닫혀 Render 첨부 '+lost+'개가 사라졌습니다. 다시 첨부해 주세요.');
}
function openProject(p){
  if(S.cur && S.cur.id === p.id){ go('design'); return; }   /* 열어 둔 프로젝트는 저장하지 않은 변경까지 그대로 이어서 연다 */
  const run = () => { setCur(p); go('design'); const draft=Store.loadDraft(p.id); if(draft && draft.snapshot && draft.changedAt>num(p.updatedAt)) toast('이 기기의 임시 저장본이 있습니다.', '임시 저장본 복원',()=>restoreDraft(draft)); };
  if(S.dirty && S.cur) toast('저장하지 않은 변경이 있습니다.', '저장하지 않고 열기', run); else run();
}

/* ───────── Projects 첫 화면: 제품군 → B2C / B2B ───────── */
const countOf = (cat, seg) => S.projects.filter(p => catOf(p) === cat && (p.seg || 'B2C') === seg).length;
function renderHub(){
  const box = $('#doors'); box.textContent = '';
  const about = {kitchen: '주방 · 하부장·상부장·키큰장을 벽을 따라 배치하고 견적을 냅니다.', wardrobe: '드레스룸 · PAAVO, LASDUN을 부품 단위로 배치하고 견적을 냅니다.'};
  ['kitchen', 'wardrobe'].forEach(cat => box.append(h('div', {class: 'door', 'data-cat': cat}, h('h2', {text: CATS[cat]}), h('p', {text: about[cat]}),
    h('div', {class: 'go', role: 'group', 'aria-label': CATS[cat]}, ['B2C', 'B2B'].map(seg => h('button', {type: 'button', class: 'btn', 'data-seg': seg, 'aria-label': CATS[cat] + ' ' + seg + ', 프로젝트 ' + countOf(cat, seg) + '건', onclick: () => openList(cat, seg)}, seg, h('span', {text: '프로젝트 ' + fmt(countOf(cat, seg)) + '건'})))))));
  const r = $('#resume'), p = S.cur; r.textContent = ''; r.hidden = !p;
  if(p){ const who = p.ownerName || boardMe();   /* 프로젝트 현황과 같은 줄 모양: 이름 · 담당 · 마지막 수정일 */
    r.append(h('span', {class: 'note', text: '열어 둔 프로젝트'}), h('b', {text: p.name || '이름 없는 프로젝트'}),
      h('span', {class: 'who', text: [who ? '담당 ' + who : '', S.dirty ? '저장하지 않은 변경 있음' : ''].filter(Boolean).join(' · ')}), h('span', {class: 'when', text: p.updatedAt && !p.example ? day(p.updatedAt) : '저장 전'}),
      h('button', {type: 'button', class: 'btn sm', text: '이어서 작업', onclick: () => go('design')}), h('button', {type: 'button', class: 'btn sm quiet', text: '2D·3D로 보기', onclick: () => go('render')})); }
  renderBoard();
}

/* ───────── 프로젝트 현황 ─────────
   Projects 첫 화면의 목록: 프로젝트 이름 · 담당(저장한 계정 이름) · 마지막 수정일, 최근에 고친 순서.
   작업자는 자기 것만 본다. 관리자는 서버 규칙이 허용하면 모든 담당자의 것을 본다(읽기만). */
const BOARD = {run: 0, key: '', at: 0, busy: false, others: [], state: ''};
function boardMe(){ return Site.on && Site.me ? (Site.me.name || Site.me.loginId || '') : ''; }
/* 로그아웃하면 불러 둔 목록과 화면에 그린 줄을 비운다 */
function boardForget(){
  BOARD.run++; BOARD.key = ''; BOARD.at = 0; BOARD.busy = false; BOARD.others = []; BOARD.state = '';
  const rows = $('#boardRows'), note = $('#boardNote'); if(rows) rows.textContent = ''; if(note) note.textContent = '';
}
/* 관리자만: 다른 담당자의 프로젝트를 읽어 온다. 화면을 열 때마다가 아니라 30초에 한 번까지만 */
function boardLoad(){
  const key = Store.ownerKey();
  if(BOARD.busy || (BOARD.key === key && Date.now() - BOARD.at < 30000)) return;
  const run = ++BOARD.run; BOARD.busy = true;
  Store.listAdminProjects().then(rows => ({others: rows.filter(p => p.ownerUid !== key), state: 'all'}), e => ({others: [], state: e && e.code === 'permission-denied' ? 'denied' : 'failed'}))
    .then(got => { if(run !== BOARD.run) return; BOARD.busy = false; BOARD.key = key; BOARD.at = Date.now(); BOARD.others = got.others; BOARD.state = got.state; if(S.view === 'hub') renderBoard(); });
}
function renderBoard(){
  const box = $('#boardRows'), note = $('#boardNote'); if(!box || !note) return;
  const all = !!S.admin && Store.mode === 'account', me = boardMe(), ready = all && BOARD.key === Store.ownerKey();
  if(all) boardLoad();
  const rows = S.projects.map(p => ({name: p.name, who: me, at: num(p.updatedAt)}))
    .concat(ready ? BOARD.others.map(p => ({name: p.name, who: p.ownerName || '', at: num(p.updatedAt)})) : [])
    .sort((a, b) => b.at - a.at);
  box.textContent = '';
  rows.forEach(r => box.append(h('div', {class: 'brow'}, h('b', {text: r.name || '이름 없는 프로젝트'}), h('span', {class: 'who', text: r.who ? '담당 ' + r.who : ''}), h('span', {class: 'when', text: day(r.at)}))));
  if(!rows.length) box.append(h('p', {class: 'empty', text: '저장한 프로젝트가 아직 없습니다.'}));
  note.textContent = !all ? (Site.on ? '내 프로젝트입니다. 최근에 고친 순서입니다.' : '이 브라우저에 저장한 프로젝트입니다. 최근에 고친 순서입니다.')
    : !ready ? '다른 담당자의 프로젝트를 불러오는 중입니다.'
    : BOARD.state === 'denied' ? '지금은 내 프로젝트만 보입니다. 다른 담당자의 프로젝트는 서버 규칙을 게시한 뒤에 보입니다.'
    : BOARD.state === 'failed' ? '지금은 내 프로젝트만 보입니다. 다른 담당자의 프로젝트를 불러오지 못했습니다. 잠시 뒤 이 화면을 다시 열어 주세요.'
    : '모든 담당자의 프로젝트입니다. 최근에 고친 순서입니다.';
}

/* ───────── 프로젝트 ───────── */
function segList(){ return S.projects.filter(p => catOf(p) === S.pcat && (p.seg || 'B2C') === S.seg).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)); }
function shownList(){ return S.projects.length ? segList() : (S.pcat === 'wardrobe' ? [S.example] : []); }
function pickProject(){ const all = shownList(); return all.find(p => p.id === S.pSel) || all[0] || null; }
/* 메뉴에서 바로 작업 화면을 열 때: 보던 목록의 프로젝트, 없으면 가장 최근에 저장한 프로젝트 */
function latestProject(){ return pickProject() || S.projects.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null; }
function renderProjects(){
  const kit = S.pcat === 'kitchen';
  $('#pTitle').textContent = CATS[S.pcat];
  $$('#segSeg button').forEach(b => press(b, b.dataset.seg === S.seg));
  $('#pNote').textContent = (Store.mode === 'local' ? '계정 저장소에 연결되지 않아 지금은 이 브라우저에만 임시로 저장됩니다.' : (Site.on ? '내 계정으로 저장한 프로젝트만 이 목록에 보입니다. 다른 계정에는 보이지 않습니다.' : '내가 저장한 프로젝트만 이 목록에 보입니다. 같은 링크로 들어온 다른 사람에게는 보이지 않습니다.'));
  const rows = $('#pRows'), all = shownList(), sel = pickProject(); rows.textContent = ''; S.pSel = sel ? sel.id : null;
  if(!all.length) rows.append(h('p', {class: 'empty', text: CATS[S.pcat] + ' ' + S.seg + ' 프로젝트가 아직 없습니다. 새 프로젝트를 눌러 공간 치수부터 입력하세요.'}));
  all.forEach(p => {
    const t = safeImg(p.thumb);
    rows.append(h('button', {type: 'button', class: 'row', 'aria-current': sel && p.id === sel.id ? 'true' : null, onclick: () => { S.pSel = p.id; renderProjects(); }, ondblclick: () => openProject(p)},
      t ? h('img', {src: t, alt: ''}) : h('span', {class: 'noimg'}),
      h('span', null, h('b', {class: 'name', text: p.name || '이름 없음'}), h('span', {class: 'meta'}, p.example ? h('span', {class: 'tag', text: '예시 · 저장 전'}) : h('span', {text: '담당 ' + (p.manager || '미정')}), p.line ? h('span', {text: p.line}) : null, h('span', {text: '부품 ' + fmt((p.parts || []).length) + '개'}))),
      h('span', {class: 'sum'}, h('b', {text: won(quoteShown(estimate(tidy(p))))}), h('span', {text: p.example ? '샘플 단가' : day(p.updatedAt)}))));
  });
  const img = $('#pShot'), cap = $('#pShotCap'), facts = $('#pFacts'), tags = $('#pTags'); facts.textContent = ''; tags.textContent = ''; $('#pConfirm').hidden = true;
  $('#pOpen').hidden = !sel; $('#pDel').hidden = !sel || !!sel.example;
  if(sel){
    $('#pName').textContent = sel.name || '이름 없음';
    tags.append(h('span', {class: 'tag', text: sel.example ? '예시' : (sel.seg || 'B2C')})); if(sel.line) tags.append(' ', h('span', {class: 'tag', text: sel.line}));
    const t = safeImg(sel.thumb), e = estimate(tidy(sel));
    if(t){ img.src = t; img.hidden = false; cap.textContent = sel.example ? '예시 구성 · 3000K 실내 렌더링' : '마지막으로 저장한 구성의 실내 렌더링'; }
    else { img.hidden = true; cap.textContent = V.ok ? '저장하면 실내 렌더링이 여기에 표시됩니다' : '3D 화면을 불러오지 못해 미리보기가 없습니다'; }
    const fact = (k, v) => h('div', null, h('dt', {text: k}), h('dd', {text: v}));
    facts.append(fact('공간 폭 × 높이', fmt(sel.room.w) + ' × ' + fmt(sel.room.h)), fact('칸', bays(sel).length + '개'), fact('조명', (Math.round(e.ledW * 10) / 10) + 'W'), fact((quoteTermsActive(e.summary) ? '예상 견적 합계' : '예상 견적') + (S.catSample ? '(샘플)' : ''), won(quoteShown(e))));
  } else { $('#pName').textContent = ''; img.hidden = true; cap.textContent = '선택한 프로젝트가 없습니다'; }
  const st = kit ? null : stats(S.projects.filter(p => catOf(p) === S.pcat)), box = $('#pStats'); box.textContent = ''; box.hidden = !st;
  if(st){
    const max = Math.max.apply(null, st.rows.map(r => r[1]).concat([1]));
    box.append(h('h2', {text: '부품 사용 평균'}), h('p', {text: '내가 저장한 ' + CATS[S.pcat] + ' 프로젝트 ' + st.n + '건 기준, 프로젝트 1건에 들어간 수량입니다.'}),
      h('div', null, st.rows.map(r => h('div', {class: 'bar'}, h('span', {text: r[0]}), h('span', null, h('i', {style: 'width:' + Math.round(r[1] / max * 100) + '%'})), h('b', {text: (Math.round(r[1] * 10) / 10) + r[2]})))));
  }
}

/* ───────── 설계 ───────── */
function renderDesign(){ if(!S.cur) return; renderTop(); renderPal(); renderCtx(); renderEst(); renderStage(); renderBar(); renderDraw(); renderInspector(); }
function changed(o){
  reconcileAssembly(S.cur); noteEdit(); S.dirty = true; if(V.ok) V.rebuild();
  renderTop(); renderCtx(); renderEst(); if(!(o && o.keepPal) || S.ptab==='list') renderPal(); redrawFlat(); drawNow(); renderInspector(); updateSaveStatus();
}
function select(id, bay){
  S.sel = id || null; S.codeMsg = null;
  if(id){ const part = partById(id), b = part && part.type !== 'post' ? bayOfPart(S.cur, part) : null; if(b) S.bay = b.i; }
  else { S.bay = bay == null ? null : bay; S.editing = false; }
  if(V.ok) V.mark(); renderCtx(); renderPal(); redrawFlat(); drawNow(); renderInspector();
}
function renderTop(){
  reviveCapture();
  const p = S.cur, bs = bays(p), ps = posts(p), cat = catOf(p), seg = p.seg || 'B2C', flat = S.stage === 'elev' || S.stage === 'plan';
  const result = S.stage === 'studio' || S.stage === 'video', cap = !!(window.KS && window.KS.lastCapture);
  $('#stageName').textContent = S.stage === 'plan' ? '평면 · 2D' : S.stage === 'studio' ? 'Render' : S.stage === 'video' ? 'Video' : '정면 입면 · 2D';
  $$('#stageTabs [data-stage]').forEach(b=>press(b,b.dataset.stage===S.stage || (S.stage==='render'&&b.dataset.stage==='design'))); historyButtons();
  /* 평면·입면 탭은 2D 도면을 연 동안에만 보인다. 3D로 가는 길은 '3D로 돌아가기' 하나(탭의 3D 버튼은 숨김) */
  $('#stageTabs').hidden = !flat; $$('#stageTabs [data-stage="design"]').forEach(b => { b.hidden = true; });
  $('#stageName').hidden = !flat && !result; $('#modeSeg').hidden = flat;
  /* 결과 묶음 [Render|VR|Video]: Render는 캡처가 있어야 열린다. VR은 준비 중(markup에서 disabled) */
  $$('#resultTabs [data-stage]').forEach(b => { press(b, b.dataset.stage === S.stage); if(b.dataset.stage === 'studio'){ b.disabled = !cap; b.title = cap ? '' : '3D에서 캡처하면 열립니다'; b.setAttribute('aria-describedby', 'renderLock'); } });
  $('#renderLock').hidden = cap || result;   /* 잠금 이유를 툴팁만이 아니라 화면 글로(터치·키보드 사용자) */
  $$('#modeSeg button').forEach(b => press(b, b.dataset.mode === S.stage));
  $('#btnSwap').textContent = flat ? '3D로 돌아가기' : '2D 도면 보기';
  const pill = $('#pill'); pill.textContent = '';
  if(bs.length) pill.append('칸 ', h('b', {text: bs.length + '개'}), ' · 전체 폭 ', h('b', {text: fmt(ps[ps.length - 1].x - ps[0].x + POST.w) + 'mm'}), ' · 포스트 높이 ', h('b', {text: fmt(Math.max.apply(null, ps.map(q => q.h)))}), ' · ', h('b', {text: finName(ps[0])}));
  else pill.append(cat === 'kitchen' ? '왼쪽 품목에서 캐비닛을 누르면 벽을 따라 놓입니다.' : '아직 칸이 없습니다. 왼쪽에서 칸 추가를 누르세요.');
  const back = $('#curBack'); back.textContent = '← ' + CATS[cat] + ' · ' + seg; back.setAttribute('href', '#' + listHash(cat, seg));
  $('#curName').textContent = p.name || '이름 없는 프로젝트';
  const tag = $('#curTag'); tag.textContent = p.example ? '예시 · 저장 전' : (p.line || ''); tag.hidden = !tag.textContent;
}
function renderStage(){
  const st = S.stage, elev = st === 'elev' || st === 'plan', kit = catOf(S.cur) === 'kitchen', studio = st === 'studio', video = st === 'video', K = window.KS || {};
  $('#gl').hidden = elev || !V.ok || studio; $('#elev').hidden = !elev; $('#dims').hidden = !elev; $('#rpanel').hidden = st !== 'render' || !V.ok; $('#now').hidden = st !== 'design' || !PV.ok;
  /* 결과 무대 마운트: 안쪽은 c_studio.js(KS.studio)·c_video.js(KS.video)가 그린다. Render 조각이 아직 없으면 빈 흰 화면 대신 안내만 */
  $('#stageStudio').hidden = !studio || !K.studio; $('#stageVideo').hidden = !video; $('#stageBody').classList.toggle('video', video);
  const dz = $('#v-design'); if(dz) dz.dataset.stage = st;   /* .design[data-stage="studio"]: 왼쪽·오른쪽 패널을 숨기고 무대가 전체 폭 */
  $('#hint').hidden = st !== 'design' || !V.ok; $('#tip2d').hidden = !elev;
  const msg = $('#glMsg'); msg.hidden = elev || (V.ok && !(studio && !K.studio));
  if(!V.ok) msg.textContent = "3D 화면을 불러오지 못했습니다. 위의 '2D 도면 보기'에서 부품 추가, 입면, 견적은 그대로 쓸 수 있습니다."; else if(studio) msg.textContent = 'Render 화면이 아직 연결되지 않았습니다. 캡처는 보관되어 있습니다.';
  if(elev) redrawFlat();
  let ri=$('#renderInfo');if(!ri){ri=h('p',{class:'note',id:'renderInfo'});$('#rpanel').append(ri);}ri.textContent=V.ok&&V.renderStats?V.renderStats().message:'';
  const rd = S.cur.render; $('#kelvin').value = rd.kelvin; $('#kVal').textContent = rd.kelvin + 'K'; $('#bright').value = rd.bright; $('#bVal').textContent = rd.bright + '%'; $('#edges').checked = !!rd.edges;
  /* 캡처 버튼 안내는 실제 캡처 크기(V.snapSize: 프리셋·기기 한도 폴백)로 만든다. 화각 40° 고정이라 화면과 구도가 조금 다를 수 있다는 것도 알린다 */
  if(V.ok && st === 'render'){ const sz = V.snapSize(rd.size); $('#btnCapture').title = '현재 구도를 ' + sz.w + '×' + sz.h + ' PNG와 같은 크기의 부위 ID 맵으로 캡처해 Render 탭을 엽니다'; $('#captureNote').textContent = '캡처는 ' + sz.w + '×' + sz.h + ' PNG(' + sz.preset + (sz.fallback ? ', 이 기기는 작은 크기로 찍습니다' : '') + ') · 화각 40° 기준이라 지금 화면과 구도가 조금 다를 수 있습니다.'; }
  renderCtx();
}
/* 무대 종류: elev = 2D 입면, plan = 2D 평면('2D 도면 보기'로 연다), design = 3D 작업(기본), render = 렌더링,
   studio = Render 결과(캡처 보정·AI 수정, c_studio.js가 #stageStudio에 그린다), video = Video(c_video.js, 3D 화면은 그대로 두고 아래 #stageVideo), vr = 준비 중.
   결과 무대(studio·video·vr)는 3D 상태(V.mode·카메라)를 바꾸지 않고, 결과 무대에서 3D·2D로 돌아갈 때는 직전 3D 무대(S.stage3)에서 온 것으로 본다.
   무대가 바뀔 때마다 window.KS.onStage(name)을 부른다(결과 조각이 받는 알림). 무대는 저장 값(S.cur)에 넣지 않는다 */
function applyStage(m){
  const was = isResult(S.stage) ? (S.stage3 || 'design') : S.stage; S.stage = m; if(m === 'design' || m === 'render') S.stage3 = m;
  if(V.ok && !isResult(m)){
    if(m !== 'elev' && m !== 'plan'){ V.mode = m === 'render' ? 'render' : 'design'; V.applyMode(); V.applyLight(); }
    if(m === 'render' && was !== 'render'){ S.camDesign = V.getCam(); V.camPending = null; }
    if(m !== 'render' && was === 'render' && S.camDesign){ V.putCam(S.camDesign); S.camDesign = null; }
  }
  const K = typeof window !== 'undefined' && window.KS; if(K && typeof K.onStage === 'function') K.onStage(m);
}
const isResult = m => m === 'studio' || m === 'video' || m === 'vr';
/* Render는 캡처(KS.lastCapture)가 있어야, VR은 아직 열리지 않는다 */
const canStage = m => !isResult(m) || m === 'video' || (m === 'studio' && !!(typeof window !== 'undefined' && window.KS && window.KS.lastCapture));
/* 공간 초기화가 치운 캡처(KS.captureUndo): 되돌리기로 장면이 초기화 전(같은 프로젝트·같은 sceneHash)으로 돌아오면 다시 살린다. renderTop이 그릴 때마다 확인한다 */
function reviveCapture(){
  const K = typeof window !== 'undefined' && window.KS, u = K && K.captureUndo; if(!u || !S.cur || K.lastCapture) return false;
  if(S.cur.id !== u.projectId || typeof V.sceneHash !== 'function' || V.sceneHash(S.cur) !== u.hash) return false;
  K.lastCapture = u.capture; K.captureUndo = null; return true;
}
function setStage(m){ if(!canStage(m)) return false; applyStage(m); renderTop(); renderStage(); renderBar(); if(m !== 'elev' && m !== 'plan') requestAnimationFrame(() => V.fit()); return true; }
/* ───────── 치수 입력칸: 치는 동안 바로 반영한다 ─────────
   범위를 벗어난 값은 반영하지 않고, 칸을 떠날 때 마지막으로 반영된 값으로 되돌린다. 위·아래 화살표는 10mm(Shift는 100mm)씩 바꾼다 */
const ROOMDIM = {w: {lo: 600, hi: 8000, label: '가로 폭'}, d: {lo: 600, hi: 6000, label: '깊이'}, h: {lo: 1800, hi: 3500, label: '천장 높이'}};
function dimShow(el, v){ el._v = v; if(document.activeElement !== el){ el.value = v == null ? '' : fmt(v); el.classList.remove('bad'); } }
function dimWire(el, get){
  let t = 0, touched = false;
  const read = () => { const d = el.value.replace(/[^0-9]/g, ''); return d ? Number(d) : NaN; };
  const run = commit => {
    clearTimeout(t); const m = get(); if(!m || !S.cur) return;
    const v = read(), ok = v >= m.lo && v <= m.hi; let done = true;
    if(ok && v !== el._v){ done = m.apply(v) !== false; if(done){ el._v = v; touched = true; } }
    el.classList.toggle('bad', !(ok && done) && !isNaN(v));
    if(commit){
      if(!ok && !isNaN(v) && v !== el._v) toast(m.label + ' 값은 ' + fmt(m.lo) + '~' + fmt(m.hi) + 'mm 사이로 입력하세요.');
      el.value = el._v == null ? '' : fmt(el._v); el.classList.remove('bad');
      if(touched){ touched = false; if(m.done) m.done(); }
    }
  };
  el.addEventListener('focus', () => { el.value = el._v == null ? '' : String(el._v); el.select(); });
  el.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => run(false), 180); });
  el.addEventListener('blur', () => run(true));
  el.addEventListener('keydown', e => {
    if(e.key === 'Enter'){ e.preventDefault(); el.blur(); }
    else if(e.key === 'Escape'){ e.stopPropagation(); el.value = el._v == null ? '' : String(el._v); el.blur(); }   /* 값만 되돌리고, 고른 부품은 그대로 둔다 */
    else if(e.key === 'ArrowUp' || e.key === 'ArrowDown'){
      const m = get(); if(!m) return; e.preventDefault();
      const cur = read(), step = (e.shiftKey ? 100 : 10) * (e.key === 'ArrowUp' ? 1 : -1);
      el.value = String(clamp((isNaN(cur) ? num(el._v, m.lo) : cur) + step, m.lo, m.hi)); run(false);
    }
  });
}
/* 공간 치수를 바꾼다(여러 개를 한 번에): 입면·3D·견적이 따라 바뀐다 */
function setRoom(o){
  const p = S.cur, rm = p.room; let any = false;
  Object.keys(o).forEach(k => { if(rm[k] !== o[k]){ rm[k] = o[k]; any = true; } });
  if(!any) return false;
  noteEdit(); S.dirty = true; if(V.ok){ V.buildRoom(); V.rebuild(); }
  renderTop(); renderCtx(); renderEst(); renderBar(); redrawFlat(); drawNow(); renderInspector();
  return true;
}
function setRoomDim(k, v){ const o = {}; o[k] = v; setRoom(o); }
function roomSettled(){
  const p = S.cur; if(!p) return;
  if(V.ok) V.setCam('home');
  if(p.parts.some(x => (x.type === 'post' ? x.x : x.x + x.w) > p.room.w)) toast('바뀐 공간 폭을 넘는 부품이 있습니다. 위치를 확인하세요.');
}
const roomDim = k => ({lo: ROOMDIM[k].lo, hi: ROOMDIM[k].hi, label: ROOMDIM[k].label, apply: v => setRoomDim(k, v), done: roomSettled});
function renderBar(){
  const p = S.cur, rm = p.room, flat = S.stage === 'elev' || S.stage === 'plan' || S.stage === 'studio';   /* Render 결과 무대에도 벽 색상·카메라는 숨긴다(3D 화면이 없다) */
  dimShow($('#rmW'), rm.w); dimShow($('#rmD'), rm.d); dimShow($('#rmH'), rm.h);
  const w = $('#walls'); w.textContent = ''; w.hidden = flat; w.append(h('span', {class: 'note', text: '벽 색상'}));
  Object.keys(WALLS).forEach(k => w.append(h('button', {type: 'button', title: WALLS[k][0], 'aria-label': '벽 색상 ' + WALLS[k][0], 'aria-pressed': p.wall === k ? 'true' : 'false', style: 'background:' + WALLS[k][1], onclick: () => { p.wall = k; noteEdit(); if(V.ok){ V.buildRoom(); V.need = true; } renderBar(); }})));
  const shots = $('#camShots'); shots.textContent = '';
  (p.render.cams || []).forEach((c, i) => shots.append(h('button', {type: 'button', 'aria-pressed': 'false', text: '시점 ' + (i + 1), title: '누르면 이 시점으로 이동', onclick: () => V.putCam(c)}), h('button', {type: 'button', 'aria-pressed': 'false', 'aria-label': '시점 ' + (i + 1) + ' 지우기', text: '×', onclick: () => { p.render.cams.splice(i, 1); noteEdit(); renderBar(); }})));
  $('#camBar').hidden = !V.ok || flat;   /* 벽 색상과 카메라는 3D에서만 쓴다 */
}
function drawNow(){
  if(!S.cur) return; const part = partById(S.sel), title = $('#nowTitle'), cap = $('#nowCap');
  if(part){ title.textContent = TYPE[part.type] + (part.type === 'shelf' ? ' · ' + MAT[part.mat] : ''); cap.textContent = describe(part) + (part.type === 'cabinet' ? '' : ' · ' + finName(part)); drawPV(part); }
  else {
    const b = S.bay != null ? bays(S.cur)[S.bay] : null;
    title.textContent = b ? (b.i + 1) + '번 칸' : '전체';
    cap.textContent = b ? '폭 ' + fmt(b.w) + ' · 품목을 누르면 이 칸의 빈 자리에 놓입니다.' : (S.cur.parts.length ? '전체 구성 · 부품이나 칸을 누르면 그 대상이 여기에 보입니다.' : '칸을 추가하면 여기에 보입니다.');
    const group = b ? [b.a, b.b].concat(inBay(S.cur, b)) : S.cur.parts;
    if(PV.ok){ if(group.length) drawPV(group); else { clearGroup(PV.holder); PV.r.setSize(448, 256, false); PV.r.render(PV.scene, PV.cam); PV.last = null; } }
  }
}
function previewItem(it){
  const part = partFromItem(it); if(!part){ return; }
  $('#nowTitle').textContent = it.name; $('#nowCap').textContent = [it.code, it.spec, priceText(it)].filter(Boolean).join(' · '); drawPV(part);
}
/* 공통 사양(S-DEFAULTS): 새 부품에 적용되는 마감. 바꾸면 공통을 따르던 부품만 바뀌고 예외는 남는다(되돌리기 한 칸).
   문구는 조사를 붙이지 않는 "항목: 값" 꼴(RAL 비규격처럼 영문·숫자로 끝나는 이름에도 맞게, 웹디자인 명세 2-4).
   견적 변동(명세 2-3): 바꾸기 전·후 확정 소계(estimate().total)의 차이와 미확정 줄 수의 변화. 계산이 실패해도 적용은 막지 않는다 */
function finishQuoteBefore(p){ try{ const e = estimate(p); return {total: e.total, open: e.unresolved.length}; } catch(_){ return null; } }
function finishQuoteDelta(before, p){
  if(!before) return null;
  try{ const e = estimate(p); return {from: before.total, to: e.total, diff: e.total - before.total, openFrom: before.open, open: e.unresolved.length}; } catch(_){ return null; }
}
const signedWon = n => (n > 0 ? '+' : n < 0 ? '−' : '') + won(Math.abs(n));
function finishDeltaText(d){
  if(!d) return '견적 변동을 계산하지 못했습니다. 적용 후 견적에서 확인하세요.';
  return (d.diff ? '확정 소계 ' + signedWon(d.diff) : '확정 소계 변동 없음') + (d.open > d.openFrom ? ' · 미확정 ' + (d.open - d.openFrom) + '건 늘었습니다' : '');
}
/* 결과 기준 건수(명세 2-6): 새 공통값과 같아진 옛 예외는 "따름"으로 센다 */
function finishResultText(p){
  const c = finishCounts(p);
  return c.follow + '개 부품 · ' + (c.exceptions ? '예외 ' + c.exceptions + '개 유지' : '예외 없음');
}
function changeDefaults(next){
  const p = S.cur, mark = HISTORY.edit, before = finishQuoteBefore(p), r = setProjectFinish(p, next); THUMBS.clear(); changed(); if(HISTORY.edit === mark) return;
  toast('공통 마감을 바꿨습니다: ' + finName(r.defaults) + ' · ' + finishResultText(p) + ' · ' + finishDeltaText(finishQuoteDelta(before, p)), '되돌리기', undoOnce(p));
}
/* 토스트의 되돌리기: 그 뒤에 다른 편집이 없을 때만 한 칸 되돌린다 */
function undoOnce(p){ const mark = HISTORY.edit; return () => { if(S.cur === p && HISTORY.edit === mark) historyStep(false); else toast('그 뒤에 다른 편집이 있어 위쪽 실행 취소(↶)로 되돌려 주세요.'); }; }
function askApplyAll(){
  const p = S.cur, d = projectFinish(p), n = finishCounts(p).exceptions; if(!n) return;
  let delta = null;
  try{ const next = clone(p); applyFinishAll(next); delta = finishQuoteDelta(finishQuoteBefore(p), next); } catch(_){ delta = null; }
  const ok = h('button', {type: 'button', class: 'btn primary', text: '예외도 모두 바꾸기', onclick: () => { closeDlg(); const before = finishQuoteBefore(S.cur), c = applyFinishAll(S.cur); THUMBS.clear(); changed();
    toast('예외 부품의 마감을 바꿨습니다: ' + finName(d) + ' · ' + c + '개 부품 · ' + finishDeltaText(finishQuoteDelta(before, S.cur)), '되돌리기', undoOnce(p)); }});
  const money = delta ? h('p', {class: 'note num', id: 'S-APPLY-DELTA'}, '확정 소계 ' + won(delta.from) + ' → ' + won(delta.to) + ' (', h('b', {text: delta.diff ? signedWon(delta.diff) : '변동 없음'}), ')')
    : h('p', {class: 'note', id: 'S-APPLY-DELTA', text: '견적 변동을 계산하지 못했습니다. 적용 후 견적에서 확인하세요.'});
  const openLine = delta && (delta.open || delta.openFrom) ? h('p', {class: 'note num', text: '미확정 항목: ' + delta.openFrom + '건 → ' + delta.open + '건'}) : null;
  openDlg('예외 ' + n + '개 부품의 마감을 바꿉니다', [h('div', {id: 'S-APPLY-ALL'},
    h('p', {text: '공통 마감: ' + finName(d) + '. 목재·유리 선반과 목재 서랍은 바꾸지 않습니다.'}), money, openLine)],
    [h('button', {type: 'button', class: 'btn quiet', text: '취소', onclick: closeDlg}), ok]);
}
function renderDefaults(p){
  const d = projectFinish(p), c = finishCounts(p), ral = Object.assign({}, d);
  return h('div', {class: 'group', id: 'S-DEFAULTS'}, h('h3', {text: '공통 사양 · 마감'}), h('p', {class: 'note', text: '새 부품에 적용되는 기본값입니다.'}),
    swatches(d.finish, d.ral, k => { if(k !== d.finish) changeDefaults({finish: k}); }),
    d.finish === 'ral' ? ralFields(ral, () => changeDefaults({ral: ral.ral, ralCode: ral.ralCode})) : null,
    h('p', {class: 'note', text: c.target ? '공통 따름 ' + c.follow + '개 · 예외 ' + c.exceptions + '개' : '부품을 넣으면 공통 사양이 적용됩니다.'}),
    c.exceptions ? h('button', {type: 'button', class: 'btn sm quiet', text: '전체에 적용', onclick: askApplyAll}) : null);
}
/* 왼쪽: 부품 추가 · 배치 목록 · 세부 수정 */
function renderPal(){
  const p = S.cur, body = $('#palBody'), kit = catOf(p) === 'kitchen'; body.textContent = '';
  renderCodeEntry();
  $$('#palTabs button').forEach(b => press(b, b.dataset.ptab === S.ptab));
  $('#cntParts').textContent = p.parts.length ? '(' + p.parts.length + ')' : '';
  if(S.ptab === 'list'){ renderList(body); return; }
  /* Kitchen: 칸·포스트 없이 캐비닛을 벽을 따라 놓으므로 공통 금속 마감과 칸 자동 배치는 보이지 않는다 */
  if(kit) body.append(h('p', {class: 'note', text: '캐비닛을 누르면 정면 벽에 붙여 왼쪽 벽부터 빈 자리에 놓입니다. 위치는 세부 수정에서 벽까지 거리로 고칩니다.'}));
  if(!kit) body.append(renderDefaults(p));
  if(!kit) body.append(h('div', {class: 'group'}, h('h3', {text: '자동 배치'}),
    chipset('칸 폭', [600, 800, 900, 1000], S.bayW, v => { S.bayW = v; renderPal(); }),
    h('div', {class: 'grid2'}, h('button', {type: 'button', class: 'btn sm', text: '칸 추가', onclick: doAddBay}), h('button', {type: 'button', class: 'btn sm primary', text: '공간에 맞춰 채우기', onclick: doAutoLayout})),
    h('p', {class: 'note', text: '칸을 추가하면 포스트가 알아서 세워집니다. 아래 품목을 누르면 선택한 칸의 빈 자리에 놓입니다.'})));
  const cats = kit ? [['all', '전체'], ['cabinet', '캐비닛']] : [['all', '전체'], ['post', '포스트'], ['shelf', '선반'], ['hanger', '행거'], ['drawer', '서랍'], ['cabinet', '옷장'], ['led', '조명'], ['acc', '부속']];
  if(!cats.some(c => c[0] === S.cat)) S.cat = 'all';
  const shown=S.catalog.filter(it=>paletteShows(it,p)),brands=Array.from(new Set(shown.map(it=>it.brand||'미지정'))),models=Array.from(new Set(shown.filter(it=>!S.brandFilter||(it.brand||'미지정')===S.brandFilter).map(it=>it.modelName||it.line||'미지정')));
  const filter=(label,value,values,update)=>h('label',{class:'fld'},h('span',{text:label}),h('span',{class:'inp'},h('select',{'aria-label':label,value:value||'',onchange:e=>{update(e.target.value);renderPal();}},h('option',{value:'',text:'전체'}),values.map(v=>h('option',{value:v,text:v})))));
  body.append(h('div',{class:'grid2'},filter('브랜드',S.brandFilter,brands,v=>{S.brandFilter=v;S.modelFilter='';}),filter('모델',S.modelFilter,models,v=>{S.modelFilter=v;})));
  body.append(h('div', {class: 'group'}, h('h3', null, '품목 ', S.catSample ? h('span', {class: 'tag', text: '샘플 단가'}) : null),
    h('div', {class: 'chips', id: 'catChips', role: 'group', 'aria-label': '품목 분류'}, cats.map(c => chip(c[1], S.cat === c[0], () => { S.cat = c[0]; renderPal(); }))),
    h('div', {class: 'cards', id: 'cardsBox'})));
  fillCards(false);
  if(PV.ok) drawNowSoon();
}
/* 코드는 목록 탭과 카탈로그 스크롤에 관계없이 같은 위치에서 입력한다. */
function renderCodeEntry(){
  const host = $('#catalogQuickBox'); if(!host || !S.cur) return;
  const ae = document.activeElement, typing = !!(ae && ae.id === 'codeIn'), caret = typing ? [ae.selectionStart, ae.selectionEnd] : null;
  host.hidden = false; host.replaceChildren();
  host.append(codeBox()); updateCodePreview();
  if(typing){ const input = $('#codeIn'); input.focus({preventScroll:true}); try{ input.setSelectionRange(caret[0], caret[1]); }catch(e){} }
}
function updateCodePreview(){
  const el = $('#codePreview'); if(!el) return;
  const tokens = parseCodes(S.codeText), bay = S.bay == null ? 0 : S.bay;
  if(!tokens.length){ el.textContent = catOf(S.cur) === 'kitchen' ? '캐비닛 코드를 넣으면 정면 벽을 따라 빈 자리에 놓입니다 · 부품을 선택하면 코드로 교체할 수 있습니다.' : bays(S.cur).length ? (bay + 1) + '번 칸에 추가 · 부품을 선택하면 코드로 교체할 수 있습니다.' : '선반·행거바·서랍을 처음 넣으면 칸과 포스트가 함께 만들어집니다.'; return; }
  el.textContent = tokens.slice(0,3).map(t => t.item && !t.why ? t.item.code + ' × ' + t.qty + ' · ' + (t.bay == null ? bay + 1 : t.bay) + '번 칸' : (t.code || t.raw) + ' · ' + t.why).join(' / ') + (tokens.length > 3 ? ' 외 ' + (tokens.length - 3) + '개' : '');
}
/* 품목 코드 입력: 치는 동안 아래 목록이 좁혀지고, Enter를 누르면 선택한 칸에 놓인다 */
function codeBox(){
  const part = partById(S.sel), m = S.codeMsg;
  const example = (catOf(S.cur) === 'kitchen' ? S.catalog.find(it => paletteShows(it, S.cur)) : S.catalog.find(it => it.key === 'shelf-metal')) || S.catalog[0];
  const inp = h('input', {type: 'text', id: 'codeIn', placeholder: example ? '예: ' + example.code + '*2' : '등록된 품목 코드', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: 400, 'aria-label': '품목 코드 입력', 'aria-describedby': 'codeHelp codePreview', value: S.codeText || '',
    oninput: e => { S.codeText = e.target.value; if(S.codeMsg){ S.codeMsg = null; const el = $('#codeMsg'); if(el) el.hidden = true; } fillCards(true); updateCodePreview(); },
    onkeydown: e => {
      if(e.key === 'Enter' && !e.isComposing){ e.preventDefault(); runCodes(e.shiftKey); }
      else if(e.key === 'Escape' && S.codeText){ e.stopPropagation(); S.codeText = ''; S.codeMsg = null; e.target.value = ''; const el = $('#codeMsg'); if(el) el.hidden = true; fillCards(true); updateCodePreview(); }
    }});
  return h('div', {class: 'codebox'},
    h('label', {class:'code-label', htmlFor:'codeIn', text:'품목 코드로 빠르게 배치'}),
    h('div', {class: 'coderow'}, h('span', {class: 'inp'}, inp), h('button', {type: 'button', class: 'btn primary', text: '넣기', onclick: () => runCodes(false)})),
    part ? h('button', {type: 'button', class: 'btn sm', title: '코드 칸에서 Shift+Enter를 눌러도 됩니다', text: '선택한 ' + TYPE[part.type] + ' 바꾸기', onclick: () => runCodes(true)}) : null,
    h('div', {class: 'codemsg', id: 'codeMsg', role: 'status', hidden: !m}, m && m.ok ? h('p', {text: m.ok}) : null, m ? m.bad.map(x => h('p', {class: 'bad', text: x})) : null),
    h('p', {class:'note code-preview', id:'codePreview', role:'status', 'aria-live':'polite'}),
    h('p', {class: 'note', id: 'codeHelp', text: 'Enter 넣기 · Shift+Enter 교체. 수량 *2, 칸 @2, 여러 코드는 쉼표. 전체 입력을 검토한 뒤 한 번에 반영합니다.'}));
}
function fillCards(preview){
  const box = $('#cardsBox'); if(!box) return;
  const q = lastCode(S.codeText), chips = $('#catChips'); if(chips) chips.hidden = !!q;
  const list = (q ? matchItems(q) : S.catalog.filter(it => S.cat === 'all' || String(it.key).indexOf(S.cat) === 0)).filter(it => paletteShows(it, S.cur)).filter(it=>(!S.brandFilter||(it.brand||'미지정')===S.brandFilter)&&(!S.modelFilter||(it.modelName||it.line||'미지정')===S.modelFilter));
  box.textContent = '';
  if(list.length) list.forEach(it => box.append(card(it)));
  else box.append(h('p', {class: 'note', text: q ? '"' + q + '"에 맞는 품목이 없습니다. 코드를 확인하거나 Products에서 등록하세요.' : '이 분류에 등록된 품목이 없습니다. Products에서 등록하세요.'}));
  if(preview && PV.ok){ if(q && list.length && partFromItem(list[0])) previewItem(list[0]); else drawNow(); }
}
/* 입력한 코드를 실행한다: 넣기(여러 개 가능) 또는 선택한 부품 바꾸기(코드 하나) */
function runCodes(replace){
  const p = S.cur; if(!p) return;
  const toks = parseCodes(S.codeText);
  const stop = text => { S.codeMsg = {ok: null, bad: [text]}; renderPal(); };
  if(!toks.length){ stop('품목 코드를 입력하세요.'); return; }
  const invalid = toks.filter(t => !t.item || t.why);
  if(invalid.length){ stop(invalid.map(t => (t.code || t.raw) + ': ' + t.why).join(' / ') + ' 입력한 배치는 변경하지 않았습니다.'); return; }
  const keep = {parts: clone(p.parts), acc: clone(p.acc || []), bay: S.bay, sel:S.sel};
  const undo = () => { if(S.cur !== p) return; p.parts = clone(keep.parts); p.acc = clone(keep.acc); S.sel = keep.sel; S.bay = keep.bay; S.editing = false; S.codeMsg = null; changed(); };
  if(replace){
    const part = partById(S.sel), t = toks[0];
    if(!part){ stop('바꿀 부품을 먼저 고르세요.'); return; }
    if(toks.length > 1){ stop('바꾸기에는 코드를 하나만 적어 주세요.'); return; }
    if(t.qtySpecified || t.baySpecified){ stop('교체할 때는 수량과 칸 지정 없이 품목 코드 하나만 입력하세요.'); return; }
    const r = swapPart(p, part, t.item); if(r.err){ stop(r.err); return; }
    S.sel = r.part.id; S.codeText = ''; S.codeMsg = {ok: '선택한 부품을 ' + t.item.code + ' ' + t.item.name + ' 품목으로 바꿨습니다.', bad: []};
    changed(); toast('선택한 부품을 ' + t.item.code + ' 품목으로 바꿨습니다.', '되돌리기', undo); return;
  }
  const done = []; let next = clone(p), selection = S.sel, bay = S.bay, count = 0;
  for(const t of toks){
    if(t.baySpecified && t.item.key === 'cabinet'){ stop(t.item.code + ': 캐비닛은 칸 없이 정면 벽을 따라 놓습니다. 칸 번호를 지정하지 마세요.'); return; }
    if(t.baySpecified && (t.item.key === 'post' || t.item.key === 'acc')){ stop(t.item.code + ': 포스트는 끝에 새 칸을 만들고, 부속은 프로젝트 수량으로 추가합니다. 이 품목에는 칸 번호를 지정하지 마세요.'); return; }
    if(t.bay != null){ bay = t.bay - 1; selection = null; }
    for(let i = 0; i < t.qty; i++){
      const r = proposeCatalogPlacement(next, t.item, bay, selection);
      if(!r.valid){ stop(t.item.code + ': ' + r.err + ' 입력한 배치는 변경하지 않았습니다.'); return; }
      next = r.project; selection = r.selection; bay = r.bayIndex; count++;
    }
    done.push(t.item.code + (t.qty > 1 ? ' ' + t.qty + '개' : ''));
  }
  p.parts = next.parts; p.acc = next.acc; S.sel = selection; S.bay = bay;
  S.codeText = ''; S.codeMsg = {ok: done.join(', ') + ' 넣음', bad:[]};
  changed(); toast('코드로 품목 ' + count + '개를 넣었습니다.', '되돌리기', undo);
}
let nowQueued = false;
function drawNowSoon(){ if(nowQueued) return; nowQueued = true; requestAnimationFrame(() => { nowQueued = false; drawNow(); }); }
function card(it){
  const u = itemThumb(it);
  return h('button', {type: 'button', class: 'card', onclick: () => addItem(it), onpointerenter: () => previewItem(it), onfocus: () => previewItem(it), onpointerleave: drawNow, onblur: drawNow},
    u ? h('img', {src: u, alt: ''}) : h('span', {class: 'ph'}),
    h('span', null, h('b', {text: it.name}), h('span', {text: [it.code, it.spec].filter(Boolean).join(' · ')}), h('em', {text: priceText(it)})),
    h('span', {class: 'plus', 'aria-hidden': 'true', text: '+'}));
}
function doAddBay(){
  const p = S.cur; if(!addBay(p, S.bayW)){ toast(addBay.lastError || '칸을 더 넣을 수 없습니다. 공간과 제작 조건을 확인하세요.'); return; }
  S.sel = null; S.bay = bays(p).length - 1; changed();
}
function doAutoLayout(){
  const p = S.cur, next = clone(p), keep = clone(p.parts);
  autoLayout(next, S.bayW); const checked = validateDesign(next);
  if(!checked.valid){ toast(checked.errors[0].message + ' 기존 배치는 유지했습니다. 칸 폭과 제작 조건을 확인하세요.'); return; }
  p.parts = next.parts; S.sel = null; S.bay = 0; changed(); if(V.ok) V.setCam('home');
  if(keep.length) toast('공간에 맞춰 다시 채웠습니다.', '되돌리기', () => { if(S.cur !== p) return; p.parts = clone(keep); S.sel = null; changed(); });
}
/* 품목 하나를 설계에 놓는다(화면 갱신은 부르는 쪽에서). 못 놓으면 {err} */
function placeItem(it){
  const p = S.cur, result = proposeCatalogPlacement(p, it, S.bay, S.sel);
  if(!result.valid) return {err:result.err};
  p.parts = result.project.parts; p.acc = result.project.acc;
  S.sel = result.selection; S.bay = result.bayIndex;
  return {acc:!!result.acc};
}
function addItem(it){
  const r = placeItem(it); if(r.err){ toast(r.err); return; }
  if(r.acc){ changed({keepPal: true}); toast(it.name + ' 1개를 부속에 넣었습니다.'); return; }
  changed();
}
function removePart(id){
  const p = S.cur, i = p.parts.findIndex(x => x.id === id); if(i < 0) return;
  const gone = p.parts.splice(i, 1)[0]; S.sel = null; S.editing = false; changed();
  toast(TYPE[gone.type] + ' 1개를 지웠습니다.', '되돌리기', () => { p.parts.push(gone); changed(); });
}
function dup(part){
  const p=S.cur,q=clone(part);q.id=rid('q');
  /* 캐비닛은 벽을 따라 옆 빈 자리에 복제한다 */
  if(part.type==='cabinet'){const it=catFind('cabinet',part.code,part.catalogId),r=it?placeCabinet(p,it,part.id):{err:'연결된 캐비닛 품목이 없습니다.'};if(r.err){toast(r.err);return;}Object.assign(q,{x:r.part.x});p.parts.push(q);S.sel=q.id;changed();return;}
  const step=part.type==='drawer'?part.h+10:50;
  for(let distance=step;distance<p.room.h;distance+=step){for(const dir of [-1,1]){q.y=num(part.y)+dir*distance;const candidate=clone(p);candidate.parts.push(clone(q));if(validateDesign(candidate).errors.every(x=>x.partId!==q.id)){p.parts.push(clone(q));S.sel=q.id;changed();return;}}}
  toast('복제할 빈 위치가 없습니다. 칸을 추가하거나 부품 위치를 조정하세요.');
}
function renderList(body){
  const p = S.cur;
  if(!p.parts.length){ body.append(h('p', {class: 'note', text: '아직 배치한 부품이 없습니다. 부품 추가에서 칸을 만들고 품목을 누르세요.'})); return; }
  const box = h('div', {class: 'plist'});
  ['post', 'shelf', 'hanger', 'drawer', 'cabinet'].forEach(t => p.parts.filter(x => x.type === t).sort((a, b) => a.x - b.x || num(b.y) - num(a.y)).forEach(x =>
    box.append(h('button', {type: 'button', 'aria-current': x.id === S.sel ? 'true' : null, onclick: () => select(x.id)}, h('b', {text: TYPE[x.type] + (x.type === 'shelf' ? ' ' + MAT[x.mat] : '')}), h('span', {text: describe(x)})))));
  body.append(box, h('p', {class: 'note', style: 'margin-top:12px', text: '부품을 누르면 3D 화면에서 선택됩니다. 위쪽 막대의 세부 수정에서 치수와 재질을 고칩니다.'}));
}
function syncForm(part){ ['x', 'y', 'w', 'h', 'd'].forEach(k => { const el = $('#f_' + k); if(el && document.activeElement !== el && part[k] != null) el.value = part[k]; }); const xr = $('#f_xr'); if(xr && document.activeElement !== xr && part.type === 'cabinet' && S.cur) xr.value = S.cur.room.w - part.x - part.w; }
function renderForm(body){
  const part = partById(S.sel), p = S.cur, rm = p.room;
  const set = (k, v, redraw) => {
    if(['x','y','w','h','d','z'].includes(k)){
      const q=clone(p),target=q.parts.find(x=>x.id===part.id);
      if(part.type!=='post'&&['x','w'].includes(k)){delete target.leftPostId;delete target.rightPostId;target.attachmentMode='free';}
      target[k]=v;reconcileAssembly(q);const validation=validateDesign(q), bad=validation.errors.find(x=>x.partId===part.id || (part.type==='post'&&!validateDesign(p).errors.some(e=>e.partId===x.partId&&e.code===x.code)));
      if(bad){toast(bad.message);return;}
      p.parts.forEach(x=>{const next=q.parts.find(n=>n.id===x.id);Object.keys(x).forEach(k=>{if(!(k in next))delete x[k];});Object.assign(x,next);});changed({keepPal:!redraw});return;
    }
    part[k] = v;if(k==='code'){const it=S.catalog.find(x=>x.key===keyOf(part)&&x.code===v);part.catalogId=it?it.id:null;part.model=modelSnapshot(it);part.brand=it&&it.brand||'';part.modelName=it&&(it.modelName||it.line)||'';part.catalogSource=it&&it.source||'';}changed({keepPal: !redraw});
  };
  const locked = overlapBlocked(p, part);
  const nf = (k, label, unit, lo, hi, step) => h('label', {class: 'fld'}, h('span', {text: label}), h('span', {class: 'inp'},
    h('input', {type: 'number', id: 'f_' + k, min: lo, max: hi, step: step || 10, inputmode: 'numeric', value: String(part[k]), disabled: locked && ['y', 'h', 'd', 'z'].includes(k), title: locked && ['y', 'h', 'd', 'z'].includes(k) ? OVERLAP_FIELD_TITLE : null, oninput: e => { const v = num(e.target.value, NaN); if(Number.isFinite(v)) set(k, clamp(v, lo, hi)); }, onchange: e => { e.target.value = part[k]; }}), unit ? h('i', {text: unit}) : null));
  const segBtns = (opts, cur, fn) => h('div', {class: 'chips'}, opts.map(o => chip(o[1], cur === o[0], () => fn(o[0]))));
  const finishMark = () => !finishTarget(part) ? null : finishException(p, part)
    ? h('p', {class: 'note', id: 'P-FINISH-EXCEPTION'}, h('b', {text: '예외'}), ' · 공통 마감: ' + finName(projectFinish(p)) + ' ', h('button', {type: 'button', class: 'btn sm quiet', text: '공통으로 되돌리기', onclick: () => { setFinish(part, projectFinish(p)); changed(); }}))
    : h('p', {class: 'note', text: '공통 따름'});
  const finishBox = title => h('div', {class: 'group'}, h('h3', {text: title}), finishMark(), swatches(part.finish, part.ral, k => set('finish', k, true)), part.finish === 'ral' ? ralFields(part, () => changed()) : null);
  const woodBox = () => {
    const pic = h('div', {class: 'thumb'});
    if(part.woodTex){ const im = h('img', {alt: '재질 마감 이미지'}); Store.getImage(part.woodTex).then(u => { if(safeImg(u)) im.src = u; }); pic.append(im, h('button', {type: 'button', class: 'btn sm quiet', text: '이미지 빼기', onclick: () => set('woodTex', null, true)})); }
    else {
      const inp = h('input', {type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, id: 'f_tex', onchange: async e => {
        const f = e.target.files[0]; if(!f) return;
        try{ const u = await fileToDataUrl(f, 768, 160000), id = await Store.putImage(u); set('woodTex', id, true); }
        catch(err){ toast(err && err.message === 'unreadable' ? '이 파일은 읽을 수 없습니다. JPG나 PNG로 올려 주세요.' : saveError(err)); }
      }});
      pic.append(h('label', {class: 'btn sm', htmlFor: 'f_tex', text: '재질 마감 이미지 넣기'}), inp);
    }
    return h('div', {class: 'group'}, h('h3', {text: '목재 색상과 재질'}), h('label', {class: 'fld'}, h('span', {text: '색상'}), h('span', {class: 'inp'}, h('input', {type: 'color', value: part.woodColor || '#b08d6a', onchange: e => set('woodColor', e.target.value)}))), pic, h('p', {class: 'note', text: part.type === 'cabinet' ? '무늬목이나 원단을 찍은 사진을 넣으면 캐비닛 몸통과 문에 입혀집니다.' : '무늬목이나 원단을 찍은 사진을 넣으면 선반 면에 그대로 입혀집니다.'}));
  };
  const bayPick = () => {
    const bs = bays(p), cur = bs.find(b => b.x === part.x && b.w === part.w);
    return h('label', {class: 'fld'}, h('span', {text: '포스트 사이에 맞추기'}), h('span', {class: 'inp'}, h('select', {id: 'f_bay', value: cur ? String(cur.i) : 'free', onchange: e => { const b = bs[num(e.target.value, -1)]; if(b){ attachToBay(part,b); S.bay = b.i; if(locked){ e.target.blur(); changed(); const el = $('#f_bay'); if(el) el.focus(); } else changed(); }else{delete part.leftPostId;delete part.rightPostId;part.attachmentMode='free';changed();} }},
      h('option', {value: 'free', text: '직접 입력'}), bs.map(b => h('option', {value: String(b.i), text: (b.i + 1) + '번 칸 (폭 ' + fmt(b.w) + ')'})))));
  };
  body.append(h('div', {class: 'group'}, h('button', {type: 'button', class: 'btn sm quiet', text: '← 품목 목록으로', onclick: () => { S.editing = false; renderPal(); }}), h('h2', {text: TYPE[part.type] + ' 세부 수정'})));
  if(part.type === 'post'){
    body.append(h('div', {class: 'group'}, h('h3', {text: '위치와 크기'}), h('div', {class: 'grid2'}, nf('x', '왼쪽 벽에서 중심까지', 'mm', POST.w / 2, rm.w - POST.w / 2), nf('h', '높이', 'mm', 300, rm.h))), finishBox('마감'));
  } else if(part.type === 'shelf'){
    body.append(h('div', {class: 'group'}, h('h3', {text: '위치와 크기'}), bayPick(), h('div', {class: 'grid2'}, nf('x', '왼쪽 벽에서 시작', 'mm', 0, rm.w - 100), nf('w', '폭', 'mm', 100, rm.w), nf('y', '바닥에서 윗면까지', 'mm', 60, rm.h), nf('d', '깊이', 'mm', 150, 700))));
    body.append(h('div', {class: 'group'}, h('h3', {text: '재질'}), segBtns([['metal', '금속'], ['wood', '목재'], ['glass', '유리']], part.mat, v => { part.mat = v;const it=catFind('shelf-'+v);part.code=it?it.code:'';part.catalogId=it?it.id:null;delete part.model; changed(); })));
    if(part.mat === 'wood') body.append(woodBox());
    if(part.mat === 'glass') body.append(h('div', {class: 'group'}, h('h3', {text: '유리 종류'}),
      segBtns(Object.keys(GLASS).map(k => [k, GLASS[k].name]), part.glass, v => { part.glass = v; part.gOpacity = GLASS[v].opacity; part.gReflect = GLASS[v].reflect; changed(); }),
      h('label', {class: 'fld'}, h('span', {text: '투명도 (낮을수록 투명)'}), h('span', {class: 'range'}, h('input', {type: 'range', min: 5, max: 100, step: 5, value: String(Math.round(num(part.gOpacity, .22) * 100)), oninput: e => set('gOpacity', num(e.target.value) / 100)}), h('b', {text: Math.round(num(part.gOpacity, .22) * 100) + '%'}))),
      h('label', {class: 'fld'}, h('span', {text: '반사'}), h('span', {class: 'range'}, h('input', {type: 'range', min: 0, max: 100, step: 5, value: String(Math.round(num(part.gReflect, .45) * 100)), oninput: e => set('gReflect', num(e.target.value) / 100)}), h('b', {text: Math.round(num(part.gReflect, .45) * 100) + '%'})))));
    body.append(finishBox(part.mat === 'metal' ? '마감' : '받침 금속 마감'));
    const lw = lightingLength(part);
    body.append(h('div', {class: 'group'}, h('h3', {text: '조명 12V (1M : 10W)'}), h('label', {class: 'check'}, h('input', {type: 'checkbox', checked: !!part.led, onchange: e => set('led', e.target.checked, true)}), '선반 아래에 조명 넣기'),
      part.led ? nf('ledOff', '선반 앞에서 조명까지', 'mm', 0, Math.max(0, part.d - 14), 5) : null,
      part.led ? h('label',{class:'fld'},h('span',{text:'실제 조명 길이 · mm'}),h('span',{class:'inp'},h('input',{type:'number',min:1,max:part.w,value:lw,onchange:e=>{const n=num(e.target.value);if(n<=0||n>part.w){toast('조명 길이는 선반 폭 안에서 입력하세요.');e.target.value=lightingLength(part);return;}part.ledLength=n;changed();}}))) : null,
      part.led ? h('p', {class: 'note', text: '이 선반 조명 ' + (Math.round(lw / 10) / 100) + 'm = ' + (Math.round(lw / 100 * LED_W_PER_M) / 10) + 'W'}) : null));
  } else if(part.type === 'hanger'){
    body.append(h('div', {class: 'group'}, h('h3', {text: '위치와 크기'}), bayPick(), h('div', {class: 'grid2'}, nf('x', '왼쪽 벽에서 시작', 'mm', 0, rm.w - 100), nf('w', '폭', 'mm', 100, rm.w), nf('y', '바닥에서 봉 중심까지', 'mm', 300, rm.h), nf('z', '포스트에서 봉 중심까지', 'mm', 120, 500))), finishBox('마감'));
  } else if(part.type === 'cabinet'){
    /* 캐비닛: 폭·높이·깊이는 품목 규격(고정). 위치는 벽 기준 거리로: 왼쪽 벽에서 시작 / 오른쪽 벽까지(넣으면 왼쪽 위치로 바꿔 반영) */
    const right = h('label', {class: 'fld'}, h('span', {text: '오른쪽 벽까지'}), h('span', {class: 'inp'}, h('input', {type: 'number', id: 'f_xr', min: 0, max: rm.w - part.w, step: 10, inputmode: 'numeric', value: String(rm.w - part.x - part.w),
      oninput: e => { const v = num(e.target.value, NaN); if(Number.isFinite(v)){ set('x', clamp(rm.w - part.w - v, 0, rm.w - part.w)); syncForm(part); } }, onchange: e => { e.target.value = rm.w - part.x - part.w; }}), h('i', {text: 'mm'})));
    body.append(h('div', {class: 'group'}, h('h3', {text: '위치'}), h('div', {class: 'grid2'}, nf('x', '왼쪽 벽에서 시작', 'mm', 0, rm.w - part.w), right,
      part.mount === 'wall' ? nf('y', '바닥에서 아랫면까지', 'mm', CABINET_WALL_Y.min, Math.max(CABINET_WALL_Y.min, rm.h - part.h)) : null),
      h('p', {class: 'note', id: 'cabSize', text: '규격 ' + fmt(part.w) + ' × ' + fmt(part.h) + ' × ' + fmt(part.d) + 'mm (고정) · 정면 벽에 붙음' + (part.mount === 'wall' ? ' · 벽 걸이' : ' · 바닥 설치')})));
    const fx = body.querySelector('#f_x'); if(fx) fx.addEventListener('input', () => syncForm(part));   /* 왼쪽 벽 거리를 치면 오른쪽 벽 거리도 바로 */
    if(HAND[part.hand]) body.append(h('div', {class: 'group'}, h('h3', {text: '경첩 위치 (정면에서 볼 때)'}), segBtns([['L', '왼쪽'], ['R', '오른쪽']], part.hand, v => set('hand', v, true))));
    body.append(woodBox());
  } else {
    body.append(h('div', {class: 'group'}, h('h3', {text: '위치와 크기'}), bayPick(), h('div', {class: 'grid2'}, nf('x', '왼쪽 벽에서 시작', 'mm', 0, rm.w - 100), nf('w', '폭', 'mm', 200, rm.w), nf('y', '바닥에서 밑면까지', 'mm', 0, rm.h - 200), nf('h', '높이', 'mm', 150, 1500), nf('d', '깊이', 'mm', 250, 700), nf('rows', '단 수', '단', 1, 6, 1))));
    body.append(h('div', {class: 'group'}, h('h3', {text: '재질'}), segBtns([['wood', '목재'], ['metal', '금속']], part.mat, v => set('mat', v, true))));
    body.append(part.mat === 'wood' ? woodBox() : finishBox('마감'));
  }
  const same = S.catalog.filter(i => i.key === keyOf(part) && paletteShows(i, p));   /* 교체 목록도 팔레트 임시 규칙대로 */
  if(same.length > 1) body.append(h('div', {class: 'group'}, h('h3', {text: '견적 품목'}), h('span', {class: 'inp'}, h('select', {'aria-label': '견적 품목', value: (catFind(keyOf(part), part.code) || {}).code || '', onchange: e => set('code', e.target.value)}, same.map(i => h('option', {value: i.code, text: i.code + ' · ' + i.name + ' ' + (i.spec || '')}))))));
  body.append(h('div', {class: 'grid2'}, part.type !== 'post' ? h('button', {type: 'button', class: 'btn sm', text: '복제', onclick: () => dup(part)}) : h('span'), h('button', {type: 'button', class: 'btn sm danger', text: '삭제', onclick: () => removePart(part.id)})));
}
/* 3D 위 상황 막대: 고른 대상에 맞는 빠른 조절 */
function renderCtx(){
  const c = $('#ctx'), p = S.cur, part = partById(S.sel); c.textContent = ''; c.classList.toggle('wide', S.stage === 'elev');
  if(S.stage === 'render' || isResult(S.stage)){ c.hidden = true; return; }
  if(part){
    c.hidden = false; c.append(h('b', {text: TYPE[part.type] + (part.code ? ' · ' + part.code : '')}));
    if(part.type === 'post') c.append(chipset('높이', [2000, 2200, 2300, 2400].filter(v => v <= p.room.h), part.h, v => quickPartPatch(part.id, {h:v})));
    if(part.type === 'shelf') c.append(chipset('깊이', [300, 350, 400, 450], part.d, v => quickPartPatch(part.id, {d:v})), sep(), h('div', {class: 'chips'}, chip(part.led ? '조명 켬' : '조명 끔', !!part.led, () => quickPartPatch(part.id, {led:!part.led}))));
    if(part.type === 'drawer') c.append(chipset('단', [2, 3, 4], part.rows, v => quickPartPatch(part.id, {rows:v})));
    c.append(sep(), h('button', {type: 'button', class: 'btn sm quiet', text: '세부 수정', onclick: openSelectedInspector}));
    if(part.type !== 'post') c.append(h('button', {type: 'button', class: 'btn sm quiet', text: '복제', onclick: () => dup(part)}));
    c.append(h('button', {type: 'button', class: 'btn sm danger', text: '삭제', onclick: () => removePart(part.id)}));
  } else if(S.bay != null && bays(p)[S.bay]){
    const b = bays(p)[S.bay]; c.hidden = false;
    c.append(h('b', {text: (b.i + 1) + '번 칸'}), chipset('폭', [600, 800, 900, 1000], b.w, v => { if(setBayWidth(p, b.i, v)) changed(); else toast(setBayWidth.lastError || '공간 폭을 넘어서 바꿀 수 없습니다.'); }), sep(),
      h('button', {type: 'button', class: 'btn sm danger', text: '칸 삭제', onclick: () => { const keep = clone(p.parts); removeBay(p, b.i); const n = bays(p).length; S.bay = n ? Math.min(b.i, n - 1) : null; changed(); toast((b.i + 1) + '번 칸을 지웠습니다.', '되돌리기', () => { p.parts = keep; changed(); }); }}));
  } else c.hidden = true;
}
function quickPartPatch(id, patch){
  const p = S.cur, result = proposalMove(p, id, patch);
  if(!result.valid){ toast(((result.newErrors || [])[0] || (result.blockingErrors || [])[0] || result.errors[0] || {}).message || '등록된 제작 조건과 공간 치수를 확인하세요.'); return false; }
  p.parts = result.project.parts; changed(); return true;
}
function openSelectedInspector(){
  const panel = $('#inspectorPanel'); panel.open = true; S.inspectorTab = 'size'; renderInspector();
  panel.scrollIntoView({block:'nearest'});
  const input = $('#inspectorBody').querySelector('input:not([type="hidden"]),select'); if(input) input.focus({preventScroll:true});
}
/* 오른쪽: 견적 */
function renderEst(){
  const p = S.cur, e = estimate(p), body = $('#estBody'); body.textContent = '';
  const qualifications = [S.catSample ? '샘플' : '', e.unresolved.length ? '미확정 ' + e.unresolved.length + '건' : ''].filter(Boolean);
  $('#sampleTag').hidden = !S.catSample;
  /* 할인·부가세가 없으면 예전 그대로(확정 소계). 있으면 합계, 미확정이 있으면 '확정 합계(잠정)' */
  const qs = e.summary, termsOn = quoteTermsActive(qs), setText = (sel, t) => { const el = $(sel); if(el) el.textContent = t; };
  $('#stageQuoteTotal').textContent = $('#totalWon').textContent = won(termsOn ? qs.grand : e.total);
  setText('#stageQuoteLabel', termsOn ? (qs.provisional ? '견적 합계(잠정)' : '견적 합계') : '견적 소계');
  setText('#totalLabel', termsOn ? (qs.provisional ? '확정 합계(잠정)' : '합계') : '확정 단가 소계');
  $('#stageQuoteStatus').textContent = qualifications.length ? '· ' + qualifications.join(' · ') : '';
  $('#quoteStatus').textContent = (termsOn ? '할인·부가세 적용' : '확정 소계') + ' · 미확정 ' + e.unresolved.length + '건' + (termsOn && qs.provisional ? ' 제외 · 잠정' : '');
  renderTerms(p, e);
  $('#btnPrintQuote').disabled = !e.lines.length && !e.unresolved.length;
  if(e.unresolved.length)body.append(h('div',{class:'validation'},h('b',{text:'미확정 '+e.unresolved.length+'건'}),e.unresolved.map(x=>h('p',{class:'note',text:(x.code||KEYS[x.key]||x.key)+' · '+x.reason}))));
  /* 추가 부속과 직접 넣은 부속이 같으면 더하고(직접 = 여분) 알린다. 자동으로 빼지 않는다 */
  (e.accessoryOverlap||[]).forEach(o=>{const it=S.catalog.find(i=>i.id===o.ref)||{};body.append(h('div',{class:'validation overlap',role:'status'},h('b',{text:(it.name||o.code)+' · 추가 부속과 직접 넣은 부속이 겹칩니다'}),h('p',{class:'note',text:'추가 부속 '+qtyFmt(o.autoQty)+unitWord(it)+' + 직접 넣은 부속 '+qtyFmt(o.manualQty)+unitWord(it)+'. 예전 방식으로 직접 넣은 부속이면 직접 넣은 쪽을 빼세요.'})));});
  const kit = catOf(p) === 'kitchen';
  if(!e.lines.length){ body.append(h('p', {class: 'note', text: '부품을 넣으면 수량과 금액이 자동으로 계산됩니다.'})); if(!kit) body.append(renderSpecSummary(p, e)); return; }
  const box = h('div', {class: 'lines'});
  GROUPS.forEach(g => {
    const ls = e.lines.filter(L => g[2].indexOf(L.item.key) >= 0); if(!ls.length) return;
    box.append(h('h3', {text: g[1] + (g[0] === 'base' && posts(p)[0] ? ' · ' + finName(posts(p)[0]) : '')}));
    ls.forEach(L => {
      /* 직접 넣은 수량이 들어간 줄에만 늘이기·줄이기를 단다(마감을 따라가는 자동 부속 줄에는 직접 넣은 수량이 없다) */
      const acc = g[0] === 'acc' && !L.finish && !(L.autoQty > 0 && !L.manualQty) ? (p.acc || []).find(a => a.ref === L.item.id) : null;
      const auto = L.autoQty > 0 ? ' (' + (L.manualQty > 0 ? '자동 ' + qtyFmt(L.autoQty) + ' + 직접 ' + qtyFmt(L.manualQty) : '추가 부속 자동 ' + qtyFmt(L.autoQty)) + ')' : '';
      const step = acc ? h('span', {class: 'step'}, h('button', {type: 'button', 'aria-label': L.item.name + ' 줄이기', text: '−', onclick: () => { acc.qty = num(acc.qty, 1) - 1; if(acc.qty <= 0) p.acc = p.acc.filter(a => a !== acc); changed({keepPal: true}); }}), h('button', {type: 'button', 'aria-label': L.item.name + ' 늘리기', text: '+', onclick: () => { acc.qty = num(acc.qty, 1) + 1; changed({keepPal: true}); }})) : null;
      box.append(h('div', {class: 'line'}, h('b', {text: L.item.name + (L.item.spec ? ' ' + L.item.spec : '')}), h('b', {class: 'amt', text: L.amount==null?'단가 확인 필요':won(L.amount)}), h('span', null, step, qtyText(L) + auto + ' × ' + (L.amount==null?'미등록':won(L.item.price)) + ' · ' + L.item.code+(L.finishName?' · '+L.finishName:'')+(HAND[L.hand]?' · 경첩 '+HAND[L.hand]:'')+(L.dimensions?' · '+Object.entries(L.dimensions).filter(([,v])=>v!=null).map(([k,v])=>({w:'폭',h:'높이',d:'깊이'}[k])+' '+fmt(v)).join(' / '):''))));
    });
  });
  body.append(box);
  if(e.ledLen > 0) body.append(h('div', {class: 'sumrow'}, h('span', {text: '조명 12V (1M : 10W)'}), h('b', {text: (Math.round(e.ledLen / 10) / 100) + 'm · 총 ' + (Math.round(e.ledW * 10) / 10) + 'W'})));
  if(e.missing.length) body.append(h('p', {class: 'note', text: '단가가 없어 빠진 품목: ' + e.missing.map(k => KEYS[k] || k).join(', ') + '. Products에서 등록하세요.'}));
  if(S.catSample) body.append(h('p', {class: 'note', text: "지금 단가는 예시 값입니다. Products에서 단가를 확인하고 '사양·3D'에서 제품을 저장하면 실제 단가로 바뀝니다."}));
  if(termsOn) body.append(quoteSummaryBlock(qs, true, e.unresolved.length));
  if(!kit) body.append(renderSpecSummary(p, e));
}
/* S-SUMMARY: 공통 사양 요약(웹디자인 명세 2-1). 견적 패널 아래 접이식, 처음엔 접힘(S.specOpen). 지금 항목은 마감 한 행.
   예외 칸: 부품 이름 · 값을 누르면 그 부품 선택, 부품별 '공통으로 되돌리기'. '전체에 적용'은 왼쪽 공통 사양 구역과 같은 동작.
   직원용 인쇄(printQuote)는 펼친 표 전체(.no-print 버튼 제외), 고객 제안은 한 줄만(c_workflow.js showProposal) */
function partPlace(p, x){
  if(x.type === 'post' || x.type === 'cabinet') return '왼쪽에서 ' + fmt(x.x);
  const b = bayOfPart(p, x); return b ? (b.i + 1) + '번 칸' : '';
}
const partLabel = (p, x) => [TYPE[x.type] + (x.type === 'shelf' && MAT[x.mat] ? ' ' + MAT[x.mat] : '') + (x.type === 'drawer' && x.mat ? ' ' + (MAT[x.mat] || '') : ''), partPlace(p, x)].filter(Boolean).join(' ');
function specSummaryLine(p){
  const d = projectFinish(p), c = finishCounts(p);
  return '마감 ' + finName(d) + ' · 공통 따름 ' + c.follow + '개 · 예외 ' + c.exceptions + '개';
}
function renderSpecSummary(p, e){
  const d = projectFinish(p), c = finishCounts(p), ex = (p.parts || []).filter(x => finishException(p, x)).sort((a, b) => num(a.x) - num(b.x) || num(b.y) - num(a.y));
  const box = h('details', {class: 'spec-sum', id: 'S-SUMMARY'}); box.open = !!S.specOpen;
  box.addEventListener('toggle', () => { S.specOpen = box.open; });
  box.append(h('summary', null, h('b', {text: '사양 요약'}), h('span', {class: 'note', text: c.target ? specSummaryLine(p) : '부품을 넣으면 공통 사양이 적용됩니다.'})));
  if(!c.target){ box.append(h('p', {class: 'note', text: '부품을 넣으면 공통 사양이 적용됩니다.'})); return box; }
  const cell = h('td');
  if(!ex.length) cell.append('없음');
  ex.forEach((x, i) => { if(i) cell.append(', '); cell.append(h('span', {class: 'spec-ex'},
    h('button', {type: 'button', class: 'linkbtn', title: '이 부품 선택', text: partLabel(p, x) + ' · ' + finName(x), onclick: () => select(x.id)}),
    h('button', {type: 'button', class: 'btn sm quiet no-print', text: '공통으로 되돌리기', 'aria-label': partLabel(p, x) + ' 공통으로 되돌리기', onclick: () => { setFinish(x, projectFinish(p)); THUMBS.clear(); changed(); }}))); });
  box.append(h('table', {class: 'spec-table'},
    h('thead', null, h('tr', null, ['항목', '공통값', '따르는 부품', '예외'].map(t => h('th', {scope: 'col', text: t})))),
    h('tbody', null, h('tr', null, h('th', {scope: 'row', text: '마감'}), h('td', {text: finName(d)}), h('td', {class: 'num', text: c.follow + '개'}), cell))));
  if(e && e.lines.some(l => l.amount == null && l.finish === d.finish)) box.append(h('p', {class: 'note', text: '이 마감은 일부 품목에 단가가 없습니다. 견적에서 미확정으로 표시됩니다.'}));
  if(c.exceptions) box.append(h('button', {type: 'button', class: 'btn sm quiet no-print', text: '전체에 적용', onclick: () => askApplyAll()}));
  return box;
}
/* Q-TOTAL: 합계 단계 블록. 견적 패널(#estBody 안이라 인쇄에도 그대로 들어감)과 고객 제안이 같이 쓴다 */
function quoteSummaryBlock(s, showDiscount, unresolvedCount){
  const box = h('div', {class: 'qsum', 'data-id': 'Q-TOTAL'});
  quoteSummaryRows(s, showDiscount).forEach(r => box.append(h('div', {class: 'sumrow' + (r.key === 'grand' ? ' grand' : '')}, h('span', {text: r.label}), h('b', {text: (r.value < 0 ? '−' : '') + won(Math.abs(r.value))}))));
  if(s.provisional) box.append(h('p', {class: 'note', text: '미확정 ' + (unresolvedCount || 0) + '건은 합계에 포함되지 않았습니다. 확정되면 금액이 바뀔 수 있습니다(잠정).'}));
  return box;
}
/* Q-TERMS: 견적 조건(할인 율·금액 택1, 부가세 율). 저장은 p.terms = {discountRate, discountAmount, vatRate}, 모두 0이면 지운다.
   율/금액 전환 버튼은 보는 방식(S.discPick)만 바꾸고 저장 값은 그대로 둔다. 새 방식 칸에 값을 넣어 확정할 때만 저장하고 이전 방식 값은 지운다(저장은 늘 한쪽만).
   잘못 입력하면 저장하지 않고(합계는 직전 값) 문구를 보인다. 되돌리기·다시 실행(HISTORY.applying)은 오류·전환 상태를 풀고 칸을 저장 값으로 다시 채운다.
   율은 소수 둘째 자리까지(0.01% = 계산 단위 bp). 칸에는 계산에 쓰는 값(bp/100)을 보이므로 칸과 합계 줄이 같다. 옛 저장 값은 바꾸지 않는다 */
const termsRateShow = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? String(Math.round(n * 100) / 100) : ''; };
const termsStoredMode = t => Number(t.discountAmount) > 0 ? 'amount' : Number(t.discountRate) > 0 ? 'rate' : null;
function termsFieldValue(t, mode){ return mode === 'amount' ? (Number(t.discountAmount) > 0 ? fmt(Number(t.discountAmount)) : '') : termsRateShow(t.discountRate); }
function termsMark(bad){ /* bad: 'disc' | 'vat' | null */
  [['disc', $('#discValue')], ['vat', $('#vatRateIn')]].forEach(([k, el]) => { if(bad === k){ el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', 'termsNote'); } else { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); } });
}
function renderTerms(p, e){
  const box = $('#quoteTerms'); if(!box) return;
  const t = p.terms || {}, s = e.summary, empty = !e.lines.length && !e.unresolved.length, back = typeof HISTORY !== 'undefined' && HISTORY.applying;
  if(S.discModeFor !== p.id || back){ S.discModeFor = p.id; S.discPick = null; S.termsBad = false; termsMark(null); }
  const stored = termsStoredMode(t);
  if(S.discPick && (!stored || S.discPick === stored)) S.discPick = stored ? null : S.discPick; /* 저장 방식과 같아지면 전환 상태 끝 */
  S.discMode = S.discPick || stored || 'rate';
  const amt = S.discMode === 'amount', pending = !!stored && S.discMode !== stored, dv = $('#discValue'), vr = $('#vatRateIn'), note = $('#termsNote'), hint = $('#termsHint');
  $('#discModeRate').setAttribute('aria-pressed', String(!amt)); $('#discModeAmt').setAttribute('aria-pressed', String(amt));
  $('#discUnit').textContent = amt ? '원' : '%'; dv.setAttribute('aria-label', amt ? '할인 금액(원)' : '할인 율(%)');
  if(hint) hint.textContent = !pending || empty ? '' : stored === 'rate'
    ? '지금은 할인 율 ' + s.discountRate + '%가 적용 중입니다. 금액을 입력하면 율 대신 적용됩니다.'
    : '지금은 할인 금액 ' + won(Number(t.discountAmount)) + '이 적용 중입니다. 율을 입력하면 금액 대신 적용됩니다.';
  if(back || (document.activeElement !== dv && !S.termsBad)) dv.value = pending ? '' : termsFieldValue(t, S.discMode);
  if(back || (document.activeElement !== vr && !S.termsBad)) vr.value = termsRateShow(t.vatRate);
  [dv, vr, $('#discModeRate'), $('#discModeAmt')].forEach(el => { el.disabled = empty; });
  if(S.termsBad) return;
  termsMark(null);
  const msgs = s.errors.map(c => QUOTE_TERM_ERRORS[c] || c);
  if(s.discountMode === 'amount' && Number(t.discountAmount) > s.subtotal) msgs.push('할인이 소계보다 클 수 없습니다. 소계만큼만 적용했습니다.');
  note.textContent = empty ? '품목을 넣으면 합계가 계산됩니다.' : msgs.join(' ');
  note.classList.toggle('err', !!msgs.length && !empty);
}
/* 율 입력이 소수 둘째 자리 안인가(0.01% 단위). 12.345, 1.005처럼 bp로 떨어지지 않으면 거절 */
const termsTwoPlaces = n => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
function commitTerms(){
  const p = S.cur; if(!p) return;
  const t = p.terms || {}, stored = termsStoredMode(t), amt = S.discMode === 'amount', note = $('#termsNote'), dv = $('#discValue'), vr = $('#vatRateIn');
  const parse = v => { v = String(v || '').trim().replace(/,/g, ''); if(v === '') return 0; const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : NaN; };
  const dRaw = String(dv.value || '').trim(), d = parse(dv.value), vat = parse(vr.value);
  const PLACES = '율은 소수 둘째 자리까지 입력하세요.';
  let bad = '', where = null, places = false;
  if(Number.isNaN(d)) { bad = amt ? '할인 금액은 0원 이상 숫자로 입력하세요.' : '할인 율은 0–100% 사이 숫자로 입력하세요.'; where = 'disc'; }
  else if(!amt && d > 100) { bad = '할인 율은 0–100% 사이 숫자로 입력하세요.'; where = 'disc'; }
  else if(amt && !Number.isInteger(d)) { bad = '할인 금액은 원 단위로 입력하세요.'; where = 'disc'; }
  else if(!amt && !termsTwoPlaces(d)) { bad = PLACES; where = 'disc'; places = true; }
  else if(Number.isNaN(vat) || vat > 100) { bad = '부가세 율은 0–100% 사이 숫자로 입력하세요.'; where = 'vat'; }
  else if(!termsTwoPlaces(vat)) { bad = PLACES; where = 'vat'; places = true; }
  if(bad){
    S.termsBad = true; note.textContent = bad + ' 합계는 이전 값입니다.'; note.classList.add('err'); termsMark(where);
    /* 소수 자리 오류는 칸을 직전(저장) 값으로 돌린다 */
    if(places){ if(where === 'disc') dv.value = stored && S.discMode !== stored ? '' : termsFieldValue(t, S.discMode); else vr.value = termsRateShow(t.vatRate); }
    return;
  }
  S.termsBad = false; termsMark(null);
  /* 전환 중(저장 방식과 다른 칸)이고 새 칸이 비어 있으면 기존 할인을 그대로 둔다 */
  const keep = !!stored && S.discMode !== stored && dRaw === '';
  const next = keep ? {discountRate: Number(t.discountRate) > 0 ? t.discountRate : 0, discountAmount: Number(t.discountAmount) > 0 ? t.discountAmount : 0, vatRate: vat}
    : {discountRate: amt ? 0 : d, discountAmount: amt ? d : 0, vatRate: vat};
  if(!keep) S.discPick = null;
  /* 칸을 건드리지 않은 옛 값(소수 3자리 등)은 그대로 둔다: 칸에 보인 값과 계산 값이 같으면 저장 값 유지 */
  if(!keep && !amt && Number(t.discountRate) > 0 && termsRateShow(t.discountRate) === dRaw) next.discountRate = t.discountRate;
  if(Number(t.vatRate) > 0 && termsRateShow(t.vatRate) === String(vr.value || '').trim()) next.vatRate = t.vatRate;
  const before = JSON.stringify(p.terms || null);
  if(next.discountRate || next.discountAmount || next.vatRate) p.terms = next; else delete p.terms;
  if(JSON.stringify(p.terms || null) !== before) changed({keepPal: true}); else renderEst();
}
function termsWire(){
  if(!$('#quoteTerms')) return;
  /* 방식 버튼: 보는 방식만 바꾼다. 저장 값·합계는 새 값을 넣어 확정할 때 바뀐다 */
  const mode = m => { if(S.discMode === m) return; S.discPick = m; S.termsBad = false; termsMark(null); $('#discValue').value = ''; renderEst(); };
  $('#discModeRate').addEventListener('click', () => mode('rate')); $('#discModeAmt').addEventListener('click', () => mode('amount'));
  [$('#discValue'), $('#vatRateIn')].forEach(el => { el.addEventListener('change', commitTerms); el.addEventListener('keydown', ev => { if(ev.key === 'Enter') el.blur(); }); });
}
function openQuote(){
  const details = $('#quoteDetails'), summary = $('#quoteSummary');
  details.open = true;
  summary.focus({preventScroll: true});
  details.scrollIntoView({block: 'start'});
}
function printQuote(){
  const p = S.cur, output = $('#printEstimate');
  const lines = $('#estBody').cloneNode(true);
  lines.removeAttribute('id');
  lines.querySelectorAll('.step,.no-print').forEach(el => el.remove());
  lines.querySelectorAll('details').forEach(el => { el.open = true; });   /* 사양 요약 표는 직원용 인쇄에 전체로 */
  output.replaceChildren(
    h('h1', {text: 'KLANT 견적 · 품목표'}),
    h('h2', {text: p.name || '프로젝트'}),
    h('p', {text: [p.manager, p.line, '공간 ' + [p.room.w, p.room.d, p.room.h].map(fmt).join(' × ') + ' mm'].filter(Boolean).join(' · ')}),
    h('p', {text: (S.catSample ? '샘플 단가 · ' : '') + $('#quoteStatus').textContent}),
    h('p', {text: $('#totalLabel').textContent + ' ' + $('#totalWon').textContent + ' (미확정 제외)'}),
    lines
  );
  document.body.classList.add('print-estimate');
  try{ window.print(); }
  finally{ document.body.classList.remove('print-estimate'); output.replaceChildren(); }
}
function estRows(){
  const p = S.cur, e = estimate(p), rows = [['프로젝트', p.name], ['담당자', p.manager], ['제품군', CATS[catOf(p)]], ['구분', p.seg], ['모델 라인', p.line], ['공간(mm)', p.room.w + ' x ' + p.room.d + ' x ' + p.room.h], [], ['코드', '품목', '규격', '수량', '단위', '단가', '금액']];
  e.lines.forEach(L => rows.push([L.item.code, L.item.name+(L.sample?' [샘플]':''), (L.item.spec||'')+' '+JSON.stringify(L.dimensions||{})+' '+(L.finishName||'')+(HAND[L.hand]?' 경첩 '+HAND[L.hand]:''), Math.round(L.qty * 100) / 100, L.item.unit, L.amount==null?'단가 확인 필요':L.item.price,L.amount==null?'미확정':L.amount]));
  e.unresolved.forEach(x=>rows.push([x.code||'',KEYS[x.key]||x.key,x.reason,'','','','미확정']));
  rows.push([], ['조명 12V (1M : 10W)', '', '', Math.round(e.ledLen / 10) / 100, 'M', '', (Math.round(e.ledW * 10) / 10) + 'W'], ['확정 소계 (미확정 제외)', '', '', '', '', '', e.total]);
  /* 할인·부가세가 있을 때만 단계 줄을 더한다(없으면 예전 CSV와 같음) */
  if(quoteTermsActive(e.summary)) quoteSummaryRows(e.summary, true).slice(1).forEach(r => rows.push([r.label + (r.key === 'grand' && e.summary.provisional ? ' (미확정 제외)' : ''), '', '', '', '', '', r.value]));
  return rows;
}
const cell = v => { let s = String(v == null ? '' : v); if(typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s; return s; };
async function saveCsv(){
  if(!Store.dl) return; const csv = estRows().map(r => r.map(v => { const s = cell(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
  try{ await Store.dl.save({filename: safeName(S.cur.name) + '-견적.csv', data: '﻿' + csv}); toast('견적 CSV를 저장했습니다.'); }
  catch(e){ if(!e || e.code !== 'declined') toast('CSV를 저장하지 못했습니다. 견적 표 복사를 써 보세요.'); }
}
async function copyEst(){
  const tsv = estRows().map(r => r.map(cell).join('\t')).join('\n');
  try{ await navigator.clipboard.writeText(tsv); toast('견적 표를 복사했습니다. 엑셀에 붙여 넣으세요.'); }
  catch(e){ openDlg('견적 표', [h('p', {class: 'note', text: '아래 내용을 모두 선택해 복사한 뒤 엑셀에 붙여 넣으세요.'}), h('textarea', {class: 'area', style: 'min-height:220px', readonly: true, value: tsv})]); }
}
function dataUrlBlob(u){ const i = u.indexOf(','), bin = atob(u.slice(i + 1)), a = new Uint8Array(bin.length); for(let k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k); return new Blob([a], {type: u.slice(5, u.indexOf(';'))}); }
async function savePng(){
  if(!V.ok) return; const b = $('#stageBody'); let w = b.clientWidth * 2, hh = b.clientHeight * 2; const k = Math.min(1, 3840 / Math.max(w, hh)); w = Math.round(w * k); hh = Math.round(hh * k);
  const cam = V.getCam(); let u = '';
  try{ u = V.snap(w, hh, {mode: 'render', type: 'image/png'}); V.putCam(cam); }catch(e){ toast('이미지를 만들지 못했습니다.'); return; }
  if(Store.dl){
    try{ await Store.dl.save({filename: safeName(S.cur.name) + '-렌더링.png', data: dataUrlBlob(u)}); toast('렌더링 이미지를 저장했습니다.'); return; }
    catch(e){ if(e && e.code === 'declined') return; }
  }
  openDlg('렌더링 이미지', [h('img', {class: 'bigimg', src: u, alt: '렌더링 결과'}), h('p', {class: 'note', text: '이미지를 마우스 오른쪽 버튼으로 눌러 저장하세요.'})]);
}
/* "Render로 보내기(캡처)": 현재 구도를 캡처 규격(V.snap, 기본 4:3 2048×1536 PNG + 같은 크기 부위 ID 맵)으로 찍어 KS.lastCapture에 두고 Render 무대를 연다.
   결과 화면은 c_studio.js(KS.studio.open)가 그린다. 그 조각이 없으면 캡처만 보관하고 안내한다 */
function sendToRender(){
  if(!V.ok || !S.cur) return; let cap = null;
  try{ const sz = V.snapSize(S.cur.render.size); cap = V.snap(sz.w, sz.h, {mode: 'render', type: 'image/png', id: true, preset: sz.preset, fallback: sz.fallback}); }
  catch(e){ toast(e && e.message ? e.message : '캡처하지 못했습니다.'); return; }
  if(!cap || !cap.beauty) { toast('캡처하지 못했습니다.'); return; }
  const K = window.KS; K.lastCapture = cap; K.captureUndo = null;
  const skip = cap.meta.idSkipped, skipMsg = skip ? '부위가 ' + skip.count + '개라 부위 선택은 쓸 수 없습니다(한도 ' + skip.limit + '). 보정·저장은 됩니다.' : '';   /* map·id가 null인 캡처 */
  if(K.studio && typeof K.studio.open === 'function'){ K.studio.open(cap); setStage('studio'); if(skipMsg) toast(skipMsg); }
  else { renderTop(); toast('캡처를 보관했습니다(' + cap.meta.size.join('×') + (cap.map ? ', 부위 ' + cap.map.entries.length + '개' : '') + '). ' + (skipMsg || 'Render 화면은 아직 연결되지 않았습니다.')); }
}
/* 더보기 → "현재 공간 초기화": 공간 치수·벽·배치를 새 프로젝트 기본값(blankProject)으로 되돌린다. 이름·메모·사진·부속·저장 이력은 둔다. 되돌리기(↶)로 취소할 수 있다 */
function resetRoom(){
  const p = S.cur; if(!p || !inWork()) return; $$('.toolbar-more[open]').forEach(d => { d.open = false; });
  const b = blankProject(), rm = b.room;
  const run = () => {
    const K = window.KS, before = V.sceneHash(p);   /* 되돌리기로 이 장면(해시)이 돌아오면 캡처도 되살린다(reviveCapture) */
    p.room = rm; p.wall = b.wall; delete p.walls; p.parts = []; p.render.cams = []; delete p.campath; S.sel = null; S.bay = null; S.editing = false;   /* campath = Video 카메라 경로(c_video.js) */
    if(K.lastCapture){ if(K.lastCapture.meta && K.lastCapture.meta.projectId === p.id) K.captureUndo = {capture: K.lastCapture, hash: before, projectId: p.id}; K.lastCapture = null; }   /* 다른 프로젝트의 캡처는 되살리지 않는다 */
    noteEdit(); if(V.ok){ V.buildRoom(); V.rebuild(); V.setCam('home'); }
    closeDlg(); if(S.stage === 'studio') applyStage(S.stage3 || 'design'); renderDesign(); drawNow(); toast('공간을 초기화했습니다(치수·벽·배치·영상 경로·캡처). 되돌리기(↶)로 취소할 수 있습니다.');
  };
  openDlg('현재 공간 초기화', [h('p', {text: '공간 치수·벽·배치·영상 경로가 지워지고 기본 공간 ' + fmt(rm.w) + '×' + fmt(rm.d) + '×' + fmt(rm.h) + 'mm으로 돌아갑니다. 부품 ' + p.parts.length + '개가 지워지고 Render 캡처도 닫힙니다. 되돌리기(↶)로 취소할 수 있습니다.'})],
    [h('button', {type: 'button', class: 'btn quiet', text: '취소', onclick: closeDlg}), h('button', {type: 'button', class: 'btn danger', text: '초기화', onclick: run})]);
}
/* 입면에서 끌어 옮기기: 포스트는 좌우, 나머지는 위아래로 10mm씩(3D 화면에서 끌 때와 같은 규칙).
   끄는 동안 도면을 다시 그리므로 움직임은 창(window)에서 듣는다 */
const ELEV = {drag: null, skip: false};
function elevDown(ev, part, root){
  if(ev.button !== 0 || !S.cur) return;
  const m = root.getScreenCTM(); if(!m || !m.a) return;
  ELEV.drag = {id: part.id, x: ev.clientX, y: ev.clientY, k: 1 / m.a, x0: part.x, y0: num(part.y, 0), moved: false,source:clone(S.cur),preview:null};
}
function elevMove(ev){
  const d = ELEV.drag; if(!d) return;
  const part = partById(d.id); if(!part || S.stage !== 'elev'){ ELEV.drag = null; return; }
  const dx = ev.clientX - d.x, dy = ev.clientY - d.y, rm = S.cur.room;
  if(!d.moved){ if(Math.hypot(dx, dy) < 5) return; d.moved = true; if(S.sel !== part.id) select(part.id); }
  const px=snap10(d.x0+dx*d.k),py=snap10(d.y0-dy*d.k);
  const patch=part.type==='post'?{x:px}:part.type==='cabinet'?(part.mount==='wall'?{x:px,y:py}:{x:px}):{y:py};
  d.preview=proposalMove(d.source,part.id,patch); renderElev();
}
function elevUp(ev){
  const d = ELEV.drag; if(!d) return; ELEV.drag = null;
  if(!d.moved) return;
  ELEV.skip = true; setTimeout(() => { ELEV.skip = false; }, 0);   /* 끌기를 끝낸 자리에서 누르기로 잘못 읽히지 않게 */
  if(ev&&ev.type==='pointercancel'){renderElev();return;}
  if(d.preview&&d.preview.valid){S.cur.parts=d.preview.project.parts;changed();}
  else{renderElev();if(d.preview)overlapDropNote(S.cur,partById(d.id),(d.preview.errors[0]||{}).message||'이 위치에는 놓을 수 없습니다.');}
}
/* 입면 */
function renderElev(){
  const host = $('#elev'), p = ELEV.drag&&ELEV.drag.preview?ELEV.drag.preview.project:S.cur, rm = p.room, W = rm.w, H = rm.h, padT = 240, padB = 560, fs = Math.max(56, Math.round(W / 46));
  /* 세로 치수 옆 입력칸이 잘리지 않게, 무대가 좁으면 양옆 여백을 넓힌다 */
  let padX = Math.max(340, W * .1); const hw = host.clientWidth - 16;
  if(hw > 160) padX = Math.min(Math.max(padX, (36 * W + 192 * hw) / (hw - 72)), Math.max(padX, W));
  const marks = [];
  host.textContent = '';
  const root = svg('svg', {viewBox: [-padX, -padT, W + padX * 2, H + padT + padB].join(' '), role: 'img', 'aria-label': '정면 입면도, 단위 mm', preserveAspectRatio: 'xMidYMid meet'});
  const Y = y => H - y;
  const T = (x, y, s, o) => { o = o || {}; return svg('text', {x, y, 'font-size': o.size || fs, 'text-anchor': o.anchor || 'middle', fill: o.fill || '#000', 'font-weight': o.bold ? 800 : 400}, s); };
  const ln = (x1, y1, x2, y2, st, sw) => svg('line', {x1, y1, x2, y2, stroke: st || '#000', 'stroke-width': sw || 2});
  root.append(svg('rect', {x: 0, y: 0, width: W, height: H, fill: '#fff', stroke: '#000', 'stroke-width': 5}));
  const face = dwgFaceUrl(p);   /* 올린 입면도를 벽 크기에 맞춰 밑그림으로 깐다 */
  if(face){ const im = svg('image', {x: 0, y: 0, width: W, height: H, preserveAspectRatio: 'none', opacity: .5, style: 'pointer-events:none'}); im.setAttribute('href', face); root.append(im); }
  if(num(rm.base) > 0) root.append(svg('rect', {x: 0, y: Y(rm.base), width: W, height: rm.base, fill: '#f4f3f1', 'fill-opacity': face ? .45 : 1, stroke: '#c9c6c0', 'stroke-width': 2}));
  const bs = bays(p), ps = posts(p);
  bs.forEach(b => {
    const r = svg('rect', {x: b.x0, y: Y(b.top), width: b.x1 - b.x0, height: b.top, fill: '#e9a23b', 'fill-opacity': (!S.sel && S.bay === b.i) ? .16 : 0, style: 'cursor:pointer'});
    r.addEventListener('click', () => { if(!ELEV.skip) select(null, b.i); }); root.append(r);
  });
  const order = {cabinet: 0, drawer: 0, shelf: 1, hanger: 2, post: 3};
  p.parts.slice().sort((a, b) => order[a.type] - order[b.type]).forEach(x => {
    const g = svg('g', {style: 'cursor:' + (x.type === 'post' || (x.type === 'cabinet' && x.mount !== 'wall') ? 'ew-resize' : x.type === 'cabinet' ? 'move' : overlapBlocked(p, x) ? 'not-allowed' : 'ns-resize') + ';touch-action:none'}), hex = finHex(x); let bb;
    g.addEventListener('click', ev => { ev.stopPropagation(); if(!ELEV.skip) select(x.id); });
    g.addEventListener('pointerdown', ev => elevDown(ev, x, root));
    if(x.type === 'shelf' || x.type === 'hanger') g.append(svg('rect', {x: x.x, y: Y(x.y) - 45, width: x.w, height: 110, fill: 'transparent'})); /* 얇은 부품도 쉽게 눌리도록 넓힌 영역 */
    if(x.type === 'post'){ g.append(svg('rect', {x: x.x - POST.w / 2, y: Y(x.h), width: POST.w, height: x.h, fill: hex, stroke: '#000', 'stroke-width': 2})); bb = [x.x - POST.w / 2, Y(x.h), POST.w, x.h]; }
    else if(x.type === 'shelf'){
      const t = THICK[x.mat], fill = x.mat === 'metal' ? hex : (x.mat === 'wood' ? (x.woodColor || '#b08d6a') : '#cfe1de');
      g.append(svg('rect', {x: x.x, y: Y(x.y), width: x.w, height: t, fill, stroke: '#000', 'stroke-width': 2, 'fill-opacity': x.mat === 'glass' ? .7 : 1}), T(x.x + x.w - 14, Y(x.y) - 14, fmt(x.y), {anchor: 'end', size: fs * .8, fill: '#6f6d69'}));
      if(x.led){ const lw = lightingLength(x), start=x.x+(x.w-lw)/2; g.append(svg('line', {x1:start, y1: Y(x.y) + t + 12, x2:start+lw, y2: Y(x.y) + t + 12, stroke: '#e9a23b', 'stroke-width': 12, 'stroke-linecap': 'round'}), T(x.x + x.w / 2, Y(x.y) + t + 22 + fs * .8, 'LED ' + (Math.round(lw / 10) / 100) + 'm · ' + (Math.round(lw / 100 * LED_W_PER_M) / 10) + 'W', {size: fs * .8, fill: '#8a5a00', bold: true})); }
      bb = [x.x, Y(x.y), x.w, t];
    } else if(x.type === 'hanger'){
      g.append(svg('line', {x1: x.x, y1: Y(x.y), x2: x.x + x.w, y2: Y(x.y), stroke: '#000', 'stroke-width': 26, 'stroke-linecap': 'round'}), svg('line', {x1: x.x, y1: Y(x.y), x2: x.x + x.w, y2: Y(x.y), stroke: hex, 'stroke-width': 21, 'stroke-linecap': 'round'}));
      const n = Math.max(2, Math.floor(x.w / 230)); for(let i = 0; i < n; i++){ const cx = x.x + x.w * (i + .5) / n; g.append(svg('path', {d: 'M' + cx + ' ' + (Y(x.y) + 13) + ' l-70 86 h140 z', fill: 'none', stroke: '#9b9995', 'stroke-width': 3})); }
      g.append(T(x.x + 14, Y(x.y) - 24, fmt(x.y), {anchor: 'start', size: fs * .8, fill: '#6f6d69'})); bb = [x.x, Y(x.y) - 13, x.w, 26];
    } else if(x.type === 'cabinet'){
      /* 캐비닛 입면: 외곽 + 문 나눔(양문은 가운데 선) + 경첩 표시(문 열림 삼각형, 꼭짓점이 경첩 쪽) */
      g.append(svg('rect', {x: x.x, y: Y(x.y + x.h), width: x.w, height: x.h, fill: x.woodColor || '#f2f0eb', stroke: '#000', 'stroke-width': 2}));
      if(HAND[x.hand]){ const hx = x.hand === 'L' ? x.x : x.x + x.w, ox = x.hand === 'L' ? x.x + x.w : x.x; g.append(svg('path', {d: 'M' + ox + ' ' + Y(x.y + x.h) + ' L' + hx + ' ' + Y(x.y + x.h / 2) + ' L' + ox + ' ' + Y(x.y), fill: 'none', stroke: '#6f6d69', 'stroke-width': 3, 'stroke-dasharray': '18 12'})); }
      g.append(T(x.x + x.w / 2, Y(x.y + x.h / 2), x.code || TYPE.cabinet, {size: fs * .7, fill: '#000'}));
      bb = [x.x, Y(x.y + x.h), x.w, x.h];
    } else {
      const fill = x.mat === 'metal' ? hex : (x.woodColor || '#b08d6a'), rows = clamp(Math.round(num(x.rows, 3)), 1, 6);
      g.append(svg('rect', {x: x.x, y: Y(x.y + x.h), width: x.w, height: x.h, fill, stroke: '#000', 'stroke-width': 2}));
      for(let i = 1; i < rows; i++) g.append(ln(x.x, Y(x.y + x.h * i / rows), x.x + x.w, Y(x.y + x.h * i / rows)));
      for(let i = 0; i < rows; i++) g.append(svg('line', {x1: x.x + x.w / 2 - 70, y1: Y(x.y + x.h * (i + 1) / rows) + 28, x2: x.x + x.w / 2 + 70, y2: Y(x.y + x.h * (i + 1) / rows) + 28, stroke: '#1b1b1b', 'stroke-width': 7, 'stroke-linecap': 'round'}));
      bb = [x.x, Y(x.y + x.h), x.w, x.h];
    }
    if(x.id === S.sel) g.append(svg('rect', {x: bb[0] - 14, y: bb[1] - 14, width: bb[2] + 28, height: bb[3] + 28, fill: 'none', stroke: ELEV.drag&&ELEV.drag.preview?(ELEV.drag.preview.valid?'#2871c7':'#c33232'):'#e9a23b', 'stroke-width': 9, 'stroke-dasharray': '26 14'}));
    root.append(g);
  });
  /* 남아 있는 겹침 자리(끄는 중이면 후보 배치의 검사 결과) */
  overlapSvg(root, overlapMarks(ELEV.drag && ELEV.drag.preview || validateDesign(p)).map(m => ({x: m.overlap.x0, y: Y(m.overlap.y1), w: m.overlap.x1 - m.overlap.x0, h: m.overlap.y1 - m.overlap.y0, aId: m.aId, bId: m.bId, message: m.message})), fs);
  const dimH = (x0, x1, y, s, size) => { const t = T((x0 + x1) / 2, y - 20, s, {size: size || fs, bold: true}); root.append(ln(x0, y, x1, y), ln(x0, y - 24, x0, y + 24), ln(x1, y - 24, x1, y + 24), t); return t; };
  const dimV = (x, y0, y1, s) => { const t = T(x - 22, Y((y0 + y1) / 2), s, {bold: true}); t.setAttribute('transform', 'rotate(-90 ' + (x - 22) + ' ' + Y((y0 + y1) / 2) + ')'); root.append(ln(x, Y(y0), x, Y(y1)), ln(x - 24, Y(y0), x + 24, Y(y0)), ln(x - 24, Y(y1), x + 24, Y(y1)), t); return t; };
  /* 치수 글자 옆에 입력칸을 붙인다(가로 치수는 오른쪽, 세로 치수는 아래). 값을 치면 바로 반영된다 */
  marks.push(Object.assign({id: 'w', kind: 'h', el: dimH(0, W, -120, fmt(W)), v: W}, roomDim('w')), Object.assign({id: 'h', kind: 'v', el: dimV(-170, 0, H, fmt(H)), v: H}, roomDim('h')));
  bs.forEach(b => marks.push({id: 'bay' + b.i, kind: 'h', swap: true, el: dimH(b.x, b.x + b.w, H + 130, fmt(b.w), fs * .9), v: b.w, lo: 300, hi: 1500, label: (b.i + 1) + '번 칸 폭',
    apply: v => { if(!setBayWidth(p, b.i, v)){ toast(setBayWidth.lastError || '공간 폭을 넘어서 바꿀 수 없습니다.'); return false; } changed(); }}));
  if(ps.length){
    const top = Math.max.apply(null, ps.map(q => q.h));
    marks.push({id: 'post', kind: 'v', el: dimV(W + 200, 0, top, '포스트 ' + fmt(top)), v: top, lo: 600, hi: rm.h, label: '포스트 높이', apply: v => { ps.forEach(q => { q.h = v; }); changed(); }});
    if(ps[0].x > POST.w) dimH(0, ps[0].x - POST.w / 2, H + 130 + fs * 2.6, fmt(ps[0].x - POST.w / 2), fs * .8);
  }
  const e = estimate(p);
  root.append(T(0, H + padB - 60, '정면 입면 · 단위 mm · 조명 12V (1M : 10W) · 조명 합계 ' + (Math.round(e.ledLen / 10) / 100) + 'm, ' + (Math.round(e.ledW * 10) / 10) + 'W', {anchor: 'start', size: fs * .85, fill: '#6f6d69'}));
  host.append(root);
  placeDims(marks, root);
  placeOverlapBadges(root);
}
/* 입면 위의 치수 입력칸: 그림은 매번 새로 그리지만 입력칸은 그대로 두어, 치는 도중에 초점을 잃지 않는다 */
const DIMIN = new Map();
function placeDims(marks, root){
  const box = $('#dims'), o = box.getBoundingClientRect(), keep = new Set(), w = 58, hh = 26;
  if(!o.width) return;   /* 화면에 보이지 않을 때는 자리를 잡을 수 없다 */
  marks.forEach(m => {
    keep.add(m.id);
    let el = DIMIN.get(m.id);
    if(!el){ el = h('input', {class: 'dimin', type: 'text', inputmode: 'numeric', autocomplete: 'off'}); dimWire(el, () => el._m); DIMIN.set(m.id, el); box.append(el); }
    el._m = m; el.setAttribute('aria-label', m.label + ' mm'); dimShow(el, m.v);
    const r = m.el.getBoundingClientRect(); let x, y;
    if(m.swap){ m.el.setAttribute('visibility', 'hidden'); x = r.left + r.width / 2 - w / 2; y = r.top + r.height / 2 - hh / 2; }   /* 칸 폭은 칸마다 나란히 있어, 글자 자리에 입력칸만 둔다 */
    else if(m.kind === 'h'){ x = r.right + 6; y = r.top + r.height / 2 - hh / 2; }
    else { x = r.left + r.width / 2 - w / 2; y = r.bottom + 6; }
    el.style.left = Math.round(clamp(x - o.left, 2, o.width - w - 2)) + 'px'; el.style.top = Math.round(clamp(y - o.top, 2, o.height - hh - 2)) + 'px';
  });
  DIMIN.forEach((el, id) => { if(!keep.has(id)){ if(document.activeElement === el) el.blur(); el.remove(); DIMIN.delete(id); } });
}

/* 평면: 위에서 본 그림(정면 벽이 위, 방은 아래로 깊이만큼). 공간 가로·깊이와 칸 폭을 여기서도 고칠 수 있다. 부품 높이는 입면에서 고친다 */
function renderInteractivePlan(){
  const host = $('#elev'), p = S.cur, rm = p.room, W = rm.w, D = rm.d, zb = POST.gap + POST.d;
  const WB = p.walls && p.walls.on ? wallBoxes(p.walls).filter(b => b.g < 2) : null;
  let x0 = 0, x1 = W, z0 = 0, z1 = D;
  if(WB) WB.forEach(b => { x0 = Math.min(x0, b.x0); x1 = Math.max(x1, b.x1); z0 = Math.min(z0, b.z0); z1 = Math.max(z1, b.z1); });
  const fs = Math.max(56, Math.round((x1 - x0) / 46));   /* 벽체가 있으면 그림이 넓어지므로 글자도 그만큼 키운다 */
  const padT = 300, padB = 430; let padX = Math.max(340, W * .1); const hw = host.clientWidth - 16;
  if(hw > 160) padX = Math.min(Math.max(padX, (36 * W + 192 * hw) / (hw - 72)), Math.max(padX, W));
  const marks = [];
  host.textContent = '';
  const root = svg('svg', {viewBox: [x0 - padX, z0 - padT, x1 - x0 + padX * 2, z1 - z0 + padT + padB].join(' '), role: 'img', 'aria-label': '평면도(위에서 본 그림), 단위 mm', preserveAspectRatio: 'xMidYMid meet'});
  const T = (x, y, s, o) => { o = o || {}; return svg('text', {x, y, 'font-size': o.size || fs, 'text-anchor': o.anchor || 'middle', fill: o.fill || '#000', 'font-weight': o.bold ? 800 : 400}, s); };
  const ln = (xa, ya, xb, yb, st, sw) => svg('line', {x1: xa, y1: ya, x2: xb, y2: yb, stroke: st || '#000', 'stroke-width': sw || 2});
  root.append(svg('rect', {x: 0, y: 0, width: W, height: D, fill: '#fff', stroke: WB ? 'none' : '#000', 'stroke-width': 5}));
  const under = dwgPlanUrl(p);   /* 반영한 평면도를 방 크기에 맞춰 밑그림으로 깐다 */
  if(under){ const im = svg('image', {x: 0, y: 0, width: W, height: D, preserveAspectRatio: 'none', opacity: .5, style: 'pointer-events:none'}); im.setAttribute('href', under); root.append(im); }
  if(WB){
    WB.slice().sort((a, b) => b.g - a.g).forEach(b => root.append(svg('rect', {class: 'pwall', x: b.x0, y: b.z0, width: b.x1 - b.x0, height: b.z1 - b.z0, fill: b.g ? '#b9b4aa' : '#55585c'})));
    p.walls.opens.forEach(o => { const s = wallSpan(p.walls, o.r); root.append(svg('rect', {class: 'popen', x: s.x0, y: s.z0, width: s.x1 - s.x0, height: s.z1 - s.z0, fill: '#2f9e5a', 'fill-opacity': .5})); });
  }
  if(!WB)drawPlanWalls(root,p);
  root.append(ln(0, 0, W, 0, '#e9a23b', 14));   /* 정면 벽 */
  const bs = bays(p), ps = posts(p);
  bs.forEach(b => {
    const ds = p.parts.filter(x => x.type !== 'post' && midX(x) > b.x0 && midX(x) < b.x1).map(x => num(x.d, 0)), dep = ds.length ? Math.max.apply(null, ds) : 0;
    const r = svg('rect', {class: 'pbay', x: b.x, y: zb, width: b.w, height: Math.max(dep, 40), fill: '#e9a23b', 'fill-opacity': (!S.sel && S.bay === b.i) ? .3 : .12, stroke: '#000', 'stroke-width': 2, style: 'cursor:pointer'});
    r.addEventListener('click', () => select(null, b.i)); root.append(r);
    if(dep) root.append(T(b.x + b.w / 2, zb + dep + fs, '깊이 ' + fmt(dep), {size: fs * .75, fill: '#6f6d69'}));
  });
  ps.forEach(q => root.append(svg('rect', {x: q.x - POST.w / 2, y: POST.gap, width: POST.w, height: POST.d, fill: '#000'})));
  /* 캐비닛: 정면 벽에 붙은 윗면(상부장은 점선) */
  p.parts.filter(q => q.type === 'cabinet').forEach(q => { const r = svg('rect', {x: q.x, y: 0, width: q.w, height: q.d, fill: '#fff', 'fill-opacity': .6, stroke: q.id === S.sel ? '#e9a23b' : '#000', 'stroke-width': q.id === S.sel ? 9 : 3, 'stroke-dasharray': q.mount === 'wall' ? '24 14' : null, style: 'cursor:pointer'}); r.addEventListener('click', ev => { ev.stopPropagation(); select(q.id); }); root.append(r); });
  /* 남아 있는 겹침 자리: 가로는 겹친 폭, 세로(깊이)는 두 부품이 차지하는 앞뒤 범위 */
  const planZ = q => q.type === 'post' ? [POST.gap, POST.gap + POST.d] : q.type === 'cabinet' ? [0, num(q.d, 600)] : [zb, zb + (q.type === 'hanger' ? num(q.z, 280) + 13 : Math.max(num(q.d, 0), 40))];
  overlapSvg(root, overlapMarks(validateDesign(p)).map(m => { const a = planZ(partById(m.aId) || {}), b = planZ(partById(m.bId) || {}), za = Math.min(a[0], b[0]), zz = Math.max(a[1], b[1]);
    return {x: m.overlap.x0, y: za, w: m.overlap.x1 - m.overlap.x0, h: zz - za, aId: m.aId, bId: m.bId, message: m.message}; }), fs);
  const dimH = (xa, xb, y, s, size) => { const t = T((xa + xb) / 2, y - 20, s, {size: size || fs, bold: true}); root.append(ln(xa, y, xb, y), ln(xa, y - 24, xa, y + 24), ln(xb, y - 24, xb, y + 24), t); return t; };
  const dimV = (x, ya, yb, s) => { const t = T(x - 22, (ya + yb) / 2, s, {bold: true}); t.setAttribute('transform', 'rotate(-90 ' + (x - 22) + ' ' + (ya + yb) / 2 + ')'); root.append(ln(x, ya, x, yb), ln(x - 24, ya, x + 24, ya), ln(x - 24, yb, x + 24, yb), t); return t; };
  marks.push(Object.assign({id: 'w', kind: 'h', el: dimH(0, W, z0 - 130, fmt(W)), v: W}, roomDim('w')), Object.assign({id: 'd', kind: 'v', el: dimV(x0 - 170, 0, D, fmt(D)), v: D}, roomDim('d')));
  bs.forEach(b => marks.push({id: 'bay' + b.i, kind: 'h', swap: true, el: dimH(b.x, b.x + b.w, z1 + 140, fmt(b.w), fs * .9), v: b.w, lo: 300, hi: 1500, label: (b.i + 1) + '번 칸 폭',
    apply: v => { if(!setBayWidth(p, b.i, v)){ toast(setBayWidth.lastError || '공간 폭을 넘어서 바꿀 수 없습니다.'); return false; } changed(); }}));
  root.append(T(x0, z1 + padB - 60, '평면 · 위에서 본 그림 · 단위 mm · 굵은 주황 선이 정면 벽' + (WB ? ' · 짙은 회색 구조벽, 옅은 회색 경량벽·마감, 초록 문·통로' : ''), {anchor: 'start', size: fs * .85, fill: '#6f6d69'}));
  host.append(root);
  placeDims(marks, root);
  placeOverlapBadges(root);
}

/* ───────── 프로젝트 정보 대화상자 ───────── */
function openInfo(mode){
  const isNew = mode === 'new', src = isNew ? blankProject() : S.cur, kit = catOf(src) === 'kitchen';   /* 제품군은 들어온 목록(Kitchen / Walk-In & Wardrobe)을 따른다 */
  const d = {name: src.example ? '' : src.name, manager: src.manager || '', cat: catOf(src), seg: src.seg || S.seg, line: src.line || 'PAAVO', w: src.room.w, dd: src.room.d, hh: src.room.h, left: src.room.left !== false, right: src.room.right !== false, base: num(src.room.base, 0), memo: src.memo || '', start: 'auto', photos: (src.photos || []).slice(), plan: src.room.plan || null, files: [], planFile: null};
  const err = h('p', {class: 'err', role: 'alert'});
  const tf = (k, label, ph) => h('label', {class: 'fld'}, h('span', {text: label}), h('span', {class: 'inp'}, h('input', {type: 'text', id: 'd_' + k, maxlength: 60, placeholder: ph || '', value: d[k], oninput: e => { d[k] = e.target.value; }})));
  const nfd = (k, label, lo, hi) => h('label', {class: 'fld'}, h('span', {text: label}), h('span', {class: 'inp'}, h('input', {type: 'number', id: 'd_' + k, min: lo, max: hi, step: 10, value: String(d[k]), oninput: e => { d[k] = num(e.target.value, NaN); }}), h('i', {text: 'mm'})));
  const sel = (k, label, opts) => h('label', {class: 'fld'}, h('span', {text: label}), h('span', {class: 'inp'}, h('select', {id: 'd_' + k, value: d[k], onchange: e => { d[k] = e.target.value; }}, opts.map(o => h('option', {value: o[0], text: o[1]})))));
  const chk = (k, label) => h('label', {class: 'check'}, h('input', {type: 'checkbox', checked: d[k], onchange: e => { d[k] = e.target.checked; }}), label);
  const photoBox = h('div', {class: 'photos'});
  const drawPhotos = () => {
    photoBox.textContent = '';
    d.photos.forEach(id => { const im = h('img', {alt: '참고 사진'}); Store.getImage(id).then(u => { if(safeImg(u)) im.src = u; }); photoBox.append(h('figure', null, im, h('button', {type: 'button', 'aria-label': '참고 사진 빼기', text: '×', onclick: () => { d.photos = d.photos.filter(x => x !== id); drawPhotos(); }}))); });
    d.files.forEach(f => { const u = URL.createObjectURL(f); photoBox.append(h('figure', null, h('img', {src: u, alt: '올릴 참고 사진'}), h('button', {type: 'button', 'aria-label': '참고 사진 빼기', text: '×', onclick: () => { d.files = d.files.filter(x => x !== f); drawPhotos(); }}))); });
  };
  drawPhotos();
  const planNote = h('span', {class: 'note', text: d.plan ? '평면도가 등록되어 있습니다.' : '등록된 평면도가 없습니다.'});
  const body = [
    h('div', {class: 'g2'}, tf('name', '프로젝트 이름', kit ? '예: 한남동 주방' : '예: 한남동 드레스룸'), tf('manager', '담당자', '이름')),
    h('div', {class: 'g2'}, sel('seg', '구분', [['B2C', 'B2C'], ['B2B', 'B2B']]), kit ? null : sel('line', '모델 라인', LINES.map(x => [x, x]))),
    h('div', null, h('h3', {text: '공간 치수'}), h('div', {class: 'g3'}, nfd('w', '가로 폭', 600, 8000), nfd('dd', '깊이', 600, 6000), nfd('hh', '천장 높이', 1800, 3500), nfd('base', '걸레받이 높이', 0, 300)),
      h('div', {style: 'display:flex;gap:18px;margin-top:10px;flex-wrap:wrap'}, chk('left', '왼쪽 벽 있음'), chk('right', '오른쪽 벽 있음'))),
    h('div', null, h('h3', {text: '평면도'}), h('div', {style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap'}, h('label', {class: 'btn sm', htmlFor: 'd_plan', text: '평면도 이미지 고르기'}), h('input', {type: 'file', id: 'd_plan', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: e => { d.planFile = e.target.files[0] || null; planNote.textContent = d.planFile ? d.planFile.name + ' 선택됨' : planNote.textContent; }}),
      d.plan ? h('button', {type: 'button', class: 'btn sm quiet', text: '평면도 빼기', onclick: () => { d.plan = null; d.planFile = null; planNote.textContent = '평면도를 뺐습니다.'; }}) : null, planNote),
      h('p', {class: 'note', text: '벽체는 위 치수대로 세워지고, 평면도는 바닥에 깔아 위치를 맞춰 보는 용도입니다.'})),
    h('div', null, h('h3', {text: '참고 사진'}), photoBox, h('div', {style: 'margin-top:8px'}, h('label', {class: 'btn sm', htmlFor: 'd_photo', text: '참고 사진 넣기'}), h('input', {type: 'file', id: 'd_photo', accept: 'image/png,image/jpeg,image/webp', multiple: true, hidden: true, onchange: e => { d.files = d.files.concat(Array.from(e.target.files || [])).slice(0, Math.max(0, 6 - d.photos.length)); e.target.value = ''; drawPhotos(); }}))),
    h('label', {class: 'fld'}, h('span', {text: '참고 메모'}), h('textarea', {class: 'area', id: 'd_memo', maxlength: 1000, placeholder: '콘센트·스위치 위치, 고객 요청 등', value: d.memo, oninput: e => { d.memo = e.target.value; }})),
    isNew && !kit ? sel('start', '시작 구성', [['auto', '공간에 맞춘 자동 배치'], ['blank', '빈 공간']]) : null,
    err
  ];
  const okBtn = h('button', {type: 'button', class: 'btn primary', text: isNew ? '프로젝트 만들기' : (mode === 'save' ? '저장' : '적용')});
  okBtn.addEventListener('click', async () => {
    d.name = d.name.trim(); d.manager = d.manager.trim();
    if(!d.name){ err.textContent = '프로젝트 이름을 입력하세요.'; $('#d_name').focus(); return; }
    if(!d.manager){ err.textContent = '담당자 이름을 입력하세요.'; $('#d_manager').focus(); return; }
    const bad = [['w', 600, 8000, '가로 폭'], ['dd', 600, 6000, '깊이'], ['hh', 1800, 3500, '천장 높이'], ['base', 0, 300, '걸레받이 높이']].find(r => !(d[r[0]] >= r[1] && d[r[0]] <= r[2]));
    if(bad){ err.textContent = bad[3] + ' 값을 ' + fmt(bad[1]) + '~' + fmt(bad[2]) + 'mm 사이로 입력하세요.'; $('#d_' + bad[0]).focus(); return; }
    okBtn.disabled = true; okBtn.textContent = '처리하는 중'; err.textContent = '';
    try{
      for(const f of d.files){ const u = await fileToDataUrl(f, 1024, 230000); d.photos.push(await Store.putImage(u)); }
      d.files = [];
      if(d.planFile){ const u = await fileToDataUrl(d.planFile, 1280, 230000); d.plan = await Store.putImage(u); d.planFile = null; }
    }catch(e){ okBtn.disabled = false; okBtn.textContent = isNew ? '프로젝트 만들기' : '적용'; err.textContent = e && e.message === 'unreadable' ? '읽을 수 없는 이미지가 있습니다. JPG나 PNG로 올려 주세요.' : (e && e.message === 'too_large' ? '이미지가 너무 큽니다. 더 작은 사진으로 올려 주세요.' : saveError(e)); return; }
    const apply = p => { p.name = d.name; p.manager = d.manager; p.cat = d.cat; p.seg = d.seg; p.line = kit ? '' : d.line; p.memo = d.memo; p.photos = d.photos; Object.assign(p.room, {w: Math.round(d.w), d: Math.round(d.dd), h: Math.round(d.hh), left: d.left, right: d.right, base: Math.round(d.base), plan: d.plan}); };
    if(isNew){
      const np = blankProject(); apply(np); if(!kit && d.start === 'auto') autoLayout(np, S.bayW);
      S.pcat = np.cat; S.seg = np.seg; closeDlg(); setCur(np); go('design'); await saveCurrent();
    } else {
      const p = S.cur; if(p.example){ p.id = rid('p'); delete p.example; p.createdAt = Date.now(); }
      apply(p); closeDlg(); changed(); if(V.ok){ V.buildRoom(); V.setCam('home'); } renderDesign();
      if(p.parts.some(x => (x.type === 'post' ? x.x : x.x + x.w) > p.room.w)) toast('바뀐 공간 폭을 넘는 부품이 있습니다. 위치를 확인하세요.');
      if(mode === 'save') await saveCurrent();
    }
  });
  openDlg(isNew ? '새 프로젝트 · ' + CATS[d.cat] : '프로젝트 정보', body, [h('button', {type: 'button', class: 'btn quiet', text: '취소', onclick: closeDlg}), okBtn]);
}
let saving = false;
async function saveCurrent(){
  const p = S.cur; if(!p || saving) return null;
  if(Store.mode!=='local'&&Store.mode!=='account'){toast('저장소 연결을 기다려 주세요.');return null;}
  if(p.example || !p.name || !p.manager){ openInfo('save'); return null; }
  saving = true; const btn = $('#btnSave'); btn.disabled = true; btn.textContent = '저장하는 중';
  const edit=HISTORY.edit, snapshot=clone(p), expectedRevision=num(p.revision),owner=Store.ownerKey(),db=Store.db; snapshot.ownerUid=owner;
  const sameSession=()=>Store.ownerKey()===owner&&Store.db===db;let result=null; updateSaveStatus('저장 중');
  try{
    snapshot.cat=catOf(snapshot);snapshot.total=estimate(snapshot).total;snapshot.count=snapshot.parts.length;if(V.ok)snapshot.render.camera=V.getCam();
    if(V.ok){ try{snapshot.thumb=V.snap(640,400,{cam:'front',mode:'render',q:.72});}catch(_){} }
    await dwgFlush(snapshot,owner);if(typeof RenderStudio!=='undefined'&&RenderStudio.flushPending){const gone=await RenderStudio.flushPending(snapshot,owner);if(gone.length&&S.cur===p)p.renders=(p.renders||[]).filter(r=>!gone.includes(r.imageRef));}if(!sameSession())throw {code:'session-changed'};result=await Store.saveProject(snapshot,{expectedRevision});if(!sameSession())return result;dwgSaved(snapshot);
    if(S.cur===p){p.revision=result.revision;p.updatedAt=result.updatedAt;p.versions=result.versions;p.thumb=result.thumb;S.dirty=HISTORY.edit!==edit;HISTORY.last=JSON.stringify(historyValue(p));if(!S.dirty)Store.clearDraft(p.id);else Store.saveDraft(p);S.pSel=p.id;S.pcat=p.cat;S.seg=p.seg;LS.set('klant.lastProject.'+Store.ownerKey(),p.id);}
    toast('v'+result.revision+' 저장 완료'+(S.dirty?' · 이후 변경은 아직 저장되지 않았습니다.':''));
  }catch(e){
    if(e.code==='conflict'&&sameSession()){
      Store.saveDraft(p);openDlg('다른 저장본과 충돌했습니다',[h('p',{text:'다른 탭 또는 기기에서 먼저 저장했습니다. 현재 편집본은 임시 저장했습니다. 최신본을 불러오거나 별도 프로젝트로 저장하세요.'})],[
        h('button',{class:'btn',text:'최신 저장본 불러오기',onclick:()=>{if(S.cur!==p)return toast('프로젝트가 바뀌었습니다. 해당 프로젝트를 다시 열어 주세요.');if(e.remote){setCur(e.remote);renderDesign();closeDlg();}}}),
        h('button',{class:'btn primary',text:'현재 편집본을 복사 저장',onclick:async()=>{if(S.cur!==p)return toast('프로젝트가 바뀌었습니다. 해당 프로젝트를 다시 열어 주세요.');p.id=rid('p');p.revision=0;p.name+=' (복사)';delete p.versions;closeDlg();await saveCurrent();}})]);
    }else toast(saveError(e));
  }finally{saving=false;btn.disabled=false;btn.textContent='프로젝트 저장';updateSaveStatus();}
  return result;
}

/* ───────── 제품 관리 ───────── */
const ZONE_NAMES = Object.assign({all: '전체'}, AREAS);
/* 탭 줄: [전체 | Kitchen | Walk-In | Wardrobe]와 제품 수, 오른쪽에 '파트 미지정 N개 보기'. 표를 다시 그리지 않고도 숫자만 새로 그릴 수 있게 따로 둔다 */
function renderProdZones(){
  const bar = $('#prodZones'); if(!bar) return;
  const count = z => S.catalog.filter(it => inArea(it, z)).length, none = count('none');
  if(S.prodZone === 'none' && !none) S.prodZone = 'all';
  bar.textContent = '';
  bar.append(h('div', {class: 'tabs', role: 'group', 'aria-label': '파트'}, Object.keys(ZONE_NAMES).map(z => h('button', {type: 'button', 'data-zone': z, 'aria-pressed': S.prodZone === z ? 'true' : 'false',
      'aria-label': ZONE_NAMES[z] + ' 제품 ' + count(z) + '개', onclick: () => { S.prodZone = z; renderProducts(); }}, ZONE_NAMES[z], h('span', {class: 'n', text: fmt(count(z))})))),
    none ? h('button', {type: 'button', class: 'linkbtn', 'data-zone': 'none', 'aria-pressed': S.prodZone === 'none' ? 'true' : 'false', text: S.prodZone === 'none' ? '파트 미지정 ' + none + '개 보는 중' : '파트 미지정 ' + none + '개 보기',
      onclick: () => { S.prodZone = S.prodZone === 'none' ? 'all' : 'none'; renderProducts(); }}) : null);
}
/* 찾기 줄: 한 번만 만들고 숫자만 새로 쓴다(입력 중에 칸을 새로 만들면 커서가 빠진다). 세 보기가 같은 거르기를 쓴다 */
function renderProdFind(base, shown){
  const bar = $('#prodFind'); if(!bar) return;
  if(!bar.children.length){
    const q = h('input', {type: 'search', class: 'inp', 'aria-label': '코드·이름·분류로 찾기', placeholder: '코드·이름·분류로 찾기', value: S.prodQ, oninput: e => { S.prodQ = e.target.value; renderProducts(); }});
    bar.append(q, h('button', {type: 'button', class: 'btn sm', 'data-miss': '1', onclick: () => { S.prodMiss = !S.prodMiss; renderProducts(); }}), h('span', {class: 'note', 'data-count': '1'}));
  }
  const miss = base.filter(it => missCore(it, S.catalog).length).length, mb = bar.querySelector('[data-miss="1"]');
  if(S.prodMiss && !miss) S.prodMiss = false;
  mb.textContent = '빠진 정보만 ' + miss; press(mb, S.prodMiss); mb.disabled = !miss && !S.prodMiss;
  bar.querySelector('[data-count="1"]').textContent = '제품 ' + fmt(shown) + '개 / 전체 ' + fmt(S.catalog.length) + '개';
}
function renderProducts(){
  /* 보기: 처음은 표(D-2), 그다음부터는 이 기기에서 마지막으로 고른 보기 */
  if(!S.prodViewRead){ S.prodViewRead = true; const v = LS.get('klant.prodView', ''); if(PROD_VIEWS.includes(v)) S.prod = v; }
  $$('#prodSeg button').forEach(b => press(b, b.dataset.prod === S.prod));
  const admin = S.admin, cards = S.prod === 'cards', items = S.prod !== 'prices'; $('#btnAddItem').hidden = !admin;
  /* 저장한 제품이 없으면 화면용 예시(SAMPLE_CATALOG)를 보여 주고, 하나라도 저장하면 저장한 제품만 보인다(useCatalog). 예시 표시는 사양 창 저장 때만 풀린다(catalogueSpecs). */
  const examplesOnly = S.catalog === SAMPLE_CATALOG, left = S.catalog.filter(x => x.sample).length;
  const sampleNote = !S.catSample ? '' : !admin ? '지금 보이는 제품과 단가에는 예시 값이 들어 있습니다.'
    : examplesOnly ? "지금 보이는 제품과 단가는 예시입니다. '제품 추가'로 실제 제품을 넣어 주세요. 제품을 하나라도 저장하면(표의 칸 하나를 고쳐도 저장됩니다) 그때부터 저장한 제품만 보입니다."
    : '예시 값이 남은 제품이 ' + left + "개 있습니다. '예시' 표시는 '사양·3D'에서 제품을 저장하면 없어집니다.";
  $('#prodNote').textContent = (admin ? '여기서 고친 내용은 설계 화면의 제품과 견적에 바로 반영됩니다. ' : '제품과 단가는 관리자만 고칠 수 있습니다. ') + sampleNote;
  renderProdZones();
  const zone = S.prodZone, zoneRows = S.catalog.filter(it => inArea(it, zone)), found = zoneRows.filter(it => prodMatch(it, S.prodQ));
  const rows = S.prodMiss ? found.filter(it => missCore(it, S.catalog).length) : found;
  renderProdFind(found, rows.length);
  const t = $('#prodTable'); t.textContent = '';
  const wrap = $('#prodTableWrap'), grid = $('#prodCards');
  if(wrap) wrap.hidden = cards;
  if(grid){ grid.textContent = ''; grid.hidden = !cards; if(cards) rows.forEach(it => grid.append(productCard(it, admin))); }
  const head = items ? ['코드', '제품명', '종류', '쓰는 파트', '규격', '기본 치수(mm)', '모델 라인', '추가 부속', ''] : ['코드', '제품명', '쓰는 파트', '단위', '단가(원)', '추가 부속 (제품 1개당)', ''];
  t.append(h('thead', null, h('tr', null, head.map((x, i) => h('th', {class: !items && i === 4 ? 'num' : null, text: x})))));
  const tb = h('tbody');
  rows.forEach(it => {
    /* 칸 저장은 마지막으로 저장된 행에서 시작한다. 표를 다시 그리기 전에 같은 줄의 칸을 이어서 고쳐도 앞에서 고친 값이 되돌아가지 않는다 */
    const latest = () => (S.catalogDb || []).find(x => x && x.id === it.id) || it;
    const save = (k, v) => { const b = Object.assign({}, latest()); b[k] = v; return Store.saveItem(b).catch(e => { toast(saveError(e)); throw e; }); };
    const txt = (k, label, o) => { o = o || {}; const v = it[k] == null ? '' : String(it[k]); return h('td', {class: o.cls === 'price' ? 'num' : null}, admin ? h('input', {type: o.num ? 'number' : 'text', class: o.cls || null, min: o.num ? 0 : null, step: o.num ? (o.step || 1) : null, maxlength: o.num ? null : 40, 'aria-label': label, title: o.tip ? v : null, value: v, onchange: e => { if(k === 'code'){ const own = codeOwner(e.target.value, S.catalog, it.id); if(own){ e.target.value = v; toast("이미 '" + (own.name || own.code) + "'에 쓰는 코드입니다."); return; } } save(k, o.num ? (e.target.value===''?null:Math.max(0,num(e.target.value))) : e.target.value.trim()).catch(() => {}); }}) : (o.cls === 'price' ? h('b', {text: it[k]==null?'미등록':fmt(it[k])}) : v)); };
    const pick = (k, label, opts) => h('td', null, admin ? h('select', {'aria-label': label, value: String(it[k] || opts[0][0]), onchange: e => save(k, e.target.value).catch(() => {})}, opts.map(o => h('option', {value: o[0], text: o[1]}))) : ((opts.find(o => o[0] === it[k]) || [0, it[k] || ''])[1]));
    /* 쓰는 파트: 토글 세 개, 누르면 바로 저장. 보고 있는 탭의 파트를 끄면 다음에 다시 그릴 때 이 줄이 탭에서 빠지므로 되돌리기를 띄운다 */
    let now = Array.isArray(it.areas) ? it.areas.slice() : [];
    const shown = areasOf(it);
    const untag = h('span', {class: 'tag', text: '파트 미지정', title: '쓰는 파트가 없어 모든 파트의 설계 화면에 보입니다.', hidden: !!shown.length});
    const paint = () => { $$('button', tog).forEach(b => press(b, now.includes(b.dataset.area))); untag.hidden = !!areasOf({areas: now}).length; };
    /* 저장이 실패하면 눌린 상태를 누르기 전으로 되돌린다(저장 실패 알림은 save가 띄운다) */
    const setAreas = (next, after) => { const was = now; now = next; paint(); return save('areas', now).then(() => { renderProdZones(); if(after) after(); }).catch(() => { if(now === next){ now = was; paint(); } }); };
    const tog = h('div', {class: 'areatog', role: 'group', 'aria-label': (it.name || it.code || '제품') + ' 쓰는 파트'}, Object.keys(AREAS).map(a => h('button', {type: 'button', 'data-area': a, 'aria-pressed': now.includes(a) ? 'true' : 'false', text: AREAS[a], onclick: () => {
      const before = now.slice(), off = now.includes(a);
      setAreas(withArea(now, a, !off), off && zone === a ? () => toast(AREAS[a] + '에서 뺐습니다', '되돌리기', () => { setAreas(before, renderProducts); }) : null);
    }})));
    const areaCell = admin && items ? h('td', null, tog) : h('td', {class: 'note', text: shown.length ? shown.map(a => AREAS[a]).join(' · ') : '파트 미지정'});
    /* 꼬리표는 제품명 칸 둘째 줄에 둔다(끝 칸이 넓어져 버튼이 화면 밖으로 밀리지 않게). 파트 미지정은 표 보기에서는 쓰는 파트 칸이 이미 보여 주므로 단가표에서만 */
    const tags = h('div', {class: 'rowtags'}, it.sample ? h('span', {class: 'tag', text: '예시', title: admin ? "예시 값입니다. '사양·3D'에서 제품을 저장하면 실제 제품이 됩니다." : '예시 값입니다.'}) : null,
      items ? null : untag, admin ? missTag(it) : null);
    const nameCell = items ? txt('name', '제품명', {cls: 'pname', tip: true}) : h('td', null, it.name || '');
    if(Array.from(tags.children).some(c => !c.hidden)) nameCell.append(tags);
    const tail = h('td', {class: 'rowacts'}, admin ? h('button',{class:'btn sm',text:'사양·3D',onclick:()=>catalogueSpecs(currentItem(it))}) : null,' ', admin ? h('button',{class:'btn sm',text:'복사 등록',onclick:()=>copyDialog(currentItem(it))}) : null,' ', admin ? delBtn(() => Store.deleteItem(it.id), null, usedBy(it)) : null);
    /* 추가 부속 요약(읽기 전용). 고치는 곳은 사양 창 하나뿐이다 */
    const accCell = h('td', {class: 'accsum', text: accSummary(it) || '—'});
    const tr = items ? h('tr', {'data-id': it.id}, txt('code', '코드'), nameCell, pick('key', '종류', Object.keys(KEYS).map(k => [k, KEYS[k]])), areaCell, txt('spec', '규격'), txt('dim', '기본 치수', {num: true, step: 10}), pick('line', '모델 라인', [['공통', '공통'], ['PAAVO', 'PAAVO'], ['LASDUN', 'LASDUN']]), accCell, tail)
      : h('tr', {'data-id': it.id}, h('td', {text: it.code || ''}), nameCell, areaCell, pick('unit', '단위', [['M', 'm당'], ['EA', '개당']]), txt('price', '단가', {num: true, step: 100, cls: 'price'}), accCell, tail);
    tb.append(tr);
  });
  t.append(tb);
  if(!S.catalog.length) t.append(h('tbody', null, h('tr', null, h('td', {colspan: head.length, class: 'note', text: "등록된 제품이 없습니다. '제품 추가'를 눌러 넣으세요."}))));
  /* 빈 파트 탭: 표 밖에 안내를 둔다(좁은 화면에서 가로로 밀리는 표 안에 두면 문장이 잘린다) */
  const empty = $('#prodEmpty'); if(empty){ empty.textContent = ''; empty.hidden = true; }
  const box = (title, text, act, fn) => { t.textContent = ''; empty.hidden = false; empty.append(h('div', {class: 'zone-empty'}, h('b', {text: title}), h('p', {class: 'note', text}), h('div', {class: 'acts'}, h('button', {type: 'button', class: 'btn', text: act, onclick: fn})))); };
  if(empty && zoneRows.length && !found.length) box("'" + S.prodQ.trim() + "'에 맞는 제품이 없습니다", '코드·이름·분류의 일부만 넣어도 찾습니다. 다른 파트 탭에 있을 수도 있습니다.', '찾기 지우기', () => { S.prodQ = ''; const q = $('#prodFind input'); if(q) q.value = ''; renderProducts(); });
  else if(empty && found.length && !rows.length) box('빠진 정보가 있는 제품이 없습니다', '모든 제품에 코드·이름·치수·단가가 들어 있습니다.', '모두 보기', () => { S.prodMiss = false; renderProducts(); });
  else if(empty && S.catalog.length && !zoneRows.length && AREAS[zone]){
    const name = AREAS[zone];   /* 영문 파트 이름 뒤에는 조사를 바로 붙이지 않고 '칸이/칸을'로 쓴다 */
    t.textContent = ''; empty.hidden = false;
    empty.append(h('div', {class: 'zone-empty'},
      h('b', {text: name + '에 쓰는 제품이 아직 없습니다'}),
      h('p', {class: 'note', text: admin ? "새 제품은 '제품 추가'로 만들면 쓰는 파트의 " + name + ' 칸이 켜진 채로 시작합니다. 이미 등록한 제품을 ' + name + '에도 쓰려면 전체 탭에서 그 제품의 쓰는 파트에서 ' + name + ' 칸을 켜세요. 복사할 필요는 없습니다.' : '관리자가 제품의 쓰는 파트에서 ' + name + ' 칸을 켜면 여기에 보입니다.'}),
      h('div', {class: 'acts'}, admin ? h('button', {type: 'button', class: 'btn primary', text: '제품 추가', onclick: addCatalogItem}) : null, ' ', h('button', {type: 'button', class: 'btn', text: '전체 보기', onclick: () => { S.prodZone = 'all'; renderProducts(); }}))));
  }
}
/* 행 버튼은 그린 시점의 행이 아니라 지금 목록의 행으로 창을 연다(방금 칸에서 고친 값이 창에 빠지지 않게) */
function currentItem(it){ return S.catalog.find(x => x && x.id === it.id) || it; }
/* 표의 '빠진 정보 N' 꼬리표. 마우스는 title로, 터치·키보드는 누르면 같은 목록을 알림으로 보여 준다 */
function missTag(it){
  const m = missCore(it, S.catalog); if(!m.length) return null;
  const list = m.map(x => x.text).join(' · '), say = () => toast('빠진 정보 ' + m.length + ': ' + list);
  return h('span', {class: 'tag misstag', role: 'button', tabindex: '0', text: '빠진 정보 ' + m.length, title: list, 'aria-label': '빠진 정보 ' + m.length + ': ' + list,
    onclick: say, onkeydown: e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); say(); } }});
}
/* 카드 한 장: 그림 · 브랜드/분류 · 이름+코드 · 규격 · 단가 · 파트·부속 · 빠진 정보 · 버튼. 작업자에게는 버튼·빠진 정보 줄이 없다 */
const THUMB_Q = [];
function thumbSoon(img, it){ THUMB_Q.push([img, it]); if(THUMB_Q.length === 1) requestAnimationFrame(function step(){ const n = THUMB_Q.shift(); if(n){ const u = itemThumb(n[1]); if(u){ n[0].src = u; n[0].hidden = false; } else if(n[0].parentNode) n[0].parentNode.classList.add('noimg'); } if(THUMB_Q.length) requestAnimationFrame(step); }); }
function productCard(it, admin){
  const shape = typeof partFromItem === 'function' && partFromItem(it), canDraw = typeof PV !== 'undefined' && PV.ok;
  const pic = h('div', {class: 'pcpic'});
  if(shape && canDraw){ const img = h('img', {alt: '', hidden: true}); pic.append(img, h('span', {class: 'pctag', text: it.model && it.model.name ? '3D 파일 · ' + it.model.name : '기본 형상 · 3D 파일 없음'})); thumbSoon(img, it); }
  else if(shape) pic.append(h('p', {class: 'note'}, h('b', {text: '이 기기에서는 3D 그림을 만들 수 없습니다'}), h('span', {class: 'pcsecond', text: '제품 정보는 그대로 고칠 수 있습니다'})));
  /* 부속 GLB 그림은 3D디자인팀 작업(5e) 뒤에 나온다. 지금은 안내만 둔다 */
  else pic.append(h('p', {class: 'note'}, h('b', {text: '3D 그림 없음'}), admin ? h('span', {class: 'pcsecond', text: "'사양·3D'에서 GLB를 등록하세요"}) : null));
  const price = registeredNumber(it.price) ? h('span', null, (it.unit === 'M' ? 'm당 ' : '개당 '), h('b', {text: fmt(it.price) + '원'})) : h('b', {text: '단가 미등록'});
  const shown = areasOf(it), acc = accLinks(it).length;
  const miss = missCore(it, S.catalog);
  const kids = [pic,
    h('span', {class: 'pcsub', text: [it.brand, categoryOf(it)].filter(Boolean).join(' / ')}),
    h('span', {class: 'pcname'}, h('b', {text: it.name || '이름 없음'}), ' ', h('span', {class: 'pcsub', text: codeUnset(it.code) ? '코드 없음' : it.code}), it.sample ? h('span', {class: 'tag', text: '예시', title: '예시 값입니다.'}) : null),
    h('span', {class: 'pcsub', text: [it.spec, Number(it.dim) > 0 ? fmt(it.dim) + 'mm' : '', it.line && it.line !== '공통' ? it.line : ''].filter(Boolean).join(' · ')}),
    price,
    h('span', {class: 'pcsub', text: (shown.length ? shown.map(a => AREAS[a]).join(' · ') : '파트 미지정') + (acc ? ' · 부속 ' + acc + '개' : '')})];
  if(admin){
    kids.push(h('p', {class: 'pcmiss'}, miss.length ? [h('b', {text: '빠진 정보 ' + miss.length}), ' ' + miss.map(x => x.text).join(' · ')] : h('span', {class: 'pcsub', text: '빠진 정보 없음'})));
    kids.push(h('div', {class: 'pcacts'}, h('button', {type: 'button', class: 'btn sm', text: '사양·3D', onclick: () => catalogueSpecs(currentItem(it))}), h('button', {type: 'button', class: 'btn sm', text: '복사 등록', onclick: () => copyDialog(currentItem(it))}), delBtn(() => Store.deleteItem(it.id), null, usedBy(it))));
  } else if(!hasPrice(it)) kids.push(h('p', {class: 'pcmiss', text: '단가 확인 필요 · 견적에서 미확정'}));
  return h('article', {class: 'pcard', 'data-id': it.id}, kids);
}
/* 복사 등록 창: 코드는 비운 채 받고(겹치면 거절), 단가는 기본 끔. GLB는 참조만 함께 쓴다 */
function copyDialog(src){
  if(!S.admin) return;
  const err = h('p', {class: 'err', role: 'alert'});
  const code = h('input', {value: '', maxlength: 40, 'aria-label': '새 제품 코드'}), name = h('input', {value: (src.name || '') + ' (복사)', maxlength: 40, 'aria-label': '새 제품명'});
  const opts = {}, box = (k, label, has) => { if(!has) return null; const c = h('input', {type: 'checkbox', checked: COPY_DEFAULTS[k]}); opts[k] = c; return h('label', {class: 'check'}, c, label); };
  const body = [h('p', null, h('b', {text: [src.code, src.name].filter(Boolean).join(' ')}), ' · ' + (KEYS[src.key] || '') + (src.spec ? ' · ' + src.spec : '')),
    h('p', {class: 'note', text: "규격이 다른 새 제품을 만들 때 씁니다. 같은 제품을 다른 파트에도 쓰려면 복사하지 말고 '쓰는 파트'를 켜세요."}),
    src.sample ? h('p', {class: 'note', text: "원본이 '예시'라서 복사본도 '예시'로 시작합니다."}) : null,
    h('label', {class: 'fld'}, h('span', {text: '새 제품 코드 (필수)'}), h('span', {class: 'inp'}, code)),
    h('label', {class: 'fld'}, h('span', {text: '새 제품명'}), h('span', {class: 'inp'}, name)),
    h('b', {text: '함께 가져올 것'}),
    box('model', '3D 모델 · ' + (src.model && src.model.name || '') + ' · 같은 파일을 함께 씁니다(파일을 새로 만들지 않음)', !!(src.model || src.modelRef)),
    box('areas', '쓰는 파트', areasOf(src).length > 0),
    box('accessories', '추가 부속', accLinks(src).length > 0),
    box('rules', '제작 조건 · 사양 출처', !!(src.source || (src.constraints && Object.keys(src.constraints).length))),
    box('price', '단가 · ' + (registeredNumber(src.price) ? (src.unit === 'M' ? 'm당 ' : '개당 ') + fmt(src.price) + '원' : '미등록') + ' · 끄면 단가 확인 필요로 남아 견적에서 미확정', registeredNumber(src.price) || !!(src.pricing && src.pricing.finishPrices)),
    h('p', {class: 'note', text: '항상 가져옴: 종류 · 단위 · 모델 라인 · 규격 · 기본 치수 · 브랜드 · 모델 · 분류 · 공급 구분 · 제조사'}), err];
  let busy = false;
  openDlg('복사 등록', body, [h('button', {type: 'button', class: 'btn quiet', text: '취소', onclick: closeDlg}), h('button', {type: 'button', class: 'btn primary', text: '복사해서 등록', onclick: async () => {
    if(busy) return;
    const o = {}; Object.keys(COPY_DEFAULTS).forEach(k => { o[k] = opts[k] ? !!opts[k].checked : false; });
    const r = copyItem(src, {code: code.value, name: name.value, opts: o}, S.catalogDb && S.catalogDb.length ? S.catalogDb : S.catalog, rid('c'));
    [code, name].forEach(f => f.setAttribute('aria-invalid', 'false'));
    if(r.errors){ const f = r.errors[0].field === 'code' ? code : name; f.setAttribute('aria-invalid', 'true'); err.textContent = r.errors[0].text; f.focus(); return; }
    busy = true;
    try{ await Store.saveItem(r.item); closeDlg(); showNewItem(r.item.id); toast('등록했습니다: ' + r.item.code + ' ' + r.item.name + (r.notes.length ? ' · ' + r.notes.join(' ') : ''), '사양·3D 열기', () => catalogueSpecs((S.catalogDb || []).find(x => x.id === r.item.id) || r.item)); }
    catch(e){ err.textContent = saveError(e); }
    finally{ busy = false; }
  }})]);
}
/* 복사로 만든 제품으로 이동한다: 카드 보기면 그 카드를 가운데로 2초 테두리, 표 보기면 그 줄의 제품명 칸에 커서 */
function showNewItem(id){
  setTimeout(() => {
    const card = $('#prodCards [data-id="' + id + '"]');
    if(S.prod === 'cards' && card){ if(card.scrollIntoView) card.scrollIntoView({block: 'center'}); card.classList.add('just'); setTimeout(() => card.classList.remove('just'), 2000); return; }
    const tr = $('#prodTable tr[data-id="' + id + '"]'), f = tr && tr.querySelectorAll('input')[1];
    if(f){ f.focus(); f.select(); } else if(tr && tr.scrollIntoView) tr.scrollIntoView({block: 'center'});
  }, 400);
}
/* 지우려는 제품을 부속으로 쓰는 제품이 있으면 삭제 확인 때 알린다(지우면 그 제품 견적에 미확정이 남는다) */
function usedBy(it){
  const users = S.catalog.filter(x => x.id !== it.id && accLinks(x).some(l => l && l.ref === it.id));
  if(!users.length) return '';
  return '이 제품을 부속으로 쓰는 제품 ' + users.length + '개: ' + users.slice(0, 5).map(x => x.name || x.code).join(', ') + (users.length > 5 ? ' 외' : '') + ". 지우면 그 제품이 들어간 견적에 부속이 미확정으로 남습니다. 지우려면 '지우기'를 한 번 더 누르세요.";
}
/* 새 제품은 보고 있는 파트 탭의 파트가 켜진 채로 만든다(전체·파트 미지정 탭에서는 빈 값) */
function addCatalogItem(){
  const it = {id: rid('c'), code: 'KH-', name: '새 제품', key: 'acc', spec: '', dim: null, unit: 'EA', price: null, line: '공통', areas: AREAS[S.prodZone] ? [S.prodZone] : [], source:'',constraints:{}};
  S.prod = 'items';
  Store.saveItem(it).then(() => { setTimeout(() => { const tr = $('#prodTable tr[data-id="' + it.id + '"]'); const f = tr && tr.querySelector('input'); if(f){ f.focus(); f.select(); } }, 400); }).catch(e => toast(saveError(e)));
}
/* ───────── 자료실 ─────────
   분류(S.libCats)마다 한 구역이고, 분류 안에 폴더를 한 단계 둘 수 있다. 자료의 group은 분류를, folder는 폴더를 가리킨다.
   #library = 분류별 화면, #library/<폴더> = 폴더 안. 이미지는 작은 미리보기로 보여 주고 누르면 원본을 받아 크게 보여 준다.
   그 밖의 파일은 누르면 내려받고, PDF는 미리보기 버튼으로 창 안에서 볼 수 있다 */
const extOf = n => { const m = /\.([0-9A-Za-z]{1,5})$/.exec(String(n || '')); return m ? m[1].toUpperCase() : 'FILE'; };
const sizeText = b => b >= 1048576 ? (Math.round(b / 104857.6) / 10) + 'MB' : Math.max(1, Math.round(b / 1024)) + 'KB';
const safeFile = n => (String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 120) || 'file');
const isPic = x => x.kind !== 'file';   /* 종류가 적히지 않은 예전 자료는 모두 이미지다 */
const isPdf = x => x.kind === 'file' && (/^application\/pdf$/i.test(String(x.mime || '')) || /\.pdf$/i.test(String(x.name || '')));
const byNew = (a, b) => num(b.at) - num(a.at);
const libCat = x => { const ids = S.libCats.map(c => c.id), g = x.group || 'ref'; return ids.indexOf(g) >= 0 ? g : ids[0]; };
const libFolder = x => { const c = S.libCats.find(c => c.id === libCat(x)); return x.folder && c && c.folders.some(f => f.id === x.folder) ? x.folder : null; };
function findFolder(id){ for(const c of S.libCats){ const f = c.folders.find(x => x.id === id); if(f) return {cat: c, folder: f}; } return null; }
function setLibFolder(id){ if(S.libFolder !== id){ S.libFolder = id; S.libPick = null; } }
function openFolder(id){ setLibFolder(id); go('library'); }
function b64Bytes(b){ const bin = atob(b), a = new Uint8Array(bin.length); for(let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
function renderLibrary(){
  const admin = S.admin, cats = S.libCats, open = S.libFolder ? findFolder(S.libFolder) : null;
  $('#libBar').hidden = !admin; $('#libAdd').hidden = !admin || !!open;
  /* 올릴 곳: 분류, 또는 분류 안의 폴더. 폴더 안에 들어와 있으면 그 폴더가 골라진다 */
  const sel = $('#libGroup'), prev = sel.value; sel.textContent = '';
  cats.forEach(c => { sel.append(h('option', {value: c.id, text: c.name})); c.folders.forEach(f => sel.append(h('option', {value: c.id + '/' + f.id, text: c.name + ' / ' + f.name}))); });
  const vals = Array.from(sel.options).map(o => o.value), root = prev.split('/')[0];
  sel.value = S.libPick && vals.indexOf(S.libPick) >= 0 ? S.libPick : (open ? open.cat.id + '/' + open.folder.id : (vals.indexOf(root) >= 0 ? root : vals[0]));
  $('#libNote').textContent = admin ? '사진, 도면, PDF 같은 파일을 올려 두면 ' + (Site.on ? '로그인한 사람' : '같은 링크로 들어온 사람') + ' 모두가 봅니다. 사진은 긴 변 1,280px 안팎으로 줄여 저장하고, 그 밖의 파일은 1개에 10MB까지 올릴 수 있습니다. 분류와 폴더 이름은 눌러서 바꿀 수 있습니다.' : '자료는 관리자만 올리거나 지울 수 있습니다. 이미지는 누르면 크게 보이고, 파일은 누르면 내려받습니다.';
  const host = $('#libSecs'); host.textContent = '';
  if(open) host.append(folderView(open, admin)); else cats.forEach(c => host.append(catSection(c, admin)));
}
/* 눌러서 바로 고치는 이름 칸(분류, 폴더) */
function nameInput(value, label, save){
  return h('input', {type: 'text', maxlength: 30, 'aria-label': label, value,
    onkeydown: e => { if(e.key === 'Enter') e.target.blur(); else if(e.key === 'Escape'){ e.stopPropagation(); e.target.value = value; e.target.blur(); } },
    onchange: e => save(e.target)});
}
function catSection(c, admin){
  const all = S.library.filter(x => libCat(x) === c.id), loose = all.filter(x => !libFolder(x)).sort(byNew);
  const grid = h('div', {class: 'gridimg'});
  c.folders.forEach(f => grid.append(folderTile(c, f, all.filter(x => libFolder(x) === f.id), admin)));
  loose.forEach(x => grid.append(libTile(x, admin)));
  if(!c.folders.length && !loose.length) grid.append(h('p', {class: 'note', text: '아직 올린 자료가 없습니다.'}));
  const what = [c.folders.length ? '폴더 ' + c.folders.length + '개' : '', all.length ? '자료 ' + all.length + '개' : ''].filter(Boolean).join(', ');
  const del = !admin || cats1() ? null : (what
    ? h('button', {type: 'button', class: 'btn sm quiet', text: '삭제', onclick: () => askDelete('분류 삭제', '"' + c.name + '" 분류와 그 안의 ' + what + '를 지웁니다. 지운 자료는 되살릴 수 없습니다.', step => removeCat(c.id, step), '"' + c.name + '" 분류를 지웠습니다.')})
    : delBtn(() => removeCat(c.id).then(() => toast('"' + c.name + '" 분류를 지웠습니다.'))));
  return h('div', {class: 'libsec', 'data-cat': c.id},
    h('div', {class: 'libhead'}, h('h2', null, admin ? nameInput(c.name, '분류 이름', el => renameCat(c.id, el)) : c.name), del),
    admin ? h('div', {class: 'libtools'}, h('button', {type: 'button', class: 'btn sm', text: '폴더 추가', onclick: () => addFolder(c.id)})) : null, grid);
}
const cats1 = () => S.libCats.length <= 1;   /* 분류가 하나뿐이면 지울 수 없다 */
function folderDel(c, f, rows){
  return rows.length
    ? h('button', {type: 'button', class: 'btn sm quiet', text: '삭제', onclick: () => askDelete('폴더 삭제', '"' + f.name + '" 폴더와 그 안의 자료 ' + rows.length + '개를 지웁니다. 지운 자료는 되살릴 수 없습니다.', step => removeFolder(c.id, f.id, step), '"' + f.name + '" 폴더를 지웠습니다.')})
    : delBtn(() => removeFolder(c.id, f.id).then(() => toast('"' + f.name + '" 폴더를 지웠습니다.')));
}
function folderTile(c, f, rows, admin){
  const cover = rows.filter(isPic).sort(byNew).map(x => safeImg(x.thumb) || safeImg(x.dataUrl)).find(Boolean);
  const face = h('button', {type: 'button', class: 'foldcard' + (cover ? ' has-img' : ''), title: f.name + ' 폴더 열기', 'aria-label': f.name + ' 폴더, 자료 ' + rows.length + '개', onclick: () => openFolder(f.id)},
    h('span', {class: 'ear'}), h('span', {class: 'body'}, cover ? h('img', {src: cover, alt: ''}) : null, h('em', {text: rows.length ? '자료 ' + fmt(rows.length) + '개' : '빈 폴더'})));
  return h('figure', {'data-folder': f.id}, face, h('figcaption', null, admin ? nameInput(f.name, '폴더 이름', el => renameFolder(c.id, f.id, el)) : h('span', {text: f.name, title: f.name}), admin ? folderDel(c, f, rows) : null));
}
function folderView(o, admin){
  const c = o.cat, f = o.folder, rows = S.library.filter(x => libCat(x) === c.id && libFolder(x) === f.id).sort(byNew), grid = h('div', {class: 'gridimg'});
  if(rows.length) rows.forEach(x => grid.append(libTile(x, admin)));
  else grid.append(h('p', {class: 'note', text: admin ? '이 폴더는 비어 있습니다. 위의 자료 올리기를 누르면 이 폴더에 올라갑니다.' : '이 폴더는 비어 있습니다.'}));
  return h('div', {class: 'libsec', 'data-cat': c.id, 'data-open': f.id},
    h('a', {class: 'crumb', href: '#library', text: '← 자료실 · ' + c.name}),
    h('div', {class: 'libhead'}, h('h2', null, admin ? nameInput(f.name, '폴더 이름', el => renameFolder(c.id, f.id, el)) : f.name), admin ? folderDel(c, f, rows) : null), grid);
}
function libTile(x, admin){
  const title = String(x.title || x.name || '이름 없음');
  const face = isPic(x)
    ? h('img', {src: safeImg(x.thumb) || safeImg(x.dataUrl) || null, alt: title, style: 'cursor:zoom-in', onclick: () => openLib(x)})
    : h('button', {type: 'button', class: 'filecard', title: String(x.name || title) + ' 내려받기', onclick: () => openLib(x)}, h('b', {text: extOf(x.name)}), h('span', {text: sizeText(num(x.size))}));
  return h('figure', {'data-id': x.id}, face, h('figcaption', null, h('span', {text: title, title}),
    isPdf(x) ? h('button', {type: 'button', class: 'btn sm quiet', text: '미리보기', onclick: () => previewPdf(x)}) : null, admin ? delBtn(() => Store.deleteLib(x)) : null));
}
/* 안에 자료가 있는 분류·폴더를 지울 때: 무엇이 함께 지워지는지 보여 주고 한 번 더 확인받는다 */
function askDelete(title, text, run, done){
  const err = h('p', {class: 'err', role: 'alert', hidden: true});
  const ok = h('button', {type: 'button', class: 'btn danger', text: '지우기', onclick: async () => {
    ok.disabled = true; err.hidden = true;
    try{ await run((i, n) => { ok.textContent = '지우는 중 ' + i + '/' + n; }); closeDlg(); toast(done); }
    catch(e){ ok.disabled = false; ok.textContent = '지우기'; err.textContent = saveError(e); err.hidden = false; }
  }});
  openDlg(title, [h('p', {text}), err], [h('button', {type: 'button', class: 'btn quiet', text: '취소', onclick: closeDlg}), ok]);
}
async function dropRows(rows, step){ for(let i = 0; i < rows.length; i++){ if(step) step(i + 1, rows.length); await Store.deleteLib(rows[i]); } }
async function removeCat(id, step){
  if(cats1()) throw {code: 'permission-denied'};
  await dropRows(S.library.filter(x => libCat(x) === id), step);
  await Store.saveCats(S.libCats.filter(c => c.id !== id));
}
async function removeFolder(catId, id, step){
  await dropRows(S.library.filter(x => libCat(x) === catId && libFolder(x) === id), step);
  await Store.saveCats(S.libCats.map(c => c.id === catId ? Object.assign({}, c, {folders: c.folders.filter(f => f.id !== id)}) : c));
  if(S.libFolder === id){ setLibFolder(null); if(S.view === 'library') go('library'); }
}
function renameCat(id, el){
  const cur = S.libCats.find(c => c.id === id), name = el.value.trim().slice(0, 30); if(!cur) return;
  if(!name){ el.value = cur.name; return; }
  if(name === cur.name){ el.value = name; return; }
  Store.saveCats(S.libCats.map(c => c.id === id ? Object.assign({}, c, {name}) : c)).then(() => toast('분류 이름을 바꿨습니다: ' + name)).catch(e => { el.value = cur.name; toast(saveError(e)); });
}
function renameFolder(catId, id, el){
  const o = findFolder(id), name = el.value.trim().slice(0, 30); if(!o) return;
  if(!name){ el.value = o.folder.name; return; }
  if(name === o.folder.name){ el.value = name; return; }
  Store.saveCats(S.libCats.map(c => c.id === catId ? Object.assign({}, c, {folders: c.folders.map(f => f.id === id ? {id, name} : f)}) : c)).then(() => toast('폴더 이름을 바꿨습니다: ' + name)).catch(e => { el.value = o.folder.name; toast(saveError(e)); });
}
function focusName(sel){ setTimeout(() => { const f = $(sel); if(f){ f.scrollIntoView({block: 'center'}); f.focus(); f.select(); } }, 400); }
function addCat(){
  if(S.libCats.length >= 12){ toast('분류는 12개까지 만들 수 있습니다.'); return; }
  const c = {id: rid('g'), name: '새 분류', folders: []};
  Store.saveCats(S.libCats.concat([c])).then(() => focusName('#libSecs .libsec[data-cat="' + c.id + '"] h2 input')).catch(e => toast(saveError(e)));
}
function addFolder(catId){
  const cat = S.libCats.find(c => c.id === catId); if(!cat) return;
  if(cat.folders.length >= 60){ toast('폴더는 분류마다 60개까지 만들 수 있습니다.'); return; }
  const f = {id: rid('f'), name: '새 폴더'};
  Store.saveCats(S.libCats.map(c => c.id === catId ? Object.assign({}, c, {folders: c.folders.concat([f])}) : c)).then(() => focusName('#libSecs figure[data-folder="' + f.id + '"] input')).catch(e => toast(saveError(e)));
}
async function saveLibFile(x, blob){
  const name = safeFile(x.name || x.title);
  if(Store.dl){ await Store.dl.save({filename: name, data: blob}); toast(name + ' 파일을 내려받았습니다.'); }
  else { const u = URL.createObjectURL(blob), link = h('a', {href: u, class: 'btn primary', text: name + ' 내려받기'}); link.download = name; openDlg(String(x.title || name), [h('p', {class: 'note', text: '아래 버튼을 눌러 내려받으세요.'}), link]); }
}
async function openLib(x){
  const title = String(x.title || x.name || '자료');
  if(isPic(x)){
    if(safeImg(x.dataUrl)){ bigImage(x.dataUrl, title); return; }
    const img = h('img', {class: 'bigimg', src: safeImg(x.thumb) || null, alt: title}), note = h('p', {class: 'note', text: '원본을 불러오는 중입니다.'});
    openDlg(title, [img, note]);
    try{ const u = safeImg('data:' + (/^image\/(png|jpeg|webp)$/.test(x.mime) ? x.mime : 'image/jpeg') + ';base64,' + await Store.libData(x)); if(!u) throw {code: 'not-found'}; img.src = u; note.hidden = true; }
    catch(e){ note.textContent = '원본을 불러오지 못했습니다. 잠시 뒤 다시 시도하세요.'; }
    return;
  }
  toast('파일을 받아 오는 중입니다.');
  try{ await saveLibFile(x, new Blob([b64Bytes(await Store.libData(x))], {type: String(x.mime || 'application/octet-stream')})); }
  catch(e){ if(!e || e.code !== 'declined') toast('파일을 내려받지 못했습니다. 잠시 뒤 다시 시도하세요.'); }
}
/* PDF 미리보기: 내려받지 않고 창 안에서 쪽을 넘겨 본다. 그리는 도구(pdf.js)는 처음 쓸 때만 불러오고,
   화면에 가까운 쪽만 그렸다가 멀어지면 비워 메모리를 아낀다 */
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
let pdfjs = null;
async function loadPdfjs(){
  if(!pdfjs){ const lib = await import(PDFJS + 'legacy/build/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = PDFJS + 'legacy/build/pdf.worker.min.mjs'; pdfjs = lib; }
  return pdfjs;
}
async function previewPdf(x){
  const title = String(x.title || x.name || '자료'), info = h('p', {class: 'note', text: '자료를 받아 오는 중입니다.'}), box = h('div', {class: 'pdfview'});
  let dead = false, doc = null, blob = null, io = null;
  const dl = h('button', {type: 'button', class: 'btn', text: '내려받기', disabled: true, onclick: () => { if(blob) saveLibFile(x, blob).catch(() => toast('파일을 내려받지 못했습니다. 잠시 뒤 다시 시도하세요.')); }});
  openDlg(title, [info, box], [dl], 'wide');
  $('#veil')._bye = () => { dead = true; if(io) io.disconnect(); if(doc){ try{ doc.destroy(); }catch(e){} } };
  try{
    const bytes = b64Bytes(await Store.libData(x)); if(dead) return;
    blob = new Blob([bytes], {type: 'application/pdf'}); dl.disabled = false; info.textContent = '미리보기를 만드는 중입니다.';
    const lib = await loadPdfjs(); if(dead) return;
    doc = await lib.getDocument({data: bytes, isEvalSupported: false, cMapUrl: PDFJS + 'cmaps/', cMapPacked: true, standardFontDataUrl: PDFJS + 'standard_fonts/'}).promise;
    if(dead){ doc.destroy(); return; }
    const total = doc.numPages, shown = Math.min(total, 200), dpr = Math.min(window.devicePixelRatio || 1, 2), slots = []; let busy = false;
    info.textContent = '전체 ' + total + '쪽' + (shown < total ? ' 가운데 앞 ' + shown + '쪽을 보여 줍니다. 나머지는 내려받아 보세요.' : '');
    const first = await doc.getPage(1), v1 = first.getViewport({scale: 1});
    for(let i = 1; i <= shown; i++){ const cv = h('canvas', {'aria-label': i + '쪽'}), el = h('div', {class: 'pg', 'data-page': i, style: 'aspect-ratio:' + v1.width + '/' + v1.height}, cv); cv.width = cv.height = 0; box.append(el); slots.push({i, el, cv, want: i <= 2, done: false}); }
    const pump = async () => {
      if(busy || dead) return;
      const s = slots.find(q => q.want && !q.done);
      if(!s){ slots.forEach(q => { if(!q.want && q.done){ q.cv.width = q.cv.height = 0; q.done = false; } }); return; }
      busy = true;
      try{
        const page = s.i === 1 ? first : await doc.getPage(s.i), base = page.getViewport({scale: 1}), w = Math.max(200, s.el.clientWidth || 900), vp = page.getViewport({scale: w / base.width * dpr});
        s.el.style.aspectRatio = base.width + '/' + base.height; s.cv.width = Math.round(vp.width); s.cv.height = Math.round(vp.height);
        await page.render({canvasContext: s.cv.getContext('2d'), viewport: vp}).promise; s.done = true;
      }catch(e){ s.done = true; }
      busy = false; if(!dead) pump();
    };
    if(window.IntersectionObserver){
      io = new IntersectionObserver(es => { es.forEach(e => { const s = slots[Number(e.target.dataset.page) - 1]; if(s) s.want = e.isIntersecting; }); pump(); }, {root: box.closest('.body'), rootMargin: '700px 0px'});
      slots.forEach(s => io.observe(s.el));
    } else slots.forEach(s => { s.want = s.i <= 30; });
    pump();
  }catch(e){ if(!dead) info.textContent = blob ? '미리보기를 만들지 못했습니다. 내려받기를 눌러 파일로 열어 주세요.' : '자료를 받아 오지 못했습니다. 잠시 뒤 다시 시도하세요.'; }
}
let uploading = false;
async function uploadLibrary(files){
  if(uploading) return; uploading = true;
  const where = String($('#libGroup').value || S.libCats[0].id).split('/'), group = where[0], folder = where[1] || null, btn = $('#libUp'), input = $('#libFile'), label = btn.textContent; let ok = 0, big = 0, bad = 0, last = null;
  btn.setAttribute('aria-disabled', 'true'); input.disabled = true;
  for(let k = 0; k < files.length; k++){
    const f = files[k], head = '올리는 중' + (files.length > 1 ? ' ' + (k + 1) + '/' + files.length : ''), step = (i, n) => { btn.textContent = head + ' ' + Math.round(i / n * 100) + '%'; };
    btn.textContent = head;
    try{
      const row = {id: rid('l'), title: f.name.replace(/\.[^.]+$/, '').slice(0, 60) || '이름 없음', name: f.name.slice(0, 120), group, at: Date.now()};
      if(folder) row.folder = folder;
      if(/^image\/(png|jpeg|webp)$/.test(f.type)){
        const u = await fileToDataUrl(f, 1280, 230000), thumb = await fileToDataUrl(f, 360, 30000), b = u.split(',')[1];
        await Store.saveLib(Object.assign(row, {kind: 'image', mime: 'image/jpeg', size: Math.round(b.length * .75), thumb}), b, step);
      } else {
        if(f.size > LIB_MAX){ big++; continue; }
        if(!f.size) throw new Error('unreadable');
        await Store.saveLib(Object.assign(row, {kind: 'file', mime: String(f.type || 'application/octet-stream').slice(0, 100), size: f.size}), await fileToBase64(f), step);
      }
      ok++;
    }catch(e){ bad++; last = e; }
  }
  btn.textContent = label; btn.removeAttribute('aria-disabled'); input.disabled = false; uploading = false;
  const full = last && (last.code === 'resource-exhausted' || last.code === 'quota_exceeded' || last.code === 'permission-denied');
  toast((ok ? ok + '개를 올렸습니다.' : '올린 자료가 없습니다.') + (big ? ' ' + big + '개는 10MB를 넘어 올리지 못했습니다.' : '') + (bad ? ' ' + bad + '개는 ' + (full ? '저장하지 못했습니다. ' + saveError(last) : '읽을 수 없거나 저장하지 못했습니다.') : ''));
}

/* ───────── 시작 ───────── */
function wire(){
  $$('#segSeg button').forEach(b => b.addEventListener('click', () => openList(S.pcat, b.dataset.seg)));
  $('#btnNew').addEventListener('click', () => openInfo('new'));
  $('#pOpen').addEventListener('click', () => { const p = pickProject(); if(p) openProject(p); });
  $('#pDel').addEventListener('click', () => { $('#pConfirm').hidden = false; $('#pDelYes').focus(); });
  $('#pDelNo').addEventListener('click', () => { $('#pConfirm').hidden = true; });
  $('#pDelYes').addEventListener('click', async () => {
    const p = pickProject(); if(!p || p.example) return;
    try{ await Store.deleteProject(p); if(S.cur && S.cur.id === p.id){ S.cur = null; S.dirty = false; } S.pSel = null; toast('프로젝트를 휴지통으로 옮겼습니다.'); renderProjects(); }catch(e){ toast(saveError(e)); }
  });
  $$('#palTabs button').forEach(b => b.addEventListener('click', () => { S.ptab = b.dataset.ptab; renderPal(); }));
  $$('#modeSeg button').forEach(b => b.addEventListener('click', () => setStage(b.dataset.mode)));
  $$('#resultTabs [data-stage]').forEach(b => b.addEventListener('click', () => { if(!b.disabled) setStage(b.dataset.stage); }));
  $('#btnCapture').addEventListener('click', sendToRender); $('#roomReset').addEventListener('click', resetRoom);
  window.KS.setStage = m => !!(S.cur && inWork() && setStage(m));   /* 결과 조각(c_studio.js·c_video.js)이 무대를 바꿀 때 쓴다 */
  $('#plugAdd').addEventListener('click', plugAdd);
  /* 3D와 2D 도면 사이: 같은 화면 안에서 무대만 바꾼다(주소·메뉴는 그대로). 2D에서는 직전 3D 무대(3D 작업/렌더링)로 돌아간다 */
  $('#btnSwap').addEventListener('click', () => setStage(S.stage === 'elev' || S.stage === 'plan' ? (S.stage3 || 'design') : 'elev'));
  $$('#camBar [data-cam]').forEach(b => b.addEventListener('click', () => V.setCam(b.dataset.cam)));
  $('#camSave').addEventListener('click', () => { const c = S.cur.render.cams; if(c.length >= 4){ toast('시점은 4개까지 저장됩니다. 필요 없는 시점을 지운 뒤 저장하세요.'); return; } c.push(V.getCam()); noteEdit(); renderBar(); toast('시점 ' + c.length + '번을 저장했습니다.'); });
  $('#btnInfo').addEventListener('click', () => openInfo('edit'));
  dwgInit();
  termsWire();
  dimWire($('#rmW'), () => roomDim('w')); dimWire($('#rmD'), () => roomDim('d')); dimWire($('#rmH'), () => roomDim('h'));
  if(window.ResizeObserver){ let q = false; new ResizeObserver(() => { if(q) return; q = true; requestAnimationFrame(() => { q = false; if(S.cur && inWork() && (S.stage === 'elev'||S.stage==='plan')) redrawFlat(); }); }).observe($('#elev')); }
  $('#btnSave').addEventListener('click', saveCurrent);
  $('#openQuote').addEventListener('click', openQuote);
  $('#btnPrintQuote').addEventListener('click', printQuote);
  $('#btnCsv').addEventListener('click', saveCsv); $('#btnCopy').addEventListener('click', copyEst); $('#btnPng').addEventListener('click', savePng);
  $('#kelvin').addEventListener('input', e => { S.cur.render.kelvin = clamp(num(e.target.value,3000),3000,6500); $('#kVal').textContent = S.cur.render.kelvin + 'K'; noteEdit(); V.applyLight(); });
  $('#bright').addEventListener('input', e => { S.cur.render.bright = num(e.target.value, 100); $('#bVal').textContent = S.cur.render.bright + '%'; noteEdit(); V.applyLight(); });
  $('#edges').addEventListener('change', e => { S.cur.render.edges = e.target.checked; noteEdit(); V.rebuild(); });
  $$('#prodSeg button').forEach(b => b.addEventListener('click', () => { S.prod = b.dataset.prod; LS.set('klant.prodView', S.prod); renderProducts(); }));
  $('#btnAddItem').addEventListener('click', addCatalogItem);
  $('#libFile').addEventListener('change', e => { const fs = Array.from(e.target.files || []); e.target.value = ''; if(fs.length) uploadLibrary(fs); });
  $('#btnAddCat').addEventListener('click', addCat);
  $('#libGroup').addEventListener('change', e => { S.libPick = e.target.value; });
  document.addEventListener('keydown', e => {
    if($('.vs-lock')) return;   /* Video 녹화 중에는 Esc·Delete를 포함해 어떤 키도 장면·선택을 바꾸지 않는다 */
    if(e.key === 'Escape'){ if(ELEV.drag){ELEV.drag=null;renderElev();e.preventDefault();return;} if(!$('#veil').hidden){ closeDlg(); return; } if(inWork() && (S.sel || S.bay != null)) select(null, null); return; }
    const tag = (e.target && e.target.tagName) || ''; if(/INPUT|TEXTAREA|SELECT/.test(tag) || !$('#veil').hidden) return;
    if(e.key === 'Delete' && inWork() && S.sel){ e.preventDefault(); removePart(S.sel); }
  });
  window.addEventListener('pointermove', elevMove); window.addEventListener('pointerup', elevUp); window.addEventListener('pointercancel', elevUp);
  window.addEventListener('hashchange', showHash);
  workflowWire();
}
function onMode(){
  const c = $('#chipStore'); c.textContent = Store.mode === 'account' ? 'Storage · My account' : 'Storage · This browser (temporary)';
  $('#chipRole').hidden = !(S.admin && Store.mode === 'account');
  applyRole();
  $('#pAdminAll').hidden=!(S.admin&&Store.mode==='account');
  if(S.admin && S.view !== 'plugin' && parseRoute(location.hash).v === 'plugin') show('plugin');   /* 주소가 #plugin 인데 역할을 알기 전에 다른 화면으로 갔던 경우 */
  if(S.view === 'products') renderProducts(); if(S.view === 'library') renderLibrary(); if(S.view === 'projects') renderProjects(); if(S.view === 'hub') renderHub();
}
const PROD_PRESS = {on: false, later: false};
function prodPressWire(doc){
  doc.addEventListener('pointerdown', e => { PROD_PRESS.on = ['#prodTable', '#prodCards'].some(s => { const n = $(s); return n && n.contains(e.target); }); }, true);
  const up = () => { if(!PROD_PRESS.on) return; PROD_PRESS.on = false; if(PROD_PRESS.later){ PROD_PRESS.later = false; setTimeout(onCatalog, 0); } };
  doc.addEventListener('pointerup', up, true); doc.addEventListener('pointercancel', up, true);
}
function onCatalog(){
  useCatalog();
  if(inWork() && S.cur){ if(!(S.editing && $('#palBody').contains(document.activeElement))) renderPal(); else renderCodeEntry(); renderEst(); renderInspector(); }
  /* 표·카드·찾기 줄에 포커스가 있으면 다시 그리지 않는다('삭제'를 한 번 누른 상태, 입력 중인 칸을 지키기 위해) */
  /* 표·카드를 누르고 있는 중이면 손을 뗀 뒤(클릭이 처리된 뒤)로 미룬다. 칸에 입력하고 바로 행 버튼을 누르면 blur→저장→다시 그리기로 버튼이 바뀌어 첫 클릭이 사라졌다 */
  if(S.view === 'products' && PROD_PRESS.on){ PROD_PRESS.later = true; }
  else if(S.view === 'products' && !['#prodTable', '#prodCards', '#prodFind'].some(s => { const n = $(s); return n && n.contains(document.activeElement); })) renderProducts();
  if(S.view === 'projects') renderProjects();
}
function start(data){
  useCatalog(); S.example = makeExample();
  const ok3d = initMain(); initPV();
  V.onPick = select; V.onDrag = (part, state) => { syncForm(part); $('#nowCap').textContent = describe(part) + (part.type === 'cabinet' ? '' : ' · ' + finName(part)); const gl = $('#gl'); if(gl) gl.style.cursor = state && !state.valid && overlapBlocked(S.cur, partById(part.id)) ? 'not-allowed' : ''; };
  V.onInvalidMove = issues => overlapDropNote(S.cur, partById(S.sel), issues && issues[0] && issues[0].message); V.onDrop = () => changed();V.onAssets=()=>{if(S.cur&&inWork()){renderInspector();}};
  wire(); prodPressWire(document);
  Store.hooks = {
    mode: onMode, catalog: onCatalog, caps: () => { $('#btnCsv').hidden = !Store.dl; },
    projects: () => { if(inWork()&&S.cur&&S.cur.example&&!S.dirty){const id=LS.get('klant.lastProject.'+Store.ownerKey(),null),p=S.projects.find(x=>x.id===id)||S.projects.slice().sort((a,b)=>num(b.updatedAt)-num(a.updatedAt))[0];if(p){setCur(p);renderDesign();}} if(S.view === 'projects') renderProjects(); if(S.view === 'hub') renderHub(); },
    library: () => { const ae = document.activeElement; if(S.view === 'library' && !(ae && ae.tagName === 'INPUT' && $('#libSecs').contains(ae))) renderLibrary(); },   /* 분류 이름을 고치는 중에는 다시 그리지 않는다 */
    plugins: () => { const ae = document.activeElement; if(S.view === 'plugin' && !PLUG.wait && !(ae && /^(INPUT|SELECT)$/.test(ae.tagName) && $('#plugList').contains(ae))) renderPlug(); },   /* 고치는 중에는 다시 그리지 않는다 */
    slow: () => toast('저장한 프로젝트를 아직 불러오지 못했습니다. 연결을 기다리고 있습니다.'),
    fail: () => { toast('저장소에 연결하지 못했습니다. 잠시 뒤 다시 열어 주세요.'); if(Site.on) Site.recheck(); }
  };
  $('#btnCsv').hidden = true;
  if(ok3d){ try{ S.cur = tidy(S.example); V.mode = 'design'; V.load(); S.example.thumb = V.snap(960, 600, {cam: 'front', mode: 'render', q: .82}); }catch(e){} S.cur = null; }
  if(data && data.cur && data.cur.parts){ setCur(data.cur); S.dirty = !!data.dirty; }
  if(data && data.view) show(data.view); else showHash();
  Store.init();
  try{ if(window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(() => ({cur: S.cur, dirty: S.dirty, view: S.view})); }catch(e){}
}
try{
  const hot = window.claude && window.claude.hot;
  if(hot && typeof hot.ready === 'function') hot.ready(start); else start((hot && hot.data) || {});
}catch(e){ start({}); }
})();

