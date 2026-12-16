
/* ───────── 3D ───────── */
const V = {ok: false, mode: 'design', spots: [], discs: [], leds: [], selObjs: [], need: true, modelCache: new Map(), maxLiveLeds: 8, dragState: null};
let PV = {ok: false};
/* mm ↔ 3D 장면 m 변환(3D디자인1 기준서 §4) — 이 한 쌍만 쓴다(CAMPATH·캡처 meta·벽 숨김·칸 고르기).
   mm: x 정면 벽을 따라 0..W(왼→오), y 위, z 정면 벽 0 → 보는 사람 쪽. 장면 m = (x·0.001 − W·0.001/2, y·0.001, z·0.001). toMm은 1mm 단위로 반올림한다 */
V.toScene = (mm, roomW) => [mm[0] * .001 - roomW * .001 / 2, mm[1] * .001, mm[2] * .001];
V.toMm = (m, roomW) => [Math.round(m[0] * 1000 + roomW / 2), Math.round(m[1] * 1000), Math.round(m[2] * 1000)];
const LOOK = {hemiD: 1.0, keyD: .62, expD: 1.12, hemiR: .05, expR: .95, spot: 1.75, led: 380, fill: .07, room: .16, envR: .3};
function col(hex){ return new THREE.Color(hex).convertSRGBToLinear(); }
function kelvin(k){
  const t = k / 100; let r, g, b;
  if(t <= 66){ r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661; b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307; }
  else { r = 329.698727446 * Math.pow(t - 60, -0.1332047592); g = 288.1221695283 * Math.pow(t - 60, -0.0755148492); b = 255; }
  return new THREE.Color(clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255).convertSRGBToLinear();
}
function makeCtx(r){
  let env = null;
  try{ const pm = new THREE.PMREMGenerator(r); env = pm.fromScene(new THREE.RoomEnvironment(), 0.04).texture; pm.dispose(); }catch(e){}
  return {r, env, mats: new Map(), tex: new Map()};
}
function M(ctx, key, make){ let m = ctx.mats.get(key); if(!m){ m = make(); ctx.mats.set(key, m); } return m; }
function textureRandom(seed){ let value = seed >>> 0; return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; }; }
function grainTex(ctx){
  if(ctx.grain) return ctx.grain; const random = textureRandom(20261211);
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 128);
  for(let i = 0; i < 90; i++){ const y = random() * 128; g.strokeStyle = 'rgba(60,40,20,' + (0.02 + random() * 0.05) + ')'; g.lineWidth = 0.5 + random() * 1.2; g.beginPath(); g.moveTo(0, y); for(let x = 64; x <= 512; x += 64) g.lineTo(x, y + (random() - .5) * 5); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; ctx.grain = t; return t;
}
function floorTex(ctx){
  if(ctx.floor) return ctx.floor; const random = textureRandom(1401);
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d'), rows = 8, ph = 1024 / rows;
  for(let r = 0; r < rows; r++){
    let x = -random() * 300;
    while(x < 1024){
      const len = 300 + random() * 320;
      g.fillStyle = 'rgb(' + Math.round(198 + random() * 14) + ',' + Math.round(180 + random() * 12) + ',' + Math.round(152 + random() * 12) + ')'; g.fillRect(x, r * ph, len, ph);
      g.strokeStyle = 'rgba(70,50,30,.22)'; g.lineWidth = 1.5; g.strokeRect(x + .5, r * ph + .5, len, ph);
      for(let i = 0; i < 14; i++){ const yy = r * ph + random() * ph; g.strokeStyle = 'rgba(90,60,30,' + (0.03 + random() * 0.06) + ')'; g.lineWidth = .6 + random(); g.beginPath(); g.moveTo(x, yy); g.lineTo(x + len, yy + (random() - .5) * 6); g.stroke(); }
      x += len;
    }
  }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; ctx.floor = t; return t;
}
const mMetal = (ctx, hex) => M(ctx, 'm' + hex, () => new THREE.MeshStandardMaterial({color: col(hex), metalness: .82, roughness: .36}));
const mDark = ctx => M(ctx, 'dark', () => new THREE.MeshStandardMaterial({color: col('#1b1b1b'), metalness: .6, roughness: .5}));
const mLed = ctx => M(ctx, 'led', () => new THREE.MeshBasicMaterial({color: kelvin(3000), toneMapped: false}));
function mWood(ctx, hex, texId, part){
  const scale = part && part.woodTexScale, tw = scale && num(scale.w), th = scale && num(scale.h);
  const rw = tw > 0 && part ? Math.max(.001, part.w / tw) : 1, rh = th > 0 && part ? Math.max(.001, part.d / th) : 1;
  return M(ctx, 'w' + hex + '|' + (texId || '') + '|' + rw + '|' + rh, () => {
    const m = new THREE.MeshStandardMaterial({color: col(hex), metalness: 0, roughness: .6, envMapIntensity: .5, map: grainTex(ctx)});
    if(texId) Store.getImage(texId).then(u => { if(!u) return; new THREE.TextureLoader().load(u, t => { t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rw, rh); t.anisotropy = Math.min(8, ctx.r.capabilities.getMaxAnisotropy()); m.map = t; m.color = new THREE.Color(1, 1, 1); m.needsUpdate = true; V.need = true; if(PV.ok && PV.last) drawPV(PV.last); }); });
    return m;
  });
}
function mGlass(ctx, p){
  const g = GLASS[p.glass] || GLASS.clear, op = clamp(num(p.gOpacity, g.opacity), .05, 1), rf = clamp(num(p.gReflect, g.reflect), 0, 1);
  return M(ctx, ['g', p.glass, op, rf].join('|'), () => new THREE.MeshPhysicalMaterial({color: col(g.tint), metalness: p.glass === 'mirror' ? 1 : (p.glass === 'half' ? .55 : .05), roughness: .04, transparent: op < 1, opacity: op, envMapIntensity: .4 + rf * 1.8, clearcoat: 1, clearcoatRoughness: .03, depthWrite: op >= 1}));
}
function box(w, hh, d, m, x, y, z){
  const me = new THREE.Mesh(new THREE.BoxGeometry(w * MM, hh * MM, d * MM), m); me.position.set(x * MM, y * MM, z * MM); me.castShadow = true; me.receiveShadow = true; return me;
}
/* GLB geometry is separate from production dimensions and prices. Embedded resources only. */
let glbLoaderReady = null;
function modelData(part){
  /* Explicit null records the absence of an asset when the part was placed. */
  if(Object.prototype.hasOwnProperty.call(part, 'model')) return part.model;
  const it = (S.catalog || []).find(x => part.catalogId ? x.id === part.catalogId : (part.code && x.code === part.code && x.key === keyOf(part)));
  return it && it.model || (part.modelRef || it && it.modelRef ? {ref: part.modelRef || it.modelRef} : null);
}
function checkedGlb(buffer){
  if(!(buffer instanceof ArrayBuffer) || buffer.byteLength < 20 || buffer.byteLength > 5 * 1024 * 1024) throw new Error('GLB 파일은 5MB 이하로 등록하세요.');
  const d = new DataView(buffer);
  if(d.getUint32(0, true) !== 0x46546c67 || d.getUint32(4, true) !== 2 || d.getUint32(8, true) !== buffer.byteLength) throw new Error('glTF 2.0 GLB 파일만 지원합니다. 3DS 원본은 GLB로 변환해 등록하세요.');
  const jsonLen = d.getUint32(12, true);
  if(d.getUint32(16, true) !== 0x4e4f534a || jsonLen > buffer.byteLength - 20) throw new Error('GLB 정보가 손상되었습니다.');
  let json; try{ json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLen)).replace(/\0+$/, '').trim()); }catch(e){ throw new Error('GLB 정보를 읽을 수 없습니다.'); }
  if((json.buffers || []).concat(json.images || []).some(x => x.uri && !/^data:/i.test(x.uri))) throw new Error('외부 파일 참조가 있습니다. 재질과 이미지를 포함한 GLB로 내보내세요.');
  if((json.skins || []).length || (json.animations || []).length) throw new Error('움직임이 없는 가구 부품 GLB로 등록하세요.');
  /* 함께 올려 둔 로더에는 압축 해제기가 없다. 읽지 못하는 압축 모델은 여기서 이유를 알려 거절한다.
     meshopt: 필수이면 못 읽는다. 선택이면 로더가 압축하지 않은 대체 버퍼를 읽는데, 그 버퍼에 데이터가 없으면(주소도 없고 파일의 이진 구간도 아니면) 못 읽는다.
     Draco: 쓰이기만 해도 못 읽는다. */
  const extUsed = Array.isArray(json.extensionsUsed) ? json.extensionsUsed : [], extNeed = Array.isArray(json.extensionsRequired) ? json.extensionsRequired : [];
  const binAt = 20 + jsonLen, hasBin = buffer.byteLength >= binAt + 8 && d.getUint32(binAt + 4, true) === 0x004e4942;
  const emptyFallback = (json.buffers || []).some((b, i) => b && b.extensions && b.extensions.EXT_meshopt_compression && b.extensions.EXT_meshopt_compression.fallback === true && !b.uri && !(i === 0 && hasBin));
  if(extNeed.includes('EXT_meshopt_compression') || emptyFallback) throw new Error('압축된 GLB(meshopt)는 아직 읽지 못합니다. 압축하지 않고 내보낸 GLB로 등록하세요.');
  if(extUsed.concat(extNeed).includes('KHR_draco_mesh_compression')) throw new Error('압축된 GLB(Draco)는 아직 읽지 못합니다. 압축하지 않고 내보낸 GLB로 등록하세요.');
  const verts = (json.accessors || []).reduce((s, a) => s + (a.type === 'VEC3' ? Number(a.count) || 0 : 0), 0);
  if(verts > 1500000) throw new Error('모델이 너무 복잡합니다. 정점 수를 줄인 GLB로 등록하세요.');
  return json;
}
function glbBuffer(data){
  if(typeof data !== 'string' || !/^data:model\/gltf-binary;base64,/i.test(data)) throw new Error('등록한 GLB 데이터가 없습니다.');
  const raw = atob(data.slice(data.indexOf(',') + 1)), bytes = new Uint8Array(raw.length); for(let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i); return bytes.buffer;
}
function loadGlbParser(){
  if(window.THREE && THREE.GLTFLoader) return Promise.resolve();
  if(!glbLoaderReady) glbLoaderReady = new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = 'vendor/GLTFLoader.r147.js'; s.crossOrigin = 'anonymous';
    s.onload = () => THREE.GLTFLoader ? resolve() : reject(new Error('3D 모델 로더를 사용할 수 없습니다.'));
    s.onerror = () => { glbLoaderReady = null; s.remove(); reject(new Error('3D 모델 로더를 불러오지 못했습니다. 네트워크를 확인하세요.')); }; document.head.append(s);
  });
  return glbLoaderReady;
}
async function parseGlb(buffer, meta){
  checkedGlb(buffer); await loadGlbParser();
  const manager = new THREE.LoadingManager(); manager.setURLModifier(u => { if(!/^(data:|blob:)/i.test(u)) throw new Error('외부 모델 리소스는 허용하지 않습니다.'); return u; });
  const gltf = await new Promise((resolve, reject) => new THREE.GLTFLoader(manager).parse(buffer, '', resolve, reject));
  const holder = new THREE.Group(); holder.add(gltf.scene);
  const rotation = Array.isArray(meta.rotation) ? meta.rotation : [0, 0, 0]; holder.rotation.set(...rotation.map(x => num(x) * Math.PI / 180)); holder.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(holder), size = bounds.getSize(new THREE.Vector3());
  if(![size.x, size.y, size.z].every(x => Number.isFinite(x) && x > 0)) throw new Error('부품의 폭·높이·깊이를 읽을 수 없습니다.');
  const finishSlots = []; holder.traverse(o => { if(o.isMesh) [].concat(o.material).forEach(m => { if(m && FINISH_SLOTS.includes(m.name) && !finishSlots.includes(m.name)) finishSlots.push(m.name); }); });
  return {scene: holder, bounds, size, finishSlots};
}
/* 읽은 크기가 가구 부품으로 보기 어려우면(모든 축 10mm 미만, 또는 한 축이라도 10m 초과) 단위를 잘못 골랐을 가능성이 크다. 저장 값 규칙은 그대로, 저장 전에 확인만 받는다 */
function glbUnitDoubt(n){ const v = [n && n.w, n && n.h, n && n.d].map(Number); return v.every(x => x < 10) || v.some(x => x > 10000); }
V.importModel = async function(file, meta){
  meta = meta || {}; if(!file || !/\.glb$/i.test(file.name || '')) throw new Error('GLB 파일을 선택하세요.'); if(file.size > 5 * 1024 * 1024) throw new Error('GLB 파일은 5MB 이하로 등록하세요.');
  const buffer = await file.arrayBuffer(), parsed = await parseGlb(buffer, meta), factor = meta.unit === 'mm' ? 1 : 1000;
  const nominal = {w: parsed.size.x * factor, h: parsed.size.y * factor, d: parsed.size.z * factor};
  if(Object.values(nominal).some(x => x < .1 || x > 30000)) throw new Error('모델 단위를 확인하세요. 치수는 0.1~30,000mm 범위여야 합니다.');
  const bytes = new Uint8Array(buffer); let raw = ''; for(let i = 0; i < bytes.length; i += 32768) raw += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  const model = {format: 'glb', name: String(file.name).slice(0, 120), data: 'data:model/gltf-binary;base64,' + btoa(raw), unit: meta.unit === 'mm' ? 'mm' : 'm', rotation: (meta.rotation || [0, 0, 0]).map(x => num(x)), nominal, stretchAxes: (meta.stretchAxes || []).filter(x => ['w', 'h', 'd'].includes(x))};
  V.modelCache.set(model.data, {status: 'ready', parsed}); THUMBS.clear(); return model;
};
function modelTarget(p, model){
  const n = model.nominal || {}, post = p.type === 'post', shelf = p.type === 'shelf', hanger = p.type === 'hanger';
  return {w: post ? n.w : p.w, h: post ? p.h : (shelf ? n.h : (hanger ? n.h : p.h)), d: post ? n.d : (hanger ? n.d : p.d)};
}
/* 모델 파일 열쇠: 자료실 참조(ref) / 저장소 정적 파일(url) / 옛 base64(data) */
const modelKey = m => m && (m.ref || m.url || m.data);
/* 정적 모델은 이 저장소의 예시 폴더 상대 경로만 읽는다(스킴·상위 경로·쿼리 금지). 운영 데이터에 임의 주소를 넣어 외부를 부르는 길을 막는다 */
const MODEL_URL = /^models\/examples\/[a-z0-9_-]+\.glb$/;
async function fetchModel(url){
  if(typeof url !== 'string' || !MODEL_URL.test(url)) throw new Error('허용하지 않는 모델 경로입니다.');
  const res = await fetch(url, {credentials: 'same-origin'});
  if(!res.ok) throw new Error('모델 파일을 찾을 수 없습니다.');
  return res.arrayBuffer();
}
const nominalOk = m => !!(m && m.format === 'glb' && m.nominal && ['w', 'h', 'd'].every(k => Number.isFinite(m.nominal[k]) && m.nominal[k] > 0));
/* 서랍 모델에 단 수(rows)가 적혀 있으면 부품 단 수와 같아야 그 모델을 쓴다(3단 모델을 2·4단 서랍에 그리지 않는다) */
const drawerRows = p => clamp(Math.round(num(p.rows, 3)), 1, 6);
const modelMismatch = (p, m) => { const target = modelTarget(p, m), axes = m.stretchAxes || []; const out = ['w', 'h', 'd'].filter(k => !axes.includes(k) && Math.abs(target[k] - m.nominal[k]) > Math.max(.5, m.nominal[k] * .001)); if(p.type === 'drawer' && m.rows != null && drawerRows(p) !== Number(m.rows)) out.push('rows'); return out; };
/* 고정 규격 여러 개(sizes): 부품 치수에 맞는 파일을 고른다. 맞는 것이 없으면 대표 파일(고정 규격 안내) */
function sizedModel(p, m){
  if(!m || !Array.isArray(m.sizes) || !m.sizes.length || !nominalOk(m)) return m;
  const all = [m].concat(m.sizes.filter(x => x && x.url && x.nominal).map(x => Object.assign({}, m, {url: x.url, nominal: x.nominal})));
  return all.find(x => nominalOk(x) && !modelMismatch(p, x).length) || m;
}
/* 예시 모델이 보이는 규격(고정 규격 여러 개면 모두): '폭 600 또는 900mm', '3단' */
function exampleFit(m, axes){
  const all = [m].concat((m.sizes || []).filter(x => x && x.nominal)), name = {w: '폭', h: '높이', d: '깊이'};
  return axes.map(k => k === 'rows' ? m.rows + '단' : name[k] + ' ' + [...new Set(all.map(x => Math.round(x.nominal[k])))].sort((a, b) => a - b).join(' 또는 ') + 'mm').join(', ');
}
V.modelStatus = function(p){
  let m = sizedModel(p, modelData(p)); if(!m) return {status: 'procedural', message: '기본 검토 형상'};
  const c = V.modelCache.get(modelKey(m));
  if(!m.nominal && c && c.model) m = c.model;
  if(m.ref && !m.nominal) return {status: c ? c.status : 'loading', message: c && c.message || '등록 모델 정보 불러오는 중'};
  if(!nominalOk(m)) return {status: 'error', message: '모델 규격 정보 확인 필요'};
  const mismatch = modelMismatch(p, m), axisName = k => ({w:'폭',h:'높이',d:'깊이',rows:'단 수'})[k];
  /* 예시 모델은 시연용 형상이다. 규격이 다르거나 아직 못 읽었으면 기본 형상으로 보이고, 제안 발행 같은 다음 단계를 막지 않는다 */
  if(m.example){
    if(mismatch.length) return {status: 'procedural', message: '기본 검토 형상 · 예시 3D 모델은 ' + exampleFit(m, mismatch) + '일 때만 보여 상자로 표시합니다'};
    if(!c || c.status !== 'ready') return {status: 'procedural', message: c && c.status === 'error' ? '기본 검토 형상 · 예시 3D 모델을 읽지 못해 상자로 표시합니다' : '기본 검토 형상 · 예시 3D 모델 불러오는 중'};
    return {status: 'ready', message: '예시 3D 모델' + (c.parsed && c.parsed.finishSlots && c.parsed.finishSlots.length ? ' · 마감 색 적용' : '')};
  }
  if(mismatch.length) return {status: 'fixed', message: '고정 규격 모델: ' + mismatch.map(axisName).join('·') + ' 변경 불가'};
  const legacy = !Object.prototype.hasOwnProperty.call(p, 'model') && !p.modelRef, finish = c && c.parsed && c.parsed.finishSlots && c.parsed.finishSlots.length;
  return {status: c ? c.status : 'loading', message: c && c.message || (c && c.status === 'ready' ? (legacy ? '기존 배치: 현재 카탈로그 모델 참조 · ' : '등록 3D 모델 형상 · ') + (finish ? '마감 색 적용(재질 이름 기준)' : '원본 재질 유지 (마감 자동 변환 없음)') : '3D 모델 불러오는 중')};
};
/* 재질 이름(3D 제작 기준 model-spec 2.3)으로 부품 마감을 입힌다. 이름이 없는 재질과 mat_handle·mat_seam·mat_glass 등은 원본 그대로.
   mat_frame → 금속 마감(티타늄그레이·로즈골드·RAL, 기본 상자와 같은 재질), mat_body·mat_door·mat_top·mat_leg → 부품 재질(목재 색·결 / 금속).
   mat_top·mat_leg는 model-spec 2.3대로 따로 고른 옵션이 없으면 몸통과 같은 마감 */
