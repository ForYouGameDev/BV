# Development status

## Milestone 1: playable 3D world

| Feature | Built | How it was tested |
|---|---|---|
| Seeded terrain: hills, mountains, rivers, lakes, beaches, caves, trees | yes | unit tests |
| Chunk streaming, generation in a Web Worker | yes | unit + browser test* |
| Face-culled meshing, ambient occlusion, simple sky light | yes | unit tests, screenshots* |
| Movement, gravity, jump, crouch, collision | yes | unit tests |
| Swimming (basic) | yes | **not tested** |
| Break and place blocks, hotbar | yes | unit + browser test* |
| Desktop controls | yes | browser test covers move, hotbar keys, pause, quit; **mouse look and clicks not tested** |
| Touch controls, multi-touch | yes | browser test with emulated touch* |
| Render distance setting, FPS counter, pause | yes | pause tested; **slider not tested** |
| Capacitor config, Android patch script, workflows | yes | **not run yet** |

\* Update: the browser tests now run on real Three.js r0.186.1 (software GL in the authoring environment).

## Added: branding and AAB
- ShadowArc Games intro and menu credit (placeholder logo): browser test with the stand-in.
- Signed AAB step and versionCode: **not run yet**.

## Added: sound effects
- Loader for footsteps (with variants), break, place, UI click, jump, land, splash, water loop, menu music from assets/sounds (your files), plus a volume slider in the pause menu: tested with generated files in a browser; **not tested on a phone**.
- Crafting, furnace, hurt, eat, rain, thunder, wind, birds, forest, night: **no sound yet**, because those features do not exist yet.

## Added: Advanced Expansion 02 (Milestones 7-10 partial)
Tested = unit tests (25 pass) + browser tests on real Three.js with software rendering (tests/environment.mjs, 22 checks pass, no console errors). Not tested on a phone or a real GPU.
| Feature | Built | Status |
|---|---|---|
| Procedural sky dome, sun, moon with 8 phases, stars, aurora, shooting stars, day/night | yes | screenshots checked (sunrise, noon, sunset, night). Aurora and shooting stars: **not visually checked** |
| Cloud layers (cumulus, cirrus, formations) with quality levels | yes | shader compiles and renders; looked at only on LOW at small size. **Look on higher quality unchecked** |
| 11 weather presets, smooth transitions, intensity, auto weather, save/restore API | yes | presets, particles, fog tested; transitions unit-tested; **save/restore not wired to a save file (no save system yet)** |
| Rain, snow, lightning + thunder delay, wind streaks / pollen / leaves | yes | particle counts and screenshots checked |
| Tornado: animated funnel, debris, dust, wind field, player push (does not break your blocks) | yes | funnel screenshot checked, push measured (7 m/s at 30 m) |
| Procedural weather sounds, ambience, menu and game music (no files needed; your files override) | yes | output level measured in a browser; volume 0 = silent. **Not judged by ear** |
| Test panel (T or TEST button): time, weather, lightning, tornado, particles, graphics, audio, flight | yes | all real controls; a sample of buttons tested |
| Graphics presets LOW/MEDIUM/HIGH/ULTRA | yes | switching tested |
| Test flight (F; Space up, C down, Shift fast) | partial | desktop key tested. **Mobile uses Jump = up, Crouch = down; not tested** |

**Not built:** dragon breath attacks, dragon sounds, dragon saving. Also not built: trees bending, snow piling up, sun shadows, altitude fog, save/load, Creative/Survival modes.

