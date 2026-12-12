'use strict';
// Render 보정 엔진(src/c_adjust.js)의 WebGL 경로와 2D(JS, applyCPU) 경로를 같은 입력으로 돌려 픽셀을 비교한다(헤드리스 Chrome, SwiftShader).
// Playwright나 Chrome이 없는 환경(예: CI 기본 이미지)에서는 건너뛴다. 따로 돌리기: npm run test:browser
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

function findPlaywright(){
  const tries = [() => require('playwright'), () => require(require.resolve('playwright', {paths: [process.env.NODE_PATH || '', '/opt/node22/lib/node_modules', '/usr/local/lib/node_modules', '/usr/lib/node_modules'].filter(Boolean)}))];
  for(const t of tries){ try{ return t(); }catch(e){} }
  return null;
}
const CHROME = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => p && fs.existsSync(p));
const pw = findPlaywright();
const skip = !pw ? 'playwright 없음' : !CHROME ? 'Chrome 없음' : false;

test('보정 GL 경로 = 2D 경로(채널 차 ≤ 2/255), 보호(≥128) 픽셀은 두 경로 모두 0개 변경, 마스크 0 바깥 변경 0', {skip, timeout: 60000}, async () => {
  const br = await pw.chromium.launch({executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  try{
    const pg = await br.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.setContent('<!doctype html><meta charset="utf-8"><body></body>');
    await pg.addScriptTag({content: fs.readFileSync(path.join(root, 'src/c_adjust.js'), 'utf8')});
    await pg.addScriptTag({content: fs.readFileSync(path.join(root, 'src/c_studio.js'), 'utf8').split("if(typeof document === 'undefined') return API;")[0] + 'return API;\n})();'});
    const r = await pg.evaluate(() => {
      const A = RenderAdjust, R = RenderStudio, w = 64, h = 48, n = w * h, base = new Uint8ClampedArray(n * 4);
      for(let i = 0; i < n; i++){ const x = i % w, y = (i / w) | 0; base[i * 4] = (x * 4) & 255; base[i * 4 + 1] = (y * 5) & 255; base[i * 4 + 2] = ((x * y) >> 2) & 255; base[i * 4 + 3] = 255; }
      const prot = new Uint8Array(n); for(let y = 10; y < 30; y++) for(let x = 10; x < 30; x++) prot[y * w + x] = y === 10 ? 160 : 255;
      const edit = new Uint8Array(n); for(let y = 20; y < 44; y++) for(let x = 30; x < 60; x++) edit[y * w + x] = 255;
      const cases = [
        {name: '색·톤·커브·밸런스·선명·윤곽', P: {exposure: .8, contrast: 35, highlights: -30, shadows: 40, temp: 25, tint: -10, hue: 20, sat: 30, sharpen: 70, curve: [[0, 0], [.4, .5], [1, 1]], balance: {shadows: [10, 0, -10], mids: [0, 15, 0], highs: [-5, 0, 5]}, toon: {on: true, mode: 'overlay', strength: 80, threshold: 10, width: 2}}},
        {name: '스케치 윤곽', P: {exposure: -.5, sat: -20, toon: {on: true, mode: 'sketch', strength: 60, threshold: 5, width: 1}}},
        {name: '기본값(변화 없음)', P: {}}
      ];
      const G = A.createGL(); if(!G) return {gl: false};
      const read = c => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'); x.drawImage(c, 0, 0); return x.getImageData(0, 0, w, h).data; };
      const out = [];
      for(const c of cases) for(const scope of ['all', 'sel', 'none']){
        const P = Object.assign(A.defaults(), c.P), mask = scope === 'none' ? null : R.scopeMaskFeathered(scope, null, scope === 'sel' ? edit : null, prot, w, h, 3, A.featherMask);
        G.setBase(base, w, h); G.setMask(mask); const gl = read(G.render(P, null, 1)), cpu = A.applyCPU(base, w, h, A.prepare(P), 1, mask);
        let chg = 0, maxDiff = 0, protGL = 0, protCPU = 0, out0GL = 0, out0CPU = 0;
        for(let i = 0; i < n; i++) for(let k = 0; k < 3; k++){ const j = i * 4 + k; maxDiff = Math.max(maxDiff, Math.abs(gl[j] - cpu[j])); if(gl[j] !== base[j]) chg++;
          if(mask && prot[i] >= 128){ if(gl[j] !== base[j]) protGL++; if(cpu[j] !== base[j]) protCPU++; }
          if(mask && mask[i] === 0){ if(gl[j] !== base[j]) out0GL++; if(cpu[j] !== base[j]) out0CPU++; } }
        out.push({name: c.name + '/' + scope, def: !Object.keys(c.P).length, chg, maxDiff, protGL, protCPU, out0GL, out0CPU});
      }
      G.dispose(); return {gl: true, out};
    });
    if(process.env.GL_DEBUG) console.log(JSON.stringify(r));
    assert.deepEqual(errs, []);
    assert.equal(r.gl, true, '헤드리스 Chrome에서 WebGL 엔진이 만들어져야 한다');
    for(const o of r.out){
      if(o.def) assert.equal(o.chg, 0, o.name + ': 기본값은 그대로'); else assert.ok(o.chg > 100, o.name + ': 보정이 실제로 걸려야 비교가 의미 있다(' + o.chg + ')');
      assert.ok(o.maxDiff <= 2, o.name + ': GL–2D 최대 채널 차 ' + o.maxDiff);
      assert.equal(o.protGL, 0, o.name + ': GL 보호 픽셀 변경'); assert.equal(o.protCPU, 0, o.name + ': 2D 보호 픽셀 변경');
      assert.equal(o.out0GL, 0, o.name + ': GL 마스크 0 바깥 변경'); assert.equal(o.out0CPU, 0, o.name + ': 2D 마스크 0 바깥 변경');
    }
  } finally { await br.close(); }
});
