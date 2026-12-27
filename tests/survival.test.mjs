import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEM, ITEMS, stackLimit } from '../src/survival/items.js';
import { createInventory, HOTBAR_SIZE } from '../src/survival/inventory.js';
import { canHarvest, mineTime, dropsFor, wearsTool } from '../src/survival/mining.js';
import { RECIPES, registerRecipe, craft, canCraft, missing } from '../src/survival/recipes.js';
import { createFurnace, SMELT_TIME } from '../src/survival/furnace.js';
import { createStats } from '../src/survival/stats.js';
import { ID, BLOCKS } from '../src/blocks/registry.js';
import { createGenerator } from '../src/terrain/generator.js';

const tool = (key) => ({ id: ITEM[key], count: 1, dur: ITEMS[ITEM[key]].tool.dur });

test('inventory: stacking, limits, overflow returns the leftover (nothing is lost)', () => {
  const inv = createInventory(); assert.equal(inv.add(ID.dirt, 100), 0); assert.equal(inv.count(ID.dirt), 100);
  assert.equal(inv.slots[0].count, 64); assert.equal(inv.slots[1].count, 36);
  const small = createInventory(2); assert.equal(small.add(ID.stone, 200), 200 - 128); assert.equal(small.totalItems(), 128);
  assert.equal(small.add(ITEM.wood_pickaxe, 1), 1, 'full inventory: tool does not fit'); assert.ok(!small.canAdd(ID.stone, 1));
  assert.equal(inv.add(ITEM.wood_pickaxe, 2), 0); assert.equal(inv.slots.filter((s) => s?.id === ITEM.wood_pickaxe).length, 2, 'tools never stack');
});
test('inventory: remove is all-or-nothing, move merges/swaps, split halves, sort merges', () => {
  const inv = createInventory(); inv.add(ID.stone, 10); inv.add(ID.dirt, 5);
  assert.equal(inv.remove(ID.stone, 11), false); assert.equal(inv.count(ID.stone), 10); assert.equal(inv.remove(ID.stone, 4), true); assert.equal(inv.count(ID.stone), 6);
  assert.equal(inv.remove(ID.stone, -1), false); assert.equal(inv.remove(ID.stone, 1.5), false);
  inv.move(0, 1); assert.equal(inv.slots[0].id, ID.dirt); assert.equal(inv.slots[1].id, ID.stone);
  inv.slots[5] = { id: ID.dirt, count: 3 }; inv.move(5, 0); assert.equal(inv.slots[0].count, 8); assert.equal(inv.slots[5], null);
  assert.ok(inv.split(0)); assert.equal(inv.slots[0].count, 4); assert.equal(inv.count(ID.dirt), 8);
  const s = createInventory(); s.slots[12] = { id: ID.sand, count: 3 }; s.slots[20] = { id: ID.sand, count: 4 }; s.slots[15] = { id: ID.dirt, count: 1 }; s.sort();
  assert.equal(s.count(ID.sand), 7); assert.equal(s.slots.filter((x) => x?.id === ID.sand).length, 1); assert.equal(s.slots[HOTBAR_SIZE].id, ID.dirt);
});
test('inventory: serialize/load round-trips, bad data is rejected, durability kept', () => {
  const inv = createInventory(); inv.add(ID.stone, 20); inv.add(ITEM.iron_pickaxe); inv.slots[1].dur = 77; inv.selected = 3;
  const copy = createInventory(); assert.ok(copy.load(JSON.parse(JSON.stringify(inv.serialize())))); assert.equal(copy.count(ID.stone), 20); assert.equal(copy.slots[1].dur, 77); assert.equal(copy.selected, 3);
  const bad = createInventory(); assert.equal(bad.load({ slots: [[9999, 1, 0]], selected: 0 }), false); assert.equal(bad.totalItems(), 0);
  assert.equal(bad.load({ slots: Array(36).fill([ID.stone, 999, 0]), selected: 99 }), true); assert.equal(bad.totalItems(), 0, 'illegal counts dropped');
});