## Added: dragons (Milestones 11-15, first version)
Tested = 10 unit tests (flight, AI, taming, save/restore) + browser test with real key presses (E to tame x3, E to mount, Space+W to take off, camera follows). Software rendering only; **not tested on a phone**.
| Feature | Built | Status |
|---|---|---|
| 5 original species: Emberwing, Frostmaw, Stormcaller, Mossback, Dunescale (own colours, horns, spines, tails, wings, speed, size) | yes | screenshots checked for all five |
| Voxel-style model: body, neck, head, jaw, tail chain, 4 legs, 2 jointed wings with membrane, saddle, rider figure | yes | looked at |
| Wing flap, folded wings on the ground, walk cycle, tail sway, head turning | yes | seen in screenshots; flap motion over time not judged |
| Wild AI: idle, wander, take off, circle, land; stays near home | yes | unit tested (400 s, 5 species) |
| Taming: press E near it 3 times (trust fades after 5 s of waiting) | yes | unit + browser tested. **No food item yet (no inventory)** |
| Tamed dragon follows you, flies over, lands near you, catches up if far | yes | unit tested |
| Riding: E to mount, mouse look steers, W throttle, Shift boost, Space climb, C dive, slow down near ground to land, E to dismount | yes | unit tested + takeoff in browser |
| Terrain collision | partial | checks the centre and a point ahead only, so wings can pass through trees |
| Cinematic camera: trails behind, speed-based distance and FOV, bank tilt, pulls in near terrain | yes | looked at |
| Mobile: Ride/Feed/Dismount button, Jump = climb, Crouch = dive, stick = throttle | yes | **not tested on a device** |
| Test panel Dragons section (spawn each type, tamed/flying, tame, ride, remove, live readouts) | yes | spawn and ride tested |
| Saving dragons | partial | serialize/restore written and unit tested; **not connected: no save system yet** |

## Added: performance and stability update
Everything below was run for real. Where something was NOT done or NOT measurable, it says so.

### What was added
- **Chunk meshing in web workers** (`src/terrain/worker.js`, `src/perf/workerpool.js`): terrain generation and meshing both run in a small worker pool (1-3 workers, chosen from CPU cores). Data moves as typed arrays. A crashed worker is replaced and its job retried; after 3 crashes in a row the pool falls back to running on the main thread. The chunk you edit is still rebuilt at once on the main thread so a placed or broken block shows on the same frame.
- **Greedy meshing** (`src/world/mesher.js`): flat, evenly lit faces on one plane with the same texture are merged into one quad (a shader repeats the texture). Faces with ambient-occlusion or light gradients, and lowered water tops, stay single quads. Tests prove it draws exactly what the old mesher drew.
- **Smarter streaming** (`src/world/streamer.js`, `chunkpriority.js`): chunks ahead of the camera and near the player load first; work is only sent when a worker is free, so out-of-range work is never started and late results are dropped; meshes are dropped 1 chunk and data 2 chunks outside the view distance (no reload flicker at the edge); hard cap of 900 loaded chunks; chunks completely inside the fog are not drawn.
- **Faster block lookups** (`src/world/voxels.js`): the last chunk is remembered, so physics and AI no longer build a string key on every block read.
- **Block outline raycast** only runs when the camera or the world changed.
- **PerformanceProfiler + overlay** (`src/perf/profiler.js`, `dashboard.js`): FPS, 1% low, frame-time graph, spikes, game-code time per frame, draw calls, triangles, chunk and worker numbers, memory estimates, JS heap (Chromium only), warnings that explain likely bottlenecks. Open it from the test panel (T) > Performance. GPU time and GPU memory are NOT readable by web pages; "GPU-bound" is only an inference and is labelled so.
- **UpdateScheduler** (`src/perf/scheduler.js`): background jobs (room echo analysis, adaptive checks, autosave) run at their own rates; a paused tab never causes a catch-up jump.
- **Adaptive performance** (`src/perf/adaptive.js`, `settings.js`, `framelimiter.js`, `src/core/quality.js`): first launch times the device and picks a starting profile (only if you had no saved graphics choice). While playing, sustained slow frames lower resolution, then view distance, then particles (7 levels); calm periods restore them one step at a time. Hysteresis, cooldowns, eased resolution changes and a "that level failed, do not retry for 2 minutes" rule stop flapping. It only lowers a temporary layer; your saved settings are never rewritten. Profiles: AUTO, VERY LOW, LOW, MEDIUM, HIGH, ULTRA, CUSTOM. Options: Auto optimization, Adaptive resolution, Battery saver, FPS limit (30-120), dragon draw distance, background simulation, chunk loading budget, worker count (next world), Restore recommended.
- **Dragon level of detail** (`src/dragons/lod.js`): dragons near you update every frame, farther ones every 2nd/5th/10th frame with the accumulated time; beyond the draw distance they are hidden. The ridden dragon and nearby tamed dragons always update every frame.
- **World saves** (`src/storage/saves.js`, IndexedDB): your block changes, position and clock are saved per seed (only changed blocks, in batches, in one atomic transaction). Terrain is regenerated from the seed. Unreadable saves disable saving instead of being overwritten; records from a newer game version are never overwritten; a full disk is reported once and retried. Saves flush when the tab is hidden or closed.
- **Mobile robustness**: graphics context loss and restore, audio suspended while hidden, orientation change resize, FPS limiter, frame-time-based pressure inference (no fake battery/temperature reading; the Battery API is used only where the browser has it).

