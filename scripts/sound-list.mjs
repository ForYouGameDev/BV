/** Writes assets/sounds/README.txt from src/audio/catalog.js, so the list can never drift from the game. */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CATALOG, GROUPS } from '../src/audio/catalog.js';

const root = path.resolve(import.meta.dirname, '..');
const lines = [];
const out = (s = '') => lines.push(s);
out('BLOCKVERSE SOUNDS');
out('Put your sound files in THIS folder (assets/sounds). Formats: ogg (best), mp3 or wav.');
out('The file name decides when it plays. Missing files are fine: a generated sound plays instead,');
out('and your file replaces it as soon as it exists. Run `npm run build` (GitHub Actions does it) so');
out('the files are listed in assets/sounds/index.json.');
out('');
out('HOW TO NAME FILES');
out('  name.ogg                 one sound');
out('  name_1.ogg name_2.ogg    several versions; one is picked at random each time (any number)');
out('  Example: step_grass_1.ogg step_grass_2.ogg step_grass_3.ogg step_grass_4.ogg');
out('  Only lowercase letters, numbers and underscores. No spaces.');
out('');
out('FALLBACKS (so you can start small)');
out('  step_grass / step_stone / step_sand / step_wood  -> use  step  if the exact file is missing');
out('  break_*  -> block_break      place_*  -> block_place');
out('  land_hard -> land            dragon_roar_<type> -> dragon_roar');
out('');
out('3D SOUND AND ECHO (done by the game, do not add them to the file)');
out('  Sounds marked [3D] are placed where the thing happens: a dragon on your left is heard on the left,');
out('  behind you is heard behind you, far away is quieter, duller and echoier.');
out('  Record or export 3D sounds as MONO, dry (no reverb, no room), so the game can place them.');
out('  The game adds echo itself: short outdoors, tight under a roof, long and dark in a cave,');
out('  and everything is muffled under water.');
out('');
out('FILE TIPS');
out('  Mono, 44.1 or 48 kHz, ogg quality 4-5. Effects under 1.5 s (dragon roars up to 3 s).');
out('  Peak around -3 dB. Trim silence at the start so there is no delay.');
out('  [loop] files must loop with no click: fade the ends into each other or use a loop-safe export.');
out('  Footsteps: record one step per file, 4 versions per surface is plenty.');
out('');
for (const group of GROUPS) {
  out(`== ${group.toUpperCase()} ==`);
  for (const d of Object.values(CATALOG).filter((c) => c.group === group)) {
    const tags = [d.spatial && '3D', d.loop && 'loop', d.future && 'not used yet', d.external && 'replaces the generated one', d.fallback && `falls back to ${d.fallback}`].filter(Boolean);
    out(`  ${d.name.padEnd(22)} ${d.desc}${tags.length ? `  [${tags.join(', ')}]` : ''}`);
  }
  out();
}
out('Volume: Pause menu slider (master). Test panel (T) > Audio / Sound effects lets you play every sound,');
out('shows a dot next to the ones that use your file, and has an Echo amount slider.');
await writeFile(path.join(root, 'assets/sounds/README.txt'), `${lines.join('\n')}\n`);
console.log(`wrote README for ${Object.keys(CATALOG).length} sounds`);
