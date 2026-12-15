'use strict';
/* 휴대폰 세로(폭 480 이하) 3D 화면: 캔버스 360px 이상, 칸 폭 막대·안내·렌더링 조절은 캔버스 밖 줄, 시점 버튼·머리 메뉴 줄바꿈.
   실제 높이·겹침은 헤드리스 Chrome 390×844로 측정(changelog). 여기서는 규칙이 1280 화면에 닿지 않는 480 이하 묶음 안에 있는지 확인한다 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const head = fs.readFileSync(path.join(__dirname, '../src/head.html'), 'utf8');
test('phone layout rules live only inside the max-width:480px block', () => {
  const m = /@media \(max-width:480px\)\{(\.top\{[^\n]*?)\} \/\* 휴대폰 세로/.exec(head);
  assert.ok(m, 'one 480px block');
  const b = m[1];
  assert.match(b, /\.design \.stage-body:not\(\.video\) #gl\{position:relative;inset:auto;flex:none;height:max\(360px,50dvh\)\}/);
  assert.match(b, /\.design \.stage-body \.ctx\{order:-1;position:relative/);
  assert.match(b, /\.design \.stage-body \.hint\{position:static/);
  assert.match(b, /\.design \.stage-body \.rpanel\{position:relative/);
  assert.match(b, /\.stage \.stage-bar \.cams\{flex-wrap:wrap;overflow-x:visible\}/);
  assert.match(b, /\.nav\{order:3;flex-basis:100%;flex-wrap:wrap/);
});
