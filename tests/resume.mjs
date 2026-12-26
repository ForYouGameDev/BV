// Browser test: save -> close page -> reopen -> CONTINUE restores seed, position, hotbar, edited blocks; corrupted meta recovers from backup.
import { serve, launch, openGame } from './helpers.mjs';
const errors = [], { server, url } = await serve(), browser = await launch(), out = {};
const page1 = await openGame(browser, url, errors, { seed: 'resume1' });
const ctx = page1.context();
// make a recognisable state
await page1.keyboard.press('Digit6');
const before = await page1.evaluate(async () => {
  const b = globalThis.__blockverse(), s = b.session, p = s.player;
  p.pos.x += 3.5; p.yaw = 1.234; p.pitch = -0.2; p.vel.x = p.vel.z = 0;
  const x = Math.floor(p.pos.x) + 2, z = Math.floor(p.pos.z), y = s.generator.heightAt(x, z) + 3;
  s.voxels.set(x, y, z, 5);              // a placed block (id 5)
  await s.save.flush(); await new Promise((r) => setTimeout(r, 300)); await s.save.flush();   // two checkpoints => a backup exists
  return { pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z }, yaw: p.yaw, seed: s.seed, block: { x, y, z }, slot: [...document.querySelectorAll('.slot')].findIndex((e) => e.classList.contains('active')) };
});
out.before = before;
await page1.close();                                      // "app closed"
const reopen = async () => {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#m-continue'), null, { timeout: 60000 });
  return page;
};
let page2 = await reopen();
out.continueVisible = await page2.evaluate(() => !document.querySelector('#m-continue').hidden);
await page2.click('#m-continue');
await page2.waitForFunction(() => globalThis.__blockverse().state === 'playing', null, { timeout: 180000 });
await page2.waitForTimeout(1500);
out.after = await page2.evaluate(() => { const b = globalThis.__blockverse(), s = b.session, p = s.player; return { pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z }, yaw: p.yaw, seed: s.seed, slot: [...document.querySelectorAll('.slot')].findIndex((e) => e.classList.contains('active')) }; });
out.blockAfter = await page2.evaluate(({ x, y, z }) => globalThis.__blockverse().session.voxels.get(x, y, z), before.block);
await page2.evaluate(async () => { await globalThis.__blockverse().session.save.flush(); });
// corrupt the current meta record: recovery must use the backup checkpoint
await page2.evaluate(() => new Promise((res, rej) => { const r = indexedDB.open('blockverse'); r.onsuccess = () => { const db = r.result, tx = db.transaction('meta', 'readwrite'), st = tx.objectStore('meta'); st.getAll().onsuccess = (e) => { for (const m of e.target.result) { if (m.world.startsWith('resume1')) { m.player = { ...m.player, x: 12345 }; st.put(m); } } }; tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }; r.onerror = () => rej(r.error); }));
await page2.close();
page2 = await reopen();
await page2.click('#m-continue');
await page2.waitForFunction(() => globalThis.__blockverse().state === 'playing', null, { timeout: 180000 });
out.recovered = await page2.evaluate(() => { const s = globalThis.__blockverse().session; return { x: s.player.pos.x, recovered: s.save.recovered }; });
out.errors = errors;
console.log(JSON.stringify(out, null, 1));
const near = (a, b, e) => Math.abs(a - b) <= e;
const ok = out.continueVisible && out.after.seed === 'resume1' && near(out.after.pos.x, before.pos.x, 0.6) && near(out.after.pos.z, before.pos.z, 0.6) && near(out.after.yaw, before.yaw, 0.01)
  && out.after.slot === before.slot && out.blockAfter === 5 && out.recovered.recovered === true && out.recovered.x < 1000 && errors.length === 0;
console.log(ok ? 'RESUME OK' : 'RESUME FAILED');
await browser.close(); server.close(); process.exit(ok ? 0 : 1);
