'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/c_draw.js'), 'utf8');
function app(){
  const p = {room:{w:6000,d:4000,h:2700},parts:[],draw:{plan:{rect:[0,0,.5,.36],ar:1,mmw:10000,how:'user',wall:'top'}}};
  let roomWrites=0;
  const ctx={S:{cur:p,dirty:false},ROOMDIM:{w:{lo:600,hi:8000},d:{lo:600,hi:6000},h:{lo:1800,hi:3500}},POST:{w:40},
    clone:o=>JSON.parse(JSON.stringify(o)),num:(v,d=0)=>Number.isFinite(Number(v))?Number(v):d,fmt:String,clamp:(v,lo,hi)=>Math.max(lo,Math.min(hi,v)),
    setRoom:o=>{roomWrites++;Object.assign(p.room,o);return true;},V:{ok:false},toast(){},changed(){},console};
  vm.createContext(ctx);
  vm.runInContext(source+'\nrenderDraw=()=>{};dwgCrop=()=>{};globalThis.api={DRAW,dwgCalibration,dwgDims,dwgDimSpec,dwgSettle,dwgProposal,dwgApply,dwgPending,dwgValidateWalls,dwgWire};',ctx);
  return {a:ctx.api,p,roomWrites:()=>roomWrites};
}
function wall(){return {id:'wall-1',x1:0,z1:0,x2:5000,z2:0,thickness:100,height:2700,openings:[{id:'door-1',type:'door',offset:100,width:900,height:2100,sill:0}]};}

test('two-point calibration uses Euclidean pixel distance and actual known millimetres',()=>{
  const {a}=app();const c=a.dwgCalibration([{x:0,y:0},{x:300,y:400}],1000,1000);
  assert.equal(c.pixels,500);assert.equal(c.mmw,2000);
});
test('calibration rejects coincident, too-close, missing and non-positive baselines',()=>{
  const {a}=app();
  assert.equal(a.dwgCalibration([{x:0,y:0},{x:0,y:0}],1000,1000),null);
  assert.equal(a.dwgCalibration([{x:0,y:0},{x:7,y:0}],1000,1000),null);
  assert.equal(a.dwgCalibration([{x:0,y:0},{x:300,y:400}],0,1000),null);
  assert.equal(a.dwgCalibration([{x:0,y:0},{x:300,y:400}],-1,1000),null);
  assert.equal(a.dwgCalibration([{x:0,y:0}],1000,1000),null);
  assert.equal(a.dwgCalibration([{x:NaN,y:0},{x:300,y:400}],1000,1000),null);
});
test('detected rectangle and manually edited dimensions remain candidates until explicit application',()=>{
  const {a,p,roomWrites}=app(), before=JSON.stringify(p.room);
  a.dwgSettle('plan');assert.equal(roomWrites(),0);assert.equal(JSON.stringify(p.room),before);
  a.dwgDimSpec('plan',0).apply(5500);assert.equal(roomWrites(),0);assert.equal(JSON.stringify(p.room),before);
  assert.equal(a.dwgProposal('plan').dims[0],5500);assert.equal(a.dwgPending('plan'),true);
  assert.equal(a.dwgApply('plan'),true);assert.equal(roomWrites(),1);assert.equal(p.room.w,5500);assert.equal(p.room.d,3960);assert.equal(a.dwgPending('plan'),false);
});
test('out-of-range drawing proposal cannot apply to project space',()=>{
  const {a,p,roomWrites}=app();p.draw.plan.mmw=20000;
  assert.equal(a.dwgProposal('plan').valid,false);assert.equal(a.dwgApply('plan'),false);assert.equal(roomWrites(),0);assert.equal(p.room.w,6000);
});
test('review proposal lists parts that would exceed new room instead of silently shrinking them',()=>{
  const {a,p}=app();p.parts=[{id:'post',type:'post',x:5900,h:2800},{id:'shelf',type:'shelf',x:4900,w:800,y:1800}];
  const before=JSON.stringify(p.parts), q=a.dwgProposal('plan');
  assert.equal(q.valid,true);assert.equal(q.outside.length,2);assert.equal(JSON.stringify(p.parts),before);
});
test('wall registration accepts measured angled walls and interior openings',()=>{
  const {a,p}=app(), w=wall();assert.equal(a.dwgValidateWalls(p.room,[w]).length,0);
  w.x2=4000;w.z2=3000;assert.equal(a.dwgValidateWalls(p.room,[w]).length,0);
});
test('wall registration rejects zero length, out-of-room and missing measured dimensions',()=>{
  const {a,p}=app();let w=wall();w.x2=0;assert.ok(a.dwgValidateWalls(p.room,[w]).length);
  w=wall();w.x2=7000;assert.ok(a.dwgValidateWalls(p.room,[w]).length);
  w=wall();w.thickness=null;assert.ok(a.dwgValidateWalls(p.room,[w]).length);
  w=wall();w.height=3000;assert.ok(a.dwgValidateWalls(p.room,[w]).length);
});
test('openings reject overflow, overlap, floating doors and duplicate identifiers',()=>{
  const {a,p}=app();let w=wall();w.openings[0].width=6000;assert.ok(a.dwgValidateWalls(p.room,[w]).length);
  w=wall();w.openings.push({id:'window',type:'window',offset:500,width:500,height:1000,sill:500});assert.ok(a.dwgValidateWalls(p.room,[w]).some(e=>/겹칩니다/.test(e)));
  w=wall();w.openings[0].sill=100;assert.ok(a.dwgValidateWalls(p.room,[w]).some(e=>/출입문 하단/.test(e)));
  w=wall();w.openings.push({...w.openings[0],offset:2000});assert.ok(a.dwgValidateWalls(p.room,[w]).some(e=>/중복/.test(e)));
});
test('drawing pointercancel restores the exact candidate rectangle and never applies room dimensions',()=>{
  const {a,p,roomWrites}=app(),handlers={};
  p.draw.plan.rect=[.1,.1,.8,.8];const before=JSON.stringify(p.draw.plan.rect);
  a.DRAW.mem.plan={cv:{width:1000,height:1000},A:{vs:[],hs:[]},roi:{x:0,y:0,w:1000,h:1000}};
  const view={style:{},addEventListener:(name,fn)=>{handlers[name]=fn;},getBoundingClientRect:()=>({left:0,top:0,width:1000,height:1000}),setPointerCapture(){}};
  a.dwgWire(view,'plan');
  handlers.pointerdown({button:0,clientX:100,clientY:300,pointerId:1});
  handlers.pointermove({clientX:150,clientY:300});assert.notEqual(JSON.stringify(p.draw.plan.rect),before);
  handlers.pointercancel({pointerId:1});assert.equal(JSON.stringify(p.draw.plan.rect),before);assert.equal(roomWrites(),0);
});
