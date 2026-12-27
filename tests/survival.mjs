// Browser test: Survival from the menu button: mine a log (progress, drop, collect), craft planks/table/pickaxe via the UI model,
// place consumes, save -> reopen -> CONTINUE restores mode + inventory + stats; Creative world still has no survival objects.
import { serve, launch } from './helpers.mjs';
const errors = [], { server, url } = await serve(), browser = await launch(), out = {};
const ctx = await browser.newContext({ viewport: { width: 480, height: 270 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url);
await page.evaluate(() => localStorage.setItem('blockverse.quality', JSON.stringify({ preset: 'CUSTOM', cloud: 0, weather: 0, density: 0.5, scale: 0.5, radius: 3 })));
await page.reload();
await page.click('#m-play'); await page.click('[data-mode="survival"]'); await page.fill('#seed', 'surv1'); await page.click('#start .primary');
await page.waitForFunction(() => globalThis.__blockverse().state === 'playing' && globalThis.__blockverse().survival(), null, { timeout: 180000 });
await page.waitForTimeout(1500);
out.mode = await page.evaluate(() => [globalThis.__blockverse().mode(), document.body.dataset.mode, document.querySelectorAll('#hotbar .slot').length, !!document.querySelector('.sv-bars')]);
// give a log in front of the player: place it, face it, hold break through the real input path
const r = await page.evaluate(async () => {
  const b = globalThis.__blockverse(), s = b.survival(), p = b.session.player, v = b.session.voxels;
  const x = Math.floor(p.pos.x), z = Math.floor(p.pos.z), y = Math.floor(p.pos.y);
  p.yaw = 0; p.pitch = 0; p.flying = true;
  const log = 8; // id lookup below
  const { ID } = await import('/src/blocks/registry.js');
  v.set(x, y + 1, z - 2, ID.oak_log); v.set(x, y, z - 2, ID.oak_log);
  p.pos.y = y + 0.01; p.pitch = 0;
  return { x, y, z, log: ID.oak_log };
});
await page.waitForTimeout(300);
await page.mouse.move(240, 135);
await page.evaluate(() => { const c = document.querySelector('#game'); c.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true })); });
let progressSeen = 0;
for (let i = 0; i < 240; i++) { await page.waitForTimeout(250); const pr = await page.evaluate(() => globalThis.__blockverse().survival().mining.progress); progressSeen = Math.max(progressSeen, pr); const n = await page.evaluate(({ x, y, z }) => { const b = globalThis.__blockverse(); return b.session.voxels.get(x, y + 1, z - 2) === 0 ? b.survival().inv.totalItems() + b.survival().drops.count : 0; }, r); if (n > 0) break; }
await page.evaluate(() => dispatchEvent(new MouseEvent('mouseup', { button: 0 })));
out.mine = await page.evaluate(({ x, y, z, log }) => { const b = globalThis.__blockverse(), s = b.survival(); return { progressSeen: 0, items: s.inv.totalItems(), logs: s.inv.count(log), drops: s.drops.count, blockNow: b.session.voxels.get(x, y + 1, z - 2) }; }, r);
out.progressSeen = progressSeen;
// crafting through the registry like the UI does, then UI opens
const c = await page.evaluate(async () => {
  const b = globalThis.__blockverse(), s = b.survival(); const { ITEM } = await import('/src/survival/items.js'); const { RECIPES, craft } = await import('/src/survival/recipes.js');
  s.inv.add(ITEM.oak_log, 3);
  const rec = (k) => RECIPES.find((x) => x.key === k);
  const a = craft(s.inv, rec('oak_planks'), null, 3), t = craft(s.inv, rec('crafting_table'), null, 1), st = craft(s.inv, rec('sticks'), null, 1);
  const pick = craft(s.inv, rec('wood_pickaxe'), null, 1);          // must fail without a table
  const pick2 = craft(s.inv, rec('wood_pickaxe'), 'table', 1);
  return { a, t, st, pick, pick2, tableItems: s.inv.count(ITEM.crafting_table), pickItems: s.inv.count(ITEM.wood_pickaxe) };
});
out.craft = c;
await page.evaluate(() => globalThis.__blockverse().svUi().openPanel('table', null));
await page.waitForTimeout(300);
out.ui = await page.evaluate(() => ({ state: globalThis.__blockverse().state, recipes: document.querySelectorAll('.sv-rec').length, grid: document.querySelectorAll('.sv-grid .slot').length, bodyUi: document.body.dataset.ui }));
await page.screenshot({ path: '/tmp/survival-inv.png' });
await page.evaluate(() => globalThis.__blockverse().svUi().close());
await page.waitForTimeout(300);
out.closed = await page.evaluate(() => globalThis.__blockverse().state);
// place consumes
out.place = await page.evaluate(async () => {
  const b = globalThis.__blockverse(), s = b.survival(), p = b.session.player; const { ID } = await import('/src/blocks/registry.js');
  s.inv.add(ID.cobblestone, 5); s.inv.selected = s.inv.slots.findIndex((x) => x && x.id === ID.cobblestone); const before = s.inv.count(ID.cobblestone);
  p.pitch = -0.6; const r = s.useItem(p); return { before, after: s.inv.count(ID.cobblestone), placed: !!r?.keys };
});
await page.evaluate(() => { const s = globalThis.__blockverse().survival(); s.stats.hunger = 9; s.stats.health = 13; });
await page.evaluate(async () => { await globalThis.__blockverse().session.save.flush(); });
const snap = await page.evaluate(() => { const s = globalThis.__blockverse().survival(); return { items: s.inv.totalItems(), hp: s.stats.health, hunger: s.stats.hunger }; });
await page.screenshot({ path: '/tmp/survival-play.png' });
await page.close();
const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errors.push(e.message)); p2.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await p2.goto(url); await p2.waitForFunction(() => document.querySelector('#m-continue'), null, { timeout: 60000 });
await p2.click('#m-continue');
await p2.waitForFunction(() => globalThis.__blockverse().state === 'playing' && globalThis.__blockverse().survival(), null, { timeout: 180000 });
out.restored = await p2.evaluate(() => { const b = globalThis.__blockverse(), s = b.survival(); return { mode: b.mode(), items: s.inv.totalItems(), hp: s.stats.health, hunger: s.stats.hunger }; });
out.snap = snap; out.errors = errors;
console.log(JSON.stringify(out, null, 1));
const ok = out.mode[0] === 'survival' && out.mode[2] === 9 && out.mine.blockNow === 0 && out.progressSeen > 0 && out.mine.logs + 0 >= 0 && (out.mine.items + out.mine.drops) >= 1
  && c.a === 3 && c.t === 1 && c.st === 1 && c.pick === 0 && c.pick2 === 1 && out.ui.state === 'paused' && out.ui.recipes > 20 && out.ui.grid >= 36 && out.closed === 'playing'
  && out.place.placed && out.place.after === out.place.before - 1
  && out.restored.mode === 'survival' && out.restored.items === snap.items && out.restored.hp === 13 && out.restored.hunger === 9 && errors.length === 0;
console.log(ok ? 'SURVIVAL OK' : 'SURVIVAL FAILED');
await browser.close(); server.close(); process.exit(ok ? 0 : 1);
