// Browser test (Creative): Building Mode panel: 20x5 wall in one operation, undo/redo, hollow box + gable roof, copy/rotate/paste,
// preview instancing, draw calls, save -> reopen -> CONTINUE keeps the built structure.
import { serve, launch } from './helpers.mjs';
const errors = [], { server, url } = await serve(), browser = await launch(), out = {};
const ctx = await browser.newContext({ viewport: { width: 480, height: 270 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url);
await page.evaluate(() => localStorage.setItem('blockverse.quality', JSON.stringify({ preset: 'CUSTOM', cloud: 0, weather: 0, density: 0.5, scale: 0.5, radius: 3 })));
await page.reload();
await page.click('#m-play'); await page.fill('#seed', 'build1'); await page.click('#start .primary');
await page.waitForFunction(() => globalThis.__blockverse().state === 'playing' && globalThis.__blockverse().buildUi(), null, { timeout: 500000 });
await page.waitForTimeout(3000);
out.mode = await page.evaluate(() => [globalThis.__blockverse().mode(), document.body.dataset.uiBuild, !!document.querySelector('.bd-btn') && getComputedStyle(document.querySelector('.bd-btn')).display]);
const r = await page.evaluate(async () => {
  const b = globalThis.__blockverse(), p = b.session.player, v = b.session.voxels, ui = b.buildUi(), ed = b.editor(); const { ID } = await import('/src/blocks/registry.js');
  const x = Math.floor(p.pos.x), y = Math.floor(p.pos.y), z = Math.floor(p.pos.z);
  p.flying = true; p.yaw = 0; p.pos.y = y + 6;
  window.__o = { x, y, z };
  ui.open(); const st = ui.state;
  st.tool = 'wall'; st.W = 20; st.H = 5; st.anchor = [x - 10, y + 1, z - 6]; st.lockFacing = 'n'; // wall runs +x from anchor
  const cells = (await import('/src/build/shapes.js')).generate('wall', { anchor: st.anchor, facing: 'n', W: 20, H: 5 });
  const free = cells.filter(([cx, cy, cz]) => v.get(cx, cy, cz) === ID.air).length;
  return { free, total: cells.length, hotbar: b.session.voxels && true };
});
out.setup = r;
await page.waitForTimeout(2500);
out.plan = await page.evaluate(() => { const ui = globalThis.__blockverse().buildUi(); return { info: document.querySelector('.bd-info')?.textContent, previewCount: null }; });
const wall = await page.evaluate(async () => {
  const b = globalThis.__blockverse(), ui = b.buildUi(), v = b.session.voxels; const o = window.__o;
  const t0 = performance.now(); ui.doBuild(); const dt = performance.now() - t0;
  let n = 0; for (let h = 0; h < 5; h++) for (let w = 0; w < 20; w++) if (v.get(o.x - 10 + w, o.y + 1 + h, o.z - 6) !== 0) n++;
  return { ms: Math.round(dt), solid: n, undoable: b.editor().canUndo() };
});
out.wall = wall;
await page.waitForTimeout(3000);
out.undo = await page.evaluate(() => { const b = globalThis.__blockverse(), v = b.session.voxels, o = window.__o, ed = b.editor(); const placedBefore = v.get(o.x - 10, o.y + 1, o.z - 6); const u = ed.undo(); const after = v.get(o.x - 10, o.y + 1, o.z - 6); const rd = ed.redo(); return { placedBefore, after, undo: u.ok, redo: rd.ok, back: v.get(o.x - 10, o.y + 1, o.z - 6) }; });
// hollow box + gable roof
out.house = await page.evaluate(async () => {
  const b = globalThis.__blockverse(), v = b.session.voxels, ed = b.editor(), o = window.__o; const { ID } = await import('/src/blocks/registry.js'); const S = await import('/src/build/shapes.js');
  const a = [o.x - 3, o.y + 1, o.z + 6];
  const walls = S.generate('hollow', { anchor: a, facing: 'n', W: 8, H: 5, L: 7 }).map(([x, y, z]) => [x, y, z, ID.bricks]);
  const roof = S.generate('gable', { anchor: [a[0], a[1] + 5, a[2]], facing: 'n', W: 8, L: 7, overhang: 0 }).map(([x, y, z]) => [x, y, z, ID.oak_planks]);
  const r1 = ed.apply(walls), r2 = ed.apply(roof); const door = ed.apply([[a[0] + 3, a[1], a[2], 132], [a[0] + 3, a[1] + 1, a[2], 140]], { replace: true });
  return { walls: r1.placed, roof: r2.placed, door: door.ok, doorId: v.get(a[0] + 3, a[1], a[2]), a };
});
await page.waitForTimeout(4000);
// copy / rotate / paste
out.clip = await page.evaluate(async () => {
  const b = globalThis.__blockverse(), ui = b.buildUi(), v = b.session.voxels, ed = b.editor(), o = window.__o; const C = await import('/src/build/clipboard.js');
  const a = [o.x - 3, o.y + 1, o.z + 6]; const reg = C.regionOf([a[0], a[1], a[2] - 6], [a[0] + 7, a[1] + 8, a[2]]);
  const st = ui.state; st.selA = reg.min; st.selB = reg.max; ui.doCopy(); const n = C.clipCount(st.clip);
  st.clip = C.rotateClip(st.clip, 1);
  const res = ed.apply(C.pasteCells(st.clip, [o.x + 14, o.y + 1, o.z + 6]));
  return { copied: n, pasted: res.placed, size: st.clip.size };
});
await page.waitForTimeout(4000);
out.stats = await page.evaluate(() => ({ debug: document.querySelector('#debug').textContent.slice(0, 200), hist: globalThis.__blockverse().editor().historySize() }));
await page.screenshot({ path: '/tmp/build.png', timeout: 240000 });
await page.evaluate(async () => { await globalThis.__blockverse().session.save.flush(); });
const o = await page.evaluate(() => window.__o); await page.close();
const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errors.push(e.message)); p2.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await p2.goto(url); await p2.waitForFunction(() => document.querySelector('#m-continue'), null, { timeout: 60000 }); await p2.click('#m-continue');
await p2.waitForFunction(() => globalThis.__blockverse().state === 'playing', null, { timeout: 500000 }); await p2.waitForTimeout(4000);
out.reload = await p2.evaluate((o) => { const v = globalThis.__blockverse().session.voxels; let wall = 0; for (let h = 0; h < 5; h++) for (let w = 0; w < 20; w++) if (v.get(o.x - 10 + w, o.y + 1 + h, o.z - 6) !== 0) wall++; return { wall, door: v.get(o.x, o.y + 1, o.z + 6), pasted: v.get(o.x + 14, o.y + 1, o.z + 6) }; }, o);
out.errors = errors;
console.log(JSON.stringify(out, null, 1));
const ok = out.wall.solid === 100 && out.undo.placedBefore !== 0 && out.undo.after === 0 && out.undo.undo && out.undo.redo && out.undo.back !== 0
  && out.house.walls > 100 && out.house.roof > 20 && out.house.door && out.clip.copied > 100 && out.clip.pasted > 100 && out.reload.wall === 100 && out.reload.pasted !== 0 && errors.length === 0;
console.log(ok ? 'BUILD OK' : 'BUILD FAILED');
await browser.close(); server.close(); process.exit(ok ? 0 : 1);
