// Browser test: tabbed pause settings, accessibility/control options apply + persist, moved controls still work, confirm dialog, no overflow at several sizes.
import { serve, launch, openGame } from './helpers.mjs';
const errors = [], { server, url } = await serve(), browser = await launch(), out = {};
const page = await openGame(browser, url, errors, { seed: 'ui1' });
await page.evaluate(() => globalThis.__blockverse().session.player && 0);
// open the pause menu through the real button
out.pauseHit = await page.evaluate(() => { const r = document.getElementById('pause').getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return [e?.id, e?.tagName, Math.round(r.x), Math.round(r.y), innerWidth]; });
await page.evaluate(() => document.getElementById('pause').click()); await page.waitForTimeout(500);
out.paused = await page.evaluate(() => document.body.dataset.state);
const tabs = await page.$$eval('#paused .tab', (b) => b.map((x) => x.textContent));
out.tabs = tabs;
out.tabContent = {};
for (const t of tabs) {
  await page.click(`#paused .tab:text-is("${t}")`);
  out.tabContent[t] = await page.evaluate(() => { const p = [...document.querySelectorAll('#paused .tab-pane')].filter((n) => !n.hidden); return { visiblePanes: p.length, controls: p[0].querySelectorAll('input,select,button,summary').length }; });
}
// graphics tab: a moved existing control still drives the game
await page.click('#paused .tab:text-is("Graphics")'); await page.evaluate(() => { document.getElementById('gfx-menu').open = true; });
const radiusBefore = await page.evaluate(() => globalThis.__blockverse().quality.values.radius);
await page.evaluate(() => { const i = document.getElementById('g-radius'); i.value = Number(i.value) === 4 ? 5 : 4; i.dispatchEvent(new Event('input', { bubbles: true })); });
out.radius = { before: radiusBefore, after: await page.evaluate(() => globalThis.__blockverse().quality.values.radius) };
out.visualsInGraphics = await page.evaluate(() => !!document.querySelector('[data-pane="graphics"] #visuals-menu'));
// accessibility
await page.click('#paused .tab:text-is("Access")');
await page.evaluate(() => { const c = [...document.querySelectorAll('[data-pane="access"] .set-check input')]; c[0].click(); c[1].click(); c[2].click(); const r = document.querySelector('[data-pane="access"] input[type=range]'); r.value = 1.2; r.dispatchEvent(new Event('input', { bubbles: true })); });
out.access = await page.evaluate(() => ({ hc: document.documentElement.classList.contains('hc'), rm: document.documentElement.classList.contains('rm'), flat: document.documentElement.classList.contains('flat'), ui: document.documentElement.style.getPropertyValue('--ui') }));
// controls: button size
await page.click('#paused .tab:text-is("Controls")');
await page.evaluate(() => { const r = document.querySelector('[data-pane="controls"] input[type=range]'); r.value = 1.3; r.dispatchEvent(new Event('input', { bubbles: true })); });
out.bs = await page.evaluate(() => getComputedStyle(document.getElementById('b-jump')).getPropertyValue('width') + '|' + document.documentElement.style.getPropertyValue('--bs'));
// gameplay: hide debug + crosshair
await page.click('#paused .tab:text-is("Gameplay")');
await page.evaluate(() => { for (const c of document.querySelectorAll('[data-pane="play"] .set-check input')) c.click(); });
out.hud = await page.evaluate(() => ({ debug: getComputedStyle(document.getElementById('debug')).display, cross: getComputedStyle(document.getElementById('crosshair')).display }));
out.saved = await page.evaluate(() => localStorage.getItem('bv.ui'));
// overflow at several viewport sizes
out.overflow = {};
for (const [w, h] of [[360, 640], [640, 360], [412, 915], [1280, 720]]) {
  await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(250);
  out.overflow[`${w}x${h}`] = await page.evaluate(() => { const p = document.querySelector('#paused .panel').getBoundingClientRect(); return { panelRight: Math.round(p.right), vw: innerWidth, docScrollX: document.documentElement.scrollWidth > innerWidth + 1 }; });
}
await page.setViewportSize({ width: 480, height: 270 });
// persistence across reload
await page.reload(); await page.waitForTimeout(1500);
out.afterReload = await page.evaluate(() => ({ hc: document.documentElement.classList.contains('hc'), ui: document.documentElement.style.getPropertyValue('--ui') }));
// confirm dialog on erase (menu): cancel keeps, confirm closes
await page.click('#m-play'); await page.fill('#seed', 'ui-erase'); await page.click('#erase');
out.dialog = await page.evaluate(() => !!document.querySelector('.dlg'));
await page.keyboard.press('Escape'); out.dialogClosed = await page.evaluate(() => !document.querySelector('.dlg'));
out.errors = errors;
console.log(JSON.stringify(out, null, 1));
const ok = out.paused === 'paused' && tabs.length === 6 && Object.values(out.tabContent).every((t) => t.visiblePanes === 1 && t.controls > 0) && out.radius.after !== out.radius.before && out.visualsInGraphics
  && out.access.hc && out.access.rm && out.access.flat && out.access.ui === '1.2' && out.bs.endsWith('|1.3') && out.hud.debug === 'none' && out.hud.cross === 'none'
  && Object.values(out.overflow).every((o) => o.panelRight <= o.vw + 1 && !o.docScrollX) && out.afterReload.hc && out.afterReload.ui === '1.2' && out.dialog && out.dialogClosed && errors.length === 0;
console.log(ok ? 'UI OK' : 'UI FAIL');
await browser.close(); server.close(); process.exit(ok ? 0 : 1);
