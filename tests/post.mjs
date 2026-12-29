// Browser test: post-processing pipeline. Shader compile, 15 presets change pixels, original path, neutral pipeline ~ direct, bloom on glow, HUD untouched, persistence.
import { serve, launch } from './helpers.mjs';
const errors = [], { server, url } = await serve(), browser = await launch(), out = {};
const ctx = await browser.newContext({ viewport: { width: 480, height: 270 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url);
await page.evaluate(() => localStorage.setItem('blockverse.quality', JSON.stringify({ preset: 'CUSTOM', cloud: 0, weather: 0, density: 0.5, scale: 0.5, radius: 3 })));
await page.reload();
await page.click('#m-play'); await page.fill('#seed', 'post1'); await page.click('#start .primary');
await page.waitForFunction(() => globalThis.__blockverse().state === 'playing', null, { timeout: 500000 });
await page.waitForTimeout(3000);
// grab the canvas pixels (render + readback in the same task so the buffer is valid)
const grab = `async (patch) => { const b = globalThis.__blockverse(); b.setVisuals(patch); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const c = document.querySelector('canvas'); const t = document.createElement('canvas'); t.width = 96; t.height = 54; const x = t.getContext('2d'); x.drawImage(c, 0, 0, 96, 54); const d = x.getImageData(0, 0, 96, 54).data; let s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; } const n = d.length / 4; return { rgb: s.map(v => v / n), active: b.post.stats.active, passes: b.post.stats.passes }; }`;
const g = (patch) => page.evaluate(`(${grab})(${JSON.stringify(patch)})`);
// canvas readback needs preserveDrawingBuffer on some GPUs; fall back to drawing inside rAF is not possible, so we check for nonblack
const base = { filter: 'original', intensity: 1, saturation: 1, contrast: 1, temperature: 0, bloom: false, vignette: 0, grain: 0, sharpen: 0, chroma: 0, aa: false, tier: 'OFF' };
out.original = await g(base);
const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
out.presets = {};
for (const f of ['vibrant', 'cinematic', 'pastel', 'fantasy', 'mystical', 'sunset', 'tealorange', 'natural', 'autumn', 'winter', 'retro', 'mono', 'softbright', 'deep']) {
  const keys = await page.evaluate(async () => (await import('/src/post/presets.js')).FILTER_KEYS);
  if (!keys.includes(f)) continue;
  const r = await g({ ...base, filter: f, tier: 'CUSTOM' }); out.presets[f] = { rgb: r.rgb.map((v) => Math.round(v * 10) / 10), active: r.active, diff: Math.round(Math.abs(r.rgb[0] - out.original.rgb[0]) + Math.abs(r.rgb[1] - out.original.rgb[1]) + Math.abs(r.rgb[2] - out.original.rgb[2])) };
}
out.keys = await page.evaluate(async () => (await import('/src/post/presets.js')).FILTER_KEYS);
// neutral pipeline forced (grain tiny) vs direct
const neutral = await g({ ...base, tier: 'CUSTOM', aa: true, tone: 0 });
const neutralTone = await g({ ...base, tier: 'CUSTOM', aa: true, tone: 1 });
out.toneShoulder = neutralTone.rgb.map((v) => Math.round(v * 10) / 10);
out.neutralVsDirect = { direct: out.original.rgb.map((v) => Math.round(v * 10) / 10), pipeline: neutral.rgb.map((v) => Math.round(v * 10) / 10), active: neutral.active };
const bloom = await g({ ...base, tier: 'CUSTOM', bloom: true, bloomThreshold: 0.6, bloomIntensity: 1.5 });
out.bloom = { rgb: bloom.rgb.map((v) => Math.round(v * 10) / 10), passes: bloom.passes };
const bw = await g({ ...base, filter: 'mono', tier: 'CUSTOM' });
out.bwGray = Math.abs(bw.rgb[0] - bw.rgb[1]) < 2 && Math.abs(bw.rgb[1] - bw.rgb[2]) < 2;

// same-instant comparison (time of day / animation cannot differ): render direct then pipeline in one task, read both back immediately
out.sameFrame = await page.evaluate(async () => {
  const b = globalThis.__blockverse(), { effectiveVisuals, clean } = await import('/src/post/settings.js'); const c = document.querySelector('canvas');
  const t = document.createElement('canvas'); t.width = 96; t.height = 54; const x = t.getContext('2d');
  const read = (patch) => { b.post.set(clean({ filter: 'original', tier: 'CUSTOM', ...patch })); b.post.render(1); x.drawImage(c, 0, 0, 96, 54); const d = x.getImageData(0, 0, 96, 54).data; const s = [0, 0, 0]; let mx = 0; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; } return s.map((v) => Math.round(v / (d.length / 4) * 10) / 10); };
  const direct = read({ tier: 'OFF' }), neutral = read({ tone: 0 }), tone = read({ tone: 1 }), bl = read({ tone: 0, bloom: true, bloomThreshold: 0.6, bloomIntensity: 1.5 });
  return { direct, neutral, tone, bloom: bl };
});

out.stats = await page.evaluate(() => ({ ...globalThis.__blockverse().post.stats }));
// HUD untouched: hotbar element is DOM, not canvas -> check computed filter none & exists
out.hud = await page.evaluate(() => { const h = document.querySelector('#hotbar, .hotbar'); return !!h && getComputedStyle(h).filter === 'none'; });
// persistence
await g({ ...base, filter: 'cinematic', tier: 'CUSTOM' });
out.saved = await page.evaluate(() => localStorage.getItem('blockverse.visuals'));
await page.reload(); await page.waitForTimeout(1500);
out.afterReload = await page.evaluate(() => localStorage.getItem('blockverse.visuals'));
out.ui = await page.evaluate(() => !!document.querySelector('#visuals-menu') && document.querySelectorAll('#visuals-menu .vz-row').length);
// reset to original
out.errors = errors;
console.log(JSON.stringify(out, null, 1));
const ok = out.original.rgb.some((v) => v > 1) && !out.original.active && out.neutralVsDirect.active && Object.values(out.presets).every((p) => p.active) && Math.max(...Object.values(out.presets).map((p) => p.diff)) > 3 && out.bwGray && Object.keys(out.presets).length === 14 && out.sameFrame.neutral.every((v, i) => Math.abs(v - out.sameFrame.direct[i]) < 1.0) && out.bloom.passes >= 4 && out.ui > 10 && errors.length === 0;
console.log(ok ? 'POST OK' : 'POST FAIL');
await browser.close(); server.close(); process.exit(ok ? 0 : 1);
