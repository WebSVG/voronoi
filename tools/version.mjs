// Run it before every commit that goes online: node tools/version.mjs. It writes the list of files into app/load.js, and a version made from what is in them into both pages.
// With --check it only says whether that was done
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), at = (f) => path.join(root, f), text = (f) => fs.readFileSync(at(f), 'utf8').replaceAll('\r\n', '\n'), check = process.argv.includes('--check'), PAGES = { '2d': ['index.html', 'app/main.js'], '3d': ['3d/index.html', '3d/main.js'] };
// every file that a file asks for, without three.js, which never changes under the same name
const walk = (f, seen = new Set()) => { if (seen.has(f) || !fs.existsSync(at(f))) return seen; seen.add(f); if (f.endsWith('.js')) for (const [, a, b, c] of text(f).matchAll(/(?:from|import)\s*'(\.[^']+)'|import\('(\.[^']+)'\)|new URL\('([^'`]+\.(?:js|wasm))'/g)) { const g = path.posix.join(path.posix.dirname(f), a || b || c); if (!g.startsWith('3d/three/')) walk(g, seen); } return seen; };
const files = Object.fromEntries(Object.entries(PAGES).map(([k, [, main]]) => [k, [...walk(main)]])); let bad = 0;
const put = (f, now) => { if (now === text(f)) return; if (check) { bad++; console.log(f, 'is not up to date'); } else { fs.writeFileSync(at(f), now); console.log(f, 'updated'); } };
const load = text('app/load.js').replace(/const FILES = .*;/, () => `const FILES = ${JSON.stringify(files)};`); put('app/load.js', load);
const sum = createHash('sha256').update(load); for (const f of [...new Set([...files['2d'], ...files['3d'], 'app/style.css', 'app/theme.js', '3d/style.css'])].sort()) sum.update(f).update(f.endsWith('.wasm') ? fs.readFileSync(at(f)) : text(f)); const v = sum.digest('hex').slice(0, 8);
for (const [f] of Object.values(PAGES)) put(f, text(f).replace(/((?:src|href)="[^"?]+\.(?:js|css))\?v=\w+"/g, `$1?v=${v}"`));
if (bad) { console.log('Run node tools/version.mjs'); process.exit(1); } console.log('version', v, Object.entries(files).map(([k, l]) => `${k} ${l.length} files`).join(', '));