const FINISH_SLOTS = ['mat_frame', 'mat_body', 'mat_door', 'mat_top', 'mat_leg'];
function finishMaterial(slot, p, ctx){
  if(!ctx || !FINISH_SLOTS.includes(slot)) return null;
  if(p.type === 'cabinet' && slot === 'mat_top') return null;   /* 캐비닛 상판은 모델 재질 유지(2026-12-16 마스터 판단 ⑤) */
  if(slot === 'mat_frame' || p.mat === 'metal') return mMetal(ctx, finHex(p));
  if(p.mat === 'glass') return null;
  return mWood(ctx, p.woodColor || '#b08d6a', p.woodTex, p);
}
function finishModel(root, p, ctx){
  root.traverse(o => {
    if(!o.isMesh) return;
    const pick = m => (m && finishMaterial(m.name, p, ctx)) || m;
    o.material = Array.isArray(o.material) ? o.material.map(pick) : pick(o.material);
  });
}
/* 붙는 모델(attach, 예: 싱크 하부장 pt_faucet의 수전): 같은 출처 예시 폴더의 GLB를 따로 읽어 캐시한다. 못 읽으면 본체만 그린다(막지 않음) */
function attachedModel(a){
  if(!a || typeof a.url !== 'string' || typeof a.at !== 'string') return null;
  let c = V.modelCache.get(a.url);
  if(!c){
    c = {status: 'loading'}; V.modelCache.set(a.url, c);
    Promise.resolve().then(() => fetchModel(a.url)).then(buf => parseGlb(buf, {unit: 'm'})).then(parsed => { Object.assign(c, {status: 'ready', parsed}); THUMBS.clear(); if(V.ok) V.rebuild(); if(PV.ok && PV.last) drawPV(PV.last); if(V.onAssets)V.onAssets(); })
      .catch(e => { if(typeof console !== 'undefined') console.warn('붙는 예시 3D 모델을 읽지 못했습니다:', a.url, e && e.message); Object.assign(c, {status: 'error', message: e && e.message || ''}); });
  }
  return c.status === 'ready' ? c.parsed : null;
}
function attachModels(visual, model){
  (Array.isArray(model.attach) ? model.attach : []).forEach(a => {
    const parsed = attachedModel(a), at = parsed && visual.getObjectByName(a.at); if(!at) return;
    const extra = parsed.scene.clone(true); extra.userData.attach = a.at; at.add(extra);
  });
}
/* 문 방향: 경첩 왼쪽(_l) 파일을 오른쪽(R)으로 쓸 때 감싸는 그룹을 x로 뒤집는다(model-spec 2.2·8.5). model.mirror === false면 뒤집지 않는다 */
const mirrored = (p, model) => p.type === 'cabinet' && p.hand === 'R' && !!model && model.mirror !== false;
function detailedPart(p, ctx){
  let model = sizedModel(p, modelData(p)); if(!model || (!model.data && !model.ref && !model.url)) return null;
  const key = modelKey(model); let cached = V.modelCache.get(key);
  if(!cached){
    cached = {status: 'loading'}; V.modelCache.set(key, cached);
    Promise.resolve().then(async () => { const descriptor = model.ref ? await Store.getModel(model.ref) : model; if(!descriptor) throw new Error('등록 모델 파일을 찾을 수 없습니다.'); const buffer = descriptor.url && !descriptor.data && !descriptor.dataUrl ? await fetchModel(descriptor.url) : glbBuffer(descriptor.data || descriptor.dataUrl); const parsed = await parseGlb(buffer, descriptor); return {parsed, model: descriptor}; }).then(result => { Object.assign(cached, {status: 'ready'}, result); THUMBS.clear(); if(V.ok) V.rebuild(); if(PV.ok && PV.last) drawPV(PV.last); if(V.onAssets)V.onAssets(); }).catch(e => { if(model.example && typeof console !== 'undefined') console.warn('예시 3D 모델을 읽지 못했습니다:', key, e && e.message); Object.assign(cached, {status: 'error', message: e.message || '모델을 읽을 수 없습니다.'}); V.need = true; if(V.onAssets)V.onAssets(); });
    return null;
  }
  if(V.modelStatus(p).status !== 'ready') return null;
  if(cached.model) model = cached.model;
  const parsed = cached.parsed, target = modelTarget(p, model), local = new THREE.Group(), visual = parsed.scene.clone(true), wrapper = new THREE.Group();
  local.add(visual); local.scale.set(target.w * MM / parsed.size.x, target.h * MM / parsed.size.y, target.d * MM / parsed.size.z);
  local.position.set(-parsed.bounds.min.x * local.scale.x, -parsed.bounds.min.y * local.scale.y, -parsed.bounds.min.z * local.scale.z);
  if(mirrored(p, model)){ local.position.x = parsed.bounds.max.x * local.scale.x; local.scale.x = -local.scale.x; }
  wrapper.add(local); wrapper.userData.partId = p.id; wrapper.userData.model = true;
  const zb = POST.gap + POST.d;
  wrapper.position.set((p.type === 'post' ? p.x - target.w / 2 : p.x) * MM, (p.type === 'post' ? 0 : (p.type === 'shelf' ? p.y - target.h : (p.type === 'hanger' ? p.y - target.h / 2 : p.y))) * MM, (p.type === 'post' ? POST.gap : (p.type === 'hanger' ? zb + num(p.z, 280) - target.d / 2 : (p.type === 'cabinet' ? 0 : zb))) * MM);
  attachModels(visual, model);
  visual.traverse(o => { if(o.isMesh){ o.geometry = o.geometry.clone(); o.castShadow = true; o.receiveShadow = true; } });
  finishModel(visual, p, ctx);
  if(p.type === 'shelf' && p.led && lightingLength(p) > 0){ const lw = lightingLength(p), yl = p.y - target.h - 4, zl = zb + p.d - clamp(num(p.ledOff, 30), 0, Math.max(0, p.d - 14)) - 6; wrapper.userData.led = {x:p.x + p.w / 2,y:yl - 3,z:zl,w:lw}; }
  return wrapper;
}
function buildPart(p, ctx){
  const detail = detailedPart(p, ctx);
  if(detail){
    if(detail.userData.led){ const L = detail.userData.led, g = new THREE.Group(), bar = box(L.w, 5, 12, mLed(ctx), L.x, L.y + 3, L.z); bar.castShadow = false; bar.receiveShadow = false; bar.userData.ledBar = true; g.userData.partId = p.id; g.userData.led = L; g.add(detail, bar); return g; }
    return detail;
  }
  const g = new THREE.Group(); g.userData.partId = p.id; const zb = POST.gap + POST.d, metal = mMetal(ctx, finHex(p));
  if(p.type === 'post'){
    g.add(box(POST.w, p.h, POST.d, metal, p.x, p.h / 2, POST.gap + POST.d / 2));
    g.add(box(POST.w + 26, 6, POST.d + 26, metal, p.x, 3, POST.gap + POST.d / 2));
    g.add(box(5, Math.max(10, p.h - 140), 1.5, mDark(ctx), p.x, p.h / 2, zb + .7));
  } else if(p.type === 'shelf'){
    const t = THICK[p.mat] || 20, cx = p.x + p.w / 2, yT = p.y;
    if(p.mat === 'metal'){
      g.add(box(p.w, 3, p.d, metal, cx, yT - 1.5, zb + p.d / 2));
      g.add(box(p.w, t, 3, metal, cx, yT - t / 2, zb + p.d - 1.5)); g.add(box(p.w, t, 3, metal, cx, yT - t / 2, zb + 1.5));
      g.add(box(3, t, p.d, metal, p.x + 1.5, yT - t / 2, zb + p.d / 2)); g.add(box(3, t, p.d, metal, p.x + p.w - 1.5, yT - t / 2, zb + p.d / 2));
    } else {
      const m = p.mat === 'wood' ? mWood(ctx, p.woodColor || '#b08d6a', p.woodTex, p) : mGlass(ctx, p);
      const s = box(Math.max(20, p.w - 8), t, p.d, m, cx, yT - t / 2, zb + p.d / 2); if(p.mat === 'glass') s.castShadow = false; g.add(s);
      g.add(box(4, 34, p.d * .92, metal, p.x + 2, yT - t - 17, zb + p.d * .46)); g.add(box(4, 34, p.d * .92, metal, p.x + p.w - 2, yT - t - 17, zb + p.d * .46));
    }
    if(p.led && lightingLength(p) > 0){
      const off = clamp(num(p.ledOff, 30), 0, Math.max(0, p.d - 14)), zl = zb + p.d - off - 6, yl = yT - t - 4, lw = lightingLength(p);
      const bar = box(lw, 5, 12, mLed(ctx), cx, yl, zl); bar.castShadow = false; bar.receiveShadow = false; bar.userData.ledBar = true; g.add(bar);
      g.userData.led = {x: cx, y: yl - 3, z: zl, w: lw};
    }
  } else if(p.type === 'hanger'){
    const zc = zb + num(p.z, 280), cyl = new THREE.Mesh(new THREE.CylinderGeometry(12.5 * MM, 12.5 * MM, p.w * MM, 24), metal);
    cyl.rotation.z = Math.PI / 2; cyl.position.set((p.x + p.w / 2) * MM, p.y * MM, zc * MM); cyl.castShadow = true; cyl.receiveShadow = true; g.add(cyl);
    const arm = num(p.z, 280) + 14; g.add(box(6, 26, arm, metal, p.x + 3, p.y, zb + arm / 2)); g.add(box(6, 26, arm, metal, p.x + p.w - 3, p.y, zb + arm / 2));
  } else if(p.type === 'cabinet'){
    /* 기본 상자 캐비닛: 벽에 붙은 몸통 + 앞판(문) + 손잡이. 경첩 왼쪽이면 손잡이는 오른쪽 */
    const body = mWood(ctx, p.woodColor || '#f2f0eb', p.woodTex, p), cx = p.x + p.w / 2, front = 20, bd = Math.max(40, p.d - front);
    g.add(box(p.w, p.h, bd, body, cx, p.y + p.h / 2, bd / 2));
    g.add(box(p.w - 4, p.h - 4, front - 2, body, cx, p.y + p.h / 2, bd + front / 2));
    const hx = p.hand === 'R' ? p.x + 50 : p.hand === 'L' ? p.x + p.w - 50 : cx, hy = p.mount === 'wall' ? p.y + 60 : p.y + p.h - Math.min(120, p.h * .15);
    g.add(box(12, 128, 12, mDark(ctx), hx, hy, p.d + 6));
  } else {
    const body = p.mat === 'metal' ? metal : mWood(ctx, p.woodColor || '#b08d6a', p.woodTex, p), cx = p.x + p.w / 2, rows = clamp(Math.round(num(p.rows, 3)), 1, 6), rh = p.h / rows;
    g.add(box(p.w, p.h, Math.max(40, p.d - 20), body, cx, p.y + p.h / 2, zb + (p.d - 20) / 2));
    for(let i = 0; i < rows; i++){
      g.add(box(p.w - 4, rh - 4, 18, body, cx, p.y + rh * i + rh / 2, zb + p.d - 9));
      g.add(box(Math.min(180, p.w * .3), 5, 9, mDark(ctx), cx, p.y + rh * i + rh - 18, zb + p.d + 4));
    }
  }
  return g;
}
function clearGroup(g){
  for(let i = g.children.length - 1; i >= 0; i--){ const o = g.children[i]; g.remove(o); o.traverse(n => { if(n.geometry) n.geometry.dispose(); if(n.material && n.material.userData && n.material.userData.tmp) n.material.dispose(); }); }
}
function tmpMat(m){ m.userData.tmp = true; return m; }
/* 상자가 화면에 꽉 차도록 카메라 거리를 맞춘다. dir은 상자 중심에서 카메라 쪽 방향 */
function fitCam(cam, bx, dir, margin){
  const ctr = bx.getCenter(new THREE.Vector3()), right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize(), up = new THREE.Vector3().crossVectors(dir, right).normalize();
  const tv = Math.tan(cam.fov * Math.PI / 360), th = tv * cam.aspect; let dist = 0;
  for(let i = 0; i < 8; i++){
    const c = new THREE.Vector3(i & 1 ? bx.max.x : bx.min.x, i & 2 ? bx.max.y : bx.min.y, i & 4 ? bx.max.z : bx.min.z).sub(ctr);
    dist = Math.max(dist, c.dot(dir) + Math.abs(c.dot(right)) / th, c.dot(dir) + Math.abs(c.dot(up)) / tv);
  }
  cam.position.copy(ctr).addScaledVector(dir, dist * (margin || 1.08)); cam.lookAt(ctr); cam.updateProjectionMatrix(); return ctr;
}

