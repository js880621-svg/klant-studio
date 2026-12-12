'use strict';
// AI 시험용 가짜 PNG: 서명 + IHDR(가로·세로)만 담는다(픽셀은 해석하지 않는다). size를 주면 그 바이트 수까지 0으로 채운다.
function png(w, h, size){
  const head = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52];
  const u = new Uint8Array(Math.max(33, size || 0)); u.set(head);
  const v = new DataView(u.buffer); v.setUint32(16, w); v.setUint32(20, h); u[24] = 8; u[25] = 6;
  return u;
}
module.exports = {png};
