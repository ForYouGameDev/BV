import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSurvival } from '../src/survival/game.js';
import { createPlayer } from '../src/player/player.js';
import { ITEM } from '../src/survival/items.js';
import { ID } from '../src/blocks/registry.js';

function world(top = 10, id = ID.dirt) {
  const edits = new Map();
  return {
    isLoaded: () => true, edits,
    get: (x, y, z) => { const k = `${x},${y},${z}`; if (edits.has(k)) return edits.get(k); return y <= top ? (y === top ? id : ID.stone) : ID.air; },
    set(x, y, z, v) { edits.set(`${x},${y},${z}`, v); return new Set(['0,0']); },
  };
}
const mk = (w) => { const s = createSurvival({ scene: new THREE.Scene(), voxels: w, rng: () => 0.5 }); const p = createPlayer({ x: 0.5, y: 11, z: 0.5 }); p.pitch = -1.45; p.onGround = true; return [s, p]; };
const mineFor = (s, p, secs) => { let keys = null; for (let t = 0; t < secs && !keys; t += 0.05) keys = s.mine(0.05, true, p); return keys; };

test('mining dirt by hand: takes time, removes the block, drops an item that gets collected', () => {
  const w = world(); const [s, p] = mk(w);
  assert.equal(s.mine(0.05, true, p), null, 'not instant');
  assert.ok(mineFor(s, p, 3), 'dirt breaks within 3 s'); assert.equal(w.get(0, 10, 0), ID.air);
  assert.equal(s.drops.count, 1);
  for (let i = 0; i < 40; i++) s.update(0.05, p, {});
  assert.equal(s.inv.count(ID.dirt), 1, 'collected'); assert.equal(s.drops.count, 0);
});
test('stone needs a pickaxe: by hand no drop, wood pickaxe gives cobblestone and loses 1 durability', () => {
  const w = world(10, ID.stone); const [s, p] = mk(w);
  mineFor(s, p, 12); assert.equal(w.get(0, 10, 0), ID.air); assert.equal(s.drops.count, 0, 'bare hands: nothing');
  const w2 = world(10, ID.stone); const [s2, p2] = mk(w2); s2.inv.add(ITEM.wood_pickaxe); s2.inv.selected = 0;
  assert.ok(mineFor(s2, p2, 4)); for (let i = 0; i < 40; i++) s2.update(0.05, p2, {});
  assert.equal(s2.inv.count(ID.cobblestone), 1); assert.equal(s2.inv.slots[0].dur, 58);
});
test('tool durability reaches zero and the tool breaks', () => {
  const w = world(10, ID.stone); const [s, p] = mk(w); s.inv.add(ITEM.wood_pickaxe); s.inv.slots[0].dur = 1;
  mineFor(s, p, 4); assert.equal(s.inv.slots[0], null); assert.ok(s.events.some((e) => e.type === 'tool_broke'));
});
test('placing consumes exactly one item, empty hand places nothing, cannot place inside the player', () => {
  const w = world(); const [s, p] = mk(w);
  assert.equal(s.useItem(p), null, 'nothing selected'); s.inv.add(ID.cobblestone, 2); p.pitch = -0.5;
  const r = s.useItem(p); assert.ok(r.keys); assert.equal(w.get(...r.spot), ID.cobblestone); assert.equal(s.inv.count(ID.cobblestone), 1);
  const w2 = world(); const [s2, p2] = mk(w2); p2.pos.y = 11; p2.pitch = -1.45; s2.inv.add(ID.stone, 1);
  const h = s2.preview(p2); assert.ok(h); assert.equal(h.valid, false, 'target spot (0,11,0) overlaps the player');
  assert.equal(s2.useItem(p2), null); assert.equal(s2.inv.count(ID.stone), 1, 'not consumed on failure');
});
test('full inventory: drops stay in the world, nothing is lost; freeing a slot collects them', () => {
  const w = world(); const [s, p] = mk(w);
  for (let i = 0; i < 36; i++) s.inv.add(ID.sand, 64); s.inv.slots[5] = { id: ID.stone, count: 64 };
  mineFor(s, p, 3); for (let i = 0; i < 60; i++) s.update(0.05, p, {});
  assert.equal(s.drops.count, 1, 'dirt waits on the ground'); s.inv.slots[5] = null;
  for (let i = 0; i < 40; i++) s.update(0.05, p, {}); assert.equal(s.drops.count, 0); assert.equal(s.inv.count(ID.dirt), 1);
});
test('eating: food restores hunger and is consumed; full hunger keeps the food', () => {
  const w = world(); const [s, p] = mk(w); s.inv.add(ITEM.apple, 2);
  assert.ok(!s.useItem(p)?.ate, 'full hunger: not eaten'); assert.equal(s.inv.count(ITEM.apple), 2);
  s.stats.hunger = 10; assert.equal(s.useItem(p).ate, ITEM.apple); assert.equal(s.inv.count(ITEM.apple), 1); assert.equal(s.stats.hunger, 14);
});
test('stations open instead of placing; chest/furnace contents persist through save/load and spill when broken', () => {
  const w = world(10, ID.chest); const [s, p] = mk(w);
  const o = s.useItem(p); assert.deepEqual([o.open, o.pos], ['chest', [0, 10, 0]]);
  const e = s.entityAt(0, 10, 0); e.inv.add(ID.gold_ore, 5);
  const data = JSON.parse(JSON.stringify(s.serialize())); const [s2] = mk(world(10, ID.chest)); assert.ok(s2.load(data)); assert.equal(s2.entityAt(0, 10, 0).inv.count(ID.gold_ore), 5);
  mineFor(s, p, 5); assert.equal(s.ents.size, 0); assert.ok(s.drops.list.some((d) => d.id === ID.gold_ore && d.count === 5), 'contents spilled');
  const wf = world(10, ID.furnace); const [sf, pf] = mk(wf); const fe = sf.entityAt(0, 10, 0); fe.furnace.put('input', ID.iron_ore, 1); fe.furnace.put('fuel', ITEM.coal, 1);
  for (let i = 0; i < 260; i++) sf.update(0.05, pf, {}); assert.equal(fe.furnace.output?.id, ITEM.iron_ingot, 'furnace ticks while the player is around');
});
test('save/load keeps inventory, stats and ignores garbage', () => {
  const w = world(); const [s] = mk(w); s.inv.add(ID.stone, 30); s.inv.add(ITEM.iron_axe); s.stats.health = 7; s.stats.hunger = 12; s.inv.selected = 4;
  const [t] = mk(w); assert.ok(t.load(JSON.parse(JSON.stringify(s.serialize())))); assert.equal(t.inv.count(ID.stone), 30); assert.equal(t.stats.health, 7); assert.equal(t.inv.selected, 4);
  assert.ok(t.load({ inv: 5, stats: 'x', ents: [[1, 2], 'bad', [0, 0, 0, 'chest', null]] })); assert.equal(t.inv.totalItems(), 0);
  assert.equal(t.load(null), false);
});
test('drop pool never exceeds its cap (excess is refused, not lost silently)', () => {
  const w = world(); const [s] = mk(w); let ok = 0; for (let i = 0; i < 200; i++) if (s.drops.spawn(i % 2 ? ID.dirt : ID.sand, 1, i * 3, 20, 0)) ok++;
  assert.ok(s.drops.count <= 96 && ok <= 96);
});
