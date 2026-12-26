/**
 * Browser test for sky, weather, tornado, particles, audio and the test panel.
 *   node tests/environment.mjs     (needs `three` and playwright; saves screenshots in test-results/)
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
const ok = (name, cond, extra = '') => { console.log(cond ? 'PASS' : 'FAIL', name, extra); results.push(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!cond) process.exitCode = 1; };

try {
  const page = await (await browser.newContext({ viewport: { width: 360, height: 203 } })).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning' && /shader|GLSL|WebGL/i.test(m.text())) errors.push(m.text()); });
  await page.goto(url);
  await page.click('#m-play');
  await page.fill('#seed', 'sky');
  await page.click('#start .primary');
  await page.waitForFunction(() => globalThis.__blockverse().state === 'playing', null, { timeout: 120000 });
  await page.waitForTimeout(2000);
  const run = (fn, arg) => page.evaluate(fn, arg);
  // Software rendering is slow, so wait for rendered frames rather than wall-clock time.
  const frames = (n = 2) => page.evaluate((n) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
  const settle = (ms = 2) => frames(typeof ms === 'number' && ms > 20 ? 2 : ms);
  // Read the canvas straight after a render: avoids the slow compositor capture under software GL.
  const shot = async (name, full = false) => {
    if (full) return page.screenshot({ path: `${shots}/env-${name}.png`, timeout: 120000 });
    const url64 = await page.evaluate(() => {
      const b = globalThis.__blockverse(); b.renderer.render(b.scene, b.camera);
      return b.renderer.domElement.toDataURL('image/png');
    });
    await writeFile(`${shots}/env-${name}.png`, Buffer.from(url64.split(',')[1], 'base64'));
  };
  await run(() => { const b = globalThis.__blockverse(); b.quality.preset('LOW'); b.quality.set('scale', 0.6); b.quality.set('radius', 3); b.session.player.flying = true; b.session.player.pos.y += 70; b.session.player.yaw = 0.6; });
  await frames(3);

  // Sky at four times of day.
  for (const [name, h] of [['sunrise', 6.3], ['noon', 12], ['sunset', 18.2], ['night', 0]]) {
    await run((h) => { const b = globalThis.__blockverse(); b.env.weather.set('clear', { instant: true }); b.env.setTime(h); b.env.clock.running = false; b.session.player.pitch = 0.45; }, h);
    await settle(); await shot(name);
  }
  const night = await run(() => { const b = globalThis.__blockverse(); return { stars: b.env.stats().stars, moon: b.env.state.moonFullness ?? b.env.state.fullness }; });
  ok('stars exist', night.stars > 0, JSON.stringify(night));

  // Weather presets: each one must apply, draw particles where expected, and not raise errors.
  const wanted = { lightrain: 'rain', heavyrain: 'rain', thunderstorm: 'rain', snow: 'snow', blizzard: 'snow' };
  const names = await run(() => Object.keys(globalThis.__blockverse().env.weather.values).length && ['clear', 'partly', 'overcast', 'lightRain', 'heavyRain', 'thunderstorm', 'fog', 'mistyMorning', 'snow', 'blizzard', 'tornado']);
  const keys = await run(async () => (await import('/src/weather/presets.js')).ORDER);
  ok('11 weather presets', keys.length === 11, keys.join(','));
  await run(() => { const b = globalThis.__blockverse(); b.env.setTime(14); b.session.player.pitch = 0.2; });
  for (const key of keys) {
    await run((k) => { const b = globalThis.__blockverse(); b.env.weather.set(k, { instant: true }); }, key);
    await settle(2200);
    const v = await run(() => { const b = globalThis.__blockverse(); return { ...b.env.weather.values, stats: b.env.stats(), type: b.env.weather.type }; });
    await shot(`weather-${key}`);
    if (/rain|storm/i.test(key)) ok(`${key}: rain particles`, v.rain > 0.2 && v.stats.precip.rain > 0, `rain=${v.rain.toFixed(2)} n=${v.stats.precip.rain}`);
    if (/snow|blizzard/i.test(key)) ok(`${key}: snow particles`, v.snow > 0.2 && v.stats.precip.snow > 0, `snow=${v.snow.toFixed(2)} n=${v.stats.precip.snow}`);
    if (/fog|mist/i.test(key)) ok(`${key}: fog`, v.fog > 0.2, `fog=${v.fog.toFixed(2)}`);
  }

  // Lightning, thunder.
  await run(() => { const b = globalThis.__blockverse(); b.env.weather.set('thunderstorm', { instant: true }); b.env.strike(200, b.session.player); });
  await frames(2);
  ok('lightning bolt active', (await run(() => globalThis.__blockverse().env.stats().bolts)) > 0);
  await shot('lightning');

  // Tornado.
  await run(() => { const b = globalThis.__blockverse(); b.env.weather.set('clear', { instant: true }); b.env.spawnTornado({ distance: 130, intensity: 1, speed: 0, player: b.session.player }); });
  await run(() => { globalThis.__blockverse().env.tornado.intensity = 0.8; });
  await frames(3);
  const tor = await run(() => { const b = globalThis.__blockverse(); return { d: b.env.tornadoDistance, i: b.env.tornado?.intensity, c: b.env.stats().tornado }; });
  ok('tornado spawned and growing', tor.i > 0 && tor.d > 50 && tor.d < 200, JSON.stringify(tor));
  await shot('tornado-far');
  // Teleport to the funnel edge: the push must move the player.
  const push = await run(async () => {
    const b = globalThis.__blockverse(), t = b.env.tornado, p = b.session.player;
    t.intensity = 1; p.pos.x = t.x - 30; p.pos.z = t.z; p.pos.y = b.session.heightAt(Math.floor(p.pos.x), Math.floor(p.pos.z)) + 3;
    await new Promise((r) => { let i = 0; const f = () => (++i >= 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
    return Math.hypot(b.env.drift.x, b.env.drift.z);
  });
  ok('tornado pushes player', push > 1, `drift=${push.toFixed(1)} m/s`);
  await shot('tornado-near');
  await run(() => globalThis.__blockverse().env.removeTornado());

  // Wind particles with strong wind.
  await run(() => { const b = globalThis.__blockverse(); b.env.weather.set('clear', { instant: true }); b.env.weather.override('wind', 22); b.env.settings.alwaysLeaves = true; });
  await frames(3);
  const wind = await run(() => globalThis.__blockverse().env.stats().wind);
  ok('wind streaks + leaves exist', wind.streaks > 0 && wind.leaves > 0, JSON.stringify(wind));
  await shot('wind');
  await run(() => globalThis.__blockverse().env.weather.clearOverrides());

  // Test panel: every section exists and real buttons change real state.
  console.log('hit', await run(() => { const r = document.getElementById('test-btn').getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return `${e?.id || e?.tagName} rect ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)} state ${document.body.dataset.state}`; }));
  await run(() => document.getElementById('test-btn').click());
  await page.waitForSelector('#testpanel.open');
  await page.evaluate(() => document.querySelectorAll('.tp-section').forEach((d) => { d.open = true; }));
  const nSections = await page.locator('.tp-section').count();
  ok('panel sections', nSections >= 8, `${nSections}`);
  await page.locator('.tp-btn', { hasText: 'Thunderstorm' }).first().click();
  await frames(2);
  ok('panel weather button works', (await run(() => globalThis.__blockverse().env.weather.target)) === 'thunderstorm');
  await page.locator('.tp-btn', { hasText: 'Midnight' }).click();
  await frames(2);
  const hr = await run(() => globalThis.__blockverse().env.clock.hours);
  ok('panel time button works', hr < 1 || hr > 23.9, `hours=${hr}`);
  await page.locator('.tp-btn', { hasText: /^LOW$/ }).click();
  await frames(3);
  ok('panel quality LOW applies', (await run(() => globalThis.__blockverse().quality.values.preset)) === 'LOW');
  await page.locator('.tp-btn', { hasText: 'Spawn ahead' }).click();
  await frames(2);
  ok('panel spawns tornado', Boolean(await run(() => globalThis.__blockverse().env.tornado)));
  await page.locator('.tp-btn', { hasText: 'Remove' }).first().click();
  await page.keyboard.press('KeyF');
  await frames(1);
  ok('F toggles flight (was on)', (await run(() => globalThis.__blockverse().session.player.flying)) === false);
  await shot('panel', true);

  // Audio: generated sound must actually produce signal.
  await page.keyboard.press('KeyT'); // close panel
  await page.mouse.click(400, 225);
  await run(() => { const b = globalThis.__blockverse(); b.env.weather.set('heavyRain', { instant: true }); b.env.setTime(12); });
  await page.waitForTimeout(25000);
  const lvl = await run(async () => {
    const b = globalThis.__blockverse(); const out = [];
    for (let i = 0; i < 20; i++) { out.push(b.ambience.level()); await new Promise((r) => setTimeout(r, 100)); }
    return { max: Math.max(...out), built: b.ambience.built, unlocked: b.ambience.unlocked?.() };
  });
  ok('weather audio produces signal', lvl.built && lvl.max > 0.002, JSON.stringify(lvl));
  await run(() => { const b = globalThis.__blockverse(); b.ambience.setVolume('weather', 0); b.ambience.setVolume('nature', 0); b.ambience.setVolume('music', 0); });
  await page.waitForTimeout(15000);
  const quiet = await run(async () => { const b = globalThis.__blockverse(); let m = 0; for (let i = 0; i < 10; i++) { m = Math.max(m, b.ambience.level()); await new Promise((r) => setTimeout(r, 100)); } return m; });
  ok('volume 0 silences', quiet < lvl.max * 0.2 + 0.0005, `quiet=${quiet.toFixed(4)} vs ${lvl.max.toFixed(4)}`);
  await run(() => { const b = globalThis.__blockverse(); b.ambience.setVolume('weather', 0.8); b.ambience.setVolume('nature', 0.6); b.ambience.setVolume('music', 0.5); b.ambience.setMusicMode('game'); b.env.weather.set('clear', { instant: true }); });
  await page.waitForTimeout(25000);
  const music = await run(async () => { const b = globalThis.__blockverse(); let m = 0; for (let i = 0; i < 30; i++) { m = Math.max(m, b.ambience.level()); await new Promise((r) => setTimeout(r, 150)); } return m; });
  ok('ambient music/nature audible', music > 0.002, `max=${music.toFixed(4)}`);
} finally {
  await browser.close(); server.close();
}
console.log(results.join('\n'));
const real = errors.filter((e) => !/favicon|ERR_FAILED|404|GPU stall/.test(e));
if (real.length) { console.log('ERRORS:\n' + [...new Set(real)].join('\n').slice(0, 3000)); process.exitCode = 1; }
else console.log('No console/page errors');
