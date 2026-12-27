// Light, dark, or whatever the system says. Runs before the page is drawn, so that it never flashes in the other one.
(() => {
  const key = 'voronoi:theme', dark = matchMedia('(prefers-color-scheme: dark)'); let pick = 'system';
  const read = () => { try { const v = JSON.parse(localStorage.getItem(key)); pick = ['light', 'dark'].includes(v) ? v : 'system'; } catch { /* no storage: follow the system */ } };
  const show = () => { document.documentElement.dataset.theme = pick === 'system' ? dark.matches ? 'dark' : 'light' : pick; };
  read(); show(); dark.addEventListener('change', () => { show(); dispatchEvent(new Event('themepick')); });
  addEventListener('storage', (e) => { if (!e.key || e.key === key) { read(); show(); dispatchEvent(new Event('themepick')); } }); // changed in another tab
  // one button goes through all three; the first click away from the system always changes something
  const next = () => { const order = dark.matches ? ['system', 'light', 'dark'] : ['system', 'dark', 'light']; return order[(order.indexOf(pick) + 1) % 3]; };
  globalThis.voronoiTheme = { get: () => pick, next, set: (v) => { pick = v; try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* only for now */ } show(); } };
})();