### Measured (honest)
CPU numbers come from `node scripts/bench.mjs` on the sandbox machine (a server CPU, not a phone): see the table in `docs/PERFORMANCE.md`. All 22 browser checks in `tests/perf.mjs` pass on real Three.js with software rendering. **Frame rates on real phones were NOT measured** (no device was available); the sandbox renders about 1 frame every few seconds, so FPS numbers from it mean nothing.

### Not done / not applicable (said plainly)
- The game has no grass blades, flowers, trees as separate objects, dynamic lights, SSAO, SSR, shadows or water reflections, so there was nothing to instance, batch or throttle. No such systems were invented.
- No chunk LOD (distant chunks are full detail) and no occlusion culling. At view distances up to 10 chunks the measured gain did not justify the risk of visual popping.
- No KTX2/texture compression: the only texture is a 16 px atlas drawn in code.
- Save data is not compressed (edit records are a few hundred bytes).
- Dragons are not saved, only blocks, position and the clock/weather.
- Worker count changes apply at the next world start.
- The adaptive thresholds are reasonable defaults but were tuned by unit tests, not on real devices.
- The prompt text was cut off before section 23 ended; sections 23-30 were taken from the second file. Test scenarios 6 (village), 10 (reflections), 11 (many entities) and Android low/mid/high-end hardware runs could not be done.

## Added: audio system (3D sound, reverb)
- `src/audio/catalog.js`: 60 named sounds (player, blocks, water, UI, dragons, weather, music). Full list in `assets/sounds/README.txt` (`npm run sounds` regenerates it).
- Real files in `assets/sounds/` win; otherwise a generated sound plays (43 sounds have one). Fallback chain: exact file, then catalogue fallback (`step_*` to `step`, `break_*` to `block_break`, ...), then generated.
- 3D: HRTF panner, distance falloff, air-absorption lowpass, culling beyond hearing range, 28 voice cap.
- Reverb: open / room / cave zones found by ray-casting around the player, crossfaded. Underwater muffle.
- Wired: footsteps by material, jump, land, hard land, swim, break/place at the block, splash, UI, pause, fly, flight wind, dragon wing flaps, steps, roar per type, taming, mount.
- Tested: 41 unit tests, browser test `tests/audio.mjs` (listener geometry, panner position, near louder than far, culling, zone detection, 3D dragon events, real mouse break/place).
- NOT tested: how it sounds by ear, left/right loudness, phones. Generated sounds are basic; real recordings recommended.
- Not done: occlusion by walls, Doppler, 3D weather/tornado ambience, `hurt/eat/craft/furnace/dragon_breath` (no game feature yet).

## Fix: fog and sky colour
Fog now uses the exact sky horizon colour, thick fog climbs into the sky, and haze turns warm toward the sun. Checked in screenshots (fog, mist, riding in fog). **Judge it yourself at sunrise and sunset on a phone.**

## Not yet verified
- The APK build, and behaviour on a physical Android device (FPS, heat, back button, full screen).
- `package-lock.json` does not exist yet. Commit it after your first `npm install`.

## Known limits
- Changes are kept while you play but are lost on leaving the world (saving is Milestone 4).
- Water is static and does not flow.
- Hotbar offers nine fixed blocks; middle-click can swap in others on desktop.

