# The new Voronoi editor

Plain JavaScript modules, no build step and no server code. Start a web server in the root folder of the repository and open its main page. `index.html` in the root folder is the page of the editor, and `app/index.html` only leads there:

    python -m http.server 8080 --bind 127.0.0.1

| File | What it does |
| --- | --- |
| `../engine/` | The pattern maths, without a web page. Run its tests with `node --test` in that folder |
| `../engine/skins.js` | The patterns: rules that place the cells of any outline and choose their colours |
| `design.js` | The settings of a design, and saving and opening designs, links and seeds of the classic editor |
| `objects.js` | The objects of the 3D page that the cells can be rolled around |
| `animals.js` | The animals of the 3D page, as round parts |
| `recipes.js` | What people choose to start from, one line of data each. `core/tests/recipes.test.mjs` checks them all |
| `sections.js` | The sections of the panel and their controls |
| `icons.js` | Draws an icon |
| `library.js`, `library/` | Choosing by picture: the first section, the full pages for patterns, shapes and ready designs, the small pictures of the shapes (`shapes.js`), and one design (`.json`) and one small picture (`.svg`) for each reference. Links use the references, so never change or reuse one |
| `tour.js` | The guide inside the editor, which lights up one function at a time |
| `guide.html` | The long user guide on a page of its own. `guide/make.mjs` draws the pictures of both guides with the engine |
| `theme.js` | Light, dark or as the system says, for the editor and the guide |
| `main.js` | Drawing, panel, shortcuts, files, mouse and keys |

Sizes are always mm inside. Units only change what is shown.
SVG files state the size in mm and use 96 units per inch. DXF files are in mm.
