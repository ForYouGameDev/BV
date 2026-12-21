# BLOCKVERSE – Performance & Stability

## Measured results (real, CPU only)
Hardware: sandbox server, Intel Xeon @ 2.10 GHz, 2 cores, Node (no GPU, no phone).
Command: `npm run bench` (new mesher) / `node scripts/bench.mjs --reference` (original mesher) / `--simple` (merging off). 81 chunks, 3 runs each.

| | Original mesher | New (greedy) | Change |
|---|---|---|---|
| Mesh time / chunk (avg of 3 runs) | 8.1 ms (7.7–8.5) | 5.6 ms (5.4–5.7) | ~31% faster |
| Triangles / chunk | 2635 | 2061 | -21.8% |
| Vertices / chunk | 5269 | 4122 | -21.8% |
| Geometry memory / chunk | 195.5 KB | 152.9 KB | -21.8% |
| Worst single chunk mesh | 32 ms | 33–41 ms | no improvement (noisy) |
| Terrain generation / chunk | 2.1–2.4 ms | 4.6 ms (20-biome generator, measured in node) | about 2x slower, runs in the worker |

Merging off (new code path): 6.3 ms, 2635 tris – same geometry as the original.

## Not measured
- FPS on any real phone or GPU. Software-GL in the sandbox runs at <1 fps, so frame-time numbers from it are meaningless and are not reported.
- Real APK build, battery drain, thermal behaviour.
- The adaptive thresholds (budget 115% / 108%, cooldowns) are reasoned values, not tuned on devices.

## What was added
Profiler + overlay (T panel > Performance), worker pool with crash recovery and main-thread fallback, greedy meshing, priority chunk streaming with ms budget, fog culling, scheduler, adaptive quality (saved settings are never overwritten), frame limiter, battery saver, dragon LOD / draw distance, IndexedDB saves (edits + player pose + environment), context-loss handling, audio suspend on background.

## Tests
- `node --test tests/*.test.mjs` – 66 unit tests (mesher equivalence vs frozen reference, adaptive, scheduler, saves, ...).
- `node scripts/check-files.mjs`
- Browser (Playwright, software GL): `tests/smoke.mjs`, `dragons.mjs`, `audio.mjs`, `environment.mjs`, `perf.mjs` (workers, seed consistency, greedy picture vs per-face, edits, save/reload, adaptive, context loss, teleport memory laps).

## Known limitations
- Water blending order can differ slightly between greedy and non-greedy (solids identical).
- No chunk LOD, occlusion culling or KTX2 textures.
- Grass, SSAO, SSR, reflections, dynamic lights do not exist in the game, so nothing was "optimized" for them.
- Dragons are not saved. Far dragons beyond loaded terrain stay frozen (existing behaviour), not tested.
- Worker count change applies to the next world load.
- Frame limiter is unit-tested only.
