# Underwater / swimming (REWORLD)

Code: `src/player/swim.js` (state machine + shore-exit assist), `src/environment/underwater.js` (fog, particles), `src/audio/animals.js` (animal audio registry), `src/audio/sound.js` (`loadFolders`).

## Done
- Swim states LAND, ENTERING_WATER, SURFACE_SWIMMING, UNDERWATER_SWIMMING, SHORE_EXIT, LAND_RECOVERY (+ shallow wading). Camera-directed 3D swimming, buoyancy, ascend/dive/boost (mobile buttons relabel Jump/Crouch/Sprint while swimming).
- **Shore bug fix**: ledge detection + assisted climb (no teleport), unit-tested on flat, diagonal, sloped, island and wall cases.
- Underwater fog/colour by depth zone, bubble/particle layer (Off/Low/Medium/High), settings in the pause menu.
- Animal audio registry: species profiles per category (idle, vocal, walk, swim, fly, alarm...), 3D, cooldowns, silent when no file exists. Drop files in `assets/audio/animals/<species>/<folder>/` and `assets/audio/environment/<folder>/` (see .gitkeep skeleton); the build writes `assets/audio/index.json`.

## Added later
- `src/environment/seabed.js`: deterministic seabed life from the seed (seagrass, kelp, coral reefs by climate, lily-pad flowers, rocks, deep glow plants). One InstancedMesh per kind (max 6 draw calls), cells generated lazily, far cells thinned, nothing on land. Pause menu: "Seabed plants density".
- New marine species reusing existing body plans: manta ray, blue whale, seahorse, deep anglerfish (glows), reef lobster, reef octopus, deep crab (the octopus/lobster use the crab model, so they look like crabs).

## Not done yet
Underwater caves/submerged ruins/underwater resources, caustics and sun shafts, creature schooling/migration/depth-zone behaviour beyond the existing wildlife AI, currents for creatures/plants, true octopus/seahorse/ray models, occlusion culling, discovery/collectibles, swim camera/layout settings, visual check of the reef on a real device, phone performance numbers.
