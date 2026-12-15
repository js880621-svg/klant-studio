'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
// Run the actual application core and workflow functions, omitting only browser startup.
const core = fs.readFileSync(path.join(root, 'src/a_core.js'), 'utf8');
const workflow = fs.readFileSync(path.join(root, 'src/c_workflow.js'), 'utf8');
const ui = fs.readFileSync(path.join(root, 'src/c_ui.js'), 'utf8');
const saveStart = ui.indexOf('let saving = false;');
const saveEnd = ui.indexOf('/* ───────── 제품 관리', saveStart);
assert.ok(saveStart > 0 && saveEnd > saveStart, 'actual saveCurrent source block exists');
const saveSource = ui.slice(saveStart, saveEnd);
const setCurSource = ui.slice(ui.indexOf('function tidy(p)'), ui.indexOf('function openProject(p)'));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function element(tag='div'){
 return {nodeType:1,tagName:tag.toUpperCase(),children:[],textContent:'',disabled:false,hidden:false,value:'',dataset:{},
 append(...nodes){this.children.push(...nodes);},setAttribute(k,v){this[k]=v;},addEventListener(k,v){this['on'+k]=v;},
 classList:{add(){},remove(){},toggle(){}},querySelector(){return null;},querySelectorAll(){return [];},contains(){return false;}};
}
function harness(){
 const memory = new Map(),nodes = new Map(),dialogs=[],toasts=[],timers=new Map();let timerId=0;
 const query=s=>{if(!nodes.has(s))nodes.set(s,element());return nodes.get(s);};
 const context={
  console,Map,Set,Date,JSON,Promise,TextEncoder,encodeURIComponent,unescape,
  setTimeout:fn=>{const id=++timerId;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id),
  localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},navigator:{},window:{},
  document:{querySelector:query,querySelectorAll:()=>[],createElement:element,createTextNode:t=>({nodeType:3,textContent:String(t)}),activeElement:null},
  V:{ok:false},
  dwgFlush:async()=>{},dwgSaved:()=>{},toast:(...args)=>toasts.push(args),
  openDlg:(title,body,foot)=>dialogs.push({title,body,foot}),closeDlg:()=>{},openInfo:()=>{},renderDesign:()=>{},changed:()=>{},
 };
 vm.createContext(context);
 vm.runInContext(core+'\n'+workflow+'\n'+setCurSource+'\n'+saveSource+'\nglobalThis.api={S,Store,HISTORY,historyValue,historyBegin,noteEdit,historyStep,setCur,saveCurrent,issueData,issueProposal,estimate};\n})();',context);
 const {S,Store}=context.api;Store.mode='local';S.admin=true;
 return {...context.api,context,memory,nodes,dialogs,toasts,timers};
}
function project(id='p1'){
 return {id,name:'설계 '+id,manager:'담당자',cat:'wardrobe',seg:'B2C',line:'LASDUN',room:{w:4000,d:2200,h:2500},parts:[{id:'s1',type:'shelf',x:500,y:1600,w:900,d:400,mat:'wood',finish:'titanium',code:'TEST-S',catalogId:'item-s',attachmentMode:'free'}],acc:[],render:{kelvin:3000,cams:[]}};
}
function activate(h,p){h.S.cur=p;h.S.dirty=true;h.S.pSel=p.id;h.historyBegin();h.S.dirty=true;}
function catalogue(h,price=12345){h.S.catalog=[{id:'item-s',code:'TEST-S',key:'shelf-wood',name:'시험 선반',unit:'EA',price,source:'사용자 제공 시험 자료',priceSource:'테스트 입력',sample:true}];}

test('editing during awaited drawing upload keeps later edits dirty and adopts only saved metadata',async()=>{
 const h=harness();catalogue(h);const p=project();activate(h,p);const gate=deferred();h.context.dwgFlush=()=>gate.promise;
 const saving=h.saveCurrent();assert.equal(h.nodes.get('#btnSave').disabled,true);
 p.parts[0].w=1050;h.noteEdit();gate.resolve();const saved=await saving;
 assert.equal(saved.parts[0].w,900);assert.equal((await h.Store.getProject('p1')).parts[0].w,900);
 assert.equal(h.S.cur,p);assert.equal(p.parts[0].w,1050);assert.equal(p.revision,1);assert.equal(h.S.dirty,true);
 assert.equal(h.Store.loadDraft('p1').snapshot.parts[0].w,1050);assert.equal(h.Store.loadDraft('p1').baseRevision,1);
 assert.equal(h.nodes.get('#btnSave').disabled,false);assert.match(h.nodes.get('#saveStatus').textContent,/저장하지 않은 변경/);
});

