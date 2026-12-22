'use strict';
/*
 * The colour behind the toolbar: the site's own, read once from the top edge of its page and kept while 3zT is open,
 * so it never changes under you. A site is read again only when it changed between dark and light.
 * Only a page that is on screen, has a size and knows whether it is dark (darkmode.js) is read; until then the bar
 * has the colour of the site's page before it, or its own look. A header that is a picture or a gradient has no single colour: then the site's declared theme
 * colour, or none.
 */
const { hostOf } = require('./urls');

const WORLD = 1998, AGAIN_MS = 400;
const cache = new Map();   // "host state" -> [r,g,b], or 'none'
const last = new Map();    // host -> the state its last page had: what a new page of it is taken for until it has told
const light = c => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 > 0.6;

/* <meta name="theme-color"> as [r,g,b], two frames after now (what was just decided is on screen by then) */
const THEME = `new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => { try {
  const m = document.querySelector('meta[name="theme-color"]:not([media])') || document.querySelector('meta[name="theme-color"]');
  if (!m || !m.content) return done(null);
  // the browser reads the colour (any CSS form) on a canvas of its own; nothing is added to the page
  const x = new OffscreenCanvas(1, 1).getContext('2d'); x.fillStyle = '#010203'; x.fillStyle = m.content.trim();
  const v = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(x.fillStyle);
  done(v && x.fillStyle !== '#010203' ? [v[1], v[2], v[3]].map(h => parseInt(h, 16)) : null); } catch (e) { done(null); } })))`;

/* the main colour of a thin band just under the top edge - below the first few pixels, where loading bars and borders
   sit - if it really covers the band; null: no such colour; undefined: nothing to read */
async function band(view) {
  const { width } = view.getBounds(); if (width < 40) return undefined;
  const img = await view.webContents.capturePage({ x: 0, y: 0, width, height: 12 });
  const sz = img.getSize(), bmp = img.toBitmap();   // BGRA
  if (sz.width < 20 || sz.height < 8 || bmp.length < sz.width * sz.height * 4) return undefined;
  const cnt = new Map(); let total = 0;
  const x0 = Math.round(sz.width * 0.02), x1 = sz.width - x0, step = Math.max(1, Math.round(sz.width / 400));
  for (let y = Math.round(sz.height / 3); y < sz.height; y++) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * sz.width + x) * 4, k = ((bmp[i + 2] >> 3) << 10) | ((bmp[i + 1] >> 3) << 5) | (bmp[i] >> 3);
      const c = cnt.get(k); total++;
      if (c) { c.n++; c.r += bmp[i + 2]; c.g += bmp[i + 1]; c.b += bmp[i]; } else cnt.set(k, { n: 1, r: bmp[i + 2], g: bmp[i + 1], b: bmp[i] });
    }
  }
  let best = null; for (const c of cnt.values()) if (!best || c.n > best.n) best = c;
  return best.n >= total * 0.4 ? [best.r, best.g, best.b].map(v => Math.round(v / best.n)) : null;
}

/* the colour for this tab, or null for the bar's own look. tab.dark: { state, sure } (sure: its page has told).
   `shown()`: the tab is still what its window shows */
function colourOf(tab, shown, changed) {
  const host = /^https?:/i.test(tab.url) ? hostOf(tab.url) : ''; if (!host) return null;
  const { state, sure } = tab.dark || { state: 'new' };   // (nothing yet: its page has not begun)
  if (sure) last.set(host, state);
  const key = host + ' ' + (sure || state !== 'new' ? state : last.get(host)), got = cache.get(key);
  if (got === undefined && sure && !(tab.dark.missed > 2) && !tab.tintBusy && tab.view && !tab.pip && shown()) read(tab, key, shown).then(changed);
  return Array.isArray(got) ? got : null;
}
async function read(tab, key, shown) {
  tab.tintBusy = true;
  const dark = tab.dark, view = tab.view, still = () => tab.dark === dark && tab.view === view && !view.webContents.isDestroyed() && shown();
  try {
    const theme = await Promise.race([view.webContents.executeJavaScriptInIsolatedWorld(WORLD, [{ code: THEME }]), new Promise(r => setTimeout(() => r(null), 2500))]).catch(() => null);
    const darkPage = !['light', 'off'].includes(dark.state), look = async () => (still() ? band(view) : undefined);
    let col = await look();
    if (col && darkPage && light(col)) { await new Promise(r => setTimeout(r, AGAIN_MS)); col = await look(); }   // (light over a dark page: maybe read too early)
    if (!still()) return;                            // read again when it is shown again
    if (col === undefined) { dark.missed = (dark.missed || 0) + 1; return; }
    if (!col && Array.isArray(theme)) col = theme;   // (Chromium darkens light sites, but not their declared colour)
    if (cache.size > 500) { cache.clear(); last.clear(); }             // (a long session: kept small)
    cache.set(key, col && !(darkPage && light(col)) ? col : 'none');
  } catch (e) { dark.missed = (dark.missed || 0) + 1; } finally { tab.tintBusy = false; }
}

module.exports = { colourOf };