function initMain(){
  if(!window.THREE) return false;
  const canvas = $('#gl'); let r;
  try{ r = new THREE.WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true}); }catch(e){ return false; }
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.outputEncoding = THREE.sRGBEncoding; r.toneMapping = THREE.ACESFilmicToneMapping;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  try{ if(THREE.RectAreaLightUniformsLib) THREE.RectAreaLightUniformsLib.init(); }catch(e){}
  const scene = new THREE.Scene(), ctx = makeCtx(r); if(ctx.env) scene.environment = ctx.env;
  const cam = new THREE.PerspectiveCamera(36, 16 / 10, .05, 80);
  const controls = new THREE.OrbitControls(cam, canvas);
  controls.enableDamping = false; controls.minDistance = .5; controls.maxDistance = 16; controls.maxPolarAngle = Math.PI * .53; controls.zoomSpeed = .8;
  const world = new THREE.Group(), roomG = new THREE.Group(), partsG = new THREE.Group(), lightsG = new THREE.Group(), markG = new THREE.Group();
  world.add(roomG, partsG, lightsG, markG); scene.add(world);
  const hemi = new THREE.HemisphereLight(0xffffff, col('#d8d4cc'), LOOK.hemiD); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, LOOK.keyD); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .02; scene.add(key, key.target);
  const edgeMat = new THREE.LineBasicMaterial({color: col('#222222'), transparent: true, opacity: .6});
  Object.assign(V, {ok: true, r, scene, cam, controls, ctx, world, roomG, partsG, lightsG, markG, hemi, key, canvas, edgeMat});
  controls.addEventListener('change', () => { V.need = true; });
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const aim = ev => { const rc = canvas.getBoundingClientRect(); ndc.set(((ev.clientX - rc.left) / rc.width) * 2 - 1, -((ev.clientY - rc.top) / rc.height) * 2 + 1); ray.setFromCamera(ndc, cam); };
  const pick = ev => {
    aim(ev); const hits = ray.intersectObjects(partsG.children, true).filter(x => x.object.isMesh);
    if(!hits.length) return null; let o = hits[0].object; while(o && !o.userData.partId) o = o.parent;
    return o ? {id: o.userData.partId, point: hits[0].point, group: o} : null;
  };
  let drag = null, down = null;
  const redrawDrag = () => {
    if(!drag || !drag.proposal) return;
    V.rebuild(drag.proposal.project);
    const obj = V.partsG.children.find(g => g.userData.partId === drag.id);
    if(obj){ const mark = new THREE.BoxHelper(obj, drag.proposal.valid ? 0x2376d6 : 0xd34242); mark.material.depthTest = false; mark.renderOrder = 10; V.scene.add(mark); V.selObjs.push(mark); }
    V.need = true;
  };
  const resetDrag = () => {
    if(!drag) return; const pointerId = drag.pointerId; drag = null; V.dragState = null; controls.enabled = true; down = null;
    try{ if(canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId); }catch(e){}
    V.rebuild(); const part = partById(S.sel); if(part && V.onDrag) V.onDrag(part);
  };
  V.cancelDrag = resetDrag;
  canvas.addEventListener('pointerdown', ev => {
    if(!S.cur) return; down = {x: ev.clientX, y: ev.clientY};
    const hit = ev.button === 0 ? pick(ev) : null;
    if(hit && hit.id === S.sel && V.mode !== 'render'){
      const part = partById(hit.id);
      drag = {id: hit.id, project:S.cur, pointerId: ev.pointerId, plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), -hit.point.z), start: hit.point.clone(), x0: part.x, y0: num(part.y, 0), moved: false, proposal: null};
      controls.enabled = false; try{ canvas.setPointerCapture(ev.pointerId); }catch(e){}
    }
  }, true);
  canvas.addEventListener('pointermove', ev => {
    if(!drag) return; if(S.cur !== drag.project){ resetDrag(); return; } aim(ev); const pt = new THREE.Vector3(); if(!ray.ray.intersectPlane(drag.plane, pt)) return;
    const part = partById(drag.id); if(!part) return;
    const dx = snap10(drag.x0 + (pt.x - drag.start.x) / MM), dy = snap10(drag.y0 + (pt.y - drag.start.y) / MM);
    /* 캐비닛은 벽을 따라 옆으로 움직이고, 상부장만 높이도 바뀐다 */
    const patch = part.type === 'post' ? {x: dx} : part.type === 'cabinet' ? (part.mount === 'wall' ? {x: dx, y: dy} : {x: dx}) : {y: dy};
    drag.moved = drag.moved || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 4;
    drag.proposal = proposalMove(S.cur, drag.id, patch);
    V.dragState = {valid: drag.proposal.valid, issues: drag.proposal.issues || []}; redrawDrag();
    if(V.onDrag) V.onDrag(drag.proposal.part || drag.proposal.project.parts.find(x => x.id === drag.id), V.dragState);
  });
  const finish = ev => {
    if(drag && S.cur !== drag.project){ resetDrag(); return; }
    if(drag && drag.moved){
      const d = drag, valid = d.proposal && d.proposal.valid; drag = null; V.dragState = null; controls.enabled = true; down = null;
      try{ if(canvas.hasPointerCapture(d.pointerId)) canvas.releasePointerCapture(d.pointerId); }catch(e){}
      if(valid){ S.cur.parts = d.proposal.project.parts; V.rebuild(); if(V.onDrop) V.onDrop({partId:d.id}); }
      else { V.rebuild(); const part = partById(d.id); if(part && V.onDrag) V.onDrag(part); if(V.onInvalidMove) V.onInvalidMove(d.proposal && d.proposal.issues || []); }
      return;
    }
    if(drag){ drag = null; V.dragState = null; controls.enabled = true; }
    if(down && ev && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 5 && ev.button === 0){
      const hit = pick(ev);
      if(hit){ if(V.onPick) V.onPick(hit.id, null); }
      else {
        aim(ev); const pt = new THREE.Vector3(); let bi = null;
        if(ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), pt) && pt.y >= 0 && pt.y <= S.cur.room.h * MM){ const x = V.toMm([pt.x, 0, 0], S.cur.room.w)[0]; const b = bays(S.cur).find(q => x >= q.x0 && x < q.x1); if(b) bi = b.i; }
        if(V.onPick) V.onPick(null, bi);
      }
    }
    down = null;
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', resetDrag);
  canvas.addEventListener('lostpointercapture', resetDrag);
  window.addEventListener('keydown', ev => { if(ev.key === 'Escape' && drag){ ev.preventDefault(); resetDrag(); } });
  if(window.ResizeObserver) new ResizeObserver(() => V.fit()).observe($('#stageBody'));
  window.addEventListener('resize', () => V.fit());
  const loop = () => { requestAnimationFrame(loop); if(!V.need || !S.cur || canvas.width < 2 || canvas.hidden) return; V.need = false; V.selObjs.forEach(o => o.update && o.update()); V.cullWalls(); r.render(scene, cam); };   /* 2D 입면을 보는 동안(canvas.hidden)에는 그리지 않는다 */
  requestAnimationFrame(loop);
  return true;
}
V.fit = function(){
  if(!V.ok) return; let w = V.canvas.clientWidth, hh = V.canvas.clientHeight;   /* 캔버스 크기 기준(Video 무대에서는 #gl이 무대 위 58%만 쓴다). 캔버스가 안 보이면 무대 크기 */
  if(w < 2 || hh < 2){ const b = $('#stageBody'); w = b.clientWidth; hh = b.clientHeight; } if(w < 2 || hh < 2) return;
  V.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); V.r.setSize(w, hh, false); V.cam.aspect = w / hh; V.cam.updateProjectionMatrix(); V.need = true;
  if(V.camPending){ const c = V.camPending; V.camPending = null; V.setCam(c); }
};
/* Split a wall into rectangles so door/window openings are actual holes. All values mm. */
function wallSegments(wall, roomHeight){
  const length = Math.hypot(num(wall.x2) - num(wall.x1), num(wall.z2) - num(wall.z1)), height = num(wall.height, roomHeight);
  if(!(length > 0 && height > 0 && num(wall.thickness) > 0)) return [];
  const holes = (wall.openings || []).map(o => ({a: clamp(num(o.offset), 0, length), b: clamp(num(o.offset) + num(o.width), 0, length), lo: clamp(o.type === 'door' ? 0 : num(o.sill), 0, height), hi: clamp((o.type === 'door' ? 0 : num(o.sill)) + num(o.height), 0, height)})).filter(o => o.b > o.a && o.hi > o.lo);
  const cuts = Array.from(new Set([0, length].concat(holes.flatMap(o => [o.a, o.b])))).sort((a, b) => a - b), out = [];
  for(let i = 0; i < cuts.length - 1; i++){
    const a = cuts[i], b = cuts[i + 1], mid = (a + b) / 2, intervals = holes.filter(o => mid > o.a && mid < o.b).sort((x, y) => x.lo - y.lo); let bottom = 0;
    for(const hole of intervals){ if(hole.lo > bottom) out.push({start:a,end:b,base:bottom,height:hole.lo - bottom}); bottom = Math.max(bottom, hole.hi); }
    if(bottom < height) out.push({start:a,end:b,base:bottom,height:height - bottom});
  }
  return out;
}
V.wallSegments = wallSegments;
V.wallSource = p => p.walls && p.walls.on ? 'imported' : (p.room && Array.isArray(p.room.walls) && p.room.walls.length ? 'manual' : 'rectangular');
V.buildRoom = function(){
  const p = S.cur, rm = p.room, W = rm.w * MM, D = rm.d * MM, H = rm.h * MM, ctx = V.ctx;
  clearGroup(V.roomG); V.spots.forEach(s => { V.lightsG.remove(s); V.lightsG.remove(s.target); if(s.shadow && s.shadow.map) s.shadow.map.dispose(); }); V.spots = []; V.discs = [];
  V.world.position.set(-W / 2, 0, 0);
  const wallM = tmpMat(new THREE.MeshStandardMaterial({color: col((WALLS[p.wall] || WALLS.white)[1]), roughness: .94, metalness: 0, envMapIntensity: .25}));
  V.roomMats = [[wallM, .25]];
  const ft = floorTex(ctx); ft.repeat.set(Math.max(1, W / 2.4), Math.max(1, D / 2.4));
  const floorM = M(ctx, 'floor', () => new THREE.MeshStandardMaterial({map: ft, roughness: .5, metalness: 0, envMapIntensity: .45}));
  V.roomMats.push([floorM, .45]);
  const plane = (w, hh, m) => { const me = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), m); me.receiveShadow = true; return me; };
  /* Imported wall JSON takes priority. Never render the legacy shell on top of either wall editor. */
  const source = V.wallSource(p), WB = source === 'imported' ? wallBoxes(p.walls) : null, customWalls = source === 'manual';
  let fx0 = 0, fx1 = W, fz0 = 0, fz1 = D;
  if(WB){ WB.forEach(b => { fx0 = Math.min(fx0, b.x0 * MM - .4); fx1 = Math.max(fx1, b.x1 * MM + .4); fz0 = Math.min(fz0, b.z0 * MM - .4); fz1 = Math.max(fz1, b.z1 * MM + .4); }); ft.repeat.set(Math.max(1, (fx1 - fx0) / 2.4), Math.max(1, (fz1 - fz0) / 2.4)); }
  const fl = plane(fx1 - fx0, fz1 - fz0, floorM); fl.rotation.x = -Math.PI / 2; fl.position.set((fx0 + fx1) / 2, 0, (fz0 + fz1) / 2); fl.userData.idKey = 'floor'; V.roomG.add(fl);   /* idKey: 캡처 부위 ID 맵의 면 이름(idEntries) */
  V.wallG = null;
  if(WB || customWalls){ V.wallG = new THREE.Group(); V.roomG.add(V.wallG); }
  if(WB){
    WB.forEach(b => { const me = box(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0, wallM, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2); me.userData.side = {far:b.far,near:b.near,left:b.left,right:b.right}; me.userData.idKey = wallKey(me.userData.side, 'wall:inner'); V.wallG.add(me); });   /* 가져온 벽 조각(최대 4,000개)은 둘레 4면 외에는 'wall:inner' 하나로 묶는다 — 조각마다 id를 주면 ID 한도 128을 넘는다 */
  } else if(customWalls){
    rm.walls.forEach(w => { const dx = num(w.x2) - num(w.x1), dz = num(w.z2) - num(w.z1), len = Math.hypot(dx, dz); if(!len) return;
      wallSegments(w, rm.h).forEach(s => { const t = (s.start + s.end) / 2 / len, me = box(s.end - s.start, s.height, num(w.thickness), wallM, num(w.x1) + dx * t, s.base + s.height / 2, num(w.z1) + dz * t); me.rotation.y = -Math.atan2(dz, dx); me.userData.wallId = w.id; me.userData.side = {far:Math.abs(w.z1)<1&&Math.abs(w.z2)<1,near:Math.abs(w.z1-rm.d)<1&&Math.abs(w.z2-rm.d)<1,left:Math.abs(w.x1)<1&&Math.abs(w.x2)<1,right:Math.abs(w.x1-rm.w)<1&&Math.abs(w.x2-rm.w)<1}; me.userData.idKey = wallKey(me.userData.side, 'wall:' + w.id); V.wallG.add(me); });
    });
  } else {
    const bw = plane(W, H, wallM); bw.position.set(W / 2, H / 2, 0); bw.userData.kind = 'wall'; bw.userData.idKey = 'wall:far'; V.roomG.add(bw);
    if(rm.left !== false){ const lw = plane(D, H, wallM); lw.rotation.y = Math.PI / 2; lw.position.set(0, H / 2, D / 2); lw.userData.kind = 'wall'; lw.userData.idKey = 'wall:left'; V.roomG.add(lw); }
    if(rm.right !== false){ const rw = plane(D, H, wallM); rw.rotation.y = -Math.PI / 2; rw.position.set(W, H / 2, D / 2); rw.userData.kind = 'wall'; rw.userData.idKey = 'wall:right'; V.roomG.add(rw); }
  }
  const ce = plane(W, D, tmpMat(new THREE.MeshStandardMaterial({color:col('#f4f3f0'),roughness:.95,metalness:0,envMapIntensity:.2}))); ce.rotation.x = Math.PI / 2; ce.position.set(W / 2, H, D / 2); ce.userData.idKey = 'ceiling'; V.roomG.add(ce); V.ceil = ce;
  /* 빈 프로젝트에서 공간 치수를 치는 동안 크기가 바로 보이도록 공간 윤곽 상자(EdgesGeometry). 3D 작업 모드 + 부품 0개일 때만 보인다(V.applyMode). 캡처·ID 맵에는 들어가지 않는다(overlay) */
  const wire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, D)), tmpMat(new THREE.LineBasicMaterial({color: col('#1a1a1a'), toneMapped: false, depthTest: false, transparent: true, opacity: .85})));
  wire.position.set(W / 2, H / 2, D / 2); wire.renderOrder = 4; wire.raycast = function(){}; wire.userData.overlay = true; V.roomWire = wire; V.roomG.add(wire);
  const shell = new THREE.Group(), EXT = 9; V.shell = shell; V.roomG.add(shell);
  const stretch = (me,k) => { const uv=me.geometry.attributes.uv; for(let i=0;i<uv.count;i++) uv.setY(i,uv.getY(i)*k); uv.needsUpdate=true; return me; };
  if(source === 'rectangular'){
    const f2 = stretch(plane(W,EXT,floorM),EXT/D); f2.rotation.x=-Math.PI/2; f2.position.set(W/2,0,D+EXT/2); f2.userData.idKey = 'floor'; shell.add(f2);
    const c2 = plane(W,EXT,ce.material); c2.rotation.x=Math.PI/2; c2.position.set(W/2,H,D+EXT/2); c2.userData.idKey = 'ceiling'; shell.add(c2);
    if(rm.left !== false){ const l2=plane(EXT,H,wallM); l2.rotation.y=Math.PI/2; l2.position.set(0,H/2,D+EXT/2); l2.userData.idKey = 'wall:left'; shell.add(l2); }
    if(rm.right !== false){ const r2=plane(EXT,H,wallM); r2.rotation.y=-Math.PI/2; r2.position.set(W,H/2,D+EXT/2); r2.userData.idKey = 'wall:right'; shell.add(r2); }
  }
  const bb = num(rm.base,0);
  if(bb > 0 && source === 'rectangular'){
    const bm=tmpMat(new THREE.MeshStandardMaterial({color:col('#e2dfd9'),roughness:.7}));
    const baseBox = (...a) => { const me = box(...a); me.userData.idKey = 'base'; V.roomG.add(me); };
    baseBox(rm.w,bb,10,bm,rm.w/2,bb/2,5);
    if(rm.left !== false) baseBox(10,bb,rm.d,bm,5,bb/2,rm.d/2);
    if(rm.right !== false) baseBox(10,bb,rm.d,bm,rm.w-5,bb/2,rm.d/2);
  }
  if(rm.plan) Store.getImage(rm.plan).then(u => {
    if(!u || S.cur !== p) return;
    new THREE.TextureLoader().load(u, t => { if(S.cur !== p) return; t.encoding = THREE.sRGBEncoding; const pm = new THREE.Mesh(new THREE.PlaneGeometry(W, D), tmpMat(new THREE.MeshBasicMaterial({map: t, transparent: true, opacity: .55, toneMapped: false}))); pm.rotation.x = -Math.PI / 2; pm.position.set(W / 2, .003, D / 2); pm.userData.overlay = true; V.roomG.add(pm); V.need = true; });
  });
  const n = rm.w > 3600 ? 4 : (rm.w > 2000 ? 3 : 2);
  for(let i = 0; i < n; i++){
    const x = W * (i + .5) / n, z = Math.min(D * .3, .6), s = new THREE.SpotLight(0xffffff, LOOK.spot, 0, .66, .8, 1);
    s.position.set(x, H - .02, z); s.target.position.set(x, 0, z * .5); s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -.0008; s.shadow.normalBias = .02; s.shadow.camera.near = .2; s.shadow.camera.far = 8;
    V.lightsG.add(s, s.target); V.spots.push(s);
    const d = new THREE.Mesh(new THREE.CircleGeometry(.045, 28), tmpMat(new THREE.MeshBasicMaterial({color: 0xffffff, toneMapped: false}))); d.rotation.x = Math.PI / 2; d.position.set(x, H - .003, z); V.roomG.add(d); V.discs.push(d);
  }
  if(V.roomLight) V.lightsG.remove(V.roomLight);
  V.roomLight = new THREE.PointLight(0xffffff, LOOK.room * 2.2, Math.max(7, D + 4), 1.4); V.roomLight.position.set(W / 2, H - .35, Math.max(1, D * .7)); V.lightsG.add(V.roomLight);
  V.key.position.set(-W * .35, H * 1.7, Math.max(D, 2.2) * 1.9); V.key.target.position.set(0, H * .4, 0);
  const sz = Math.max(W, H) * .75 + .6, kc = V.key.shadow.camera; kc.left = -sz; kc.right = sz; kc.top = sz; kc.bottom = -sz; kc.near = .5; kc.far = 24; kc.updateProjectionMatrix();
  V.applyMode();
};
/* Hide only perimeter walls between an outside camera and the interior. */
V.cullWalls = function(){
  if(!V.wallG || !S.cur) return; const rm = S.cur.room, p = V.cam.position, c = V.toMm([p.x, p.y, p.z], rm.w), cx = c[0], cz = c[2];
  const near = cz > rm.d, far = cz < 0, left = cx < 0, right = cx > rm.w;
  V.wallG.children.forEach(o => { const side = o.userData.side; o.visible = !(side && ((side.near && near) || (side.far && far) || (side.left && left) || (side.right && right))); });
};
V.rebuild = function(project){
  if(!V.ok || !S.cur) return; const p = project || S.cur;
  clearGroup(V.partsG); V.leds.forEach(l => V.lightsG.remove(l)); V.leds = [];
  const edges = !!(p.render && p.render.edges);
  for(const part of p.parts){
    const g = buildPart(part, V.ctx); V.partsG.add(g);
    const edgeMeshes = []; if(edges) g.traverse(o => { if(o.isMesh && !o.userData.ledBar) edgeMeshes.push(o); });
    if(edges) edgeMeshes.forEach(o => { if(o.isMesh && !o.userData.ledBar){ const ls = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 25), V.edgeMat); ls.raycast = function(){}; o.add(ls); } });
    if(g.userData.led && V.leds.length < V.maxLiveLeds){ const L = g.userData.led, light = new THREE.RectAreaLight(0xffffff, LOOK.led, L.w * MM, .016); light.position.set(L.x * MM, L.y * MM, L.z * MM); light.rotation.x = -Math.PI / 2; V.lightsG.add(light); V.leds.push(light); }
  }
  V.shown = project || null;   /* 끄는 중 후보 배치를 그렸으면 겹침 표시도 그 배치로 */
  V.mark(); V.applyLight(); V.applyMode();
};
V.mark = function(){
  if(!V.ok) return; V.selObjs.forEach(o => { V.scene.remove(o); if(o.geometry) o.geometry.dispose(); }); V.selObjs = []; clearGroup(V.markG);
  if(S.sel){ const g = V.partsG.children.find(c => c.userData.partId === S.sel); if(g){ const bh = new THREE.BoxHelper(g, 0xffffff); bh.material.color = col('#e9a23b'); bh.material.depthTest = false; bh.renderOrder = 5; V.scene.add(bh); V.selObjs.push(bh); } }
  else if(S.bay != null && S.cur){ const b = bays(S.cur)[S.bay]; if(b){ const m = new THREE.Mesh(new THREE.PlaneGeometry((b.w + POST.w) * MM, b.top * MM), tmpMat(new THREE.MeshBasicMaterial({color: col('#e9a23b'), transparent: true, opacity: .2, depthWrite: false, toneMapped: false}))); m.position.set((b.x0 + (b.x1 - b.x0) / 2) * MM, b.top / 2 * MM, .004); V.markG.add(m); } }
  V.markOverlaps(V.shown || S.cur);
  V.need = true;
};
/* 남아 있는 겹침(D-OVERLAP-MARK): 겹친 두 부품의 윤곽을 검정 선, 겹친 자리(입면 x·높이 × 두 부품의 앞뒤 범위)를 검정 빗금 상자로.
   선택(조명 색)과 구분하고, 렌더·캡처 때는 markG·selObjs와 함께 숨는다 */
