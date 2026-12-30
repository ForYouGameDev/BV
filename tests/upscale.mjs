// Browser test: spatial upscaler (dynamic internal resolution inside one full-size target + CAS-style sharpening).
import { serve, launch } from './helpers.mjs';
const errors = [], { server, url } = await serve(), browser = await launch(), out = {};
const ctx = await browser.newContext({ viewport: { width: 480, height: 270 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url);
await page.evaluate(() => localStorage.setItem('blockverse.quality', JSON.stringify({ preset: 'CUSTOM', cloud: 0, weather: 0, density: 0.5, scale: 1, radius: 3 })));
await page.reload();
await page.click('#m-play'); await page.fill('#seed', 'up1'); await page.click('#start .primary');
await page.waitForFunction(() => globalThis.__blockverse().state === 'playing', null, { timeout: 500000 });
await page.waitForTimeout(3000);
out.r = await page.evaluate(async () => {
  const b = globalThis.__blockverse(), c = document.querySelector('canvas'), t = document.createElement('canvas'); t.width = 120; t.height = 68; const x = t.getContext('2d', { willReadFrequently: true });
  const frame = () => { b.post.render(1); x.drawImage(c, 0, 0, 120, 68); const d = x.getImageData(0, 0, 120, 68).data; let m = 0, e = 0; for (let i = 0; i < d.length; i += 4) { const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; m += l; if (i >= 4 * 120) { const lu = d[i - 4 * 120] * 0.3 + d[i - 4 * 120 + 1] * 0.59 + d[i - 4 * 120 + 2] * 0.11; e += Math.abs(l - lu); } if (i % (4 * 120) >= 4) { const ll = d[i - 4] * 0.3 + d[i - 3] * 0.59 + d[i - 2] * 0.11; e += Math.abs(l - ll); } } return { mean: m / (d.length / 4), edge: e / (d.length / 4) }; };
  const timeIt = (n = 6) => { const t0 = performance.now(); for (let i = 0; i < n; i++) b.post.render(1); b.renderer.getContext().finish(); return (performance.now() - t0) / n; };
  const res = {};
  b.setVisuals({ upscale: 'off', tier: 'OFF' }); b.quality.set('scale', 1); await new Promise((r) => setTimeout(r, 300));
  res.nativeCanvas = [c.width, c.height]; res.native = frame(); res.nativeMs = timeIt();
  b.quality.set('scale', 0.6); await new Promise((r) => setTimeout(r, 300));
  res.offCanvas06 = [c.width, c.height]; res.off06 = frame(); res.off06Ms = timeIt();
  b.setVisuals({ upscale: 'spatial', upsharp: 0 }); await new Promise((r) => setTimeout(r, 300));
  res.upCanvas = [c.width, c.height]; res.upStats = { ...b.post.stats }; res.up0 = frame(); res.upMs = timeIt();
  b.setVisuals({ upsharp: 1 }); res.up1 = frame();
  const rz = b.post.stats.resizes; for (const s of [0.7, 0.8, 0.65, 0.6]) { b.quality.set('scale', s); b.post.render(1); } res.resizesDuring = b.post.stats.resizes - rz;
  b.quality.set('scale', 1); b.post.render(1); res.at100 = { active: b.post.stats.active, upscaling: b.post.stats.upscaling };
  b.setVisuals({ upscale: 'off' }); b.post.render(1); res.offAgain = { active: b.post.stats.active, canvas: [c.width, c.height] };
  b.setVisuals({ upscale: 'spatial', bloom: true, tier: 'CUSTOM', bloomThreshold: 0.6 }); b.quality.set('scale', 0.6); res.withBloom = { passes: (b.post.render(1), b.post.stats.passes), ok: frame().mean > 1 };
  return res;
});
out.errors = errors; console.log(JSON.stringify(out, null, 1));
const r = out.r;
const ok = r.upCanvas[0] === r.nativeCanvas[0] && r.offCanvas06[0] < r.nativeCanvas[0] && r.upStats.active && r.upStats.upscaling && Math.abs(r.upStats.scale - 0.6) < 0.05
  && r.up0.mean > 1 && Math.abs(r.up0.mean - r.native.mean) / r.native.mean < 0.12 && r.up1.edge > r.up0.edge && r.resizesDuring === 0 && r.at100.upscaling === false && r.offAgain.active === false && r.withBloom.passes >= 4 && r.withBloom.ok && errors.length === 0;
console.log(ok ? 'UPSCALE OK' : 'UPSCALE FAIL');
await browser.close(); server.close(); process.exit(ok ? 0 : 1);
