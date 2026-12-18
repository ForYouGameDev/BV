/** Fails with a clear list when an imported file is missing (for example a zip was not fully copied). */
import { readFile, readdir, access } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const missing = new Set();
async function scan(file) {
  const text = await readFile(file, 'utf8');
  for (const m of text.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const target = path.resolve(path.dirname(file), m[1]);
    try { await access(target); } catch { missing.add(`${path.relative(root, target)}   (needed by ${path.relative(root, file)})`); }
  }
}
async function walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p); else if (p.endsWith('.js')) await scan(p);
  }
}
await scan(path.join(root, 'main.js'));
await walk(path.join(root, 'src'));
for (const f of ['index.html', 'style.css']) { try { await access(path.join(root, f)); } catch { missing.add(f); } }
if (missing.size) { console.error(`Missing files:\n  ${[...missing].join('\n  ')}\nCopy every file from all update zips into the project.`); process.exit(1); }
console.log('All imported files are present.');