function hatchTexture(){
  if(V.hatchTex) return V.hatchTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.strokeStyle = '#000'; g.lineWidth = 7; for(let k = -64; k <= 128; k += 21){ g.beginPath(); g.moveTo(k, 64); g.lineTo(k + 64, 0); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); V.hatchTex = t; return t;
}
V.markOverlaps = function(p){
  if(!V.ok || !p || typeof validateDesign !== 'function') return;
  const zb = POST.gap + POST.d, zr = q => q.type === 'post' ? [POST.gap, POST.gap + POST.d] : q.type === 'cabinet' ? [0, num(q.d, 600)] : [zb, zb + (q.type === 'hanger' ? num(q.z, 280) + 13 : Math.max(num(q.d, 0), 40))];
  overlapMarks(validateDesign(p)).forEach(m => {
    const a = p.parts.find(q => q.id === m.aId), b = p.parts.find(q => q.id === m.bId); if(!a || !b) return;
    [a, b].forEach(q => { const g = V.partsG.children.find(c => c.userData.partId === q.id); if(!g) return; const bh = new THREE.BoxHelper(g, 0x000000); bh.material.depthTest = false; bh.renderOrder = 4; bh.visible = V.markG.visible; V.scene.add(bh); V.selObjs.push(bh); });
    const o = m.overlap, A = zr(a), B = zr(b), z0 = Math.min(A[0], B[0]), z1 = Math.max(A[1], B[1]), w = Math.max(o.x1 - o.x0, 30), hh = Math.max(o.y1 - o.y0, 30);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w * MM, hh * MM, (z1 - z0) * MM), tmpMat(new THREE.MeshBasicMaterial({color: 0xffffff, map: hatchTexture(), transparent: true, opacity: .9, depthTest: false, depthWrite: false, toneMapped: false})));
    mesh.position.set((o.x0 + o.x1) / 2 * MM, (o.y0 + o.y1) / 2 * MM, (z0 + z1) / 2 * MM); mesh.renderOrder = 6; mesh.raycast = function(){}; mesh.userData.overlap = [m.aId, m.bId]; V.markG.add(mesh);
  });
};
V.applyLight = function(){
  if(!V.ok || !S.cur) return; const rd = S.cur.render || {}, c = kelvin(clamp(num(rd.kelvin, 3000), 3000, 6500));
  const soft = c.clone().lerp(new THREE.Color(1, 1, 1), .55), glow = c.clone().lerp(new THREE.Color(1, 1, 1), .3);
  mLed(V.ctx).color.copy(glow); V.spots.forEach(s => s.color.copy(soft)); V.discs.forEach(d => d.material.color.copy(soft)); V.leds.forEach(l => l.color.copy(glow)); if(V.roomLight) V.roomLight.color.copy(soft);
  if(V.mode === 'render') V.r.toneMappingExposure = LOOK.expR * clamp(num(rd.bright, 100), 50, 160) / 100;
  V.need = true;
};
V.applyMode = function(){
  if(!V.ok) return; const rm = V.mode === 'render';
  if(V.ceil) V.ceil.visible = rm; if(V.shell) V.shell.visible = rm; V.spots.forEach(s => { s.visible = rm; }); V.discs.forEach(d => { d.visible = rm; }); V.leds.forEach(l => { l.visible = rm; });
  V.key.intensity = rm ? LOOK.fill : LOOK.keyD; V.key.castShadow = !rm; V.hemi.intensity = rm ? LOOK.hemiR : LOOK.hemiD; if(V.roomLight) V.roomLight.visible = rm; (V.roomMats || []).forEach(m => { m[0].envMapIntensity = rm ? m[1] * LOOK.envR : m[1]; }); V.markG.visible = !rm; V.selObjs.forEach(o => { o.visible = !rm; }); V.scene.background = rm ? col('#050505') : col('#f4f3f1');
  V.r.toneMappingExposure = rm ? LOOK.expR * clamp(num(S.cur && S.cur.render && S.cur.render.bright, 100), 50, 160) / 100 : LOOK.expD;
  if(V.roomWire) V.roomWire.visible = !rm && !!(S.cur && S.cur.parts && !S.cur.parts.length);   /* 공간 윤곽 상자: 3D 작업 모드의 빈 프로젝트에서만 */
  V.need = true;
};
V.setCam = function(name){
  if(!V.ok || !S.cur) return; const rm = S.cur.room, W = rm.w * MM, D = rm.d * MM, H = rm.h * MM, cam = V.cam, low = V.mode === 'render';
  if(name === 'inside'){ /* 방 앞쪽 모서리에서 뒷벽 양 끝이 다 들어오도록 화각을 맞춘 실내 시점 */
    const cx = W / 2 - Math.min(.3, W * .1), cz = Math.max(1, D - .12), aL = Math.atan2(-cz, -W / 2 - cx), aR = Math.atan2(-cz, W / 2 - cx), mid = (aL + aR) / 2;
    cam.fov = clamp(2 * Math.atan(Math.tan(Math.abs(aR - aL) / 2 * 1.05) / cam.aspect) * 180 / Math.PI, 38, 66); cam.updateProjectionMatrix();
    const t = -cz / Math.sin(mid); cam.position.set(cx, Math.min(1.45, H * .62), cz); V.controls.target.set(cx + Math.cos(mid) * t, H * .47, 0); V.controls.update(); V.need = true; return;
  }
  cam.fov = 36; cam.updateProjectionMatrix();
  const dirs = {front: [0, low ? .02 : .06, 1], left: [-.62, low ? .05 : .3, 1], right: [.62, low ? .05 : .3, 1], home: [.3, low ? .04 : .2, 1]};
  const dir = new THREE.Vector3().fromArray(dirs[name] || dirs.home).normalize();
  const bx = new THREE.Box3(new THREE.Vector3(-W / 2, 0, 0), new THREE.Vector3(W / 2, H, .5));
  V.controls.target.copy(fitCam(cam, bx, dir, 1.06)); V.controls.update(); V.need = true;
};
V.getCam = function(){ if(!V.ok) return null; return {pos: V.cam.position.toArray().map(x => Math.round(x * 100000) / 100000), tgt: V.controls.target.toArray().map(x => Math.round(x * 100000) / 100000), fov: V.cam.fov}; };
V.putCam = function(c){
  if(!V.ok || !c || ![c.pos, c.tgt].every(a => Array.isArray(a) && a.length === 3 && a.every(n => Number.isFinite(n) && Math.abs(n) < 1000))) return false;
  if(c.pos.every((n, i) => Math.abs(n - c.tgt[i]) < .00001)) return false;
  V.cam.fov = clamp(num(c.fov, 36), 15, 100); V.cam.updateProjectionMatrix(); V.cam.position.fromArray(c.pos); V.controls.target.fromArray(c.tgt); V.controls.update(); V.need = true; return true;
};
V.cameraSnapshot = function(){ const c = V.getCam(); return c ? Object.assign(c, {unit:'m',mode:V.mode}) : null; };
V.applyCamera = function(c){ return V.putCam(c); };
V.saveCamera = function(name){
  if(!S.cur || !V.ok) return null; const list = S.cur.cameras || (S.cur.cameras = []); if(list.length >= 12) throw new Error('저장한 카메라는 최대 12개입니다. 기존 구도를 지운 뒤 추가하세요.');
  const c = Object.assign(V.cameraSnapshot(), {id:rid('cam'),name:String(name || '카메라 ' + (list.length + 1)).slice(0, 60)}); list.push(c); return c.id;
};
V.useCamera = function(id){ const c = S.cur && (S.cur.cameras || []).find(x => x.id === id); return c ? V.applyCamera(c) : false; };
V.renderStats = function(){
  const parts = S.cur && S.cur.parts || [], ledTotal = parts.filter(p => p.type === 'shelf' && p.led && lightingLength(p) > 0).length;
  return {method:'WebGL 실시간 검토',ledTotal,liveLedCount:V.leds.length,ledLimit:V.maxLiveLeds,approximation:ledTotal > V.maxLiveLeds,models:parts.map(p => Object.assign({partId:p.id},V.modelStatus(p))),message:ledTotal > V.maxLiveLeds ? '발광 표시는 전체 적용, 공간 조도 계산은 처음 ' + V.maxLiveLeds + '개 선반으로 제한됩니다.' : '실시간 조명·그림자 근사 표현이며 최종 물리 렌더링과 다를 수 있습니다.'};
};
V.load = function(){ if(!V.ok || !S.cur) return; V.buildRoom(); V.rebuild(); const c = S.cur.render && S.cur.render.camera; if(c && V.putCam(c)){ V.camPending = null; } else { V.setCam('home'); V.camPending = 'home'; } };
/* 캡처 크기 프리셋(3D디자인1팀 render-room §1): 모두 16의 배수, 긴 변 ≤ 2048. 기본 4:3 2048×1536. 저사양(maxTextureSize < 4096)·실패 시 1536×1152 폴백 */
const SNAP_SIZES = {'4:3': [2048, 1536], '3:2': [2048, 1360], '16:10': [2048, 1280], '16:9': [2048, 1152], 'portrait': [1536, 2048]}, SNAP_FALLBACK = [1536, 1152], SNAP_LONG = 2048;
V.snapSizes = SNAP_SIZES; V.snapFallback = SNAP_FALLBACK;
V.snapSize = function(preset, maxTex){
  const key = SNAP_SIZES[preset] ? preset : '4:3', cap = Number.isFinite(maxTex) ? maxTex : (V.ok && V.r.capabilities ? num(V.r.capabilities.maxTextureSize, 0) : 0);
  const low = cap > 0 && cap < 4096, s = low ? SNAP_FALLBACK : SNAP_SIZES[key];
  return {w: s[0], h: s[1], preset: key, fallback: low};
};
/* ───────── 캡처(Render로 보내기) 규격 — 3D디자인1팀 render-room-2026-12-11 §1·§3·§8 ─────────
   V.snap(w, h, o): o = {mode, cam, type, q, id, fov, preset, fallback}. 기존처럼 dataURL 문자열을 돌려주고(썸네일 호출 호환, 기본 jpeg),
   o.id가 참이면 캡처 규격으로 찍는다: PNG 기본, 16배수·긴 변 ≤ 2048, FOV 기본 40°(20–65°), 평면도 오버레이·공간 윤곽·외곽선·LED 디스크·선택 표시 숨김,
   바깥 배경 중성 회색 #8a8a8a, 같은 카메라로 부위 ID 맵 1회 더 → {beauty, id, map, cam, meta}. 큰 크기가 실패하면 1536×1152로 한 번 다시 찍고, 부위가 128개를 넘으면 ID 맵만 생략한다(id·map null, meta.idSkipped) */
