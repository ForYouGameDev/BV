/**
 * Browser test: boots the game and drives desktop and touch controls.
 *   node tests/smoke.mjs          uses the real `three` package from node_modules
 *   node tests/smoke.mjs --stub   uses tests/stub/three.js (when `three` is absent)
 */
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(import.meta.dirname, '..');
const stub = process.argv.includes('--stub');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };

const server = http.createServer(async (req, res) => {
  let name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (name === '/') name = '/index.html';
  if (name === '/assets/sounds/index.json' || name === '/assets/audio/index.json') return void res.writeHead(200).end('[]');
  if (name.startsWith('/vendor/')) {
    name = stub ? '/tests/stub/three.js' : `/node_modules/three/build/${path.basename(name)}`;
  }
  try {
    const body = await readFile(path.join(root, path.normalize(name)));
    res.writeHead(200, { 'content-type': types[path.extname(name)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}/?test`;
const shots = path.join(root, 'test-results');
await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];

async function open(options) {
  const page = await (await browser.newContext(options)).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.click('#m-play');
  await page.fill('#seed', 'smoke');
  await page.click('#start .primary');
  await page.waitForFunction(() => globalThis.__blockverse().state === 'playing', null, { timeout: 400000 });
  await page.waitForTimeout(2500);
  return page;
}
const pos = (page) => page.evaluate(() => ({ ...globalThis.__blockverse().session.player.pos }));
const state = (page) => page.evaluate(() => globalThis.__blockverse().state);
const edits = (page) => page.evaluate(() => {
  let sum = 0;
  for (const d of globalThis.__blockverse().session.voxels.chunks.values()) for (const id of d) sum += id ? 1 : 0;
  return sum;
});

try {
  // Desktop: keyboard movement, pause, resume, quit.
  const desk = await open({ viewport: { width: 1280, height: 720 } });
  await desk.screenshot({ path: `${shots}/desktop.png` });
  const a = await pos(desk);
  await desk.keyboard.down('KeyW'); await desk.keyboard.down('Space');
  await desk.waitForTimeout(1500);
  await desk.keyboard.up('KeyW'); await desk.keyboard.up('Space');
  const b = await pos(desk);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.5, 'W moves the player');
  await desk.keyboard.press('Digit3');
  assert.equal(await desk.evaluate(() => globalThis.__blockverse().block), 3);
  await desk.keyboard.press('Escape');
  if (await state(desk) !== 'paused') await desk.click('#pause');
  assert.equal(await state(desk), 'paused');
  await desk.screenshot({ path: `${shots}/pause.png` });
  await desk.click('#quit');
  assert.equal(await state(desk), 'menu');
  await desk.screenshot({ path: `${shots}/menu.png` });
  await desk.context().close();

  // Phone: real multi-touch through the DevTools protocol.
  const phone = await open({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const cdp = await phone.context().newCDPSession(phone);
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const centre = async (sel) => { const r = await phone.locator(sel).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };

  const yaw = () => phone.evaluate(() => globalThis.__blockverse().session.player.yaw);
  const start = await pos(phone), yaw0 = await yaw();
  const stick = await centre('#stick');
  await touch('touchStart', [{ ...stick, id: 1 }]);
  await touch('touchMove', [{ x: stick.x, y: stick.y - 55, id: 1 }]);
  await touch('touchStart', [{ x: stick.x, y: stick.y - 55, id: 1 }, { x: 560, y: 120, id: 2 }]);
  await touch('touchMove', [{ x: stick.x, y: stick.y - 55, id: 1 }, { x: 620, y: 120, id: 2 }]);
  await phone.waitForTimeout(900);
  await touch('touchEnd', []);
  const moved = await pos(phone);
  assert.ok(Math.hypot(start.x - moved.x, start.z - moved.z) > 0.3, 'joystick moves');
  assert.ok(Math.abs(await yaw() - yaw0) > 0.1, 'second finger looks around');

  // Look down at the ground, then break and place with the on-screen buttons.
  await phone.waitForTimeout(800);
  await phone.evaluate(() => { globalThis.__blockverse().session.player.pitch = -0.8; });
  await phone.waitForTimeout(200);
  const tap = async (sel) => {
    await touch('touchStart', [{ ...(await centre(sel)), id: 3 }]);
    await phone.waitForTimeout(120);
    await touch('touchEnd', []);
    await phone.waitForTimeout(400);
  };
  // Compare the aimed block itself (total block counts also change while chunks stream in).
  const aim = () => phone.evaluate(async () => {
    const { target } = await import('/src/player/interaction.js'), s = globalThis.__blockverse().session, h = target(s.player, s.voxels);
    return h ? { block: h.block, normal: h.normal, id: s.voxels.get(...h.block) } : null;
  });
  const at = (b) => phone.evaluate((c) => globalThis.__blockverse().session.voxels.get(...c), b);
  const h0 = await aim();
  assert.ok(h0, 'aiming at a block');
  await tap('#b-break');
  assert.notEqual(await at(h0.block), h0.id, 'break removes a block');
  const h1 = await aim();
  await tap('#b-place');
  const spot = h1.block.map((c, i) => c + h1.normal[i]);
  assert.ok((await at(spot)) !== 0, 'place adds a block');
  await tap('#b-crouch');
  assert.equal(await phone.getAttribute('#b-crouch', 'aria-pressed'), 'true');
  await tap('#b-crouch');
  await phone.screenshot({ path: `${shots}/phone.png` });

  assert.deepEqual(errors, []);
  console.log(`PASS (${stub ? 'stand-in renderer' : 'real Three.js'})`);
} finally {
  if (errors.length) console.log(errors);
  await browser.close();
  server.close();
}
