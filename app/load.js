// Starts a page. A browser may keep each file for ten minutes, so right after an update it could mix old and new ones, and the page stayed empty.
// So with a new version all files are fetched again first, before the first one runs. The list and the version are written by tools/version.mjs
(async () => {
  const me = document.currentScript, v = new URL(me.src).search, page = me.dataset.page, root = new URL('..', me.src), key = 'voronoi:files:' + page;
  const FILES = {"2d":["app/main.js","app/tour.js","app/library.js","app/library/list.js","engine/skins.js","engine/geometry.js","engine/voronoi.js","engine/seeds.js","engine/follow.js","app/icons.js","app/objects.js","app/animals.js","app/library/shapes.js","engine/index.js","engine/outlines.js","engine/corners.js","engine/pattern.js","engine/export.js","engine/svg-import.js","engine/around.js","app/design.js","app/sections.js"],"3d":["3d/main.js","3d/viewer.js","app/design.js","engine/index.js","engine/geometry.js","engine/voronoi.js","engine/seeds.js","engine/outlines.js","engine/corners.js","engine/pattern.js","engine/export.js","engine/svg-import.js","engine/follow.js","engine/skins.js","engine/around.js","app/objects.js","app/animals.js","app/tour.js","app/library.js","app/library/list.js","app/icons.js","app/library/shapes.js","3d/job.js","3d/studio.js","app/recipes.js","3d/turning.js","3d/drawing.js","3d/export.js","3d/ready.js","3d/nature.js","3d/worker.js","3d/three-mf.js","3d/core.wasm"]};
  const read = (s, k) => { try { return s[k]; } catch { return undefined; } }, write = (s, k, x) => { try { s[k] = x; } catch { /* private window */ } };
  const fresh = async () => { const l = await Promise.all(FILES[page].map((f) => fetch(new URL(f, root), { cache: 'reload' }).then(async (r) => { await r.arrayBuffer(); return r.ok; }).catch(() => false))); if (l.every(Boolean)) write(localStorage, key, v); };
  if (read(localStorage, key) !== v) await fresh();
  try { await import(new URL(FILES[page][0], root)); } catch (e) {
    console.error(e); if (read(sessionStorage, key) !== v) { write(sessionStorage, key, v); if (read(sessionStorage, key) === v) { await fresh(); location.reload(); return; } }
    const n = document.getElementById('note'); if (n) { n.textContent = 'The page could not be loaded. Check your connection and reload it.'; n.hidden = false; }
  }
})();
