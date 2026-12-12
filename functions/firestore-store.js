'use strict';
/* 한도·예산 카운터의 Firestore 판(firebase-admin Firestore 객체를 받는다). relay-core.js memoryStore와 같은 모양:
   read(uid) → {global, user},  transact(uid, now, fn) → fn({global, user})가 돌려준 {state, …}를 한 트랜잭션으로 쓴다(원자적).
   문서: ai_usage/global(월 사용·예약 µUSD, 전체 일 건수), ai_usage/global/users/{uid}(직원 일·분 건수, 진행 중 표시).
   이 문서들은 firestore.rules 에 match가 없어 브라우저에서는 읽기·쓰기 모두 막힌다(규칙 기본 거부). 서버(Admin SDK)만 쓴다.
   이미지·프롬프트는 여기에 저장하지 않는다. */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const aborted = e => !!e && (e.code === 10 || e.code === 'aborted' || e.code === 'ABORTED' || /ABORTED|lock timeout|contention/i.test(String(e.message)));
function firestoreStore(db, options){
  const opt = Object.assign({tries: 10, baseMs: 150, maxWaitMs: 2000}, options);
  const gRef = () => db.doc('ai_usage/global'), uRef = uid => db.doc('ai_usage/global/users/' + uid);
  const data = snap => (snap && snap.exists ? snap.data() : null);
  return {
    async read(uid){ const [g, u] = await Promise.all([gRef().get(), uRef(uid).get()]); return {global: data(g), user: data(u)}; },
    /* 경합(ABORTED, 잠금 시간 초과)이면 조금 기다렸다 다시 한다. 에뮬레이터 동시 20건 시험에서 실제로 나온 경우(개발3팀 M4).
       다시 해도 안 되면 오류를 그대로 올린다 → relay-core가 예약 실패는 503 maintenance(공급사 호출 없음), 정산 실패는 재시도 후 로그. */
    async transact(uid, now, fn){
      for(let i = 1; ; i++){
        try{
          return await db.runTransaction(async tx => {
            const [g, u] = await Promise.all([tx.get(gRef()), tx.get(uRef(uid))]);
            const out = fn({global: data(g), user: data(u)});
            tx.set(gRef(), out.state.global); tx.set(uRef(uid), out.state.user);
            return out;
          });
        }catch(e){
          if(i >= opt.tries || !aborted(e)) throw e;
          // 지수 대기 + 흔들기(개발3팀 A1): 150·300·600·1200·2000ms… × (0.5–1.5), 한 번에 최대 2초
          await sleep(Math.round(Math.min(opt.maxWaitMs, opt.baseMs * 2 ** (i - 1)) * (0.5 + Math.random())));
        }
      }
    }
  };
}
module.exports = {firestoreStore};
