'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const core = fs.readFileSync(path.join(root, 'src/a_core.js'), 'utf8');
const workflow = fs.readFileSync(path.join(root, 'src/c_workflow.js'), 'utf8');
const ui = fs.readFileSync(path.join(root, 'src/c_ui.js'), 'utf8');

// Execute the real event handlers and quote/inspector renderers. Only unrelated
// layout, GPU, and browser startup hooks are replaced by the DOM harness below.
function sourceBetween(start, end){
  const a = ui.indexOf(start), b = ui.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'actual UI source exists: ' + start);
  return ui.slice(a, b);
}
const uiSource = [
  sourceBetween('function changed(o)', 'function select(id, bay)'),
  sourceBetween('function renderCodeEntry()', 'function fillCards(preview)'),
  sourceBetween('function runCodes(replace)', 'let nowQueued = false;'),
  sourceBetween('function doAutoLayout()', '/* 품목 하나를 설계에 놓는다'),
  sourceBetween('function placeItem(it)', 'function addItem(it)'),
  sourceBetween('function quickPartPatch(id, patch)', 'function openSelectedInspector()'),
  sourceBetween('function renderEst()', 'function openQuote()'),
  sourceBetween('function onCatalog()', 'function start(data)')
].join('\n');

function dom(){
  const document = {activeElement:null};
  function matches(node, selector){
    if(!node.tagName) return false;
    if(selector[0] === '#') return node.id === selector.slice(1);
    if(selector[0] === '.') return String(node.className || '').split(/\s+/).includes(selector.slice(1));
    return node.tagName.toLowerCase() === selector.toLowerCase();
  }
  function element(tag = 'div'){
    let ownText = '';
    const e = {nodeType:1, tagName:tag.toUpperCase(), children:[], parentNode:null, dataset:{}, value:'', hidden:false, disabled:false,
      append(...nodes){
        for(let node of nodes){
          if(!node || !node.nodeType) node = document.createTextNode(String(node));
          if(node.parentNode) node.remove();
          node.parentNode = this; this.children.push(node);
        }
      },
      replaceChildren(...nodes){ this.textContent = ''; this.append(...nodes); },
      remove(){ if(this.parentNode){ const list = this.parentNode.children; list.splice(list.indexOf(this), 1); this.parentNode = null; } },
      setAttribute(k,v){ this[k] = String(v); },
      addEventListener(k,fn){ this['on' + k] = fn; },
      contains(node){ return node === this || this.children.some(child => child === node || child.contains && child.contains(node)); },
      querySelectorAll(selector){
        const selectors = selector.split(',').map(s => s.trim()), found = [];
        const visit = node => { for(const child of node.children || []){ if(selectors.some(s => matches(child, s))) found.push(child); visit(child); } };
        visit(this); return found;
      },
      querySelector(selector){ return this.querySelectorAll(selector)[0] || null; },
      focus(){ document.activeElement = this; },
      setSelectionRange(start,end){ this.selectionStart = start; this.selectionEnd = end; },
      classList:{add(){},remove(){},toggle(){}},
      scrollIntoView(){}
    };
    Object.defineProperty(e, 'textContent', {
      get(){ return ownText + this.children.map(c => c.textContent || '').join(''); },
      set(value){ ownText = String(value); for(const child of this.children) child.parentNode = null; this.children = []; }
    });
    return e;
  }
  document.createElement = element;
  document.createTextNode = text => ({nodeType:3, textContent:String(text), parentNode:null, remove(){ if(this.parentNode){ const list=this.parentNode.children; list.splice(list.indexOf(this),1); this.parentNode=null; } }});
  document.body = element('body');
  document.querySelector = selector => document.body.querySelector(selector);
  document.querySelectorAll = selector => document.body.querySelectorAll(selector);
  const ids = ['catalogQuickBox','palBody','inspectorBody','estBody','sampleTag','stageQuoteTotal','totalWon','stageQuoteStatus','quoteStatus','btnPrintQuote','historyUndo','historyRedo','saveStatus','prodTable'];
  for(const id of ids){ const e = element(); e.id = id; document.body.append(e); }
  return document;
}

