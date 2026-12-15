'use strict';
/* 기능 B: 남아 있는 겹침의 자리(overlap)와 자유 배치 부품 ↔ 포스트 겹침 검사 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/a_core.js'), 'utf8').split('/* ───────── 이미지:')[0];
function app(){
  const ctx = {console, Date, Math};
  vm.createContext(ctx);
  vm.runInContext(source + '\nglobalThis.api={S,reconcileAssembly,validateDesign,proposalMove,estimate,overlapMarks,setBayWidth,addBay,bays};})();', ctx);
  return ctx.api;
}
const catalogue = () => [{id:'post',key:'post',code:'POST',name:'샘플 포스트',unit:'M',price:100,sample:true},{id:'shelf',key:'shelf-wood',code:'SHELF',name:'샘플 선반',unit:'EA',price:1000,sample:true}];
const project = () => ({room:{w:3000,d:1800,h:2700},parts:[{id:'L',type:'post',x:200,h:2400,code:'POST',finish:'titanium'},{id:'R',type:'post',x:1100,h:2400,code:'POST',finish:'titanium'},{id:'S',type:'shelf',x:220,w:860,y:1800,d:400,mat:'wood',code:'SHELF',finish:'titanium'}],acc:[]});
const plain = x => JSON.parse(JSON.stringify(x));

test('free shelf crossing a post is a collision with the post (was 0 errors)', () => {
  const a = app(); a.S.catalog = catalogue(); const p = project();
  p.parts.push({id:'F',type:'shelf',x:1000,w:400,y:1200,d:400,mat:'wood',code:'SHELF',finish:'titanium',attachmentMode:'free'});
  const r = a.validateDesign(p), c = r.errors.filter(e => e.code === 'collision');
  assert.equal(c.length, 1); assert.equal(c[0].partId, 'F'); assert.equal(c[0].relatedPartId, 'R');
  assert.match(c[0].message, /POST/);
  assert.deepEqual(plain(c[0].overlap), {x0:1080,x1:1120,y0:1178,y1:1200,w:40,h:22});
});
test('parts attached between their own posts touch but do not collide', () => {
  const a = app(); a.S.catalog = catalogue(); const p = project(); a.reconcileAssembly(p);
  assert.equal(a.validateDesign(p).errors.filter(e => /collision/.test(e.code)).length, 0);
});
test('free shelf above post height does not collide with the post', () => {
  const a = app(); a.S.catalog = catalogue(); const p = project(); p.room.h = 2700;
  p.parts.push({id:'F',type:'shelf',x:1000,w:400,y:2600,d:400,mat:'wood',code:'SHELF',attachmentMode:'free'});
  assert.equal(a.validateDesign(p).errors.filter(e => e.code === 'collision').length, 0);
});
test('free drawer crossing a post collides with the post', () => {
  const a = app(); a.S.catalog = catalogue(); const p = project();
  p.parts.push({id:'DR',type:'drawer',x:1000,w:400,y:150,h:560,d:450,rows:3,mat:'wood',code:'DR',attachmentMode:'free'});
  const c = a.validateDesign(p).errors.filter(e => e.code === 'collision');
  assert.equal(c.length, 1); assert.equal(c[0].partId, 'DR'); assert.equal(c[0].relatedPartId, 'R');
  assert.deepEqual(plain(c[0].overlap), {x0:1080,x1:1120,y0:150,y1:710,w:40,h:560});
});
test('touch tolerance: 0.5mm into a post is contact, 0.6mm is a collision', () => {
  const a = app(); a.S.catalog = catalogue(); const face = 1100 - 20;   /* R 포스트 왼쪽 면 x 1080 */
  const edge = d => { const p = project(); p.parts.push({id:'F',type:'shelf',x:face + d - 400,w:400,y:1200,d:400,mat:'wood',code:'SHELF',attachmentMode:'free'}); return a.validateDesign(p).errors.filter(e => e.code === 'collision').length; };
  assert.equal(edge(0), 0); assert.equal(edge(.5), 0); assert.equal(edge(.6), 1);
});
test('shrinking a bay onto a free shelf fails with the overlap reason; an old overlap elsewhere does not block other bays', () => {
  const a = app(); a.S.catalog = catalogue(); const p = project(); a.reconcileAssembly(p);
  p.parts.push({id:'R2',type:'post',x:2000,h:2400,code:'POST'});
  p.parts.push({id:'F',type:'shelf',x:1120,w:860,y:1200,d:400,mat:'wood',code:'FREE',attachmentMode:'free'});
  assert.equal(a.validateDesign(p).errors.filter(e => /collision/.test(e.code)).length, 0);
  const before = JSON.stringify(p);
  assert.equal(a.setBayWidth(p, 1, 800), false);
  assert.match(a.setBayWidth.lastError, /^칸 폭을 바꿀 수 없습니다\. 선반 FREE: 포스트\(POST\)와 겹칩니다/);
  assert.equal(JSON.stringify(p), before, 'failed change leaves the project untouched');
  /* 옛 겹침 1건(F ↔ R2)이 남아 있어도 다른 칸의 폭 변경과 칸 추가는 된다 */
  p.parts.find(q => q.id === 'F').x = 1150;
  assert.equal(a.validateDesign(p).errors.filter(e => e.code === 'collision').length, 1);
  assert.equal(a.setBayWidth(p, 0, 800), true); assert.equal(a.setBayWidth.lastError, '');
  assert.equal(a.bays(p)[0].w, 800);
  assert.equal(a.addBay(p, 800), true, a.addBay.lastError);
  assert.equal(a.validateDesign(p).errors.filter(e => e.code === 'collision').length, 1, 'the old overlap is still reported, not hidden');
});
test('moving a free shelf onto a post is now blocked', () => {
  const a = app(); a.S.catalog = catalogue(); const p = project();
  p.parts.push({id:'F',type:'shelf',x:1200,w:400,y:1200,d:400,mat:'wood',code:'SHELF',finish:'titanium',attachmentMode:'free'});
  assert.equal(a.validateDesign(p).errors.filter(e => e.code === 'collision').length, 0);
  const r = a.proposalMove(p, 'F', {x:1000});
  assert.equal(r.valid, false); assert.ok(r.newErrors.some(e => e.code === 'collision' && e.relatedPartId === 'R'));
  const post = a.proposalMove(p, 'R', {x:1300});
  assert.equal(post.valid, false, 'moving a post onto a free shelf is blocked too');
});
test('solid and post collisions carry the overlap rectangle; overlapMarks lists both parts', () => {
  const a = app(); a.S.catalog = catalogue(); const p = project(); a.reconcileAssembly(p);
  p.parts.push({...p.parts[2], id:'S2', y:1790});
  p.parts.push({id:'P3',type:'post',x:1120,h:2400,code:'POST'});
  const v = a.validateDesign(p), col = v.errors.find(e => e.code === 'collision' && e.relatedPartId === 'S2');
  assert.deepEqual(plain(col.overlap), {x0:220,x1:1080,y0:1778,y1:1790,w:860,h:12});
  const pc = v.errors.find(e => e.code === 'post-collision');
  assert.deepEqual(plain(pc.overlap), {x0:1100,x1:1120,y0:0,y1:2400,w:20,h:2400});
  const marks = a.overlapMarks(v);
  assert.ok(marks.length >= 2); assert.ok(marks.every(m => m.aId && m.bId && m.overlap));
  assert.ok(marks.some(m => m.aId === 'S' && m.bId === 'S2'));
});
test('overlap results never enter estimate unresolved', () => {
  const a = app(); a.S.catalog = catalogue(); const p = project();
  p.parts.push({id:'F',type:'shelf',x:1000,w:400,y:1200,d:400,mat:'wood',code:'SHELF',finish:'titanium',attachmentMode:'free'});
  const e = a.estimate(p);
  assert.ok(!e.unresolved.some(u => /겹/.test(u.reason || '')));
});
