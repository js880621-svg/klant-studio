'use strict';
// Shared stand-in for the product-management screen tests (admin-areas, admin-accessories).
// Runs the real a_core.js, c_workflow.js and the product-management part of c_ui.js with the real local Store.
// Only the browser DOM is replaced by the small stand-in below. All rows are sample furniture data, not real prices.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const core = read('src/a_core.js'), workflow = read('src/c_workflow.js'), ui = read('src/c_ui.js');

function sourceBetween(text, start, end){
  const a = text.indexOf(start), b = text.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'actual source exists: ' + start);
  return text.slice(a, b);
}
const uiSource = [
  sourceBetween(ui, 'let toastTimer', 'function bigImage'),
  sourceBetween(ui, '/* ───────── 제품 관리', '/* ───────── 자료실'),
  sourceBetween(ui, 'function renderEst()', 'function openQuote()')
].join('\n');

function dom(){
  const document = {activeElement: null};
  const matches = (node, selector) => {
    if(!node.tagName) return false;
    const attr = /^\[([\w-]+)="([^"]*)"\]$/.exec(selector);
    if(attr) return node[attr[1]] === attr[2];
    if(selector[0] === '#') return node.id === selector.slice(1);
    if(selector[0] === '.') return String(node.className || '').split(/\s+/).includes(selector.slice(1));
    return node.tagName.toLowerCase() === selector.toLowerCase();
  };
  function element(tag = 'div'){
    let ownText = '';
    const e = {nodeType: 1, tagName: tag.toUpperCase(), children: [], parentNode: null, dataset: {}, value: '', hidden: false, disabled: false,
      append(...nodes){ for(let node of nodes){ if(!node || !node.nodeType) node = document.createTextNode(String(node)); if(node.parentNode) node.remove(); node.parentNode = this; this.children.push(node); } },
      remove(){ if(this.parentNode){ const list = this.parentNode.children; list.splice(list.indexOf(this), 1); this.parentNode = null; } },
      setAttribute(k, v){ this[k] = String(v); if(k.startsWith('data-')) this.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = String(v); },
      getAttribute(k){ return this[k] == null ? null : String(this[k]); },
      removeAttribute(k){ delete this[k]; },
      addEventListener(k, fn){ this['on' + k] = fn; },
      contains(node){ return node === this || this.children.some(c => c === node || (c.contains && c.contains(node))); },
      querySelectorAll(selector){
        const list = selector.split(',').map(s => s.trim()), found = [];
        const visit = node => { for(const c of node.children || []){ if(list.some(s => matches(c, s))) found.push(c); visit(c); } };
        visit(this); return found;
      },
      querySelector(selector){ return this.querySelectorAll(selector)[0] || null; },
      focus(){ document.activeElement = this; }, select(){},
      classList: {add(){}, remove(){}, toggle(){}}
    };
    Object.defineProperty(e, 'textContent', {
      get(){ return ownText + this.children.map(c => c.textContent || '').join(''); },
      set(v){ ownText = String(v); for(const c of this.children) c.parentNode = null; this.children = []; }
    });
    return e;
  }
  document.createElement = element;
  document.createElementNS = (ns, tag) => element(tag);
  document.createTextNode = text => ({nodeType: 3, textContent: String(text), parentNode: null, remove(){ if(this.parentNode){ const l = this.parentNode.children; l.splice(l.indexOf(this), 1); this.parentNode = null; } }});
  document.body = element('body');
  document.querySelector = s => document.body.querySelector(s);
  document.querySelectorAll = s => document.body.querySelectorAll(s);
  for(const id of ['veil', 'toast', 'prodSeg', 'prodNote', 'prodZones', 'prodFind', 'prodTableWrap', 'prodCards', 'prodTable', 'prodEmpty', 'estBody', 'sampleTag', 'stageQuoteTotal', 'totalWon', 'stageQuoteStatus', 'quoteStatus', 'btnPrintQuote']){ const e = element(); e.id = id; document.body.append(e); }
  const add = element('button'); add.id = 'btnAddItem'; document.body.append(add);
  return document;
}

// rows: what is already saved in the local catalogue (undefined = nothing saved yet, only the built-in examples).
function harness(rows, admin = true){
  const document = dom(), memory = new Map();
  if(rows) memory.set('klant.catalog.v1', JSON.stringify([{id: '_meta', kind: 'catalog-meta', initialized: true, schema: 1}].concat(rows)));
  const context = {
    console, Date, Math, JSON, Map, Set, Promise, TextEncoder, encodeURIComponent, unescape, document,
    setTimeout: () => 0, clearTimeout(){}, requestAnimationFrame: () => 0,
    localStorage: {getItem: k => memory.get(k) || null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k)},
    navigator: {}, window: {}, V: {ok: false}, PV: {ok: false}
  };
  vm.createContext(context);
  vm.runInContext(core + '\n' + workflow + '\n' + uiSource + `
globalThis.api = {S, Store, LS, AREAS, useCatalog, renderProducts, addCatalogItem, catalogueSpecs, copyDialog, estimate, renderEst, commitTerms, termsWire, HISTORY, showProposal, issueData, overlapBlocked, overlapDropNote, overlapFixNote};
})();`, context);
  const a = context.api, saves = [];
  a.S.admin = admin; a.Store.mode = 'local';
  /* Same as onCatalog() on the Products screen: refresh the catalogue, then redraw unless focus is inside the table. */
  a.Store.hooks = {catalog: () => { a.useCatalog(); if(!a.node || !a.node('prodTable').contains(document.activeElement)) a.renderProducts(); }};
  a.Store.useCatalogRows(a.LS.get('klant.catalog.v1', [])); a.useCatalog();
  const real = a.Store.saveItem.bind(a.Store);
  a.Store.saveItem = item => { saves.push(JSON.parse(JSON.stringify(item))); return real(item); };
  const out = {...a, context, document, saves, node: id => document.querySelector('#' + id), saved: id => (a.S.catalogDb || []).find(x => x.id === id)};
  a.node = out.node;
  return out;
}
const flush = () => new Promise(r => setImmediate(r));
const rowFor = (a, id) => a.node('prodTable').querySelectorAll('tr').find(tr => tr['data-id'] === id);
const rowIds = a => a.node('prodTable').querySelectorAll('tr').filter(tr => tr['data-id']).map(tr => tr['data-id']);
const dialog = a => a.node('veil');
const button = (root, text) => root.querySelectorAll('button').find(b => b.textContent === text);
const plain = o => JSON.parse(JSON.stringify(o));
const without = (o, ...keys) => { const c = plain(o); keys.forEach(k => delete c[k]); return c; };

module.exports = {harness, flush, rowFor, rowIds, dialog, button, plain, without, sourceBetween, read};
