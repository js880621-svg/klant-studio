'use strict';
/* Firebase Functions(2세대) 어댑터 — 추천안 B를 **가정**한 골격(사장 결정 #1 전). 배포·계정·키 등록은 하지 않았다.
   요청 처리는 relay-core.js(순수)가 한다. Cloudflare Worker로 바꾸면 이 파일만 Worker 어댑터로 바꾼다:
     export default {fetch: async (r, env) => toResponse(await relay.handle({method: r.method, path: new URL(r.url).pathname,
       headers: r.headers, query: Object.fromEntries(new URL(r.url).searchParams), body: new Uint8Array(await r.arrayBuffer())}))}
   (Worker는 토큰 검증·Firestore 읽기·원자적 카운터를 따로 구현해야 한다 — 계약 §3.)
   설정(비밀이 아닌 값, 배포 때 .env 또는 params): AI_PROVIDER(disabled|openai, 기본 disabled), AI_MODEL, AI_RATES_USD(JSON, 요율표 — 저장소에 넣지 않음),
     AI_MONTH_CAP_USD, AI_PER_MINUTE, AI_PER_DAY, AI_GLOBAL_PER_DAY, ALLOWED_ORIGINS(쉼표).
   비밀값: OPENAI_API_KEY — Functions secret(Secret Manager)에서만 읽는다. 저장소·로그·응답에 0건. */
const crypto = require('node:crypto');
const {onRequest} = require('firebase-functions/v2/https');
const {defineSecret} = require('firebase-functions/params');
const admin = require('firebase-admin');
const {createRelay} = require('./relay-core');
const {firestoreStore} = require('./firestore-store');

admin.initializeApp();
const db = admin.firestore();
const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const env = process.env, num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
const providerName = env.AI_PROVIDER === 'openai' ? 'openai' : 'disabled';
const provider = require('./providers/' + providerName);
let rates = null; try{ rates = env.AI_RATES_USD ? JSON.parse(env.AI_RATES_USD) : null; }catch(e){ rates = null; }

const relay = createRelay({
  verifyIdToken: t => admin.auth().verifyIdToken(t, true),          // 서명(RS256)·aud·iss·만료 + 폐기 여부
  getMemberDocs: async uid => {
    const [s, p] = await Promise.all([db.doc('meta/setup').get(), db.doc('users/' + uid).get()]);
    return {setup: s.exists ? s.data() : null, profile: p.exists ? p.data() : null};
  },
  store: firestoreStore(db),
  provider,
  getApiKey: () => OPENAI_API_KEY.value(),
  hashUid: uid => crypto.createHash('sha256').update('klant-ai:' + uid).digest('hex').slice(0, 16),
  log: entry => console.log(JSON.stringify(Object.assign({svc: 'ai-relay'}, entry)))   // 허용 필드만(relay-core가 만든 entry)
}, {
  provider: providerName, model: env.AI_MODEL || '', rates,
  maintenance: providerName === 'disabled',
  monthCapUsd: num(env.AI_MONTH_CAP_USD, 75), perMinute: num(env.AI_PER_MINUTE, 3), perDay: num(env.AI_PER_DAY, 30), globalPerDay: num(env.AI_GLOBAL_PER_DAY, 100),
  allowedOrigins: (env.ALLOWED_ORIGINS || 'https://js880621-svg.github.io').split(',').map(s => s.trim()).filter(Boolean)
});

exports.aiRelay = onRequest({
  // 서울(asia-northeast3). 근거: firebase-tools 15.39 소스의 2세대 지역 표(deploy/functions/pricing.js V2_REGION_TO_TIER, 2등급 — 최대 CPU 4)와
  // firebase-functions SUPPORTED_REGIONS에 들어 있음. 공식 문서(firebase.google.com·docs.cloud.google.com) 원문은 이 세션에서 접근이 막혀 확인하지 못함.
  // 배포가 지역 때문에 실패하면 저장소 변수 AI_REGION=asia-northeast1(도쿄)로 바꿔 다시 배포한다.
  region: env.AI_REGION || 'asia-northeast3',
  // 전용 실행 계정(개발3팀 A3): 기본 Compute 계정(Editor일 수 있음) 대신. 권한은 datastore.user + firebaseauth.viewer + 이 비밀값 secretAccessor만.
  // 끝이 '@'이면 firebase-tools가 '<이름>@<프로젝트>.iam.gserviceaccount.com'으로 채운다(firebase-tools 15.39 gcp/proto.js 확인).
  serviceAccount: 'ai-relay-runtime@',
  secrets: [OPENAI_API_KEY], timeoutSeconds: 120, memory: '1GiB', maxInstances: 3, concurrency: 10, invoker: 'public'
}, async (req, res) => {
  const out = await relay.handle({method: req.method, path: req.path, headers: req.headers, query: req.query, body: req.rawBody ? new Uint8Array(req.rawBody) : new Uint8Array(0)});
  res.status(out.status); for(const k in out.headers) res.set(k, out.headers[k]); res.send(out.body);
});
