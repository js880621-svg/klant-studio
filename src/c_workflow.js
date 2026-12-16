/* Shared project workflow. Pure design data is the source for every view and issued quote. */
const HISTORY = {undo: [], redo: [], last: '', timer: null, applying: false, edit: 0, draftError: false};
function historyValue(p){ const q = clone(p); delete q.versions; delete q.thumb; return q; }
function historyBegin(){ clearTimeout(HISTORY.timer); HISTORY.undo = []; HISTORY.redo = []; HISTORY.last = JSON.stringify(historyValue(S.cur)); HISTORY.edit = 0; HISTORY.applying = false; historyButtons(); }
function historyButtons(){ const u = $('#historyUndo'), r = $('#historyRedo'); if(u) u.disabled = !HISTORY.undo.length; if(r) r.disabled = !HISTORY.redo.length; updateSaveStatus(); }
function updateSaveStatus(text){ const el = $('#saveStatus'); if(el) el.textContent = text || (saving ? '저장 중' : (S.dirty ? '저장하지 않은 변경' : '저장됨 · v' + num(S.cur && S.cur.revision))); }
function noteEdit(){
  if(!S.cur || HISTORY.applying) return;
  let next = JSON.stringify(historyValue(S.cur)); if(next === HISTORY.last) return;
  /* 공통 마감이 없는 옛 프로젝트: 첫 편집 때 편집 전 상태의 추정값을 고정한다(편집 없이 저장하면 그대로) */
  if(!S.cur.defaults && HISTORY.last && typeof projectFinish === 'function'){ S.cur.defaults = projectFinish(JSON.parse(HISTORY.last)); next = JSON.stringify(historyValue(S.cur)); }
  if(HISTORY.last) HISTORY.undo.push(HISTORY.last); if(HISTORY.undo.length > 40) HISTORY.undo.shift();
  HISTORY.last = next; HISTORY.redo = []; HISTORY.edit++; S.dirty = true; historyButtons();
  clearTimeout(HISTORY.timer); HISTORY.timer = setTimeout(() => {
    try { if(!Store.saveDraft(S.cur))throw Error('quota'); HISTORY.draftError = false; }
    catch(e){ if(!HISTORY.draftError){ HISTORY.draftError = true; toast('자동 임시 저장 공간이 부족합니다. 프로젝트 저장을 눌러 주세요.'); } }
  }, 450);
}
function historyStep(redo){
  if(!S.cur) return; const from = redo ? HISTORY.redo : HISTORY.undo, to = redo ? HISTORY.undo : HISTORY.redo; if(!from.length) return;
  to.push(HISTORY.last); const next = from.pop(), live = S.cur;
  S.cur = Object.assign(JSON.parse(next), {revision: live.revision, versions: live.versions, thumb: live.thumb});
  HISTORY.last = next; HISTORY.edit++; HISTORY.applying = true; S.dirty = true; S.sel = null;
  if(V.ok){ V.buildRoom(); V.rebuild(); } renderDesign(); HISTORY.applying = false; historyButtons(); if(!Store.saveDraft(S.cur))toast('임시 저장 공간이 부족합니다. 프로젝트 저장을 눌러 주세요.');
}
function svgPlan(p){
  const r = p.room, fs = Math.max(52, r.w / 50), root = svg('svg', {viewBox: [-200,-250,r.w+400,r.d+500].join(' '), role:'img','aria-label':'평면도, 단위 mm', preserveAspectRatio:'xMidYMid meet'});
  root.append(svg('rect',{x:0,y:0,width:r.w,height:r.d,fill:'#fafafa',stroke:'#aaa','stroke-width':3,'stroke-dasharray':(r.walls||[]).length?'20 12':null}));
  const label=(x,y,text)=>svg('text',{x,y,'text-anchor':'middle','font-size':fs,fill:'#333'},text);
  root.append(label(r.w/2,-90,fmt(r.w)+' mm'),label(r.w/2,r.d+150,'깊이 '+fmt(r.d)+' mm · 천장 '+fmt(r.h)+' mm'));
  drawPlanWalls(root,p);
  const shown=new Set();p.parts.slice().sort((a,b)=>num(b.y)-num(a.y)).forEach(q=>{
    const post=q.type==='post', d=post?POST.d:(q.type==='hanger'?26:num(q.d,30)), x=post?q.x-POST.w/2:q.x, z=q.type==='cabinet'?0:POST.gap+(post?0:POST.d)+(q.type==='hanger'?num(q.z,280)-13:0), w=post?POST.w:q.w;
    const key=[q.type,x,z,w,d].join(':');if(shown.has(key)&&q.id!==S.sel)return;shown.add(key);
    const g=svg('g',{style:'cursor:pointer'}); g.append(svg('rect',{x,y:z,width:w,height:d,fill:finHex(q),'fill-opacity':q.type==='shelf'?.35:.7,stroke:q.id===S.sel?'#b66c09':'#333','stroke-width':q.id===S.sel?12:3}));
    if(!post && (q.id===S.sel || boxType(q))) g.append(label(x+w/2,z+d/2,TYPE[q.type]+' '+fmt(q.w)));
    g.addEventListener('click',()=>select(q.id)); root.append(g);
  });
  return root;
}
function drawPlanWalls(root,p){
  const r=p.room;
  if(p.walls&&p.walls.on){const bs=wallBoxes(p.walls).filter(b=>b.g<2);bs.forEach(b=>root.append(svg('rect',{x:b.x0,y:b.z0,width:b.x1-b.x0,height:b.z1-b.z0,fill:b.g?'#b9b4aa':'#55585c'})));p.walls.opens.forEach(o=>{const b=wallSpan(p.walls,o.r);root.append(svg('rect',{x:b.x0,y:b.z0,width:b.x1-b.x0,height:b.z1-b.z0,fill:'#2f9e5a','fill-opacity':.5}));});return;}
  (r.walls || []).forEach(w=>{
    root.append(svg('line',{x1:w.x1,y1:w.z1,x2:w.x2,y2:w.z2,stroke:'#555','stroke-width':Math.max(1,num(w.thickness,1))}));
    const length=Math.hypot(w.x2-w.x1,w.z2-w.z1);if(!length)return;
    (w.openings||[]).forEach(o=>{const a=o.offset/length,b=(o.offset+o.width)/length;root.append(svg('line',{x1:w.x1+(w.x2-w.x1)*a,y1:w.z1+(w.z2-w.z1)*a,x2:w.x1+(w.x2-w.x1)*b,y2:w.z1+(w.z2-w.z1)*b,stroke:o.type==='door'?'#fafafa':'#85bfd3','stroke-width':Math.max(1,num(w.thickness,1))+2}));});
  });
}
/* 겹침 표시(D-OVERLAP-MARK): 남아 있는 겹침(validateDesign의 collision·post-collision)의 자리에 검정 사선 빗금 + 검정 점선 윤곽 + "!" 배지.
   색을 더하지 않는다(선택은 조명 색). rects: [{x,y,w,h,aId,bId,message}] SVG 좌표(mm). 얇은 겹침도 보이게 그림만 최소 크기로 넓힌다 */