function harness(){
  const document = dom(), memory = new Map(), toasts = [], renders = {pal:0}, timers = new Map(); let timerId = 0;
  const context = {
    console, Date, Math, JSON, Map, Set, Promise, TextEncoder, encodeURIComponent, unescape, document,
    setTimeout:fn => { const id = ++timerId; timers.set(id,fn); return id; }, clearTimeout:id => timers.delete(id),
    localStorage:{getItem:k => memory.get(k) || null, setItem:(k,v) => memory.set(k,v), removeItem:k => memory.delete(k)},
    navigator:{}, window:{}, V:{ok:false}, PV:{ok:false},
    toast:(...args) => toasts.push(args),
    renderTop(){}, renderCtx(){}, drawNow(){}, fillCards(){},
    renderProducts(){}, renderProjects(){},
    onPal:() => { renders.pal++; }
  };
  vm.createContext(context);
  const hooks = `
let saving = false;
const inWork = () => S.view === 'design' || S.view === 'render';
const chip = (label, on, fn) => h('button', {type:'button', text:label, onclick:fn});
function renderPal(){ onPal(); renderCodeEntry(); }
function renderDesign(){ renderCodeEntry(); renderEst(); renderInspector(); }
`;
  vm.runInContext(core + '\n' + workflow + '\n' + hooks + '\n' + uiSource + `
globalThis.api = {S,HISTORY,Store,bays,estimate,validateDesign,historyBegin,historyStep,issueData,
  runCodes,doAutoLayout,placeItem,quickPartPatch,onCatalog,renderCodeEntry,renderInspector,renderEst};
})();`, context);
  const a = context.api;
  a.S.catalog = catalogue(); a.S.view = 'design'; a.S.stage = 'render'; a.S.inspectorTab = 'rules'; a.Store.mode = 'local';
  return {...a, context, document, toasts, renders, node:id => document.querySelector('#' + id)};
}

// All fixture dimensions, specifications and prices are explicitly sample data.
function catalogue(){
  return [
    {id:'post', code:'P-01', key:'post', name:'샘플 포스트', dim:2400, unit:'M', price:100, sample:true},
    {id:'wood', code:'S-W', key:'shelf-wood', name:'샘플 목재 선반', dim:400, unit:'EA', price:1000, sample:true},
    {id:'metal', code:'S-M', key:'shelf-metal', name:'샘플 금속 선반', dim:400, unit:'EA', price:1200, sample:true},
    {id:'acc', code:'A-01', key:'acc', name:'샘플 부속', unit:'EA', price:0, sample:true}
  ];
}
function project(){ return {id:'sample-project', name:'샘플 설계', manager:'시험 담당', cat:'wardrobe', room:{w:4000,d:1800,h:2700}, parts:[], acc:[], revision:2, render:{kelvin:3000,cams:[]}}; }
function activate(a, p = project()){
  a.S.cur = p; a.S.dirty = false; a.S.sel = null; a.S.bay = null; a.S.codeText = ''; a.S.codeMsg = null; a.historyBegin(); return p;
}
function readyShelf(a){
  const p = activate(a); a.S.codeText = 'S-W'; a.runCodes(false);
  const shelf = p.parts.find(part => part.type === 'shelf');
  a.S.sel = shelf.id; a.S.codeText = ''; a.S.codeMsg = null; a.historyBegin(); a.S.dirty = false;
  return {p,shelf};
}
const encode = value => JSON.stringify(value);

test('real code handler commits quantities and requested bays with one history entry and matching quote',()=>{
  const a = harness(), p = activate(a), before = encode(p);
  a.S.codeText = 'P-01*2, S-W*2@2, S-M@1, A-01*2'; a.runCodes(false);
  assert.equal(a.bays(p).length,2); assert.equal(p.parts.filter(q=>q.type==='post').length,3);
  const wood = p.parts.filter(q=>q.catalogId==='wood'), metal = p.parts.find(q=>q.catalogId==='metal'), bs = a.bays(p);
  assert.equal(wood.length,2);
  for(const q of wood){ assert.equal(q.leftPostId,bs[1].a.id); assert.equal(q.rightPostId,bs[1].b.id); assert.equal(q.w,900); }
  assert.equal(metal.leftPostId,bs[0].a.id); assert.equal(metal.rightPostId,bs[0].b.id);
  assert.equal(p.acc[0].ref,'acc'); assert.equal(p.acc[0].qty,2); assert.equal(a.S.bay,0); assert.equal(a.S.sel,metal.id);
  const quote = a.estimate(p);
  assert.equal(quote.lines.find(l=>l.item.id==='wood').qty,2);
  assert.ok(Math.abs(quote.lines.find(l=>l.item.id==='post').qty - 7.2) < 1e-10);
  assert.equal(quote.total,3920); assert.equal(quote.isComplete,true); assert.equal(a.node('stageQuoteTotal').textContent,'3,920원');
  assert.equal(a.S.codeText,''); assert.equal(a.HISTORY.undo.length,1); assert.equal(a.HISTORY.edit,1);
  const committed = encode(p); a.historyStep(false);
  assert.equal(encode(a.S.cur),before); assert.equal(a.estimate(a.S.cur).total,0); assert.equal(a.HISTORY.undo.length,0);
  a.historyStep(true); assert.equal(encode(a.S.cur),committed); assert.equal(a.estimate(a.S.cur).total,3920);
});