## Pending
- **M2:** full block list (slabs, stairs, doors, plants…), inventory, Creative (fly), Survival.
- **M3:** weather, day/night, dynamic lighting and shadows, animated water, vegetation, torches.
- **M4:** crafting, furnace, tools, health, hunger, mobs framework, world saves.
- **M5:** world menu, settings screens, graphics presets, audio, greedy meshing, optimisation.
- **M6:** release signing, device testing.

## Added: 20-biome world engine (REWORLD prompt, built into BLOCKVERSE)
Details: docs/BIOMES.md. The prompts were named "REWORLD"; this is the same project, so the work went into BLOCKVERSE.
Tested = 81 unit tests (incl. tests/biomes.test.mjs) + browser run per biome with screenshots (tests/biomes.mjs, software rendering). **Not tested on a phone or a real GPU.**
| Feature | Built | Status |
|---|---|---|
| 20 biomes (incl. underground Crystal Cavern), blended borders | yes | unit: all 20 found on 3 seeds; balance check; browser: see results in the report |
| Holes in terrain fixed (caves no longer cut the surface) | yes | unit: 0 air-under-surface columns on 3 seeds |
| 25 tree families, plants (crossed quads, wind sway, bending away from player) | yes | unit (plants on ground) + screenshots |
| Rivers, lava rivers, waterfalls/lavafalls, frozen waterfalls, floating islands, Persian gardens, structures, dragon nests | yes | generation unit-tested; **look of each not judged on a device** |
| Fog / mist / weather bias / particles / biome audio per biome | yes | runs without errors; **audio not judged by ear** |
| Discovery, saved per world, biome map (M), teleport in developer panel | yes | discovery unit-tested; map drawing **not checked by screenshot** |
| Lava | partial | no health system: sends you back to the last safe spot |
| Ice slipperiness | yes | **not tested by hand** |
| Wildlife, AI ecosystem, underwater life, fantasy creatures, seasons, dragon HUD split, dragon left/right bug | **no** | from the second prompt, not done |
| World save id | changed | `<seed>#biomes1`: old edits are not applied to the new terrain |

| Graphics details menu (pause), plant amount, tree quality, biome-particle wind fix | yes | unit-tested (tree thinning, ranges); controls checked in a browser run; **speed gain on phones not measured** |

| Sun and moon shadows (docs/SHADOWS.md), Shadows setting in the pause menu | yes | 10 unit tests with a stub renderer + browser run (draws, no shader errors); **phone cost not measured; look judged only on software screenshots** |

| Biome scale x2.5 (1-3 km), soft patchy borders, wandering borders, rare biomes ramp in softly, volcano/dragon land raised, autumn and acacia colours | yes | top-down colour map of all 20 biomes checked by eye (scratch tool, not shipped); all 20 found within 5 km on 5 seeds (unit test uses 9 km); balance test over 36 km |
| Shadows only on ground by default (trees cast, but leaves/logs not darkened), shadow darkness slider | yes | unit tests; screenshots on a phone from the user |
| World about 316 x 316 km | no edge; generation is unbounded | loaded and drew at 158 km (software GL); full crossing not tested |

## Dragon controls fix + Dragon HUD (prompt 2, part 1)
| Item | Status |
|---|---|
| Left/right inversion (bank sign + camera roll) | Fixed in sim; 8 unit tests pass |
| Separate Dragon HUD + settings | Implemented; HUD swap checked in software-GL browser |
| Phone feel / real multitouch | Not tested |
| Ecosystem/wildlife, underwater life, fantasy creatures, taller trees, species commands, seasons | NOT done in this pass |

## Wildlife + tall trees + defaults (prompt 2, part 2)
| Item | Status |
|---|---|
| 60 species, per-biome spawn, rarities, fantasy creatures | Implemented; unit-tested |
| AI states (13), predator/prey, drink/eat/sleep, herds | Implemented; unit-tested |
| Fish/dolphins/jellyfish/sharks in water | Implemented; unit-tested confinement |
| Tall/giant/legendary trees | Implemented; reach tested |
| Default Medium (radius 6, 120%, trees medium) | Done, test updated |
| Phone performance, sounds, coral/kelp, depth fog, taming, seasons | Not done / not measured |

