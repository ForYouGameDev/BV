/**
 * Every sound the game can play. The key is the file name (without extension) you put in
 * assets/sounds. If there is no file, a generated sound is used so nothing is silent.
 * assets/sounds/README.txt is written from this list by `node scripts/sound-list.mjs`.
 *
 *   spatial   true = placed in 3D at the thing that makes it (heard left/right/behind, fades with distance)
 *   reverb    how much of the sound goes into the room echo (0..1); caves and rooms add more
 *   ref       distance in blocks where the sound is still at full volume; it fades beyond that
 *   fallback  another file name used if this exact file is missing (e.g. break_stone -> block_break)
 *   loop      true = plays continuously, so the file must loop without a click
 *   external  true = the live weather/music engine plays it (your file replaces the generated one)
 */
export const MATERIALS = ['grass', 'stone', 'sand', 'wood'];
export const DRAGON_PITCH = { ember: 1.0, frost: 0.85, storm: 1.3, moss: 0.7, sand: 0.95 };

export const CATALOG = {};
const add = (name, group, desc, o = {}) => { CATALOG[name] = { name, group, desc, vol: 1, rate: [0.95, 1.05], spatial: false, reverb: 0.25, ref: 4, max: 160, ...o }; };

// ---- Player
add('step', 'Player', 'Footstep on any surface without its own file', { reverb: 0.2, vol: 0.7, external: true });
for (const m of MATERIALS) add(`step_${m}`, 'Player', `Footstep on ${m}. Add step_${m}_1, _2, _3 for variety`, { fallback: 'step', vol: 0.7, reverb: 0.2, rate: [0.92, 1.08] });
add('jump', 'Player', 'Jump take-off', { vol: 0.7, reverb: 0.15 });
add('land', 'Player', 'Landing after a short fall', { reverb: 0.3 });
add('land_hard', 'Player', 'Landing after a long fall (loud thud)', { fallback: 'land', reverb: 0.4 });
add('swim', 'Player', 'A swimming stroke', { reverb: 0.2, vol: 0.7 });
add('hurt', 'Player', 'Taking damage', { future: true });
add('eat', 'Player', 'Eating food', { future: true });
add('craft', 'Player', 'Crafting something', { future: true });
add('furnace', 'Player', 'Furnace crackle (loop)', { future: true, loop: true });

// ---- Blocks (3D: heard where the block is)
add('block_break', 'Blocks', 'Breaking any block without its own file', { spatial: true, external: true, reverb: 0.35 });
add('block_place', 'Blocks', 'Placing any block without its own file', { spatial: true, external: true, reverb: 0.35 });
for (const m of MATERIALS) {
  add(`break_${m}`, 'Blocks', `Breaking a ${m} block`, { spatial: true, fallback: 'block_break', reverb: 0.35, ref: 5 });
  add(`place_${m}`, 'Blocks', `Placing a ${m} block`, { spatial: true, fallback: 'block_place', reverb: 0.35, ref: 5, vol: 0.9 });
}

// ---- Water
add('splash', 'Water', 'Entering water, or water poured into place', { reverb: 0.4, spatial: true, ref: 6 });
add('water', 'Water', 'While you are in water (loop)', { loop: true, external: true, vol: 0.5 });
add('underwater', 'Water', 'Muffled loop while your head is under water', { loop: true, vol: 0.5 });

// ---- Interface and movement
add('ui_click', 'Interface', 'Any menu button', { vol: 0.6, rate: [1, 1] });
add('ui_open', 'Interface', 'Test panel opens', { vol: 0.5, rate: [1, 1] });
add('ui_close', 'Interface', 'Test panel closes', { vol: 0.5, rate: [1, 1] });
add('hotbar_select', 'Interface', 'Changing the selected hotbar slot', { vol: 0.5 });
add('pause', 'Interface', 'Game pauses', { vol: 0.6, rate: [1, 1] });
add('resume', 'Interface', 'Game resumes', { vol: 0.6, rate: [1, 1] });
add('fly_on', 'Interface', 'Flight switched on', { vol: 0.7, rate: [1, 1] });
add('fly_off', 'Interface', 'Flight switched off', { vol: 0.7, rate: [1, 1] });
add('flight_wind', 'Interface', 'Wind rushing past while flying or riding (loop, volume follows speed)', { loop: true, vol: 0.6 });

// ---- Dragons (all 3D, at the dragon)
const D = { spatial: true, ref: 8, max: 320, reverb: 0.45 };
add('dragon_roar', 'Dragons', 'Roar for any dragon without its own file. Low and powerful', { ...D, vol: 1 });
for (const t of Object.keys(DRAGON_PITCH)) add(`dragon_roar_${t}`, 'Dragons', `Roar of the ${t} dragon`, { ...D, fallback: 'dragon_roar', rate: [0.97, 1.03] });
add('dragon_growl', 'Dragons', 'Low idle growl when you are near', { ...D, ref: 6, vol: 0.8 });
add('dragon_screech', 'Dragons', 'High call while flying overhead', { ...D, max: 400, vol: 0.9 });
add('dragon_wing_flap', 'Dragons', 'One wing beat (play 2-3 variants: _1 _2 _3)', { ...D, ref: 10, vol: 0.8, rate: [0.93, 1.07] });
add('dragon_step', 'Dragons', 'One heavy footstep on the ground', { ...D, ref: 7, vol: 0.9, rate: [0.92, 1.08] });
add('dragon_takeoff', 'Dragons', 'Pushing off the ground into the air', { ...D, vol: 0.9 });
add('dragon_land', 'Dragons', 'Heavy landing', { ...D, vol: 0.95 });
add('dragon_feed', 'Dragons', 'Dragon eating while you tame it', { ...D, ref: 5, vol: 0.8 });
add('dragon_tamed', 'Dragons', 'Taming succeeds (soft purr and chime)', { ...D, ref: 6, vol: 0.9 });
add('dragon_mount', 'Dragons', 'Climbing into the saddle (leather and a thud)', { ...D, ref: 5, vol: 0.8 });
add('dragon_dismount', 'Dragons', 'Climbing down', { ...D, ref: 5, vol: 0.8 });
add('dragon_breath', 'Dragons', 'Breath attack (not in the game yet)', { future: true, spatial: true });

// ---- Weather, nature and music. The live engine makes these itself; a file replaces them.
for (const [n, d, loop] of [['rain', 'Rain. Loop, seamless', true], ['wind', 'Wind. Loop, seamless', true], ['thunder', 'One thunder clap with its rumble (not a loop)', false],
  ['tornado', 'Tornado roar. Loop, seamless', true], ['birds', 'Daytime birds. Loop', true], ['night', 'Night crickets and air. Loop', true], ['forest', 'Forest ambience. Loop', true]]) {
  add(n, 'Weather and nature', d, { external: true, loop, vol: 1 });
}
add('music_menu', 'Music', 'Main menu music. Loop', { external: true, loop: true, vol: 0.5 });

export const GROUPS = [...new Set(Object.values(CATALOG).map((c) => c.group))];
export const names = () => Object.keys(CATALOG);
