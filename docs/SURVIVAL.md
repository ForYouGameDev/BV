# Survival mode

Menu: pick **Survival** before NEW WORLD. A saved world keeps the mode it was created in (CONTINUE / Saved worlds resume it). Creative is untouched: no survival object is created there.

## Implemented (node-tested unless marked)
- Mining with progress bar; time depends on block hardness and tool tier/speed; wrong/no tool on stone/ore = slow and no drop.
- Drops: one pooled InstancedMesh (max 96), magnet + pickup, merge of same items, stay on the ground when the inventory is full.
- Inventory 36 slots (9 hotbar), stack limits, tools with durability, split/sort/drop, tap-tap and drag-drop (browser-tested only through the model + UI open/close, not on a phone).
- Crafting registry (`src/survival/recipes.js`, `registerRecipe`), hand recipes and crafting-table recipes, missing-ingredient text.
- Crafting table / furnace (smelting, fuel, cooking) / chest (27 slots): contents persist; spill when broken.
- Health, hunger, fall damage, starvation, regen, lava damage, death + respawn at spawn (items are kept).
- Ores (coal, copper, iron, gold, diamond) as clustered veins by depth.
- Save: inventory, stats, chests, furnaces inside the existing versioned world meta.
- Placement preview box (green valid / red blocked); placing consumes exactly one item.
- Debug line shows real renderer draw calls, triangles, drops, inventory items, chunk rebuilds.

## Lighting and shaped blocks (added)
- Lights: torch, lamp, lantern, campfire. The 8 nearest sources (scan every 0.5 s, plus right after placing/breaking) go to the chunk shader as uniforms: additive, albedo-tinted, quadratic falloff, torch/campfire flicker. No PointLights, no extra draw calls. Weaker in daylight (gain 0.4), full at night/underground. Only in Survival.
- Shaped blocks as box lists (`src/blocks/shapes.js`): oak/cobblestone stairs (4 facings), slabs (bottom/top), oak fence (arms grow towards neighbouring fences/solid blocks), oak door (2 blocks, opens/closes by use), lantern, campfire. Orientation/open state = separate block ids (all < 256, saved like normal blocks). Physics uses the real boxes (stand on a slab, step edge of stairs, open door passable).
- Limits: stairs have no upside-down variant, slabs do not merge into a full block, fence collision is 1 block high (not 1.5), no campfire particles/cooking, no wall torches, doors are not redstone/plate-driven, lights are not occluded by walls (they shine through thin walls), only 8 lights at once.

## NOT implemented
True voxel light propagation (shader lights instead), bloom and its settings, hand-held item model and tool animation (only the arm swing), equipment slots, sleeping, aquatic harvesting, biome-specific resource variants, occlusion culling, phone/low-end measurements, before/after draw-call comparison.
