# Voronoi editor

Free Voronoi pattern generator in your browser. Make a pattern in real size inside any outline, change single cells, and save it as SVG or DXF for laser cutting, CNC, 3D printing or drawing. No ads and no account.

**[Open the editor](https://voronoi-editor.web.app/)** or read the **[user guide](https://voronoi-editor.web.app/app/guide.html)**.

[![The editor with a coloured Voronoi pattern and its controls](app/share.png)](https://voronoi-editor.web.app/)

| | | |
| --- | --- | --- |
| ![More and more cells](app/guide/count.svg) | ![A cell is moved and its neighbours follow](app/guide/move.svg) | ![The pattern in four outlines](app/guide/outlines.svg) |
| Choose how many cells | Move, add or remove single cells | Use an outline, or import your own |

## What it does

- Real sizes in mm, cm and inch
- Four outlines, or your own SVG file with holes
- Cell number, evenness, and smaller cells towards one side or from a picture
- Bar width, outer rim, roundness, and the diameter of a milling tool
- Exact geometry: corners are true arcs in SVG and DXF
- A frame, loose pieces or single cutting lines
- SVG and DXF files, links and design files

## Questions and ideas

Ask in the [discussions](https://github.com/WebSVG/voronoi/discussions). Photos of printed patterns are on the [3D printing page](https://homesmartmesh.github.io/3dprinting/voronoi/).

## Classic editor

The first version stays online at [voronoi-editor.web.app/classic](https://voronoi-editor.web.app/classic/), with [its own guide](classic/README.md).

## Code

Plain JavaScript modules without a build step. The new editor is in [app](app/README.md), the pattern maths in `engine`, and the first version in `classic`. MIT licence. The objects and ready designs in 3D are CC0, see [3d/ready/LICENSE](3d/ready/LICENSE).
