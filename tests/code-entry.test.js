'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/a_core.js'), 'utf8').split('/* ───────── 이미지:')[0];
function app(){
  const ctx = {Date, Math}; vm.createContext(ctx);
  vm.runInContext(source + '\nglobalThis.api={S,parseToken,parseCodes,matchItems,proposeCatalogPlacement,swapPart,bays,estimate,validateDesign};})();', ctx);
  const a = ctx.api;
  a.S.catalog = [
    {id:'post',code:'P-01',key:'post',dim:2400,unit:'M',price:100,sample:true},
    {id:'wood',code:'S-W',key:'shelf-wood',name:'샘플 목재 선반',dim:400,unit:'EA',price:1000,sample:true},
    {id:'metal',code:'S-M',key:'shelf-metal',dim:400,unit:'EA',price:1200,sample:true},
    {id:'hanger',code:'H-01',key:'hanger',dim:280,unit:'M',price:100,sample:true},
    {id:'drawer',code:'D-01',key:'drawer',dim:560,unit:'EA',price:2000,sample:true},
    {id:'led',code:'LED-01',key:'led',unit:'M',price:100,sample:true},
    {id:'acc',code:'A-01',key:'acc',unit:'EA',price:0,sample:true}
  ];
  return a;
}
const item = (a, id) => a.S.catalog.find(it => it.id === id);
const encode = value => JSON.stringify(value);
function project(){ return {room:{w:4000,d:1800,h:2700},parts:[],acc:[]}; }
function assembled(a){
  let p = a.proposeCatalogPlacement(project(), item(a,'post'), 0, null).project;
  p = a.proposeCatalogPlacement(p, item(a,'wood'), 0, null).project;
  return p;
}

