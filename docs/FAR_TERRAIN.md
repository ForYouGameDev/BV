# Far terrain LOD (rendering optimisation, part 1)

## Audit: what the engine already had (not rewritten)
Greedy meshing and hidden-face removal across chunk borders (`src/world/mesher.js`, regression tests against a reference mesher), worker-based generation and meshing with a priority queue, three.js frustum culling, fog culling of whole chunks, adaptive quality, shadow tiers, profiler/dashboard.
Not present before this update: far terrain, occlusion culling, tree LOD/impostors, instanced vegetation, combined static meshes.

## What this update adds
`src/world/farbuild.js` (worker side) + `src/world/farterrain.js` (manager):
- A quadtree of tiles 32 / 64 / 128 / 256 / 512 m, each an 8x8 heightmap (4 m ... 64 m step) from `generator.farSample`, i.e. the same procedural heights, biome and surface block as the voxel chunks. Colours are the average of the real block textures (forests tinted toward the biome leaf colour), shaded by slope.
- Skirts under every tile edge hide cracks between tiles of different detail. Where far tiles overlap the voxel area they are lowered by up to 1 m (shader) so they never poke through or z-fight.
- Selection only changes when the player enters a new 32 m cell (hysteresis); tiles are cached (700), built one at a time in a dedicated worker, and an old tile stays drawn until all its replacements exist (tested: no coverage lost while builds are pending).
- Voxel data is untouched: far terrain is only a picture. Block edits, caves, saves are unaffected.
- Settings: Pause > Graphics > **Far terrain distance** (0 = off = the original look). Presets: Very Low/Low 0, Medium 384 m, High 640 m, Ultra 1024 m. The distance fog is extended by the same amount, so with it on the voxel edge is no longer hidden in fog.
- Test panel > "Far terrain": reach, tiles drawn/cached/building, tile sizes, triangles, geometry KB, average worker build time (measured values only).

## Measured (software GL in a headless browser, seed "perf", radius 4, far 640 m)
- Canyon, raised camera: draw calls 56 -> 126, triangles 34k -> 57k (far tiles: 117 drawn, 29,952 triangles, ~163 KB geometry, average build 12 ms in the worker). Alpine on the ground: 57 -> 92 calls, 76k -> 108k triangles.
- Screenshots `test-results/far/*-off.png / -on.png` from identical camera positions: terrain, rivers/water and biome colour continue past the voxel edge with no gaps or cracks visible; the voxel edge itself is visible because far tiles are coarser and use average colours (not per-block textures).
- **After merging** (same seed, radius 4, far 640, raised camera, headless browser): 167 tiles drawn in **13 draw calls** (was one per tile, 167), 42,752 far triangles; early in loading, 52 tiles = 4 calls. Visual output is the same geometry, only batched. (Earlier 'tiles drawn' numbers above are from before the merge.)
- Software GL FPS numbers (17-20) say nothing about phones.

## Honest limits
- Far terrain ADDS triangles; it buys view distance, it does not reduce GPU work. Tiles are now **merged into one mesh per 512 m root cell** (a mesh is rebuilt only when that cell's tile set changes), so the far terrain costs roughly one draw call per visible 512 m cell instead of one per tile (see the measurement below).
- Not done in this pass: occlusion culling, tree LOD / billboards / instancing, combined static meshes, cross-fading between LODs (tiles swap), transparent far water (it is opaque), sky islands and caverns at distance, memory budgeting beyond the tile cache, automatic quality control of far distance (it is a manual/preset setting), menu-scene integration (not verified).
- Visual preservation was checked on 2 biomes by eye, not by pixel comparison. Colours are an approximation of the voxel look; tell me if a biome's far colour looks wrong and I will tune it.
