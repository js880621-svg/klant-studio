// 조각 파일(src/)을 한 장의 index.html로 묶는다.  실행: node tools/build.js
// firebase-config.json 의 값은 브라우저에 그대로 내려가는 공개 식별자다(비밀 값이 아니다). 누가 무엇을 볼 수 있는지는 firestore.rules 가 정한다.
// PR 미리보기판: node tools/build.js --preview "<표시 문구>" --out <파일>
//   서버(Firebase) 설정과 SDK를 넣지 않아 앱이 이 브라우저 저장(로컬 모드)으로만 열린다. 운영 서버 데이터를 읽거나 쓰지 않는다.
//   화면 맨 위에 표시 문구를 고정으로 띄운다. 저장소의 index.html은 쓰지 않는다(--out 필수).
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'src');
const argv = process.argv.slice(2), arg = n => { const i = argv.indexOf(n); return i < 0 ? null : (argv[i + 1] === undefined ? '' : argv[i + 1]); };
const preview = arg('--preview'), outArg = arg('--out');
if (preview !== null && (!preview || !outArg)) { console.error('미리보기판은 --preview "<표시 문구>" --out <파일> 을 함께 줘야 합니다.'); process.exit(1); }
if (preview === null && outArg !== null) { console.error('--out 은 --preview 와 함께만 씁니다.'); process.exit(1); }
const OUT = preview === null ? path.join(ROOT, 'index.html') : path.resolve(outArg);
if (preview !== null && OUT === path.join(ROOT, 'index.html')) { console.error('미리보기판으로 저장소의 index.html 을 덮어쓰지 않습니다. 다른 --out 을 주세요.'); process.exit(1); }
const cfgFile = path.join(ROOT, 'firebase-config.json');
if (preview === null && !fs.existsSync(cfgFile)) { console.error('firebase-config.json 이 없습니다.'); process.exit(1); }
const cfg = preview === null ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : null;
const libs = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'];
// vendor/ 의 Firebase 웹 SDK 를 새 판으로 바꾸려면: npm i firebase 후 아래 복사가 실행된다
const nm = path.join(ROOT, 'node_modules', 'firebase');
if (fs.existsSync(nm)) { fs.mkdirSync(path.join(ROOT, 'vendor'), { recursive: true }); libs.forEach(f => fs.copyFileSync(path.join(nm, f), path.join(ROOT, 'vendor', f))); }
libs.forEach(f => { if (!fs.existsSync(path.join(ROOT, 'vendor', f))) { console.error('vendor/' + f + ' 가 없습니다.'); process.exit(1); } });
let head = fs.readFileSync(path.join(SRC, 'head.html'), 'utf8');
if (!head.includes('<!--site:firebase-->')) { console.error('head.html 에 <!--site:firebase--> 자리가 없습니다.'); process.exit(1); }
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const inject = preview !== null ? '<!-- 미리보기판: 서버 설정 없음(로컬 모드) -->' : libs.map(f => '<script src="vendor/' + f + '"></script>').join('\n') + '\n<script>window.KLANT_FIREBASE = ' + JSON.stringify(cfg).replace(/</g, '\\u003c') + ';</script>';
if (preview !== null) {
  if (!/<body>\n/.test(head)) { console.error('head.html 에 <body> 줄이 없습니다.'); process.exit(1); }
  head = head.replace('<body>\n', '<body>\n<div id="previewMark" role="note" style="position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;background:var(--paper);color:var(--ink);border:1px solid var(--ink);border-top:0;border-radius:0 0 4px 4px;padding:0 8px;font:600 var(--fs-small)/20px var(--font);white-space:nowrap">' + esc(preview) + '</div>\n');
}
// AI 중계 주소(선택): 저장소 루트 ai-config.json {"relay": "https://…"} 이 있을 때 운영 빌드에만 window.KLANT_AI_RELAY 로 넣는다. 미리보기판에는 넣지 않는다.
// 없으면 c_ai.js 의 모든 AI 호출은 "AI 기능은 아직 켜지지 않았습니다"로 끝난다(네트워크 0). 주소는 비밀이 아니다(토큰·한도가 보안을 맡음).
const aiCfgFile = path.join(ROOT, 'ai-config.json');
let aiInject = '';
if (preview === null && fs.existsSync(aiCfgFile)) {
  const a = JSON.parse(fs.readFileSync(aiCfgFile, 'utf8'));
  if (a && a.relay != null) {
    if (typeof a.relay !== 'string' || !/^https:\/\/[A-Za-z0-9.-]+(\/[A-Za-z0-9._~\/-]*)?$/.test(a.relay)) { console.error('ai-config.json 의 relay 는 https:// 주소여야 합니다.'); process.exit(1); }
    aiInject = '\n<script>window.KLANT_AI_RELAY = ' + JSON.stringify(a.relay) + ';</script>';
  }
}
head = head.replace('<!--site:firebase-->', inject + aiInject).replace(/<meta name="claude:search"[^>]*>\n/, '<meta name="robots" content="noindex,nofollow">\n');
// c_adjust.js(브라우저 보정)·c_studio.js(Render 무대)·c_video.js(Video 무대)는 c_ui.js 앞에 둔다: c_ui.js 초기화가 window.KS.studio·KS.video를 찾는다
let js = ['a_core.js', 'b_view.js', 'c_site.js', 'c_wall.js', 'c_draw.js', 'c_workflow.js', 'c_plug.js', 'c_adjust.js', 'c_studio.js', 'c_video.js', 'c_ai.js', 'c_ui.js'].map(f => fs.readFileSync(path.join(SRC, f), 'utf8')).join('');
// 미리보기판은 운영(같은 origin: <소유자>.github.io)과 localStorage를 함께 쓴다. 미리보기판에서만 모든 키에 PREVIEW_PREFIX를 붙여 운영 키를 읽거나 쓰지 않게 하고,
// storage 이벤트도 미리보기 키만 접두사를 뗀 이름으로 전달한다(운영 탭의 변경은 무시). 운영 기본 빌드에는 들어가지 않는다.
const PREVIEW_PREFIX = 'klant.preview.';
const previewStorage = `/* 미리보기판 저장 분리(시작) */
const localStorage = (() => {
  const P = ${JSON.stringify(PREVIEW_PREFIX)}, real = window.localStorage;
  const own = () => { const ks = []; for(let i = 0; i < real.length; i++){ const k = real.key(i); if(k !== null && k.startsWith(P)) ks.push(k.slice(P.length)); } return ks; };
  const api = {
    getItem: k => real.getItem(P + k), setItem: (k, v) => real.setItem(P + k, v), removeItem: k => real.removeItem(P + k),
    clear: () => own().forEach(k => real.removeItem(P + k)), key: i => { const ks = own(); return i >= 0 && i < ks.length ? ks[i] : null; },
    get length(){ return own().length; }
  };
  const add = window.addEventListener, wrapped = new WeakMap();
  window.addEventListener = function(type, fn, opt){
    if(type !== 'storage' || typeof fn !== 'function') return add.call(this, type, fn, opt);
    const g = e => { if(e.storageArea !== real || typeof e.key !== 'string' || !e.key.startsWith(P)) return;
      fn.call(this, new StorageEvent('storage', {key: e.key.slice(P.length), oldValue: e.oldValue, newValue: e.newValue, url: e.url})); };
    wrapped.set(fn, g); return add.call(this, type, g, opt);
  };
  const remove = window.removeEventListener;
  window.removeEventListener = function(type, fn, opt){ return remove.call(this, type, (type === 'storage' && wrapped.get(fn)) || fn, opt); };
  return Object.freeze(api);
})();
/* 미리보기판 저장 분리(끝) */
`;
if (preview !== null && /\b(window|self|globalThis|top|parent|opener)\s*(\.\s*|\[\s*['"`])(localStorage|sessionStorage)|\bsessionStorage\b|\bonstorage\b|\bindexedDB\b/.test(js)) { console.error('src/에 미리보기 저장 분리를 거치지 않는 저장소 접근이 있습니다(window.localStorage·sessionStorage·onstorage·indexedDB). tools/build.js 의 미리보기 저장 분리를 함께 고치세요.'); process.exit(1); }
if (preview !== null) js = previewStorage + js;
// AI 미리보기 시연(c_ai.js AI_DEMO): 미리보기판에서만 켠다. 운영 빌드에는 켜진 표시가 하나도 없어야 한다.
const AI_DEMO_OFF = '/*@ai-demo*/false', AI_DEMO_ON = '/*@ai-demo*/true';
if (js.split(AI_DEMO_OFF).length !== 2 || js.includes(AI_DEMO_ON)) { console.error('c_ai.js 의 AI 시연 표시(' + AI_DEMO_OFF + ')가 정확히 한 번 있어야 합니다.'); process.exit(1); }
if (preview !== null) js = js.replace(AI_DEMO_OFF, AI_DEMO_ON);
if (preview === null && js.includes(AI_DEMO_ON)) { console.error('운영 빌드에 AI 시연이 켜져 있습니다.'); process.exit(1); }
try { new Function(js); } catch (e) { console.error('스크립트 문법 오류: ' + e.message); process.exit(1); }
if (preview !== null && /KLANT_FIREBASE\s*=|firebase-(app|auth|firestore)-compat/.test(head)) { console.error('미리보기판에 서버 설정이 남아 있습니다.'); process.exit(1); }
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, head + '<script>\n' + js + '</script>\n</body>\n</html>\n');
console.log((preview === null ? 'index.html' : OUT) + ' 을 만들었습니다 (' + (fs.statSync(OUT).size / 1024).toFixed(1) + ' KB, 서버: ' + (preview === null ? cfg.projectId : '없음(미리보기·로컬 모드)') + ')');