test('execution requires exact punctuation-preserving code while search remains forgiving',()=>{
  const a=app();
  assert.equal(a.parseToken('  s-w  ').item.id,'wood');
  for(const input of ['SW','S','목재','샘플 목재 선반']){ const r=a.parseToken(input);assert.equal(r.item,null,input);assert.match(r.why,/등록되지 않은/); }
  assert.equal(a.matchItems('SW')[0].id,'wood');
  a.S.catalog.push({...item(a,'wood'),id:'plain',code:'SW'});
  assert.equal(a.parseToken('SW').item.id,'plain');
  assert.equal(a.parseToken('S-W').item.id,'wood');
});
test('case-insensitive duplicate codes are rejected rather than selecting the first item',()=>{
  const a=app();a.S.catalog.push({...item(a,'wood'),id:'duplicate',code:'s-w'});
  for(const input of ['S-W','s-w*2@2']){const r=a.parseToken(input);assert.equal(r.item,null);assert.match(r.why,/중복/);}
});
test('comma-separated complete codes retain explicit quantity and one-based bay',()=>{
  const a=app(), rows=a.parseCodes('S-W*2@2, H-01@1, A-01');
  assert.equal(rows.length,3);assert.equal(rows[0].item.id,'wood');assert.equal(rows[0].qty,2);assert.equal(rows[0].bay,2);
  assert.equal(rows[0].qtySpecified,true);assert.equal(rows[0].baySpecified,true);
  assert.equal(rows[1].qty,1);assert.equal(rows[1].bay,1);assert.equal(rows[2].bay,null);
  assert.equal(a.parseCodes('S-W H-01')[0].item,null,'whitespace does not silently split an unknown code');
});
test('invalid quantities, bay numbers, and malformed repeated suffixes never execute',()=>{
  const a=app();
  for(const value of ['0','-1','1.5','21','99999999999999999999']){const r=a.parseToken('S-W*'+value);assert.equal(r.item,null,value);assert.match(r.why,/수량/);}
  for(const value of ['0','-1','1.5','99999999999999999999']){const r=a.parseToken('S-W@'+value);assert.equal(r.item,null,value);assert.match(r.why,/칸 번호/);}
  for(const value of ['S-W*','S-W@','S-W*2*3','S-W@2@3','S-W@2*2','S-W**2','S-W*2@2*3']){const r=a.parseToken(value);assert.equal(r.item,null,value);assert.match(r.why,/형식/);}
  assert.equal(a.parseToken('S-W*20').qty,20);
});
test('literal registered suffix characters take priority over command grammar',()=>{
  const a=app();a.S.catalog.push({...item(a,'wood'),id:'literal',code:'S-W*2@2'});
  const literal=a.parseToken('s-w*2@2');assert.equal(literal.item.id,'literal');assert.equal(literal.qty,1);assert.equal(literal.bay,null);
  const more=a.parseToken('S-W*2@2*3@1');assert.equal(more.item.id,'literal');assert.equal(more.qty,3);assert.equal(more.bay,1);
});
test('pure proposals add shared posts and put modules in the requested bay with exact references',()=>{
  const a=app(), empty=project(), before=encode(empty);
  let r=a.proposeCatalogPlacement(empty,item(a,'post'),0,null);assert.equal(r.valid,true);assert.equal(encode(empty),before);assert.equal(r.project.parts.length,2);
  const firstIds=r.project.parts.map(q=>q.id);r=a.proposeCatalogPlacement(r.project,item(a,'post'),0,null);
  assert.equal(r.valid,true);assert.equal(r.project.parts.length,3);assert.equal(r.bayIndex,1);assert.equal(r.selection,null);
  assert.deepEqual(Array.from(r.project.parts.slice(0,2),q=>q.id),Array.from(firstIds));
  r=a.proposeCatalogPlacement(r.project,item(a,'wood'),1,null);
  assert.equal(r.valid,true);assert.equal(r.part.catalogId,'wood');assert.equal(r.selection,r.part.id);assert.equal(r.bayIndex,1);
  const bay=a.bays(r.project)[1];assert.equal(r.part.leftPostId,bay.a.id);assert.equal(r.part.rightPostId,bay.b.id);assert.equal(r.part.w,bay.w);
  assert.equal(a.validateDesign(r.project).valid,true);
});
test('rejected initial placement cannot leave automatic ghost posts or change selection data',()=>{
  const a=app();item(a,'wood').constraints={source:'샘플 시험 조건',fixed:{w:700}};
  const p=project(), before=encode(p), r=a.proposeCatalogPlacement(p,item(a,'wood'),0,'old');
  assert.equal(r.valid,false);assert.match(r.err,/고정 규격/);assert.equal(encode(p),before);assert.equal(encode(r.project),before);assert.equal(p.parts.length,0);
});
test('placement rejects nonexistent bays, stale catalog identities, and room boundaries atomically',()=>{
  const a=app(), p=assembled(a), before=encode(p);
  for(const index of [-1,1,1.5,'0']){const r=a.proposeCatalogPlacement(p,item(a,'wood'),index,null);assert.equal(r.valid,false);assert.match(r.err,/칸/);assert.equal(encode(p),before);}
  const stale={...item(a,'wood')};item(a,'wood').code='NEW-CODE';const missing=a.proposeCatalogPlacement(p,stale,0,null);assert.equal(missing.valid,false);assert.match(missing.err,/변경/);
  const narrow=project();narrow.room.w=960;const snapshot=encode(narrow), blocked=a.proposeCatalogPlacement(narrow,item(a,'post'),0,null);
  assert.equal(blocked.valid,false);assert.equal(encode(narrow),snapshot);assert.equal(encode(blocked.project),snapshot);assert.match(blocked.err,/경계/);
});
test('registered options, combinations, and mounting pitch block proposed placement',()=>{
  for(const constraints of [
    {finishes:['rosegold']}, {w:{min:500,max:800}}, {mountPitch:32}, {incompatibleKeys:['shelf-wood']}
  ]){
    const a=app(), p=assembled(a), before=encode(p);item(a,'metal').constraints={source:'샘플 시험 조건',...constraints};
    const r=a.proposeCatalogPlacement(p,item(a,'metal'),0,null);assert.equal(r.valid,false,encode(constraints));assert.ok(r.errors.length);assert.equal(encode(p),before);
  }
});
test('a displayed item snapshot cannot bypass newer registered constraints or missing identity',()=>{
  const a=app(),shown={...item(a,'wood')},p=project(),before=encode(p);
  item(a,'wood').constraints={source:'샘플 갱신 조건',fixed:{w:700}};
  const changed=a.proposeCatalogPlacement(p,shown,0,null);assert.equal(changed.valid,false);assert.match(changed.err,/고정 규격/);assert.equal(encode(p),before);
  a.S.catalog.push({code:'NO-ID',key:'acc',unit:'EA',price:0});
  const missing=a.proposeCatalogPlacement(p,a.S.catalog.at(-1),0,null);assert.equal(missing.valid,false);assert.match(missing.err,/ID/);assert.equal(encode(p),before);
});
test('LED proposals use selected or next available shelf and preserve pricing uncertainty',()=>{
  const a=app();let p=assembled(a), shelf=p.parts.find(q=>q.type==='shelf'), before=encode(p);
  let r=a.proposeCatalogPlacement(p,item(a,'led'),0,shelf.id);assert.equal(r.valid,true);assert.equal(encode(p),before);assert.equal(r.part.id,shelf.id);assert.equal(r.part.ledCatalogId,'led');assert.equal(r.part.ledCode,'LED-01');
  p=r.project;const none=a.proposeCatalogPlacement(p,item(a,'led'),0,shelf.id);assert.equal(none.valid,false);assert.match(none.err,/선반/);
  r=a.proposeCatalogPlacement(p,item(a,'wood'),0,null);p=r.project;r=a.proposeCatalogPlacement(p,item(a,'led'),0,shelf.id);
  assert.equal(r.valid,true);assert.notEqual(r.part.id,shelf.id);
  const invalid=assembled(a), target=invalid.parts.find(q=>q.type==='shelf');target.ledLength=0;const encoded=encode(invalid);
  const invalidLed=a.proposeCatalogPlacement(invalid,item(a,'led'),0,target.id);
  assert.equal(invalidLed.valid,false);assert.match(invalidLed.err,/조명 길이/);assert.equal(encode(invalid),encoded);assert.equal(encode(invalidLed.project),encoded);
  item(a,'acc').price=0;let acc=a.proposeCatalogPlacement(p,item(a,'acc'),0,null);assert.equal(acc.valid,true);assert.equal(acc.acc,true);assert.equal(a.estimate(acc.project).lines.find(l=>l.item.id==='acc').amount,0);
  item(a,'acc').price=null;assert.equal(a.estimate(acc.project).lines.find(l=>l.item.id==='acc').amount,null);
  acc=a.proposeCatalogPlacement(acc.project,item(a,'acc'),0,null);assert.equal(acc.project.acc[0].qty,2);
});
test('individual LED and accessory conditions block addition without inventing host-derived specifications',()=>{
  for(const id of ['led','acc']){
    const a=app(),p=assembled(a),selected=p.parts.find(q=>q.type==='shelf').id;
    item(a,id).constraints={source:'샘플 개별 조건',w:{max:100},incompatibleKeys:['shelf-wood']};
    const before=encode(p),catalogBefore=encode(a.S.catalog),r=a.proposeCatalogPlacement(p,item(a,id),0,selected);
    assert.equal(r.valid,false,id);assert.match(r.err,/개별 제작 조건.*전용 검증/);assert.equal(encode(p),before);assert.equal(encode(r.project),before);assert.equal(encode(a.S.catalog),catalogBefore);
  }
});
test('LED and accessory entries with empty or source-only conditions remain supported',()=>{
  for(const id of ['led','acc']) for(const rules of [{},{source:'샘플 출처만 등록'}]){
    const a=app(),p=assembled(a),selected=p.parts.find(q=>q.type==='shelf').id,before=encode(p);item(a,id).constraints=rules;
    const r=a.proposeCatalogPlacement(p,item(a,id),0,selected);assert.equal(r.valid,true,id+' '+encode(rules));assert.equal(encode(p),before);
    if(id==='led'){assert.equal(r.part.led,true);assert.equal(r.part.ledCatalogId,'led');}
    else {assert.equal(r.acc,true);assert.equal(r.project.acc[0].ref,'acc');assert.equal(r.project.acc[0].qty,1);}
  }
});
test('placement snapshots current models without copying binary content or altering the catalog',()=>{
  const a=app();item(a,'wood').model={format:'glb',ref:'shared-asset',nominal:{w:900,h:22,d:400},stretchAxes:['w'],data:'MODEL_BYTES'};
  item(a,'wood').brand='샘플 브랜드';item(a,'wood').modelName='샘플 모델';item(a,'wood').source='샘플 출처';
  const before=encode(a.S.catalog),r=a.proposeCatalogPlacement(project(),item(a,'wood'),0,null);
  assert.equal(r.valid,true);assert.equal(r.part.model.ref,'shared-asset');assert.equal(r.part.model.data,undefined);assert.equal(r.part.brand,'샘플 브랜드');assert.equal(encode(a.S.catalog),before);
  item(a,'wood').model.nominal.w=1000;assert.equal(r.part.model.nominal.w,900);
});
test('compatible replacements retain stable identity, position, links and current model metadata',()=>{
  const a=app(),p=assembled(a),old=p.parts.find(q=>q.type==='shelf'),position=encode([old.id,old.x,old.y,old.w,old.leftPostId,old.rightPostId,old.finish]);
  item(a,'metal').model={format:'glb',ref:'replacement',data:'MODEL_BYTES'};item(a,'metal').brand='샘플 교체 브랜드';
  const r=a.swapPart(p,old,item(a,'metal'));assert.equal(r.err,undefined);assert.equal(r.part.catalogId,'metal');assert.equal(r.part.mat,'metal');assert.equal(r.part.model.ref,'replacement');assert.equal(r.part.model.data,undefined);
  assert.equal(encode([r.part.id,r.part.x,r.part.y,r.part.w,r.part.leftPostId,r.part.rightPostId,r.part.finish]),position);assert.equal(r.part.brand,'샘플 교체 브랜드');
  const hanger=a.swapPart(p,r.part,item(a,'hanger'));assert.equal(hanger.err,undefined);assert.equal(hanger.part.id,old.id);assert.equal(hanger.part.y,old.y);assert.equal(hanger.part.leftPostId,old.leftPostId);
});
test('incompatible replacement failures preserve all original objects and bytes',()=>{
  for(const patch of [{constraints:{fixed:{w:700}}},{constraints:{finishes:['rosegold']}},{dim:2000}]){
    const a=app(),p=assembled(a),old=p.parts.find(q=>q.type==='shelf'),parts=p.parts,before=encode(p);
    Object.assign(item(a,'metal'),patch);if(item(a,'metal').constraints)item(a,'metal').constraints.source='샘플 시험 조건';
    const r=a.swapPart(p,old,item(a,'metal'));assert.ok(r.err,encode(patch));assert.equal(p.parts,parts);assert.equal(p.parts.find(q=>q.id===old.id),old);assert.equal(encode(p),before);
  }
});
test('replacement checks collisions and linked post height while preserving a valid unrelated bay',()=>{
  const a=app(),p=assembled(a),shelf=p.parts.find(q=>q.type==='shelf');
  shelf.y=900;p.parts.push({...shelf,id:'UPPER',y:1100});const before=encode(p);
  const drawer=a.swapPart(p,shelf,item(a,'drawer'));assert.ok(drawer.errors.some(e=>e.code==='collision'));assert.equal(encode(p),before);
  const lowPost={...item(a,'post'),id:'short',code:'P-SHORT',constraints:{source:'샘플 시험 조건',fixed:{h:1800}}};a.S.catalog.push(lowPost);
  const post=p.parts.find(q=>q.type==='post'),short=a.swapPart(p,post,lowPost);assert.ok(short.err);assert.equal(encode(p),before);
  p.parts.push({...shelf,id:'UNRELATED',attachmentMode:'free',leftPostId:undefined,rightPostId:undefined,x:4500});
  const valid=a.swapPart(p,shelf,item(a,'metal'));assert.equal(valid.err,undefined);assert.ok(a.validateDesign(p).errors.some(e=>e.partId==='UNRELATED'));
  const high=assembled(a),highShelf=high.parts.find(q=>q.type==='shelf'), highBefore=encode(high);
  const parent=a.swapPart(high,highShelf,item(a,'drawer'));assert.ok(parent.errors.some(e=>e.code==='parent-height'));assert.equal(encode(high),highBefore);
});
