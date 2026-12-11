// PR 미리보기판(tools/build.js --preview)이 서버 설정 없이 로컬 모드로만 열리는 판을 만드는지 확인한다.
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), BUILD = path.join(ROOT, 'tools', 'build.js');
const run = args => spawnSync(process.execPath, [BUILD, ...args], { cwd: ROOT, encoding: 'utf8' });

test('미리보기판: Firebase 설정·SDK가 없고 표시 띠·noindex가 있다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'klant-preview-')), out = path.join(dir, 'pr-7', 'index.html');
  const before = fs.readFileSync(path.join(ROOT, 'index.html'));
  const r = run(['--preview', '미리보기 · PR #7 · <b>abc1234</b> · 운영 사이트 아님', '--out', out]);
  assert.strictEqual(r.status, 0, r.stderr);
  const html = fs.readFileSync(out, 'utf8'), headPart = html.slice(0, html.indexOf('<script>\n'));
  assert.ok(!/window\.KLANT_FIREBASE\s*=/.test(html), '서버 설정이 들어가면 안 된다');
  assert.ok(!/firebase-(app|auth|firestore)-compat/.test(headPart), 'Firebase SDK를 읽으면 안 된다');
  assert.match(html, /<div id="previewMark"[^>]*>미리보기 · PR #7 · &lt;b&gt;abc1234&lt;\/b&gt; · 운영 사이트 아님<\/div>/);
  assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
  assert.deepStrictEqual(fs.readFileSync(path.join(ROOT, 'index.html')), before, '저장소 index.html을 바꾸면 안 된다');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('미리보기판: 저장소 index.html을 출력으로 줄 수 없고, --out 없이 쓸 수 없다', () => {
  assert.notStrictEqual(run(['--preview', 'x', '--out', path.join(ROOT, 'index.html')]).status, 0);
  assert.notStrictEqual(run(['--preview', 'x']).status, 0);
  assert.notStrictEqual(run(['--out', path.join(os.tmpdir(), 'x.html')]).status, 0);
});
