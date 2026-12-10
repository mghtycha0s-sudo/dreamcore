import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const captures = resolve(root, 'captures');
const [playwrightUrl, chromiumPath] = process.argv.slice(2);
if (!playwrightUrl || !chromiumPath) {
  throw new Error('Aufruf: node godot/tools/capture.mjs <file-URL zu playwright-core/index.mjs> <Chromium-EXE>');
}
const { chromium } = await import(playwrightUrl);
const browser = await chromium.launch({ executablePath: chromiumPath, args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('pageerror', error => console.error(error));
  await page.goto('http://127.0.0.1:5178/godot/tools/reference.html?tools');
  await page.waitForFunction(() => window.dreamcore);
  if (!process.argv.includes('--captures-only')) await exportAssets(page);
  if (!process.argv.includes('--assets-only')) await takePictures(page);
} finally {
  await browser.close();
}

async function exportAssets(page) {
  const data = await page.evaluate(async () => {
    const { district, registry, camera, validateDistrict, exportModels, exportRelief } = window.dreamcore;
    validateDistrict();
    const models = await exportModels();
    const encoded = new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(new Blob([models]));
    });
    return { district, registry, camera, relief: exportRelief(), models: await encoded };
  });
  await mkdir(resolve(root, 'data'), { recursive: true });
  await writeFile(resolve(root, 'data/district.json'), JSON.stringify(data.district) + '\n');
  await writeFile(resolve(root, 'data/registry.json'), JSON.stringify(data.registry, null, 2) + '\n');
  await writeFile(resolve(root, 'data/camera.json'), JSON.stringify(data.camera, null, 2) + '\n');
  await writeFile(resolve(root, 'data/relief.json'), JSON.stringify(data.relief) + '\n');
  await writeFile(resolve(root, 'data/models.glb'), Buffer.from(data.models, 'base64'));
}

async function takePictures(page) {
  await mkdir(captures, { recursive: true });
  for (const [label, mood, yaw] of [
    ['morgen', 0], ['gold', 0.5], ['nacht', 1], ['wasser', 0.5, Math.PI / 3]
  ]) {
    for (const reduced of [false, true]) {
      await page.evaluate(({ mood, reduced, yaw }) => window.dreamcore.setLook(mood, reduced, yaw), { mood, reduced, yaw });
      await page.waitForTimeout(1250);
      await page.screenshot({ path: resolve(captures, `three-${label}${reduced ? '-reduziert' : ''}.png`) });
    }
  }
}
