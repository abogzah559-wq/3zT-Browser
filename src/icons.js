'use strict';
/*
 * The small pictures of websites: in the tabs, in the lists, on the shortcuts of the new tab page.
 *   favicons.json    of every page visited lately; large, so it is read while the browser goes on
 *   shortcuts.json   of the shortcuts alone; small, so a new tab page has them before it shows its first picture. The one
 *                    of a website nobody was on yet is asked for once (Google's icon service) and kept
 */
const { nativeImage, net } = require('electron');
const { makeStore } = require('./store');
const { normUrl, hostOf } = require('./urls');

const MOST = 1500, KEEP = 6000;   // characters: an icon this small is kept as it is

/* bookmarks: src/bookmarks.js   changed(): the new tab pages that are open should look again */
module.exports = (bookmarks, changed) => {
  const all = makeStore('favicons.json', {}, { later: true, wait: 15000 }), own = makeStore('shortcuts.json', {}, { later: true });
  const asked = new Set();      // websites the icon service was asked for since the start
  let mine = [], text = '', timer = null, looked = false;

  const of = url => (/^https?:/i.test(url || '') && (all.loaded && (all.data['u:' + normUrl(url)] || all.data['h:' + hostOf(url)]) || own.loaded && own.data[url])) || '';
  const row = () => [...bookmarks.store.data.children.map(c => c.url), ...mine].filter(u => /^https?:/i.test(u || ''));

  /* icons are shown at 16 px (32 on a high-DPI screen): kept at 32 px, so the icon file stays small. Sites hand out
     icons of up to 150 KB (512 px app icons); kept as they were, a few hundred of them made favicons.json about 10 MB,
     read whole when the browser starts and written whole after every new icon. An icon the image decoder can't read
     (SVG) is kept as it is up to 24 KB, and dropped above that (the tab shows the default icon). */
  function small(data) {
    if (typeof data !== 'string' || !data.startsWith('data:')) return '';
    if (data.length <= KEEP) return data;
    try {
      const img = nativeImage.createFromDataURL(data);
      if (img.isEmpty()) return data.length <= 4 * KEEP ? data : '';   // (SVG: not decoded here)
      const { width, height } = img.getSize();
      const out = (Math.max(width, height) > 32 ? img.resize(width >= height ? { width: 32, quality: 'best' } : { height: 32, quality: 'best' }) : img).toDataURL();
      return out.length < data.length ? out : (data.length <= 4 * KEEP ? data : '');
    } catch (e) { return ''; }
  }
  /* an icon as text; '' when it is none */
  async function load(url, get) {
    const r = await get(url), type = (r.headers.get('content-type') || '').split(';')[0].trim() || 'image/x-icon'; if (!/^image\//i.test(type)) return '';
    const buf = Buffer.from(await r.arrayBuffer()); return buf.length && buf.length <= 150000 ? `data:${type};base64,${buf.toString('base64')}` : '';
  }

  /* the icon of a page that was opened */
  async function visited(url, icon, get) {
    if (!/^https?:|^data:/i.test(icon) || !/^https?:/i.test(url)) return '';
    const data = small(/^data:/i.test(icon) ? icon : await load(icon, async u => { const r = await get(u); if (!r.ok) throw new Error(r.status); return r; })); if (!data) return '';
    all.data['u:' + normUrl(url)] = all.data['h:' + hostOf(url)] = data;
    const keys = Object.keys(all.data); if (keys.length > MOST + 100) drop(keys.slice(0, keys.length - MOST), []);
    all.save(); if (row().some(u => hostOf(u) === hostOf(url))) soon();
    return data;
  }

  /* what the new tab page shows first: [the bookmarks, the icons of its shortcuts]. urls: shortcuts it keeps itself */
  function first(urls) {
    if (urls.join() !== mine.join()) { mine = urls; text = ''; soon(); }
    if (!text) {
      if (all.loaded || !Object.keys(own.data).length && row().length && all.data) fill();   // (none kept yet: the large file is read on the spot, this once)
      text = JSON.stringify([bookmarks.store.data, own.data]); if (!looked) timer ||= setTimeout(look, 5000);
    }
    return text;
  }
  /* shortcuts.json as it should be; gives back the addresses without an icon */
  function fill() {
    const next = {}, none = []; for (const u of row()) { const i = of(u) || own.data[u]; if (i) next[u] = i; else none.push(u); }
    if (JSON.stringify(next) !== JSON.stringify(own.data)) { own.data = next; text = ''; }
    return none;
  }
  const soon = () => { text = ''; timer ||= setTimeout(look, 5000); };
  async function look() {
    timer = null; looked = true; await Promise.all([bookmarks.store.ready, all.ready, own.ready]); let came = false;
    for (const u of fill()) {
      const host = hostOf(u); if (asked.has(host)) continue; asked.add(host);
      const i = await load('https://www.google.com/s2/favicons?sz=64&domain_url=' + encodeURIComponent(u), a => net.fetch(a, { credentials: 'omit' })).catch(() => { asked.delete(host); return ''; });   // (no connection: with the next look)
      if (i) { own.data[u] = i; came = true; }
    }
    if (came) { own.save(); text = ''; changed(); }
  }

  // the icons saved before they were made small: once, a little at a time, after the browser has started
  function shrink(done) {
    const keys = Object.keys(all.data).filter(k => typeof all.data[k] === 'string' && all.data[k].length > KEEP); let i = 0;
    const step = () => {
      for (const end = Math.min(i + 40, keys.length); i < end; i++) { const v = small(all.data[keys[i]]); if (v) all.data[keys[i]] = v; else delete all.data[keys[i]]; }
      if (i < keys.length) return void setTimeout(step, 50);
      if (keys.length) all.save(); done();
    };
    step();
  }
  /* those of another browser; how many they were */
  function take(got) { let n = 0; for (const k in got) { const v = small(got[k]); if (v) { all.data[k] = v; n++; } } all.save(); soon(); return n; }
  /* these are not kept any longer, but for those of the bookmarks and of the addresses in `stay` */
  function drop(keys, stay) { const keep = new Set([...stay, ...bookmarks.urls()].flatMap(u => ['u:' + normUrl(u), 'h:' + hostOf(u)])); for (const k of keys) if (!keep.has(k)) delete all.data[k]; }
  /* something was taken out of the history, and `left` is left of it */
  async function forget(left) { await Promise.all([bookmarks.store.ready, all.ready]); drop(Object.keys(all.data), left); all.save(); }
  return { stores: [all, own], ready: all.ready, of, visited, first, soon, shrink, take, forget };
};
