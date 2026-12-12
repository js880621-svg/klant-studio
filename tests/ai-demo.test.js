'use strict';
// 미리보기 시연(c_ai.js AI_DEMO)과 고객 제안 "참고" 이미지 검증.
// - 운영 빌드(index.html)에는 시연이 꺼져 있고, 미리보기 빌드에만 켜진다(빌드 플래그).
// - 시연은 네트워크 0건·토큰 0회, 결과는 meta.demo=true·비용 0, "가구·소품 추가"는 noProposal.
// - 제안 참고 이미지: ai:true만, 가구·소품 추가 제외, 견적 금액 불변.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {png} = require('./support/ai-fixtures');
const ROOT = path.join(__dirname, '..');

function loadAi(demo, extra){
  let src = fs.readFileSync(path.join(ROOT, 'src/c_ai.js'), 'utf8');
  if(demo) src = src.replace('/*@ai-demo*/false', '/*@ai-demo*/true');
  const ctx = Object.assign({Math, Number, String, Array, Object, Set, Map, JSON, Uint8Array, ArrayBuffer, Date, Promise, Error, console, setTimeout,
    Blob, FormData, TextEncoder, AbortController, atob, crypto: globalThis.crypto}, extra || {});
  vm.createContext(ctx); vm.runInContext(src + '\nthis.api = RenderAI;', ctx); return ctx.api;
}
const IMG = png(2048, 1536), MASK = png(2048, 1536);

test('build flag: production index.html keeps the demo off, preview build turns it on (exactly once)', () => {
  const prod = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.equal(prod.split('/*@ai-demo*/false').length, 2); assert.ok(!prod.includes('/*@ai-demo*/true'));
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ks-ai-demo-')), 'p.html');
  execFileSync(process.execPath, [path.join(ROOT, 'tools/build.js'), '--preview', '시험', '--out', out], {stdio: 'pipe'});
  const pv = fs.readFileSync(out, 'utf8');
  assert.equal(pv.split('/*@ai-demo*/true').length, 2); assert.ok(!pv.includes('/*@ai-demo*/false'));
  assert.ok(!/window\.KLANT_FIREBASE *=/.test(pv), 'preview has no server config');
  const b = fs.readFileSync(path.join(ROOT, 'tools/build.js'), 'utf8');
  assert.match(b, /if \(preview === null && js\.includes\(AI_DEMO_ON\)\)/, 'production build refuses a turned-on demo');
});

test('demo off (source / production): behaves like before — ai_off, no network', async () => {
  const calls = []; const ai = loadAi(false, {fetch: async () => { calls.push(1); throw new Error('no'); }});
  assert.equal(ai.DEMO, false); assert.equal(ai.enabled(), false);
  await assert.rejects(ai.photoreal({image: IMG}), e => e.code === 'ai_off'); assert.equal(calls.length, 0);
});

