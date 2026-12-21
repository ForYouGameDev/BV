BLOCKVERSE SOUNDS
Put your sound files in THIS folder (assets/sounds). Formats: ogg (best), mp3 or wav.
The file name decides when it plays. Missing files are fine: a generated sound plays instead,
and your file replaces it as soon as it exists. Run `npm run build` (GitHub Actions does it) so
the files are listed in assets/sounds/index.json.

HOW TO NAME FILES
  name.ogg                 one sound
  name_1.ogg name_2.ogg    several versions; one is picked at random each time (any number)
  Example: step_grass_1.ogg step_grass_2.ogg step_grass_3.ogg step_grass_4.ogg
  Only lowercase letters, numbers and underscores. No spaces.

FALLBACKS (so you can start small)
  step_grass / step_stone / step_sand / step_wood  -> use  step  if the exact file is missing
  break_*  -> block_break      place_*  -> block_place
  land_hard -> land            dragon_roar_<type> -> dragon_roar

3D SOUND AND ECHO (done by the game, do not add them to the file)
  Sounds marked [3D] are placed where the thing happens: a dragon on your left is heard on the left,
  behind you is heard behind you, far away is quieter, duller and echoier.
  Record or export 3D sounds as MONO, dry (no reverb, no room), so the game can place them.
  The game adds echo itself: short outdoors, tight under a roof, long and dark in a cave,
  and everything is muffled under water.

FILE TIPS
  Mono, 44.1 or 48 kHz, ogg quality 4-5. Effects under 1.5 s (dragon roars up to 3 s).
  Peak around -3 dB. Trim silence at the start so there is no delay.
  [loop] files must loop with no click: fade the ends into each other or use a loop-safe export.
  Footsteps: record one step per file, 4 versions per surface is plenty.

== PLAYER ==
  step                   Footstep on any surface without its own file  [replaces the generated one]
  step_grass             Footstep on grass. Add step_grass_1, _2, _3 for variety  [falls back to step]
  step_stone             Footstep on stone. Add step_stone_1, _2, _3 for variety  [falls back to step]
  step_sand              Footstep on sand. Add step_sand_1, _2, _3 for variety  [falls back to step]
  step_wood              Footstep on wood. Add step_wood_1, _2, _3 for variety  [falls back to step]
  jump                   Jump take-off
  land                   Landing after a short fall
  land_hard              Landing after a long fall (loud thud)  [falls back to land]
  swim                   A swimming stroke
  hurt                   Taking damage  [not used yet]
  eat                    Eating food  [not used yet]
  craft                  Crafting something  [not used yet]
  furnace                Furnace crackle (loop)  [loop, not used yet]

== BLOCKS ==
  block_break            Breaking any block without its own file  [3D, replaces the generated one]
  block_place            Placing any block without its own file  [3D, replaces the generated one]
  break_grass            Breaking a grass block  [3D, falls back to block_break]
  place_grass            Placing a grass block  [3D, falls back to block_place]
  break_stone            Breaking a stone block  [3D, falls back to block_break]
  place_stone            Placing a stone block  [3D, falls back to block_place]
  break_sand             Breaking a sand block  [3D, falls back to block_break]
  place_sand             Placing a sand block  [3D, falls back to block_place]
  break_wood             Breaking a wood block  [3D, falls back to block_break]
  place_wood             Placing a wood block  [3D, falls back to block_place]

== WATER ==
  splash                 Entering water, or water poured into place  [3D]
  water                  While you are in water (loop)  [loop, replaces the generated one]
  underwater             Muffled loop while your head is under water  [loop]

== INTERFACE ==
  ui_click               Any menu button
  ui_open                Test panel opens
  ui_close               Test panel closes
  hotbar_select          Changing the selected hotbar slot
  pause                  Game pauses
  resume                 Game resumes
  fly_on                 Flight switched on
  fly_off                Flight switched off
  flight_wind            Wind rushing past while flying or riding (loop, volume follows speed)  [loop]

== DRAGONS ==
  dragon_roar            Roar for any dragon without its own file. Low and powerful  [3D]
  dragon_roar_ember      Roar of the ember dragon  [3D, falls back to dragon_roar]
  dragon_roar_frost      Roar of the frost dragon  [3D, falls back to dragon_roar]
  dragon_roar_storm      Roar of the storm dragon  [3D, falls back to dragon_roar]
  dragon_roar_moss       Roar of the moss dragon  [3D, falls back to dragon_roar]
  dragon_roar_sand       Roar of the sand dragon  [3D, falls back to dragon_roar]
  dragon_growl           Low idle growl when you are near  [3D]
  dragon_screech         High call while flying overhead  [3D]
  dragon_wing_flap       One wing beat (play 2-3 variants: _1 _2 _3)  [3D]
  dragon_step            One heavy footstep on the ground  [3D]
  dragon_takeoff         Pushing off the ground into the air  [3D]
  dragon_land            Heavy landing  [3D]
  dragon_feed            Dragon eating while you tame it  [3D]
  dragon_tamed           Taming succeeds (soft purr and chime)  [3D]
  dragon_mount           Climbing into the saddle (leather and a thud)  [3D]
  dragon_dismount        Climbing down  [3D]
  dragon_breath          Breath attack (not in the game yet)  [3D, not used yet]

== WEATHER AND NATURE ==
  rain                   Rain. Loop, seamless  [loop, replaces the generated one]
  wind                   Wind. Loop, seamless  [loop, replaces the generated one]
  thunder                One thunder clap with its rumble (not a loop)  [replaces the generated one]
  tornado                Tornado roar. Loop, seamless  [loop, replaces the generated one]
  birds                  Daytime birds. Loop  [loop, replaces the generated one]
  night                  Night crickets and air. Loop  [loop, replaces the generated one]
  forest                 Forest ambience. Loop  [loop, replaces the generated one]

== MUSIC ==
  music_menu             Main menu music. Loop  [loop, replaces the generated one]

Volume: Pause menu slider (master). Test panel (T) > Audio / Sound effects lets you play every sound,
shows a dot next to the ones that use your file, and has an Echo amount slider.
