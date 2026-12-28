# Plan: own colours for cells, also in links

Status: proposed on 28 December 2026. Nothing is built yet. Checked against `879b9fa` on `master`, which is also what
[voronoi-editor.web.app](https://voronoi-editor.web.app/) serves.

## Goal

A visitor can give single cells a colour of their own, and **Copy link** opens exactly the same picture for someone else. First
use: the [butterfly on the project page](https://homesmartmesh.github.io/projects/voronoi/), with orange upper and yellow lower wings.

## What is there today

| | Drawing | SVG | Copy link | Design file |
| --- | --- | --- | --- | --- |
| One colour for all cells (`tint`) | yes | yes | yes | yes |
| Random colours (`colours`, a number that makes the set) | yes | yes | yes | yes |
| Frame colour (`frame`) | yes | yes | yes | yes |
| A chosen colour for one cell | **no** | the engine can | **no** | **no** |

- `toSvg` in `engine/export.js` asks a function `colour(i)` for the fill of every piece, and a test covers it (issue 33). So the export is ready.
- What is missing is a place in the design to keep chosen colours. `colour(d)` in `app/design.js` only knows `tint` and `colours`.
- Random colours do survive a link: the SVG made after opening the link is the same, tested with 60 and with 192 cells.
- DXF files have no colours for cells. This plan does not change that.

## Will it fit in a link?

A link holds the design as JSON in base64 after `#d=`. `toLink` refuses more than 8000 characters. Lengths in characters, with the
browser's own `CompressionStream('deflate-raw')` for the last column:

| Design | Now | Compressed |
| --- | --- | --- |
| Butterfly, 192 cells, as it is | 7558 | 2568 |
| The same in two chosen colours | 8126, refused | 2640 |
| The same with 20 chosen colours | 8530, refused | 3022 |
| The same, a different colour for each cell | 11040, refused | 4298 |
| Box with 200 cells, moved by hand | 4275 | 1578 |
| Box with 400 cells, moved by hand | 8483, refused | 3016 |
| Box with 1000 cells, moved by hand | 21111, refused | 7306 |

Colours are cheap. The outline and the cell centres fill the link. Compression makes room for the colours, and also makes links
possible for designs that are refused today. So it comes first.

## Step 1: compressed links

Useful alone, and can go live before step 2.

- [ ] New form `#z=`: the same JSON, compressed with `deflate-raw`, then base64 as now. The limit of 8000 characters stays.
- [ ] `#d=` opens forever. Many links are already shared, and the project page uses one.
- [ ] Copy whichever form is shorter. A browser without `CompressionStream` copies `#d=` and says so if the design is too large.
- [ ] Opening becomes asynchronous. Today `main.js` reads the link in one line at the start (`d = linked() || saved || first()`) and
  again on `hashchange`. Wait for the link before the first drawing, so that no other design flashes up, and ignore a slow result
  if a newer link arrived.
- [ ] Copying becomes asynchronous too. Safari only allows the clipboard directly after the click, so pass a promise in a
  `ClipboardItem`, or prepare the link beforehand. Test this on a real iPhone.
- [ ] Nothing in a link is trusted: stop unpacking at a fixed size, for example 200 KB, and then go through `check` as now. A broken
  link leads to the normal start, with a message.

## Step 2: a colour per cell

- [ ] New field in the design: `paint: null` or `{ palette: ['#ffc83d'], cells: [0, 1, 1, 0] }`. There is one number for each cell centre: 0
  means no own colour, 1 is the first in the palette. This is short, and compresses well.
- [ ] `colour(d)` returns the own colour if there is one, otherwise `tint` or the random colour as now. The drawing, the SVG and Try next
  all use this function, so they follow.
- [ ] `check` accepts `paint` only with valid colours, numbers inside the palette and one number per cell. Otherwise it drops only `paint`.
- [ ] Keep colours with their cells. They are stored by position in `pts`, so each change of `pts` has to change `paint` too:

  | Change | Own colours |
  | --- | --- |
  | Move a cell, or change size, bars or roundness | stay |
  | Add | the new cell gets 0 |
  | Remove | the number of that cell is removed |
  | Other number of cells, cells moved by hand before | kept cells keep theirs, new ones get 0 |
  | New pattern, other outline, density or evenness | cleared, because all cells are new. Undo brings them back |

- [ ] `toLink` includes `paint`. Then always include `pts` as well, so that colours can never land on other cells.
- [ ] Old designs and links have no `paint` and look as before.

## Step 3: choosing the colours

A proposal, to be decided with mock-ups or directly in the editor:

- [ ] A fourth tool **Colour** beside Move, Add and Remove. A click or a stroke over cells gives them the chosen colour.
- [ ] The colour field, and the colours already in use, appear while the tool is active. One entry takes the own colour away again.
- [ ] Picking "One colour" or "Random" in the panel changes only cells without an own colour. "Clear" removes all own colours.
- [ ] One stroke is one step for Undo.
- [ ] Only for **Pieces**. A frame has no cells in its file, so the note about colours says it there.
- [ ] Add it to the user guide and the guide inside the editor.

## Tests

- [ ] A `#d=` link from today opens the same design: use the butterfly link as a fixed example.
- [ ] For all rows of the table above: design, link and design again give the same SVG.
- [ ] Too long, broken and very large unpacked links are refused without an error on the page.
- [ ] Move, Add, Remove, Undo and a new number of cells keep the right colours on the right cells.
- [ ] By hand: Chrome, Firefox, Safari on an iPhone, and Chrome on Android.

The tests in `engine/test` do not cover `app/design.js` yet, so links need a first test file there.

## Afterwards

- In the repository [homesmartmesh.github.io](https://github.com/HomeSmartMesh/homesmartmesh.github.io), `scripts/make-butterfly.mjs` makes the butterfly and its link with
  the code of this editor. Add the yellow wings there. Its page draws all cells in one colour, so that needs a small change too.
- `firebase.json` uploads every file that it does not exclude. Add `plans/**` to its `ignore` list, so that plans are only on GitHub.

## To decide

1. Is a **Colour** tool beside Move, Add and Remove the right place? Recommended: yes, because it acts on single cells like the others.
2. May step 1 go live alone? Recommended: yes, it already helps designs with many cells.
