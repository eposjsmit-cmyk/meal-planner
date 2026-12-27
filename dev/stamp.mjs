// Writes the version and a fingerprint of every file into sw.js. Phones only fetch a new version
// when sw.js changes, so this runs before every commit (dev/hooks/pre-commit).
//   node dev/stamp.mjs            from the files as they are now
//   node dev/stamp.mjs --staged   from what is about to be committed
//   node dev/stamp.mjs --check    changes nothing, fails if sw.js is behind
//   node dev/stamp.mjs --live     checks that the website serves exactly what its sw.js promises
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://eposjsmit-cmyk.github.io/meal-planner/';
export const NAMES = ['./', 'styles.css', 'app.js', 'update.js', 'store.js', 'logic.js', 'config.js', 'recipes.bin', 'icons/icon.svg'];
const BLOCK = /const VERSION = '(.*)';\nconst FILES = \{\n([\s\S]*?)\};/;
const onDisk = (f) => (f === './' ? 'index.html' : f);
const print = (buf) => `sha256-${createHash('sha256').update(buf).digest('base64')}`;
const listed = (sw) => Object.fromEntries([...BLOCK.exec(sw)[2].matchAll(/'(.+?)': '(.+?)'/g)].map((m) => [m[1], m[2]]));

export function state(read = (f) => readFileSync(join(ROOT, f))) {
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  const now = Object.fromEntries(NAMES.map((f) => [f, print(read(onDisk(f)))]));
  return { sw, now, upToDate: JSON.stringify(listed(sw)) === JSON.stringify(now) };
}

const how = process.argv[2] || '';
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (how === '--live') {
    const bust = `?t=${Date.now()}`, get = async (f) => Buffer.from(await (await fetch(SITE + f.replace('./', '') + bust, { signal: AbortSignal.timeout(45000) })).arrayBuffer());
    const sw = String(await get('sw.js')), files = listed(sw);
    const bad = (await Promise.all(Object.entries(files).map(async ([f, h]) => (print(await get(f)) === h ? null : f)))).filter(Boolean);
    const same = sw === readFileSync(join(ROOT, 'sw.js'), 'utf8');
    console.log(`online: version ${BLOCK.exec(sw)[1]}, ${Object.keys(files).length - bad.length} of ${Object.keys(files).length} files right${bad.length ? `, wrong: ${bad.join(', ')}` : ''}, ${same ? 'same as here' : 'NOT the version here'}`);
    process.exitCode = bad.length || !same ? 1 : 0;
  } else {
    const { sw, now, upToDate } = state(how === '--staged' ? (f) => execFileSync('git', ['show', `:${f}`], { cwd: ROOT, maxBuffer: 1e8 }) : undefined);
    if (upToDate) console.log(`version ${BLOCK.exec(sw)[1]} is up to date`);
    else if (how === '--check') { console.error('sw.js is behind: run "npm run stamp"'); process.exit(1); } else {
      const d = new Date(), two = (n) => String(n).padStart(2, '0');
      const version = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}-${createHash('sha256').update(JSON.stringify(now)).digest('hex').slice(0, 8)}`;
      writeFileSync(join(ROOT, 'sw.js'), sw.replace(BLOCK, () => `const VERSION = '${version}';\nconst FILES = {\n${Object.entries(now).map(([f, h]) => `  '${f}': '${h}',\n`).join('')}};`));
      console.log(`version ${version}`);
    }
  }
}