test('switching projects during awaited upload never marks the new project saved',async()=>{
 const h=harness();catalogue(h);const first=project('p1');activate(h,first);const gate=deferred();h.context.dwgFlush=()=>gate.promise;
 const saving=h.saveCurrent(),second=project('p2');second.parts[0].w=1200;activate(h,second);h.noteEdit();
 gate.resolve();const saved=await saving;
 assert.equal(saved.id,'p1');assert.equal((await h.Store.getProject('p1')).revision,1);
 assert.equal(await h.Store.getProject('p2'),null);assert.equal(h.S.cur,second);assert.equal(h.S.cur.revision,undefined);
 assert.equal(h.S.cur.parts[0].w,1200);assert.equal(h.S.dirty,true);assert.equal(h.S.pSel,'p2');
 assert.match(h.nodes.get('#saveStatus').textContent,/저장하지 않은 변경/);
});

test('save conflict preserves remote data and the unsaved local draft',async()=>{
 const h=harness();catalogue(h);const base=await h.Store.saveProject(project());
 const local=JSON.parse(JSON.stringify(base));local.name='아직 저장하지 않은 이름';local.parts[0].w=1100;activate(h,local);
 const remote=await h.Store.saveProject({...base,name:'다른 탭의 저장본'},{expectedRevision:1});
 const saved=await h.saveCurrent();
 assert.equal(saved,null);assert.equal((await h.Store.getProject('p1')).name,'다른 탭의 저장본');assert.equal((await h.Store.getProject('p1')).revision,remote.revision);
 assert.equal(h.S.cur,local);assert.equal(h.S.dirty,true);assert.equal(local.revision,1);
 assert.equal(h.Store.loadDraft('p1').snapshot.name,'아직 저장하지 않은 이름');assert.equal(h.Store.loadDraft('p1').snapshot.parts[0].w,1100);
 assert.match(h.dialogs.at(-1).title,/충돌/);assert.equal(h.nodes.get('#btnSave').disabled,false);
});

test('unchanged successful save clears its own draft and publishes new revision',async()=>{
 const h=harness();catalogue(h);const p=project();activate(h,p);h.Store.saveDraft(p);
 const saved=await h.saveCurrent();assert.equal(saved.revision,1);assert.equal(p.revision,1);assert.equal(h.S.dirty,false);assert.equal(h.Store.loadDraft('p1'),null);
 assert.match(h.nodes.get('#saveStatus').textContent,/저장됨.*v1/);
});

test('issued proposal retains its original design, price, source, and sample status after catalogue edits',()=>{
 const h=harness();catalogue(h,10000);const p=project();p.revision=4;const proposal=h.issueData(p),encoded=JSON.stringify(proposal);
 h.S.catalog[0].price=70000;h.S.catalog[0].name='바뀐 품목';h.S.catalog[0].priceSource='새 단가';h.S.catalog[0].sample=false;p.parts[0].w=1400;p.render.kelvin=6500;
 assert.equal(JSON.stringify(proposal),encoded);assert.equal(proposal.quote.total,10000);assert.equal(proposal.quote.lines[0].item.sample,true);
 assert.equal(proposal.quote.lines[0].item.priceSource,'테스트 입력');assert.equal(proposal.design.parts[0].w,900);assert.equal(proposal.design.render.kelvin,3000);assert.equal(proposal.revision,4);
 assert.equal(h.estimate(p).total,70000);
});

test('issued proposal keeps its discount/VAT summary and terms after terms and prices change',()=>{
 const h=harness();catalogue(h,10000);const p=project();p.terms={discountRate:10,discountAmount:0,vatRate:10};const proposal=h.issueData(p),encoded=JSON.stringify(proposal);
 assert.equal(proposal.quote.total,10000);assert.deepEqual(JSON.parse(JSON.stringify(proposal.quote.summary)),{subtotal:10000,discount:1000,discountMode:'rate',discountRate:10,supply:9000,vatRate:10,vat:900,grand:9900,provisional:false,errors:[]});
 assert.deepEqual(JSON.parse(JSON.stringify(proposal.design.terms)),{discountRate:10,discountAmount:0,vatRate:10});
 h.S.catalog[0].price=70000;p.terms.discountRate=50;p.terms.vatRate=0;
 assert.equal(JSON.stringify(proposal),encoded);assert.equal(h.estimate(p).summary.grand,35000);
});

