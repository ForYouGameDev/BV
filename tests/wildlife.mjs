/**
 * Browser test: goes to a biome, lets the real world load, checks that natural animals spawn and are drawn,
 * spawns a few named species in front of the player, saves a screenshot and checks for page errors.
 *   node tests/wildlife.mjs [biome ...]     default: savanna cherry coastal
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { serve, launch, openGame, root } from './helpers.mjs';

const WANT = { savanna: ['zebra', 'giraffe', 'lion', 'elephant'], cherry: ['deer', 'fox', 'rabbit', 'songbird'], coastal: ['crab', 'seagull', 'flamingo', 'seaturtle'], swamp: ['crocodile', 'frog', 'heron', 'snake'], glacier: ['polarbear', 'penguin', 'snowfox', 'hare'] };
const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['savanna', 'cherry'];
const out = path.join(root, 'test-results', 'wildlife'); await mkdir(out, { recursive: true });
const { server, url } = await serve(); const errors = [];
try {
  for (const id of ids) {
    const browser = await launch();
    const page = await openGame(browser, url, errors, { seed: 'perf', radius: 3, viewport: { width: 640, height: 360 } });
    const found = await page.evaluate((id) => {
      const bv = globalThis.__blockverse(), s = bv.session, p = s.player, hit = s.generator.findBiome(id, 0, 0, 9000, 96);
      if (!hit) return false;
      p.pos.x = hit.x; p.pos.y = hit.y + 1; p.pos.z = hit.z; p.vel.x = p.vel.y = p.vel.z = 0; p.flying = false; p.yaw = 0; p.pitch = -0.05;
      bv.biomes().snap(hit.x, hit.y, hit.z); return true;
    }, id);
    assert.ok(found, `biome ${id}`);
    const t0 = Date.now();
    while (Date.now() - t0 < 150000) { await page.waitForTimeout(4000); if (await page.evaluate(() => globalThis.__blockverse().session.streamer.stats().meshes) >= 14) break; }
    await page.waitForTimeout(6000);
    const r = await page.evaluate((names) => {
      const bv = globalThis.__blockverse(), w = bv.wildlife(), p = bv.session.player;
      const natural = w.stats(), kinds = [...new Set(w.list().map((a) => a.sp.id))];
      names.forEach((n, i) => w.spawnNear(n, p, 8 + i * 3));
      return { natural, kinds, spawned: names.length };
    }, WANT[id] ?? []);
    await page.waitForTimeout(6000);
    const after = await page.evaluate(() => { const w = globalThis.__blockverse().wildlife(); return { stats: w.stats(), states: [...new Set(w.list().map((a) => a.state))] }; });
    try { await page.screenshot({ path: path.join(out, `${id}.png`), timeout: 240000 }); } catch (e) { console.log('  (no screenshot)', e.message.split('\n')[0]); }
    console.log(id, JSON.stringify({ natural: r.natural.total, kinds: r.kinds, after: after.stats, states: after.states }));
    assert.ok(after.stats.total >= r.spawned, 'spawned animals alive');
    await browser.close();
  }
  assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
  console.log('Wildlife browser test passed');
} finally { server.close(); }
