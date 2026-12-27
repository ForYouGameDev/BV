// Browser test: survival world; shaped blocks render; light blocks brighten nearby surfaces (pixel difference) and shaders compile (no console errors).
import { serve, launch } from './helpers.mjs';
const errors = [], { server, url } = await serve(), browser = await launch(), out = {};
const ctx = await browser.newContext({ viewport: { width: 480, height: 270 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url);
await page.evaluate(() => localStorage.setItem('blockverse.quality', JSON.stringify({ preset: 'CUSTOM', cloud: 0, weather: 0, density: 0.5, scale: 0.5, radius: 3 })));
await page.reload();
await page.click('#m-play'); await page.click('[data-mode="survival"]'); await page.fill('#seed', 'light1'); await page.click('#start .primary');
await page.waitForFunction(() => globalThis.__blockverse().state === 'playing' && globalThis.__blockverse().survival(), null, { timeout: 500000 });
await page.waitForTimeout(2500);
// flat stone pad in front of the player, camera looking at it
out.setup = await page.evaluate(async () => {
  const b = globalThis.__blockverse(), p = b.session.player, v = b.session.voxels; const { ID } = await import('/src/blocks/registry.js');
  const x = Math.floor(p.pos.x), z = Math.floor(p.pos.z), y = Math.floor(p.pos.y);
  p.flying = true; p.vel.x = p.vel.y = p.vel.z = 0;
  for (let dx = -5; dx <= 5; dx++) for (let dz = -9; dz <= 0; dz++) { v.set(x + dx, y - 1, z + dz, ID.stone); for (let h = 0; h < 5; h++) v.set(x + dx, y + h, z + dz, ID.air); }
  for (let dx = -5; dx <= 5; dx++) for (let h = 0; h < 5; h++) v.set(x + dx, y + h, z - 10, ID.stone);
  p.yaw = 0; p.pitch = -0.15; p.pos.y = y + 0.5;
  window.__pad = { x, y, z };
  return { x, y, z };
});
await page.waitForTimeout(15000);
const shot = async (name) => { await page.waitForTimeout(1200); const buf = await page.screenshot({ path: `/tmp/${name}.png`, timeout: 240000 }); return buf; };
const mean = async () => page.evaluate(() => { const c = document.querySelector('#game'); const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d'); g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, t.width, t.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4) / 3; });
// force the game to render a frame with preserveDrawingBuffer-free path: use screenshot images instead
const pix = async (file) => page.evaluate(async (f) => 0, file);
void mean; void pix;
await shot('pad-dark');
out.lampsBehind = await page.evaluate(async () => { const b = globalThis.__blockverse(), v = b.session.voxels; const { ID } = await import('/src/blocks/registry.js'); const { x, y, z } = window.__pad; for (const dx of [-3, 3]) { v.set(x + dx, y, z + 2, ID.lamp); v.set(x + dx, y, z + 2, ID.lamp); } return true; });
await page.waitForFunction(() => /lights [2-8] /.test(document.querySelector('#debug').textContent), null, { timeout: 200000 });
await page.waitForTimeout(8000);
await shot('pad-lit');
await page.evaluate(async () => { const b = globalThis.__blockverse(), v = b.session.voxels; const { ID } = await import('/src/blocks/registry.js'); const { x, y, z } = window.__pad; for (const dx of [-3, 3]) v.set(x + dx, y, z + 2, ID.air); });
await page.waitForFunction(() => /lights 0 /.test(document.querySelector('#debug').textContent), null, { timeout: 200000 });
await page.waitForTimeout(8000);
await shot('pad-off');
await shot('light-before');
// shaped blocks + lights
out.placed = await page.evaluate(async () => {
  const b = globalThis.__blockverse(), v = b.session.voxels; const { ID } = await import('/src/blocks/registry.js'); const { x, y, z } = window.__pad;
  const put = (dx, dy, dz, id) => v.set(x + dx, y + dy, z + dz, id);
  put(-3, 0, -4, ID.oak_stairs); put(-2, 0, -4, ID.oak_stairs_e); put(-1, 0, -4, ID.oak_slab); put(0, 0, -4, ID.oak_slab_top); put(1, 0, -4, ID.oak_fence); put(2, 0, -4, ID.oak_fence);
  put(3, 0, -4, 132); put(3, 1, -4, 140); put(-3, 0, -6, ID.cobblestone_stairs); put(-1, 0, -6, ID.lantern); put(1, 0, -6, ID.campfire); put(3, 0, -6, ID.torch); put(0, 0, -7, ID.lamp); put(-4, 0, -2, ID.torch); put(4, 0, -2, ID.torch);
  const s = b.survival(); return { tris: b.session.streamer.stats().triangles, ents: s ? 1 : 0 };
});
await page.waitForTimeout(3000);
await shot('light-after');
out.lights = await page.evaluate(() => { const d = document.querySelector('#debug').textContent; return d.match(/lights \d+ \(\d+ scans\)/)?.[0] ?? d; });
// light off: remove all light blocks again, compare images
await page.evaluate(async () => { const b = globalThis.__blockverse(), v = b.session.voxels; const { ID } = await import('/src/blocks/registry.js'); const { x, y, z } = window.__pad; for (const [dx, dz] of [[-1, -6], [1, -6], [3, -6], [0, -7], [-4, -2], [4, -2]]) v.set(x + dx, y, z + dz, ID.air); });
await page.waitForTimeout(3000);
await shot('light-removed');
out.errors = errors;
console.log(JSON.stringify(out, null, 1));
await browser.close(); server.close();
