'use strict';
/* OpenAI 이미지 편집 제공자 — 초안, 한 번도 실제로 부르지 않았다(유료 호출은 사장 결정 전).
   [확인 필요: 공식 문서] 엔드포인트·필드 이름(model, image, mask, prompt, size, quality, n)·응답(data[0].b64_json, usage)·크기 제한·마스크 상한.
   키는 relay-core가 서버 비밀값(getApiKey)에서 받아 넘긴다. 공급사 오류 원문은 relay-core가 감추고 provider_error로만 돌려준다.
   AI_PROVIDER=openai 일 때만 index.js가 고른다(기본은 disabled). */
const ENDPOINT = 'https://api.openai.com/v1/images/edits';
module.exports = {
  name: 'openai',
  async generate(input, {signal}){
    const fd = new FormData();
    fd.append('model', input.model);
    fd.append('image', new Blob([input.image], {type: 'image/png'}), 'image.png');
    if(input.mask) fd.append('mask', new Blob([input.mask], {type: 'image/png'}), 'mask.png');
    fd.append('prompt', input.prompt);
    fd.append('size', input.width + 'x' + input.height);
    fd.append('quality', input.quality);
    fd.append('n', '1');
    const res = await fetch(ENDPOINT, {method: 'POST', headers: {Authorization: 'Bearer ' + input.apiKey}, body: fd, signal});
    if(!res.ok){   // 본문(원문)은 읽지도 전달하지도 않는다
      const e = new Error('provider status ' + res.status);
      e.noCharge = res.status >= 400 && res.status < 500;   // [확인 필요] 4xx(요청 거부)는 생성 전 거부라 과금 없음으로 본다. 5xx·끊김은 과금됐을 수 있음 → relay-core가 추정 비용 청구
      throw e;
    }
    const b = await res.json(), d = b && Array.isArray(b.data) && b.data[0];
    if(!d || typeof d.b64_json !== 'string') throw new Error('provider bad response');
    return {b64: d.b64_json, mime: 'image/png', requestId: res.headers.get('x-request-id') || undefined};   // costUsd: usage→요율 환산은 [확인 필요]
  }
};
