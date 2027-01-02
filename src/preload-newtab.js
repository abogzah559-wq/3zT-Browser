'use strict';
/*
 * Runs in every page, before the page's own scripts, in a world of its own (the page can't touch it):
 *  - our own pages (file://.../newtab/*.html) get the `tzt` API
 *  - websites, and the frames in them, get what the browser answers for them (src/pageboot.js): one question for each
 *    document. Only what every page uses is here; everything else is in src/page/ and comes with the answer, or later.
 */
const { contextBridge, ipcRenderer, webFrame } = require('electron');

const SUB = typeof process !== 'undefined' && process.isMainFrame === false;   // a frame inside a page
const WEB = /^https?:$/.test(location.protocol);
// human-verification frames (Cloudflare Turnstile, hCaptcha, reCAPTCHA) are left exactly as the engine made them:
// they check the page for any change, and a changed one fails its check after showing the green tick
const CAPTCHA_FRAME = /^(challenges\.cloudflare\.com|([a-z0-9-]+\.)?hcaptcha\.com|www\.recaptcha\.net)$/i.test(location.hostname) ||
  (/^www\.google\.com$/i.test(location.hostname) && /^\/recaptcha\//.test(location.pathname));
// an extension's own page in a tab may always close itself, as in Chrome (preload-ext.js does it for the small window at its
// button; a window a page has opened is closed by the browser's own close)
if (location.protocol === 'chrome-extension:' && window === top) try { contextBridge.executeInMainWorld({ func: close => { const own = window.close; window.close = () => { close(); own.call(window); }; }, args: [() => ipcRenderer.send('ext:closeSelf')] }); } catch (e) {}
const inMainWorld = code => { try { contextBridge.executeInMainWorld({ func: new Function(code) }); } catch (e) { try { webFrame.executeJavaScript(code); } catch (x) {} } };
const SOCIAL_WORLD = 1202;   // the TikTok / Instagram layout has a world of its own: it sees the page's elements, and has none of this script's powers
/* a part from src/page/: a function that is given what it needs of here, and what the browser says about this page */
const run = (code, ...values) => { try { new Function('return (' + code + '\n)')()({ contextBridge, ipcRenderer, webFrame }, ...values); } catch (e) {} };
/* a part that is only wanted now: asked for the first time it is called */
const need = name => { let p = null; return (...values) => { p ||= ipcRenderer.invoke('page:part', name).then(r => { if (r) run(r.code, r.cfg, ...values); }, () => {}); }; };

/* ================= dark websites =================
   Chromium darkens light pages. One that is dark by itself but does not say so (YouTube's dark theme, for example)
   would get its white parts (volume bar, icons) turned black, so it is told "this page is dark". `state` is what the
   site was last time (darkmode.js) and counts before the first picture. Then the page is looked at when something
   happened that can have changed it - never on a clock - until two looks agree, and `tell` gets the answer.
   'off': nothing is darkened, only tells when the page is on screen. */
function darkMode(state, tell) {
  // ("only dark" and not "dark": Dark Reader takes a page of plain "dark" for one that needs nothing, and leaves)
  // (a frame inherits it: under a plain "light" one it stays see-through where it is, under "only light" it gets a dark ground)
  const DARK = ':root{color-scheme:only dark!important}', RULE = { native: DARK, reader: DARK, light: ':root{color-scheme:only light!important}iframe{color-scheme:light}',
    // (a frame one can see through has a white ground under "only light": it is called dark, and all that is in it light. In a layer, which every style of the page's own comes before)
    clear: ':root{color-scheme:only dark!important}iframe{color-scheme:light}@layer{:where(:root){color:#000}:where(body){color-scheme:only light}}',
    forced: ':root{color-scheme:light!important}' };   // (for a page that says it is dark, and is white: Chromium leaves those alone)
  const POINTS = [[0.5, 0.5], [0.5, 0.12], [0.2, 0.7], [0.8, 0.7], [0.5, 0.9]];
  // the rule in use now, in a style sheet the page does not see (not one of `cssOrigin: 'user'`: those cannot be removed again)
  let rule = '', key = null;
  const use = r => {
    if (RULE[r] === RULE[rule]) { rule = r; return; }   // (every change is a new look at the whole page for Chromium)
    if (key !== null) webFrame.removeInsertedCSS(key);
    key = RULE[r] ? webFrame.insertCSS(RULE[r]) : null; rule = r;
  };
  use(RULE[state] && state !== 'forced' ? state : '');
  /* a CSS colour (as computed styles write it): [how light it is, 0 to 1; how solid]. null: nothing to see */
  const light = css => {
    const m = /^(rgba?|color|oklab|oklch|lab|lch)\((?:[a-z][\w-]* )?(.*)\)$/.exec(css), n = m && (m[2].replace(/none/g, '0').match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number);
    if (!n || n.length < 3 || n.some(isNaN) || n[3] < 0.5) return null;
    return [/^ok/.test(m[1]) ? n[0] : /^l/.test(m[1]) ? n[0] / 100 : (0.299 * n[0] + 0.587 * n[1] + 0.114 * n[2]) / (m[1] === 'color' ? 1 : 255), n[3] ?? 1];
  };
  const back = el => {
    const s = getComputedStyle(el), own = light(s.backgroundColor); if (own) return own;
    // (a gradient that fades to nothing is the shade under a caption, not a background)
    const mix = (/gradient\(/.test(s.backgroundImage) && s.backgroundImage.match(/\b(rgba?|color|oklab|oklch|lab|lch)\([^()]*\)/g) || []).map(light);
    return mix.length && mix.every(Boolean) ? [0, 1].map(i => mix.reduce((x, y) => x + y[i], 0) / mix.length) : null;
  };
  /* the colour seen at a point: the first solid one, going down. A layer you can see through (the shade of a cookie
     popup) only counts when there is nothing solid under it */
  const behind = els => { let thin = null; for (const el of els) { const c = back(el); if (c && c[1] > 0.9) return c[0]; if (c) thin ??= c[0]; } return thin; };
  // Dark Reader is at work, or still finding out whether it is wanted here: from the start of a page until then it has a
  // dark style of its own there. Not remembered: it can be switched off at any time
  const works = () => { const h = document.documentElement; return !!h && h.hasAttribute('data-darkreader-scheme'); };
  const reader = () => works() || !!(document.head || document.documentElement || document).querySelector(':scope > style.darkreader--fallback');
  // the page says it is dark (its own style counts before its <meta>, as in Chromium)
  const says = () => {
    const was = rule; use(''); const own = getComputedStyle(document.documentElement).colorScheme; use(was);
    return /dark/i.test(own === 'normal' ? (document.querySelector('meta[name="color-scheme"]') || {}).content : own);
  };
  const look = () => {
    if (reader()) return 'reader';
    const body = document.body; if (!body || !innerWidth || !innerHeight || (SUB && (innerWidth < 300 || innerHeight < 150))) return '';
    let dark = 0, lit = 0;
    for (const v of [...POINTS.map(([x, y]) => behind(document.elementsFromPoint(innerWidth * x, innerHeight * y))), behind([body, document.documentElement])]) if (v !== null) { if (v < 0.35) dark++; else lit++; }
    if (dark > lit) return 'native';
    // what it says counts where there is no colour, or the ground is dark too (a white sheet of paper or a map on it stays white)
    const own = behind([body, document.documentElement]); if (lit > dark && !(own < 0.35 && own !== null)) return 'forced';
    // no colour anywhere: dark text is made for the white of an empty page
    return says() ? 'native' : !lit && rule === 'native' && (light(getComputedStyle(body).color) || [])[0] > 0.5 ? '' : 'forced';
  };
  const darken = () => {
    if (rule === 'forced') return;
    const own = says(); if (rule || own) { use('light'); getComputedStyle(document.documentElement).colorScheme; use(own ? 'forced' : ''); }   // (Chromium only paints everything anew when the page is "light" in between)
  };
  const painted = () => document.visibilityState === 'visible' && performance.getEntriesByType('paint').length > 0;
  let seen = '', times = 0, at = 0, timer = 0, due = 0, told = '';
  const answer = s => { state = s; if (told !== s) tell(told = s); };
  const check = () => {
    timer = 0;
    if (state === 'off') { if (painted()) answer('off'); return; }
    if (state === 'light') { if (document.body) use(says() || reader() ? '' : SUB && !back(document.documentElement) && !back(document.body) ? 'clear' : 'light'); if (painted()) answer('light'); return; }
    const v = look(); if (!v) return;
    // a site known to be dark is not light because it is still loading, or turns dark by a script later: darkened after a second, and nothing told
    const now = performance.now(), wait = document.readyState === 'complete' ? 4000 : 7000, early = v === 'forced' && state === 'native' && now < wait;
    if (v !== 'forced') use(v); else if (early ? now > 999 : state !== 'native') darken();   // at once; taken back below if the next looks do not agree
    if (!painted()) return;
    if (early) return soon([1000, 4000, wait].find(t => t > now) - now);
    if (v !== seen) { seen = v; times = 1; at = now; } else if (now - at > 280) { times++; at = now; }
    if (times < (v === state ? 1 : state === 'native' ? 3 : 2)) return soon(300);
    if (v === 'forced') darken(); answer(v);
  };
  const soon = ms => { const t = performance.now() + ms; if (timer && due <= t) return; clearTimeout(timer); due = t; timer = setTimeout(check, ms); };
  ipcRenderer.on('dark:set', (e, s) => { state = s; seen = told = ''; use(RULE[s] && s !== 'forced' ? s : ''); soon(0); });
  // the site may switch its theme later, and Dark Reader comes when it likes: that changes attributes of <html> or <body>
  let begun = false;
  const changed = new MutationObserver(() => { if (!begun && document.documentElement) { begun = true; root(); } if (reader() && rule !== 'reader' && state !== 'light') check(); else soon(250); });
  // its first style goes when it is not wanted: Chromium takes over at once
  let had = false;
  const first = new MutationObserver(() => {
    const was = had; had = reader();
    if (was && !had) { if (rule === 'reader') use(state === 'native' ? 'native' : ''); seen = ''; soon(0); }
    if (works() || !had && document.readyState !== 'loading') first.disconnect(); else if (document.head) first.observe(document.head, { childList: true });
  });
  const watch = el => { if (el) changed.observe(el, { attributes: true, attributeFilter: ['class', 'style', 'dark', 'theme', 'data-theme', 'data-mode', 'data-color-mode', 'data-color-scheme', 'data-bs-theme', 'data-darkreader-scheme'] }); };
  const root = () => { const h = document.documentElement; watch(h); if (h) first.observe(h, { childList: true }); };
  changed.observe(document, { childList: true }); root();   // (<html> itself may still have to come)
  document.addEventListener('DOMContentLoaded', () => {
    check(); watch(document.documentElement); watch(document.body);
    // (a layer over all of it goes)
    const layers = new MutationObserver(() => { if (rule === 'native') soon(250); }), body = document.body; if (body) for (const el of [body, ...body.children].slice(0, 9)) layers.observe(el, { childList: true }); setTimeout(() => layers.disconnect(), 30000);
  }, { once: true });
  addEventListener('load', () => { soon(0); for (const s of [1, 3, 7, 15, 28]) setTimeout(soon, s * 1000, 0); }, { once: true });   // (an app's first picture can be dark, and what comes after it white)
  document.addEventListener('visibilitychange', () => soon(0));
  addEventListener('pageshow', e => { if (e.persisted) told = ''; soon(0); });   // (back from the memory: tell again)
  let calm = 0; addEventListener('resize', () => { clearTimeout(calm); calm = setTimeout(soon, 250, 0); }, { passive: true });
  if (window.navigation) navigation.addEventListener('navigatesuccess', () => { soon(300); setTimeout(soon, 2000, 0); });
  addEventListener('click', () => soon(600), { passive: true, capture: true });   // (a popup that closes)
  // its first and its largest pictures: a page built by scripts is empty until then
  const po = new PerformanceObserver(() => soon(0)); for (const type of ['paint', 'largest-contentful-paint']) po.observe({ type, buffered: true });
}

/* ================= faster clicks: while the mouse is on a link (a website's, the new tab page's or the history's), connect
   to its site (address lookup + secure connection are done before you click, like Chrome); a page of the same website is
   loaded ahead (page/ahead.js) ================= */
function warmLinks(ahead) {
  const seen = new Set(); let t = 0;
  const warm = a => {
    let u; try { u = new URL(a.href, location.href); } catch (e) { return; }
    if (!/^https?:$/.test(u.protocol) || u.origin === location.origin || seen.has(u.origin)) return;
    seen.add(u.origin); if (seen.size > 80) seen.clear();
    ipcRenderer.send('net:warm', u.origin);
  };
  const link = e => (e.target && e.target.closest ? e.target.closest('a[href]') : null);
  addEventListener('pointerover', e => {
    if (!e.isTrusted) return; clearTimeout(t); const a = link(e); if (!a) return; t = setTimeout(() => warm(a), 60);
    if (ahead && a.origin === location.origin) { ahead(a); ahead = null; }
  }, { capture: true, passive: true });
  addEventListener('pointerdown', e => { if (!e.isTrusted) return; const a = link(e); if (a) warm(a); }, { capture: true, passive: true });
}

const internal = !SUB && location.protocol === 'file:' && /\/newtab\/(newtab|history|tasks|passwords|settings|downloads|media)\.html$/i.test(decodeURIComponent(location.pathname));
// the reader view shows text taken from a website: it only gets its own article, nothing else of the browser
const readerPage = !SUB && location.protocol === 'file:' && /\/newtab\/reader\.html$/i.test(decodeURIComponent(location.pathname));

/* pop-up blocking (main.js, popupCheck): the link a click or Enter was on, if any. A new tab the page opens to
   another site is let through when it is that link (or the form being sent); one a script opens on a click
   anywhere else is a pop-under ad. Only real input counts (isTrusted). And a mail link opens the mail program when it was pressed */
if (!internal) {
  const tell = e => {
    if (!e.isTrusted) return;
    let href = '';
    try {
      for (const n of e.composedPath()) {
        if (!n || !n.tagName) continue;
        if ((n.tagName === 'A' || n.tagName === 'AREA') && typeof n.href === 'string' && n.href) { href = n.href; break; }
        if ((n.tagName === 'BUTTON' || n.tagName === 'INPUT') && n.form) { href = n.formAction || n.form.action || ''; break; }
      }
    } catch (x) {}
    ipcRenderer.send('pop:gesture', String(href).slice(0, 2048));
  };
  addEventListener('pointerdown', tell, true);
  addEventListener('keydown', e => { if (e.key === 'Enter') tell(e); }, true);
  if (window.navigation) navigation.addEventListener('navigate', e => { if (e.formData) ipcRenderer.send('form:sent'); });   // (pageasks.js)
  // a page from the disk in a frame says what it opens: nobody else knows which frame a window is wanted by (diskpages.js). It waits
  // until that is heard. (A link is asked again after the page's own listeners: they may have changed it). So does a frame written in one
  if (location.protocol === 'ztl:' || SUB && location.protocol === 'about:' && /^file:/.test([...location.ancestorOrigins].at(-1)) && ![...location.ancestorOrigins].some(o => /^http/.test(o))) {
    let sent; const says = (u, name, form, at) => { try { ipcRenderer.sendSync('disk:opens', Object.assign(document.createElementNS('http://www.w3.org/1999/xhtml', 'a'), { href: u }).href, name, form, at); } catch (e) {} };   // (an <a>: by the page's own character set)
    const where = n => n.getAttribute('target') || (document.querySelector('base[target]') || {}).target || '';
    const to = n => [typeof n.href === 'string' ? n.href : n.href.baseVal, where(n)], press = e => {
      const n = e.composedPath().find(n => /^(a|area)$/i.test(n.localName) && n.href); if (!n) return;
      let was; const look = x => { if (x === e && was + '' !== to(n) + '') says(...was = to(n), 0, e.timeStamp); }; look(e);
      for (const x of [n, window]) x.addEventListener(e.type, look, { once: true });
    };
    addEventListener('click', press, true); addEventListener('auxclick', press, true);
    const sends = (f, by) => says(by && by.getAttribute('formaction') || f.getAttribute('action') || '', by && by.getAttribute('formtarget') || where(f), 1, sent);
    addEventListener('submit', e => { sent = e.timeStamp; sends(e.target, e.submitter); }, true); addEventListener('formdata', e => sends(e.target), true);   // (the second: sent by a script)
    try { contextBridge.executeInMainWorld({ func: says => { const own = window.open; window.open = function (...a) { says(String(a[0]), String(a[1] || '')); return own.apply(this, a); }; }, args: [says] }); } catch (e) {}
  }
}

if (WEB && !(SUB && CAPTCHA_FRAME)) {
  /* What the browser answers for this page: the only thing it waits for. A frame of the same site as the page around it
     has the same answer, and takes it from there (this script's own world in that page: no page can read it) */
  let page = null;
  if (SUB) try { page = parent.origin === origin && Object.hasOwn(parent, 'forFrames') ? parent.forFrames : null; } catch (e) {}   // (another site's page: not allowed; and not an element of that name)
  if (!page) try { page = ipcRenderer.sendSync('page:boot', location.hostname) || {}; } catch (e) { page = {}; }
  const { all = [], own = [] } = page;
  globalThis.forFrames = { all, dark: SUB ? page.dark : page.dark === 'light' ? 'light' : page.dark === 'off' ? '' : 'new' };
  ipcRenderer.on('dark:set', (e, s) => { if (page.dark && page.dark !== 'off') globalThis.forFrames.dark = s === 'light' ? 'light' : 'new'; });
  for (const code of [...all.slice(0, -1), (all.at(-1) || '') + (own[0] || ''), ...own.slice(1)]) if (code) inMainWorld(code);   // (as few calls as possible)
  if (page.css) try { webFrame.insertCSS(page.css); } catch (e) {}
  if (!SUB) darkMode(page.dark || 'off', s => ipcRenderer.send('dark:is', s, /html/.test(document.contentType)));   // (a picture's own page says nothing about its site)
  else if (page.dark) darkMode(page.dark, () => {});
  // empty ad slots: once the blocker has stopped a picture or a frame, and in every page once its text is there
  const stopped = [], fold = need('empty-slots');
  ipcRenderer.on('ad:blocked', (e, url) => { if (typeof url === 'string') { stopped.push(url); fold(stopped); } });
  if (!SUB) website(page, () => { if (page.fold) fold(stopped); });
} else if (SUB && location.protocol === 'about:') {   // written by the page itself: the same changes as in the page, and as it was made when the page is
  let on = false; const made = () => { if (!on) { on = true; darkMode('light', () => {}); } };
  try { const page = globalThis.forFrames = parent.forFrames; if (page.dark === 'light') made(); inMainWorld(page.all.at(-1)); } catch (e) {}
  ipcRenderer.on('dark:set', (e, s) => { if (s === 'light') made(); });
} else if (readerPage) {
  contextBridge.exposeInMainWorld('tzt', { readerGet: k => ipcRenderer.invoke('reader:get', String(k || '').slice(0, 64)) });
} else if (internal) {
  if (/\/(newtab|history)\.html$/.test(location.pathname)) warmLinks();
  // what the new tab page shows in its first picture, asked for before the page is read: a picture is loaded beside the page, so those of the shortcuts start here
  let first = null;
  if (/\/newtab\.html$/.test(location.pathname)) try {
    ipcRenderer.sendSync('ntp:first', null);   // (what the page keeps is only given to a page the browser knows of: read before that, it would be an empty one for as long as the page is open)
    first = ipcRenderer.sendSync('ntp:first', (JSON.parse(localStorage.getItem('ntp') || '{}').mine || []).map(m => m.url));
    const pics = Object.values(JSON.parse(first[0])[1]).slice(0, innerWidth / 30).map(d => Object.assign(new Image(), { src: d })); setTimeout(() => { pics.length = 0; }, 3000);
  } catch (e) {}
  contextBridge.exposeInMainWorld('tzt', {
    first,
    getBookmarks: () => ipcRenderer.invoke('bm:get'),
    removeBookmarks: urls => ipcRenderer.invoke('bm:remove', urls),   // the new tab page alone; a number, for the note
    removeFolder: (way, title) => ipcRenderer.invoke('bm:removeFolder', way, title),
    onBookmarks: fn => ipcRenderer.on('bookmarks', () => fn()),
    favicons: urls => ipcRenderer.invoke('fav:get', urls),
    searchHistory: (text, max) => ipcRenderer.invoke('history:search', text, max),
    deleteHistory: url => ipcRenderer.invoke('history:delete', url),
    clearHistory: () => ipcRenderer.invoke('history:clear'),
    suggest: (q, hl) => ipcRenderer.invoke('suggest', q, hl),
    getLang: () => ipcRenderer.invoke('lang:get'),
    urlOf: text => ipcRenderer.invoke('url:of', text),   // what was typed: its address, or that of a search
    setLang: l => ipcRenderer.send('set', 'lang', l),
    onLang: fn => ipcRenderer.on('lang', (e, l) => fn(l)),
    takeImport: () => ipcRenderer.invoke('ntp:take'),
    onImportReady: fn => ipcRenderer.on('import-ready', () => fn()),
    onStrip: fn => ipcRenderer.on('strip', (e, h) => fn(h)),
    note: (text, id, was) => ipcRenderer.send('note', text, id, was),   // with "Undo" in it: the number of removeBookmarks, and what onUndo is told
    onUndo: fn => ipcRenderer.on('note:undo', (e, was) => fn(was)),
    idle: () => ipcRenderer.invoke('user:idle'),     // seconds since anyone touched the mouse or the keyboard
    back: () => ipcRenderer.invoke('user:back'),     // answered when someone does
    tidy: () => webFrame.clearCache(),               // pictures nothing shows any more, and the room they had
    tasks: () => ipcRenderer.invoke('tasks:get'),
    sleepTab: id => ipcRenderer.invoke('tasks:sleep', id),
    pwList: () => ipcRenderer.invoke('pw:list'),
    pwReveal: id => ipcRenderer.invoke('pw:reveal', id),
    pwDelete: id => ipcRenderer.invoke('pw:delete', id),
    pwImport: () => ipcRenderer.invoke('pw:import'),
    pwDeleteFile: f => ipcRenderer.invoke('pw:deleteFile', f),
    pwUnnever: s => ipcRenderer.invoke('pw:unnever', s),
    // settings page
    settings: () => ipcRenderer.invoke('settings:get'),
    set: (k, v) => ipcRenderer.send('set', k, v),
    act: (cmd, arg) => ipcRenderer.invoke('settings:act', cmd, arg),
    onSettings: fn => ipcRenderer.on('settings:changed', () => fn()),
    // downloads page
    dlList: () => ipcRenderer.invoke('dl:list'),
    dlAct: (id, cmd) => ipcRenderer.invoke('dl:act', id, cmd),
    dlClear: () => ipcRenderer.invoke('dl:clear'),
    dlFolder: () => ipcRenderer.invoke('dl:folder'),
    dlIcon: id => ipcRenderer.invoke('dl:icon', id),
    onDl: fn => ipcRenderer.on('dl:changed', () => fn()),
    dlDrag: id => ipcRenderer.send('dl:drag', id),
    // built-in media downloader (downloads page)
    mediaTake: () => ipcRenderer.invoke('media:take'),
    mediaInfo: url => ipcRenderer.invoke('media:info', url),
    mediaWindow: () => ipcRenderer.send('media:window'),
    win: cmd => ipcRenderer.send('win', cmd),
    onWinLook: fn => ipcRenderer.on('win:look', (e, look) => fn(look)),
    mediaList: () => ipcRenderer.invoke('media:list'),
    mediaStart: o => ipcRenderer.invoke('media:start', o),
    mediaCancel: id => ipcRenderer.invoke('media:cancel', id),
    mediaSave: (id, idx) => ipcRenderer.invoke('media:save', id, idx),
    mediaTrimFile: (id, o) => ipcRenderer.invoke('media:trimFile', id, o),
    mediaTrimCancel: id => ipcRenderer.invoke('media:trimCancel', id),
    mediaUpdate: () => ipcRenderer.invoke('media:update'),
    mediaShow: f => ipcRenderer.invoke('media:show', f),
    mediaFolder: choose => ipcRenderer.invoke('media:folder', !!choose),
    onMedia: fn => ipcRenderer.on('media:changed', () => fn()),
    onMediaUrl: fn => ipcRenderer.on('media:url', (e, u) => fn(u)),
    onMediaLeaving: fn => ipcRenderer.on('media:leaving', () => fn()), mediaLeave: () => ipcRenderer.send('media:leave'),
    onTrimPct: fn => ipcRenderer.on('media:trimPct', (e, id, pc) => fn(id, pc))
  });
}

/* ================= a website: in a tab, or in a window it opened ================= */
function website(page, fold) {
  if (page.beside) run(page.beside.code, page.beside.cfg);
  if (page.view) {   // (it needs the page's root element, which does not exist yet)
    const view = () => { try { webFrame.executeJavaScriptInIsolatedWorld(SOCIAL_WORLD, [{ code: page.view }]); } catch (e) {} };
    if (document.documentElement) view();
    else { const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); view(); } }); mo.observe(document, { childList: true }); }
  }

  /* ================= names pages give their downloads (<a download="…">) =================
     Electron replaces any name that is not plain English with "download"; the name is passed along here. */
  (() => {
    // (a page's messages arrive in order: the name is there before the download)
    const tell = (href, name) => { if (href && name && /[^\x20-\x7e]/.test(name)) ipcRenderer.send('dl:name', { href: String(href), name: String(name) }); };
    addEventListener('click', e => { const a = e.target && e.target.closest && e.target.closest('a[download]'); if (a) tell(a.href, a.getAttribute('download')); }, true);
    // anchors made in script and clicked without being added to the page (page/click.js)
    document.addEventListener('__3zt_dl', e => { try { const d = JSON.parse(e.detail); tell(d.href, d.name); } catch (x) {} });
  })();

  /* ================= a real video on this page? (shows the download button in the address bar) ================= */
  (() => {
    let told = false;
    const look = v => {
      if (told || !v || v.tagName !== 'VIDEO') return;
      const d = v.duration, r = v.getBoundingClientRect();
      if ((d >= 5 || d === Infinity) && r.width >= 200 && r.height >= 110) { told = true; ipcRenderer.send('media:seen'); }
    };
    // media events don't bubble, but a capturing listener on the window sees them
    for (const ev of ['loadedmetadata', 'play', 'durationchange']) addEventListener(ev, e => look(e.target), { capture: true, passive: true });
    addEventListener('load', () => setTimeout(() => { for (const v of document.querySelectorAll('video')) look(v); }, 1500), { once: true });
  })();

  warmLinks(page.ahead && !(navigator.connection && navigator.connection.saveData) && need('ahead'));

  /* ================= what is only wanted later ================= */
  document.addEventListener('DOMContentLoaded', () => { fold(); if (page.after) need('after-load')(); }, { once: true });
  setTimeout(fold, 1000);   // (a page that takes long to come)
  // passwords: once you are in a box to type in, or click in a page that has one for a password
  const passwords = need('passwords');
  document.addEventListener('focusin', e => { if (e.target instanceof HTMLInputElement) passwords(); }, true);
  document.addEventListener('pointerdown', () => { if (document.querySelector('input[type=password]')) passwords(); }, true);
  // translation
  const translate = need('translate'); let language = '';
  ipcRenderer.on('tr:start', (e, l) => { language = l; translate(() => language); });
  ipcRenderer.on('tr:stop', () => { language = ''; });

}

