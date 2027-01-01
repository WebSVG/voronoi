// Cells placed by hand go along onto an object, and close around it
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { pack, unpack, wasmCore } from '../../3d/job.js'; import { check, edit, FLAT } from '../../app/design.js';
const core = await wasmCore(readFileSync(new URL('../../3d/core.wasm', import.meta.url)));
test('a drawing of any size closes around the vase and the lamp shade', () => {
  for (const [w, h, count] of [[200, 120, 60], [400, 60, 60], [60, 200, 60], [200, 120, 300]]) for (const object of ['vase', 'lamp']) for (const tall of [60, 200]) {
    const d = check({ ...edit(check({}), { w, h, count }), edited: true, solid: { ...FLAT, object, dims: { [object]: { h: tall } } } }), before = JSON.stringify(d.pts), job = new Float64Array(pack(d, 'stl', 0.1).buffer), n = (() => { for (let i = job.length - 1, k = 0; i > 0; i--, k++) if (k % 2 === 0 && job[i] === k / 2 && k > 20) return job[i]; })();
    assert.ok(Math.abs(n - count) <= count * 0.2, `${w}x${h} ${object}: ${n} of ${count}`); assert.equal(unpack(core(pack(d, 'stl', 0.1))).open, 0); assert.equal(JSON.stringify(d.pts), before);
  }
});
