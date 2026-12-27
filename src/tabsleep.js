'use strict';
/*
 * Memory saver: tabs you have not looked at for a while go to sleep (their memory is freed), and come back as they were:
 * with their back and forward pages, where you had scrolled to, and what was in their forms.
 * That is kept in memory while a tab sleeps. The session file gets the addresses and titles alone (`trail`): what
 * Chromium keeps of a page can hold text you typed.
 *   sleep(tab, force)    never a tab that is playing sound, in picture in picture, using the camera, microphone or screen,
 *                        still starting a download, sending something, allowed to notify you, or holding text typed into the
 *                        page that was not sent. (force: the sleep button in the task manager, which only skips the active
 *                        tab, sound and developer tools, and asks the page: one with unsaved work stays)
 *   wake(tab, wc, load)  opens what the tab had; `load` is the plain way, for a tab that had nothing
 *   trail / fromTrail    for the session file
 */
const os = require('os');
const { app } = require('electron');
const { settings } = require('./settings');

const LOW_MEMORY = 0.12;   // free share of the computer's memory below which the largest idle tab sleeps early
const NEAR = 10;           // pages back and forward kept in the session file

/* busy(tab): it sends something, or may notify   would(web contents): it would ask before it is left (pageasks.js) */
module.exports = ({ tabs, destroy, fast, isNewtab, newtab, busy, would }) => {
  function canSleep(t) {
    if (!t.view || t.id === t.win.activeId || t.pip) return false;
    const wc = t.view.webContents;
    if (wc.isDestroyed() || wc.isCurrentlyAudible() || wc.isDevToolsOpened()) return false;
    return !t.capture && !t.dlBusy && !busy(t) && !(t.typed && wc.mainFrame.framesInSubtree.some(f => t.typed.has(f.frameToken)));
  }
  const can = (t, force) => { if (!force) return canSleep(t); if (!t.view || t.id === t.win.activeId || t.pip) return false; const wc = t.view.webContents; return !wc.isDestroyed() && !wc.isCurrentlyAudible() && !wc.isDevToolsOpened(); };
  async function sleep(t, force) {
    if (!can(t, force)) return false;
    const { view } = t, wc = view.webContents;
    if (force && await would(wc)) return false;   // (only then: its code for being left can sign you out, and by itself it is not left)
    if (t.view !== view || !can(t, force)) return false;
    if (!t.waiting) { t.pages = read(wc); t.trail = short(t.pages); }   // (waiting: it has not opened its page since it slept last)
    destroy(t.view);
    t.view = null; t.discarded = true; t.loading = false; t.typed = null; t.capture = false; t.dlBusy = 0;
    t.win.pushState();
    return true;
  }
  /* a download began in this tab: it stays awake while that comes (one that stopped says so, but not that it is done) */
  function starts(t, item) {
    let on = false; const busy = now => { if (now !== on) t.dlBusy = Math.max(0, (t.dlBusy || 0) + (now ? 1 : -1)); on = now; };
    busy(true); item.on('updated', (e, state) => busy(state === 'progressing')); item.once('done', () => busy(false));
  }
  const read = wc => { const h = wc.navigationHistory, entries = h.getAllEntries(); return entries.length ? { entries, index: h.getActiveIndex() } : null; };

  function wake(t, wc, load) {
    const p = t.pages, now = p && p.entries[p.index]; t.pages = null;
    if (!now || now.url !== t.url) return load();
    if (now.title && /^https?:/i.test(now.url)) t.title = now.title;   // (it can still say that the page had crashed)
    wc.navigationHistory.restore(p).catch(() => {});   // (a page that came from a form is asked for plainly, never sent again)
  }

  /* a tab's pages for the session file: read again only when it went somewhere */
  function trail(t) {
    if (t.view && t.trail === undefined && !t.waiting && !t.view.webContents.isDestroyed()) t.trail = short(read(t.view.webContents));
    return t.trail || undefined;
  }
  function short(p) {
    if (!p || p.entries.length < 2) return null;
    const list = []; let at = 0;
    p.entries.forEach(({ url, title }, i) => {
      if (Math.abs(i - p.index) > NEAR || i !== p.index && (url.length > 4096 || !(isNewtab(url) || /^https?:/i.test(url)))) return;
      if (i === p.index) at = list.length;
      list.push({ url: isNewtab(url) ? '' : url, title: String(title || '').slice(0, 200) });
    });
    return list.length > 1 ? { list, at } : null;
  }
  function fromTrail(t, trail) {
    if (!trail || !Array.isArray(trail.list) || !trail.list[trail.at]) return;
    const entries = trail.list.filter(x => x && typeof x.url === 'string').map(({ url, title }) => ({ url: url || newtab, title: String(title || '') }));
    if (entries.length === trail.list.length) { t.pages = { entries, index: trail.at }; t.trail = trail; }
  }

  /* the history was cleared, or one page of it (`url`): a tab keeps the page it is on, as in Chrome. (Private windows
     are not part of the history) */
  function forget(url) {
    const goes = (x, i, at) => i !== at && (!url || x.url === url);
    for (const t of tabs()) if (!t.win.private) {
      const h = t.view && !t.view.webContents.isDestroyed() && t.view.webContents.navigationHistory;
      if (h) for (let i = h.length() - 1; i >= 0; i--) if (goes(h.getEntryAtIndex(i), i, h.getActiveIndex())) h.removeEntryAtIndex(i);
      if (t.pages) {
        const { entries, index } = t.pages, now = entries[index], left = entries.filter((x, i) => !goes(x, i, index));
        t.pages = { entries: left, index: left.indexOf(now) }; t.trail = short(t.pages);
      } else t.trail = undefined;
      t.win.pushState();
    }
  }

  setInterval(() => {
    const min = settings.data.memorySaverMin;
    if (!min || fast) return;   // very fast mode: tabs never sleep, switching is instant
    const now = Date.now();
    // pinned tabs are usually kept for a reason: they wait twice as long
    for (const t of tabs()) if (t.view && t.lastActive < now - min * 60000 * (t.pinned ? 2 : 1)) sleep(t);
    // the computer is short of memory: the tab using the most goes first (idle for at least two minutes)
    if (os.freemem() / os.totalmem() >= LOW_MEMORY) return;
    const idle = tabs().filter(t => t.lastActive <= now - 120000 && canSleep(t)); if (!idle.length) return;
    const pidMem = new Map();
    try { for (const m of app.getAppMetrics()) pidMem.set(m.pid, (m.memory && m.memory.workingSetSize) || 0); } catch (e) { return; }
    const of = t => { try { return pidMem.get(t.view.webContents.getOSProcessId()) || 0; } catch (e) { return 0; } };
    const big = idle.reduce((a, t) => (of(t) > of(a) ? t : a)); if (of(big)) sleep(big);
  }, 30000);

  return { sleep, starts, wake, trail, fromTrail, forget };
};