test('a project without terms issues the same design snapshot as before (no terms key)',()=>{
 const h=harness();catalogue(h,10000);const p=project(),proposal=h.issueData(p);
 assert.equal('terms' in proposal.design,false);assert.equal(proposal.quote.summary.grand,proposal.quote.total);assert.equal(proposal.quote.summary.vat,0);
});

test('unregistered manufacturer specifications and prices stay unregistered in issued snapshot',()=>{
 const h=harness(),p=project();h.S.catalog=[{id:'item-s',code:'TEST-S',key:'shelf-wood',name:'사양 미등록 선반',unit:'EA',price:null}];
 const before=JSON.stringify(h.S.catalog),proposal=h.issueData(p),item=proposal.quote.lines[0].item;
 assert.equal(proposal.quote.total,0);assert.equal(proposal.quote.lines[0].amount,null);assert.equal(proposal.quote.isComplete,false);
 assert.ok(proposal.quote.unresolved.some(x=>/단가 확인/.test(x.reason)));
 assert.equal(item.source,undefined);assert.equal(item.priceSource,undefined);assert.equal(item.constraints,undefined);assert.equal(item.dim,undefined);assert.equal(item.spec,undefined);
 assert.equal(JSON.stringify(h.S.catalog),before);assert.equal(proposal.design.parts[0].w,900);
});

test('undo and redo preserve latest server revision while reversing only editable design',async()=>{
 const h=harness();catalogue(h);const p=await h.Store.saveProject(project());activate(h,p);
 p.parts[0].w=1000;h.noteEdit();p.revision=7;p.versions=[{revision:6}];h.historyStep(false);
 assert.equal(h.S.cur.parts[0].w,900);assert.equal(h.S.cur.revision,7);assert.equal(h.S.cur.versions[0].revision,6);assert.equal(h.S.dirty,true);
 h.historyStep(true);assert.equal(h.S.cur.parts[0].w,1000);assert.equal(h.S.cur.revision,7);
});

test('editing while the actual storage request is pending keeps the later draft unsaved',async()=>{
 const h=harness();catalogue(h);const p=project();activate(h,p);const gate=deferred(),entered=deferred(),actual=h.Store.saveProject.bind(h.Store);
 h.Store.saveProject=async(snapshot,options)=>{entered.resolve();await gate.promise;return actual(snapshot,options);};
 const pending=h.saveCurrent();await entered.promise;p.name='저장 요청 이후 수정';p.parts[0].w=1300;h.noteEdit();gate.resolve();
 const saved=await pending;assert.equal(saved.name,'설계 p1');assert.equal(saved.parts[0].w,900);
 assert.equal(p.name,'저장 요청 이후 수정');assert.equal(p.parts[0].w,1300);assert.equal(p.revision,1);assert.equal(h.S.dirty,true);assert.equal(h.Store.loadDraft('p1').snapshot.name,p.name);
});

test('a conflict dialog must not save or replace another project opened before its action runs',async()=>{
 const h=harness();catalogue(h);const base=await h.Store.saveProject(project());const local=JSON.parse(JSON.stringify(base));local.name='충돌 편집본';activate(h,local);
 await h.Store.saveProject({...base,name:'다른 기기 저장본'});await h.saveCurrent();const dialog=h.dialogs.at(-1);
 const second=project('p2');second.name='현재 열어 둔 새 프로젝트';activate(h,second);const before=JSON.stringify(second);
 const copyButton=dialog.foot.find(x=>String(x.textContent).includes('복사 저장'));
 assert.ok(copyButton,'copy action exists in actual conflict dialog');await copyButton.onclick();
 assert.equal(h.S.cur,second);assert.equal(JSON.stringify(second),before);assert.equal(h.S.dirty,true);
 assert.equal(await h.Store.getProject('p2'),null,'unrelated project must not be saved by a stale dialog');
});