test('demo on: zero network and zero token calls, progress events, result marked demo with cost 0, add → noProposal, cancel works', async () => {
  const calls = []; let tokens = 0, rendered = [];
  const ai = loadAi(true, {fetch: async () => { calls.push(1); throw new Error('no network in demo'); }});
  ai.configure({relay: 'https://relay.example', getToken: async () => { tokens++; return 't'; }, demoRender: async (req, light, task) => { rendered.push([req.width, req.height, light, task, !!req.mask]); return 'QUJD'; }});
  assert.equal(ai.DEMO, true); assert.equal(ai.enabled(), true);
  const est = await ai.estimate({kind: 'photoreal'}); assert.equal(est.estimate.cost_usd, 0); assert.equal(ai.label(est), '실행 · 예시 · 실제 비용 아님');
  const ev = []; ai.on('progress', d => ev.push(d.phase));
  const r = await ai.photoreal({image: IMG, light: 'evening'});
  assert.deepEqual(ev, ['checking', 'sending', 'receiving']);
  assert.equal(r.meta.demo, true); assert.equal(r.meta.ai, true); assert.equal(r.meta.cost_usd, 0); assert.equal(r.meta.provider, 'demo'); assert.equal(ai.toDataUrl(r), 'data:image/png;base64,QUJD');
  const r2 = await ai.edit({image: IMG, mask: MASK, task: 'add'}); assert.equal(r2.noProposal, true);
  const r3 = await ai.edit({image: IMG, mask: MASK, task: 'material'}); assert.equal(r3.noProposal, false);
  assert.deepEqual(rendered.map(x => x.slice(2)), [['evening', undefined, false], ['day', 'add', true], ['day', 'material', true]]);
  await assert.rejects(ai.edit({image: IMG, mask: png(1536, 1152), task: 'material'}), e => e.code === 'mask_mismatch', 'same input checks');
  const p = ai.photoreal({image: IMG}); setTimeout(() => ai.cancel(), 100);
  await assert.rejects(p, e => e.code === 'cancelled');
  assert.equal(calls.length, 0, 'no network'); assert.equal(tokens, 0, 'no token');
});

function workflowRefs(){
  const src = fs.readFileSync(path.join(ROOT, 'src/c_workflow.js'), 'utf8'), m = /\/\* proposalRefs:start[\s\S]*?\/\* proposalRefs:end \*\//.exec(src);
  assert.ok(m, 'proposalRefs block'); const ctx = {Array}; vm.createContext(ctx); vm.runInContext(m[0] + '\nthis.f = proposalRefs; this.L = AI_REF_LABEL;', ctx); return ctx;
}
test('proposal refs: only AI renders, "가구·소품 추가" excluded, labelled 참고, at most 4; issueData stores refs', () => {
  const {f, L} = workflowRefs();
  assert.equal(L, '참고(AI 실사화 · 실제 제품과 다를 수 있음)');
  const R = [{imageRef: 'i0', ai: false}, {imageRef: 'i1', ai: true, aiTask: 'photoreal', size: [1600, 1200]}, {imageRef: 'i2', ai: true, aiTask: 'add', noProposal: true},
    {imageRef: 'i3', ai: true, aiTask: 'add'}, {imageRef: 'i4', ai: true, noProposal: true}, {imageRef: 'i5', ai: true}, {imageRef: '', ai: true, aiTask: 'photoreal'}, {imageRef: 'i6', ai: true, aiTask: 'material', demo: true},
    {imageRef: 'i7', ai: true, aiTask: null, noProposal: true}, {imageRef: 'i8', ai: true, aiTask: 'external'}];
  const out = f(R); assert.deepEqual(out.map(x => x.imageRef), ['i1', 'i6', 'i8'], 'unknown task (imported / legacy) excluded, explicit external included'); assert.ok(out.every(x => x.label === L));
  assert.equal(out[1].demo, true); assert.deepEqual(out[0].size, [1600, 1200]);
  assert.deepEqual(f(undefined).length, 0);
  assert.equal(f(Array.from({length: 7}, (_, i) => ({imageRef: 'x' + i, ai: true, aiTask: 'photoreal'}))).length, 4);
  const src = fs.readFileSync(path.join(ROOT, 'src/c_workflow.js'), 'utf8');
  assert.match(src, /quote:clone\(q\),camera:[^;]*refs:proposalRefs\(p\.renders\)/);
});

