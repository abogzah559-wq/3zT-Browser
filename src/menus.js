'use strict';
/* The right-click menus and the questions of the browser. Both are drawn by the bar (ui/toolbar.js, ui/ask.js), in 3zT's own
   look; here is what they say, and what happens then. */
const { ipcMain, clipboard } = require('electron');
const { T } = require('./settings');

/* host: windows(), uiWin(event), and what the menus do: see main.js */
module.exports = host => {
  let last = 0, open = null;          // the menu on screen: { id, w, items, back }
  const asked = new Map();            // questions without an answer yet: id -> { w, done, q }
  const uiOf = w => (w && !w.win.isDestroyed() && w.ui && !w.ui.webContents.isDestroyed() ? w.ui.webContents : null);

  /* ---------- a menu ---------- */
  // items: { label, click, enabled, keys } or null for a line; at: a point of the window; back: the page it is about, which keeps the keyboard
  function popup(w, items, at, back) {
    items = items.filter((x, i, a) => x || (i && a[i - 1] && i < a.length - 1));   // (no line at an end, or after another)
    if (w.small) return w.menu(items, at);   // (it has no bar)
    const ui = uiOf(w); if (!ui || !w.bar.open) return;
    const { width, height } = w.size(); open = { id: ++last, w, items, back, size: width + 'x' + height };
    ui.send('menu', { id: last, at: { ...at, width, height }, items: items.map(x => x && { label: x.label, keys: x.keys, off: x.enabled === false }) });
    if (w.htmlFs) ui.focus();   // (there Escape would end the whole screen before it is asked about)
  }
  // the keyboard stays with the page (it must not think that its window was left); what is typed goes to the menu
  const KEYS = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Escape', 'Tab']);
  function key(w, input) {
    if (!open || open.w !== w) return false;
    if (input.type === 'keyDown' && (KEYS.has(input.key) || input.key.length === 1 && !input.control && !input.alt)) { const ui = uiOf(w); if (ui) ui.send('menu-key', input.key); }
    return true;
  }
  // the window was left, or got another size
  const leave = (w, sized) => { const ui = open && open.w === w && uiOf(w), s = ui && w.size(); if (ui && !(sized && open.size === s.width + 'x' + s.height)) ui.send('close-menus'); };
  ipcMain.on('menu:done', (e, id, n) => {
    const m = open; if (!m || m.id !== id || host.uiWin(e) !== m.w) return;
    open = null; if (m.back && !m.back.isDestroyed() && m.w.win.isFocused()) m.back.focus();   // (not from behind another program)
    const it = m.items[n]; if (it && it.enabled !== false) it.click();
  });

  /* ---------- a question ---------- */
  // q: { title, detail, check, ok, cancel, risky, site, icon }; the answer: { ok, check }. Without a window nobody can say yes.
  function ask(w, q) {
    const ui = uiOf(w) || uiOf(w = host.windows()[0]); if (!ui || ui.isCrashed()) return Promise.resolve({ ok: false, check: false });
    return new Promise(done => {
      const id = ++last; asked.set(id, { w, done, q: Object.assign({ id, ok: T('تمام', 'OK'), cancel: T('إلغاء', 'Cancel') }, q) });
      if (w.win.isMinimized()) w.win.restore();
      if (w.bar.open) { ui.send('ask', asked.get(id).q); ui.focus(); }
    });
  }
  // the bar is there: what was asked before that. And it is not there any more (its window closed, or it crashed): that is a no
  function ready(w) { const ui = uiOf(w), l = [...asked.values()].filter(x => x.w === w); for (const x of l) ui.send('ask', x.q); if (l.length) ui.focus(); }
  function gone(w) { if (open && open.w === w) open = null; for (const [id, x] of [...asked]) if (x.w === w) answer(id, null); }
  function answer(id, a) {
    const x = asked.get(id); if (!x) return; asked.delete(id);
    const t = !x.w.win.isDestroyed() && x.w.win.isFocused() && x.w.active(); if (t && t.view) t.view.webContents.focus();
    x.done({ ok: !!a && a.ok === true, check: !!a && a.check === true });
  }
  ipcMain.on('ask:answer', (e, id, a) => { const x = asked.get(id); if (x && host.uiWin(e) === x.w) answer(id, a); });

  /* ---------- where text is typed: in a page, and in the bar itself ---------- */
  const edit = (wc, can) => [
    { label: T('قص', 'Cut'), click: () => wc.cut(), enabled: can.canCut, keys: 'Ctrl+X' },
    { label: T('نسخ', 'Copy'), click: () => wc.copy(), enabled: can.canCopy, keys: 'Ctrl+C' },
    { label: T('لصق', 'Paste'), click: () => wc.paste(), enabled: can.canPaste, keys: 'Ctrl+V' },
    { label: T('تحديد الكل', 'Select all'), click: () => wc.selectAll(), keys: 'Ctrl+A' }];
  const field = (w, p) => popup(w, edit(w.ui.webContents, p.editFlags), { x: p.x, y: p.y, first: p.menuSourceType === 'keyboard' }, w.ui.webContents);

  /* ---------- on a page ---------- */
  function page(tab, p) {
    const wc = tab.view.webContents, w = tab.win, items = [], add = (label, click, more) => items.push(Object.assign({ label, click }, more)), line = () => items.push(null);
    const save = url => wc.downloadURL(url), copy = s => clipboard.writeText(s), web = u => /^https?:/i.test(u);
    if (p.misspelledWord) { for (const s of (p.dictionarySuggestions || []).slice(0, 5)) add(s, () => wc.replaceMisspelling(s)); line(); }
    if (p.linkURL) {
      const page = !host.external(p.linkURL);   // (a mail address opens in no tab)
      if (page) add(T('فتح الرابط في تبويب جديد', 'Open link in new tab'), () => w.createTab(p.linkURL, { activate: false, after: tab.id }));
      if (page) add(T('فتح الرابط في نافذة جديدة', 'Open link in new window'), () => host.newWindow({ url: p.linkURL, like: w }));
      if (page && !w.private) add(T('فتح الرابط في نافذة متخفية', 'Open link in incognito window'), () => host.newWindow({ url: p.linkURL, private: true }));
      if (web(p.linkURL)) add(T('حفظ الرابط باسم…', 'Save link as…'), () => { host.askWhere(p.linkURL); save(p.linkURL); });
      add(T('نسخ الرابط', 'Copy link'), () => copy(host.clean(p.linkURL))); line();
    }
    if (p.mediaType === 'image' && p.srcURL) {
      add(T('فتح الصورة في تبويب جديد', 'Open image in new tab'), () => w.createTab(p.srcURL, { activate: false, after: tab.id }));
      add(T('نسخ الصورة', 'Copy image'), () => wc.copyImageAt(p.x, p.y));
      add(T('حفظ الصورة', 'Save image'), () => save(p.srcURL));
      add(T('نسخ عنوان الصورة', 'Copy image address'), () => copy(p.srcURL)); line();
    }
    const video = p.mediaType === 'video';
    if (video && !w.small) add(T('صورة داخل صورة', 'Picture in picture'), () => host.pip(wc, p.x, p.y), { keys: 'Alt+P' });
    if ((video || p.mediaType === 'audio') && p.srcURL && web(p.srcURL)) {
      add(video ? T('حفظ الفيديو باسم…', 'Save video as…') : T('حفظ الصوت باسم…', 'Save audio as…'), () => save(p.srcURL));
      add(T('نسخ عنوان الملف', 'Copy media address'), () => copy(p.srcURL));
    }
    line();
    const text = (p.selectionText || '').trim();
    if (p.isEditable) { items.push(...edit(wc, p.editFlags)); line(); }
    else if (text) {
      add(T('نسخ', 'Copy'), () => wc.copy(), { keys: 'Ctrl+C' });
      add(T('ابحث في Google عن "', 'Search Google for "') + `\u2068${text.length > 24 ? text.slice(0, 24) + '…' : text}\u2069"`, () => w.createTab(host.search(text), { after: tab.id })); line();
    }
    const nav = wc.navigationHistory;
    add(T('رجوع', 'Back'), () => nav.goBack(), { enabled: nav.canGoBack(), keys: 'Alt+←' });
    add(T('للأمام', 'Forward'), () => nav.goForward(), { enabled: nav.canGoForward(), keys: 'Alt+→' });
    add(T('تحديث', 'Reload'), () => wc.reload(), { keys: 'Ctrl+R' }); line();
    if (web(tab.url)) {
      if (!w.small) add(T('ترجمة الصفحة', 'Translate page'), () => host.translate(w));
      add(T('طباعة…', 'Print…'), () => wc.print({}, () => {}), { keys: 'Ctrl+P' });
      add(T('عرض مصدر الصفحة', 'View page source'), () => w.createTab('view-source:' + tab.url, { after: tab.id }));
    }
    add(T('فحص العنصر', 'Inspect'), () => wc.inspectElement(p.x, p.y));
    const b = tab.view.getBounds(); popup(w, items, { x: b.x + p.x, y: b.y + p.y, first: p.menuSourceType === 'keyboard' }, wc);
  }

  /* ---------- on a tab ---------- */
  function tab(w, id, at) {
    const t = w.tab(id); if (!t) return;
    const i = w.tabs.indexOf(t), wc = t.view && t.view.webContents, many = w.tabs.length > 1, rest = w.tabs.filter(x => x !== t && !x.pinned);
    popup(w, [
      { label: T('تبويب جديد بجانبه', 'New tab next to it'), click: () => w.createTab(host.newtab, { after: t.id }) }, null,
      { label: T('تحديث', 'Reload'), enabled: !!wc, click: () => wc.reload() },
      { label: T('تكرار', 'Duplicate'), click: () => w.createTab(t.url, { after: t.id }) },
      { label: t.pinned ? T('إلغاء تثبيت التبويب', 'Unpin tab') : T('تثبيت التبويب', 'Pin tab'), click: () => host.togglePin(w, t) },
      { label: t.muted ? T('تشغيل صوت الموقع', 'Unmute site') : T('كتم صوت الموقع', 'Mute site'), click: () => host.toggleMute(t) },
      { label: T('نقل إلى نافذة جديدة', 'Move to new window'), enabled: many, click: () => host.detach(t) }, null,
      { label: T('إغلاق', 'Close'), click: () => w.closeTab(t.id) },
      { label: T('إغلاق التبويبات الأخرى', 'Close other tabs'), enabled: !!rest.length, click: () => { for (const x of rest) w.closeTab(x.id); } },
      { label: T('إغلاق التبويبات على اليسار', 'Close tabs to the right'), enabled: i < w.tabs.length - 1, click: () => { for (const x of w.tabs.slice(i + 1)) w.closeTab(x.id); } },   // (what comes after it: in Arabic that is the left)
    ], at);
  }
  return { page, field, tab, popup, key, leave, ask, ready, gone, asking: w => [...asked.values()].some(x => x.w === w) };
};
