# The 3D page

Turns the design of the 2D editor into a solid. First step: **Height**. Plain JavaScript modules for the page, Rust for all 3D calculation.

| File | What it does |
| --- | --- |
| `index.html`, `main.js`, `style.css` | The page and its controls. It also uses `../app/style.css` and `../app/theme.js` |
| `worker.js` | Works away from the page: changes the design, asks the core, adds the colours |
| `job.js` | The bytes that go to the core and come back. The other side is `../core/src/job.rs` |
| `viewer.js` | Our layer around three.js. Nothing else on the page calls three.js |
| `three/` | three.js 0.187.0, unchanged, with its licence. Taken from npm |
| `core.wasm` | The core, built by `node core/build.mjs`. Commit it together with a change in `../core` |

The page reads the design that the 2D editor keeps in the browser, and works on a copy.

## The core

`../core/` is Rust without dependencies. The same function `run` has two ways out:

- **WebAssembly**. The page uses only this, everywhere, in one background worker.
- **Native**, for tests and to debug the calculation. The local server below also shows the page, which then runs WebAssembly too.

      cd core
      cargo run --bin dev            # http://localhost:8080/3d/
      cargo run --bin dev -- lan     # also for a phone in the same home network

Needs [Rust](https://rust-lang.org/tools/install) with `rustup target add wasm32-unknown-unknown`. Windows with Smart App Control on does not start programs built on the computer itself.

Tests: `node --test core/tests/shapes.test.mjs` checks every design of the library in all looks, `core/tests/native.test.mjs` compares native with WebAssembly while the local server runs, and `cargo test` in `core/` checks the parts.