test('a later failed candidate rolls back the entire batch, including accessory counts and automatic posts',()=>{
  const a = harness(), p = activate(a), parts = p.parts, acc = p.acc;
  a.S.catalog.find(it=>it.id==='wood').constraints = {source:'샘플 시험 조건',fixed:{w:700}};
  a.S.sel = 'unchanged-selection'; a.S.codeText = 'P-01, A-01*2, S-W';
  const before = encode(p), input = a.S.codeText; a.runCodes(false);
  assert.equal(encode(p),before); assert.equal(p.parts,parts); assert.equal(p.acc,acc);
  assert.equal(p.parts.length,0); assert.equal(p.acc.length,0); assert.equal(a.S.sel,'unchanged-selection'); assert.equal(a.S.bay,null);
  assert.equal(a.S.codeText,input); assert.match(a.S.codeMsg.bad[0],/고정 규격/); assert.equal(a.S.dirty,false); assert.equal(a.HISTORY.undo.length,0);
  assert.equal(a.node('codeIn').value,input); assert.equal(a.toasts.length,0);
});

test('a batch that runs out of vertical space leaves no partially inserted shelves or ghost posts',()=>{
  const a = harness(), p = activate(a), before = encode(p); a.S.codeText = 'S-W*20'; a.runCodes(false);
  assert.equal(encode(p),before); assert.equal(a.S.codeText,'S-W*20'); assert.equal(a.S.sel,null); assert.equal(a.S.bay,null);
  assert.match(a.S.codeMsg.bad[0],/자리/); assert.equal(a.HISTORY.edit,0); assert.equal(a.estimate(p).total,0);
});

test('direct catalogue placement rejects an invalid first module without creating posts or changing selection',()=>{
  const a = harness(), p = activate(a); a.S.sel = 'preserved'; a.S.bay = null;
  a.S.catalog.find(it=>it.id==='wood').constraints = {source:'샘플 시험 조건',fixed:{w:700}};
  const before = encode(p), result = a.placeItem(a.S.catalog.find(it=>it.id==='wood'));
  assert.match(result.err,/고정 규격/); assert.equal(encode(p),before); assert.equal(a.S.sel,'preserved'); assert.equal(a.S.bay,null); assert.equal(a.HISTORY.edit,0);
});

test('replacement refuses explicit quantities and bay instructions, including quantity one',()=>{
  for(const input of ['S-M*2','S-M*1','S-M@1','S-M*1@1']){
    const a = harness(), {p,shelf} = readyShelf(a), before = encode(p); a.S.codeText = input; a.runCodes(true);
    assert.equal(encode(p),before,input); assert.equal(a.S.sel,shelf.id); assert.equal(a.S.codeText,input);
    assert.match(a.S.codeMsg.bad[0],/수량과 칸 지정 없이/); assert.equal(a.HISTORY.edit,0); assert.equal(a.S.dirty,false);
  }
});

test('invalid same-type replacement preserves the original part object, input and issued proposal',()=>{
  const a = harness(), {p,shelf} = readyShelf(a), parts = p.parts, proposal = a.issueData(p), issued = encode(proposal);
  a.S.catalog.find(it=>it.id==='metal').dim = 2000;
  const before = encode(p); a.S.codeText = 'S-M'; a.runCodes(true);
  assert.equal(encode(p),before); assert.equal(p.parts,parts); assert.equal(p.parts.find(q=>q.id===shelf.id),shelf);
  assert.equal(a.S.codeText,'S-M'); assert.equal(a.S.sel,shelf.id); assert.ok(a.S.codeMsg.bad.length); assert.equal(a.HISTORY.edit,0);
  assert.equal(encode(proposal),issued); assert.equal(a.estimate(p).total,1480);
});