test('mining: hand cannot harvest stone, wood pickaxe can; iron needs stone, gold/diamond need iron', () => {
  assert.deepEqual(dropsFor(ID.stone, null), []); assert.deepEqual(dropsFor(ID.stone, tool('wood_pickaxe')), [{ id: ITEM.cobblestone, count: 1 }]);
  assert.equal(canHarvest(ID.coal_ore, tool('wood_pickaxe')), true);
  assert.equal(canHarvest(ID.iron_ore, tool('wood_pickaxe')), false); assert.equal(canHarvest(ID.iron_ore, tool('stone_pickaxe')), true);
  assert.equal(canHarvest(ID.diamond_ore, tool('stone_pickaxe')), false); assert.equal(canHarvest(ID.diamond_ore, tool('iron_pickaxe')), true);
  assert.equal(canHarvest(ID.obsidian, tool('iron_pickaxe')), false); assert.equal(canHarvest(ID.obsidian, tool('diamond_pickaxe')), true);
  assert.equal(canHarvest(ID.dirt, null), true); assert.equal(canHarvest(ID.oak_log, null), true);
  assert.deepEqual(dropsFor(ID.diamond_ore, tool('iron_pickaxe')), [{ id: ITEM.diamond, count: 1 }]);
  assert.deepEqual(dropsFor(ID.iron_ore, tool('stone_pickaxe')), [{ id: ID.iron_ore, count: 1 }]);
});
test('mining time: right tool is faster, better tier is faster, wrong tool for stone is slow, bedrock/water never break', () => {
  assert.ok(mineTime(ID.stone, tool('stone_pickaxe')) < mineTime(ID.stone, tool('wood_pickaxe')));
  assert.ok(mineTime(ID.stone, tool('wood_pickaxe')) < mineTime(ID.stone, null)); assert.ok(mineTime(ID.stone, null) > 5);
  assert.ok(mineTime(ID.oak_log, tool('iron_axe')) < mineTime(ID.oak_log, null)); assert.ok(mineTime(ID.dirt, tool('iron_shovel')) < mineTime(ID.dirt, tool('iron_axe')));
  assert.equal(mineTime(ID.bedrock, tool('diamond_pickaxe')), Infinity); assert.equal(mineTime(ID.water, null), Infinity);
  assert.ok(mineTime(ID.tall_grass, null) <= 0.1);
  assert.equal(wearsTool(ID.stone, tool('wood_pickaxe')), true); assert.equal(wearsTool(ID.dirt, null), false);
});
test('drops cover every resource category and match real items', () => {
  const r = () => 0.01, hand = null, pick = tool('iron_pickaxe');
  const cases = { grass: 'dirt', dirt: 'dirt', sand: 'sand', gravel: 'gravel', oak_log: 'oak_log', birch_log: 'birch_log', clay: 'clay', snow: 'snow', bricks: 'bricks', glass: 'glass', poppy: 'poppy', mushroom_red: 'mushroom_red', coal_ore: 'coal', gold_ore: 'gold_ore', copper_ore: 'copper_ore', crafting_table: 'crafting_table', torch: 'torch', cactus: 'cactus' };
  for (const [k, item] of Object.entries(cases)) { const d = dropsFor(ID[k], pick, r); assert.deepEqual(d, [{ id: ITEM[item], count: 1 }], k); }
  assert.deepEqual(dropsFor(ID.tall_grass, hand, r), [{ id: ITEM.seeds, count: 1 }]); assert.equal(dropsFor(ID.ice, pick).length, 0);
  assert.ok(dropsFor(ID.leaves, hand, () => 0.05).some((d) => d.id === ITEM.apple));
  for (const b of BLOCKS) if (b && b.id && Number.isFinite(b.hardness) && b.stack) for (const d of dropsFor(b.id, tool('diamond_pickaxe'), () => 0.4)) assert.ok(ITEMS[d.id], `${b.key} drops unknown item`);
});

