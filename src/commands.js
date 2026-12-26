'use strict';
/*
 * What the browser does for a key, for the wheel with Ctrl and for a button of the bar: the commands, and the keys that
 * call them. The keys are those of Chrome on Windows, and so is their order: a page is asked first, and what it uses
 * itself (Ctrl+K in an editor) is its own. Only the keys of tabs and windows (OURS) are never given to a page.
 * For all others each window has a menu that is not seen: Chromium looks in it when the page left the key alone.
 */
const { app, BaseWindow, dialog, Menu } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const { T } = require('./settings');

const KEYS = {   // named as Electron's accelerators are; `name:2`: the command `name` with 2
  new: 'Ctrl+T', newWindow: 'Ctrl+N', incognito: 'Ctrl+Shift+N', reopen: 'Ctrl+Shift+T', close: 'Ctrl+W Ctrl+F4', closeWindow: 'Ctrl+Shift+W',
  'cycle:1': 'Ctrl+Tab Ctrl+PageDown', 'cycle:-1': 'Ctrl+Shift+Tab Ctrl+PageUp',
  'shift:1': 'Ctrl+Shift+PageDown', 'shift:-1': 'Ctrl+Shift+PageUp', 'nth:0': 'Ctrl+9 Ctrl+num9',
  back: 'Alt+Left BrowserBack', forward: 'Alt+Right BrowserForward', home: 'Alt+Home BrowserHome', fullscreen: 'F11',
  reload: 'F5 Ctrl+R BrowserRefresh', hardReload: 'Shift+F5 Ctrl+F5 Ctrl+Shift+R', stop: 'Esc BrowserStop',
  address: 'Ctrl+L Alt+D Ctrl+K Ctrl+E BrowserSearch', pane: 'F6 Shift+F6', focusPage: 'Ctrl+F6', 'bar:menu': 'Alt+F Alt+E', 'bar:first': 'Alt+Shift+T', 'bar:last': 'F10', 'bar:tabs': 'Ctrl+Shift+A',
  find: 'Ctrl+F', 'findNext:1': 'F3 Ctrl+G', 'findNext:-1': 'Shift+F3 Ctrl+Shift+G',
  'zoom:0.1': 'Ctrl+= Ctrl+Shift+= Ctrl+numadd', 'zoom:-0.1': 'Ctrl+- Ctrl+Shift+- Ctrl+numsub', zoomReset: 'Ctrl+0 Ctrl+num0',
  bookmark: 'Ctrl+D', bookmarkAll: 'Ctrl+Shift+D', bookmarks: 'Ctrl+Shift+O BrowserFavorites', history: 'Ctrl+H', downloads: 'Ctrl+J', tasks: 'Shift+Esc', settings: 'Ctrl+Shift+Delete',
  print: 'Ctrl+P Ctrl+Shift+P', save: 'Ctrl+S', open: 'Ctrl+O', source: 'Ctrl+U', pip: 'Alt+P',
  devtools: 'F12 Ctrl+Shift+I', console: 'Ctrl+Shift+J', inspect: 'Ctrl+Shift+C'
};
for (let i = 1; i < 9; i++) KEYS['nth:' + i] = `Ctrl+${i} Ctrl+num${i}`;
const OURS = /^(new|newWindow|incognito|reopen|close|closeWindow|cycle)$/;
const SMALL = /^(close|closeWindow|back|forward|reload|hardReload|stop|zoom|zoomReset|fullscreen|print|devtools)$/;   // in a small window of a site (signing in)
const split = id => { const [name, arg] = id.split(':'); return { name, arg: arg === undefined || isNaN(arg) ? arg : +arg }; };
const BY_KEY = new Map(Object.entries(KEYS).flatMap(([id, keys]) => keys.split(' ').map(k => [k, split(id)])));

/* the name of a key that was pressed. A letter by what it types, as Windows does; on a keyboard without Latin letters
   (ف for T) by its place */
