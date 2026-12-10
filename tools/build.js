// 조각 파일(src/)을 한 장의 index.html로 묶는다.  실행: node tools/build.js
// firebase-config.json 의 값은 브라우저에 그대로 내려가는 공개 식별자다(비밀 값이 아니다). 누가 무엇을 볼 수 있는지는 firestore.rules 가 정한다.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'src');
const cfgFile = path.join(ROOT, 'firebase-config.json');
if (!fs.existsSync(cfgFile)) { console.error('firebase-config.json 이 없습니다.'); process.exit(1); }
const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
const libs = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'];
// vendor/ 의 Firebase 웹 SDK 를 새 판으로 바꾸려면: npm i firebase 후 아래 복사가 실행된다
const nm = path.join(ROOT, 'node_modules', 'firebase');
if (fs.existsSync(nm)) { fs.mkdirSync(path.join(ROOT, 'vendor'), { recursive: true }); libs.forEach(f => fs.copyFileSync(path.join(nm, f), path.join(ROOT, 'vendor', f))); }
libs.forEach(f => { if (!fs.existsSync(path.join(ROOT, 'vendor', f))) { console.error('vendor/' + f + ' 가 없습니다.'); process.exit(1); } });
let head = fs.readFileSync(path.join(SRC, 'head.html'), 'utf8');
if (!head.includes('<!--site:firebase-->')) { console.error('head.html 에 <!--site:firebase--> 자리가 없습니다.'); process.exit(1); }
const inject = libs.map(f => '<script src="vendor/' + f + '"></script>').join('\n') + '\n<script>window.KLANT_FIREBASE = ' + JSON.stringify(cfg).replace(/</g, '\\u003c') + ';</script>';
head = head.replace('<!--site:firebase-->', inject).replace(/<meta name="claude:search"[^>]*>\n/, '<meta name="robots" content="noindex,nofollow">\n');
const js = ['a_core.js', 'b_view.js', 'c_site.js', 'c_wall.js', 'c_draw.js', 'c_workflow.js', 'c_plug.js', 'c_ui.js'].map(f => fs.readFileSync(path.join(SRC, f), 'utf8')).join('');
try { new Function(js); } catch (e) { console.error('스크립트 문법 오류: ' + e.message); process.exit(1); }
fs.writeFileSync(path.join(ROOT, 'index.html'), head + '<script>\n' + js + '</script>\n</body>\n</html>\n');
console.log('index.html 을 만들었습니다 (' + (fs.statSync(path.join(ROOT, 'index.html')).size / 1024).toFixed(1) + ' KB, 서버: ' + cfg.projectId + ')');

