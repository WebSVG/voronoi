// What has to be known before the page is drawn, so that nothing flashes or jumps: light or dark, and the place of the controls.
// Light, dark, or whatever the system says.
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
// Two modes: controls at the side, or below the drawing with one section at a time. The shape of the window decides.
// A click on the other mode wins and is remembered. A click on the mode that suits the window gives the choice back to it.
(() => {
  const key = 'voronoi:controls', phone = matchMedia('(max-width:820px) and (max-aspect-ratio:5/4),(max-width:559px)'), low = matchMedia('(max-height:500px)'); let picked = null; // phones have a layout of their own
  const read = () => { try { picked = JSON.parse(localStorage.getItem(key)); } catch { /* no storage: the window decides */ } };
  const suits = () => innerWidth < innerHeight * 1.25 ? 'under' : 'side', mode = () => low.matches ? 'side' : ['side', 'under'].includes(picked) ? picked : suits(), below = () => !phone.matches && mode() === 'under';
  // the pages call this twice while they load: at the start of the body, and when the bar and the links in the corner are there
  const show = () => {
    const under = below(), at = (id) => document.getElementById(id), stage = at('stage'), corner = at('corner'); document.body.dataset.mode = under ? 'under' : 'side';
    if (corner && under === stage.contains(corner)) under ? at('look').after(corner) : stage.append(corner); // below the drawing the links are in the bar
    document.querySelectorAll('button[data-mode]').forEach((e) => e.setAttribute('aria-pressed', e.dataset.mode === mode()));
  };
  read(); globalThis.voronoiControls = { phone, low, below, show, pick: (m) => { picked = m === suits() ? null : m; try { localStorage.setItem(key, JSON.stringify(picked)); } catch { /* only for now */ } show(); } };
})();
