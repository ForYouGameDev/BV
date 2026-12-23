import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCharacter, triangleCount, drawCalls, disposeCharacterCaches } from '../src/characters/model.js';
import { PARTS, faceRects, ATLAS_W, ATLAS_H } from '../src/characters/skins.js';
import { thirdPersonPosition } from '../src/player/view.js';
import { ID } from '../src/blocks/registry.js';

test('face rects stay inside the atlas and never overlap each other', () => {
  const used = new Uint8Array(ATLAS_W * ATLAS_H);
  for (const part of Object.keys(PARTS)) for (const [x, y, w, h] of Object.values(faceRects(part))) {
    assert.ok(x >= 0 && y >= 0 && x + w <= ATLAS_W && y + h <= ATLAS_H, `${part} out of atlas`);
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { assert.equal(used[j * ATLAS_W + i], 0, `${part} overlaps at ${i},${j}`); used[j * ATLAS_W + i] = 1; }
  }
});

test('characters are small: few triangles and draw calls, one shared material', () => {
  for (const kind of ['male', 'female']) {
    const c = createCharacter({ kind });
    assert.ok(drawCalls(c) <= 10, `${kind} draw calls ${drawCalls(c)}`);
    assert.ok(triangleCount(c) < 800, `${kind} triangles ${triangleCount(c)}`);
    const mats = new Set(); c.root.traverse((o) => o.isMesh && mats.add(o.material));
    assert.equal(mats.size, 1);
    c.dispose();
  }
});

test('UVs are inside 0..1 and normals point outwards from each box', () => {
  const c = createCharacter({ kind: 'female' });
  c.root.traverse((o) => {
    if (!o.isMesh) return;
    const uv = o.geometry.attributes.uv.array; for (const v of uv) assert.ok(v >= 0 && v <= 1);
    const pos = o.geometry.attributes.position.array, idx = o.geometry.index.array, nor = o.geometry.attributes.normal.array;
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, d] = [idx[t], idx[t + 1], idx[t + 2]].map((i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
      const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
      const given = new THREE.Vector3(nor[idx[t] * 3], nor[idx[t] * 3 + 1], nor[idx[t] * 3 + 2]);
      assert.ok(n.dot(given) > 0.99, 'winding disagrees with normal');
    }
  });
});

test('geometry is shared between characters of one kind', () => {
  const a = createCharacter({ kind: 'male' }), b = createCharacter({ kind: 'male' });
  assert.equal(a.parts.head.children[0].geometry, b.parts.head.children[0].geometry);
  a.dispose(); b.dispose(); disposeCharacterCaches();
});

test('walking swings opposite arms and legs, sitting folds the legs forward (-z)', () => {
  const c = createCharacter({ kind: 'male' });
  for (let i = 0; i < 30; i++) c.update(1 / 30, { speed: 4.3, onGround: true });
  const p = c.parts;
  assert.ok(p.legR.rotation.x * p.legL.rotation.x <= 0 && p.armR.rotation.x * p.armL.rotation.x <= 0);
  assert.ok(p.legR.rotation.x * p.armR.rotation.x <= 0, 'right arm and right leg swing opposite');
  for (let i = 0; i < 60; i++) c.update(1 / 30, { sitting: true });
  assert.ok(p.legR.rotation.x > 1.3);
  const v = new THREE.Vector3(0, -1, 0).applyEuler(new THREE.Euler(p.legR.rotation.x, 0, 0));
  assert.ok(v.z < -0.9, 'shin points forward');
});

test('far characters stop animating and are hidden at long range', () => {
  const c = createCharacter({ kind: 'female' });
  assert.equal(c.lodFor(10), 0); assert.equal(c.lodFor(30), 1); assert.equal(c.lodFor(60), 2); assert.equal(c.lodFor(120), 3);
  c.setLod(3); assert.equal(c.root.visible, false);
});

test('third-person camera sits behind the player and is stopped by walls', () => {
  const open = { get: () => ID.air };
  const player = { pos: { x: 0, y: 10, z: 0 }, eye: 1.62, yaw: 0, pitch: 0 };
  const p = thirdPersonPosition(player, open, 4);
  assert.ok(p.z > 3 && Math.abs(p.x) < 1e-6, 'yaw 0 looks to -z, camera is at +z');
  const wall = { get: (x, y, z) => (z >= 2 ? ID.stone : ID.air) };
  assert.ok(thirdPersonPosition(player, wall, 4).z < 2, 'stopped before the wall');
  const front = thirdPersonPosition(player, open, 4, true);
  assert.ok(front.z < -3, 'front view is ahead of the player');
});
