// Separater QA-Lauf gegen den Vite-Server. Verwendet ein leeres Browserprofil.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

if (!process.argv[2]) throw Error('Bitte einen neuen Zielordner für die Messung angeben.');
const out = path.resolve(process.argv[2]);
fs.mkdirSync(out); // Vorher-Bilder niemals überschreiben
const viewport = { width: 1902, height: 852 };
const url = 'http://localhost:5173/';
const options = {
  colorDrift: true, prismLight: true, vignette: true, surrealRedesign: true,
  filmGlow: false, dreamGrade: false, contactShadows: true, antialias: true, extendedMist: false
};
const settings = { gridMode: 'auto', bloom: false, options };
const overview = [0.5, 0.2, 0.5, 1.35];
const bridge = [3, 0, 1, 3.55];
const scenes = [
  ['gold', 0.5, overview, false],
  ['daemmerung', 0.75, overview, true],
  ['bruecke', 0.75, bridge, true]
];
const photos = [
  ['morgen', 0, overview, false], ['tag', 0.25, overview, false],
  ['gold', 0.5, overview, false], ['daemmerung', 0.75, overview, false],
  ['nacht', 1, overview, false], ['daemmerung-nebel-bloom', 0.75, overview, true],
  ['bruecke', 0.75, bridge, true], ['becken', 1, [-10.5, 0, 10, 3.55], true],
  ['terrasse', 0.5, [-10, 0, -17, 3.5], false],
  ['bergtal', 0.25, [-10, 0, 0, 2.4], true, 'mountains'],
  ['seeufer', 0.75, [8, 0, -12, 2.1], true, 'lakes']
];

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  const result = { url, viewport, chrome: browser.version(), settings, warmupMs: 3000,
    sampleMs: 9000, tests: [], photos: [], warnings: [], errors: [] };
  try {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    page.on('pageerror', e => result.errors.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error') result.errors.push(m.text());
      if (m.type() === 'warning' && !result.warnings.includes(m.text())) result.warnings.push(m.text());
    });
    await page.addInitScript(prefs => localStorage.setItem('dreamcore_graphics_v1', JSON.stringify(prefs)), settings);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(() => window.__dreamScene, null, { timeout: 90000 });
    result.device = await page.evaluate(() => {
      const s = window.__dreamScene;
      s.setDreamerFollow(false);
      const gl = s.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return { renderer: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        dpr: s.renderer.getPixelRatio(), width: gl.drawingBufferWidth, height: gl.drawingBufferHeight };
    });
    console.log(result.device);
    async function prepare([name, mood, camera, effects, preset = 'river']) {
      return page.evaluate(({ name, mood, camera, effects, preset }) => {
        const s = window.__dreamScene;
        if (s.world.getPreset() !== preset) s.world.switchPreset(preset);
        s.world.setAtmosphere({ timeOfDay: mood, windStrength: 0.9 }, false);
        s.setGraphicsOption('extendedMist', effects);
        s.setBloomEnabled(effects);
        const [x, y, z, zoom] = camera;
        s.logicalCamPos.add(s.logicalTarget.clone().set(x, y, z).sub(s.logicalTarget));
        s.logicalTarget.set(x, y, z);
        s.camera.zoom = zoom;
        s.camera.updateProjectionMatrix();
        return { name, preset: s.world.getPreset(), camera, atmosphere: s.world.getData().atmosphere,
          buildings: s.world.getData().buildings.length, options: { ...s.graphicsOptions },
          bloom: s.bloomPass.enabled, mist: s.mistPass.enabled };
      }, { name, mood, camera, effects, preset });
    }
    for (const scene of scenes) {
      const info = await prepare(scene);
      await page.waitForTimeout(result.warmupMs);
      // Reale Animationsschleife. Keine Screenshots, synchronen Pixel-Reads oder Frame-Limits.
      const measurement = await page.evaluate(duration => new Promise(resolve => {
        const s = window.__dreamScene;
        const intervals = [], calls = [], triangles = [];
        function stats(values) {
          values.sort((a, b) => a - b);
          const at = p => +values[Math.ceil(p * values.length) - 1].toFixed(2);
          return { min: values[0], median: at(0.5), p95: at(0.95), max: at(1) };
        }
        requestAnimationFrame(start => {
          let last = start;
          function frame(now) {
            const statsNow = s.getRenderStats();
            intervals.push(now - last);
            calls.push(statsNow.calls);
            triangles.push(statsNow.triangles);
            last = now;
            if (now - start < duration) return requestAnimationFrame(frame);
            resolve({ elapsedMs: now - start, frames: intervals.length,
              fps: +(intervals.length * 1000 / (now - start)).toFixed(2),
              frameMs: stats(intervals), calls: stats(calls), triangles: stats(triangles),
              cameraPosition: s.logicalCamPos.toArray(), target: s.logicalTarget.toArray(), zoom: s.camera.zoom });
          }
          requestAnimationFrame(frame);
        });
      }), result.sampleMs);
      result.tests.push({ ...info, ...measurement });
      console.log(info.name, measurement.fps, measurement.frameMs, measurement.calls);
    }

    // Fixe Shaderzeit für die Vergleichsbilder, erst nach den Messungen.
    await page.evaluate(() => {
      const s = window.__dreamScene;
      cancelAnimationFrame(s.animFrameId);
      s.clock.stop();
      s.clock.autoStart = false;
      s.clock.elapsedTime = 6;
      s.cloudClock = 9;
    });
    for (const scene of photos) {
      const info = await prepare(scene);
      const image = await page.evaluate(() => {
        const s = window.__dreamScene;
        s.renderer.shadowMap.needsUpdate = true;
        s.animate();
        cancelAnimationFrame(s.animFrameId);
        return s.renderer.domElement.toDataURL('image/jpeg', 0.96);
      });
      fs.writeFileSync(path.join(out, info.name + '.jpg'), Buffer.from(image.split(',')[1], 'base64'));
      result.photos.push(info);
    }
    console.log('Bilder', result.photos.length, 'Fehler', result.errors.length, 'Warnungen', result.warnings.length);
    if (result.errors.length) process.exitCode = 1;
  } finally {
    fs.writeFileSync(path.join(out, 'messung.json'), JSON.stringify(result, null, 2) + '\n');
    await browser.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
