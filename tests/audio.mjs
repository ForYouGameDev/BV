/**
 * Browser test for sky, weather, tornado, particles, audio and the test panel.
 *   node tests/audio.mjs     (needs `three` and playwright; saves screenshots in test-results/)
 */
import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(import.meta.dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer(async (req, res) => {
  let name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (name === '/') name = '/index.html';
  if (name === '/assets/sounds/index.json' || name === '/assets/audio/index.json') return void res.writeHead(200).end('[]');
  if (name.startsWith('/vendor/')) name = `/node_modules/three/build/${path.basename(name)}`;
  try {
    const body = await readFile(path.join(root, path.normalize(name)));
    res.writeHead(200, { 'content-type': types[path.extname(name)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}/?test`;
const shots = path.join(root, 'test-results');
await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--in-process-gpu', '--disable-dev-shm-usage', '--disable-gpu-shader-disk-cache'] });
const errors = [];
const results = [];
const ok = (name, cond, extra = '') => { console.log(cond ? 'PASS' : 'FAIL', name, extra); if (!cond) process.exitCode = 1; };
try {
  const page = await (await browser.newContext({ viewport: { width: 360, height: 203 } })).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.click('#m-play');
  await page.fill('#seed', 'audio');
  await page.click('#start .primary');
  await page.waitForFunction(() => globalThis.__blockverse().state === 'playing', null, { timeout: 120000 });
  const run = (fn, arg) => page.evaluate(fn, arg);
  const frames = (n = 2) => page.evaluate((n) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
  await run(() => { const b = globalThis.__blockverse(); b.quality.preset('LOW'); b.quality.set('scale', 0.5); b.quality.set('radius', 3); b.env.weather.set('clear', { instant: true }); b.ambience.setVolume('music', 0); b.ambience.setVolume('nature', 0); b.ambience.setVolume('weather', 0); });
  await page.mouse.click(180, 100);   // unlock audio
  await frames(3);
  const base = await run(() => { const b = globalThis.__blockverse(); return { unlocked: b.ambience.unlocked(), state: b.sound.context()?.ctx.state }; });
  ok('audio running', base.state === 'running', JSON.stringify(base));

  // Every catalogue sound can be played (file or generated) without errors.
  const all = await run(async () => {
    const { CATALOG } = await import('/src/audio/catalog.js');
    const b = globalThis.__blockverse(), res = { kinds: {}, none: [] };
    for (const d of Object.values(CATALOG)) { if (d.external || d.future) continue; const k = b.sound.sourceOf(d.name); res.kinds[k] = (res.kinds[k] ?? 0) + 1; if (k === 'none') res.none.push(d.name); }
    return res;
  });
  ok('every sound has a source', all.none.length === 0, JSON.stringify(all));

  // 3D: the listener follows the camera, so a sound to the camera's right is on the listener's right.
  // (Headless Chrome cannot be trusted to measure left/right loudness, so check the geometry the engine feeds to the HRTF panner.)
  const geo = await run(() => {
    const b = globalThis.__blockverse(), cam = b.camera, l = b.sound.context().ctx.listener;
    cam.rotation.set(0.1, 1.1, 0); cam.updateMatrixWorld(); b.sound.setListener(cam);
    const f = [l.forwardX.value, l.forwardY.value, l.forwardZ.value];
    const right = [-f[2], 0, f[0]];                                  // forward x up
    const side = (sign) => { const p = [cam.position.x + right[0] * sign * 10, cam.position.z + right[2] * sign * 10]; return (p[0] - l.positionX.value) * right[0] + (p[1] - l.positionZ.value) * right[2]; };
    const back = [-f[0] * 10, -f[2] * 10];
    return { f, right: side(1) > 0, left: side(-1) < 0, camMatches: Math.abs(f[0] + Math.sin(1.1) * Math.cos(0.1)) < 0.02 && Math.abs(f[2] + Math.cos(1.1) * Math.cos(0.1)) < 0.02, pos: [l.positionX.value, l.positionZ.value], cam: [cam.position.x, cam.position.z] };
  });
  ok('listener faces where the camera faces', geo.camMatches, JSON.stringify(geo.f));
  ok('listener sits at the camera', Math.abs(geo.pos[0] - geo.cam[0]) < 0.01 && Math.abs(geo.pos[1] - geo.cam[1]) < 0.01);
  await run(() => { const b = globalThis.__blockverse(); b.camera.rotation.set(b.session.player.pitch, b.session.player.yaw, 0); });
  // The panner really is 3D: HRTF, inverse distance, at the dragon's position.
  const panner = await run(() => {
    const b = globalThis.__blockverse(), { ctx } = b.sound.context(), made = [];
    const orig = ctx.createPanner.bind(ctx); ctx.createPanner = () => { const p = orig(); made.push(p); return p; };
    const p = b.camera.position; b.sound.play3d('dragon_growl', { x: p.x + 5, y: p.y + 1, z: p.z - 3 });
    ctx.createPanner = orig;
    const n = made[0]; return n ? { model: n.panningModel, dist: n.distanceModel, pos: [n.positionX.value - p.x, n.positionY.value - p.y, n.positionZ.value - p.z], ref: n.refDistance, max: n.maxDistance } : null;
  });
  ok('3D panner: HRTF at the sound position', panner && panner.model === 'HRTF' && panner.dist === 'inverse' && Math.abs(panner.pos[0] - 5) < 0.01 && Math.abs(panner.pos[2] + 3) < 0.01, JSON.stringify(panner));
  await page.waitForTimeout(1500);

  // Distance: a far sound is quieter and a very far one is skipped.
  // Peak is held on the audio thread (a worklet), because software rendering makes the page too slow to poll a meter.
  const dist = await run(async () => {
    const b = globalThis.__blockverse(), { ctx, master } = b.sound.context(), p = b.camera.position, out = {};
    const code = "registerProcessor('peak', class extends AudioWorkletProcessor { constructor() { super(); this.m = 0; this.port.onmessage = (e) => { if (e.data === 'read') { this.port.postMessage(this.m); this.m = 0; } }; } process(i) { const c = i[0][0]; if (c) for (let k = 0; k < c.length; k++) this.m = Math.max(this.m, Math.abs(c[k])); return true; } });";
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    const node = new AudioWorkletNode(ctx, 'peak'), mute = ctx.createGain(); mute.gain.value = 0;
    master.connect(node); node.connect(mute); mute.connect(ctx.destination);
    const read = () => new Promise((r) => { node.port.onmessage = (e) => r(e.data); node.port.postMessage('read'); });
    const measure = async (x) => { await new Promise((r) => setTimeout(r, 2500)); await read(); const ok = b.sound.play3d('dragon_growl', { x: p.x + x, y: p.y, z: p.z, volume: 1 }); await new Promise((r) => setTimeout(r, 1800)); return { ok, peak: await read() }; };
    const near = await measure(6), far = await measure(150);
    out.near = near.peak; out.far = far.peak; out.played = near.ok && far.ok;
    out.culled = b.sound.play3d('dragon_growl', { x: p.x + 900, y: p.y, z: p.z });
    master.disconnect(node);
    return out;
  });
  ok('far sound is quieter than near', dist.played && dist.near > dist.far * 2 && dist.near > 0.01, JSON.stringify(dist));
  ok('sound beyond hearing range is skipped', dist.culled === false);

  // Space detection and echo zone: walls and a roof around the player.
  await run(() => { const b = globalThis.__blockverse(), p = b.session.player; p.flying = true; p.vel.y = 0; });
  const zones = await run(async () => {
    const b = globalThis.__blockverse(), v = b.session.voxels, p = b.session.player, out = {};
    await new Promise((r) => setTimeout(r, 800));
    out.open = b.space()?.zone;
    const x0 = Math.floor(p.pos.x), y0 = Math.floor(p.pos.y), z0 = Math.floor(p.pos.z), stone = 3;
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) for (let dy = -1; dy <= 3; dy++) {
      const wall = Math.abs(dx) === 3 || Math.abs(dz) === 3 || dy === 3 || dy === -1;
      if (wall) v.set(x0 + dx, y0 + dy, z0 + dz, stone);
    }
    return out;
  });
  await frames(4); await page.waitForTimeout(1200);
  const roofed = await run(() => ({ zone: globalThis.__blockverse().space()?.zone, snd: globalThis.__blockverse().sound.space().zone }));
  ok('open air detected outdoors', zones.open === 'open', JSON.stringify(zones));
  ok('roofed room changes the echo zone', roofed.zone === 'room' || roofed.zone === 'cave', JSON.stringify(roofed));
  ok('sound engine follows the zone', roofed.snd === roofed.zone, JSON.stringify(roofed));

  // Underwater muffling switch.
  await run(() => globalThis.__blockverse().sound.setUnderwater(true));
  ok('underwater flag set', (await run(() => globalThis.__blockverse().sound.space().underwater)) === true);
  await run(() => globalThis.__blockverse().sound.setUnderwater(false));

  // Dragon events become 3D sounds: wing beats, footsteps, roar on taming, mounting.
  await run(() => { const b = globalThis.__blockverse(), p = b.session.player; p.pos.y += 4; const d = b.dragons.spawnAhead('frost', p, { distance: 20, air: true }); d.ai.t = 999; d.ai.act = 'circle'; });
  await frames(2);
  await run(() => { const d = globalThis.__blockverse().dragons.list()[0]; d.anim.phase += 7; d.anim.amp = 1; });
  await frames(2);
  const recent = await run(() => globalThis.__blockverse().sound.stats().recent.map((r) => `${r.name}@${r.dist}`));
  ok('wing beat plays in 3D at the dragon', recent.some((r) => r.startsWith('dragon_wing_flap@')), recent.join(','));
  await run(() => { const b = globalThis.__blockverse(); b.dragons.clear(); const p = b.session.player; p.flying = false; const d = b.dragons.spawnAhead('ember', p, { distance: 5 }); d.ai.act = 'idle'; d.ai.t = 999; });
  await frames(2);
  await run(() => { const b = globalThis.__blockverse(); b.dragons.tameNearest(b.session.player); });
  await frames(2);
  const names2 = await run(() => globalThis.__blockverse().sound.stats().recent.map((r) => r.name));
  ok('taming plays tamed chime and roar', names2.includes('dragon_tamed') && names2.includes('dragon_roar_ember'), names2.join(','));
  await run(() => { const d = globalThis.__blockverse().dragons.list()[0]; d.speed = 4; d.anim.walkAmp = 1; d.anim.walk += 3; });
  await frames(2);
  ok('dragon footsteps play', (await run(() => globalThis.__blockverse().sound.stats().recent.some((r) => r.name === 'dragon_step'))));

  // Player sounds: break and place a block with the real mouse buttons.
  await run(() => { const b = globalThis.__blockverse(), p = b.session.player; b.dragons.clear(); p.pos.x += 0; p.pitch = -0.9; p.flying = false; });
  await frames(3);
  await page.mouse.down({ button: 'left' }); await frames(3); await page.mouse.up({ button: 'left' });
  await page.mouse.down({ button: 'right' }); await frames(3); await page.mouse.up({ button: 'right' });
  const blocks = await run(() => globalThis.__blockverse().sound.stats().recent.map((r) => `${r.name}@${r.dist}`));
  ok('block break/place sounds play at the block', blocks.some((r) => /^(break|place)_\w+@/.test(r)), blocks.join(','));

  // Flight loop starts when flying.
  await run(() => { const b = globalThis.__blockverse(); b.session.player.flying = true; b.session.player.vel.x = 15; });
  await frames(3);
  ok('flight wind loop', (await run(() => globalThis.__blockverse().sound.stats().loops)).includes('flight_wind'));
} finally { await browser.close(); server.close(); }
const real = errors.filter((e) => !/favicon|ERR_FAILED|404|GPU stall/.test(e));
if (real.length) { console.log('ERRORS:\n' + [...new Set(real)].join('\n').slice(0, 2000)); process.exitCode = 1; } else console.log('No console/page errors');