let OVERLAP_SVG=0;
function overlapSvg(root,rects,fs){
  if(!rects.length) return;
  const id='ovh'+(++OVERLAP_SVG), defs=svg('defs'), pat=svg('pattern',{id,patternUnits:'userSpaceOnUse',width:36,height:36,patternTransform:'rotate(45)'});
  pat.append(svg('line',{x1:0,y1:0,x2:0,y2:36,stroke:'#000','stroke-width':7})); defs.append(pat); root.append(defs);
  rects.forEach(r=>{
    const min=Math.max(40,fs*.6), w=Math.max(r.w,min), hh=Math.max(r.h,min), x=r.x-(w-r.w)/2, y=r.y-(hh-r.h)/2;
    const g=svg('g',{class:'overlap-mark','data-parts':r.aId+' '+r.bId});
    g.append(svg('rect',{x,y,width:w,height:hh,fill:'url(#'+id+')',stroke:'#000','stroke-width':6,'stroke-dasharray':'18 10',style:'pointer-events:none'}));
    /* "!" 배지는 HTML 버튼으로 도면 위(치수 입력칸보다 위)에 화면 픽셀 크기로 올린다: 지름 24px, 누르는 영역 44px.
       SVG는 무대 크기에 맞춰 줄어들므로 SVG 안에 그리면 휴대폰에서 몇 px로 작아진다. 여기서는 자리(anchor)만 남긴다 */
    g.append(svg('circle',{class:'overlap-anchor',cx:x+w,cy:y,r:0,'data-a':r.aId,'data-msg':r.message}));
    root.append(g);
  });
}
function placeOverlapBadges(root){
  const dims=$('#dims'); if(!dims) return;
  let layer=$('#overlapBadges'); if(!layer){ layer=h('div',{id:'overlapBadges',class:'ovl'}); }
  dims.append(layer); layer.textContent='';   /* 맨 뒤에 붙여 치수 입력칸보다 위에 둔다 */
  const anchors=root?Array.from(root.querySelectorAll('.overlap-anchor')):[], m=anchors.length&&root.getScreenCTM&&root.getScreenCTM(), o=layer.getBoundingClientRect();
  if(!m||!o.width) return;
  const placed=[];
  anchors.forEach(an=>{
    const pt=new DOMPoint(Number(an.getAttribute('cx')),Number(an.getAttribute('cy'))).matrixTransform(m);
    let x=clamp(pt.x-o.left,22,o.width-22), y=clamp(pt.y-o.top,22,o.height-22);
    for(let n=0;n<8&&placed.some(q=>Math.hypot(q[0]-x,q[1]-y)<46);n++) y=y+46>o.height-22?y-46:y+46;   /* 배지끼리 누르는 영역이 겹치지 않게 비켜 놓는다 */
    placed.push([x,y]); const msg=an.getAttribute('data-msg'), id=an.getAttribute('data-a');
    const b=h('button',{type:'button',class:'ovl-b','aria-label':msg,title:msg,onclick:ev=>{ev.stopPropagation();select(id);}});
    b.style.left=Math.round(x)+'px'; b.style.top=Math.round(y)+'px'; layer.append(b);
  });
  if(!placeOverlapBadges.ro&&typeof ResizeObserver==='function'){placeOverlapBadges.ro=new ResizeObserver(()=>{const r=$('#elev svg');if(r&&!$('#dims').hidden)placeOverlapBadges(r);});placeOverlapBadges.ro.observe(dims);}
}
function renderPlan(){renderInteractivePlan();}
function svgElevation(p){
  const r=p.room,root=svg('svg',{viewBox:[-100,-150,r.w+200,r.h+350].join(' '),role:'img','aria-label':'제안 입면도, 단위 mm'});
  root.append(svg('rect',{x:0,y:0,width:r.w,height:r.h,fill:'#fff',stroke:'#666','stroke-width':5}));
  p.parts.forEach(q=>{const post=q.type==='post',w=post?POST.w:q.w,hh=post?q.h:(q.type==='shelf'?THICK[q.mat]:q.type==='hanger'?25:q.h),x=post?q.x-POST.w/2:q.x,y=post?r.h-q.h:r.h-num(q.y)-(boxType(q)?q.h:0);root.append(svg('rect',{x,y,width:w,height:hh,fill:q.mat==='wood'?(q.woodColor||'#b08d6a'):finHex(q),stroke:'#444','stroke-width':2}));if(q.led){const l=lightingLength(q);root.append(svg('line',{x1:q.x+(q.w-l)/2,y1:y+hh+8,x2:q.x+(q.w+l)/2,y2:y+hh+8,stroke:'#dba645','stroke-width':12}));}});
  root.append(svg('text',{x:r.w/2,y:-50,'font-size':Math.max(50,r.w/55),'text-anchor':'middle'},fmt(r.w)+' × '+fmt(r.h)+' mm'));
  return root;
}
function redrawFlat(){ if(S.stage==='plan') renderPlan(); else if(S.stage==='elev') renderElev(); }
function modelStatusText(part){const st=typeof V!=='undefined'&&V.modelStatus?V.modelStatus(part):null;return st?'3D 모델: '+(st.message||st.status):'';}
function renderInspector(){
  const body=$('#inspectorBody'); if(!body || !S.cur) return;
  /* 입력 중에는 패널을 다시 그리지 않는다. 치수에 따라 바뀌는 3D 모델 줄만 고친다 */
  if(body.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { const note=$('#inspModelNote'),sel=partById(S.sel),line=sel?modelStatusText(sel):'';if(note&&line)note.textContent=line; renderValidationBadge(); return; }
  body.textContent=''; const part=partById(S.sel);
  if(!part){ body.append(h('h3',{text:'부품을 선택하세요'}),h('p',{class:'note',text:'평면·입면·3D에서 부품을 누르면 치수, 마감과 제작 조건을 확인할 수 있습니다.'})); renderValidationBadge(); return; }
  const tabs=h('div',{class:'tabs',role:'group','aria-label':'선택 부품 속성'}), detail=h('div');
  const tab=S.inspectorTab||'size'; [['size','치수·연결'],['finish','마감'],['rules','제작 조건']].forEach(a=>tabs.append(chip(a[1],tab===a[0],()=>{S.inspectorTab=a[0];renderInspector();})));
  body.append(h('b',{text:TYPE[part.type]+' · '+(part.code||'코드 미지정')}));
  /* P-OVERLAP-NOTE: 선택 부품이 겹친 상대(어느 쪽에서 검사됐든)와 겹친 크기, 상대 부품으로 가기 */
  overlapMarks(validateDesign(S.cur)).filter(m=>m.aId===part.id||m.bId===part.id).forEach(m=>{const other=partById(m.aId===part.id?m.bId:m.aId);if(!other)return;const name=(other.code||TYPE[other.type]||'부품');
    body.append(h('p',{class:'note overlap-note',role:'status'},h('b',{text:'겹침 '}),name+' · 가로 '+fmt(m.overlap.w)+' × 높이 '+fmt(m.overlap.h)+'mm ',h('button',{type:'button',class:'btn sm quiet',text:'상대 부품 보기',onclick:()=>select(other.id)})));});
  if(typeof overlapBlocked==='function'&&overlapBlocked(S.cur,part))body.append(overlapFixNote(part));
  body.append(tabs,detail);
  const modelLine=modelStatusText(part);if(modelLine)body.append(h('p',{class:'note',id:'inspModelNote',text:modelLine}));
  if(tab==='rules'){
    const v=validateDesign(S.cur), list=v.errors.concat(v.warnings).filter(x=>x.partId===part.id||((x.code==='collision'||x.code==='post-collision')&&x.relatedPartId===part.id));
    detail.append(h('p',{class:'note',text:'기하 검토와 등록된 제작 조건을 함께 확인합니다. 미등록 규격은 제작 가능 여부를 보증하지 않습니다.'}));
    list.forEach(x=>detail.append(h('p',{class:'note',text:x.message})));
    const item=catFind(keyOf(part),part.code,part.catalogId);
    detail.append(h('p',{text:'사양 출처: '+((item&&item.source)||'미등록')}),h('p',{text:'단가 출처: '+((item&&item.priceSource)||'미등록')}));
    if(!list.length) detail.append(h('p',{text:'등록된 조건 내에서 위반이 발견되지 않았습니다.'}));
  } else {
    renderForm(detail);
    Array.from(detail.children).forEach((node,i)=>{
      if(i===0){ node.hidden=true; return; }
      const title=(node.querySelector('h3')||{}).textContent||'';
      const finish=/마감|재질|유리|목재/.test(title);
      node.hidden=tab==='finish'?!finish:finish;
    });
    if(tab==='finish' && part.woodTex){ const scale=part.woodTexScale||{w:1000,h:1000}; detail.append(h('h3',{text:'이미지 실제 반복 크기 (mm)'}),h('div',{class:'grid2'},['w','h'].map(k=>h('label',{class:'fld'},h('span',{text:k==='w'?'가로 반복':'세로 반복'}),h('span',{class:'inp'},h('input',{type:'number',min:1,value:scale[k],onchange:e=>{part.woodTexScale=Object.assign({},scale,{[k]:Math.max(1,num(e.target.value,1000))});changed();}})))))); }
  }
  renderValidationBadge();
}
function renderValidationBadge(){
  let box=$('#designValidation'); if(!box){ box=h('div',{id:'designValidation',class:'validation',role:'status'}); $('#inspectorBody').append(box); }
  const v=validateDesign(S.cur); box.textContent='';
  const count=v.errors.length; box.append(h('b',{text:count?'설계 점검 '+count+'건':'기하 검토 완료'}));
  v.errors.slice(0,6).forEach(x=>box.append(h('button',{type:'button',class:'btn sm quiet',text:x.message,onclick:()=>select(x.partId)})));
  if(v.warnings.length) box.append(h('span',{class:'note',text:'제작 확인 '+v.warnings.length+'건 · 등록되지 않은 사양을 확인하세요.'}));
}
/* 사양 창 '추가 부속' 칸: [부속 제품 | 제품 1개당 수량 | 단위 | 마감 따라감 | ×], + 부속 연결(부속 종류 제품 고르기), 견적 미리보기.
   손대기 전에는 d.accessories를 만들지 않는다(부속을 정하지 않은 옛 제품에 빈 칸을 더하지 않음). check()는 저장 전에 처음 틀린 칸을 돌려준다 */
function accessoryEditor(d){
  const wrap=h('div',{class:'specsec accsec',id:'specAcc'}), links=accLinks(d).map(x=>Object.assign({},x)), name=d.name||d.code||'이 제품';
  let picking=false,query='',cursor=0;const fields=new Map();
  const commit=()=>{d.accessories=links;};
  const find=ref=>S.catalog.find(i=>i.id===ref)||null;
  const perOf=l=>l.per==null||l.per===''?'piece':l.per;
  const whole=(l,acc)=>perOf(l)==='piece'&&acc&&acc.unit==='EA';
  const qtyIssue=(l,acc)=>{const q=Number(l.qtyPer);if(!registeredNumber(l.qtyPer)||q<=0)return '수량은 0보다 커야 합니다. 이 부속을 쓰지 않으면 ×로 빼세요.';if(whole(l,acc)&&!Number.isInteger(q))return '개 단위 부속은 정수로 넣으세요.';if(Math.abs(q*100-Math.round(q*100))>1e-6)return '수량은 0.01 단위까지 넣을 수 있습니다.';return '';};
  const priceNote=acc=>acc.pricing&&acc.pricing.finishPrices&&Object.keys(acc.pricing.finishPrices).length?'마감별 단가':registeredNumber(acc.price)?(acc.unit==='M'?'m당 ':'개당 ')+won(acc.price):'단가 미등록';
  const candidates=()=>S.catalog.filter(i=>i.key==='acc'&&i.id!==d.id&&(!query||(String(i.code||'')+' '+String(i.name||'')).toLowerCase().includes(query.toLowerCase())));
  const link=it=>{if(links.some(l=>l.ref===it.id))return;links.push({ref:it.id,qtyPer:1,inheritFinish:true});commit();picking=false;query='';draw();const f=fields.get(it.id);if(f){f.focus();f.select();}};
  function draw(){
    wrap.textContent='';fields.clear();
    wrap.append(h('div',{class:'sechead'},h('b',{text:'추가 부속'}),h('span',{class:'note',text:name+' 1개를 놓을 때 함께 견적에 들어갈 제품'})));
    const box=h('div',{class:'acclist'});
    if(!links.length)box.append(h('p',{class:'note',text:'연결한 부속이 없습니다. '+name+' 1개에 엔드캡·브래킷이 늘 따라붙으면 여기에 연결하세요.'}));
    else box.append(h('div',{class:'accrow head','aria-hidden':'true'},h('span',{text:'부속 제품'}),h('span',{text:'제품 1개당 수량'}),h('span'),h('span')));
    links.forEach((l,i)=>{
      const acc=find(l.ref),why=acc?accessoryLinkIssue(d,l):'',qi=acc?qtyIssue(l,acc):'',msgId='accMsg_'+i;
      const qty=h('input',{type:'number',min:0,step:whole(l,acc)?1:0.01,inputmode:'decimal','aria-label':(acc?acc.name:'삭제된 제품')+' 제품 1개당 수량',value:l.qtyPer==null?'':String(l.qtyPer),disabled:!acc,'aria-invalid':qi?'true':'false','aria-describedby':qi||why?msgId:null,
        onchange:e=>{const v=e.target.value.trim();l.qtyPer=v===''?null:Number(v);commit();draw();const f=fields.get(l.ref);if(f)f.focus();}});
      if(acc)fields.set(l.ref,qty);
      const per=d.unit==='M'&&acc?h('select',{'aria-label':(acc.name||acc.code)+' 수량 기준',value:perOf(l),onchange:e=>{if(e.target.value==='m')l.per='m';else delete l.per;commit();draw();}},h('option',{value:'piece',text:unitWord(acc)+' / 제품 1개당'}),h('option',{value:'m',text:unitWord(acc)+' / 제품 1m당'})):h('span',{class:'unit',text:acc?unitWord(acc):''});
      const fin=acc?h('label',{class:'check',title:'놓은 제품의 마감(티타늄그레이·로즈골드·RAL)으로 부속 줄을 나누고, 부속의 마감별 단가를 씁니다.'},h('input',{type:'checkbox',checked:!!l.inheritFinish,onchange:e=>{l.inheritFinish=e.target.checked;commit();}}),'마감 따라감'):h('span');
      box.append(h('div',{class:'accrow'+(acc?'':' gone')+(qi?' bad':'')},
        h('div',{class:'accwho'},acc?h('b',{text:acc.name||acc.code}):h('b',{text:'삭제된 제품'}),h('span',{class:'note',text:acc?(acc.code||'')+' · '+priceNote(acc):l.ref+' · Products에서 지워졌습니다'})),
        h('div',{class:'q'},h('span',{class:'inp'},qty),per,fin),
        h('button',{type:'button',class:'btn sm quiet x','aria-label':(acc?acc.name:'삭제된 제품')+' 부속 빼기',text:'×',onclick:()=>{links.splice(i,1);commit();draw();}}),
        qi||why||!acc?h('p',{class:'err',id:msgId,text:qi||why||'연결한 부속이 삭제되었습니다. 견적에는 미확정으로 남습니다. ×로 빼세요.'}):null));
    });
    const tools=h('div',{class:'accadd'},h('button',{type:'button',class:'btn sm','aria-expanded':picking?'true':'false',text:'+ 부속 연결',onclick:()=>{picking=!picking;query='';cursor=0;draw();const s=wrap.querySelector('#accSearch');if(s)s.focus();}}),h('span',{class:'note',text:"부속은 Products에 먼저 종류 '부속'인 제품으로 등록되어 있어야 합니다."}));
    box.append(tools);
    if(picking){
      const list=candidates(),free=list.filter(i=>!links.some(l=>l.ref===i.id));cursor=Math.max(0,Math.min(cursor,free.length-1));
      const lb=h('ul',{class:'accpick',role:'listbox',id:'accPick','aria-label':'부속 제품'});
      list.forEach(i=>{const used=links.some(l=>l.ref===i.id),on=!used&&free[cursor]===i;lb.append(h('li',{role:'option','aria-selected':on?'true':'false','aria-disabled':used?'true':null,id:'accOpt_'+i.id,class:used?'used':null,onclick:()=>{if(!used)link(i);}},h('span',{text:i.code||''}),h('span',{text:i.name||''}),h('span',{class:'note',text:used?'이미 연결됨':priceNote(i)})));});
      if(!list.length)lb.append(h('li',{class:'note',text:query?'찾는 부속이 없습니다.':"종류가 '부속'인 제품이 없습니다. 표에서 제품의 종류를 '부속'으로 정하면 여기에 나옵니다."}));
      const search=h('input',{type:'search',id:'accSearch',placeholder:'코드·이름 검색','aria-label':'부속 제품 검색','aria-controls':'accPick',role:'combobox','aria-expanded':'true','aria-activedescendant':free[cursor]?'accOpt_'+free[cursor].id:null,value:query,
        oninput:e=>{query=e.target.value;cursor=0;draw();const s=wrap.querySelector('#accSearch');if(s){s.focus();}},
        onkeydown:e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();cursor+=e.key==='ArrowDown'?1:-1;draw();const s=wrap.querySelector('#accSearch');if(s)s.focus();}else if(e.key==='Enter'){e.preventDefault();if(free[cursor])link(free[cursor]);}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();picking=false;draw();}}});
      box.append(h('div',{class:'accpicker'},h('span',{class:'inp'},search),lb,h('p',{class:'note',text:"종류가 '부속'인 제품만 나옵니다. 자기 자신("+(d.code||name)+')은 나오지 않습니다. ↑↓로 고르고 Enter로 넣습니다.'})));
    }
    wrap.append(box);
    /* 견적 미리보기: 이 제품 3개를 놓았을 때 */
    const live=links.map(l=>({l,acc:find(l.ref)})).filter(x=>x.acc);
    if(live.length){
      const n=3,len=registeredNumber(d.dim)&&Number(d.dim)>0?Number(d.dim):null,probe=d.key==='post'?{type:'post',h:len}:{w:len};
      const t=h('table',{class:'accprev'},h('thead',null,h('tr',null,h('th',{text:'제품'}),h('th',{class:'num',text:'수량'}),h('th',{text:'구분'}))));
      const tb=h('tbody');tb.append(h('tr',null,h('td',{text:[d.code,d.name].filter(Boolean).join(' ')}),h('td',{class:'num',text:n+'개'+(d.unit==='M'?' (길이 합계로 m 계산)':'')}),h('td',{text:'배치'})));
      live.forEach(({l,acc})=>{const bad=accessoryLinkIssue(d,l)||qtyIssue(l,acc),q=bad?null:perOf(l)==='piece'?n*Number(l.qtyPer):len?n*accessoryQty(l,probe,acc):null;
        tb.append(h('tr',null,h('td',{text:[acc.code,acc.name].filter(Boolean).join(' ')}),h('td',{class:'num',text:q==null?(bad?'확인 필요':'길이에 따라'):qtyFmt(q)+(acc.unit==='M'?'m':'개')}),h('td',{text:'추가 부속'+(registeredNumber(acc.price)||acc.pricing&&acc.pricing.finishPrices?'':' · 단가 확인 필요')})));});
      t.append(tb);
      wrap.append(h('p',{class:'note',text:'견적에 이렇게 들어갑니다 · '+name+' '+n+'개를 놓았을 때'}),t,
        h('p',{class:'note',text:live.some(x=>perOf(x.l)==='m')?'개당 부속은 '+name+' 길이와 상관없이 놓은 개수 × 제품 1개당 수량입니다. m당 부속은 제품 길이 1m마다 셉니다'+(len?'(기본 치수 '+fmt(len)+'mm로 계산한 예).':'.'):'수량은 '+name+' 길이와 상관없이 놓은 개수 × 제품 1개당 수량입니다.'}),
        h('p',{class:'note',text:'추가 부속은 저장된 프로젝트 견적에 바로 반영됩니다(발행한 제안은 그대로).'}));
    }
  }
  draw();
  return {el:wrap,check:()=>{for(const l of links){const acc=find(l.ref);const why=acc?qtyIssue(l,acc)||accessoryLinkIssue(d,l):'연결한 부속이 삭제되었습니다. ×로 빼세요.';if(why)return {message:'추가 부속: '+why,field:fields.get(l.ref)||null};}return null;}};
}
/* GLB 단위 확인: 읽은 크기(폭×높이×깊이)와 다음 행동을 보여 주고 '이대로 등록'/'취소'를 고르게 한다. 고르기 전에는 모델을 저장하지 않는다.
   잘못된 단위일 가능성이 큰 상황이라 포커스는 등록하지 않는 쪽('취소')에 둔다. 글자는 검정(빨강은 삭제 확인 전용) */
