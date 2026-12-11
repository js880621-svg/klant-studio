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
  return Object.assign(context.viewerAPI,{context});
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
test('compressed GLB the bundled loader cannot decode is refused with a plain reason',()=>{
  const {checkedGlb}=viewer();
  assert.throws(()=>checkedGlb(glb({extensionsUsed:['EXT_meshopt_compression'],extensionsRequired:['EXT_meshopt_compression']})),/압축.*meshopt/);
  assert.throws(()=>checkedGlb(glb({extensionsUsed:['KHR_draco_mesh_compression'],extensionsRequired:['KHR_draco_mesh_compression']})),/압축.*Draco/);
  assert.throws(()=>checkedGlb(glb({extensionsUsed:['KHR_draco_mesh_compression']})),/압축.*Draco/);
});
// A meshopt file may keep the uncompressed data in a "fallback" buffer. The bundled loader reads that buffer when it has no decoder.
const fallbackBuffer=data=>Object.assign({byteLength:36,extensions:{EXT_meshopt_compression:{fallback:true}}},data?{uri:'data:application/octet-stream;base64,'+Buffer.alloc(36).toString('base64')}:{});
test('optional meshopt data whose fallback buffer is empty is refused as compressed, not as an external file',()=>{
  const {checkedGlb}=viewer();
  assert.throws(()=>checkedGlb(glb({extensionsUsed:['EXT_meshopt_compression'],buffers:[{byteLength:36},fallbackBuffer(false)]})),/압축.*meshopt/);
});
test('GLB that really carries an uncompressed fallback beside optional meshopt data is still accepted',()=>{
  const {checkedGlb}=viewer();
  assert(checkedGlb(glb({extensionsUsed:['EXT_meshopt_compression'],buffers:[{byteLength:36},fallbackBuffer(true)]})));
  assert(checkedGlb(glb({extensionsUsed:['KHR_materials_unlit','KHR_texture_transform']})));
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
test('imported walls take precedence without adding manual walls or the legacy shell',()=>{
  const {V,context}=viewer();
  const position=()=>({x:0,y:0,z:0,set(x,y,z){Object.assign(this,{x,y,z})}});
  class Group{constructor(){this.children=[];this.userData={};this.position=position();}add(...items){this.children.push(...items);}remove(o){this.children=this.children.filter(x=>x!==o);}traverse(f){f(this);this.children.forEach(x=>x.traverse(f));}}
  class Mesh extends Group{constructor(geometry,material){super();this.geometry=geometry;this.material=material;this.rotation={};}}
  class Geometry{constructor(...dims){this.dims=dims;this.attributes={uv:{count:0}};}dispose(){}}
  class Material{constructor(o){Object.assign(this,o);this.userData={};}}
  class Light extends Group{constructor(){super();this.target={position:position()};this.shadow={mapSize:{set(){}},camera:{}};}}
  Object.assign(context.THREE,{Group,Mesh,LineSegments:Mesh,MeshStandardMaterial:Material,MeshBasicMaterial:Material,LineBasicMaterial:Material,PlaneGeometry:Geometry,BoxGeometry:Geometry,CircleGeometry:Geometry,EdgesGeometry:Geometry,SpotLight:Light,PointLight:Light});
  context.WALLS={white:['White','#fff']};context.col=x=>x;context.floorTex=()=>({repeat:{set(){}}});
  let calls=0;context.wallBoxes=()=>{calls++;return [{x0:-100,x1:4100,y0:0,y1:2700,z0:-120,z1:0,far:true}]};
  context.S.cur={wall:'white',room:{w:4000,d:3000,h:2700,walls:[{id:'manual',x1:0,z1:0,x2:4000,z2:0,thickness:120,height:2700}]},walls:{on:true}};
  Object.assign(V,{ctx:{mats:new Map()},roomG:new Group(),lightsG:new Group(),world:new Group(),key:{position:position(),target:{position:position()},shadow:{camera:{updateProjectionMatrix(){}}}},spots:[],applyMode(){}});
  V.buildRoom();assert.equal(calls,1);assert.equal(V.wallSource(context.S.cur),'imported');
  assert.equal(V.wallG.children.length,1);assert.equal(V.wallG.children[0].userData.side.far,true);
  assert.equal(V.shell.children.length,0);assert(!V.roomG.children.some(o=>o.userData.kind==='wall'||o.userData.wallId==='manual'));
  context.S.cur.walls.on=false;assert.equal(V.wallSource(context.S.cur),'manual');
  context.S.cur.room.walls=[];assert.equal(V.wallSource(context.S.cur),'rectangular');
});
test('perimeter wall culling follows the camera and restores all walls from inside',()=>{
  const {V,context}=viewer();context.S.cur.room={w:4000,d:3000,h:2700};
  V.world={position:{x:-2}};V.cam={position:{x:0,z:4}};
  V.wallG={children:['near','far','left','right'].map(k=>({userData:{side:{[k]:true}},visible:true}))};
  V.cullWalls();assert.deepEqual(V.wallG.children.map(o=>o.visible),[false,true,true,true]);
  V.cam.position={x:-3,z:1};V.cullWalls();assert.deepEqual(V.wallG.children.map(o=>o.visible),[true,true,false,true]);
  V.cam.position={x:0,z:1};V.cullWalls();assert(V.wallG.children.every(o=>o.visible));
});
