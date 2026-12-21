import test from 'node:test';
import assert from 'node:assert/strict';
import { CHUNK, HEIGHT, SEA } from '../src/core/config.js';
import { BLOCKS, ID } from '../src/blocks/registry.js';
import { TILE_NAMES } from '../src/blocks/atlas.js';
import { blockIndex, createGenerator } from '../src/terrain/generator.js';
import { createVoxels } from '../src/world/voxels.js';
import { FACES, meshChunk } from '../src/world/mesher.js';
import { raycast } from '../src/player/raycast.js';
import { collides, moveAndCollide } from '../src/player/physics.js';
import { createPlayer, updatePlayer } from '../src/player/player.js';
import { breakBlock, placeBlock } from '../src/player/interaction.js';

const empty = () => new Uint8Array(CHUNK * CHUNK * HEIGHT);
/** Flat stone floor whose top surface is at y = 10, over a 3x3 chunk area. */
function flatWorld() {
  const v = createVoxels();
  for (let cz = -1; cz <= 1; cz++) {
    for (let cx = -1; cx <= 1; cx++) {
      const d = empty();
      for (let y = 0; y < 10; y++) d.fill(ID.stone, blockIndex(0, y, 0), blockIndex(0, y + 1, 0));
      v.add(cx, cz, d);
    }
  }
  return v;
}
const idle = { forward: 0, strafe: 0, jump: false, sprint: false, crouch: false };
const run = (p, v, input, seconds) => { for (let i = 0; i < seconds * 60; i++) updatePlayer(p, input, v, 1 / 60); };

test('registry ids match their slots and every texture exists', () => {
  BLOCKS.forEach((b, i) => {
    assert.equal(b.id, i);
    b.tex.forEach((t) => assert.ok(TILE_NAMES.includes(t), t));
  });
});

test('same seed gives the same world, different seed differs', () => {
  const a = createGenerator('alpha').generateChunk(3, -2);
  assert.deepEqual(a, createGenerator('alpha').generateChunk(3, -2));
  assert.notDeepEqual(a, createGenerator('beta').generateChunk(3, -2));
});

test('terrain has bedrock, water, caves, trees, mountains and varied surfaces', () => {
  const g = createGenerator('features');
  const seen = new Set();
  let caveAir = 0, low = HEIGHT, high = 0;
  for (let cz = -20; cz <= 20; cz += 2) {
    for (let cx = -20; cx <= 20; cx += 2) {
      const d = g.generateChunk(cx, cz);
      d.forEach((id) => seen.add(id));
      assert.equal(d[blockIndex(0, 0, 0)], ID.bedrock);
      const h = g.heightAt(cx * CHUNK, cz * CHUNK);
      for (let y = 4; y < h - 6; y++) if (d[blockIndex(0, y, 0)] === ID.air) caveAir++;
    }
  }
  // Mountain ranges are wider than the chunk sample, so probe heights further out.
  for (let x = -1500; x < 1500; x += 25) {
    for (let z = -1500; z < 1500; z += 25) {
      const h = g.heightAt(x, z);
      low = Math.min(low, h); high = Math.max(high, h);
    }
  }
  for (const k of ['dirt', 'stone', 'sand', 'water', 'oak_log']) assert.ok(seen.has(ID[k]), k);
  assert.ok(['grass', 'grass_meadow', 'grass_cherry', 'grass_autumn'].some((k) => seen.has(ID[k])), 'a grass block');
  assert.ok([...seen].some((i) => BLOCKS[i].name.includes('Leaves')), 'leaves');
  assert.ok(caveAir > 0, 'caves');
  assert.ok(low < SEA && high > 70, `heights ${low}..${high}`);
});

test('spawn point is dry and unobstructed', () => {
  for (const seed of ['1', '2', '3', '4', '5']) {
    const g = createGenerator(seed), s = g.findSpawn(), v = createVoxels();
    const cx = Math.floor(s.x / CHUNK), cz = Math.floor(s.z / CHUNK);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) v.add(cx + dx, cz + dz, g.generateChunk(cx + dx, cz + dz));
    assert.ok(s.y > SEA);
    assert.equal(collides(v, s, 1.8), false, seed);
  }
});

test('face winding matches the outward normal', () => {
  for (const { n, u, v } of FACES) {
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    assert.ok(cross.every((c, i) => c === n[i]), `${n}`);
  }
});

