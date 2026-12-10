
/* ───────── 3D ───────── */
const V = {ok: false, mode: 'design', spots: [], discs: [], leds: [], selObjs: [], need: true};
let PV = {ok: false};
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
function grainTex(ctx){
  if(ctx.grain) return ctx.grain;
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 128);
  for(let i = 0; i < 90; i++){ const y = Math.random() * 128; g.strokeStyle = 'rgba(60,40,20,' + (0.02 + Math.random() * 0.05) + ')'; g.lineWidth = 0.5 + Math.random() * 1.2; g.beginPath(); g.moveTo(0, y); for(let x = 64; x <= 512; x += 64) g.lineTo(x, y + (Math.random() - .5) * 5); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; ctx.grain = t; return t;
}
function floorTex(ctx){
  if(ctx.floor) return ctx.floor;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d'), rows = 8, ph = 1024 / rows;
  for(let r = 0; r < rows; r++){
    let x = -Math.random() * 300;
    while(x < 1024){
      const len = 300 + Math.random() * 320;
      g.fillStyle = 'rgb(' + Math.round(198 + Math.random() * 14) + ',' + Math.round(180 + Math.random() * 12) + ',' + Math.round(152 + Math.random() * 12) + ')'; g.fillRect(x, r * ph, len, ph);
      g.strokeStyle = 'rgba(70,50,30,.22)'; g.lineWidth = 1.5; g.strokeRect(x + .5, r * ph + .5, len, ph);
      for(let i = 0; i < 14; i++){ const yy = r * ph + Math.random() * ph; g.strokeStyle = 'rgba(90,60,30,' + (0.03 + Math.random() * 0.06) + ')'; g.lineWidth = .6 + Math.random(); g.beginPath(); g.moveTo(x, yy); g.lineTo(x + len, yy + (Math.random() - .5) * 6); g.stroke(); }
      x += len;
    }
  }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; ctx.floor = t; return t;
}
const mMetal = (ctx, hex) => M(ctx, 'm' + hex, () => new THREE.MeshStandardMaterial({color: col(hex), metalness: .82, roughness: .36}));
const mDark = ctx => M(ctx, 'dark', () => new THREE.MeshStandardMaterial({color: col('#1b1b1b'), metalness: .6, roughness: .5}));
const mLed = ctx => M(ctx, 'led', () => new THREE.MeshBasicMaterial({color: kelvin(3000), toneMapped: false}));
function mWood(ctx, hex, texId){
  return M(ctx, 'w' + hex + '|' + (texId || ''), () => {
    const m = new THREE.MeshStandardMaterial({color: col(hex), metalness: 0, roughness: .6, envMapIntensity: .5, map: grainTex(ctx)});
    if(texId) Store.getImage(texId).then(u => { if(!u) return; new THREE.TextureLoader().load(u, t => { t.encoding = THREE.sRGBEncoding; m.map = t; m.color = new THREE.Color(1, 1, 1); m.needsUpdate = true; V.need = true; if(PV.ok && PV.last) drawPV(PV.last); }); });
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
function buildPart(p, ctx){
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
      const m = p.mat === 'wood' ? mWood(ctx, p.woodColor || '#b08d6a', p.woodTex) : mGlass(ctx, p);
      const s = box(Math.max(20, p.w - 8), t, p.d, m, cx, yT - t / 2, zb + p.d / 2); if(p.mat === 'glass') s.castShadow = false; g.add(s);
      g.add(box(4, 34, p.d * .92, metal, p.x + 2, yT - t - 17, zb + p.d * .46)); g.add(box(4, 34, p.d * .92, metal, p.x + p.w - 2, yT - t - 17, zb + p.d * .46));
    }
    if(p.led){
      const off = clamp(num(p.ledOff, 30), 0, Math.max(0, p.d - 14)), zl = zb + p.d - off - 6, yl = yT - t - 4, lw = Math.max(40, p.w - 60);
      const bar = box(lw, 5, 12, mLed(ctx), cx, yl, zl); bar.castShadow = false; bar.receiveShadow = false; bar.userData.ledBar = true; g.add(bar);
      g.userData.led = {x: cx, y: yl - 3, z: zl, w: lw};
    }
  } else if(p.type === 'hanger'){
    const zc = zb + num(p.z, 280), cyl = new THREE.Mesh(new THREE.CylinderGeometry(12.5 * MM, 12.5 * MM, p.w * MM, 24), metal);
    cyl.rotation.z = Math.PI / 2; cyl.position.set((p.x + p.w / 2) * MM, p.y * MM, zc * MM); cyl.castShadow = true; cyl.receiveShadow = true; g.add(cyl);
    const arm = num(p.z, 280) + 14; g.add(box(6, 26, arm, metal, p.x + 3, p.y, zb + arm / 2)); g.add(box(6, 26, arm, metal, p.x + p.w - 3, p.y, zb + arm / 2));
  } else {
    const body = p.mat === 'metal' ? metal : mWood(ctx, p.woodColor || '#b08d6a', p.woodTex), cx = p.x + p.w / 2, rows = clamp(Math.round(num(p.rows, 3)), 1, 6), rh = p.h / rows;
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
  canvas.addEventListener('pointerdown', ev => {
    if(!S.cur) return; down = {x: ev.clientX, y: ev.clientY};
    const hit = ev.button === 0 ? pick(ev) : null;
    if(hit && hit.id === S.sel){
      const part = partById(hit.id);
      drag = {id: hit.id, group: hit.group, plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), -hit.point.z), start: hit.point.clone(), x0: part.x, y0: num(part.y, 0), moved: false};
      controls.enabled = false; try{ canvas.setPointerCapture(ev.pointerId); }catch(e){}
    }
  }, true);
  canvas.addEventListener('pointermove', ev => {
    if(!drag) return; aim(ev); const pt = new THREE.Vector3(); if(!ray.ray.intersectPlane(drag.plane, pt)) return;
    const part = partById(drag.id); if(!part) return; const rm = S.cur.room;
    if(part.type === 'post'){ part.x = snap10(clamp(drag.x0 + (pt.x - drag.start.x) / MM, POST.w / 2, rm.w - POST.w / 2)); drag.group.position.x = (part.x - drag.x0) * MM; }
    else { const lo = part.type === 'drawer' ? 0 : 60, hi = rm.h - (part.type === 'drawer' ? part.h : 0); part.y = snap10(clamp(drag.y0 + (pt.y - drag.start.y) / MM, lo, hi)); drag.group.position.y = (part.y - drag.y0) * MM; }
    if(part.x !== drag.x0 || num(part.y, 0) !== drag.y0) drag.moved = true;
    V.need = true; if(V.onDrag) V.onDrag(part);
  });
  const finish = ev => {
    if(drag){ const moved = drag.moved; drag = null; controls.enabled = true; if(moved){ down = null; if(V.onDrop) V.onDrop(); return; } }
    if(down && ev && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 5 && ev.button === 0){
      const hit = pick(ev);
      if(hit){ if(V.onPick) V.onPick(hit.id, null); }
      else {
        aim(ev); const pt = new THREE.Vector3(); let bi = null;
        if(ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), pt) && pt.y >= 0 && pt.y <= S.cur.room.h * MM){ const x = (pt.x - world.position.x) / MM; const b = bays(S.cur).find(q => x >= q.x0 && x < q.x1); if(b) bi = b.i; }
        if(V.onPick) V.onPick(null, bi);
      }
    }
    down = null;
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', () => { if(drag){ drag = null; controls.enabled = true; if(V.onDrop) V.onDrop(); } down = null; });
  if(window.ResizeObserver) new ResizeObserver(() => V.fit()).observe($('#stageBody'));
  window.addEventListener('resize', () => V.fit());
  const loop = () => { requestAnimationFrame(loop); if(!V.need || !S.cur || canvas.width < 2 || canvas.hidden) return; V.need = false; V.selObjs.forEach(o => o.update && o.update()); V.cullWalls(); r.render(scene, cam); };   /* 2D 입면을 보는 동안(canvas.hidden)에는 그리지 않는다 */
  requestAnimationFrame(loop);
  return true;
}
V.fit = function(){
  if(!V.ok) return; const b = $('#stageBody'), w = b.clientWidth, hh = b.clientHeight; if(w < 2 || hh < 2) return;
  V.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); V.r.setSize(w, hh, false); V.cam.aspect = w / hh; V.cam.updateProjectionMatrix(); V.need = true;
  if(V.camPending){ const c = V.camPending; V.camPending = null; V.setCam(c); }
};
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
  /* 벽체가 반영된 프로젝트는 상자 모양 방 대신 벽체 파일의 벽을 세우고, 바닥을 벽체 범위로 넓힌다 */
  const WB = p.walls && p.walls.on ? wallBoxes(p.walls) : null;
  let fx0 = 0, fx1 = W, fz0 = 0, fz1 = D;
  if(WB){ WB.forEach(b => { fx0 = Math.min(fx0, b.x0 * MM - .4); fx1 = Math.max(fx1, b.x1 * MM + .4); fz0 = Math.min(fz0, b.z0 * MM - .4); fz1 = Math.max(fz1, b.z1 * MM + .4); }); ft.repeat.set(Math.max(1, (fx1 - fx0) / 2.4), Math.max(1, (fz1 - fz0) / 2.4)); }
  const fl = plane(fx1 - fx0, fz1 - fz0, floorM); fl.rotation.x = -Math.PI / 2; fl.position.set((fx0 + fx1) / 2, 0, (fz0 + fz1) / 2); V.roomG.add(fl);
  if(!WB){ const bw = plane(W, H, wallM); bw.position.set(W / 2, H / 2, 0); bw.userData.kind = 'wall'; V.roomG.add(bw); }
  if(!WB && rm.left !== false){ const lw = plane(D, H, wallM); lw.rotation.y = Math.PI / 2; lw.position.set(0, H / 2, D / 2); lw.userData.kind = 'wall'; V.roomG.add(lw); }
  if(!WB && rm.right !== false){ const rw = plane(D, H, wallM); rw.rotation.y = -Math.PI / 2; rw.position.set(W, H / 2, D / 2); rw.userData.kind = 'wall'; V.roomG.add(rw); }
  const ce = plane(W, D, tmpMat(new THREE.MeshStandardMaterial({color: col('#f4f3f0'), roughness: .95, metalness: 0, envMapIntensity: .2}))); ce.rotation.x = Math.PI / 2; ce.position.set(W / 2, H, D / 2); V.roomG.add(ce); V.ceil = ce;
  const shell = new THREE.Group(), EXT = 9; V.shell = shell; V.roomG.add(shell);
  const stretch = (me, k) => { const uv = me.geometry.attributes.uv; for(let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * k); uv.needsUpdate = true; return me; };
  if(!WB){
  const f2 = stretch(plane(W, EXT, floorM), EXT / D); f2.rotation.x = -Math.PI / 2; f2.position.set(W / 2, 0, D + EXT / 2); shell.add(f2);
  const c2 = plane(W, EXT, ce.material); c2.rotation.x = Math.PI / 2; c2.position.set(W / 2, H, D + EXT / 2); shell.add(c2);
  if(rm.left !== false){ const l2 = plane(EXT, H, wallM); l2.rotation.y = Math.PI / 2; l2.position.set(0, H / 2, D + EXT / 2); shell.add(l2); }
  if(rm.right !== false){ const r2 = plane(EXT, H, wallM); r2.rotation.y = -Math.PI / 2; r2.position.set(W, H / 2, D + EXT / 2); shell.add(r2); }
  }
  const bb = num(rm.base, 0);
  if(bb > 0 && !WB){
    const bm = tmpMat(new THREE.MeshStandardMaterial({color: col('#e2dfd9'), roughness: .7}));
    V.roomG.add(box(rm.w, bb, 10, bm, rm.w / 2, bb / 2, 5));
    if(rm.left !== false) V.roomG.add(box(10, bb, rm.d, bm, 5, bb / 2, rm.d / 2));
    if(rm.right !== false) V.roomG.add(box(10, bb, rm.d, bm, rm.w - 5, bb / 2, rm.d / 2));
  }
  V.wallG = null;
  if(WB){
    const g = new THREE.Group(); V.wallG = g; V.roomG.add(g);
    WB.forEach(b => { const me = box(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0, wallM, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2); me.userData.side = {far: b.far, near: b.near, left: b.left, right: b.right}; g.add(me); });
  }
  if(rm.plan) Store.getImage(rm.plan).then(u => {
    if(!u || S.cur !== p) return;
    new THREE.TextureLoader().load(u, t => { if(S.cur !== p) return; t.encoding = THREE.sRGBEncoding; const pm = new THREE.Mesh(new THREE.PlaneGeometry(W, D), tmpMat(new THREE.MeshBasicMaterial({map: t, transparent: true, opacity: .55, toneMapped: false}))); pm.rotation.x = -Math.PI / 2; pm.position.set(W / 2, .003, D / 2); V.roomG.add(pm); V.need = true; });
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
/* 카메라 쪽에 있는 벽은 숨겨 방 안이 보이게 한다(카메라를 돌리면 숨는 벽이 바뀐다) */
V.cullWalls = function(){
  if(!V.wallG || !S.cur) return; const rm = S.cur.room, cx = (V.cam.position.x - V.world.position.x) / MM, cz = V.cam.position.z / MM;
  const near = cz > rm.d, far = cz < 0, left = cx < 0, right = cx > rm.w;
  V.wallG.children.forEach(o => { const s = o.userData.side; o.visible = !(s && ((s.near && near) || (s.far && far) || (s.left && left) || (s.right && right))); });
};
V.rebuild = function(){
  if(!V.ok || !S.cur) return; const p = S.cur;
  clearGroup(V.partsG); V.leds.forEach(l => V.lightsG.remove(l)); V.leds = [];
  const edges = !!(p.render && p.render.edges);
  for(const part of p.parts){
    const g = buildPart(part, V.ctx); V.partsG.add(g);
    if(edges) g.children.slice().forEach(o => { if(o.isMesh && !o.userData.ledBar){ const ls = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 25), V.edgeMat); ls.raycast = function(){}; o.add(ls); } });
    if(g.userData.led && V.leds.length < 8){ const L = g.userData.led, light = new THREE.RectAreaLight(0xffffff, LOOK.led, L.w * MM, .016); light.position.set(L.x * MM, L.y * MM, L.z * MM); light.rotation.x = -Math.PI / 2; V.lightsG.add(light); V.leds.push(light); }
  }
  V.mark(); V.applyLight(); V.applyMode();
};
V.mark = function(){
  if(!V.ok) return; V.selObjs.forEach(o => { V.scene.remove(o); if(o.geometry) o.geometry.dispose(); }); V.selObjs = []; clearGroup(V.markG);
  if(S.sel){ const g = V.partsG.children.find(c => c.userData.partId === S.sel); if(g){ const bh = new THREE.BoxHelper(g, 0xffffff); bh.material.color = col('#e9a23b'); bh.material.depthTest = false; bh.renderOrder = 5; V.scene.add(bh); V.selObjs.push(bh); } }
  else if(S.bay != null && S.cur){ const b = bays(S.cur)[S.bay]; if(b){ const m = new THREE.Mesh(new THREE.PlaneGeometry((b.w + POST.w) * MM, b.top * MM), tmpMat(new THREE.MeshBasicMaterial({color: col('#e9a23b'), transparent: true, opacity: .2, depthWrite: false, toneMapped: false}))); m.position.set((b.x0 + (b.x1 - b.x0) / 2) * MM, b.top / 2 * MM, .004); V.markG.add(m); } }
  V.need = true;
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
  V.r.toneMappingExposure = rm ? LOOK.expR * clamp(num(S.cur && S.cur.render && S.cur.render.bright, 100), 50, 160) / 100 : LOOK.expD; V.need = true;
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
V.getCam = function(){ return {pos: V.cam.position.toArray().map(x => Math.round(x * 1000) / 1000), tgt: V.controls.target.toArray().map(x => Math.round(x * 1000) / 1000), fov: V.cam.fov}; };
V.putCam = function(c){ if(!V.ok || !c) return; if(c.fov){ V.cam.fov = c.fov; V.cam.updateProjectionMatrix(); } V.cam.position.fromArray(c.pos); V.controls.target.fromArray(c.tgt); V.controls.update(); V.need = true; };
V.load = function(){ if(!V.ok || !S.cur) return; V.buildRoom(); V.rebuild(); V.setCam('home'); V.camPending = 'home'; };
/* 지정한 크기로 한 장 그려 데이터 URL을 돌려준다(목록 미리보기, PNG 저장) */
V.snap = function(w, hh, o){
  if(!V.ok || !S.cur) return ''; o = o || {};
  const size = V.r.getSize(new THREE.Vector2()), pr = V.r.getPixelRatio(), keep = {aspect: V.cam.aspect, fov: V.cam.fov, cam: V.getCam(), mode: V.mode};
  V.r.setPixelRatio(1); V.r.setSize(w, hh, false); V.cam.aspect = w / hh; V.cam.updateProjectionMatrix();
  if(o.mode && o.mode !== V.mode){ V.mode = o.mode; V.applyMode(); }
  if(o.cam) V.setCam(o.cam);
  V.selObjs.forEach(x => { x.visible = false; }); V.markG.visible = false;
  V.r.render(V.scene, V.cam); const url = V.canvas.toDataURL(o.type || 'image/jpeg', o.q || .8);
  V.selObjs.forEach(x => { x.visible = true; }); V.markG.visible = true;
  if(V.mode !== keep.mode){ V.mode = keep.mode; V.applyMode(); }
  V.r.setPixelRatio(pr); V.r.setSize(size.x, size.y, false); V.cam.aspect = keep.aspect; V.cam.fov = keep.fov; V.cam.updateProjectionMatrix(); V.putCam(keep.cam); V.need = true;
  return url;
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
  list.forEach((x, i) => { const q = Object.assign({}, x, {id: 'pv' + i}); if(one && q.type === 'post') q.h = Math.min(q.h, 620); PV.holder.add(buildPart(q, PV.ctx)); });
  const bx = new THREE.Box3().setFromObject(PV.holder);
  const dir = (one && list[0].type === 'post' ? new THREE.Vector3(.75, .3, 1) : (one ? new THREE.Vector3(.55, .5, 1) : new THREE.Vector3(.45, .18, 1))).normalize();
  fitCam(PV.cam, bx, dir, one ? 1.18 : 1.1); PV.r.render(PV.scene, PV.cam);
  if(w === 448) PV.last = part;
}
const THUMBS = new Map();
function partFromItem(it){
  const k = it.key, base = {finish: S.fin, ral: S.ral, ralCode: S.ralCode};
  if(k === 'post') return newPart('post', Object.assign({x: 0, h: 620}, base));
  if(k.indexOf('shelf') === 0) return newPart('shelf', Object.assign({x: 0, w: 860, y: 100, d: num(it.dim, 400) || 400, mat: k.split('-')[1]}, base));
  if(k === 'hanger') return newPart('hanger', Object.assign({x: 0, w: 860, y: 100, z: num(it.dim, 280) || 280}, base));
  if(k === 'drawer') return newPart('drawer', Object.assign({x: 0, w: 860, y: 0, h: num(it.dim, 560) || 560}, base));
  if(k === 'led') return newPart('shelf', Object.assign({x: 0, w: 860, y: 100, d: 400, mat: 'metal', led: true}, base));
  return null;
}
function itemThumb(it){
  const part = partFromItem(it); if(!part || !PV.ok) return '';
  const k = [it.key, it.dim, part.finish, part.ral].join('|'); if(THUMBS.has(k)) return THUMBS.get(k);
  let u = ''; try{ drawPV(part, 288, 216); u = PV.c.toDataURL('image/jpeg', .86); }catch(e){}
  THUMBS.set(k, u); return u;
}
