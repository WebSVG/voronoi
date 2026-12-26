# The new Voronoi editor

Plain JavaScript modules, no build step and no server code. Start a web server in the root folder of the repository and open `/app/`:

    python -m http.server 8080 --bind 127.0.0.1

| File | What it does |
| --- | --- |
| `../engine/` | The pattern maths, without a web page. Run its tests with `node --test` in that folder |
| `design.js` | The settings of a design, and saving and opening designs, links and seeds of the classic editor |
| `sections.js` | The sections of the panel and their controls |
| `guide.html` | The user guide. `guide/make.mjs` draws its pictures with the engine |
| `main.js` | Drawing, panel, shortcuts, files, mouse and keys |

Sizes are always mm inside. Units only change what is shown.
SVG files state the size in mm and use 96 units per inch. DXF files are in mm.
