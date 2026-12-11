/* ───────── 외부 사이트 전용: 아이디·비밀번호 로그인, 역할, 계정 관리 ─────────
   Claude 안에서 열릴 때는 쓰이지 않는다. window.KLANT_FIREBASE 설정이 있을 때만 켜진다.
   아이디는 서버에 "아이디@프로젝트 주소" 꼴로 저장된다. 누가 무엇을 볼 수 있는지는 서버 규칙(firestore.rules)이 정한다. */
const ROLE = {admin: '관리자', worker: '작업자'};
/* 로그인 화면과 머리띠는 영어로 쓴다(User / Admin). 그 밖의 화면 안 글은 한글 그대로다 */
const LOGIN_ROLE = {admin: 'Admin', worker: 'User'};
const Site = {
  on: false, cfg: null, auth: null, db: null, me: null, owner: null, as: 'worker', first: false, busy: false, pending: '', users: [], offUsers: null,
  mail(id){ return String(id).trim().toLowerCase() + '@' + this.cfg.authDomain; },
  idOk(id){ return /^[a-z0-9][a-z0-9._-]{2,19}$/.test(String(id).trim().toLowerCase()); },
  why(e){
    const c = String((e && e.code) || '');
    if(c === 'klant/taken') return '이미 관리자 계정이 만들어져 있습니다. 그 계정으로 로그인하세요.';
    if(/invalid-credential|wrong-password|user-not-found|invalid-email|invalid-login-credentials/.test(c)) return '아이디 또는 비밀번호가 맞지 않습니다.';
    if(/too-many-requests/.test(c)) return '여러 번 틀려 잠시 막혔습니다. 조금 뒤에 다시 시도하세요.';
    if(/network-request-failed|unavailable/.test(c)) return '서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요.';
    if(/email-already-in-use/.test(c)) return '이미 쓰고 있는 아이디입니다. 다른 아이디를 적어 주세요.';
    if(/weak-password/.test(c)) return '비밀번호가 너무 쉽습니다. 8자 이상으로 정하세요.';
    if(/user-disabled/.test(c)) return '사용이 중지된 계정입니다. 관리자에게 문의하세요.';
    if(/permission-denied/.test(c)) return '이 작업을 할 권한이 없습니다.';
    if(/requires-recent-login/.test(c)) return '확인을 위해 로그아웃한 뒤 다시 로그인하고 시도하세요.';
    if(/operation-not-allowed/.test(c)) return '서버에서 아이디·비밀번호 로그인이 꺼져 있습니다. 관리자에게 알려 주세요.';
    return '처리하지 못했습니다. 잠시 뒤 다시 시도하세요.';
  },
  /* 로그인 화면에 보이는 오류 문구(영어). 로그인한 뒤의 화면은 위 why()의 한글 문구를 쓴다 */
  whyLogin(e){
    const c = String((e && e.code) || '');
    if(c === 'klant/taken') return 'An admin account already exists. Log in with that account.';
    if(/invalid-credential|wrong-password|user-not-found|invalid-email|invalid-login-credentials/.test(c)) return 'Incorrect ID or password.';
    if(/too-many-requests/.test(c)) return 'Too many failed attempts. Try again in a little while.';
    if(/network-request-failed|unavailable/.test(c)) return 'Could not reach the server. Check your internet connection.';
    if(/email-already-in-use/.test(c)) return 'That ID is already in use. Choose another ID.';
    if(/weak-password/.test(c)) return 'That password is too easy to guess. Use at least 8 characters.';
    if(/user-disabled/.test(c)) return 'This account has been deactivated. Contact your admin.';
    if(/permission-denied/.test(c)) return 'You do not have permission to do this.';
    if(/operation-not-allowed/.test(c)) return 'ID and password login is turned off on the server. Let your admin know.';
    return 'Something went wrong. Try again in a moment.';
  },
  start(cfg){
    this.on = true; this.cfg = cfg; document.body.classList.add('site', 'locked');
    wireSite();
    try{
      window.firebase.initializeApp(cfg); this.auth = window.firebase.auth(); this.db = window.firebase.firestore();
      try{ this.db.settings({ignoreUndefinedProperties: true, merge: true}); }catch(e){}
    }catch(e){ loginView({err: 'Could not read the server settings. Let your admin know.', wait: true}); return; }
    Store.dl = {save: async o => saveBlob(o.filename, o.data)}; Store.emit('caps');
    this.as = LS.get('klant.site.as', 'worker') === 'admin' ? 'admin' : 'worker';
    loginView({wait: true});
    this.auth.onAuthStateChanged(u => { if(this.busy) return; this.enter(u).catch(e => { loginView({err: this.whyLogin(e)}); }); });
  },
  /* 로그인 상태가 바뀔 때마다: 계정 정보(역할·사용 여부)를 확인한 뒤 들여보낸다 */
  async enter(u){
    if(!u){
      if(this.offUsers){ this.offUsers(); this.offUsers = null; }
      this.users = []; this.me = null; Store.leave(); applyRole();
      const m = await this.db.doc('meta/setup').get(); this.first = !m.exists;
      loginView({}); return;
    }
    const got = await Promise.all([this.db.doc('users/' + u.uid).get(), this.db.doc('meta/setup').get()]);
    const owner = got[1].exists ? (got[1].data() || {}).owner : null; let prof = got[0].exists ? got[0].data() : null;
    if(!prof && owner === u.uid){ /* 첫 관리자를 만들다 끊긴 경우 */
      prof = {loginId: String(u.email || '').split('@')[0], name: '관리자', role: 'admin', active: true, at: Date.now()};
      await this.db.doc('users/' + u.uid).set(prof);
    }
    if(!prof){   /* 프로필 없는 계정은 차단한다. 다른 계정의 Auth 레코드를 클라이언트에서 삭제했다고 간주하지 않는다. */
      this.pending = 'This account is not registered. Contact your admin.';
      await this.auth.signOut();
      return;
    }
    if(prof.active === false){ this.pending = 'This account has been deactivated. Contact your admin.'; await this.auth.signOut(); return; }
    const admin = owner === u.uid || prof.role === 'admin';
    if(this.as === 'admin' && !admin){ this.pending = 'This is not an admin account. Log in as User.'; await this.auth.signOut(); return; }
    this.owner = owner; this.me = {uid: u.uid, loginId: prof.loginId || '', name: prof.name || '', admin};
    S.role = admin && this.as === 'admin' ? 'admin' : 'worker';
    document.body.classList.remove('locked'); $('#login').hidden = true;
    await Store.goAccount(this.db, {id: async () => u.uid, canEdit: async () => S.role === 'admin'});
    applyRole();
    if(S.role === 'admin' && !this.offUsers){
      this.offUsers = this.db.collection('users').onSnapshot(s => { this.users = s.docs.map(d => Object.assign({}, d.data(), {uid: d.id})); if(S.view === 'accounts') renderAccounts(); }, () => {});
    }
    showHash();
  },
  async login(id, pw){ await this.auth.signInWithEmailAndPassword(this.mail(id), pw); },
  /* 사이트의 첫 계정: 만든 사람이 관리자가 된다. 이미 누가 만들었으면 서버가 거절한다 */
  async makeFirst(id, name, pw){
    this.busy = true;
    try{
      const cred = await this.auth.createUserWithEmailAndPassword(this.mail(id), pw), uid = cred.user.uid;
      try{ await this.db.doc('meta/setup').set({owner: uid, at: Date.now()}); }
      catch(e){ try{ await cred.user.delete(); }catch(x){} try{ await this.auth.signOut(); }catch(x){} throw {code: 'klant/taken'}; }
      await this.db.doc('users/' + uid).set({loginId: id, name, role: 'admin', active: true, at: Date.now()});
      this.as = 'admin'; LS.set('klant.site.as', 'admin');
    } finally { this.busy = false; }
    await this.enter(this.auth.currentUser);
  },
  async logout(){ if(this.offUsers){ this.offUsers(); this.offUsers = null; } Store.leave(); await this.auth.signOut(); },
  /* 쓰는 도중 저장소가 거절하면: 그사이 계정 사용이 중지됐는지 확인한다 */
  async recheck(){
    const u = this.auth && this.auth.currentUser; if(!u || !this.me) return;
    try{
      const s = await this.db.doc('users/' + u.uid).get(), p = s.exists ? s.data() : null;
      if(u.uid !== this.owner && (!p || p.active === false)){ this.pending = p ? 'This account has been deactivated. Contact your admin.' : 'This account is not registered. Contact your admin.'; await this.logout(); }
    }catch(e){}
  },
  /* 관리자가 계정을 만든다: 내 로그인이 바뀌지 않도록 보조 연결에서 만든다 */
  async addUser(o){
    const fb = window.firebase, sec = fb.apps.find(a => a.name === 'maker') || fb.initializeApp(this.cfg, 'maker'), a2 = sec.auth();
    try{ await a2.setPersistence(fb.auth.Auth.Persistence.NONE); }catch(e){}
    const cred = await a2.createUserWithEmailAndPassword(this.mail(o.loginId), o.pw);
    try{ await this.db.doc('users/' + cred.user.uid).set({loginId: o.loginId, name: o.name, role: o.role === 'admin' ? 'admin' : 'worker', active: true, at: Date.now(), by: this.me.uid}); }
    catch(e){ try{ await cred.user.delete(); }catch(cleanup){ /* 프로필 미등록 계정은 enter에서 접근이 차단된다. */ } throw e; }
    finally{ try{ await a2.signOut(); }catch(e){} }
  },
  async setUser(uid, patch){ await this.db.doc('users/' + uid).set(patch, {merge: true}); },
  /* 계정 보관: Auth 기록과 프로젝트는 보존하고 접근만 중지한다. 실제 Auth 삭제는 서버 관리자 작업이다. */
  async removeUser(uid){ if(uid === this.me.uid || uid === this.owner) throw {code: 'permission-denied'}; await this.setUser(uid, {active: false}); },
  async changePw(cur, next){
    const fb = window.firebase, u = this.auth.currentUser;
    await u.reauthenticateWithCredential(fb.auth.EmailAuthProvider.credential(u.email, cur));
    await u.updatePassword(next);
  }
};
function saveBlob(filename, data){
  const blob = data instanceof Blob ? data : new Blob([data], {type: /\.csv$/i.test(filename) ? 'text/csv;charset=utf-8' : 'application/octet-stream'});
  const u = URL.createObjectURL(blob), a = h('a', {href: u}); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}
