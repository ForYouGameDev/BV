import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnimalAudio, PROFILES, CATEGORIES } from '../src/audio/animals.js';

const mkSound = (have = []) => { const played = []; return { played, has: (n) => have.includes(n), hasAnimalFiles: () => have.length > 0, play3d: (n, o) => played.push([n, o]) }; };
const wolf = (o = {}) => ({ x: 5, y: 40, z: 0, state: 'wander', sp: { id: 'wolf', arch: 'quad', water: false }, ...o });

test('profiles use only known categories and match the folder structure', () => {
  for (const [sp, folders] of Object.entries(PROFILES)) for (const [f, e] of Object.entries(folders)) assert.ok(CATEGORIES.includes(e.cat), `${sp}/${f}`);
  assert.deepEqual(Object.keys(PROFILES.wolf).sort(), ['footsteps', 'growl', 'howl', 'idle']);
  assert.deepEqual(Object.keys(PROFILES.dolphin).sort(), ['clicks', 'swimming', 'whistles']);
});

test('without any sound files animals are completely silent (no errors)', () => {
  const s = mkSound([]), a = createAnimalAudio({ sound: s });
  for (let i = 0; i < 200; i++) a.update(0.1, [wolf({ x: 5 + i * 0.1 })], { x: 0, y: 40, z: 0, night: true }, i * 0.1);
  assert.equal(s.played.length, 0);
});

test('a wolf with footstep files plays them while it moves, with a cooldown and 3D position', () => {
  const s = mkSound(['animal_wolf_footsteps']), a = createAnimalAudio({ sound: s }), w = wolf();
  for (let i = 0; i < 100; i++) { w.x = 5 + i * 0.2; a.update(0.1, [w], { x: 0, y: 40, z: 0, night: false }, i * 0.1); }
  assert.ok(s.played.length >= 5 && s.played.length < 40, `plays ${s.played.length}`);
  assert.equal(s.played[0][0], 'animal_wolf_footsteps'); assert.ok('x' in s.played[0][1]);
});

test('creature volume 0 mutes everything; setVolume restores', () => {
  const s = mkSound(['animal_wolf_footsteps']), a = createAnimalAudio({ sound: s, volume: 0 }), w = wolf();
  for (let i = 0; i < 50; i++) { w.x += 0.3; a.update(0.1, [w], { x: 0, y: 40, z: 0 }, i * 0.1); }
  assert.equal(s.played.length, 0);
  a.setVolume(1); for (let i = 0; i < 50; i++) { w.x += 0.3; a.update(0.1, [w], { x: 0, y: 40, z: 0 }, 5 + i * 0.1); }
  assert.ok(s.played.length > 0);
});

test('new species can be registered at runtime', () => {
  const s = mkSound(['animal_tiger_roar']), a = createAnimalAudio({ sound: s });
  a.register('tiger', { roar: { cat: 'vocal', every: [1, 2], ref: 10, max: 140 } });
  const t = { x: 3, y: 40, z: 0, state: 'wander', sp: { id: 'tiger', arch: 'quad', water: false } };
  for (let i = 0; i < 300; i++) a.update(0.1, [t], { x: 0, y: 40, z: 0, night: false }, i * 0.1);
  assert.ok(s.played.some((p) => p[0] === 'animal_tiger_roar'));
});
