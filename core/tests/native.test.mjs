// The native core against WebAssembly. Needs the local server: cargo run --bin dev, then node --test core/tests/native.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs';
import { check, edit, FLAT, ONE3 } from '../../app/design.js'; import { pack, unpack, wasmCore } from '../../3d/job.js';
const at = (p) => new URL('../../' + p, import.meta.url), core = await wasmCore(readFileSync(at('3d/core.wasm'))), url = process.env.CORE || 'http://localhost:8080/core';
const up = await fetch(url).then((r) => r.text()).catch(() => ''), base = check({});
const designs = { first: base, many: edit(base, { count: 1000 }) }; for (const f of readdirSync(at('app/library')).filter((x) => /^[A-Z]\d\d[a-z]?\.json$/.test(x))) designs[f] = check(JSON.parse(readFileSync(at('app/library/' + f))));
test('both give the same shape', { skip: up !== 'native' && 'the local server is not running' }, async () => {
  let far = 0, n = 0;
  for (const [name, d] of Object.entries(designs)) for (const look of ONE3.look) for (const form of ['flat', 'bowl']) {
    const job = pack({ ...d, solid: { ...FLAT, look, form, high: 'hills' } }), a = unpack(core(job)), b = unpack(new Uint8Array(await (await fetch(url, { method: 'POST', body: job })).arrayBuffer()));
    assert.deepEqual([a.idx, a.runs, a.nor], [b.idx, b.runs, b.nor], `${name}, ${look}`); a.pos.forEach((v, i) => { far = Math.max(far, Math.abs(v - b.pos[i])); }); n++;
  }
  console.log(`${n} shapes, largest difference ${far} mm`); assert.ok(far < 1e-3);
});
