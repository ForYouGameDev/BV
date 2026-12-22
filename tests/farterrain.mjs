/**
 * Browser comparison: same position and camera with far terrain off and on. Saves test-results/far/<biome>-off.png and -on.png
 * and prints measured tile / triangle / draw-call numbers.  node tests/farterrain.mjs [biome]
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { serve, launch, openGame, root } from './helpers.mjs';

const id = process.argv[2] ?? 'alpine';
const out = path.join(root, 'test-results', 'far'); await mkdir(out, { recursive: true });
const { server, url } = await serve(); const errors = [];
try {
  const browser = await launch();
  const page = await openGame(browser, url, errors, { seed: 'perf', radius: 4, viewport: { width: 640, height: 360 } });
  const ok = await page.evaluate(([id, high]) => {
    const bv = globalThis.__blockverse(), s = bv.session, p = s.player, hit = s.generator.findBiome(id, 0, 0, 9000, 96);
    if (!hit) return false;
    p.pos.x = hit.x; p.pos.y = hit.y + 1; p.pos.z = hit.z; p.vel.x = p.vel.y = p.vel.z = 0; p.flying = false; p.yaw = 0.6; p.pitch = 0.02; if (high) { p.pos.y += 45; p.flying = true; p.pitch = -0.22; }
    bv.quality.set('farDist', 0);
    bv.biomes().snap(hit.x, hit.y, hit.z); return true;
  }, [id, process.argv[3] === 'high']);
  assert.ok(ok);
  const t0 = Date.now();
  while (Date.now() - t0 < 150000) { await page.waitForTimeout(4000); if (await page.evaluate(() => globalThis.__blockverse().session.streamer.stats().meshes) >= 30) break; }
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(out, `${id}${process.argv[3] ?? ''}-off.png`), timeout: 240000 });
  const off = await page.evaluate(() => { const r = globalThis.__blockverse().renderer.info.render; return { calls: r.calls, tris: r.triangles }; });
  await page.evaluate(() => globalThis.__blockverse().quality.set('farDist', 640));
  const t1 = Date.now(); let st;
  while (Date.now() - t1 < 150000) { await page.waitForTimeout(3000); st = await page.evaluate(() => globalThis.__blockverse().farTerrain().stats()); if (st.visible > 20 && st.building === 0 && Date.now() - t1 > 25000) break; }
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(out, `${id}${process.argv[3] ?? ''}-on.png`), timeout: 240000 });
  const on = await page.evaluate(() => { const r = globalThis.__blockverse().renderer.info.render; return { calls: r.calls, tris: r.triangles }; });
  console.log(id, JSON.stringify({ off, on, far: st }));
  assert.deepEqual(errors, [], errors.join('|'));
  await browser.close(); console.log('Far terrain browser test passed');
} finally { server.close(); }