test('valid replacement preserves identity and links, updates the quote and has one reversible history change',()=>{
  const a = harness(), {p,shelf} = readyShelf(a), before = encode(p), identity = encode([shelf.id,shelf.x,shelf.y,shelf.w,shelf.leftPostId,shelf.rightPostId]);
  a.S.codeText = 'S-M'; a.runCodes(true); const replaced = p.parts.find(q=>q.id===shelf.id);
  assert.equal(replaced.catalogId,'metal'); assert.equal(replaced.mat,'metal');
  assert.equal(encode([replaced.id,replaced.x,replaced.y,replaced.w,replaced.leftPostId,replaced.rightPostId]),identity);
  assert.equal(a.estimate(p).total,1680); assert.equal(a.HISTORY.undo.length,1); assert.equal(a.S.codeText,'');
  a.historyStep(false); assert.equal(encode(a.S.cur),before); a.historyStep(true); assert.equal(a.estimate(a.S.cur).total,1680);
});

test('quick depth edits obey fixed catalogue rules without dirtying or mutating the selected module',()=>{
  const a = harness(), {p,shelf} = readyShelf(a);
  a.S.catalog.find(it=>it.id==='wood').constraints = {source:'샘플 시험 조건',fixed:{d:400}};
  const before = encode(p), parts = p.parts;
  assert.equal(a.quickPartPatch(shelf.id,{d:450}),false); assert.equal(encode(p),before); assert.equal(p.parts,parts);
  assert.equal(shelf.d,400); assert.equal(a.S.sel,shelf.id); assert.equal(a.S.dirty,false); assert.equal(a.HISTORY.edit,0);
  assert.match(a.toasts.at(-1)[0],/고정 규격/);
});

test('automatic fill rejects fixed-width violations without changing existing parts, history or quote',()=>{
  const a = harness(), {p,shelf} = readyShelf(a), parts = p.parts;
  a.S.catalog.find(it=>it.id==='wood').constraints = {source:'샘플 시험 조건',fixed:{w:900}};
  assert.equal(a.validateDesign(p).valid,true); a.renderEst();
  const before = encode(p), history = encode(a.HISTORY), quote = encode(a.estimate(p)), displayed = a.node('stageQuoteTotal').textContent;
  a.doAutoLayout();
  assert.equal(encode(p),before); assert.equal(p.parts,parts); assert.equal(p.parts.find(q=>q.id===shelf.id),shelf);
  assert.equal(encode(a.HISTORY),history); assert.equal(encode(a.estimate(p)),quote); assert.equal(a.node('stageQuoteTotal').textContent,displayed);
  assert.equal(a.S.sel,shelf.id); assert.equal(a.S.bay,0); assert.equal(a.S.dirty,false);
  assert.match(a.toasts.at(-1)[0],/고정 규격/); assert.match(a.toasts.at(-1)[0],/기존 배치는 유지/); assert.equal(a.toasts.at(-1)[2],undefined);
});

function fillCatalogue(a){
  a.S.catalog.push(
    {id:'glass',code:'S-G',key:'shelf-glass',name:'샘플 유리 선반',dim:350,unit:'EA',price:1500,sample:true},
    {id:'hanger',code:'H-01',key:'hanger',name:'샘플 행거바',dim:280,unit:'M',price:300,sample:true},
    {id:'drawer',code:'D-01',key:'drawer',name:'샘플 서랍',dim:560,unit:'EA',price:2000,sample:true},
    {id:'led',code:'L-01',key:'led',name:'샘플 조명',unit:'M',price:100,sample:true}
  );
}