test('crafting: planks -> sticks -> table -> pickaxe consumes exact quantities and needs the table', () => {
  const inv = createInventory(); inv.add(ID.oak_log, 3);
  assert.equal(craft(inv, RECIPES.find((r) => r.key === 'oak_planks'), null, 3), 3); assert.equal(inv.count(ID.oak_planks), 12); assert.equal(inv.count(ID.oak_log), 0);
  const find = (k) => RECIPES.find((r) => r.key === k);
  assert.equal(craft(inv, find('sticks'), null, 1), 1); assert.equal(inv.count(ITEM.stick), 4); assert.equal(inv.count(ID.oak_planks), 10);
  assert.equal(canCraft(inv, find('wood_pickaxe'), null), false, 'needs a crafting table'); assert.equal(canCraft(inv, find('wood_pickaxe'), 'table'), true);
  assert.equal(craft(inv, find('wood_pickaxe'), 'table'), 1); assert.equal(inv.count(ID.oak_planks), 7); assert.equal(inv.count(ITEM.stick), 2);
  assert.equal(inv.slots.find((s) => s?.id === ITEM.wood_pickaxe).dur, 59);
  assert.equal(craft(inv, find('wood_pickaxe'), 'table'), 1); assert.equal(craft(inv, find('wood_pickaxe'), 'table'), 0, 'no sticks left'); assert.equal(inv.count(ID.oak_planks), 4);
  assert.equal(craft(inv, find('sticks'), null, -3), 0); assert.equal(craft(inv, find('sticks'), null, 1.5), 0);
});
test('crafting: missing ingredient info, full inventory blocks the craft, torch recipe, future recipes', () => {
  const inv = createInventory(); inv.add(ITEM.coal, 1);
  const torch = RECIPES.find((r) => r.key === 'torch'), m = missing(inv, torch); assert.equal(m.length, 1); assert.equal(m[0].ing.id, ITEM.stick); assert.equal(m[0].have, 0);
  inv.add(ITEM.stick, 1); assert.equal(craft(inv, torch), 1); assert.equal(inv.count(ID.torch), 4);
  const full = createInventory(1); full.slots[0] = { id: ID.dirt, count: 64 }; full.add(ID.oak_log, 0); assert.equal(canCraft(full, RECIPES.find((r) => r.key === 'oak_planks')), false);
  registerRecipe({ key: 'test_x', out: { id: ID.dirt, count: 2 }, in: [{ id: ID.sand, count: 1 }] }); const i2 = createInventory(); i2.add(ID.sand, 1); assert.equal(craft(i2, RECIPES.at(-1)), 1); assert.equal(i2.count(ID.dirt), 2);
  assert.throws(() => registerRecipe({ key: 'torch', out: { id: 1, count: 1 }, in: [{ id: 1, count: 1 }] }));
  for (const r of RECIPES) { assert.ok(ITEMS[r.out.id], r.key); for (const ing of r.in) for (const id of ing.any ?? [ing.id]) assert.ok(ITEMS[id], `${r.key} ingredient`); }
});
test('every tool tier has pickaxe/axe/shovel/sword recipes with the right material', () => {
  for (const t of ['wood', 'stone', 'iron', 'gold', 'diamond']) for (const ty of ['pickaxe', 'axe', 'shovel', 'sword']) assert.ok(RECIPES.find((r) => r.key === `${t}_${ty}`), `${t}_${ty}`);
  const inv = createInventory(); inv.add(ITEM.diamond, 3); inv.add(ITEM.stick, 2); assert.equal(craft(inv, RECIPES.find((r) => r.key === 'diamond_pickaxe'), 'table'), 1); assert.equal(inv.count(ITEM.diamond), 0);
});

test('furnace: smelts with fuel over time, uses fuel, output stacks, rejects bad items, saves/loads progress', () => {
  const f = createFurnace(); assert.equal(f.put('input', ID.iron_ore, 3), 0); assert.equal(f.put('input', ID.dirt, 1), 1); assert.equal(f.put('fuel', ID.stone, 1), 1); assert.equal(f.put('fuel', ITEM.coal, 1), 0);
  f.tick(SMELT_TIME * 0.5); assert.equal(f.output, null); const saved = JSON.parse(JSON.stringify(f.serialize())); const g = createFurnace().load(saved); g.tick(SMELT_TIME * 0.5 + 0.01);
  assert.equal(g.output.id, ITEM.iron_ingot); assert.equal(g.output.count, 1);
  f.tick(SMELT_TIME * 2.6); assert.equal(f.output.count, 3); assert.equal(f.input, null, 'input consumed'); assert.ok(f.fuel === null);
  const no = createFurnace(); no.put('input', ID.sand, 1); no.tick(60); assert.equal(no.output, null, 'no fuel, nothing happens');
  const out = f.takeOutput(); assert.equal(out.count, 3); assert.equal(f.output, null);
});
test('furnace: wood planks burn, fuel is consumed one item at a time, cooking food', () => {
  const f = createFurnace(); f.put('input', ITEM.raw_meat, 2); f.put('fuel', ID.oak_planks, 2); f.tick(25); assert.equal(f.output.id, ITEM.cooked_meat); assert.equal(f.output.count, 2); assert.equal(f.fuel, null);
});

