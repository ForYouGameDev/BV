/** Shared browser-test plumbing: a static server and a launched game page. */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

export const { chromium } = createRequire(import.meta.url)('playwright');
export const root = path.resolve(import.meta.dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

export async function serve() {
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
  return { server, url: `http://localhost:${server.address().port}/?test` };
}

export const launch = () => chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--in-process-gpu', '--disable-dev-shm-usage', '--disable-gpu-shader-disk-cache'],
});

/** Opens the game with a seed and waits until it is playable. Errors are collected in `errors`. */
export async function openGame(browser, url, errors, { seed = 'perf', radius = 3, viewport = { width: 480, height: 270 }, quality = 'LOW', context = {}, storageState } = {}) {
  const ctx = await browser.newContext({ viewport, storageState, ...context });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.evaluate(([q, r]) => { localStorage.setItem('blockverse.quality', JSON.stringify({ preset: 'CUSTOM', cloud: 0, weather: 0, density: 0.5, scale: 0.5, radius: r })); }, [quality, radius]);
  await page.reload();
  await page.click('#m-play');
  await page.fill('#seed', seed);
  await page.click('#start .primary');
  await page.waitForFunction(() => globalThis.__blockverse().state === 'playing', null, { timeout: 120000 });
  return page;
}
