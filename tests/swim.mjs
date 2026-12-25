/** Browser: swim to a real shore in the generated world and climb out; screenshot underwater. node tests/swim.mjs [seed] */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { serve, launch, openGame, root } from './helpers.mjs';
const out = path.join(root, 'test-results', 'swim'); await mkdir(out, { recursive: true });
const { server, url } = await serve(); const errors = [];
try {
  const browser = await launch();
  const page = await openGame(browser, url, errors, { seed: process.argv[2] ?? 'swimtest', radius: 3, viewport: { width: 640, height: 360 } });
  const found = await page.evaluate(() => {
    const s = globalThis.__blockverse().session, g = s.generator, SEA = 32;
    // find water next to land: a column with h<=SEA-2 whose neighbour 6 m further has h>SEA
    for (let r = 20; r < 3000; r += 24) for (let a = 0; a < 6.28; a += 0.2) {
      const x = Math.floor(Math.cos(a) * r), z = Math.floor(Math.sin(a) * r);
      if (g.column(x, z).h > SEA - 3) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let ok = false; for (let t = 3; t <= 10; t++) { const h = g.column(x + dx * t, z + dz * t).h; if (h > SEA) { ok = h <= SEA + 1 && !g.structuresNear?.(x + dx * t, z + dz * t, 12)?.length; var land = t; break; } if (h > SEA - 1) break; }
        if (ok) return { x, z, dx, dz, land, h: g.column(x, z).h };
      }
    }
    return null;
  });
  console.log('shore', JSON.stringify(found)); assert.ok(found, 'no shore found');
  await page.evaluate((f) => {
    const p = globalThis.__blockverse().session.player; p.flying = false;
    p.pos.x = f.x + 0.5; p.pos.z = f.z + 0.5; p.pos.y = 34; p.vel.x = p.vel.y = p.vel.z = 0;
    p.yaw = Math.atan2(-f.dx, -f.dz); p.pitch = 0;
  }, found);
  await page.waitForFunction(() => { const p = globalThis.__blockverse().session.player; return p.swim?.swimming; }, null, { timeout: 90000 });
  const st = () => page.evaluate(() => { const p = globalThis.__blockverse().session.player; return { x: +p.pos.x.toFixed(2), y: +p.pos.y.toFixed(2), z: +p.pos.z.toFixed(2), state: p.swim?.state, onGround: p.onGround }; });
  console.log('after fall', JSON.stringify(await st()));
  await page.evaluate(() => { const p = globalThis.__blockverse().session.player; p.pitch = -0.5; });
  await page.keyboard.down('Shift'); await page.waitForTimeout(100); await page.keyboard.up('Shift');
  await page.keyboard.down('KeyC'); await page.waitForTimeout(2500); await page.keyboard.up('KeyC');
  await page.waitForTimeout(300);
  console.log('diving', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(out, 'underwater.png'), timeout: 240000 });
  await page.evaluate(() => { const p = globalThis.__blockverse().session.player; p.pitch = 0; });
  await page.keyboard.down('KeyW');
  let last; for (let i = 0; i < 120; i++) { await page.waitForTimeout(1500); last = await st(); if (last.state === 'LAND' && last.onGround) break; }
  await page.keyboard.up('KeyW');
  console.log('final', JSON.stringify(last));
  await page.screenshot({ path: path.join(out, 'shore.png'), timeout: 240000 });
  assert.ok(['LAND', 'LAND_RECOVERY'].includes(last.state) && last.onGround, 'player is back on land');
  console.log('errors:', errors); assert.equal(errors.length, 0);
  await browser.close(); console.log('swim browser test OK');
} finally { server.close(); }
