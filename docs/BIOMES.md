# Biomes and world generation

BLOCKVERSE is a cube-voxel game, so every biome is built from blocks. The terrain is a pure function of
`(seed, x, z)`: the same seed always gives the same world, and chunk borders always match (any chunk can be
generated first, in a worker, in any order).

## The 20 biomes

| Biome | Where it appears | Notes |
|---|---|---|
| Cherry Blossom Valley | warm, wet lowlands | pink cherry trees, petals, flowers |
| Alpine Mountains | cold, high | snow line, rock, pines, snow dust |
| Lush Flower Gardens | mild, wet | dense flowers, pollen |
| Volcanic Lava Lands (rare) | mountainous | basalt, ash, lava rivers and lake, crater, embers |
| Enchanted Mushroom Forest (rare) | wet | giant glowing mushrooms, spores |
| Tropical Rainforest | hot, very wet | giant trees, vines, rain |
| Golden Autumn Forest | cool | orange/red/gold trees, falling leaves |
| Frozen Glacier Kingdom | very cold | blue ice, slippery glacier ice, frozen waterfalls |
| Crystal Cavern (underground, rare) | below the surface | big caverns, glowing crystals, underground lake, shafts to the surface |
| Golden Savanna | hot, dry | acacia trees, tall grass |
| Desert Dunes | hot, very dry | dunes, cactus, oases with palms |
| Ancient Persian Gardens (rare) | flat terraces | pavilions, fountain pool, water channels, cypress, roses |
| Mystical Blue Forest (rare) | wet | blue trees, glowing plants, blue spores |
| Flower Cherry Highlands | high and cool | cherry trees on hills |
| Swamp and Mistlands | wet, flat | mud, moss, vines, fog, fireflies |
| Emerald Meadows | mild | plain green grass land |
| Red Canyon Badlands | hot, dry, high | banded red rock, arches |
| Coastal Paradise | beaches and coast | white sand, palms, corals |
| Sky Islands (rare) | in the air | floating islands with ponds, waterfalls, small trees |
| Dragon Kingdom (rare) | rocky | dragon stone, castles, nests with rare dragon eggs |

"Rare" biomes use their own noise mask, so each covers roughly 4% of the land.

## World size
The world has no edge: terrain is computed from (seed, x, z), so it is as large as you can travel. Biome features are 1-3 km across (temperature and moisture change over about 2 km, continents over about 1.3 km), so a square of 316 km by 316 km (about 100,000 km2) holds hundreds of biome regions. Each biome has its own terrain noise (height, hills, peaks, dunes, mesa), trees and plants, and the borders are warped by noise so they wander. Measured over a 60 km by 60 km area: sea about 17%, every land biome 2-13% (coastal is a ring along shores). Checked: all 20 biomes within 5 km of the start on 5 seeds, and the game loaded and drew terrain at 158 km from the start. Not checked: walking or flying across the whole 316 km, and float precision of things far from the start beyond that one visit.

## How it works (src/world/biomes)

- `registry.js`: one entry per biome (climate, terrain shape, blocks, trees, plants, fog, weather, particles, audio, structures). **To add a biome, add one entry here** (and any new blocks in `src/blocks/registry.js`, tiles in `src/blocks/tiles-biome.js`).
- `climate.js`: temperature, moisture, mountainousness, continentalness and the rare masks. Each biome scores how well it fits, softmax gives blend weights, so borders are soft and dithered instead of straight lines.
- `trees.js`: 25 tree families; every tree's shape comes from a hash of its position, so trees differ but match across chunk borders.
- `features.js`: structures, Persian gardens, floating islands, crystal caverns, springs and waterfalls.
- `discovery.js`: biomes found, visited map cells (32 m), distance; stored per world in localStorage.
- `manager.js`: the biome you are in (smoothed), fog/mist, audio layers, particle kind, weather bias, discovery announcements.
- `src/environment/biomeparticles.js`: one pooled GPU point cloud (max 360 particles), count follows the graphics preset.
- `src/ui/biomemap.js`: map (M key or pause menu "Biome map"): only visited cells are drawn.

## Plants and vegetation
Grass, flowers, mushrooms, vines, etc. are crossed quads in their own mesh part. Shader sways them with the wind and bends them away from the player. Pause menu > Graphics details: view distance, resolution, clouds, rain/wind effects, particle amount, flowers/grass amount (`plants`, done in the shader, no rebuild), flowers/grass distance (`veg`), sway (`vegAnim`) and tree quality (`trees`: thins leaf blocks, rebuilds the meshes). Any change sets Graphics to CUSTOM.

## Holes in the ground (fixed)
The old caves were allowed to cut through the surface, leaving open holes on about 7% of surface columns. Caves now stop 5 blocks under the surface (6 near shores). The unit test counts surface columns with air under them on three seeds and expects 0.

## Tests
- `npm test`: unit tests, including `tests/biomes.test.mjs` (20 biomes found on 3 seeds, determinism, chunk borders, no holes, plants on ground, balance, discovery saving).
- `node tests/biomes.mjs [id...]`: browser test, teleports to biomes, saves screenshots to `test-results/biomes/`.
- Developer panel (T): "Biomes (explore)" has teleport buttons.

## Honest limitations
- Verified on software rendering only; **not tested on a phone or a real GPU.** Mobile frame rate with the new plants and particles is unknown.
- Chunk generation is about twice as slow as before (about 4.6 ms per chunk against 2.2 ms in node); it runs in the worker.
- Lava has no health system: touching it sends you back to your last safe spot with a message.
- Not built: animals/wildlife and AI ecosystem, underwater life, fantasy creatures, separate dragon HUD, user-adjustable plant density (only draw distance).
- Changed world shape: old saved block edits belong to the old terrain, so worlds are saved under a new id (`<seed>#biomes1`). Old saves are kept but not applied.
- Audio for biomes is synthesized (insects, stream, surf, rumble, shimmer, sand); not judged by ear.