/* 로그인 화면: 처음에는 관리자 계정 만들기, 그 뒤로는 작업자/관리자 입구 */
function loginView(o){
  o = o || {}; const first = Site.first, wait = !!o.wait;
  document.body.classList.add('locked'); $('#login').hidden = false;
  $('#loginTitle').textContent = wait ? 'Connecting…' : first ? 'Create admin account' : 'Login';
  $('#loginNote').textContent = wait ? '' : first ? 'This is the first account on this site. It becomes the admin account. You can add user accounts after logging in.' : 'Sign in with the ID and password your admin gave you.';
  $('#loginForm').hidden = wait; $('#loginAs').hidden = wait || first; $('#fldName').hidden = !first; $('#fldPw2').hidden = !first;
  $('#lgPw').setAttribute('autocomplete', first ? 'new-password' : 'current-password');
  $('#loginBtn').textContent = first ? 'Create admin account' : 'Log in as ' + LOGIN_ROLE[Site.as];
  $$('#loginAs button').forEach(b => press(b, b.dataset.as === Site.as));
  const err = o.err || Site.pending || ''; Site.pending = '';
  $('#loginErr').textContent = err; $('#loginErr').hidden = !err;
  $('#lgPw').value = ''; $('#lgPw2').value = '';
  if(!wait){ const f = first && !$('#lgName').value ? $('#lgName') : ($('#lgId').value ? $('#lgPw') : $('#lgId')); try{ f.focus(); }catch(e){} }
}
async function submitLogin(e){
  e.preventDefault();
  const id = $('#lgId').value.trim().toLowerCase(), pw = $('#lgPw').value, name = $('#lgName').value.trim(), btn = $('#loginBtn');
  const say = (t, el) => { $('#loginErr').textContent = t; $('#loginErr').hidden = !t; if(el){ try{ el.focus(); }catch(x){} } };
  if(Site.first && !name){ say('Enter your name.', $('#lgName')); return; }
  if(!Site.idOk(id)){ say('Enter an ID of 3–20 lowercase letters and numbers.', $('#lgId')); return; }
  if(Site.first){
    if(pw.length < 8){ say('Use at least 8 characters for the password.', $('#lgPw')); return; }
    if(pw !== $('#lgPw2').value){ say('The passwords do not match.', $('#lgPw2')); return; }
  } else if(!pw){ say('Enter your password.', $('#lgPw')); return; }
  say(''); btn.disabled = true; const label = btn.textContent; btn.textContent = 'Checking…';
  try{ if(Site.first) await Site.makeFirst(id, name, pw); else await Site.login(id, pw); }
  catch(err){
    if(err && err.code === 'klant/taken'){ Site.first = false; loginView({err: Site.whyLogin(err)}); }
    else { say(Site.whyLogin(err), $('#lgPw')); $('#lgPw').value = ''; }
  }
  finally{ btn.disabled = false; if(btn.textContent === 'Checking…') btn.textContent = label; }
}
/* 역할에 따라 메뉴를 가린다: 작업자에게는 Accounts가 보이지 않는다. Products와 Library는 작업자도 보지만 고칠 수 없다(서버 규칙도 같다) */
function applyRole(){
  const site = Site.on, admin = !!S.admin, inside = site && !!Site.me;
  const p = $('[data-nav="products"]'), a = $('[data-nav="accounts"]');
  if(p) p.hidden = false; if(a) a.hidden = !(site && admin && inside);
  const g = $('[data-nav="plugin"]'); if(g) g.hidden = !(admin && (!site || inside));   /* Plug-in은 관리자에게만 */
  if(!admin) plugForget();                                    /* 관리자가 보던 목록을 화면에 남기지 않는다 */
  if(site && !inside) boardForget();                          /* 로그아웃하면 프로젝트 현황도 비운다 */
  const who = $('#who'); who.hidden = !inside; if(inside) who.textContent = (Site.me.name || Site.me.loginId) + ' · ' + LOGIN_ROLE[S.role];
  if(site){ $('#chipStore').hidden = true; $('#chipRole').hidden = true; }
}
function openMe(){
  if(!Site.me) return;
  const info = h('p', {text: Site.me.name + ' (' + Site.me.loginId + ') · ' + ROLE[S.role] + ' 화면' + (Site.me.admin && S.role !== 'admin' ? ' · 관리자 계정' : '')});
  const out = h('button', {type: 'button', class: 'btn', text: '로그아웃', onclick: () => {
    if(S.dirty && out.dataset.sure !== '1'){ out.dataset.sure = '1'; out.textContent = '저장하지 않고 로그아웃'; out.classList.add('danger'); warn.hidden = false; return; }
    closeDlg(); Site.logout().catch(() => toast('로그아웃하지 못했습니다. 다시 시도하세요.'));
  }});
  const warn = h('p', {class: 'err', hidden: true, text: '저장하지 않은 설계 변경이 있습니다. 그대로 나가려면 한 번 더 누르세요.'});
  openDlg('내 계정', [info, warn], [h('button', {type: 'button', class: 'btn quiet', text: '비밀번호 변경', onclick: openPw}), out]);
}
function pwField(label, id, auto){ return h('label', {class: 'fld'}, h('span', {text: label}), h('span', {class: 'inp'}, h('input', {type: 'password', id, autocomplete: auto, maxlength: 64}))); }
function openPw(){
  const err = h('p', {class: 'err', role: 'alert', hidden: true}), say = t => { err.textContent = t; err.hidden = !t; };
  const ok = h('button', {type: 'button', class: 'btn primary', text: '비밀번호 바꾸기', onclick: async () => {
    const cur = $('#pwCur').value, next = $('#pwNew').value;
    if(!cur){ say('지금 쓰는 비밀번호를 적어 주세요.'); return; }
    if(next.length < 8){ say('새 비밀번호는 8자 이상으로 정해 주세요.'); return; }
    if(next !== $('#pwNew2').value){ say('새 비밀번호 확인이 다릅니다.'); return; }
    say(''); ok.disabled = true;
    try{ await Site.changePw(cur, next); closeDlg(); toast('비밀번호를 바꿨습니다.'); }
    catch(e){ say(/wrong-password|invalid-credential/.test(String(e && e.code)) ? '지금 쓰는 비밀번호가 맞지 않습니다.' : Site.why(e)); ok.disabled = false; }
  }});
  openDlg('비밀번호 변경', [pwField('지금 비밀번호', 'pwCur', 'current-password'), pwField('새 비밀번호 (8자 이상)', 'pwNew', 'new-password'), pwField('새 비밀번호 확인', 'pwNew2', 'new-password'), err], [h('button', {type: 'button', class: 'btn quiet', text: '취소', onclick: closeDlg}), ok]);
}
/* 계정 관리(관리자): 작업자·관리자 계정을 만들고, 역할을 바꾸고, 사용을 중지한다 */
function renderAccounts(){
  const t = $('#accTable'); if(!t || !Site.me) return; t.textContent = '';
  $('#accNote').textContent = '작업자는 Projects와 3D Render를 쓰고, Products와 Library는 보기만 합니다. 관리자는 Products와 Library를 고치고 여기서 계정을 관리합니다. 비밀번호는 각자 들어온 뒤 오른쪽 위 자기 이름을 눌러 바꿉니다. 계정 보관은 사용을 중지하며 로그인 기록과 프로젝트는 보존합니다. 다시 사용으로 복구할 수 있습니다. Auth 계정의 영구 삭제는 서버 관리자 작업입니다.';
  t.append(h('thead', null, h('tr', null, ['아이디', '이름', '역할', '상태', '만든 날', ''].map(x => h('th', {text: x})))));
  const tb = h('tbody'), day = n => { const d = new Date(num(n)); return n ? d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.' : ''; };
  Site.users.slice().sort((a, b) => num(a.at) - num(b.at)).forEach(u => {
    const fixed = u.uid === Site.me.uid || u.uid === Site.owner, off = u.active === false;
    const save = patch => Site.setUser(u.uid, patch).catch(e => { toast(Site.why(e)); renderAccounts(); });
    tb.append(h('tr', {'data-uid': u.uid},
      h('td', null, h('b', {text: u.loginId || ''}), u.uid === Site.me.uid ? [' ', h('span', {class: 'tag', text: '나'})] : null, u.uid === Site.owner ? [' ', h('span', {class: 'tag', text: '첫 관리자'})] : null),
      h('td', {text: u.name || ''}),
      h('td', null, fixed ? ROLE[u.role] || '' : h('select', {'aria-label': (u.loginId || '') + ' 역할', value: u.role === 'admin' ? 'admin' : 'worker', onchange: e => save({role: e.target.value})}, h('option', {value: 'worker', text: '작업자'}), h('option', {value: 'admin', text: '관리자'}))),
      h('td', null, h('span', {class: 'tag', text: off ? '중지' : '사용 중'}), ' ', fixed ? null : h('button', {type: 'button', class: 'btn sm quiet', text: off ? '다시 사용' : '사용 중지', onclick: () => save({active: off})})),
      h('td', {text: day(u.at)}),
      h('td', null, fixed ? null : h('button', {type: 'button', class: 'btn sm quiet', text: '계정 보관', disabled: off, onclick: () => Site.removeUser(u.uid).then(() => toast((u.loginId || '') + ' 계정을 보관하고 사용을 중지했습니다.')).catch(e => toast(Site.why(e)))}))));
  });
  t.append(tb);
  if(!Site.users.length) t.append(h('tbody', null, h('tr', null, h('td', {colspan: 6, class: 'note', text: '계정을 불러오는 중입니다.'}))));
}
function openAddUser(){
  let role = 'worker';
  const err = h('p', {class: 'err', role: 'alert', hidden: true}), say = t => { err.textContent = t; err.hidden = !t; };
  const seg = h('div', {class: 'seg', role: 'group', 'aria-label': '역할'}, ['worker', 'admin'].map(r => h('button', {type: 'button', 'aria-pressed': r === role ? 'true' : 'false', 'data-r': r, text: ROLE[r], onclick: () => { role = r; $$('button', seg).forEach(b => press(b, b.dataset.r === role)); }})));
  const text = (label, id, o) => h('label', {class: 'fld'}, h('span', {text: label}), h('span', {class: 'inp'}, h('input', Object.assign({type: 'text', id, maxlength: 30, autocomplete: 'off'}, o || {}))));
  const ok = h('button', {type: 'button', class: 'btn primary', text: '계정 만들기', onclick: async () => {
    const loginId = $('#auId').value.trim().toLowerCase(), name = $('#auName').value.trim(), pw = $('#auPw').value;
    if(!name){ say('이름을 적어 주세요.'); return; }
    if(!Site.idOk(loginId)){ say('아이디는 영문 소문자와 숫자로 3~20자를 적어 주세요.'); return; }
    if(pw.length < 8){ say('처음 비밀번호는 8자 이상으로 정해 주세요.'); return; }
    if(pw !== $('#auPw2').value){ say('비밀번호 확인이 다릅니다.'); return; }
    say(''); ok.disabled = true;
    try{ await Site.addUser({loginId, name, role, pw}); closeDlg(); toast(loginId + ' 계정을 만들었습니다. 아이디와 처음 비밀번호를 본인에게 알려 주세요.'); }
    catch(e){ say(/email-already-in-use/.test(String(e && e.code)) ? '이미 쓰고 있는 아이디입니다. 보관한 계정은 계정 관리에서 다시 사용으로 복구하세요.' : Site.why(e)); ok.disabled = false; }
  }});
  openDlg('계정 추가', [h('div', {class: 'g2'}, text('이름', 'auName'), text('아이디 (영문 소문자·숫자)', 'auId', {maxlength: 20, autocapitalize: 'none', spellcheck: 'false'})), h('div', null, h('h3', {text: '역할'}), seg),
    h('div', {class: 'g2'}, pwField('처음 비밀번호 (8자 이상)', 'auPw', 'new-password'), pwField('비밀번호 확인', 'auPw2', 'new-password')), err],
    [h('button', {type: 'button', class: 'btn quiet', text: '취소', onclick: closeDlg}), ok]);
}
function wireSite(){
  $('#loginForm').addEventListener('submit', submitLogin);
  $$('#loginAs button').forEach(b => b.addEventListener('click', () => { Site.as = b.dataset.as === 'admin' ? 'admin' : 'worker'; LS.set('klant.site.as', Site.as); loginView({}); }));
  $('#who').addEventListener('click', openMe);
  $('#btnAddUser').addEventListener('click', openAddUser);
}

