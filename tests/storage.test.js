'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../src/a_core.js'), 'utf8');
const segment = src.slice(src.indexOf('const LS ='), src.indexOf('function saveError'));
function harness(){
  const memory = new Map();
  const context = {
    S: {projects: [], catalogDb: [], catalogInitialized: false, library: [], admin: true}, LIB_CATS: [], KEYS: {post:'포스트'}, SAMPLE_CATALOG: [{id:'sample',code:'SAMPLE',key:'post',sample:true,price:100}],
    localStorage: {getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},
    clone:o=>JSON.parse(JSON.stringify(o)), num:(v,d=0)=>Number.isFinite(Number(v))?Number(v):d,
    clamp:(v,a,b)=>Math.max(a,Math.min(b,v)), rid:p=>p+Math.random().toString(36).slice(2),
    navigator: {}, Site:{on:true}, Map, Date, JSON, Promise, TextEncoder, encodeURIComponent, unescape,
    setTimeout, clearTimeout, window: {},
  };
  vm.createContext(context); vm.runInContext(segment+'\nthis.store=Store;this.useCatalog=useCatalog;',context);
  context.store.mode='local'; return {store:context.store,S:context.S,memory,context,useCatalog:context.useCatalog};
}
function project(){return {id:'p1',kind:'project',name:'테스트',manager:'담당자',room:{w:3000,d:2000,h:2400},parts:[],acc:[]};}
test('leaving an account closes private project dialogs before showing the login screen',()=>{
 const {store,S,context}=harness();let closed=false;context.closeDlg=()=>{closed=true;};S.cur=project();S.dirty=true;
 store.leave();assert.equal(closed,true);assert.equal(S.cur,null);assert.equal(S.dirty,false);assert.equal(S.projects.length,0);
});
function fakeDb(initial){
  const docs=new Map(initial||[]); let chain=Promise.resolve();
  const ref=p=>({path:p,get:async()=>snap(p),set:async d=>{docs.set(p,JSON.parse(JSON.stringify(d)));},delete:async()=>{docs.delete(p);}});
  const snap=p=>({exists:docs.has(p),data:()=>JSON.parse(JSON.stringify(docs.get(p)))});
  const db={
    collection(p){return {doc:id=>ref(p+'/'+id),get:async()=>({docs:[...docs].filter(([key])=>key.slice(0,key.lastIndexOf('/'))===p).map(([key])=>({id:key.slice(key.lastIndexOf('/')+1),data:()=>JSON.parse(JSON.stringify(docs.get(key)))}))})};},
    runTransaction(fn){const run=chain.then(async()=>{const pending=[];const value=await fn({get:async r=>snap(r.path),set:(r,v)=>pending.push([r.path,JSON.parse(JSON.stringify(v))])});pending.forEach(([p,v])=>docs.set(p,v));return value;});chain=run.catch(()=>{});return run;}
  };return {db,docs};
}
test('two local copies cannot silently overwrite one revision; zero-based legacy migrates',async()=>{
 const {store}=harness(), original=project(); const saved=await store.saveProject(original,{expectedRevision:0});
 assert.equal(saved.revision,1); assert.equal(original.revision,undefined);
 const a=JSON.parse(JSON.stringify(saved)),b=JSON.parse(JSON.stringify(saved));a.name='A';b.name='B';
 const savedA=await store.saveProject(a,{expectedRevision:1});assert.equal(savedA.revision,2);
 await assert.rejects(store.saveProject(b,{expectedRevision:1}),e=>e.code==='conflict'&&e.remote.name==='A');
 assert.equal((await store.getProject('p1')).name,'A');
});
test('Firestore transaction enforces one winner for concurrent tabs',async()=>{
 const {store}=harness(),{db,docs}=fakeDb();store.mode='account';store.uid='alice';store.db=db;
 const p=await store.saveProject(project(),{expectedRevision:0});
 const results=await Promise.allSettled([store.saveProject({...p,name:'A'},{expectedRevision:1}),store.saveProject({...p,name:'B'},{expectedRevision:1})]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(results.find(x=>x.status==='rejected').reason.code,'conflict');
 assert.equal(docs.get('data/users/alice/p1').revision,2);
});
test('trash keeps attachment records and restores with a new revision',async()=>{
 const {store,S,memory}=harness();memory.set('klant.images.v1',JSON.stringify({i1:'image'}));
 const p=await store.saveProject({...project(),photos:['i1']});const gone=await store.deleteProject(p);
 assert.ok(gone.deletedAt);assert.equal(S.projects.length,0);assert.equal(S.trashProjects.length,1);
 assert.equal(JSON.parse(memory.get('klant.images.v1')).i1,'image');
 const restored=await store.restoreProject(gone);assert.equal(restored.deletedAt,undefined);assert.equal(restored.revision,3);assert.equal(S.projects.length,1);
 await assert.rejects(store.deleteProject(p),e=>e.code==='conflict');
});
test('drafts are owner-scoped and preserve unsaved proposal data',()=>{
 const {store}=harness();store.mode='account';store.uid='alice';
 const p={...project(),proposals:[{id:'proposal1'}]};assert.equal(store.saveDraft(p),true);assert.equal(store.loadDraft('p1').snapshot.proposals[0].id,'proposal1');
 store.uid='bob';assert.equal(store.loadDraft('p1'),null);store.uid='alice';assert.equal(store.clearDraft('p1'),true);assert.equal(store.loadDraft('p1'),null);
});
test('history is bounded, has no nested history or proposal copies, restore retains current proposals',async()=>{
 const {store}=harness();let p=await store.saveProject({...project(),proposals:[{id:'approved'}],requests:[{id:'request1'}]});
 for(let i=0;i<12;i++){p.name='version'+i;p=await store.saveProject(p);}
 const versions=await store.listVersions('p1');assert.equal(versions.length,8);
 assert.ok(versions.every(v=>!v.snapshot.versions&&!v.snapshot.proposals&&!v.snapshot.requests));
 const restored=await store.restoreVersion('p1',versions[0].revision,p.revision);
 assert.equal(restored.name,versions[0].snapshot.name);assert.equal(restored.proposals[0].id,'approved');assert.equal(restored.requests[0].id,'request1');
});
test('admin aggregation is read-only; worker and foreign writes are rejected',async()=>{
 const {store,S}=harness(),alice={...project(),ownerUid:'alice',revision:1};
 const {db}=fakeDb([['users/alice',{name:'Alice'}],['users/bob',{name:'Bob'}],['data/users/alice/p1',alice],['data/users/bob/p2',{...project(),id:'p2',ownerUid:'bob',revision:1}]]);
 store.mode='account';store.uid='alice';store.db=db;S.admin=true;
 assert.equal((await store.listAdminProjects()).length,2);
 await assert.rejects(store.saveProject({...project(),ownerUid:'bob'}),e=>e.code==='permission-denied');
 S.admin=false;await assert.rejects(store.listAdminProjects(),e=>e.code==='permission-denied');await assert.rejects(store.listProjects('bob'),e=>e.code==='permission-denied');
});
test('shared model stored once outside project and hidden from image library',async()=>{
 const {store,S}=harness(),model={format:'glb',name:'sample',data:'data:model/gltf-binary;base64,Z2xURg==',nominal:{w:1,h:2,d:3}};
 const id=await store.putModel(model);assert.equal(S.library.length,0);assert.equal((await store.getModel(id)).data,model.data);
 S.admin=false;await assert.rejects(store.putModel(model),e=>e.code==='permission-denied');
});
test('UTF-8 project size guard fails without replacing an existing saved copy',async()=>{
 const {store}=harness(),p=await store.saveProject(project());
 await assert.rejects(store.saveProject({...p,note:'한'.repeat(300000)}),e=>e.code==='project-too-large');
 assert.equal((await store.getProject('p1')).revision,1);
});
test('storage quota error is surfaced and does not update visible project state',async()=>{
 const {store,context,S}=harness();context.localStorage.setItem=()=>{throw Error('full')};
 await assert.rejects(store.saveProject(project()),e=>e.code==='quota_exceeded');assert.equal(S.projects.length,0);assert.equal(store.saveDraft(project()),false);
});
test('existing legacy project migrates revision 0 without losing attachments',async()=>{
 const {store,memory}=harness();memory.set('klant.projects.v1',JSON.stringify({p1:{...project(),photos:['legacy-image']}}));
 const legacy=await store.getProject('p1');const p=await store.saveProject(legacy,{expectedRevision:0});
 assert.equal(p.revision,1);assert.equal(p.versions[0].revision,0);assert.equal(p.photos[0],'legacy-image');
});
test('old drawing images referenced by project history are not eagerly removed',async()=>{
 const {store,memory}=harness();memory.set('klant.images.v1',JSON.stringify({i1:'saved image',unused:'temporary'}));
 let p=await store.saveProject({...project(),room:{w:3000,d:2000,h:2400,plan:'i1'}});
 p.room.plan=null;p=await store.saveProject(p);store.dropImage('i1');
 assert.equal(JSON.parse(memory.get('klant.images.v1')).i1,'saved image');
 store.dropImage('unused');assert.equal(JSON.parse(memory.get('klant.images.v1')).unused,undefined);
});
test('production Firebase configuration never silently initializes local administrator mode',async()=>{
 const {store,context}=harness();let called=false;store.mode='pending';context.window.KLANT_FIREBASE={projectId:'production'};context.Site.start=()=>{called=true;};
 await store.init();assert.equal(called,true);assert.equal(store.mode,'pending');
});

test('deleting the last registered local product persists an empty initialized catalogue after reload',async()=>{
 const h=harness();h.store.hooks.catalog=h.useCatalog;h.useCatalog();assert.equal(h.S.catalog.length,1);assert.equal(h.S.catSample,true);
 await h.store.saveItem({id:'real',code:'REAL',key:'post',price:700,unit:'EA',sample:false});
 assert.equal(h.S.catalog.length,1);assert.equal(h.S.catalog[0].id,'real');assert.equal(h.S.catSample,false);
 await h.store.deleteItem('real');assert.equal(h.S.catalog.length,0);assert.equal(h.S.catalogInitialized,true);assert.equal(h.S.catSample,false);
 const saved=JSON.parse(h.memory.get('klant.catalog.v1'));assert.equal(saved.length,1);assert.equal(saved[0].id,'_meta');
 const second=harness();second.store.useCatalogRows(saved);second.useCatalog();assert.equal(second.S.catalog.length,0);assert.equal(second.S.catSample,false);
});
test('shared metadata is filtered for workers and empty initialized snapshots never resurrect samples',()=>{
 const h=harness();h.S.admin=false;h.store.useCatalogRows([{id:'_meta',initialized:true}]);h.useCatalog();
 assert.equal(h.S.catalogDb.length,0);assert.equal(h.S.catalog.length,0);assert.equal(h.S.catSample,false);
 h.store.useCatalogRows([{id:'_meta',initialized:true},{id:'real',code:'REAL',key:'post',price:0}]);h.useCatalog();assert.equal(h.S.catalogDb.length,1);assert.equal(h.S.catalog.length,1);assert.equal(h.S.catalog[0].id,'real');
});
test('legacy uninitialized empty catalogue still shows explicitly labelled examples',()=>{
 const h=harness();h.store.useCatalogRows([]);h.useCatalog();assert.equal(h.S.catalogInitialized,false);assert.equal(h.S.catSample,true);assert.equal(h.S.catalog[0].sample,true);
});
test('first shared write stores only selected item and marker, never seeds other sample products',async()=>{
 const h=harness(),{db,docs}=fakeDb();h.store.mode='account';h.store.db=db;h.useCatalog();
 await h.store.saveItem({id:'real',code:'REAL',key:'post',price:0,sample:false});
 assert.equal(docs.size,2);assert.equal(docs.get('parts/_meta').initialized,true);assert.equal(docs.has('parts/sample'),false);
 await h.store.deleteItem('real');assert.equal(docs.size,1);assert.equal(docs.has('parts/_meta'),true);
 const worker=harness();worker.S.admin=false;worker.store.useCatalogRows([...docs].map(([path,row])=>({...row,id:path.split('/').pop()})));worker.useCatalog();assert.equal(worker.S.catalog.length,0);
});
test('deleting an initial example creates marker without persisting other examples',async()=>{
 const h=harness();h.store.hooks.catalog=h.useCatalog;h.useCatalog();await h.store.deleteItem('sample');assert.equal(h.S.catalog.length,0);assert.equal(h.S.catalogInitialized,true);
});
test('catalogue metadata cannot be edited as an item; sample provenance and quota errors persist',async()=>{
 const h=harness();h.store.hooks.catalog=h.useCatalog;h.useCatalog();await h.store.saveItem({...h.S.catalog[0],name:'edited'});assert.equal(h.S.catalog[0].sample,true);
 await assert.rejects(h.store.deleteItem('_meta'),e=>e.code==='invalid_argument');await assert.rejects(h.store.saveItem({id:'_meta'}),e=>e.code==='invalid_argument');
 h.context.localStorage.setItem=()=>{throw Error('full')};await assert.rejects(h.store.deleteItem('sample'),e=>e.code==='quota_exceeded');assert.equal(h.S.catalog.length,1);
});
test('Firestore batch persists catalogue marker and final deletion atomically',async()=>{
 const h=harness(),{db,docs}=fakeDb([['parts/real',{id:'real',code:'REAL',key:'post',price:10}]]);let batches=0;
 db.batch=()=>{const ops=[];return {set:(ref,body)=>ops.push(['set',ref.path,body]),delete:ref=>ops.push(['delete',ref.path]),commit:async()=>{batches++;assert.ok(ops.some(x=>x[1]==='parts/_meta'));assert.ok(ops.some(x=>x[1]==='parts/real'&&x[0]==='delete'));for(const [kind,path,body] of ops){if(kind==='delete')docs.delete(path);else docs.set(path,JSON.parse(JSON.stringify(body)));}}};};
 h.store.mode='account';h.store.db=db;await h.store.deleteItem('real');assert.equal(batches,1);assert.equal(docs.size,1);assert.equal(docs.get('parts/_meta').initialized,true);
});
test('imported p.walls and all elevation drawings survive save, history, trash and restore independently of parts',async()=>{
 const h=harness();
 const walls={name:'직접 등록 벽체 (시험)',h:2400,room:[0,0,3000,2000],front:'top',walls:[{g:0,r:[0,0,3000,120]},{g:1,r:[0,120,120,2000]}],opens:[{n:'문',r:[900,0,1800,120],sill:0,head:2100}],on:true};
 const expected=JSON.stringify(walls),input={...project(),walls,draw:{elev:{img:'e1'},elev2:{img:'e2'},elev3:{img:'e3'},elev4:{img:'e4'}}};
 let saved=await h.store.saveProject(input);input.walls.front='left';input.walls.walls[0].r[2]=100;
 assert.equal(JSON.stringify((await h.store.getProject('p1')).walls),expected);assert.equal(saved.parts.length,0);
 saved.walls.front='bottom';saved=await h.store.saveProject(saved);assert.equal(JSON.stringify(saved.versions[0].snapshot.walls),expected);
 const gone=await h.store.deleteProject(saved);assert.equal(gone.walls.front,'bottom');assert.equal(gone.draw.elev4.img,'e4');
 const back=await h.store.restoreProject(gone);assert.equal(back.walls.front,'bottom');assert.equal(back.draw.elev2.img,'e2');
 const restored=await h.store.restoreVersion('p1',1,back.revision);assert.equal(JSON.stringify(restored.walls),expected);assert.equal(restored.draw.elev3.img,'e3');assert.equal(restored.parts.length,0);
});
