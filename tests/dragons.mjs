/**
 * Browser test for sky, weather, tornado, particles, audio and the test panel.
 *   node tests/dragons.mjs     (needs `three` and playwright; saves screenshots in test-results/)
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
  const page = await (await browser.newContext({ viewport: { width: 480, height: 270 } })).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.click('#m-play');
  await page.fill('#seed', 'dragons');
  await page.click('#start .primary');
  await page.waitForFunction(() => globalThis.__blockverse().state === 'playing', null, { timeout: 120000 });
  const run = (fn, arg) => page.evaluate(fn, arg);
  const frames = (n = 2) => page.evaluate((n) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
  const shot = async (name) => {
    const data = await page.evaluate(() => { const b = globalThis.__blockverse(); b.renderer.render(b.scene, b.camera); return b.renderer.domElement.toDataURL('image/png'); });
    await writeFile(`${shots}/dragon-${name}.png`, Buffer.from(data.split(',')[1], 'base64'));
  };
  await run(() => { const b = globalThis.__blockverse(); b.quality.preset('LOW'); b.quality.set('scale', 0.9); b.quality.set('radius', 3); b.env.weather.set('clear', { instant: true }); b.env.setTime(11); b.env.clock.running = false; });
  await frames(3);
  const types = await run(() => globalThis.__blockverse().dragons.types);
  ok('five dragon types', types.length === 5, types.join(','));
  for (const type of types) {
    await run((type) => { const b = globalThis.__blockverse(); b.dragons.clear(); const p = b.session.player; p.pitch = -0.02; const d = b.dragons.spawnAhead(type, p, { distance: 13 }); d.ai.act = 'idle'; d.ai.t = 99; }, type);
    await frames(3);
    await shot(type);
  }
  // Flying dragon seen from the side.
  await run(() => { const b = globalThis.__blockverse(); b.dragons.clear(); const p = b.session.player; p.flying = true; p.pos.y += 10; const d = b.dragons.spawnAhead('storm', p, { distance: 16, air: true }); d.y = p.pos.y + 1; d.anim.fold = 0; d.anim.amp = 1; });
  await frames(2);
  await shot('flying');
  // Taming then riding with real key presses.
  await run(() => { const b = globalThis.__blockverse(); b.dragons.clear(); const p = b.session.player; p.flying = false; const d = b.dragons.spawnAhead('ember', p, { distance: 4 }); d.ai.act = 'idle'; d.ai.t = 999; p.pitch = 0; });
  await frames(3);
  // Software rendering advances game time very slowly, so clear the feeding cooldown between presses.
  const press = async () => { await run(() => { const b = globalThis.__blockverse(), d = b.dragons.list()[0]; if (d) d.lastTame = b.dragons.time - 1; }); await page.keyboard.press('KeyE'); await frames(2); };
  const d0 = () => run(() => { const b = globalThis.__blockverse(); const d = b.dragons.list()[0]; return { tamed: d.tamed, prog: d.tameProgress, mode: d.mode, mounted: Boolean(b.dragons.mounted), y: d.y }; });
  await press(); await press();
  let s = await d0();
  ok('taming progresses with E', s.prog > 0.3 && !s.tamed, JSON.stringify(s));
  await press();
  s = await d0();
  ok('third feeding tames it', s.tamed, JSON.stringify(s));
  await press();
  s = await d0();
  ok('E mounts a tamed dragon', s.mounted);
  await shot('riding-ground');
  await page.keyboard.down('Space'); await page.keyboard.down('KeyW');
  await frames(14);
  s = await d0();
  ok('takes off while ridden', s.mode === 'air', JSON.stringify(s));
  const rel = await run(() => { const b = globalThis.__blockverse(), d = b.dragons.mounted, p = b.session.player; return { dp: Math.hypot(p.pos.x - d.x, p.pos.z - d.z), dy: p.pos.y - d.y, cam: Math.hypot(b.camera.position.x - d.x, b.camera.position.z - d.z) }; });
  ok('player sits on the dragon', rel.dp < 2, JSON.stringify(rel));
  ok('camera trails the dragon', rel.cam > 3, JSON.stringify(rel));
  await shot('riding-air');
  await frames(14);
  await shot('riding-air2');
  await page.keyboard.up('Space'); await page.keyboard.up('KeyW');
  // Weather + fog still fine with a dragon in the world.
  await run(() => globalThis.__blockverse().env.weather.set('fog', { instant: true }));
  await frames(3);
  await shot('riding-fog');
} finally { await browser.close(); server.close(); }
const real = errors.filter((e) => !/favicon|ERR_FAILED|404|GPU stall/.test(e));
if (real.length) { console.log('ERRORS:\n' + [...new Set(real)].join('\n').slice(0, 2000)); process.exitCode = 1; } else console.log('No console/page errors');
