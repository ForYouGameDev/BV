/** Browser render of both characters (front/back/side, walk + sit poses) into test-results/char. node tests/characters.mjs */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { serve, launch, root } from './helpers.mjs';
const out = path.join(root, 'test-results', 'char'); await mkdir(out, { recursive: true });
const { server, url } = await serve(); const errors = [];
try {
  const browser = await launch();
  const page = await (await browser.newContext({ viewport: { width: 900, height: 450 } })).newPage();
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url.replace('/?test', '/tests/charpage.html'));
  await page.waitForFunction(() => globalThis.__ready === true, null, { timeout: 60000 });
  for (const view of ['front', 'back', 'side', 'face', 'sit', 'walk', 'run', 'swim', 'crouch']) {
    await page.evaluate((v) => globalThis.__view(v), view);
    await page.screenshot({ path: path.join(out, `${view}.png`) });
  }
  console.log(JSON.stringify(await page.evaluate(() => globalThis.__stats()), null, 1));
  console.log('errors:', errors);
  await browser.close();
} finally { server.close(); }
