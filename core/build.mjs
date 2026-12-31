// Builds the core as WebAssembly and puts it beside the page: node core/build.mjs
import { execFileSync } from 'node:child_process'; import { copyFileSync, statSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
execFileSync('cargo', ['build', '--release', '--lib', '--target', 'wasm32-unknown-unknown'], { cwd: here, stdio: 'inherit' });
copyFileSync(here + 'target/wasm32-unknown-unknown/release/voronoi_core.wasm', here + '../3d/core.wasm');
console.log('3d/core.wasm', statSync(here + '../3d/core.wasm').size, 'bytes');