const NAMES = { ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Esc', NumpadAdd: 'numadd', NumpadSubtract: 'numsub', Equal: '=', Minus: '-', '+': '=' };
function nameOf({ key = '', code = '', control, alt, shift, meta }) {
  if (meta) return '';   // (Windows' own)
  const at = /^(?:Key([A-Z])|Digit(\d)|Numpad(\d))$/.exec(code) || [];
  const k = /^[a-z]$/i.test(key) ? key.toUpperCase() : at[1] || at[2] || (at[3] && /\d/.test(key) ? 'num' + at[3] : NAMES[/^Numpad/.test(code) ? code : key] || NAMES[code] || key);
  return (control ? 'Ctrl+' : '') + (alt ? 'Alt+' : '') + (shift ? 'Shift+' : '') + k;
}

const HOLD = 1500;   // Escape this long: back from the whole screen
const STEP = d => (d === 'in' ? 0.1 : -0.1);

/* host: what the rest of the browser gives (main.js)
     wins(), uiWin(event), last()   the windows, the one of a bar, the one used last
     url, is                        the addresses of our own pages, and what tells them
     the others do what their names say */
module.exports = host => {
  const { url, is } = host, web = t => !!t && /^https?:/i.test(t.url || '');
  const pageOf = w => { const t = w.active(), wc = t && t.view && t.view.webContents; return wc && !wc.isDestroyed() ? wc : null; };
  const say = (w, ...a) => { const wc = w.ui.webContents; if (!wc.isDestroyed()) { wc.focus(); wc.send(...a); } };
  const all = () => host.wins().flatMap(w => w.tabs);

  /* one of our own pages: the tab that has it already, or a new one (a private window has downloads of its own) */
  function show(w, isIt, address) {
    const t = all().find(x => isIt(x.url) && (isIt !== is.downloads || x.win.partition === w.partition)); if (!t) return void w.createTab(address);
    t.win.activate(t.id); if (t.win.win.isMinimized()) t.win.win.restore(); t.win.win.focus();
  }
  /* the page this many steps from here */
  const step = (wc, n) => { const h = wc && wc.navigationHistory; return h && h.getEntryAtIndex(h.getActiveIndex() + n); };

  /* the size of a page, kept by Chromium for each website; the keys, the wheel and the menu take the same steps */
  function zoom(w, t, wc, d) { if (!wc) return; wc.setZoomFactor(d ? Math.min(3, Math.max(0.3, Math.round((wc.getZoomFactor() + d) * 10) / 10)) : 1); w.pushState(); }

  async function save(w, t, wc) {
    if (!wc || !/^(https?|file):/i.test(t.url)) return;
    const type = await wc.executeJavaScriptInIsolatedWorld(990, [{ code: 'document.contentType' }]).catch(() => '');
    if (type && !/html/i.test(type)) return host.saveFile(wc, t.url);   // (a picture or a PDF is a file already)
    const name = (t.title || 'page').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').trim().slice(0, 120).replace(/[. ]+$/, '') || 'page';
    const r = await dialog.showSaveDialog(w.win, { defaultPath: path.join(host.folder(), name + '.html'), filters: [{ name: T('صفحة كاملة', 'Webpage, complete'), extensions: ['html', 'htm'] }, { name: T('صفحة في ملف واحد', 'Webpage, single file'), extensions: ['mhtml'] }] });
    if (r.canceled || !r.filePath || wc.isDestroyed()) return;
    await wc.savePage(r.filePath, /\.mhtml?$/i.test(r.filePath) ? 'MHTML' : 'HTMLComplete')
      .then(() => w.note.say(T('انحفظت الصفحة: ', 'Page saved: ') + path.basename(r.filePath)), e => { host.logError('save page', e); w.note.say(T('ما قدرت أحفظ الصفحة', 'Could not save the page')); });
  }
  async function open(w) {
    const r = await dialog.showOpenDialog(w.win, { properties: ['openFile'] });
    if (!r.canceled && r.filePaths[0] && !w.win.isDestroyed()) host.navigate(w, pathToFileURL(r.filePaths[0]).href);
  }

  const DO = {
    new: w => w.createTab(), newWindow: () => host.newWindow(), incognito: () => host.newWindow({ private: true }), reopen: w => host.reopen(w),
    activate: (w, t, wc, id) => w.activate(id), close: (w, t, wc, id = t && t.id) => w.closeTab(id), closeWindow: w => w.win.close(),
    cycle: (w, t, wc, d) => { const n = w.tabs.length; if (n > 1) w.activate(w.tabs[(w.tabs.indexOf(t) + d + n) % n].id); },
    nth: (w, t, wc, n) => { const x = n ? w.tabs[n - 1] : w.tabs.at(-1); if (x) w.activate(x.id); },
    shift: (w, t, wc, d) => { const to = w.tabs.indexOf(t) + d, x = w.tabs[to]; if (x && !x.pinned === !t.pinned) DO.move(w, t, wc, { id: t.id, to }); },
    move: (w, a, wc, { id, to }) => {   // to another place in its window
      const t = w.tab(id); if (!t) return;
      w.tabs.splice(w.tabs.indexOf(t), 1);
      const pins = w.tabs.filter(x => x.pinned).length;   // a pinned tab stays with the pinned ones
      to = Math.max(0, Math.min(w.tabs.length, to)); w.tabs.splice(t.pinned ? Math.min(to, pins) : Math.max(to, pins), 0, t);
      w.pushState(); host.saveSoon();
    },
    // (Chromium's own steps: pages that sent you on without a click are passed over)
    back: (w, t, wc) => wc && wc.navigationHistory.canGoBack() && wc.navigationHistory.goBack(), forward: (w, t, wc) => wc && wc.navigationHistory.canGoForward() && wc.navigationHistory.goForward(),
    // the pages before or after this one, to choose from: { x, y, d: -1 | 1 }
    pages: (w, t, wc, { x, y, d }) => {
      const h = wc && wc.navigationHistory, now = h ? h.getActiveIndex() : 0, l = []; if (!h) return;
      for (let i = now + d; l.length < 12 && i >= 0 && i < h.length(); i += d) { const e = h.getEntryAtIndex(i); l.push({ label: is.newtab(e.url) ? T('تبويب جديد', 'New tab') : (e.title || e.url).slice(0, 80), click: () => { if (!wc.isDestroyed()) h.goToIndex(i); } }); }
      if (l.length) host.menus.popup(w, [...l, null, { label: T('كل السجل', 'Show full history'), keys: 'Ctrl+H', click: () => DO.history(w) }], { x: +x, y: +y }, wc);
    },
    // the page before (-1), after (1), or this one (0) once more, in a tab behind this one
    beside: (w, t, wc, n) => { const e = n ? step(wc, n) : t; if (e && e.url) w.createTab(e.url, { activate: false, after: t.id }); },
    home: (w, t) => { if (!t) return; host.load(t, url.newtab); w.layout(); w.focusAddress(); },
    fullscreen: w => w.win.setFullScreen(!w.win.isFullScreen()),
    reload: (w, t, wc) => wc && wc.reload(), hardReload: (w, t, wc) => wc && wc.reloadIgnoringCache(), stop: (w, t, wc) => wc && wc.isLoading() && wc.stop(),
    go: (w, t, wc, a) => {   // { text, newTab, newWindow, tab: into this one }
      const at = a && a.tab && w.tab(a.tab); if (at) w.activate(at.id);
      if (a && a.newWindow) { const to = host.toUrl(a.text); if (to) host.newWindow({ url: to, like: w }); } else host.navigate(w, a && a.text, a && a.newTab);
    },
    address: w => w.focusAddress(), focusPage: (w, t, wc) => wc && wc.focus(), giveBack: (w, t, wc) => { if (wc && !is.newtab(t.url) && w.ui.webContents.isFocused()) wc.focus(); },
    pane: (w, t, wc) => (w.ui.webContents.isFocused() ? wc && wc.focus() : w.focusAddress()),
    bar: (w, t, wc, what) => say(w, what === 'tabs' ? 'tab-search' : 'bar', what),
    find: w => say(w, 'find-open'),
    findNext: (w, t, wc, d) => { if (w.findText && wc) wc.findInPage(w.findText, { forward: d > 0, findNext: false }); else say(w, 'find-open'); },
    zoom, zoomReset: (w, t, wc) => zoom(w, t, wc, 0),
    bookmark: (w, t) => { if (!web(t)) return; const id = host.bookmarks.toggle(t.title, t.url); if (id) w.note.say(T('انحذف', 'Deleted'), { id }); },
    bookmarkAll: w => {
      const l = w.tabs.filter(web); if (!l.length) return;
      const title = T('تبويبات ', 'Tabs, ') + new Date().toLocaleDateString(T('ar-SA-u-ca-gregory-nu-latn', 'en-GB'), { day: 'numeric', month: 'long' });
      const id = host.bookmarks.folder(title, l.map(t => ({ title: t.title || t.url, url: t.url })));
      w.note.say(T(`انحفظت ${l.length} في مجلد «${title}»`, `${l.length} saved in the folder "${title}"`), { id });
    },
    bookmarks: w => w.createTab(), history: w => show(w, is.history, url.history), downloads: w => show(w, is.downloads, url.downloads), tasks: w => show(w, is.tasks, url.tasks),
    passwords: w => show(w, is.passwords, url.passwords), settings: w => show(w, is.settings, url.settings), store: w => show(w, u => String(u).startsWith(url.store), url.store),
    print: (w, t, wc) => wc && wc.print({}, () => {}), save, open,
    source: (w, t) => { if (web(t)) w.createTab('view-source:' + t.url, { after: t.id }); },
    pip: (w, t, wc) => { if (wc && web(t)) host.pip(wc); }, translate: w => host.translate(w), mute: (w, t, wc, id) => { const x = w.tab(id); if (x) host.mute(x); },
    menu: (w, t, wc, a) => { if (a) host.menus.tab(w, +a.id, { x: +a.x, y: +a.y }); },
    devtools: (w, t, wc) => wc && wc.toggleDevTools(), console: (w, t, wc) => wc && wc.openDevTools({ mode: 'right' }),
    inspect: (w, t, wc) => {
      if (!wc) return; const pick = () => { const d = wc.devToolsWebContents; if (d) d.executeJavaScript('DevToolsAPI.enterInspectElementMode()').catch(() => {}); };
      if (wc.isDevToolsOpened()) pick(); else { wc.once('devtools-opened', pick); wc.openDevTools({ mode: 'right' }); }
    },
    adSite: w => host.adSite(w), darkSite: w => host.darkSite(w)
  };
  const run = (w, name, arg) => { if (Object.hasOwn(DO, name) && !w.win.isDestroyed()) DO[name](w, w.active(), pageOf(w), arg); };

  /* ---------- the keys ---------- */
  let holding = null;
  /* a key, before the page (or the bar) hears of it; true: it goes no further */
  function key(w, i, bar) {
    const esc = i.key === 'Escape'; if (esc && !i.isAutoRepeat) clearTimeout(holding);
    if (i.type !== 'keyDown' || host.menus.asking(w)) return false;   // (nothing else happens before the question is answered)
    const whole = w.win.isFullScreen();
    if (esc && !i.isAutoRepeat && !i.shift) {   // (and it does what it does besides)
      w.note.away(); if (w.uiExpanded === true && !bar) w.ui.webContents.send('close-menus');
      if (whole && !w.htmlFs) holding = setTimeout(() => { if (!w.win.isDestroyed()) w.win.setFullScreen(false); }, HOLD);
    }
    const name = nameOf(i), c = BY_KEY.get(name); if (!c || bar && name === 'Esc') return false;
    if (!bar && !name.startsWith('Browser') && (whole ? c.name !== 'fullscreen' : !OURS.test(c.name))) return false;
    run(w, c.name, c.arg); return true;
  }
  const menuOf = (find, only = /./) => Menu.buildFromTemplate([{ label: '3zT', submenu: [...BY_KEY].filter(([k, c]) => !k.startsWith('Browser') && only.test(c.name))
    .map(([accelerator, c]) => ({ label: c.name, accelerator, click: () => { const w = find(); if (w && !host.menus.asking(w)) run(w, c.name, c.arg); } })) }]);
  let menu = null;
  const keys = w => { if (!w.win.isDestroyed()) w.win.setMenu(menu ||= menuOf(() => host.wins().find(x => !x.win.isDestroyed() && x.win.isFocused()))); };

  /* the wheel with Ctrl over a page that does not use it itself */
  const wheel = (wc, w) => wc.on('zoom-changed', (e, dir) => { if (!wc.isDestroyed()) zoom(w(), null, wc, STEP(dir)); });

  /* a small window of a site: a window with one tab, as far as the commands can tell */
  function small(win) {
    const wc = win.webContents, w = { win, tabs: [], active: () => ({ url: wc.getURL(), view: { webContents: wc } }), closeTab: () => win.close(), pushState() {} };
    win.autoHideMenuBar = false; win.setMenu(menuOf(() => w, SMALL)); win.setMenuBarVisibility(false); wheel(wc, () => w);
  }
  return { run, key, keys, wheel, small, show };
};
module.exports.nameOf = nameOf; module.exports.KEYS = KEYS;