test('quote unchanged by AI renders (estimate ignores renders)', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src/a_core.js'), 'utf8').split('/* ───────── 이미지:')[0];
  const ctx = {console, Date, Math}; vm.createContext(ctx); vm.runInContext(source + '\nglobalThis.api={S,estimate};})();', ctx);
  const a = ctx.api; a.S.catalog = [{id: 'post', key: 'post', code: 'POST', name: '샘플 포스트', unit: 'M', price: 100, sample: true}, {id: 'shelf', key: 'shelf-wood', code: 'SHELF', name: '샘플 선반', unit: 'EA', price: 1000, sample: true}];
  const p = {room: {w: 3000, d: 1800, h: 2700}, parts: [{id: 'L', type: 'post', x: 200, h: 2400, code: 'POST', finish: 'titanium'}, {id: 'S', type: 'shelf', x: 220, w: 860, y: 1800, d: 400, mat: 'wood', code: 'SHELF', finish: 'titanium'}], acc: []};
  const before = JSON.stringify(a.estimate(p));
  p.renders = [{imageRef: 'i1', ai: true, aiTask: 'photoreal'}, {imageRef: 'i2', ai: true, aiTask: 'add', noProposal: true}];
  assert.equal(JSON.stringify(a.estimate(p)), before);
  assert.ok(JSON.parse(before).total > 0);
});

test('deploy workflow (N1): main push only, no manual run, Environment production, Workload Identity (no key file / repo secret), key never handled, pinned tools, defaults 75/30', () => {
  const y = fs.readFileSync(path.join(ROOT, '.github/workflows/functions-deploy.yml'), 'utf8');
  assert.match(y, /push:\n {4}branches: \[main\]\n {4}paths:\n {6}- 'functions\/\*\*'/);
  assert.doesNotMatch(y, /pull_request|workflow_dispatch:|\n {2}workflow_dispatch/, 'no PR or manual trigger');
  assert.match(y, /if: github\.ref == 'refs\/heads\/main' && github\.event_name == 'push'/);
  assert.match(y, /environment: production/); assert.match(y, /id-token: write/);
  assert.doesNotMatch(y, /secrets\./, 'no repository/environment secret at all');
  assert.doesNotMatch(y, /FIREBASE_SERVICE_ACCOUNT|GOOGLE_APPLICATION_CREDENTIALS=|sa\.json/, 'no JSON key');
  assert.match(y, /uses: google-github-actions\/auth@v2\n\s+with:\n\s+workload_identity_provider: \$\{\{ vars\.GCP_WIF_PROVIDER \}\}\n\s+service_account: \$\{\{ vars\.GCP_DEPLOY_SA \}\}/);
  assert.match(y, /if \[ -z "\$WIF" \] \|\| \[ -z "\$SA" \]; then\n\s+echo "ok=false"/); assert.equal((y.match(/if: steps\.cred\.outputs\.ok == 'true'/g) || []).length, 7, 'every later step gated');
  assert.doesNotMatch(y, /secrets\.OPENAI|OPENAI_API_KEY *:/, 'OpenAI key only via Secret Manager (never passed by the workflow)');
  assert.match(y, /AI_MONTH_CAP_USD: \$\{\{ vars\.AI_MONTH_CAP_USD \|\| '75' \}\}/); assert.match(y, /AI_PER_DAY: \$\{\{ vars\.AI_PER_DAY \|\| '30' \}\}/);
  assert.match(y, /AI_PROVIDER: \$\{\{ vars\.AI_PROVIDER \|\| 'disabled' \}\}/);
  assert.match(y, /npx --yes firebase-tools@15\.39\.0 deploy --only functions:ai-relay --project "\$PROJECT_ID"/); assert.match(y, /npm ci --omit=dev/); assert.match(y, /PROJECT_ID: klant-studio/);
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'functions/package-lock.json'), 'utf8')); assert.equal(lock.lockfileVersion, 3); assert.ok(lock.packages['node_modules/firebase-admin']);
  const fb = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8')); assert.deepEqual([fb.functions[0].source, fb.functions[0].codebase], ['functions', 'ai-relay']);
  const idx = fs.readFileSync(path.join(ROOT, 'functions/index.js'), 'utf8');
  assert.match(idx, /region: env\.AI_REGION \|\| 'asia-northeast3'/); assert.match(idx, /num\(env\.AI_MONTH_CAP_USD, 75\)/); assert.match(idx, /num\(env\.AI_PER_DAY, 30\)/); assert.match(idx, /serviceAccount: 'ai-relay-runtime@'/);
  const rd = fs.readFileSync(path.join(ROOT, 'functions/README.md'), 'utf8');
  for(const bad of [/--role=roles\/secretmanager\.admin/, /--role=roles\/artifactregistry\.admin/, /add-iam-policy-binding "\$PROJECT" --member="serviceAccount:\$DEP" --role=roles\/iam\.serviceAccountUser/]) assert.doesNotMatch(rd, bad, 'N2 least privilege');
  assert.match(rd, /gcloud iam service-accounts add-iam-policy-binding "\$RUN" --member="serviceAccount:\$DEP" --role=roles\/iam\.serviceAccountUser/);
  assert.match(rd, /gcloud secrets add-iam-policy-binding OPENAI_API_KEY --member="serviceAccount:\$DEP" --role=roles\/secretmanager\.viewer/);
  // B1: WIF is bound to the numeric repository id and the GitHub environment the workflow uses
  const repoId = (rd.match(/^REPO_ID=(\d+)/m) || [])[1]; assert.ok(repoId, 'REPO_ID set');
  assert.match(rd, /COND="assertion\.repository_id=='\$REPO_ID' && assertion\.repository=='\$REPO' && assertion\.ref=='refs\/heads\/main' && assertion\.environment=='production'"/);
  assert.match(rd, /attribute\.repository_id=assertion\.repository_id/); assert.match(rd, /attribute\.environment=assertion\.environment/);
  assert.match(rd, /workloadIdentityPools\/github\/attribute\.repository_id\/\$REPO_ID"/);
  assert.match(y, /environment: production/, 'condition environment == workflow environment');
  // B3: re-runnable script and no service-account keys
  assert.match(rd, /providers update-oidc klant-studio/); assert.match(rd, /describe "\$RUN" >\/dev\/null 2>&1 \|\| gcloud iam service-accounts create/); assert.match(rd, /describe "\$DEP" >\/dev\/null 2>&1 \|\| gcloud iam service-accounts create/);
  assert.doesNotMatch(rd, /^\s*gcloud iam service-accounts keys create/m, 'no key creation in script');
  assert.match(rd, /JSON 키를 만들지 않습니다/); assert.match(rd, /다시 실행/);
  assert.doesNotMatch(rd, /^set -e$/m, 'pasted into an interactive shell: set -e would close it');
  assert.ok(!fs.existsSync(path.join(ROOT, 'ai-config.json')), 'relay address not set yet');
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), /KLANT_AI_RELAY = /);
});

test('preview workflow reads the target repo from the PREVIEW_REPO variable (falls back to the current one)', () => {
  const y = fs.readFileSync(path.join(ROOT, '.github/workflows/preview.yml'), 'utf8');
  assert.match(y, /PREVIEW_REPO: \$\{\{ vars\.PREVIEW_REPO \|\| format\('\{0\}\/studio-preview-part1', github\.repository_owner\) \}\}/);
  assert.doesNotMatch(y, /PREVIEW_URL: https:\/\/\$\{\{ github\.repository_owner \}\}/, 'URL no longer hard-coded');
  assert.match(y, /echo "PREVIEW_URL=\$url" >> "\$GITHUB_ENV"/);
  assert.match(y, /grep -qxE '\[A-Za-z0-9-\]\+\/\[A-Za-z0-9\._-\]\+'/, 'whole-line match (A4)'); assert.match(y, /PREVIEW_REPO에 줄바꿈이 있습니다/);
  assert.match(y, /KLANT_FIREBASE \*=\|vendor\/firebase-\|KLANT_AI_RELAY \*=/, 'preview safety grep includes the relay address (A6)');
  const b = fs.readFileSync(path.join(ROOT, '.github/workflows/build.yml'), 'utf8'); assert.match(b, /- 'ai-config\.json'/);
});
