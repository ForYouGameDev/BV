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