const ID_LIMIT = 128, ID_HUE = 137.508, ID_L = [50, 32, 68];
function hslHex(h, s, l){
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const rgb = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + rgb.map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}
/* 부위 ID 팔레트: i번째 → HSL(hue = i·137.508° mod 360, S 100%, L 50/32/68% 순환). 검정 #000000은 배경 전용. 한도 128(N ≤ 128에서 두 색의 RGB 최대 채널 차 ≥ 11) */
function idColor(i){ return hslHex((i * ID_HUE) % 360, 100, ID_L[i % 3]); }
/* 장면 해시: 공간 치수 + 부품(id·종류·위치·치수, 순서 무관)의 FNV-1a 32비트, 8자리 hex. 캡처가 어느 장면에서 나왔는지 대조하는 용도 */
function sceneHash(p){
  const rm = (p && p.room) || {}, parts = ((p && p.parts) || []).map(x => [x.id, x.type, x.x, x.y, x.w, x.h, x.d].map(v => v == null ? '' : v).join(',')).sort();
  const s = [rm.w, rm.d, rm.h].join('x') + '|' + parts.join(';'); let hsh = 0x811c9dc5;
  for(let i = 0; i < s.length; i++){ hsh ^= s.charCodeAt(i); hsh = Math.imul(hsh, 0x01000193) >>> 0; }
  return hsh.toString(16).padStart(8, '0');
}
const wallKey = (side, alt) => side && side.far ? 'wall:far' : side && side.near ? 'wall:near' : side && side.left ? 'wall:left' : side && side.right ? 'wall:right' : alt;
const ROOM_KO = {floor: '바닥', ceiling: '천장', base: '걸레받이', 'wall:far': '정면 벽', 'wall:near': '뒤쪽 벽', 'wall:left': '왼쪽 벽', 'wall:right': '오른쪽 벽', 'wall:inner': '안쪽 벽'}, PART_KO = {post: '포스트', shelf: '선반', hanger: '행거바', drawer: '서랍', cabinet: '캐비닛'};
/* 캡처 부위 목록(색 순서): 공간 면(바닥·천장·벽·걸레받이, roomG의 idKey) → 부품(p.parts 순서, 1색 = 1부품 = userData.partId). 개구부는 벽에 뚫린 구멍이라 따로 메쉬가 없다 */
function idEntries(p){
  const list = [], seen = new Set(), add = (id, kind, name) => { if(id == null || seen.has(String(id))) return; seen.add(String(id)); list.push({id: String(id), kind, name}); };
  if(V.ok) V.roomG.traverse(o => { if(o.isMesh && o.userData.idKey){ const k = o.userData.idKey; add(k, k.indexOf('wall:') === 0 ? 'wall' : k, ROOM_KO[k] || ('벽 ' + k.slice(5))); } });
  const n = {}; ((p && p.parts) || []).forEach(x => { n[x.type] = (n[x.type] || 0) + 1; add(x.id, 'part', (PART_KO[x.type] || x.type || '부품') + ' ' + n[x.type]); });
  return list;
}
V.idColor = idColor; V.idLimit = ID_LIMIT; V.sceneHash = sceneHash; V.idEntries = idEntries; V.hslHex = hslHex;
/* 부위 ID 맵: beauty 직후 같은 카메라·같은 벽 숨김 상태로 1회 더 그린다. AA 없는 렌더타깃(Nearest·RGBA8·Linear), 톤매핑 끔, 배경 #000,
   roomG·partsG의 메쉬 재질을 부위별 단색 MeshBasicMaterial(toneMapped:false)로 바꾸고 Line·Sprite·부위 없는 메쉬(디스크·오버레이)는 숨긴다 → readRenderTargetPixels → Y 뒤집기 → PNG. finally로 모두 복원 */
