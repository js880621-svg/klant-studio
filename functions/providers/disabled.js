'use strict';
// 기본 제공자: 아무 데도 호출하지 않는다. 배포만 하고 키·제공자를 켜지 않으면 모든 생성 요청이 503 maintenance로 끝난다(비용 0).
module.exports = {name: 'disabled', async generate(){ const e = new Error('provider disabled'); e.disabled = true; e.noCharge = true; throw e; }};
