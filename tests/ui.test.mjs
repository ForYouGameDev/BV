import test from 'node:test'; import assert from 'node:assert/strict';
import { cleanUi, UI_DEFAULTS } from '../src/ui/settings-ui.js';
test('cleanUi clamps, validates and fills defaults', () => {
  assert.deepEqual(cleanUi(undefined), UI_DEFAULTS); assert.deepEqual(cleanUi('x'), UI_DEFAULTS);
  const c = cleanUi({ scale: 9, text: -1, btn: NaN, btnOpacity: 0.5, contrast: 'yes', motion: true, debug: false });
  assert.equal(c.scale, 1.4); assert.equal(c.text, 0.9); assert.equal(c.btn, 1); assert.equal(c.btnOpacity, 0.5); assert.equal(c.contrast, false); assert.equal(c.motion, true); assert.equal(c.debug, false);
});
