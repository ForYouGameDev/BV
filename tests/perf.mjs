/**
 * Browser test for the performance update, on real Three.js with software rendering.
 * Checks: workers, seed consistency, greedy meshing picture, edits, saves across a reload,
 * overlay, adaptive quality, context loss, dragon LOD and chunk memory over repeated loading.
 */
import { serve, launch, openGame } from './helpers.mjs';
import { createGenerator } from '../src/terrain/generator.js';

const { server, url } = await serve();
const browser = await launch();
const errors = [];
let failed = 0;
const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); if (!cond) failed++; };
const run = (page, fn, arg) => page.evaluate(fn, arg);
/**
 * Waits until the streamer is idle. The software renderer in this sandbox manages one frame every
 * few seconds, so the page calls streamer.update() itself every 30 ms (what a real 30 FPS device
 * would do); that exercises the same loading code without waiting for slow drawing.
 */
const settle = (page, ms = 240000) => page.evaluate(async (limit) => {
  const b = globalThis.__blockverse(), { streamer, player } = b.session, t0 = performance.now();
  for (;;) {
    streamer.update(player.pos.x, player.pos.z, 0.03);
    const s = streamer.stats();
    if (s.pending === 0 && s.queued === 0 && s.backlog === 0 && s.meshes >= 9) return s;
    if (performance.now() - t0 > limit) throw new Error(`streamer did not settle: ${JSON.stringify(s)}`);
    await new Promise((r) => setTimeout(r, 30));
  }
}, ms);

