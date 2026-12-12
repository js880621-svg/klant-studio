'use strict';
/* 한도·예산 카운터의 Firestore 판(firebase-admin Firestore 객체를 받는다). relay-core.js memoryStore와 같은 모양:
   read(uid) → {global, user},  transact(uid, now, fn) → fn({global, user})가 돌려준 {state, …}를 한 트랜잭션으로 쓴다(원자적).
   문서: ai_usage/global(월 사용·예약 µUSD, 전체 일 건수), ai_usage/global/users/{uid}(직원 일·분 건수, 진행 중 표시).
   이 문서들은 firestore.rules 에 match가 없어 브라우저에서는 읽기·쓰기 모두 막힌다(규칙 기본 거부). 서버(Admin SDK)만 쓴다.
   이미지·프롬프트는 여기에 저장하지 않는다. */
function firestoreStore(db){
  const gRef = () => db.doc('ai_usage/global'), uRef = uid => db.doc('ai_usage/global/users/' + uid);
  const data = snap => (snap && snap.exists ? snap.data() : null);
  return {
    async read(uid){ const [g, u] = await Promise.all([gRef().get(), uRef(uid).get()]); return {global: data(g), user: data(u)}; },
    transact(uid, now, fn){
      return db.runTransaction(async tx => {
        const [g, u] = await Promise.all([tx.get(gRef()), tx.get(uRef(uid))]);
        const out = fn({global: data(g), user: data(u)});
        tx.set(gRef(), out.state.global); tx.set(uRef(uid), out.state.user);
        return out;
      });
    }
  };
}
module.exports = {firestoreStore};
