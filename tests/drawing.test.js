'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/c_draw.js'), 'utf8')+'\n'+fs.readFileSync(path.join(__dirname, '../src/c_wall.js'), 'utf8');
function app(){
  const p = {room:{w:6000,d:4000,h:2700},parts:[],draw:{plan:{rect:[0,0,.5,.36],ar:1,mmw:10000,how:'user',wall:'top'}}};
  let roomWrites=0;
  const ctx={S:{cur:p,dirty:false},ROOMDIM:{w:{lo:600,hi:8000},d:{lo:600,hi:6000},h:{lo:1800,hi:3500}},POST:{w:40},
    clone:o=>JSON.parse(JSON.stringify(o)),num:(v,d=0)=>Number.isFinite(Number(v))?Number(v):d,fmt:String,clamp:(v,lo,hi)=>Math.max(lo,Math.min(hi,v)),
    $:()=>null,inWork:()=>false,setRoom:o=>{roomWrites++;Object.assign(p.room,o);return true;},V:{ok:false},toast(){},changed(){},console};
  vm.createContext(ctx);
  vm.runInContext(source+'\nrenderDraw=()=>{};dwgCrop=()=>{};globalThis.api={DRAW,dwgCalibration,dwgDims,dwgDimSpec,dwgSettle,dwgProposal,dwgApply,dwgPending,dwgValidateWalls,dwgWire,DSLOT,eFront,dwgCur,dwgWant,dwgRunSignature,dwgRunCommit,dwgImages,wallParse,wallValid,wallBoxes,wallCandidate,wallWant,wallAttach,wallFront};',ctx);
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

function wallFile(){return {unit:'mm',wall_height:2700,room:[0,0,5000,3600],front:'top',walls:[{group:'구조벽',rect:[0,0,5000,100]}],openings:[{name:'출입문',rect:[1000,-10,1900,110],sill:0,head:2100}]};}
test('four elevation slots keep all images and selected front independently',()=>{
  const {a,p}=app();assert.equal(a.DSLOT.length,4);
  for(const [i,key]of Array.from(a.DSLOT.entries()))p.draw[key]={rect:[0,0,.5,.27],ar:1,mmw:10000,how:'user',img:'image-'+i};
  p.draw.front='elev3';assert.equal(a.eFront(p),'elev3');a.DRAW.tab='elev';a.DRAW.es='elev4';assert.equal(a.dwgCur(),'elev4');
  assert.equal(a.dwgImages(p).length,4);assert.equal(a.dwgProposal('elev4').valid,false);assert.equal(a.dwgProposal('elev3').valid,true);
});
test('JSON parsing validates measured opening heights and saved malformed walls stay invalid',()=>{
  const {a}=app(), file=wallFile();let r=a.wallParse(JSON.stringify(file));assert.equal(r.ok,true);assert.equal(a.wallValid(r.data),true);
  delete file.openings[0].head;r=a.wallParse(JSON.stringify(file));assert.equal(r.ok,false);
  assert.equal(a.wallValid({on:true,walls:'broken'}),false);
});
test('JSON opening subtraction produces real holes without duplicate solid volume',()=>{
  const {a}=app(),r=a.wallParse(JSON.stringify(wallFile())),boxes=a.wallBoxes(r.data);
  const volume=boxes.reduce((sum,b)=>sum+(b.x1-b.x0)*(b.z1-b.z0)*(b.y1-b.y0),0);
  assert.equal(volume,5000*100*2700-900*100*2100);
  for(const b of boxes)assert.ok(!(b.x0<1900&&b.x1>1000&&b.z0<3610&&b.z1>3490&&b.y0<2100&&b.y1>0));
});
test('JSON candidate import leaves current applied wall geometry unchanged until reviewed commit',async()=>{
  const {a,p}=app(),active=a.wallParse(JSON.stringify(wallFile())).data;active.on=true;p.walls=active;
  a.DRAW.own=p;const before=JSON.stringify(p.walls),file=wallFile();file.wall_height=2600;
  await a.wallAttach({name:'new-wall.json',size:100,text:async()=>JSON.stringify(file)});
  assert.equal(JSON.stringify(p.walls),before);assert.equal(p.wallDraft.h,2600);assert.equal(p.wallDraft.on,false);assert.equal(p.room.h,2700);
  const sig=a.dwgRunSignature(p);assert.equal(a.dwgRunCommit(p,sig,false),true);assert.equal(p.wallDraft,undefined);assert.equal(p.walls.on,true);assert.equal(p.walls.h,2600);assert.equal(p.room.h,2600);
});
test('reviewed JSON replacement requires explicit permission before clearing manual walls',()=>{
  const {a,p}=app();p.room.walls=[wall()];p.wallDraft=a.wallParse(JSON.stringify(wallFile())).data;
  const sig=a.dwgRunSignature(p);assert.equal(a.dwgRunCommit(p,sig,false),false);assert.equal(p.room.walls.length,1);
  assert.equal(a.dwgRunCommit(p,sig,true),true);assert.equal(p.room.walls.length,0);assert.equal(p.walls.on,true);
});
test('changed review signature prevents JSON dimensions applying from a stale dialog',()=>{
  const {a,p,roomWrites}=app();p.wallDraft=a.wallParse(JSON.stringify(wallFile())).data;
  const sig=a.dwgRunSignature(p);p.wallDraft.front='right';assert.equal(a.dwgRunCommit(p,sig,false),false);assert.equal(roomWrites(),0);
});
test('JSON geometry expansion refuses more than 4000 generated pieces',()=>{
  const {a}=app(),W={h:2700,room:[0,0,2000,2000],front:'top',walls:[],opens:[]};
  for(let i=0;i<300;i++)W.walls.push({g:0,r:[0,0,2000,100]});
  for(let i=0;i<100;i++)W.opens.push({n:'opening',r:[i*20+5,0,i*20+10,100],sill:0,head:2700});
  assert.equal(a.wallBoxes(W).length,0);assert.match(a.wallBoxes.lastError,/4,000/);
});