## Rendering optimisation, part 1: far terrain (prompt 3)
| Item | Status |
|---|---|
| Far terrain quadtree LOD (same world data, skirts, cache, background worker) | Implemented; 6 unit tests; 2 browser comparisons |
| Far terrain distance setting + test panel stats | Done |
| Greedy meshing / face culling / chunk borders | Already existed (earlier tests) |
| Occlusion culling, tree LOD/impostors, instancing, combined meshes, LOD cross-fade | NOT done |
| Phone performance of far terrain | Not measured |


## Characters, camera views, cinematic menu, far-terrain merge
- Done and tested (unit + headless browser): far tiles merged per 512 m cell (167 tiles -> 13 draw calls); male/female voxel characters (8 meshes, 1 material, shared geometry, LOD, blink, walk/sit/crouch/fly/swim poses); first/third/front camera (V, View button, Pause menu) with block break/place verified in third person; REWORLD menu with PLAY/CHARACTERS/SETTINGS/CREDITS running over a real cherry-biome scene with two seated characters, petals, butterflies.
- Not done: Survival mode (button disabled), river/waterfall/bridge/mountains placement, bench, audible check of menu ambience, phone FPS measurements, occlusion culling, tree LOD. See docs/CHARACTERS_AND_MENU.md.


## Character redesign v2 + swimming + animal audio (latest)
- Characters rebuilt reference-style: one merged SkinnedMesh per character (**1 draw call**, 480 tris, 128x128 atlas per kind). Verified: unit tests, browser renders (front/back/side/face/sit/run), menu scene, third-person view/break/place test, smoke test.
- Swimming + shore exit: 8 unit tests pass; real-world browser shore-exit run is slow on software GL (see tests/swim.mjs); not verified on a phone.
- Animal audio registry wired in main.js; no real animal sound files exist yet (silent until added). Unit-tested only.
- NOT done: see docs/UNDERWATER.md "Not done yet".


## Save/resume + seabed (latest)
- Save/resume: CONTINUE/NEW WORLD/saved-worlds list, inventory+pose+view+swim state, checksum + backup checkpoint, safe restore, autosave setting, lifecycle saves. Verified: 158 node tests + browser `tests/resume.mjs` (close/reopen, CONTINUE, corrupted record -> backup). Not verified: real Android/Capacitor storage, large-world save timing, low-end phones.
- Seabed plants: placement unit-tested, instances confirmed in the running game (counts), reef screenshot did not show plants in frame (not visually confirmed).
- 7 new marine species added (data only, existing models). No underwater caves/ruins/caustics/sun shafts yet.


## Visual filters / post-processing (docs/VISUALS.md)
Done+tested: 15 colour filters, bloom, vignette, grain, sharpen, chromatic aberration, FXAA-lite, tone shoulder, effect tiers, auto-reduce, settings UI, save/load, original-path fallback (node + browser tests).
Not done: SSAO, SSR, DOF, motion blur, light shafts, caustics, time-of-day grading, phone GPU measurements.

## Dragon persistence (Phase A)
Dragons (type, tamed state, taming progress, position, home) are now in the world save (`dragons` in the meta record, validated by `validateDragons`, old saves load with none). Checkpoint every 20 s while dragons exist, plus the usual background/pagehide flush. Tested: 3 node tests + browser close/reopen/CONTINUE (tests/dragon-save.mjs: tamed + wild dragon restored). Not saved: a dragon being ridden at the moment of saving comes back unmounted; wing/flight state resets to circle or ground.

## UI overhaul milestone 1 (docs/UI.md)
Done+tested: design tokens, confirm dialog + tabs components, tabbed pause settings, accessibility + touch-button options, erase confirmation. Not done: main menu/world/character redesign, inventory/crafting/building UI redesign, HUD restyle, notification system, phone testing.

## Spatial upscaler (docs/VISUALS.md)
Done+tested in browser (software GL): scale inside one full-size target, CAS-style sharpening, settings UI + save. Not done: temporal upscaling (not feasible without motion vectors), native Vulkan ASR/SGSR (not investigated), phone GPU measurements, CPU/GPU-bound controller changes, DLSS (not possible in WebGL).
