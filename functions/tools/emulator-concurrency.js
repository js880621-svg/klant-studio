'use strict';
/* 한도·예산 카운터 동시성 시험 — 실제 Firestore 트랜잭션(에뮬레이터)으로. 개발3팀 M4.
   실행(이 폴더 의존성 설치 + Firestore 에뮬레이터 필요, 루트 npm test에는 들어가지 않는다):
     cd functions && npm install && npx firebase-tools emulators:exec --only firestore --project demo-ks "node tools/emulator-concurrency.js"
   또는 에뮬레이터를 띄운 뒤 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node tools/emulator-concurrency.js
   확인: (1) 서로 다른 uid 20건 동시 + 월 상한 = 5건 몫 → 200 정확히 5건, 나머지 503 budget_exhausted, used = 상한, reserved 0
         (2) 같은 uid 5건 동시 → 공급사 호출 동시 최대 1건(불변식), 200+409=5, inflight 0·reserved 0.
         경합 재시도(대기)가 앞 건이 끝난 뒤 돌면 그 건은 순차 실행으로 200이 될 수 있다(동시 실행은 아님)
   가짜 제공자·가짜 토큰(공급사·인증 호출 없음), demo- 프로젝트(실제 프로젝트 아님). */
const assert = require('node:assert/strict');
if(!process.env.FIRESTORE_EMULATOR_HOST){ console.error('FIRESTORE_EMULATOR_HOST 가 없습니다(에뮬레이터 전용).'); process.exit(2); }
const admin = require('firebase-admin');
const {createRelay} = require('../relay-core');
const {firestoreStore} = require('../firestore-store');

admin.initializeApp({projectId: 'demo-ks'});
const db = admin.firestore();
const PNG = (() => { const u = new Uint8Array(64); u.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); const v = new DataView(u.buffer); v.setUint32(16, 2048); v.setUint32(20, 1536); return u; })();
async function body(){ const fd = new FormData(); fd.append('image', new Blob([PNG], {type: 'image/png'}), 'i.png'); const r = new Request('https://x/', {method: 'POST', body: fd}); return {b: new Uint8Array(await r.arrayBuffer()), ct: r.headers.get('content-type')}; }
let live = 0, maxLive = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function clear(){ const docs = await db.collection('ai_usage/global/users').listDocuments(); await Promise.all(docs.map(d => d.delete())); await db.doc('ai_usage/global').delete(); }
function relayWith(providerDelay, logs){
  return createRelay({
    verifyIdToken: async t => ({uid: t.slice(0, 24)}), getMemberDocs: async () => ({setup: null, profile: {role: 'worker', active: true}}),
    store: firestoreStore(db), provider: {async generate(input){ live++; maxLive = Math.max(maxLive, live); await sleep(providerDelay); live--; return {b64: 'QQ==', mime: 'image/png'}; }},
    getApiKey: () => 'emulator-not-a-key', log: e => logs.push(e)
  }, {rates: {photoreal: {high: 0.2}}, monthCapUsd: 1.0, perMinute: 100, perDay: 100, globalPerDay: 1000});
}
async function fire(relay, tok){ const m = await body(); return relay.handle({method: 'POST', path: '/v1/photoreal', headers: {authorization: 'Bearer ' + tok, 'content-type': m.ct}, body: m.b}); }
const tally = rs => rs.reduce((o, r) => { const k = r.status + (r.status === 200 ? '' : ':' + JSON.parse(r.body).error.code); o[k] = (o[k] || 0) + 1; return o; }, {});

(async () => {
  await clear(); let logs = [];
  const r1 = await Promise.all(Array.from({length: 20}, (_, i) => fire(relayWith(50, logs), ('uid' + String(i).padStart(2, '0')).padEnd(24, 'x'))));
  const g1 = (await db.doc('ai_usage/global').get()).data();
  const t1 = tally(r1); console.log('다른 uid 20건 동시:', JSON.stringify(t1), 'used µ$', g1.used, 'reserved', g1.reserved, 'settle_failed', logs.filter(l => l.store).length);
  assert.equal(t1['200'], 5); assert.equal(t1['503:budget_exhausted'], 15); assert.equal(g1.used, 1000000); assert.equal(g1.reserved, 0);
  for(const delay of [300, 3000]){
  await clear(); logs = []; live = 0; maxLive = 0;
  const tok = 'sameuid'.padEnd(24, 'y'), r2 = await Promise.all(Array.from({length: 5}, () => fire(relayWith(delay, logs), tok)));
  const u2 = (await db.doc('ai_usage/global/users/' + tok.slice(0, 24)).get()).data(), g2 = (await db.doc('ai_usage/global').get()).data();
  const t2 = tally(r2); console.log('같은 uid 5건 동시(제공자 ' + delay + 'ms):', JSON.stringify(t2), '제공자 동시 최대', maxLive, 'inflight', u2.inflight, 'used µ$', g2.used, 'reserved', g2.reserved);
  // 불변식: 같은 uid의 공급사 호출은 동시에 1건까지. 트랜잭션 재시도(경합 시 지수 대기)가 앞 건이 끝난 뒤 돌면 그 건은 정상 200일 수 있다(순차 실행)
  assert.equal(maxLive, 1); assert.equal((t2['200'] || 0) + (t2['409:busy'] || 0), 5); assert.equal(u2.inflight, 0); assert.equal(g2.reserved, 0); assert.equal(g2.used, 200000 * t2['200']);
  }
  console.log('통과: 실제 Firestore 트랜잭션(에뮬레이터)에서 상한 초과 0건, 같은 uid 공급사 호출 동시 최대 1건');
  process.exit(0);
})().catch(e => { console.error('실패:', e.message); process.exit(1); });