function unitAsk(box,n,unit){
  return new Promise(done=>{
    const mm=x=>(Math.round(x*10)/10).toLocaleString('ko-KR'),pick=v=>{box.textContent='';box.hidden=true;done(v);};
    const read=unit==='mm'?'밀리미터':'미터',other=unit==='mm'?'미터':'밀리미터';
    const no=h('button',{type:'button',class:'btn sm',id:'unitNo',text:'취소',onclick:()=>pick(false)});
    box.textContent='';box.hidden=false;
    box.append(h('p',{text:'읽은 크기가 '+mm(n.w)+'×'+mm(n.h)+'×'+mm(n.d)+'mm(폭×높이×깊이)입니다. '+read+'로 읽었습니다. '+other+"로 만든 모델이면 '취소'를 누르고 단위를 '"+other+"'로 바꿔 다시 등록하세요."}),
      h('div',{class:'acts'},h('button',{type:'button',class:'btn sm',id:'unitOk',text:'이대로 등록',onclick:()=>pick(true)}),no));
    no.focus();
  });
}
function catalogueSpecs(it){
  if(!S.admin) return;
  const d=clone(it), rules=d.constraints||{}, err=h('p',{class:'err',role:'alert'}),unitBox=h('div',{class:'unitask',id:'unitAsk',role:'alert',hidden:true});let uploading=false; /* 단위 확인은 err와 다른 칸: 다른 안내가 확인 버튼을 지우지 않게 */
  const field=(key,title)=>h('label',{class:'fld'},h('span',{text:title}),h('span',{class:'inp'},h('input',{value:d[key]||'',onchange:e=>{d[key]=e.target.value.trim();}})));
  /* 예시(sample) 제품은 이 창의 '제품 저장'으로 실제 제품이 되고 지금 단가가 실제 견적에 쓰인다. 저장 전에 그 사실을 알린다 */
  const wasSample=!!it.sample, priced=registeredNumber(it.price), accEd=accessoryEditor(d);
  const sampleNote=wasSample?h('p',{class:'note',id:'specSampleNote'},h('b',{text:"이 제품은 '예시'입니다."}),priced?" '제품 저장'을 누르면 실제 제품이 되고, 지금 단가 "+fmt(it.price)+'원('+(it.unit==='M'?'m당':'개당')+')도 실제 단가로 쓰입니다. 단가가 맞는지 단가표에서 먼저 확인하세요.':" '제품 저장'을 누르면 실제 제품이 됩니다. 단가는 단가표에서 넣으세요."):null;
  /* 예시 3D 모델(저장소 models/examples/)이 붙은 제품은 저장하면 그 연결도 실제 카탈로그에 남는다 */
  const modelNote=it.model&&it.model.example?h('p',{class:'note',id:'specModelNote',text:'예시 3D 모델이 연결되어 있습니다. 제품을 저장하면 이 예시 모델 연결도 카탈로그에 함께 저장됩니다.'}):null;
  const body=[sampleNote,modelNote,h('p',{class:'note',text:'제조사 확인 자료에 있는 값만 등록하세요. 빈 값은 제작 확인 필요로 남습니다.'}),h('div',{class:'grid2 specpair'},field('brand','브랜드'),field('modelName','모델')),
    /* 5단계: 분류·공급 구분·제조사(모두 선택, 보여 주기·찾기 전용). 빈 값은 ''로 저장한다 */
    h('div',{class:'grid2 specpair'},h('label',{class:'fld'},h('span',{text:'분류 (선택)'}),h('span',{class:'inp'},h('input',{id:'specCategory',maxlength:40,list:'specCategoryList',value:d.category||'',onchange:e=>{d.category=e.target.value.trim();}}),h('datalist',{id:'specCategoryList'},[...new Set(S.catalog.map(x=>String(x.category||'').trim()).filter(Boolean))].map(c=>h('option',{value:c}))))),
    h('label',{class:'fld'},h('span',{text:'공급 구분 (선택)'}),h('select',{id:'specSupply',value:SUPPLY[d.supplyType]!=null?(d.supplyType||''):'',onchange:e=>{d.supplyType=e.target.value;}},Object.keys(SUPPLY).map(k=>h('option',{value:k,text:SUPPLY[k]}))))),
    h('p',{class:'note',text:'분류는 비우면 종류('+(KEYS[d.key]||'')+')로 보입니다. 카드·찾기에만 씁니다.'}),
    h('label',{class:'fld'},h('span',{text:'제조사·공급사 (선택)'}),h('span',{class:'inp'},h('input',{id:'specMaker',maxlength:60,value:d.maker||'',onchange:e=>{d.maker=e.target.value.trim();}}))),
    h('p',{class:'note',text:'작업자 계정에도 보입니다. 거래처에 알리면 안 되는 이름은 적지 마세요.'}),field('source','사양 출처 / 문서 페이지'),field('priceSource','단가 출처 / 적용일'),
    /* 쓰는 파트: 여러 개. 누르기 전에는 d.areas를 만들지 않는다(파트를 정하지 않은 옛 제품에 빈 칸을 더하지 않음) */
    h('div',{class:'specsec'},h('b',{text:'쓰는 파트'}),h('span',{class:'note',text:' 여러 개 고를 수 있습니다'}),
      h('div',{class:'areatog',role:'group','aria-label':'쓰는 파트',id:'specAreas'},Object.keys(AREAS).map(a=>{const b=h('button',{type:'button','data-area':a,'aria-pressed':areasOf(d).includes(a)?'true':'false',text:AREAS[a],onclick:()=>{d.areas=withArea(d.areas,a,!areasOf(d).includes(a));press(b,areasOf(d).includes(a));}});return b;})),
      h('p',{class:'note',text:'포스트처럼 여러 파트에 쓰는 제품은 복사하지 말고 해당 파트를 모두 켜세요. 하나도 켜지 않으면 모든 파트의 설계 화면에 보입니다.'})),
    accEd.el,
    h('label',{class:'fld'},h('span',{text:'제작 조건 JSON'}),h('textarea',{class:'area',style:'min-height:200px',value:JSON.stringify(rules,null,2),id:'catalogRules'})),
    h('p',{class:'note',text:'지원: w/h/d별 {min,max,step,base}, fixed:{w,h,d}, finishes[], materials[], incompatibleKeys[], mountPitch. 함께 들어가는 부속은 아래 추가 부속 칸에서 연결합니다. 제조사 확인 전에는 빈 객체 {}를 유지합니다.'}),
    h('label',{class:'fld'},h('span',{text:'모델 크기 단위'}),h('select',{id:'modelUnit'},h('option',{value:'m',text:'미터'}),h('option',{value:'mm',text:'밀리미터'}))),
    h('div',null,h('b',{text:'크기 변경 허용 축'}),h('p',{class:'note',text:'기본은 고정 형상입니다. 제조사 형상이 비율 확대를 허용할 때만 선택하세요.'}),['w','h','d'].map(k=>h('label',{class:'check'},h('input',{type:'checkbox',id:'axis_'+k,checked:!!(d.model&&d.model.stretchAxes||[]).includes(k)}),{w:'폭',h:'높이',d:'깊이'}[k]))),
    h('label',{class:'btn'},'GLB 모델 등록',h('input',{type:'file',accept:'.glb',hidden:true,onchange:async e=>{
      const pickEl=e.target,file=pickEl.files[0]; if(!file)return;uploading=true; err.textContent='모델을 확인하고 저장하는 중입니다…';
      try{const unit=$('#modelUnit').value,model=await V.importModel(file,{unit,stretchAxes:['w','h','d'].filter(k=>$('#axis_'+k).checked)});
        if(glbUnitDoubt(model.nominal)&&!(await (err.textContent='',unitAsk(unitBox,model.nominal,unit)))){err.textContent='등록하지 않았습니다. 모델 크기 단위를 고른 뒤 다시 등록하세요.';return;}
        const ref=await Store.putModel(model);d.model=Object.assign({},model,{ref});delete d.model.data;err.textContent="모델 저장 완료 · 아래 '제품 저장'을 눌러 이 제품에 연결하세요.";}
      catch(e){err.textContent=e.message||'모델을 읽지 못했습니다.';}finally{uploading=false;pickEl.value='';}
    }})),h('p',{class:'note',text:d.model?'연결 모델: '+d.model.name:'GLB는 재질을 포함한 파일을 사용하세요. 3DS 원본은 Blender 등에서 단위·축·재질을 확인한 뒤 GLB로 변환해 등록합니다.'}),unitBox,err];
  openDlg('제품 사양 수정 · '+[it.code,it.name].filter(Boolean).join(' '),body,[h('button',{class:'btn primary',text:'제품 저장',onclick:async()=>{
    if(uploading){err.textContent=unitBox.hidden?'모델을 저장하는 중입니다. 완료 후 제품을 저장하세요.':"위의 모델 크기 단위를 먼저 확인하세요('이대로 등록' 또는 '취소').";return;}
    const accBad=accEd.check();if(accBad){err.textContent=accBad.message;if(accBad.field)accBad.field.focus();return;}
    try{ const r=JSON.parse($('#catalogRules').value||'{}');if(!r||Array.isArray(r)||typeof r!=='object')throw Error('제작 조건은 객체 형식이어야 합니다.');
      for(const k of ['w','h','d']) if(r[k]){ for(const n of ['min','max','step','base']) if(r[k][n]!=null&&!Number.isFinite(r[k][n]))throw Error(k+' '+n+' 값은 숫자여야 합니다.'); if(r[k].step!=null&&r[k].step<=0)throw Error('변경 단위는 0보다 커야 합니다.'); if(r[k].min!=null&&r[k].max!=null&&r[k].min>r[k].max)throw Error('최소값이 최대값보다 큽니다.'); }
      d.constraints=r;if(d.model)d.model.stretchAxes=['w','h','d'].filter(k=>$('#axis_'+k).checked);d.sample=false;/* 사양 창에서 저장하면 실제 제품이 된다. 표에서 칸 하나를 고칠 때는 sample을 그대로 둔다 */await Store.saveItem(d);closeDlg();toast(wasSample?"제품을 저장했습니다. '예시' 표시를 없앴습니다. 이미 놓인 제품의 형상은 바꾸지 않습니다.":'제품을 저장했습니다. 이미 놓인 제품의 형상은 바꾸지 않습니다.');
    }catch(e){err.textContent=e.message||saveError(e);}
  }})]);
}
async function showTrash(){
  const rows=S.trashProjects||[], body=[h('p',{class:'note',text:'휴지통의 프로젝트와 첨부 자료는 복원할 수 있습니다. 자동 영구 삭제하지 않습니다.'})];
  rows.forEach(p=>body.push(h('div',{class:'group'},h('b',{text:p.name}),h('span',{text:day(p.deletedAt)}),h('button',{class:'btn',text:'복원',onclick:async()=>{try{await Store.restoreProject(p);closeDlg();showTrash();}catch(e){toast(saveError(e));}}}))));
  if(!rows.length)body.push(h('p',{text:'휴지통이 비어 있습니다.'}));openDlg('프로젝트 휴지통',body);
}
async function showVersions(){
  if(!S.cur || S.cur.example)return toast('프로젝트를 먼저 저장하세요.');
  const rows=await Store.listVersions(S.cur.id),body=[h('p',{class:'note',text:'선택한 저장본을 현재 작업에 불러옵니다. 검토 후 저장하면 새 버전이 됩니다.'})];
  rows.forEach(v=>body.push(h('div',{class:'group'},h('b',{text:'v'+v.revision+' · '+day(v.savedAt||v.updatedAt)}),h('button',{class:'btn',text:'이 버전 불러오기',onclick:async()=>{
    try{const restored=clone(v.snapshot); const current=S.cur;S.cur=tidy(Object.assign({},restored,{id:current.id,revision:current.revision,versions:current.versions,proposals:current.proposals||[],requests:current.requests||[]}));closeDlg();changed();if(V.ok)V.buildRoom();renderDesign();toast('저장본을 작업에 불러왔습니다. 저장하면 새 버전으로 남습니다.');}catch(e){toast(saveError(e));}
  }}))));if(!rows.length)body.push(h('p',{text:'이전 저장본이 없습니다.'}));openDlg('저장 이력',body);
}
async function showAdminProjects(){
  const body=h('div',null,h('p',{text:'관리자 권한으로 프로젝트를 확인하는 중입니다.'}));openDlg('관리자 프로젝트 취합',body);
  try{const rows=await Store.listAdminProjects();body.textContent='';body.append(h('p',{class:'note',text:'읽기 전용 취합 목록입니다. 타인의 설계 변경은 원 소유자에게 요청하세요.'}));rows.forEach(p=>body.append(h('div',{class:'group'},h('b',{text:p.name||p.id}),h('p',{text:'담당 '+(p.manager||'미정')+' · '+p.ownerUid+' · v'+num(p.revision)}),h('p',{text:'부품 '+(p.parts||[]).length+'개 · '+(p.deletedAt?'휴지통':day(p.updatedAt))}))));if(!rows.length)body.append(h('p',{text:'취합할 프로젝트가 없습니다.'}));}
  catch(e){body.textContent=e.code==='permission-denied'?'서버의 관리자 취합 규칙이 아직 적용되지 않았거나 권한이 없습니다. Firebase에 저장소 규칙을 배포한 뒤 다시 확인하세요.':saveError(e);}
}
/* 견적에 미확정 품목이 하나라도 있으면 고객 제안을 내지 않고, 어떤 품목인지 보여 준다(고객에게 금액이 빠진 제안이 나가지 않게) */
function showUnresolved(list){
  const body=h('div',null,h('p',{text:'단가나 품목이 정해지지 않은 항목이 있어 고객 제안을 발행하지 않았습니다. 아래 항목을 확정한 뒤 다시 발행하세요.'}));
  list.forEach(x=>body.append(h('p',{class:'note',text:(x.code||KEYS[x.key]||'품목')+' · '+x.reason})));
  openDlg('견적 미확정 '+list.length+'건',body);
}
/* proposalRefs:start — 고객 제안의 "참고" 이미지(사장 결정 2026-12-12): 프로젝트에 첨부한 Render 이미지 중 AI 결과만(ai:true),
   "가구·소품 추가"(aiTask 'add' 또는 noProposal) 결과와 작업 종류를 모르는 것(불러온 외부 이미지·예전 첨부, aiTask 없음)은 뺀다(개발3팀 N3).
   불러온 이미지는 사람이 "제안서 참고로 넣기"를 체크했을 때만 aiTask 'external'. 이미지 참조만 담고 견적(quote)에는 손대지 않는다. 최근 4장까지 */