test('compatible automatic fill updates the live quote and its undo callback restores the prior design',()=>{
  const a = harness(), {p} = readyShelf(a); fillCatalogue(a);
  p.ledCatalogId = 'led'; p.ledCode = 'L-01'; p.acc.push({ref:'acc',qty:3}); a.historyBegin();
  const before = encode(p), quote = encode(a.estimate(p)), acc = p.acc; a.doAutoLayout();
  assert.notEqual(encode(p),before); assert.equal(a.validateDesign(p).valid,true); assert.equal(a.bays(p).length,4);
  assert.equal(p.acc,acc); assert.equal(p.acc[0].qty,3); assert.equal(a.S.sel,null); assert.equal(a.S.bay,0); assert.equal(a.HISTORY.undo.length,1);
  assert.equal(a.estimate(p).isComplete,true); assert.ok(a.estimate(p).total>JSON.parse(quote).total);
  assert.equal(a.node('stageQuoteTotal').textContent,a.estimate(p).total.toLocaleString('ko-KR')+'원');
  const callback = a.toasts.at(-1)[2]; assert.equal(typeof callback,'function'); callback();
  assert.equal(encode(p),before); assert.equal(encode(a.estimate(p)),quote); assert.equal(a.S.sel,null); assert.equal(a.S.dirty,true);
  assert.equal(a.node('stageQuoteTotal').textContent,JSON.parse(quote).total.toLocaleString('ko-KR')+'원');
});

test('an automatic-fill undo callback cannot alter a different project opened afterward',()=>{
  const a = harness(), {p} = readyShelf(a); fillCatalogue(a); a.doAutoLayout();
  const callback = a.toasts.at(-1)[2], filled = encode(p); assert.equal(typeof callback,'function');
  const next = project(); next.id = 'other-project'; next.name = '다른 샘플 설계'; activate(a,next);
  a.S.sel = 'other-selection'; a.S.bay = null; a.renderEst();
  const before = encode(next), history = encode(a.HISTORY), quote = a.node('stageQuoteTotal').textContent; callback();
  assert.equal(a.S.cur,next); assert.equal(encode(next),before); assert.equal(encode(p),filled); assert.equal(encode(a.HISTORY),history);
  assert.equal(a.S.sel,'other-selection'); assert.equal(a.S.bay,null); assert.equal(a.S.dirty,false); assert.equal(a.node('stageQuoteTotal').textContent,quote);
});

test('catalogue refresh updates live quote and rules while preserving a focused inspector input and issued snapshot',()=>{
  const a = harness(), {p,shelf} = readyShelf(a), proposal = a.issueData(p), issued = encode(proposal);
  a.renderInspector(); const inspector = a.node('inspectorBody'), input = a.document.createElement('input'); input.value = '미완성 입력'; inspector.append(input); input.focus();
  a.S.catalogDb = catalogue(); Object.assign(a.S.catalogDb.find(it=>it.id==='wood'),{price:5000, source:'새 샘플 출처', constraints:{source:'샘플 시험 조건',fixed:{d:450}}});
  a.onCatalog();
  assert.equal(a.estimate(p).total,5480); assert.equal(a.node('stageQuoteTotal').textContent,'5,480원'); assert.equal(a.node('totalWon').textContent,'5,480원');
  assert.equal(a.document.activeElement,input); assert.equal(input.value,'미완성 입력'); assert.equal(inspector.contains(input),true);
  assert.match(a.node('designValidation').textContent,/고정 규격/); assert.equal(encode(proposal),issued); assert.equal(proposal.quote.total,1480); assert.equal(proposal.design.parts.find(q=>q.id===shelf.id).d,400);
  a.document.activeElement = null; a.onCatalog();
  assert.equal(inspector.contains(input),false); assert.match(inspector.textContent,/새 샘플 출처/); assert.match(inspector.textContent,/고정 규격/);
  assert.equal(a.HISTORY.edit,0); assert.equal(a.S.dirty,false);
});

test('catalogue refresh preserves the pinned quick-code text, focus, caret and updated preview',()=>{
  const a = harness(); activate(a); a.S.codeText = 'S-W*2'; a.renderCodeEntry();
  const oldInput = a.node('codeIn'); oldInput.focus(); oldInput.setSelectionRange(2,4);
  a.S.editing = true; a.S.catalogDb = catalogue(); a.onCatalog();
  const current = a.node('codeIn'); assert.notEqual(current,oldInput); assert.equal(a.document.activeElement,current);
  assert.equal(current.value,'S-W*2'); assert.equal(current.selectionStart,2); assert.equal(current.selectionEnd,4);
  assert.match(a.node('codePreview').textContent,/S-W × 2/); assert.equal(a.node('palBody').contains(current),false);
  assert.ok(a.renders.pal>0); assert.equal(a.S.codeText,'S-W*2'); assert.equal(a.HISTORY.edit,0);
});
