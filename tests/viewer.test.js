const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function viewer(){
  const context = {ArrayBuffer, DataView, Uint8Array, TextDecoder, Map, Set, Math, Number, Promise,
    S:{catalog:[],cur:{parts:[],cameras:[]}}, MM:.001, POST:{w:40,d:30,gap:10}, GLASS:{}, THICK:{},
    num:(v,d=0)=>Number.isFinite(Number(v))?Number(v):d, clamp:(v,a,b)=>Math.min(b,Math.max(a,v)),
    rid:()=> 'camera-test', lightingLength:p=>p.ledLength || 0, THREE:{Vector2:class{}}};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/b_view.js'),'utf8')+'\nthis.viewerAPI={V,wallSegments,checkedGlb};',context);
  return context.viewerAPI;
}
function glb(json){
  let bytes=Buffer.from(JSON.stringify(json)); bytes=Buffer.concat([bytes,Buffer.alloc((4-bytes.length%4)%4,32)]);
  const result=new ArrayBuffer(20+bytes.length), view=new DataView(result);
  view.setUint32(0,0x46546c67,true);view.setUint32(4,2,true);view.setUint32(8,result.byteLength,true);
  view.setUint32(12,bytes.length,true);view.setUint32(16,0x4e4f534a,true);new Uint8Array(result,20).set(bytes);
  return result;
}
test('door and overlapping window openings remove the exact wall surface area',()=>{
  const {wallSegments}=viewer(), base={x1:0,z1:0,x2:4000,z2:0,thickness:120,height:2700};
  const area=rows=>rows.reduce((s,r)=>s+(r.end-r.start)*r.height,0);
  const door=wallSegments({...base,openings:[{type:'door',offset:1000,width:900,height:2100}]},2700);
  assert.equal(area(door),4000*2700-900*2100);assert.equal(door.length,3);
  const windows=wallSegments({...base,openings:[{type:'window',offset:1000,width:900,height:800,sill:900},{type:'window',offset:1200,width:900,height:800,sill:1000}]},2700);
  assert.equal(area(windows),4000*2700-(2*900*800-700*700));
  assert(windows.every(r=>r.height>0));
  const diagonal=wallSegments({...base,x2:3000,z2:4000,openings:[]},2700);
  assert.equal(area(diagonal),5000*2700);
});
test('GLB checks reject external resources, animations, invalid headers and excessive geometry',()=>{
  const {checkedGlb}=viewer();assert(checkedGlb(glb({asset:{version:'2.0'}})));
  assert.throws(()=>checkedGlb(glb({buffers:[{uri:'https://external.invalid/model.bin'}]})),/외부/);
  assert.throws(()=>checkedGlb(glb({images:[{uri:'textures/wood.jpg'}]})),/외부/);
  assert.throws(()=>checkedGlb(glb({skins:[{}]})),/움직임/);
  assert.throws(()=>checkedGlb(glb({animations:[{}]})),/움직임/);
  assert.throws(()=>checkedGlb(glb({accessors:[{type:'VEC3',count:1600000}]})),/복잡/);
  const corrupt=glb({asset:{version:'2.0'}});new DataView(corrupt).setUint32(8,0,true);
  assert.throws(()=>checkedGlb(corrupt),/GLB/);
});
test('large model import is rejected before reading the entire file',async()=>{
  const {V}=viewer();let read=false;
  await assert.rejects(V.importModel({name:'large.glb',size:6*1024*1024,arrayBuffer(){read=true;}}),/5MB/);
  assert.equal(read,false);
});
test('fixed model axes cannot silently stretch and explicitly permitted axes can',()=>{
  const {V}=viewer(), part={type:'shelf',w:1000,d:400,model:{format:'glb',data:'sample',nominal:{w:900,h:20,d:400},stretchAxes:[]}};
  assert.equal(V.modelStatus(part).status,'fixed');
  V.modelCache.set('sample',{status:'ready'});part.model.stretchAxes=['w'];
  assert.equal(V.modelStatus(part).status,'ready');
  part.d=450;assert.equal(V.modelStatus(part).status,'fixed');
  assert.equal(V.modelStatus({type:'shelf',model:null,modelRef:'stale-reference'}).status,'procedural');
});
test('failed PNG capture restores renderer, camera and original selection visibility',()=>{
  for(const failingStep of ['render','encode']){
    const {V}=viewer();let size={x:800,y:500},pixel=2;
    const vector=a=>({a,toArray(){return this.a.slice()},fromArray(v){this.a=v.slice()}});
    Object.assign(V,{ok:true,r:{getSize(){return {...size}},getPixelRatio(){return pixel},setPixelRatio(v){pixel=v},setSize(x,y){size={x,y}},render(){if(failingStep==='render')throw Error('capture failure')}},
      cam:{position:vector([1,2,3]),aspect:1.6,fov:36,updateProjectionMatrix(){}},controls:{target:vector([0,1,0]),update(){}},mode:'design',
      selObjs:[{visible:false},{visible:true}],markG:{visible:false},canvas:{toDataURL(){throw Error('capture failure')}}});
    assert.throws(()=>V.snap(1920,1080),/capture failure/);
    assert.equal(pixel,2);assert.deepEqual(size,{x:800,y:500});assert.equal(V.cam.aspect,1.6);assert.equal(V.cam.fov,36);
    assert.deepEqual(V.selObjs.map(x=>x.visible),[false,true]);assert.equal(V.markG.visible,false);
    assert.equal(V.putCam({pos:[NaN,0,0],tgt:[0,0,0]}),false);
  }
});
test('pinned legacy GLTF loader syntax and exported API match the Three.js version',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../vendor/GLTFLoader.r147.js'),'utf8');
  assert.doesNotThrow(()=>new Function(source));assert(source.includes('THREE.GLTFLoader = GLTFLoader'));
});
