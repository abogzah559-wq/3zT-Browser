'use strict';
/*
 * The small windows websites open (window.open with a size: signing in, paying, a player, a call): a plain window with the
 * page alone in it. What a tab has besides its page it has as well: the right-click menu, the page that says why something
 * did not open, links for other programs. Its links become tabs of the window it came from, and there it asks for the
 * camera and the like, with the answers its website has. It stays when the page that opened it goes.
 */
const path = require('path');
const { BrowserWindow, WebContentsView } = require('electron');
const { settings } = require('./settings');
const DISK = require('./diskpages');

/* wins   newWindow(options)   doors(tab, wc): links for other programs, and new windows   menus, commands, asks: the modules
   quitting() */
module.exports = host => {
  const all = new Map();   // web contents -> { tab: it, as menus and commands see one, from: the tab that opened it }
  const there = t => t.win.tabs.includes(t), windowOf = ({ tab, from }) => (there(from) ? from.win : host.wins.find(w => w.partition === tab.win.partition));
  const tabIn = x => { const w = windowOf(x); return w ? (there(x.from) ? x.from : w.active()) : null; };

  function add(win, opener) {
    const wc = win.webContents, from = all.has(opener.view.webContents) ? all.get(opener.view.webContents).from : opener, { private: priv, partition, darkSites, adSites } = from.win;
    const w = { win, small: true, private: priv, partition, darkSites, adSites, tabs: [], active: () => tab, closeTab: () => win.close(), pushState() {}, menu: menuIn(win),
      createTab(url, o = {}) { const to = windowOf(x); if (!to) return host.newWindow({ like: w, url: null }).createTab(url, o); const t = to.createTab(url, o); if (o.activate !== false) to.win.focus(); return t; } };
    const tab = { win: w, view: { webContents: wc, getBounds: () => ({ x: 0, y: 0 }) }, get url() { return wc.getURL(); } }, x = { tab, from };
    all.set(wc, x); wc.once('destroyed', () => all.delete(wc));
    host.commands.small(w); host.doors(tab, wc); host.asks.watch(wc);
    wc.on('did-create-window', y => add(y, tab));
    wc.on('context-menu', (e, p) => { for (const k of ['linkURL', 'srcURL']) p[k] = DISK.open(p[k], wc.getURL()); host.menus.page(tab, p); });
    wc.on('did-fail-load', (e, code, desc, url, isMain) => { if (isMain && code !== -3 && desc) require('./failed')(wc, code, desc, url); });
    win.on('close', e => { if (host.quitting() || !tabIn(x)) return; e.preventDefault(); host.asks.leave([tab]).then(yes => { if (yes && !wc.isDestroyed()) wc.close(); }); });
  }
  /* its right-click menu, in a view of its own over the page. The keyboard stays with the page, and what is typed goes to the menu */
  function menuIn(win) {
    const wc = win.webContents; let view = null;
    const shut = () => { const v = view; view = null; if (!v || win.isDestroyed()) return; const had = v.webContents.isFocused(); win.contentView.removeChildView(v); v.webContents.close(); if (had) wc.focus(); };
    win.on('resize', shut); win.on('blur', () => setTimeout(() => { if (!win.isDestroyed() && !win.isFocused()) shut(); }, 50));
    wc.on('before-input-event', (e, i) => { if (!view) return; e.preventDefault(); if (i.type === 'keyDown') view.webContents.executeJavaScript(`key(${JSON.stringify(i.key)})`).catch(() => {}); });
    return async (items, { x, y }) => {
      shut(); const v = view = new WebContentsView({ webPreferences: { partition: 'tzt-ui', contextIsolation: true, sandbox: true, focusOnNavigation: false } }), [width, height] = win.getContentSize(), of = [items.map(i => i && { label: i.label, keys: i.keys, off: i.enabled === false }), x, y, settings.data.lang !== 'en'];
      v.setBackgroundColor('#00000000'); v.setBounds({ x: 0, y: 0, width, height }); win.contentView.addChildView(v);
      const n = await v.webContents.loadFile(path.join(__dirname, 'ui', 'menu.html')).then(() => v.webContents.executeJavaScript(`shown(...${JSON.stringify(of)})`)).catch(() => -1);
      if (view !== v) return; shut(); if (n >= 0) items[n].click();
    };
  }
  /* it asks in the bar of the window it came from: that one comes forward, and goes back behind it after the answer */
  function forward(tab) {
    const win = BrowserWindow.getFocusedWindow(), x = win && all.get(win.webContents); if (!x || tabIn(x) !== tab) return () => {};
    if (tab.win.activeId !== tab.id) tab.win.activate(tab.id); tab.win.win.focus();
    return () => { if (!win.isDestroyed()) win.focus(); };
  }
  /* those that end with this window, or with all of 3zT: they may ask before it */
  const going = w => { const left = w ? host.wins.filter(x => x !== w && (!w.private || x.partition === w.partition)) : []; return left.length ? [] : [...all.values()].map(x => x.tab).filter(t => !w || !w.private || t.win.partition === w.partition); };
  return {
    add, forward, going, of: wc => (all.get(wc) || {}).tab,
    tabOf: wc => { const x = all.get(wc); return x ? tabIn(x) : null; },
    /* a private session ends with its last window */
    end: partition => { for (const [wc, x] of all) if (x.tab.win.partition === partition) wc.close(); }
  };
};
