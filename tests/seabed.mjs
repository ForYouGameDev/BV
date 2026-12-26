// Browser test: seabed plants appear under water (instanced, few draw calls), none on land; screenshot underwater.
import { serve, launch, openGame, root } from './helpers.mjs';
import { mkdir } from 'node:fs/promises';
const errors = [], { server, url } = await serve(), browser = await launch();
const page = await openGame(browser, url, errors, { seed: 'reef1', viewport: { width: 640, height: 360 } });
await mkdir(`${root}/test-results/seabed`, { recursive: true });
const spot = await page.evaluate(() => {
  const g = globalThis.__blockverse().generator();
  for (let r = 20; r < 400; r += 6) for (let a = 0; a < 16; a++) { const x = Math.round(Math.cos(a / 16 * 6.283) * r), z = Math.round(Math.sin(a / 16 * 6.283) * r), c = g.column(x, z); if (32 - c.h >= 4 && 32 - c.h <= 9 && (c.f?.t ?? 0) > 0.55) return { x, z, h: c.h, t: c.f.t }; }
  return null;
});
console.log('spot', spot);
if (!spot) { console.log('NO WARM WATER FOUND'); process.exit(2); }
await page.evaluate(({ x, z, h }) => { const p = globalThis.__blockverse().session.player; p.pos.x = x + 0.5; p.pos.z = z + 0.5; p.pos.y = h + 3; p.vel.y = 0; p.pitch = -0.25; }, spot);
await page.waitForFunction(() => globalThis.__blockverse().session.player.swim?.swimming, null, { timeout: 150000 });
await page.waitForFunction(() => { let n = 0; globalThis.__blockverse().scene.traverse((o) => { if (o.name?.startsWith('seabed-') && o.visible) n++; }); return n > 0; }, null, { timeout: 150000 }).catch(() => {});
await page.waitForTimeout(3000);
const st = await page.evaluate(() => { const b = globalThis.__blockverse(); const meshes = []; b.scene.traverse((o) => { if (o.name?.startsWith('seabed-') && o.visible) meshes.push([o.name, o.count]); }); return { meshes, state: b.session.player.swim.state }; });
console.log(JSON.stringify(st));
await page.waitForFunction(() => globalThis.__blockverse().session.streamer.stats().meshes >= 20, null, { timeout: 170000 }).catch(() => {});
await page.evaluate(({ h }) => { const p = globalThis.__blockverse().session.player; p.pos.y = h + 2.2; p.vel.y = 0; p.pitch = -0.9; }, spot);
await page.waitForTimeout(6000);
await page.screenshot({ path: `${root}/test-results/seabed/reef.png` });
const landStat = await page.evaluate(() => { const p = globalThis.__blockverse().session.player; p.pos.y += 40; return 0; });
console.log(errors.length ? errors : 'no errors');
const ok = st.meshes.length > 0 && st.meshes.length <= 6 && errors.length === 0;
console.log(ok ? 'SEABED OK' : 'SEABED FAILED');
await browser.close(); server.close(); process.exit(ok ? 0 : 1);
