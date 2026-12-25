# Underwater / swimming (REWORLD)

Code: `src/player/swim.js` (state machine + shore-exit assist), `src/environment/underwater.js` (fog, particles), `src/audio/animals.js` (animal audio registry), `src/audio/sound.js` (`loadFolders`).

## Done
- Swim states LAND, ENTERING_WATER, SURFACE_SWIMMING, UNDERWATER_SWIMMING, SHORE_EXIT, LAND_RECOVERY (+ shallow wading). Camera-directed 3D swimming, buoyancy, ascend/dive/boost (mobile buttons relabel Jump/Crouch/Sprint while swimming).
- **Shore bug fix**: ledge detection + assisted climb (no teleport), unit-tested on flat, diagonal, sloped, island and wall cases.
- Underwater fog/colour by depth zone, bubble/particle layer (Off/Low/Medium/High), settings in the pause menu.
- Animal audio registry: species profiles per category (idle, vocal, walk, swim, fly, alarm...), 3D, cooldowns, silent when no file exists. Drop files in `assets/audio/animals/<species>/<folder>/` and `assets/audio/environment/<folder>/` (see .gitkeep skeleton); the build writes `assets/audio/index.json`.

## Not done yet
Underwater plants/coral/kelp, new marine species + schooling/ecosystem, deep-sea creatures, caustics/sun shafts, currents for creatures/plants, discovery/collectibles, swim camera/layout settings, mobile multitouch test on a real phone.
