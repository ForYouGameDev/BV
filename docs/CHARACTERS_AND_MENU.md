# Characters, camera views and the cinematic menu

## Characters (`src/characters/`)
- `skins.js` (redesign v2, reference-sheet style): `design(kind)` lists ~40 boxes per character (head, layered hair, scarf/jacket/belt/boots for the male; hair+bangs+flower+back bow, bodice, belt bow, 2-tier skirt, sleeve bands, boots for the female). `layout(kind)` packs every box's cross layout (top/bottom/right/front/left/back) into one **128x128 atlas per kind** (male and female painted separately, original pixel art, no image files) plus a 2x2 colour-swatch strip for plain boxes. Hair colour (6) and skin tone (4) are options.
- `model.js`: all boxes are merged into **ONE SkinnedMesh = 1 draw call per character** (480 triangles, 1 shared material, geometry cached per kind, own Skeleton per character). Bones: hips, torso, head (scaled 1.15 = big chibi head), armR/armL, legR/legL, lids (blink), skirt, hairB (swaying long hair). Face shading is baked into vertex colours. Animations: idle breathing, blink, head look, walk, run lean, jump/fall pose, landing squash, crouch, swim, sit, hurt recoil, build/break arm swing.
- Animation (code, no baked clips): idle breathing and arm sway, random look-around, blinking, walk/sprint swing, jump/fall, crouch lean, fly, swim, sitting (thighs forward), cape/skirt movement. LOD: `lodFor(distance)` -> half-rate animation > 22 m, frozen > 48 m, hidden > 90 m.
- `avatar.js`: your character. Selection is saved in `bv.char` (kind, hair, skin) - saves/worlds are not touched.

## First / third person (`src/player/view.js`)
- **V** (desktop), **View** button (touch) or Pause > Camera view cycles first person > third person (behind) > third person (front). Saved in `bv.view`.
- Only the camera moves. Aim, break, place, pick and the block outline still ray-cast from the player's eye, so they work identically in every view (browser test: break and place in third person). The camera is pulled in when a wall is behind you; the model is hidden in first person and while riding a dragon.

## Cinematic main menu (`src/menu/scene.js` + `index.html` menu)
- The menu is a real, throw-away world (same generator, streamer, workers, environment as the game, nothing saved). It finds a flat spot in the Cherry Blossom biome, preferably 10-30 m from water, clears nearby trees, plants a giant cherry tree behind the characters, rocks and flowers, and seats the male and female characters side by side (idle animation, they look at the scenery, then at each other). Petals (1 instanced mesh) and butterflies (1 instanced mesh) scale with the Particles setting. The camera drifts a few centimetres very slowly; the subject is shifted away from the UI panel (right on landscape, up on portrait).
- Weather is forced clear, time 09:12, tornadoes off. Menu music/ambience use the normal audio system (Settings has independent Master / Music / Nature sliders).
- Buttons: PLAY (seed + mode; **Creative only - Survival does not exist yet and is shown disabled**), CHARACTERS (male/female, hair, skin, camera; live preview on the seated characters), SETTINGS (volumes, graphics preset, "Animated menu scene" on/off), CREDITS. PLAY fades out, frees the menu world and starts the normal game.
- Phones: tick off "Animated menu scene" to skip the menu world entirely (old flat background).

## Not done / not verified
- No river, waterfall, bridge or distant mountains are *placed* in the menu: the scene uses whatever terrain the generator has at the chosen spot (it prefers a spot near water). There is no bench; the characters sit on the grass (the model has no knees, so sitting means legs straight forward).
- No separate "wait while paused" for the menu: when the tab/app is hidden the browser stops animation frames, so the scene stops by itself.
- Menu ambience (wind/birds/water) is whatever the normal ambience layer plays; I could not listen to it here.
- Frame rates were not measured on a phone. Headless software rendering only.
- The logo text says REWORLD as in your prompt (the package/app name is unchanged).