test('latest-load action from a stale conflict dialog must not discard a different current project',async()=>{
 const h=harness();catalogue(h);const base=await h.Store.saveProject(project());const local=JSON.parse(JSON.stringify(base));local.name='충돌 편집본';activate(h,local);
 await h.Store.saveProject({...base,name:'다른 기기 저장본'});await h.saveCurrent();const dialog=h.dialogs.at(-1);
 const second=project('p2');second.name='현재 열어 둔 새 프로젝트';activate(h,second);
 const loadButton=dialog.foot.find(x=>String(x.textContent).includes('최신 저장본'));
 assert.ok(loadButton);await loadButton.onclick();assert.equal(h.S.cur,second);assert.equal(h.S.dirty,true);
});

function accountDb(gate){
 const docs=new Map();return {docs,
  collection(base){return {doc:id=>({path:base+'/'+id})};},
  async runTransaction(fn){const staged=[];const value=await fn({get:async ref=>{if(gate){gate.entered.resolve();await gate.wait.promise;}return {exists:docs.has(ref.path),data:()=>JSON.parse(JSON.stringify(docs.get(ref.path)))};},set:(ref,body)=>staged.push([ref.path,JSON.parse(JSON.stringify(body))])});staged.forEach(([key,body])=>docs.set(key,body));return value;}
 };
}

test('account switch while drawing upload is pending cannot save a new project under the next account',async()=>{
 const h=harness();catalogue(h);const db=accountDb();h.Store.mode='account';h.Store.uid='alice';h.Store.db=db;
 const p=project('p1');activate(h,p);const gate=deferred();h.context.dwgFlush=()=>gate.promise;const pending=h.saveCurrent();
 h.Store.uid='bob';const second=project('p2');activate(h,second);gate.resolve();const result=await pending;
 assert.equal(result,null);assert.equal(db.docs.size,0);assert.equal(h.S.cur,second);assert.equal(h.S.dirty,true);
 assert.equal(h.Store.loadDraft('p1'),null,'Alice design must not enter Bob draft namespace');
});

test('account switch while Firestore transaction awaits read aborts the pending write',async()=>{
 const h=harness();catalogue(h);const gate={entered:deferred(),wait:deferred()},db=accountDb(gate);h.Store.mode='account';h.Store.uid='alice';h.Store.db=db;
 activate(h,project('p1'));const pending=h.saveCurrent();await gate.entered.promise;
 h.Store.uid='bob';const second=project('p2');activate(h,second);gate.wait.resolve();const result=await pending;
 assert.equal(result,null);assert.equal(db.docs.size,0);assert.equal(h.S.cur,second);assert.equal(h.Store.loadDraft('p1'),null);
});

function shown(node){return node==null?'':typeof node==='string'?node:[node.textContent||''].concat((node.children||[]).flat(9).map(shown)).join(' ');}

test('a customer proposal is not published while a quote item is unresolved, and the items are listed',async()=>{
 const h=harness(),p=project();p.revision=1;h.S.catalog=[{id:'item-s',code:'TEST-S',key:'shelf-wood',name:'단가 미등록 선반',unit:'EA',price:null}];
 h.S.cur=p;h.S.dirty=false;
 await h.issueProposal();
 assert.equal((p.proposals||[]).length,0);
 assert.equal(h.dialogs.length,1);
 assert.match(h.dialogs[0].title,/미확정/);
 assert.match(shown(h.dialogs[0].body),/TEST-S · 단가 확인 필요/);
});

test('a customer proposal with a fully confirmed quote is still published',async()=>{
 const h=harness(),p=project();p.revision=1;catalogue(h,10000);
 h.S.cur=p;h.S.dirty=false;
 await h.issueProposal();
 assert.equal((p.proposals||[]).length,1);
 assert.equal(p.proposals[0].quote.total,10000);
 assert.equal(h.dialogs.some(d=>/미확정/.test(d.title)),false);
});

test('a price removed from the catalogue while the design is being saved still stops the proposal (checked again on the snapshot)',async()=>{
 const h=harness();catalogue(h,10000);const p=await h.Store.saveProject(project());activate(h,p);p.name='변경';
 const actual=h.Store.saveProject.bind(h.Store);let n=0;
 h.Store.saveProject=async(...a)=>{const r=await actual(...a);if(n++===0)h.S.catalog[0]={...h.S.catalog[0],price:null};return r;};
 await h.issueProposal();
 assert.equal(n,1);
 assert.equal((p.proposals||[]).length,0);
 assert.equal(h.dialogs.length,1);
 assert.match(h.dialogs[0].title,/견적 미확정 1건/);
 assert.match(shown(h.dialogs[0].body),/TEST-S · 단가 확인 필요/);
});
