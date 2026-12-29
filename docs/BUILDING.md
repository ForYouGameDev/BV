# Building Mode (milestone 1)

Open with the **Build** button (top right, Creative and Survival). Files: `src/build/shapes.js`, `edit.js`, `clipboard.js`, `src/ui/build-ui.js`.

## Implemented and tested
- Mass tools: wall (W x H), floor/ceiling (W x L), rectangle outline, box, hollow box, cylinder (solid/hollow), straight stairs (stepped or solid), gable roof (with overhang), hip roof, line (A to B). Dimensions up to 128, hard cap of 16384 cells per operation.
- Anchor follows the crosshair until you tap **Lock anchor**; **Turn** rotates the build direction. The preview is ONE pooled InstancedMesh (max 4096 cubes, green = ok, red = blocked/missing) and shows the block count.
- One operation = one batch: only touched chunks are marked dirty (tested: 20x5 wall = 100 blocks, 12 ms in the browser test). Occupied cells are skipped (Creative: optional Replace). Bedrock is protected, unloaded chunks and cells out of range (64 m) are skipped.
- Undo / Redo (40 steps), also by keys Enter (build), U, I while the panel is open.
- Survival: the whole operation is refused unless every material is available; consumed exactly; undo refunds (refused if the inventory is full); oriented variants cost the base item, a door's upper half is free.
- Selection (Sel A / Sel B box), Copy, Delete (Creative; confirmation above 400 blocks), Rotate, Mirror X/Z, Paste. Stairs and doors keep their facing when rotated or mirrored.
- Blueprints: RLE + block-key palette; library in localStorage (30 entries), Export/Import as text; bad data is rejected.
- Everything uses voxels.set, so it is saved with the world (browser test: wall, house, door and pasted copy survive CONTINUE).

## NOT done yet (honest)
- The 100+ block library with categories, search, favorites (only existing blocks + stairs/slabs/fence/door/lantern/campfire exist), roof/corner/arch/railing/pillar shapes, colored blocks, windows, stained glass, sliding/double doors, trapdoors, ladders, shutters.
- All furniture (beds, sofas, kitchen, bathroom...), sitting/sleeping animations, door open/close animation (doors snap).
- Starter templates (houses, barn, tower...); only the tools to make and save your own.
- Farming/garden/landscaping objects, terrain-aware placement, pools, fountains.
- Touch selection handles / drag / pinch, mass tools do not set the orientation of stairs (they place the north variant), slabs in mass tools are bottom only.
- Combined static meshes / occlusion culling / LOD for structures (the existing chunk mesher already merges full blocks).
- No phone test; panel was only checked at 480x270 in a desktop browser.
