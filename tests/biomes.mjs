/**
 * Browser test: teleports into each of the 20 biomes, lets the real streamer build the chunks, renders,
 * saves a screenshot per biome to test-results/biomes/ and checks for page errors.
 *   node tests/biomes.mjs [id ...]      (no ids = all biomes)
 * Software rendering is slow, so the test drives streamer.update itself instead of waiting for frames.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { serve, launch, openGame, root } from './helpers.mjs';

const only = process.argv.slice(2);
const out = path.join(root, 'test-results', 'biomes');
await mkdir(out, { recursive: true });
const { server, url } = await serve();
const errors = [];
const ids = ['cherry', 'alpine', 'flower', 'volcanic', 'mushroom', 'rainforest', 'autumn', 'glacier', 'crystal', 'savanna', 'desert', 'persian', 'mystic', 'highlands', 'swamp', 'meadow', 'canyon', 'coastal', 'sky', 'dragon'];
try {
  const results = [];
  for (const id of ids) {
    if (only.length && !only.includes(id)) continue;
    // A fresh browser per biome: software rendering keeps a lot of memory and would otherwise pile up.
    const browser = await launch();
    const page = await openGame(browser, url, errors, { seed: 'perf', radius: 3, viewport: { width: 400, height: 225 } });
    const r = await page.evaluate(async (id) => {
      const bv = globalThis.__blockverse(), s = bv.session, g = s.generator, p = s.player;
      const hit = g.findBiome(id, 0, 0, 3000, 48);
      if (!hit) return { id, found: false };
      p.pos.x = hit.x; p.pos.y = hit.y + 1; p.pos.z = hit.z; p.vel.x = p.vel.y = p.vel.z = 0; p.flying = false;
      p.yaw = 0.6; p.pitch = id === 'sky' ? -0.1 : -0.12;
      bv.biomes().snap(hit.x, hit.y, hit.z);
      return { id, found: true };
    }, id);
    if (r.found) {
      const t0 = Date.now();
      while (Date.now() - t0 < 150000) {
        await page.waitForTimeout(5000);
        const m = await page.evaluate(() => globalThis.__blockverse().session.streamer.stats().meshes);
        if (m >= 14) break;
      }
      Object.assign(r, await page.evaluate(() => { const bv = globalThis.__blockverse(), p = bv.session.player; bv.biomes().update(0.3, p, { night: 0 }); return { name: bv.biomes().current.name, meshes: bv.session.streamer.stats().meshes, pos: [p.pos.x | 0, p.pos.y | 0, p.pos.z | 0] }; }));
      r.ms = Date.now() - t0;
    }
    if (r.found) { await page.waitForTimeout(1500); try { await page.screenshot({ path: path.join(out, `${id}.png`), timeout: 240000 }); } catch (e) { console.log(`  (no screenshot for ${id}: ${e.message.split('\n')[0]})`); } }
    await browser.close();
    results.push(r);
    console.log(r.found ? `ok  ${id.padEnd(10)} ${r.name.padEnd(24)} ${r.meshes} meshes ${r.ms} ms at ${r.pos}` : `MISSING ${id}`);
  }
  assert.ok(results.every((r) => r.found), 'every biome must be found');
  assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
  console.log('Biome browser test passed');
} finally { server.close(); }
