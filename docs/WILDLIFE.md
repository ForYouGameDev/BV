# Wildlife and ecosystem

Code: `src/wildlife/` (species.js data, sim.js AI, spawner.js, model.js, wildlife.js manager). Pause > Graphics > **Animals amount** (0 = off).

## What exists
- **60 species**, each tied to biomes (every one of the 20 biomes has land animals; ocean, coastal and lakes have fish, jellyfish, dolphins, sharks, turtles).
  Examples: cherry (deer, rabbit, fox, squirrel, songbirds, butterflies, fireflies), alpine (goat, snow fox, wolf, eagle, marmot, hare),
  savanna (zebra, giraffe, elephant, lion, antelope, vulture), swamp (frog, snake, crocodile, heron), glacier (polar bear, penguin), desert, canyon, rainforest, coastal, sky, volcanic, crystal, mushroom, mystic.
- **Rarities** common / uncommon / rare / legendary (spawn weights 1 / 0.35 / 0.1 / 0.025). Fantasy creatures: Glow Deer (rare), Spirit Fox (legendary), Sporeling, Ember Salamander, Crystal Bat, Cloud Whale (legendary).
- **AI states**: idle, wander, eat, drink, sleep, rest, follow, flee, investigate, attack, defend, return, socialize.
  Prey flee the player and hunters; herds follow a leader; animals drink at water, graze when hungry, sleep when it is their inactive time (day/night animals) and wake if you come close; they walk home when they leave their biome or leash (55 m).
  Predators hunt their listed prey (chase, catch only out of the player's sight); wolves/lions/boars/bears may investigate, lunge or defend instead of fleeing.
  There is no player health, so **attack never damages the player**.
- **Water life**: fish schools stay inside deep water (no leaving, no going through the floor), dolphins leap, jellyfish pulse, sharks hunt fish.
- **Discovery**: the first time you see a species a message shows "New animal: ... n/60"; saved per world on the device.
- **Performance**: models are ~7 merged meshes per animal, a one-mesh version beyond ~55 m, update rate drops with distance (every frame < 45 m, every 3rd < 90 m, every 8th beyond), hidden past the entity distance, removed beyond ~220 m, models pooled and shared geometry. Cap = 60 x Animals amount (Medium 0.7 = 42).
- Spawning is deterministic per 40 m cell (seed + cell), so a world always has the same wildlife.

## Taller trees
Height classes: small 4-7, medium 8-14, tall 13-24, giant 25-37 (3x3 trunk), legendary 38-61. One parametric `tower` builder (tiered canopies, buttress roots, optional glowing leaves). Giant and legendary trees are rare (about 0.1-0.5 weight) in oak/autumn/cherry/pine/jungle/mystic/dragon forests. Canopy never exceeds TREE_REACH (tested).

## Defaults
Everyone starts on Medium: chunk radius 6, resolution 120%, tree leaves medium, plants 80%, shadows tier 1, animals 70%. The benchmark still runs but only fills "restore recommended".

## Tested / NOT tested
Tested: unit tests (`tests/wildlife.test.mjs`: biome coverage, model build/pose of all 60, deterministic spawn, rarity, flee/sleep/drink/graze/hunt/defend, water confinement, cliffs, soaring, bank sign, dolphin leap, tree heights/reach); browser run `tests/wildlife.mjs` in software GL (animals spawn and render, no page errors).
Not tested: phone FPS with many animals, every species by eye (only savanna/cherry/coastal screenshots), long-run population balance.
NOT done: coral/kelp, underwater depth fog/bubbles/audio filter, animal sounds, taming/riding animals, seasons, dragon species commands, saving individual animals (only discovery is saved).
