# The 3D page

Shows the design of the 2D editor as a solid. Plain JavaScript modules for the page, Rust for all 3D calculation.

| File | What it does |
| --- | --- |
| `index.html`, `main.js`, `style.css` | The page and its controls. It also uses `../app/style.css` and `../app/theme.js` |
| `worker.js` | Works away from the page: changes the design, asks the core, adds the colours |
| `job.js` | The bytes that go to the core and come back. The other side is `../core/src/job.rs` |
| `viewer.js` | Our layer around three.js. Nothing else on the page calls three.js |
| `export.js` | The export: small pictures in the menu, and the full page that compares the formats |
| `studio.js` | The page Turn 2D into 3D: choose how, and change the sizes with sliders or on the drawing. A ready design opens here too. It works on a copy of the design until Done |
| `turning.js` | The short moving picture of how a flat drawing gets height, is wrapped or is replaced by a ball of new cells |
| `drawing.js` | The drawing with measures on the cut, as SVG. It gets places on the screen from the viewer and is painted in the same frame as the object |
| `three-mf.js` | Writes a 3MF file |
| `ready.js`, `ready/` | The 27 ready designs in 3D and their pictures, with licence CC0 |
| `../app/objects.js` | The objects: their sizes and limits, and the groups people choose from, CC0 |
| `../app/recipes.js` | Starting forms of each group, one line of data each, CC0 |
| `../app/animals.js` | Animals as lists of round parts, and how one turns into another, CC0 |
| `../core/src/body.rs` | Makes a closed solid with openings of any list of round parts. It knows no animals |
| `../core/src/outline.rs` | Objects that are not round from above, and the rooms of a box |
| `three/` | three.js 0.187.0, unchanged, with its licence. Taken from npm |
| `core.wasm` | The core, built by `node core/build.mjs`. Commit it together with a change in `../core` |

## One design, made of parts

2D and 3D show the same design. Its relief, form and colours from low to high are the field `solid` of the design, with all choices and limits in `../app/design.js`. `solid` is null until the design was in 3D. The file, the link and undo carry it like everything else.

- Shape, pattern, relief, highest place, form and colours can each be swapped alone. The core has no special case for any mix, and the tests try the mixes.
- A setting that does nothing with the other parts rests: it is grey and keeps its value.
- A ready design is only a list of settings in `ready.js`. After a change there, take its picture again with `ready-pics.mjs` in voronoi-context, `plans/2026-12/31/ready-3d/source/`.
- The pictures for choosing a shape or a pattern are the user's own design, made by up to three workers of their own and a second small viewer, with fewer triangles (`small` in `job.js`). Those in view come first, and finished ones are kept in `done`.
- All colours come from `colour` in `../app/design.js`, for 2D and 3D. The rule for low to high is written there and in `../core/src/height.rs`, and a test compares both.

## Objects

`solid.object` is `flat`, or the object the cells are rolled around. `../core/src/roll.rs` does this without a grid: the cells live on a strip whose ends meet, and triangles are halved until they are close enough to the true surface. The largest error in mm is part of the job. `../core/src/exact.rs` makes the double net, and the faces and edges of every surface for a STEP file, which `step.rs` writes. `foam.rs` fills a ball or the wall of an object with cells. `flat.rs` does the same for a flat piece, with real arcs. The screen shows the quick triangles of `height.rs` and `roll.rs`, and the files for saving come from the formulas. Both start from the same cells. A new turned object needs an entry in `../app/objects.js`, a form in `profile` of `roll.rs`, and an icon in `main.js`.

Only the centres of the cells are kept, in `pts` of the design, and 2D and 3D use the same ones. 2D shows the object laid flat, `../engine/around.js`. `wrap` in `../app/design.js` is the only step that loses something, and the flat drawing from before waits in `flat`. What each setting does to the cells is a table in voronoi-context, `specification/spec.md`.

## Animals

`OBJECTS.animal` is free like foam: it has cells of its own, no 2D view and no STEP file. Its sizes are numbers, so the animal is its place in `IDS` of `../app/animals.js`, and new ones only come at the end.

- **An animal is a function of the style** that gives named round parts: lines of balls and egg shapes, at y ≥ 0, since both sides are the same. The line `body` goes from the back to the front, and `head` is always an egg. Parts with the same name turn into each other, and any other part shrinks into the head or the body.
- **`last` says when the openings of a part come,** from 0 to 1, and more than 1 for never. 0 is from the back downwards. `aims` are cells with a place of their own, such as the plates of the turtle.
- **The solid is closed by how it is made:** the skin, the same surface one wall deeper, and for each opening a side between both edges. A cell whose edges don't fit gets smaller, and stays closed at last. A thin part such as an ear gets a hole right through it.
- The disk for a tag is part of the formula, so it is one piece with the animal. No opening comes near it.
- `../core/tests/animals.test.mjs` tries every animal at both ends of every slider, with and without a disk, and halfway to every other one. A new animal needs only its function and its line in `COLLECTIONS`.

## The menu

A list with one open section at a time, `SECTIONS` in `main.js`. Its limits are in voronoi-context, `specification/menu-model.md`.

## The core

`../core/` is Rust without dependencies. The same function `run` has two ways out:

- **WebAssembly**. The page uses only this, everywhere, in one background worker.
- **Native**, for tests and to debug the calculation. The local server below also shows the page, which then runs WebAssembly too.

      cd core
      cargo run --bin dev            # http://localhost:8080/3d/
      cargo run --bin dev -- lan     # also for a phone in the same home network

Needs [Rust](https://rust-lang.org/tools/install) with `rustup target add wasm32-unknown-unknown`. Windows with Smart App Control on does not start programs built on the computer itself.

Tests: `node --test core/tests/shapes.test.mjs` checks every design of the library in all looks, `core/tests/objects.test.mjs` the objects and the 3MF file, `core/tests/native.test.mjs` compares native with WebAssembly while the local server runs, and `cargo test` in `core/` checks the parts.