const AI_REF_LABEL='참고(AI 실사화 · 실제 제품과 다를 수 있음)';
const AI_REF_TASKS=['photoreal','material','lighting','remove','external'];
function proposalRefs(renders){return (Array.isArray(renders)?renders:[]).filter(r=>r&&r.ai===true&&AI_REF_TASKS.includes(r.aiTask)&&r.noProposal!==true&&typeof r.imageRef==='string'&&r.imageRef).slice(-4).map(r=>({imageRef:r.imageRef,label:AI_REF_LABEL,at:r.at||null,size:Array.isArray(r.size)?r.size.slice(0,2):null,demo:r.demo===true}));}
/* proposalRefs:end */
function issueData(p){const q=estimate(p);return {id:rid('proposal'),revision:num(p.revision),at:Date.now(),design:clone(Object.assign({name:p.name,manager:p.manager,line:p.line,room:p.room,parts:p.parts,acc:p.acc,render:p.render,walls:p.walls||null},p.terms?{terms:p.terms}:{})),quote:clone(q),camera:V.ok?V.getCam():null,refs:proposalRefs(p.renders),notes:[]};}
async function issueProposal(){
  if(!S.cur || S.cur.example)return toast('프로젝트 이름과 담당자를 입력하고 먼저 저장하세요.');
  if((S.cur.proposals||[]).length>=5){showProposalList();return toast('제안본은 프로젝트당 5개까지 보관합니다. 기존 제안을 파일로 저장한 뒤 목록을 정리하세요.');}
  const v=validateDesign(S.cur);if(v.errors.length)return toast('설계 점검 '+v.errors.length+'건을 먼저 수정하세요.');
  const open=estimate(S.cur).unresolved;if(open.length)return showUnresolved(open);
  const p=S.cur;if(S.dirty){const saved=await saveCurrent();if(!saved||S.cur!==p||S.dirty)return toast('제안 기준 설계를 먼저 저장해 주세요.');}
  const pending=p.parts.map(q=>V.modelStatus?V.modelStatus(q):null).filter(s=>s&&['loading','error','mismatch','fixed'].includes(s.status));
  if(pending.length)return toast('3D 모델을 아직 출력할 수 없습니다. 선택 속성의 모델 상태를 확인하세요.');
  const proposal=issueData(p);if(!proposal.quote.isComplete)return showUnresolved(proposal.quote.unresolved);   /* 저장을 기다리는 사이 카탈로그가 바뀔 수 있어 발행할 스냅샷으로 다시 판정 */
  if(V.ok){try{const image=V.snap(1280,800,{mode:'render',q:.85});proposal.imageRef=await Store.putImage(image);}catch(e){toast('3D 이미지는 만들지 못했습니다. 도면과 견적 제안은 계속할 수 있습니다.');}}
  /* 참고 이미지는 제안 전용 사본으로 보관한다(첨부를 나중에 "빼기"해도 발행한 제안의 이미지가 남도록). 사본을 못 만들면 그 장은 뺀다 */
  for(const r of proposal.refs){try{const u=await Store.getImage(r.imageRef);r.imageRef=safeImg(u)?await Store.putImage(u):null;}catch(e){r.imageRef=null;}}
  proposal.refs=proposal.refs.filter(r=>r.imageRef);
  if(S.cur!==p)return;
  p.proposals=(p.proposals||[]).concat(proposal);changed();const saved=await saveCurrent();if(saved)showProposal(proposal);else toast('제안은 아직 저장되지 않았습니다. 저장 상태를 확인하세요.');
}
function showProposalList(){
  const p=S.cur,list=p.proposals||[],body=h('div',null,h('p',{class:'note',text:'각 제안은 발행 당시 설계와 단가를 유지합니다. 저장 공간 제한으로 프로젝트당 5개까지 보관합니다.'}));
  list.forEach(q=>body.append(h('div',{class:'group'},h('b',{text:day(q.at)+' · 기준 v'+q.revision}),h('p',{text:q.id+' · '+proposalAmount(q.quote)}),h('div',{class:'grid2'},h('button',{class:'btn',text:'제안 열기',onclick:()=>showProposal(q)}),delBtn(()=>{if(S.cur!==p)return;askDelete('제안본 삭제','제안본과 기록한 의견을 프로젝트에서 제거합니다. 필요한 제안은 먼저 제안 파일 저장으로 보관하세요.',async()=>{p.proposals=p.proposals.filter(x=>x.id!==q.id);changed();closeDlg();showProposalList();});},'제안 삭제')))));
  if(!list.length)body.append(h('p',{text:'저장된 제안이 없습니다.'}));openDlg('고객 제안 목록',body,[h('button',{class:'btn primary',text:'새 제안 저장',onclick:issueProposal})]);
}
/* 고객 제안에서 할인 줄을 끈 경우 품목 표 아래 한 줄(웹디자인 명세 1-4, 마스터 확정 문구). 표현을 바꿀 때는 이 상수만 고친다 */
const PROPOSAL_HIDDEN_DISCOUNT_NOTE='품목 금액의 합은 조정 전 금액입니다. 공급가는 조정 후 금액입니다.';
/* 고객 제안의 공통 사양 한 줄(명세 2-1: 고객 쪽은 한 줄만, 표 전체는 직원용 인쇄). 발행 당시 설계 스냅샷으로 센다 */
function proposalSpecLine(design){const c=finishCounts(design);return c.target?'마감: '+finName(projectFinish(design))+', '+(c.exceptions?'예외 '+c.exceptions+'개':'예외 없음'):'';}
/* 발행 당시 견적 스냅샷의 금액. summary가 없는 옛 제안은 다시 계산하지 않고 확정 소계만 보인다(AGENTS.md) */
function proposalAmount(quote){const s=quote&&quote.summary;return quoteTermsActive(s)?(s.provisional?'확정 합계(잠정) ':'합계 ')+won(s.grand):'확정 소계 '+won(quote.total);}
async function showProposal(proposal){
  const p=proposal.design, quote=proposal.quote, body=h('div',{class:'proposal'}), err=h('p',{class:'note'});
  body.append(h('p',{text:'발행 기준 v'+proposal.revision+' · '+day(proposal.at)+' · 제안 '+proposal.id}),h('h2',{text:p.name}),h('p',{text:'담당 '+p.manager+' · '+(p.line||'')}));
  if(proposal.imageRef){const im=h('img',{class:'bigimg',alt:'발행 시점 3D 검토 이미지'});body.append(im);Store.getImage(proposal.imageRef).then(u=>{if(safeImg(u))im.src=u;else im.alt='저장된 이미지를 불러오지 못했습니다.';}).catch(()=>{im.alt='저장된 이미지를 불러오지 못했습니다.';});}
  (proposal.refs||[]).forEach(r=>{const im=h('img',{class:'bigimg',alt:r.label});body.append(h('h3',{text:r.label+(r.demo?' · 미리보기 시연(실제 AI 아님)':'')}),im);Store.getImage(r.imageRef).then(u=>{if(safeImg(u))im.src=u;else im.alt='저장된 이미지를 불러오지 못했습니다.';}).catch(()=>{im.alt='저장된 이미지를 불러오지 못했습니다.';});});
  body.append(h('h3',{text:'평면 · 발행 시점의 배치'}),svgPlan(p),h('h3',{text:'입면 · 발행 시점의 치수'}),svgElevation(p),h('h3',{text:'마감표'}));const specLine=proposalSpecLine(p);if(specLine)body.append(h('p',{id:'P-SPEC-LINE',text:specLine}));
  const ft=h('table',null,h('thead',null,h('tr',null,['코드','품목','폭×높이×깊이 (mm)','마감'].map(x=>h('th',{text:x}))))),fb=h('tbody');
  p.parts.forEach(x=>fb.append(h('tr',null,h('td',{text:x.code||'미지정'}),h('td',{text:TYPE[x.type]}),h('td',{text:[x.w||POST.w,x.h||(x.type==='shelf'?THICK[x.mat]:26),x.d||POST.d].map(fmt).join(' × ')}),h('td',{text:x.type==='cabinet'?(MAT[x.mat]||'')+(HAND[x.hand]?' · 경첩 '+HAND[x.hand]:''):finName(x)+(x.mat?' · '+(MAT[x.mat]||x.mat):'')}))));ft.append(fb);body.append(ft,h('h3',{text:'견적 · '+proposalAmount(quote)}));
  const table=h('table',null,h('thead',null,h('tr',null,['코드','품목','수량','금액'].map(x=>h('th',{text:x}))))),tb=h('tbody');quote.lines.forEach(l=>tb.append(h('tr',null,h('td',{text:l.item.code}),h('td',{text:l.item.name+(l.item.sample?' [샘플]':'')+(HAND[l.hand]?' · 경첩 '+HAND[l.hand]:'')}),h('td',{text:qtyText(l)}),h('td',{text:l.amount==null?'단가 확인 필요':won(l.amount)}))));table.append(tb);body.append(table);
  /* 합계 단계(Q-PRINT-TOTAL). 할인 줄 표시는 제안마다 고른다(기본 표시, showDiscount:false면 숨김). 제안 파일 저장은 지금 보이는 대로 */
  if(quoteTermsActive(quote.summary)){const show=proposal.showDiscount!==false;if(!show&&quote.summary.discount>0)body.append(h('p',{class:'note',id:'Q-ADJUSTED-NOTE',text:PROPOSAL_HIDDEN_DISCOUNT_NOTE}));body.append(quoteSummaryBlock(quote.summary,show,(quote.unresolved||[]).length));
    if(quote.summary.discount>0){const cb=h('input',{type:'checkbox'});cb.checked=show;cb.addEventListener('change',()=>{const live=(S.cur.proposals||[]).find(x=>x.id===proposal.id);if(!live)return;if(cb.checked)delete live.showDiscount;else live.showDiscount=false;changed();showProposal(live);});body.append(h('label',{class:'check no-export'},cb,h('span',{text:'고객 제안에 할인 줄 표시(끄면 공급가부터 보입니다)'})));}}
  (quote.unresolved||[]).forEach(x=>body.append(h('p',{class:'note',text:'미확정: '+(x.code||KEYS[x.key]||'품목')+' · '+x.reason})));
  body.append(h('p',{class:'note',text:'발행 당시 품목·단가를 보관한 제안입니다. 카탈로그 변경은 이 견적을 다시 계산하지 않습니다. 3D 이미지는 형상·마감 검토용이며 제조·전기 확정 자료와 별도로 확인하세요.'}));
  const notes=h('div');(proposal.notes||[]).forEach(x=>notes.append(h('p',{text:day(x.at)+' · '+x.text})));
  const input=h('textarea',{class:'area',placeholder:'이 제안에 대한 수정 요청을 입력하세요.',maxlength:2000});
  body.append(h('h3',{text:'이 제안에 대한 수정 요청'}),notes,input,h('button',{class:'btn',text:'수정 요청 기록',onclick:()=>{const text=input.value.trim();if(!text)return;const live=(S.cur.proposals||[]).find(x=>x.id===proposal.id);if(!live)return;if((live.notes||[]).length>=50)return toast('의견은 제안당 50건까지 보관합니다. 새 제안에 이어 기록하세요.');live.notes=(live.notes||[]).concat({at:Date.now(),text});changed();showProposal(live);}}),err);
  openDlg('고객 제안 · 저장된 설계안',body,[h('button',{class:'btn',text:'제안 파일 저장',onclick:()=>downloadProposal(proposal,body)}),h('button',{class:'btn primary',text:'프로젝트에 저장',onclick:saveCurrent})],'wide');
}
async function downloadProposal(proposal,body){
  const view=body.cloneNode(true);view.querySelectorAll('button,input,textarea,.no-export').forEach(n=>n.remove());
  const html='<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>KLANT 고객 제안</title><style>body{font:16px/1.7 "Malgun Gothic",sans-serif;max-width:1100px;margin:40px auto;padding:20px;color:#16181b}h2,h3{font-weight:800}img,svg{max-width:100%;max-height:650px}table{border-collapse:collapse;width:100%;margin-bottom:30px}td,th{text-align:left;padding:10px;border-bottom:1px solid #ddd}p{white-space:pre-wrap}.qsum{max-width:480px;margin:0 0 30px auto;border-top:2px solid #16181b}.qsum .sumrow{display:flex;justify-content:space-between;padding:6px 0}.qsum .grand{border-top:1px solid #ddd;font-weight:800}@media print{body{margin:0}}</style><body>'+view.outerHTML+'</body></html>';
  const name=safeName(proposal.design.name)+'-제안-'+proposal.id+'.html';if(Store.dl)await Store.dl.save({filename:name,data:new Blob([html],{type:'text/html;charset=utf-8'})});else saveBlob(name,new Blob([html],{type:'text/html;charset=utf-8'}));
}
function workflowWire(){
  if(window.matchMedia('(max-width:759px)').matches){$('#catalogPanel').open=false;$('#inspectorPanel').open=false;}
  $('#historyUndo').addEventListener('click',()=>historyStep(false));$('#historyRedo').addEventListener('click',()=>historyStep(true));
  $$('#stageTabs [data-stage]').forEach(b=>b.addEventListener('click',()=>setStage(b.dataset.stage)));
  $('#quoteSnapshot').addEventListener('click',issueProposal);$('#customerProposal').addEventListener('click',showProposalList);
  $('#projectVersions').addEventListener('click',()=>showVersions().catch(e=>toast(saveError(e))));$('#pTrash').addEventListener('click',showTrash);$('#pAdminAll').addEventListener('click',showAdminProjects);
  document.addEventListener('keydown',e=>{if(!inWork()||/INPUT|TEXTAREA|SELECT/.test((e.target||{}).tagName)||!$('#veil').hidden||$('.vs-lock'))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();historyStep(e.shiftKey);}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();saveCurrent();}});
  window.addEventListener('beforeunload',e=>{if(S.dirty){try{Store.saveDraft(S.cur);}catch(_){}e.preventDefault();e.returnValue='';}});
  window.addEventListener('storage',e=>{if(e.key==='klant.projects.v1'&&S.cur){const remote=LS.get('klant.projects.v1',{})[S.cur.id];if(remote&&num(remote.revision)!==num(S.cur.revision))updateSaveStatus('다른 탭에서 변경됨 · 저장 시 비교');}});
}
