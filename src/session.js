'use strict';
/*
 * The windows and tabs there were: session.json, written each time something opens, closes or moves; what the next
 * start opens again; and what Ctrl+Shift+T brings back. Nothing of a private window is ever among them.
 *   closed   the last 25: { url, title } a tab   { group: [tabs] } those of last time   { group, win } a window
 */
const { settings } = require('./settings');

/* wins   store: session.json   make(options): a window   trail(tab): the pages before and after its own (tabsleep.js)
   newtab, isNewtab, isInternal: our own pages   quitting() */
module.exports = ({ wins, store, make, trail, newtab, isNewtab, isInternal, quitting }) => {
  const closed = [], normal = () => wins.filter(w => !w.private && !w.win.isDestroyed());
  const keep = x => { closed.push(x); if (closed.length > 25) closed.shift(); };
  const picture = w => ({
    // (a window that is put away tells Windows neither where it was nor that it filled the screen)
    bounds: w.win.getNormalBounds(), maximized: w.win.isMinimized() ? !!w.max : w.win.isMaximized(),
    // (a tab where nothing has come, only a file or an empty answer, has no page to open again)
    tabs: w.tabs.map(t => ({ url: isNewtab(t.url) || t.empty ? '' : t.url, title: t.title, pinned: !!t.pinned || undefined, trail: trail(t) })),
    active: Math.max(0, w.tabs.findIndex(t => t.id === w.activeId))
  });
  let timer = null;
  function soon() { if (quitting()) return; clearTimeout(timer); timer = setTimeout(save, 1000); }
  function save() {
    const open = normal(); if (!open.length) return;   // (only a private window or the downloader is left: the last session stays as it was)
    store.data = { windows: open.map(picture), closed: closed.slice(-25) };
    store.flush();
  }
  /* a window is about to close. The last normal one is the session itself, any other comes back with Ctrl+Shift+T */
  function closing(w) {
    if (w.private) return; if (normal().length < 2) return save();
    const { tabs, ...win } = picture(w); if (tabs.some(t => t.url && !isInternal(t.url))) keep({ group: tabs, win });
  }

  /* a window as it was: its tabs sleep until they are looked at */
  function bring(s, show) {
    const w = make({ bounds: s.bounds, maximized: s.maximized, show });
    for (const t of s.tabs) w.createTab(t.url || newtab, { activate: false, discarded: true, title: t.title, pinned: !!t.pinned, trail: t.trail });
    return { w, id: w.tabs[Math.min(s.active || 0, w.tabs.length - 1)].id };
  }
  function reopen(w) {
    const c = !w.private && closed.pop(); if (!c) return;
    if (c.win) { const { w: x, id } = bring({ ...c.win, tabs: c.group }); x.activate(id); }
    // the tabs of last time (closed with "restore my tabs" off): all of them, like Chrome; only the first loads now
    else if (c.group) c.group.filter(x => x && x.url).forEach((x, i) => w.createTab(x.url, { activate: !i, discarded: i > 0, title: x.title }));
    else w.createTab(c.url);
    soon();
  }

  /* the website that is opened again first, if any */
  const lastSite = () => (settings.data.restoreTabs && (store.data.windows || []).map(w => (w.tabs && w.tabs[w.active || 0] || {}).url).find(u => u && !isInternal(u))) || '';
  let begun = false;
  /* the windows of last time, or a new one: at the start, and when a window is wanted and no normal one is left. With a
     link that link alone is loaded */
  function open(link) {
    const d = store.data;
    // closed tabs from before the restart
    if (!begun) for (const c of (Array.isArray(d.closed) ? d.closed : [])) if (c && (c.url || Array.isArray(c.group))) closed.push(c);
    begun = true;
    // (old single-window format supported too)
    const saved = (d.windows || (d.tabs ? [{ tabs: d.tabs, active: d.active, bounds: settings.data.bounds, maximized: settings.data.maximized }] : [])).filter(s => s.tabs && s.tabs.length);
    if (!settings.data.restoreTabs || !saved.length) {
      // not restored: what was open last time is the first thing Ctrl+Shift+T brings back
      const last = saved.flatMap(s => s.tabs.map(t => ({ url: t.url, title: t.title }))).filter(t => t.url && !isInternal(t.url));
      if (last.length) keep({ group: last });
      const { bounds, maximized } = saved.at(-1) || settings.data, w = make({ bounds, maximized }); w.createTab(link || newtab);
      return w;
    }
    // the window the link opens in comes last, on top of the others
    const at = link ? Math.max(0, saved.findIndex(s => s.tabs.some(t => t.url === link))) : -1; let w, id;
    for (const s of [...saved.filter((x, i) => i !== at), ...(link ? [saved[at]] : [])]) {
      const here = link && s === saved[at];
      ({ w, id } = bring(s, link && !here ? 'behind' : true));
      if (!link) w.activate(id);
      else if (!here) { w.activeId = id; w.pushState(); }
      else { const same = w.tabs.find(t => t.url === link); if (same) w.activate(same.id); else w.createTab(link); }
    }
    return w;
  }
  return { closed, keep, soon, save, closing, reopen, lastSite, open };
};
