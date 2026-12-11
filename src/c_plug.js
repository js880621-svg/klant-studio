/* ───────── Plug-in: 이 사이트를 만들며 쓴 프로그램·플러그인 (관리자만) ─────────
   목록의 항목을 누르면 홈페이지의 어느 부분에 썼는지 보이고, 고치면 바로 저장된다.
   기본 목록(PLUG_BASE)은 사이트를 고칠 때 함께 갱신한다. 관리자가 고친 목록은 서버의 plugins/list 에 따로 저장하고,
   기본 목록에 새로 생긴 항목은 저장된 목록에 없을 때(지운 적도 없을 때) 뒤에 덧붙여 보여 준다. */
const PLUG_KIND = [['site', '사이트 안에서 도는 것'], ['build', '만들 때 쓴 것']];
const PLUG_GO = [['', '가는 곳 없음'], ['#design', 'Design'], ['#render', 'Design · 3D'], ['#products', 'Products'], ['#library', 'Library'], ['#accounts', 'Accounts'], ['#plugin', 'Plug-in']];
const PLUG_BASE = [
  {id: 'firebase', kind: 'site', name: 'Firebase (Authentication · Firestore)', what: '로그인과 저장을 맡는 Google 서비스. 무료 요금제 안에서 씁니다.', uses: [
    {where: '로그인', note: '아이디·비밀번호 로그인, 작업자와 관리자 역할 구분', go: ''},
    {where: 'Accounts', note: '계정 만들기, 역할 바꾸기, 사용 중지, 삭제', go: '#accounts'},
    {where: 'Design', note: '프로젝트와 도면 그림을 계정마다 따로 저장', go: '#design'},
    {where: 'Products · Library', note: '품목·단가와 자료실 파일 저장(작업자는 보기만)', go: '#products'},
    {where: 'Plug-in', note: '이 목록 저장(관리자만 읽고 씀)', go: '#plugin'}]},
  {id: 'pages', kind: 'site', name: 'GitHub Pages · GitHub Actions', what: '사이트를 인터넷에 올려 두는 곳. 원본을 고쳐 올리면 한 파일로 자동으로 묶습니다.', uses: [
    {where: '사이트 전체', note: 'js880621-svg.github.io/klant-studio 주소로 열림', go: ''},
    {where: '올리기', note: 'src 폴더를 고쳐 올리면 자동 시험을 거친 뒤 index.html을 다시 만들어 게시함', go: ''}]},
  {id: 'three', kind: 'site', name: 'three.js 0.147', what: '브라우저에서 3D를 그리는 라이브러리', uses: [
    {where: 'Design · 3D · 렌더링', note: '3D 보기와 렌더링 보기(조명, 재질, 그림자, PNG 저장)', go: '#render'},
    {where: 'Design · 3D · 벽체', note: '벽체 파일의 벽 세우기, 카메라 쪽 벽 숨기기', go: '#render'},
    {where: 'Design · 3D · 부품 모델', note: '등록한 부품 3D 모델(GLB 파일) 읽기. 읽는 도구(GLTFLoader)는 사이트에 함께 올려 둠', go: '#render'},
    {where: 'Design', note: '왼쪽 부품 미리보기와 프로젝트 썸네일', go: '#design'}]},
  {id: 'pdfjs', kind: 'site', name: 'pdf.js 4.10', what: 'PDF를 읽는 라이브러리', uses: [
    {where: 'Design · 도면 칸', note: '평면도·입면도 PDF를 그림으로 바꾸고 치수 글자 읽기', go: '#design'},
    {where: 'Library', note: '자료실 PDF 미리보기', go: '#library'}]},
  {id: 'tesseract', kind: 'site', name: 'Tesseract.js 7', what: '그림 속 글자를 읽는 라이브러리(OCR)', uses: [
    {where: 'Design · 도면 칸', note: '글자가 그림으로 된 도면에서 치수 숫자 읽기. 필요할 때만 불러옴', go: '#design'}]},
  {id: 'jsdelivr', kind: 'site', name: 'jsDelivr', what: '라이브러리를 내려받는 곳(CDN)', uses: [
    {where: '사이트 전체', note: 'three.js, pdf.js, Tesseract.js를 여기서 불러옴', go: ''}]},
  {id: 'claude', kind: 'build', name: 'Claude', what: '사이트를 처음 만들고 로그인, 도면·벽체, Plug-in 쪽을 맡은 AI', uses: [
    {where: '사이트 전체', note: '첫 화면 설계와 코드, 로그인과 역할, 자동 시험, GitHub에 올리기', go: ''},
    {where: 'Design · 벽체 탭', note: '평면도·입면도에서 벽과 문 자리를 읽어 벽체 파일 만들기', go: '#design'},
    {where: 'Plug-in', note: '이 화면', go: '#plugin'}]},
  {id: 'gpt', kind: 'build', name: 'GPT/Codex', what: '부품 설계, 견적, 저장 이력 쪽을 고친 AI. 쓴 도구는 저장소의 docs/GPT_TOOLKIT.md에 적혀 있습니다.', uses: [
    {where: 'Design', note: '카탈로그·무대·속성 배치, 부품 연결과 제작 조건 확인, 실행 취소, 저장 이력과 휴지통', go: '#design'},
    {where: 'Design · 견적', note: '견적 소계 표시, 견적 인쇄·PDF 저장, 고객 제안', go: '#design'},
    {where: 'Design · 도면 칸', note: '도면과 벽체를 검토한 뒤 반영하는 창', go: '#design'},
    {where: 'Design · 3D', note: '부품 3D 모델(GLB) 읽기', go: '#render'},
    {where: '올리기', note: '자동 시험(node --test)과 GitHub Actions 검증', go: ''}]},
  {id: 'superpowers', kind: 'build', name: 'Superpowers (Claude 플러그인)', what: '설계 문서, 구현 계획, 시험 먼저 순서로 일하게 하는 플러그인', uses: [
    {where: 'Design · 도면 칸', note: '실행 버튼, 벽체 탭, 입면도 여러 장', go: '#design'},
    {where: 'Design · 무대', note: '평면·입면 버튼', go: '#design'},
    {where: 'Design · 3D', note: '벽체 세우기', go: '#render'},
    {where: 'Plug-in', note: '이 화면', go: '#plugin'}]},
  {id: 'webdesign', kind: 'build', name: 'website-design (Claude 플러그인)', what: '디자인 방향을 정해 DESIGN.md로 적는 플러그인', uses: [
    {where: '사이트 전체', note: '블랙&화이트, 한 가지 서체, 굵은 숫자라는 디자인 기준', go: ''}]},
  {id: 'frontend', kind: 'build', name: 'frontend-design (Claude 스킬)', what: '화면 디자인 원칙', uses: [
    {where: '사이트 전체', note: '화면 배치, 글자 크기, 버튼 모양', go: ''}]},
  {id: 'playwright', kind: 'build', name: 'Playwright', what: '브라우저를 자동으로 조작해 시험하는 도구', uses: [
    {where: '사이트 전체', note: '올리기 전에 로그인, 설계, 도면, 벽체, 자료실 흐름을 자동으로 확인', go: ''}]},
  {id: 'blender', kind: 'build', name: 'Blender 5.3', what: '3D 프로그램', uses: [
    {where: 'Design · 벽체 탭', note: '도면에서 읽은 벽체 자료로 PC에서 벽체를 3D로 지음. 같은 자료 파일을 벽체 탭에 넣음', go: '#design'}]},
  {id: 'pymupdf', kind: 'build', name: 'PyMuPDF', what: 'PDF 안의 선과 글자 좌표를 읽는 도구', uses: [
    {where: 'Design · 벽체 탭', note: '평면도에서 벽과 문 자리 좌표를 재서 벽체 파일을 만들 때', go: '#design'}]},
  {id: 'browser', kind: 'build', name: 'Claude 내장 브라우저', what: 'Claude가 쓰는 브라우저', uses: [
    {where: 'Firebase 설정', note: '로그인 방식 켜기와 저장 규칙 게시', go: ''},
    {where: '올린 뒤 확인', note: '사이트에 올라간 파일이 시험한 것과 같은지 확인', go: ''}]}
];
const PLUG = {src: undefined, items: null, removed: [], open: null, edit: null, timer: 0, wait: false};
function plugClean(x){
  if(!x || typeof x !== 'object') return null;
  const s = (v, n) => String(v == null ? '' : v).slice(0, n), go = PLUG_GO.map(g => g[0]);
  return {id: s(x.id, 40) || rid('g'), kind: x.kind === 'site' ? 'site' : 'build', name: s(x.name, 60), what: s(x.what, 160),
    uses: (Array.isArray(x.uses) ? x.uses : []).slice(0, 20).map(u => ({where: s(u && u.where, 60), note: s(u && u.note, 200), go: go.indexOf(u && u.go) >= 0 ? u.go : ''}))};
}
/* 저장된 목록에 기본 목록의 새 항목을 덧붙인다 */
function plugLoad(){
  const db = S.plugDb, items = db && Array.isArray(db.items) ? db.items.map(plugClean).filter(Boolean) : [], gone = db && Array.isArray(db.removed) ? db.removed.map(String) : [], have = new Set(items.map(x => x.id));
  PLUG_BASE.forEach(b => { if(!have.has(b.id) && gone.indexOf(b.id) < 0) items.push(clone(b)); });
  PLUG.items = items; PLUG.removed = gone; PLUG.src = db;
}
function plugNote(t){ const el = $('#plugNote'); if(el) el.textContent = t; }
/* 관리자가 아니게 되면(로그아웃, 작업자로 들어옴) 화면에 그려 둔 목록과 기억해 둔 내용을 비운다 */
function plugForget(){
  clearTimeout(PLUG.timer); PLUG.timer = 0; PLUG.wait = false;
  PLUG.items = null; PLUG.removed = []; PLUG.src = undefined; PLUG.open = PLUG.edit = null;
  const host = $('#plugList'); if(host) host.textContent = ''; plugNote('');
}
/* 고치는 대로 저장한다(잇달아 치는 동안은 잠깐 모았다가 한 번에) */
function plugSave(){
  clearTimeout(PLUG.timer); plugNote('저장하는 중…'); PLUG.wait = true;
  PLUG.timer = setTimeout(async () => {
    const body = {items: PLUG.items.map(x => { const c = plugClean(x); c.name = c.name.trim() || '이름 없음'; c.uses = c.uses.filter(u => u.where.trim() || u.note.trim()); return c; }), removed: PLUG.removed.slice(0, 200)};
    try{ PLUG.src = await Store.savePlugs(body); plugNote('저장했습니다.'); }
    catch(e){ plugNote(''); toast('Plug-in 목록을 저장하지 못했습니다. 관리자 계정인지, 저장 규칙이 게시됐는지 확인해 주세요.'); }
    PLUG.wait = false;
  }, 350);
}
function plugDelete(x){
  askDelete('항목 지우기', '"' + x.name + '" 항목을 목록에서 지웁니다.', async () => {
    PLUG.items = PLUG.items.filter(y => y !== x); if(PLUG_BASE.some(b => b.id === x.id) && PLUG.removed.indexOf(x.id) < 0) PLUG.removed.push(x.id);
    PLUG.open = PLUG.edit = null; PLUG.src = await Store.savePlugs({items: PLUG.items.map(plugClean), removed: PLUG.removed}); renderPlug();
  }, '항목을 지웠습니다.');
}
function plugAdd(){
  const x = {id: rid('g'), kind: 'build', name: '새 항목', what: '', uses: []};
  PLUG.items.push(x); PLUG.open = PLUG.edit = x.id; plugSave(); renderPlug();
  const el = $('#plugList .prow.open input[aria-label="이름"]'); if(el){ el.focus(); el.select(); }
}
function plugView(x){
  return h('div', {class: 'pbody'}, h('h3', {text: '홈페이지에서 쓰인 곳'}),
    x.uses.length ? h('ul', {class: 'puses'}, x.uses.map(u => h('li', {class: 'puse'}, h('b', {text: u.where}), h('span', {text: u.note}), u.go ? h('a', {class: 'btn sm quiet', href: u.go, text: '가서 보기'}) : null)))
      : h('p', {class: 'note', text: '아직 적어 둔 곳이 없습니다. 고치기를 눌러 넣어 주세요.'}),
    h('div', {class: 'pact'}, h('button', {type: 'button', class: 'btn sm', text: '고치기', onclick: () => { PLUG.edit = x.id; renderPlug(); }}), h('button', {type: 'button', class: 'btn sm danger', text: '삭제', onclick: () => plugDelete(x)})));
}
function plugForm(x, hb, hs){
  const inp = (label, val, set, cls) => h('input', {class: 'pin ' + (cls || ''), type: 'text', value: val, 'aria-label': label, placeholder: label, autocomplete: 'off', oninput: e => { set(e.target.value); plugSave(); }});
  const kind = h('select', {'aria-label': '종류', onchange: e => { x.kind = e.target.value; plugSave(); renderPlug(); }}, PLUG_KIND.map(k => h('option', {value: k[0], text: k[1], selected: x.kind === k[0]})));
  const useRow = (u, i) => h('div', {class: 'puse-edit'},
    inp('쓰인 곳', u.where, v => { u.where = v; }, 'w1'), inp('어떻게 썼는지', u.note, v => { u.note = v; }, 'w2'),
    h('select', {'aria-label': '가서 볼 화면', onchange: e => { u.go = e.target.value; plugSave(); }}, PLUG_GO.map(g => h('option', {value: g[0], text: g[1], selected: u.go === g[0]}))),
    h('button', {type: 'button', class: 'btn sm quiet', 'aria-label': (i + 1) + '번째 줄 빼기', text: '빼기', onclick: () => { x.uses.splice(i, 1); plugSave(); renderPlug(); }}));
  return h('div', {class: 'pbody'},
    h('div', {class: 'pform'}, inp('이름', x.name, v => { x.name = v; hb.textContent = v.trim() || '이름 없음'; }, 'w1'), kind, inp('설명', x.what, v => { x.what = v; hs.textContent = v; }, 'w2')),
    h('h3', {text: '홈페이지에서 쓰인 곳'}), x.uses.map(useRow),
    h('div', {class: 'pact'}, h('button', {type: 'button', class: 'btn sm', text: '쓰인 곳 추가', onclick: () => { if(x.uses.length >= 20){ toast('쓰인 곳은 20줄까지 넣을 수 있습니다.'); return; } x.uses.push({where: '', note: '', go: ''}); renderPlug(); const all = $$('#plugList .prow.open .puse-edit input[aria-label="쓰인 곳"]'); if(all.length) all[all.length - 1].focus(); }}),
      h('button', {type: 'button', class: 'btn sm quiet', text: '닫기', onclick: () => { PLUG.edit = null; renderPlug(); }}), h('button', {type: 'button', class: 'btn sm danger', text: '삭제', onclick: () => plugDelete(x)})));
}
function renderPlug(){
  const host = $('#plugList'); if(!host) return;
  if(!PLUG.items || PLUG.src !== S.plugDb) plugLoad();
  host.textContent = '';
  PLUG_KIND.forEach(k => {
    const list = PLUG.items.filter(x => x.kind === k[0]);
    host.append(h('h2', {text: k[1]}));
    if(!list.length) host.append(h('p', {class: 'note', text: '아직 없습니다.'}));
    list.forEach(x => {
      const open = PLUG.open === x.id, hb = h('b', {text: x.name.trim() || '이름 없음'}), hs = h('span', {text: x.what});
      const head = h('button', {type: 'button', class: 'phead', 'aria-expanded': open ? 'true' : 'false', onclick: () => { PLUG.open = open ? null : x.id; PLUG.edit = null; renderPlug(); }}, hb, hs, h('i', {text: x.uses.length + '곳'}));
      const row = h('div', {class: 'prow' + (open ? ' open' : '')}, head);
      if(open) row.append(PLUG.edit === x.id ? plugForm(x, hb, hs) : plugView(x));
      host.append(row);
    });
  });
}