try {
  const page = await openGame(browser, url, errors, { seed: 'perf', radius: 2 });
  await run(page, () => { const b = globalThis.__blockverse(); b.env.clock.running = false; b.env.setTime(10); const p = b.session.player; p.flying = true; });
  await settle(page);

  // 1. Workers
  const w = await run(page, () => globalThis.__blockverse().session.streamer.stats().workers);
  ok('terrain and meshes are built by web workers', !w.fallback && w.jobs > 10 && w.restarts === 0, JSON.stringify(w));

  // 2. Same seed, same terrain: the worker's chunk equals a chunk generated here in Node.
  const fnv = (a) => { let h = 2166136261; for (const v of a) { h ^= v; h = Math.imul(h, 16777619) >>> 0; } return h; };
  const remote = await run(page, () => { const b = globalThis.__blockverse(), p = b.session.player, cx = Math.floor(p.pos.x / 16), cz = Math.floor(p.pos.z / 16); const d = b.session.voxels.chunks.get(`${cx},${cz}`); let h = 2166136261; for (const v of d) { h ^= v; h = Math.imul(h, 16777619) >>> 0; } return { h, cx, cz }; });
  const local = fnv(createGenerator('perf').generateChunk(remote.cx, remote.cz));
  ok('seed consistency: worker terrain equals main-thread terrain', local === remote.h, `${local} vs ${remote.h}`);

  // 3. Greedy meshing draws the same picture as one quad per face; fewer triangles.
  // Pictures are kept and compared inside the page (sending them to Node would be slow and heavy).
  const shot = (label) => run(page, (label) => {
    const b = globalThis.__blockverse(), p = b.session.player, hidden = [];
    b.scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine) && (!o.geometry.attributes.tile || o.material.transparent) && o.visible) { o.visible = false; hidden.push(o); } });
    const bg = b.scene.background; b.scene.background = null; b.renderer.setClearColor(0x778899, 1);
    p.pitch = -0.25; p.yaw = 0.6; b.camera.position.set(p.pos.x, p.pos.y + p.eye, p.pos.z); b.camera.rotation.set(-0.25, 0.6, 0); b.camera.updateMatrixWorld();
    b.renderer.render(b.scene, b.camera);
    const gl = b.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, buf = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    hidden.forEach((o) => { o.visible = true; }); b.scene.background = bg;
    (window.__shots ??= {})[label] = buf;
    return { n: w * h, tris: b.renderer.info.render.triangles };
  }, label);
  const diffPages = (a, b) => run(page, ([a, b]) => { const x = window.__shots[a], y = window.__shots[b]; let n = 0; for (let i = 0; i < x.length; i += 4) if (Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2])) > 8) n++; return n; }, [a, b]);
  const g = await shot('greedy');
  await run(page, () => globalThis.__blockverse().session.streamer.configure({ greedy: false })); await settle(page);
  const sPlain = await shot('plain');
  await run(page, () => globalThis.__blockverse().session.streamer.configure({ greedy: true, cullByFog: false })); await settle(page);
  const nc = await shot('nocull');
  await run(page, () => globalThis.__blockverse().session.streamer.configure({ cullByFog: true }));
  const d1 = await diffPages('greedy', 'plain'), d2 = await diffPages('greedy', 'nocull');
  // Locally (SwiftShader) only ~2 px differ; other GL stacks (CI) differ at texel borders of nearest-sampled merged quads by ~1%.
  // A wrong tile / wrong shading would change far more than 3% of the picture.
  ok('greedy picture equals per-face picture', d1 <= g.n * 0.03, `${d1} of ${g.n} pixels differ by more than 8/255`);
  ok('greedy meshing draws fewer triangles', g.tris < sPlain.tris * 0.95, `${g.tris} vs ${sPlain.tris}`);
  ok('fog culling does not change the picture', d2 <= g.n * 0.002, `${d2} pixels; triangles ${g.tris} vs ${nc.tris} without culling`);

  // 4. Editing: the edited chunk is rebuilt at once, neighbours follow from workers.
  const edit = await run(page, async () => {
    const b = globalThis.__blockverse(), { voxels, streamer, player } = b.session;
    const before = streamer.stats();
    const bx = Math.floor(player.pos.x / 16) * 16, bz = Math.floor(player.pos.z / 16) * 16;
    const x = bx + 15, z = bz + 3; let y = 90; while (y > 0 && voxels.get(x, y, z) === 0) y--;
    const keys = voxels.set(x, y, z, 0); streamer.markDirty(keys);
    streamer.update(player.pos.x, player.pos.z);
    const after = streamer.stats();
    return { keys, sync: after.syncBuilds - before.syncBuilds, border: keys.length };
  });
  ok('block edit rebuilds the chunk immediately and its neighbour', edit.sync === 1 && edit.border === 2, JSON.stringify(edit));
  await settle(page);

  // 5. Save: change blocks, flush, reload the page, start the same world: the change and position are back.
  const saved = await run(page, async () => {
    const b = globalThis.__blockverse(), { voxels, player, save } = b.session;
    const x = Math.floor(player.pos.x / 16) * 16 + 5, z = Math.floor(player.pos.z / 16) * 16 + 5; let y = 90; while (y > 0 && voxels.get(x, y, z) === 0) y--;
    voxels.set(x, y + 1, z, 12); voxels.set(x + 1, y + 1, z, 12);
    player.pos.x += 3; player.pos.z += 2;
    save.touch(); await save.flush();
    window.__marker = { x, y: y + 1, z, px: player.pos.x, pz: player.pos.z };
    return { marker: window.__marker, stats: save.stats() };
  });
  ok('save wrote to IndexedDB', saved.stats.savedChunks >= 1 && !saved.stats.failed, JSON.stringify(saved.stats));
  await page.reload();
  await page.click('#m-play');
  await page.fill('#seed', 'perf');
  await page.click('#start .primary');
  await page.waitForFunction(() => globalThis.__blockverse().state === 'playing', null, { timeout: 150000 });
  const back = await run(page, (m) => { const b = globalThis.__blockverse(); return { id: b.session.voxels.get(m.x, m.y, m.z), id2: b.session.voxels.get(m.x + 1, m.y, m.z), px: b.session.player.pos.x, pz: b.session.player.pos.z }; }, saved.marker);
  ok('built blocks are still there after reloading', back.id === 12 && back.id2 === 12, JSON.stringify(back));
  ok('player position is restored', Math.abs(back.px - saved.marker.px) < 3 && Math.abs(back.pz - saved.marker.pz) < 3, `${back.px.toFixed(1)},${back.pz.toFixed(1)} vs ${saved.marker.px.toFixed(1)},${saved.marker.pz.toFixed(1)}`);
  await run(page, () => { const b = globalThis.__blockverse(); b.env.clock.running = false; b.session.player.flying = true; });
  await settle(page);
  const meshHasEdit = await run(page, (m) => { const b = globalThis.__blockverse(); return b.session.voxels.get(m.x, m.y, m.z) === 12; }, saved.marker);
  ok('edits are applied before the chunk is meshed (no rebuild needed)', meshHasEdit && (await run(page, () => globalThis.__blockverse().session.streamer.stats().syncBuilds)) === 0);

  // 6. Overlay
  await run(page, () => globalThis.__blockverse().perf.set('overlay', true));
  await page.waitForFunction(() => document.querySelector('#perf pre')?.textContent.includes('draw calls'), null, { timeout: 60000 });
  const overlay = await run(page, () => ({ text: document.querySelector('#perf pre').textContent, visible: !document.querySelector('#perf').hidden }));
  ok('performance overlay shows FPS, draw calls, chunks, memory and honest GPU note', overlay.visible && /FPS/.test(overlay.text) && /chunks/.test(overlay.text) && /memory/.test(overlay.text) && /cannot be read/.test(overlay.text));
  await run(page, () => globalThis.__blockverse().perf.set('overlay', false));

  // 7. Adaptive quality lowers the applied values but never the saved ones; restore works.
  const ad = await run(page, () => {
    const b = globalThis.__blockverse(); b.quality.preset('HIGH'); b.perf.set('auto', true); b.perf.set('batterySaver', false); b.adaptive.reset();
    const base = { ...b.quality.base };
    for (let i = 0; i < 40; i++) { for (let f = 0; f < 60; f++) b.adaptive.update(1 / 60); b.adaptive.evaluate(45, 60, 1); }
    return { level: b.adaptive.level, base, now: { ...b.quality.values }, saved: JSON.parse(localStorage.getItem('blockverse.quality')), pr: b.renderer.getPixelRatio() };
  });
  ok('adaptive lowers resolution and view distance under sustained slowness', ad.level >= 2 && ad.now.scale < ad.base.scale && ad.now.radius < ad.base.radius, `level ${ad.level}, scale ${ad.now.scale.toFixed(2)}, radius ${ad.now.radius}`);
  ok('saved graphics settings are not changed by adaptive', ad.saved.radius === ad.base.radius && ad.saved.scale === ad.base.scale && ad.saved.preset === 'HIGH');
  const resetDone = await run(page, () => { const b = globalThis.__blockverse(); b.adaptive.reset(); return b.quality.values.radius === b.quality.base.radius; });
  ok('reset gives the chosen quality back', resetDone);
  await run(page, () => { const b = globalThis.__blockverse(); b.quality.preset('LOW'); b.quality.set('scale', 0.5); b.quality.set('radius', 2); });
  await settle(page);

  // 9. Graphics context loss and restore.
  const ctx = await run(page, async () => {
    const b = globalThis.__blockverse(), gl = b.renderer.getContext(), lose = gl.getExtension('WEBGL_lose_context');
    lose.loseContext(); await new Promise((r) => setTimeout(r, 400));
    const during = b.contextLost();
    lose.restoreContext(); await new Promise((r) => setTimeout(r, 1500));
    return { during, after: b.contextLost() };
  });
  ok('context loss pauses drawing and restore resumes it', ctx.during === true && ctx.after === false, JSON.stringify(ctx));
  await page.waitForFunction(() => { const b = globalThis.__blockverse(); return b.state === 'playing' && !b.contextLost() && b.profiler.series().length >= 1; }, null, { timeout: 120000 }).then(() => ok('game keeps rendering after the context was restored', true), () => ok('game keeps rendering after the context was restored', false));

  // 10. Dragon level of detail.
  const lod = await run(page, () => {
    const b = globalThis.__blockverse(), p = b.session.player, dr = b.dragons;
    dr.clear(); dr.setViewDistance(300);
    const near = dr.spawn('ember', { x: p.pos.x + 20, z: p.pos.z, air: false });
    const mid = dr.spawn('frost', { x: p.pos.x + 150, z: p.pos.z });
    const far = dr.spawn('moss', { x: p.pos.x + 260, z: p.pos.z });
    const gone = dr.spawn('sand', { x: p.pos.x + 500, z: p.pos.z });
    for (let i = 0; i < 20; i++) dr.update(1 / 30, p, {});
    return { visible: [near, mid, far, gone].map((d) => d.model.group.visible), stats: dr.lodStats() };
  });
  ok('dragons beyond the draw distance are hidden, others drawn', JSON.stringify(lod.visible) === '[true,true,true,false]', JSON.stringify(lod));
  ok('distant dragons update less often', lod.stats.mid + lod.stats.far + lod.stats.hidden >= 1);
  await run(page, () => globalThis.__blockverse().dragons.clear());

  // 11. Memory: load and unload many chunks; counts must stay bounded and not grow from lap to lap.
  const lap = async () => {
    await run(page, () => { const p = globalThis.__blockverse().session.player; p.pos.x += 640; p.pos.y = 110; p.vel.y = 0; });
    await settle(page);
    return run(page, () => { const b = globalThis.__blockverse(); let parts = 0; b.scene.traverse((o) => { if (o.isMesh && o.geometry.attributes.tile) parts++; }); return { chunks: b.session.voxels.chunks.size, geo: parts, meshes: b.session.streamer.stats().meshes, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0 }; });
  };
  const laps = [];
  for (let i = 0; i < 3; i++) laps.push(await lap());
  const limit = (2 * (2 + 2) + 1) ** 2;
  ok('loaded chunks stay within the cache bound', laps.every((l) => l.chunks <= limit), JSON.stringify(laps.map((l) => l.chunks)));
  ok('chunk meshes in the scene do not grow lap after lap (no leak)', laps[2].geo <= laps[0].geo + 4 && laps.every((l) => l.geo <= l.meshes * 2), JSON.stringify(laps));
  ok('JS heap does not grow lap after lap', !laps[0].heap || laps[2].heap <= laps[0].heap * 1.5 + 10, JSON.stringify(laps.map((l) => l.heap)));

  // 12. Pause menu controls
  await run(page, () => { globalThis.__blockverse().perf.restore(); });
  await page.waitForFunction(() => document.getElementById('p-auto')?.checked === true && document.getElementById('p-fps').value === '60');
  ok('performance options in the menu follow the settings', true);
  ok('no console or page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (error) {
  console.log('TEST ERROR', error.message);
  failed++;
} finally {
  await browser.close(); server.close();
}
console.log(failed ? `\n${failed} check(s) FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
