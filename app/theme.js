// Light, dark, or whatever the system says. Runs before the page is drawn, so that it never flashes in the other one.
(() => {
  const key = 'voronoi:theme', dark = matchMedia('(prefers-color-scheme: dark)'); let pick = 'system';
  const read = () => { try { const v = JSON.parse(localStorage.getItem(key)); pick = ['light', 'dark'].includes(v) ? v : 'system'; } catch { /* no storage: follow the system */ } };
  const show = () => { document.documentElement.dataset.theme = pick === 'system' ? dark.matches ? 'dark' : 'light' : pick; };
  read(); show(); dark.addEventListener('change', show);
  addEventListener('storage', (e) => { if (!e.key || e.key === key) { read(); show(); dispatchEvent(new Event('themepick')); } }); // changed in another tab
  globalThis.voronoiTheme = { get: () => pick, set: (v) => { pick = v; try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* only for now */ } show(); } };
})();
