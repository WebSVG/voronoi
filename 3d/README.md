# The 3D page

Shows the design of the 2D editor as a solid. Plain JavaScript modules for the page, Rust for all 3D calculation.

| File | What it does |
| --- | --- |
| `index.html`, `main.js`, `style.css` | The page and its controls. It also uses `../app/style.css` and `../app/theme.js` |
| `worker.js` | Works away from the page: changes the design, asks the core, adds the colours |
| `job.js` | The bytes that go to the core and come back. The other side is `../core/src/job.rs` |
| `viewer.js` | Our layer around three.js. Nothing else on the page calls three.js |
| `ready.js`, `ready/` | The 20 ready designs in 3D and their pictures |
| `three/` | three.js 0.187.0, unchanged, with its licence. Taken from npm |
| `core.wasm` | The core, built by `node core/build.mjs`. Commit it together with a change in `../core` |

## One design, made of parts

2D and 3D show the same design. Its relief, form and colours from low to high are the field `solid` of the design, with all choices and limits in `../app/design.js`. `solid` is null until the design was in 3D. The file, the link and undo carry it like everything else.

- Shape, pattern, relief, highest place, form and colours can each be swapped alone. The core has no special case for any mix, and the tests try the mixes.
- A setting that does nothing with the other parts rests: it is grey and keeps its value.
- A ready design is only a list of settings in `ready.js`. After a change there, take its picture again with `ready-pics.mjs` in voronoi-context, `plans/2026-12/31/ready-3d/source/`.
- The pictures for choosing a shape or a pattern are the user's own design, made by up to three workers of their own and a second small viewer, with fewer triangles (`small` in `job.js`). Those in view come first, and finished ones are kept in `done`.
- All colours come from `colour` in `../app/design.js`, for 2D and 3D. The rule for low to high is written there and in `../core/src/height.rs`, and a test compares both.

## The core

`../core/` is Rust without dependencies. The same function `run` has two ways out:

- **WebAssembly**. The page uses only this, everywhere, in one background worker.
- **Native**, for tests and to debug the calculation. The local server below also shows the page, which then runs WebAssembly too.

      cd core
      cargo run --bin dev            # http://localhost:8080/3d/
      cargo run --bin dev -- lan     # also for a phone in the same home network

Needs [Rust](https://rust-lang.org/tools/install) with `rustup target add wasm32-unknown-unknown`. Windows with Smart App Control on does not start programs built on the computer itself.

Tests: `node --test core/tests/shapes.test.mjs` checks every design of the library in all looks, `core/tests/native.test.mjs` compares native with WebAssembly while the local server runs, and `cargo test` in `core/` checks the parts.
