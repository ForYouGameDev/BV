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

## NOT implemented
Light propagation / real dynamic lights (torch and lamp are only full-bright emissive blocks), bloom and its settings, lanterns, campfires, doors/stairs/slabs/fences/orientation, hand-held item model and tool animation (only the arm swing), equipment slots, sleeping, aquatic harvesting, biome-specific resource variants, occlusion culling, phone/low-end measurements, before/after draw-call comparison.
