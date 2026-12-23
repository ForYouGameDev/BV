/** Browser check of the cinematic menu: screenshots menu, characters panel, then Play -> game and 3rd person. node tests/menu.mjs [portrait] */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { serve, launch, root } from './helpers.mjs';
const portrait = process.argv[2] === 'portrait';
const out = path.join(root, 'test-results', 'menu'); await mkdir(out, { recursive: true });
const { server, url } = await serve(); const errors = [];
try {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: portrait ? { width: 360, height: 720 } : { width: 800, height: 450 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url);
  await page.evaluate(() => localStorage.setItem('blockverse.quality', JSON.stringify({ preset: 'CUSTOM', cloud: 0, weather: 0, density: 0.5, scale: 0.6, radius: 4, shadows: 0 })));
  await page.reload();
  await page.click('#intro').catch(() => {});
  const t0 = Date.now();
  await page.waitForFunction(() => globalThis.__blockverse().menuScene()?.ready === true, null, { timeout: 170000 }).catch(() => {});
  console.log('menu ready after', Math.round((Date.now() - t0) / 1000), 's');
  const info = await page.evaluate(() => { const b = globalThis.__blockverse(), m = b.menuScene(); return m ? { spot: m.spot, stats: m.stats(), scene: document.body.classList.contains('scene-on'), calls: b.renderer.info.render.calls, tris: b.renderer.info.render.triangles } : null; });
  console.log(JSON.stringify(info));
  await page.waitForTimeout(6000);
  await page.screenshot({ path: path.join(out, `${portrait ? 'p-' : ''}menu.png`), timeout: 240000 });
  await page.click('[data-go=chars]'); await page.click('[data-char=female]'); await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, `${portrait ? 'p-' : ''}chars.png`), timeout: 240000 });
  console.log('errors:', errors);
  await browser.close();
} finally { server.close(); }