test('stats: fall damage only past 3 blocks, none in water or flying; starvation and regeneration', () => {
  const s = createStats(); s.update(0.1, { y: 60, onGround: false }); s.update(0.1, { y: 50, onGround: false }); s.update(0.1, { y: 50, onGround: true }); assert.equal(s.health, 20 - 7);
  const w = createStats(); w.update(0.1, { y: 80, onGround: false }); w.update(0.1, { y: 40, onGround: false, inWater: true }); w.update(0.1, { y: 40, onGround: true }); assert.equal(w.health, 20);
  const k = createStats(); k.update(0.1, { y: 55, onGround: false }); k.update(0.1, { y: 52, onGround: true }); assert.equal(k.health, 20, '3 block fall is safe');
  const h = createStats(); h.hunger = 0; for (let i = 0; i < 400; i++) h.update(0.5, { y: 40, onGround: true }); assert.equal(h.health, 1, 'starvation stops at 1 heart-half');
  const r = createStats(); r.health = 10; for (let i = 0; i < 100; i++) r.update(0.5, { y: 40, onGround: true }); assert.ok(r.health > 10);
  const d = createStats(); d.damage(25, 'fall'); assert.ok(d.dead && d.health === 0); d.respawn(); assert.ok(!d.dead && d.health === 20);
});
test('stats: eating restores hunger, refuses when full, hunger drains while sprinting, save/load clamps', () => {
  const s = createStats(); assert.equal(s.eat(ITEM.apple), false); s.hunger = 10; assert.equal(s.eat(ITEM.cooked_meat), true); assert.equal(s.hunger, 18); assert.equal(s.eat(ITEM.stick), false);
  const t = createStats(); t.sat = 0; for (let i = 0; i < 200; i++) t.update(0.5, { y: 40, onGround: true, moving: true, sprinting: true }); assert.ok(t.hunger < 20);
  const l = createStats().load({ h: 999, g: -5, s: 'x' }); assert.equal(l.health, 20); assert.equal(l.hunger, 0);
});

test('world generation places every ore type underground, deterministically, and never above y=70', () => {
  const g = createGenerator('ores1'), g2 = createGenerator('ores1'), c = {}, d1 = g.generateChunk(2, 2), d2 = g2.generateChunk(2, 2);
  assert.deepEqual(d1, d2);
  for (const k of ['coal_ore', 'iron_ore', 'copper_ore', 'gold_ore', 'diamond_ore']) { const id = ID[k]; for (let i = 0; i < d1.length; i++) if (d1[i] === id) { c[k] = (c[k] || 0) + 1; const y = Math.floor(i / 256); assert.ok(y <= 70 && y >= 4, `ore at y ${y}`); } }
  for (const k of ['coal_ore', 'iron_ore', 'copper_ore']) assert.ok(c[k] > 0, k);
});
test('survival blocks exist in the registry with atlas tiles', async () => {
  const { tileIndex } = await import('../src/blocks/atlas.js');
  for (const k of ['coal_ore', 'iron_ore', 'copper_ore', 'gold_ore', 'diamond_ore', 'crafting_table', 'furnace', 'chest', 'torch', 'lamp', 'birch_planks', 'pine_planks', 'stone_bricks']) { assert.ok(ID[k] >= 106, k); for (const t of BLOCKS[ID[k]].tex) tileIndex(t); }
  assert.equal(stackLimit(ID.torch), 64);
});
