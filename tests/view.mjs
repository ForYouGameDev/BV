/** Browser: Play from the menu, V toggles first/third person, and breaking/placing still works from the eye. node tests/view.mjs */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { serve, launch, openGame, root } from './helpers.mjs';
const out = path.join(root, 'test-results', 'menu'); await mkdir(out, { recursive: true });
const { server, url } = await serve(); const errors = [];
try {
  const browser = await launch();
  const page = await openGame(browser, url, errors, { seed: 'view', radius: 3, viewport: { width: 640, height: 360 } });
  await page.waitForTimeout(4000);
  const r = await page.evaluate(async () => {
    const bv = globalThis.__blockverse(), s = bv.session, p = s.player, { target, breakBlock, placeBlock } = await import('/src/player/interaction.js');
    p.flying = false; p.pitch = -1.2; p.yaw = 0.4;
    const out = {};
    out.menuAfterPlay = s.menu === false && bv.menuScene() === null;
    out.viewFirst = bv.viewMode();
    dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
    await new Promise((res) => setTimeout(res, 1500));
    out.viewThird = bv.viewMode();
    const eye = { x: p.pos.x, y: p.pos.y + p.eye, z: p.pos.z }, c = bv.camera.position;
    out.camDistance = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
    out.avatarVisible = bv.avatar().character.root.visible;
    const hit = target(p, s.voxels);
    out.hit = Boolean(hit);
    if (hit) {
      const id = s.voxels.get(...hit.block);
      out.broke = Boolean(breakBlock(p, s.voxels)) && s.voxels.get(...hit.block) !== id;
      const spot = target(p, s.voxels);
      out.placed = spot ? Boolean(placeBlock(p, s.voxels, 16)) : false;
    }
    dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' })); // -> front
    dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' })); // -> first
    await new Promise((res) => setTimeout(res, 800));
    out.viewBack = bv.viewMode(); out.avatarHiddenFirst = !bv.avatar().character.root.visible;
    return out;
  });
  console.log(JSON.stringify(r));
  assert.equal(r.menuAfterPlay, true); assert.equal(r.viewFirst, 'first'); assert.equal(r.viewThird, 'third');
  assert.ok(r.camDistance > 1.5 && r.camDistance < 4.2, `camera distance ${r.camDistance}`);
  assert.equal(r.avatarVisible, true); assert.equal(r.hit, true); assert.equal(r.broke, true); assert.equal(r.placed, true);
  assert.equal(r.viewBack, 'first'); assert.equal(r.avatarHiddenFirst, true);
  await page.evaluate(() => { localStorage.setItem('bv.view', 'third'); });
  console.log('errors:', errors); assert.equal(errors.length, 0);
  await browser.close();
  console.log('view test OK');
} finally { server.close(); }