/* ================= memory saver: a page holding text the user typed and has not sent, or one with such a frame, is not put
   to sleep (tabsleep.js, canSleep). Only the state change is reported, never the text. ================= */
if (!(SUB && CAPTCHA_FRAME) && !readerPage && !internal) {
  const filled = new Set(); let typed = false;   // fields holding typed text
  const editable = el => el.isContentEditable || el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && !/^(button|submit|reset|checkbox|radio|range|color|file|image|hidden|search)$/i.test(el.type));
  const check = () => {
    for (const f of filled) if (!f.isConnected || !f.ownerDocument.defaultView || !(f.isContentEditable ? f.textContent : f.value || '').trim()) filled.delete(f);
    if (typed !== filled.size > 0) ipcRenderer.send('tab:typed', typed = !typed);
  };
  const on = {
    // (the field itself, in a component with a tree of its own too)
    input: e => { const el = e.composedPath()[0]; if (e.isTrusted && editable(el)) { filled.add(el); check(); } },
    submit: e => { for (const f of filled) if (f.form === e.target || e.target.contains(f)) filled.delete(f); check(); },
    // chat boxes send on Enter and clear the field from script (no input event): looked at again just after, and when you leave
    keydown: e => { if (e.key === 'Enter' && !e.shiftKey && filled.size) setTimeout(check, 400); },
    visibilitychange: check
  };
  const listen = d => { for (const name in on) d.addEventListener(name, on[name], true); };
  // a frame the page looked into before its page was there, as editors do, has no script of ours: it is listened to from here once you are in it
  const enter = () => { const f = document.activeElement; try { if (f.contentDocument && !f.contentWindow.forFrames) listen(f.contentDocument); } catch (e) {} };
  const begin = () => { listen(document); addEventListener('blur', enter); };
  begin(); new MutationObserver(begin).observe(document, { childList: true });   // (a page that writes itself anew loses them)
}