test('mesher culls hidden faces, including across chunk borders', () => {
  const data = empty();
  data[blockIndex(5, 5, 5)] = ID.stone;
  const only = (dx, dz) => (dx === 0 && dz === 0 ? data : empty());
  assert.equal(meshChunk(only).solid.index.length, 36);
  data[blockIndex(6, 5, 5)] = ID.stone;
  assert.equal(meshChunk(only, { greedy: false }).solid.index.length, 60); // 10 faces, none hidden between the cubes
  assert.equal(meshChunk(only).solid.index.length, 36); // greedy merges them into one 2x1x1 box (6 quads)

  const a = empty(), b = empty();
  a[blockIndex(15, 5, 5)] = ID.stone;
  b[blockIndex(0, 5, 5)] = ID.stone;
  const pair = (dx, dz) => (dz !== 0 ? empty() : dx === 0 ? a : dx === 1 ? b : empty());
  assert.equal(meshChunk(pair).solid.index.length, 30); // the face against the neighbouring chunk's block is hidden
});

test('water goes to its own transparent buffer', () => {
  const data = empty();
  data[blockIndex(5, 5, 5)] = ID.water;
  const mesh = meshChunk((dx, dz) => (dx || dz ? empty() : data));
  assert.equal(mesh.solid.index.length, 0);
  assert.equal(mesh.water.index.length, 36);
});

test('edits survive chunk unload and report neighbour chunks', () => {
  const v = flatWorld();
  assert.deepEqual(v.set(0, 10, 0, ID.bricks).sort(), ['-1,-1', '-1,0', '0,-1', '0,0']);
  assert.deepEqual(v.set(8, 10, 8, ID.bricks), ['0,0']);
  v.remove('0,0');
  v.add(0, 0, empty());
  assert.equal(v.get(0, 10, 0), ID.bricks);
});

test('raycast reports the block and the face that was hit', () => {
  const hit = raycast(flatWorld(), { x: 0.5, y: 12, z: 0.5 }, { x: 0, y: -1, z: 0 }, 6);
  assert.deepEqual(hit.block, [0, 9, 0]);
  assert.deepEqual(hit.normal, [0, 1, 0]);
});

test('player falls, lands, walks, jumps and is stopped by walls', () => {
  const v = flatWorld(), p = createPlayer({ x: 0.5, y: 14, z: 0.5 });
  run(p, v, idle, 2);
  assert.ok(p.onGround && Math.abs(p.pos.y - 10) < 0.01, `y=${p.pos.y}`);

  for (let x = -3; x <= 3; x++) { v.set(x, 10, -4, ID.stone); v.set(x, 11, -4, ID.stone); }
  run(p, v, { ...idle, forward: 1 }, 2);
  assert.ok(Math.abs(p.pos.z - (-2.7)) < 0.01, `z=${p.pos.z}`);

  let peak = p.pos.y;
  for (let i = 0; i < 40; i++) { updatePlayer(p, { ...idle, jump: true }, v, 1 / 60); peak = Math.max(peak, p.pos.y); }
  assert.ok(peak > 11.1 && peak < 11.5, `peak=${peak}`);
});

test('fast movement does not tunnel and crouching stops at ledges', () => {
  const v = flatWorld(), p = { x: 0.5, y: 40, z: 0.5 };
  moveAndCollide(v, p, { x: 0, y: -100, z: 0 }, 1.8);
  assert.ok(Math.abs(p.y - 10) < 0.01);

  for (let x = -4; x <= 4; x++) for (let z = -8; z <= -2; z++) v.set(x, 9, z, ID.air);
  const sneaker = createPlayer({ x: 0.5, y: 10, z: 0.5 });
  run(sneaker, v, idle, 0.2);
  run(sneaker, v, { ...idle, forward: 1, crouch: true }, 4);
  assert.ok(sneaker.pos.y > 9.99 && sneaker.pos.z < -0.9, JSON.stringify(sneaker.pos));
});

test('break and place obey bedrock, player overlap and reach', () => {
  const v = flatWorld(), p = createPlayer({ x: 0.5, y: 10, z: 0.5 });
  p.pitch = -1.55;
  assert.equal(placeBlock(p, v, ID.bricks), null, 'cannot place inside the player');
  assert.ok(breakBlock(p, v));
  assert.equal(v.get(0, 9, 0), ID.air);
  p.pitch = -0.75;
  assert.ok(placeBlock(p, v, ID.bricks));
  p.pitch = 1.5;
  assert.equal(breakBlock(p, v), null, 'nothing in reach');
  v.set(0, 8, 0, ID.bedrock);
  p.pitch = -1.55;
  assert.equal(breakBlock(p, v), null, 'bedrock');
});
