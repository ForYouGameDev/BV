/** Copies the game and the Three.js runtime into dist/. No bundler needed. */
import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist/vendor', { recursive: true });
for (const item of ['index.html', 'style.css', 'main.js', 'src', 'assets']) {
  await cp(item, `dist/${item}`, { recursive: true });
}
// The game reads this list to know which sound files exist.
const sounds = (await readdir('assets/sounds').catch(() => [])).filter((f) => /\.(ogg|mp3|wav|m4a)$/i.test(f));
await mkdir('dist/assets/sounds', { recursive: true });
await writeFile('dist/assets/sounds/index.json', JSON.stringify(sounds));
// assets/audio/** (animals/<species>/<folder>/*, environment/<folder>/*): list every sound file for the loader.
const walk = async (dir, base = '') => { const out = []; for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) { const rel = base ? `${base}/${e.name}` : e.name; if (e.isDirectory()) out.push(...await walk(`${dir}/${e.name}`, rel)); else if (/\.(ogg|mp3|wav|m4a)$/i.test(e.name)) out.push(rel); } return out; };
await mkdir('dist/assets/audio', { recursive: true });
await writeFile('dist/assets/audio/index.json', JSON.stringify(await walk('assets/audio')));
const from = 'node_modules/three/build';
const files = (await readdir(from).catch(() => [])).filter((f) => /^three\.(module|core)\.js$/.test(f));
if (!files.includes('three.module.js')) throw new Error('Three.js not found. Run "npm install" first.');
for (const file of files) await cp(`${from}/${file}`, `dist/vendor/${file}`);
console.log('Built dist/');