function renderIdMap(w, hh, entries){
  const r = V.r, index = new Map(entries.map((e, i) => [e.id, i])), mats = entries.map((e, i) => new THREE.MeshBasicMaterial({color: new THREE.Color(idColor(i)), toneMapped: false, fog: false}));
  const swapped = [], hidden = [], keep = {bg: V.scene.background, tone: r.toneMapping, target: r.getRenderTarget()};
  const keyOf = o => { let n = o; while(n && n !== V.partsG && n !== V.roomG){ if(n.userData.partId != null) return String(n.userData.partId); if(n.userData.idKey) return n.userData.idKey; n = n.parent; } return null; };
  let rt = null;
  try{
    [V.roomG, V.partsG].forEach(g => g.traverse(o => {
      if(o === g || !o.visible) return;
      if(o.isMesh){ const k = keyOf(o), i = k == null ? undefined : index.get(k); if(i === undefined){ hidden.push(o); o.visible = false; } else { swapped.push([o, o.material]); o.material = mats[i]; } }
      else if(o.isLine || o.isSprite || o.isPoints){ hidden.push(o); o.visible = false; }
    }));
    rt = new THREE.WebGLRenderTarget(w, hh, {minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RGBAFormat, type: THREE.UnsignedByteType, encoding: THREE.LinearEncoding, depthBuffer: true, stencilBuffer: false, samples: 0, generateMipmaps: false});
    V.scene.background = new THREE.Color(0, 0, 0); r.toneMapping = THREE.NoToneMapping;
    r.setRenderTarget(rt); r.render(V.scene, V.cam);
    const buf = new Uint8Array(w * hh * 4); r.readRenderTargetPixels(rt, 0, 0, w, hh, buf);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = hh; const cx = cv.getContext('2d'), img = cx.createImageData(w, hh), row = w * 4;
    for(let y = 0; y < hh; y++) img.data.set(buf.subarray((hh - 1 - y) * row, (hh - y) * row), y * row);   /* WebGL은 아래 줄부터 → 위 줄부터로 */
    for(let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    cx.putImageData(img, 0, 0);
    return {png: cv.toDataURL('image/png'), entries: entries.map((e, i) => ({hex: idColor(i), id: e.id, kind: e.kind, name: e.name}))};
  } finally {
    r.setRenderTarget(keep.target); r.toneMapping = keep.tone; V.scene.background = keep.bg;
    swapped.forEach(x => { x[0].material = x[1]; }); hidden.forEach(o => { o.visible = true; }); mats.forEach(m => m.dispose()); if(rt) rt.dispose();
  }
}
/* Capture temporarily changes renderer/camera state. Always restore even on a failed export. */
function snapOnce(w, hh, o, entries, skip){
  const r = V.r, size = r.getSize(new THREE.Vector2()), pr = r.getPixelRatio();
  const keep = {aspect: V.cam.aspect, fov: V.cam.fov, cam: V.getCam(), mode: V.mode, mark: V.markG.visible, selection: V.selObjs.map(x => [x, x.visible]), bg: entries ? V.scene.background : null, hidden: []};
  const hide = obj => { if(obj && obj.visible){ keep.hidden.push(obj); obj.visible = false; } };
  try{
    r.setPixelRatio(1); r.setSize(w, hh, false); V.cam.aspect = w / hh; V.cam.updateProjectionMatrix();
    if(o.mode && o.mode !== V.mode){ V.mode = o.mode; V.applyMode(); }
    if(o.cam){ if(typeof o.cam === 'string') V.setCam(o.cam); else if(!V.putCam(o.cam)) throw new Error('저장 카메라 정보를 확인하세요.'); }
    if(entries){
      V.cam.fov = clamp(num(o.fov, num(S.cur.render && S.cur.render.fov, 40)), 20, 65); V.cam.updateProjectionMatrix();   /* 캡처 FOV 기본 40°(수직), 허용 20–65° */
      /* 캡처에는 평면도 오버레이·공간 윤곽·외곽선(render.edges)·LED 디스크를 넣지 않고, 바깥 배경은 중성 회색(검정은 AI가 '공간 없음'으로 읽을 위험) */
      V.discs.forEach(hide); V.roomG.traverse(x => { if(x.userData.overlay) hide(x); }); V.partsG.traverse(x => { if(x.isLine || x.isSprite) hide(x); });
      V.scene.background = new THREE.Color(0x8a8a8a);   /* r147은 clear 색을 인코딩 없이 그대로 쓰므로(WebGLBackground.setClear) 변환하지 않아야 PNG에 #8a8a8a로 남는다 */
    }
    V.selObjs.forEach(x => { x.visible = false; }); V.markG.visible = false;
    V.cullWalls(); r.render(V.scene, V.cam);
    const beauty = V.canvas.toDataURL(o.type || (entries ? 'image/png' : 'image/jpeg'), o.q || .8);
    if(!entries) return beauty;
    const idm = skip ? null : renderIdMap(w, hh, entries), cam = V.cameraSnapshot();   /* 부위가 한도를 넘으면(skip) ID 맵만 생략한다 */
    const meta = {projectId: S.cur.id, projectName: S.cur.name || '', capturedAt: new Date().toISOString(), camera: {pos: cam.pos, tgt: cam.tgt, fov: cam.fov}, size: [w, hh], sceneHash: sceneHash(S.cur), preset: o.preset || null, fallback: !!o.fallback,
      unit: 'm', room: {w: S.cur.room.w, d: S.cur.room.d, h: S.cur.room.h}};   /* unit = camera.pos/tgt 단위(장면 m). camera.mm = 같은 시점의 방 좌표(mm, §4) */
    meta.camera.mm = {pos: V.toMm(cam.pos, S.cur.room.w), tgt: V.toMm(cam.tgt, S.cur.room.w)};
    if(skip) meta.idSkipped = skip;
    return {beauty, id: idm ? idm.png : null, map: idm ? {schema: 'klant-idmap/1', width: w, height: hh, background: '#000000', entries: idm.entries} : null, cam, meta};
  } finally {
    keep.hidden.forEach(x => { x.visible = true; });   /* applyMode보다 먼저: 모드 복원이 디스크·윤곽 상자의 보임 여부를 다시 정한다 */
    if(V.mode !== keep.mode){ V.mode = keep.mode; V.applyMode(); }
    if(entries) V.scene.background = keep.bg;
    r.setPixelRatio(pr); r.setSize(size.x, size.y, false); V.cam.aspect = keep.aspect; V.cam.fov = keep.fov; V.cam.updateProjectionMatrix(); V.putCam(keep.cam);
    keep.selection.forEach(x => { x[0].visible = x[1]; }); V.markG.visible = keep.mark; V.cullWalls(); V.need = true;
  }
}
V.snap = function(w, hh, o){
  o = o || {}; if(!V.ok || !S.cur) return o.id ? null : '';
  if(!Number.isFinite(w) || !Number.isFinite(hh) || w < 1 || hh < 1 || w > 4096 || hh > 4096) throw new Error('출력 크기는 최대 4096px입니다.');
  if(!o.id) return snapOnce(w, hh, o);
  if(w % 16 || hh % 16 || Math.max(w, hh) > SNAP_LONG) throw new Error('캡처 크기는 16의 배수, 긴 변 ' + SNAP_LONG + 'px 이하여야 합니다.');
  /* 부위가 한도(128)를 넘어도 캡처는 한다: id·map은 null, meta.idSkipped = {count, limit} (Render 쪽은 부위 선택 도구만 숨긴다) */
  const entries = idEntries(S.cur), skip = entries.length > ID_LIMIT ? {count: entries.length, limit: ID_LIMIT} : null;
  try{ return snapOnce(w, hh, o, entries, skip); }
  catch(e){
    if(w === SNAP_FALLBACK[0] && hh === SNAP_FALLBACK[1]) throw e;
    return snapOnce(SNAP_FALLBACK[0], SNAP_FALLBACK[1], Object.assign({}, o, {fallback: true}), entries, skip);   /* 큰 크기 실패(메모리·컨텍스트) → 1536×1152로 한 번만 다시 */
  }
};

function initPV(){
  if(!window.THREE) return false; const c = $('#pv'); let r;
  try{ r = new THREE.WebGLRenderer({canvas: c, antialias: true, preserveDrawingBuffer: true}); }catch(e){ return false; }
  r.setPixelRatio(1); r.outputEncoding = THREE.sRGBEncoding; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.2;
  const scene = new THREE.Scene(); scene.background = col('#f4f3f1'); const ctx = makeCtx(r); if(ctx.env) scene.environment = ctx.env;
  scene.add(new THREE.HemisphereLight(0xffffff, col('#cfcac2'), .85)); const d = new THREE.DirectionalLight(0xffffff, .7); d.position.set(-1.5, 3, 3); scene.add(d);
  const cam = new THREE.PerspectiveCamera(28, 448 / 256, .01, 60), holder = new THREE.Group(); scene.add(holder);
  PV = {ok: true, r, scene, cam, ctx, holder, c, last: null}; return true;
}
function drawPV(part, w, hh){
  if(!PV.ok || !part) return; w = w || 448; hh = hh || 256;
  PV.r.setSize(w, hh, false); PV.cam.aspect = w / hh; clearGroup(PV.holder);
  const list = Array.isArray(part) ? part : [part], one = list.length === 1;
  list.forEach((x, i) => { const q = Object.assign({}, x, {id: 'pv' + i}); if(one && q.type === 'post' && !modelData(q)) q.h = Math.min(q.h, 620); else if(one && q.type === 'post' && modelData(q).nominal) q.h = modelData(q).nominal.h; PV.holder.add(buildPart(q, PV.ctx)); });
  const bx = new THREE.Box3().setFromObject(PV.holder);
  const dir = (one && list[0].type === 'post' ? new THREE.Vector3(.75, .3, 1) : (one ? new THREE.Vector3(.55, .5, 1) : new THREE.Vector3(.45, .18, 1))).normalize();
  fitCam(PV.cam, bx, dir, one ? 1.18 : 1.1); PV.r.render(PV.scene, PV.cam);
  if(w === 448) PV.last = part;
}
const THUMBS = new Map();
function partFromItem(it){
  const k = it.key, fin = projectFinish(S.cur), base = {finish: fin.finish, ral: fin.ral, ralCode: fin.ralCode, catalogId:it.id, model:it.model || null, modelRef:it.modelRef || null}; let part = null;
  if(k === 'post') part = newPart('post', Object.assign({x: 0, h: 620}, base));
  else if(k.indexOf('shelf') === 0) part = newPart('shelf', Object.assign({x: 0, w: 860, y: 100, d: num(it.dim, 400) || 400, mat: k.split('-')[1]}, base));
  else if(k === 'hanger') part = newPart('hanger', Object.assign({x: 0, w: 860, y: 100, z: num(it.dim, 280) || 280}, base));
  else if(k === 'drawer') part = newPart('drawer', Object.assign({x: 0, w: 860, y: 0, h: num(it.dim, 560) || 560}, base));
  else if(k === 'cabinet') part = newPart('cabinet', Object.assign({x: 0, y: 0}, base, {finish: '', ral: '', ralCode: ''}));
  else if(k === 'led') part = newPart('shelf', Object.assign({x: 0, w: 860, y: 100, d: 400, mat: 'metal', led: true}, base));
  if(part && it.model && it.model.nominal){ const n = it.model.nominal; ['w','h','d'].forEach(axis => { if(part[axis] != null) part[axis] = n[axis]; }); if(part.type === 'shelf') part.y = n.h + 30; }
  return part;
}

function itemThumb(it){
  const part = partFromItem(it); if(!part || !PV.ok) return '';
  const k = [it.id,it.key,it.dim,it.updatedAt,part.finish,part.ral,it.model && (it.model.ref || it.model.name),it.modelRef].join('|'); if(THUMBS.has(k)) return THUMBS.get(k);
  let u = ''; try{ drawPV(part, 288, 216); u = PV.c.toDataURL('image/jpeg', .86); }catch(e){}
  THUMBS.set(k, u); return u;
}

