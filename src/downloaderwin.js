'use strict';
/*
 * The video downloader's window: its own small window, the engine behind it (media/engine.js), and what its page and the
 * downloads page ask for. Videos, audio, photo posts and trimming. Nothing starts until it is used: the engine is made
 * on the first request, its tools are fetched once.
 *   host: what it needs of the browser (main.js)
 */
const { app, BrowserWindow, dialog, ipcMain, net, screen, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const Kept = require('./kept');
const { pathToFileURL } = require('url');
const { settings, T } = require('./settings');
const { site: siteOf } = require('./domains');

const MEDIA_FILE = path.join(__dirname, 'newtab', 'media.html');

module.exports = host => {
let media = null, pageTimer = null;
const mediaPending = new Map();   // downloader window webContents id -> { url, partition } from the address-bar button
const mediaWins = new Map();      // partition ('' = normal browsing) -> the downloader window
const mediaWinPart = new Map();   // downloader window webContents id -> partition
/* one window for normal browsing, one per private session */
function open(url, partition) {
  const key = partition || '';
  let mw = mediaWins.get(key);
  const give = () => { if (!url || mw.isDestroyed()) return; mediaPending.set(mw.webContents.id, { url, partition: partition || null }); mw.webContents.send('media:url', url); };
  if (mw && !mw.isDestroyed()) { if (mw.isMinimized()) mw.restore(); mw.focus(); give(); return mw; }
  mw = new BrowserWindow(Object.assign({
    width: 620, height: Math.min(820, Math.max(540, screen.getPrimaryDisplay().workAreaSize.height - 40)), minWidth: 560, minHeight: 540, show: false, backgroundColor: '#0b0b0f', title: '3zT',
    autoHideMenuBar: true, frame: false,
    webPreferences: { preload: path.join(__dirname, 'preload-newtab.js'), partition: partition || undefined, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  }, host.icon));
  mediaWins.set(key, mw);
  const id = mw.webContents.id;
  mediaWinPart.set(id, partition || null);
  if (url) mediaPending.set(id, { url, partition: partition || null });
  mw.webContents.on('will-navigate', e => e.preventDefault());   // it only ever shows its own page
  mw.webContents.setWindowOpenHandler(d => { if (/^https?:/i.test(d.url)) { const w = host.wins.find(x => (x.private ? x.partition : null) === (partition || null)); if (w) { w.createTab(d.url); w.win.focus(); } else if (!partition) host.newWindow({ url: d.url }); } return { action: 'deny' }; });
  mw.once('ready-to-show', () => mw.show());
  for (const ev of ['maximize', 'unmaximize']) mw.on(ev, () => host.look(mw));
  // closing it stops everything it started (after asking, if something is still downloading: its page asks)
  let closeOk = false; mw.webContents.on('ipc-message', (e, ch) => { if (ch === 'media:leave') { closeOk = true; mw.close(); } });
  mw.on('close', e => {
    if (closeOk || host.quitting() || !media || !media.running(partition || null) || mw.webContents.isCrashed()) return;
    e.preventDefault();
    mw.webContents.send('media:leaving');
    const hangs = setTimeout(() => { if (!mw.isDestroyed()) { closeOk = true; mw.close(); } }, 3000);   // (a page that does not run cannot ask)
    mw.webContents.executeJavaScript('1').then(() => clearTimeout(hangs), () => {});
  });
  mw.on('closed', () => {
    for (const [k, v] of previewLinks) if (v.wc === id) previewLinks.delete(k);
    if (media) media.reset(partition || null, id);   // programs stopped, temporary files and the list gone
    mediaWins.delete(key); mediaWinPart.delete(id); mediaPending.delete(id);
    if (!host.wins.length && !mediaWins.size) app.quit();
  });
  mw.loadFile(MEDIA_FILE);
  return mw;
}
const mediaSaved = new Kept(500); // jobs already added to the downloads list
const trimOwners = new Map();     // list id -> { proc } of a running trim (for Cancel)
/* The preview player can't send a site's own headers, so for such a site it plays ztpv://p/<random> instead: that is
   answered here with the site's file, fetched with those headers (seeking works: the Range header is passed on).
   Only on the downloader window's own session, only for links it was given, forgotten when the window closes. */
const previewLinks = new Map();   // token -> { url, headers, wc, t, ses }
async function previewServe(ses, req) {
  const p = previewLinks.get(new URL(req.url).pathname.slice(1));
  if (!p || p.ses !== ses || Date.now() - p.t > 3600e3) return new Response('', { status: 404 });
  const h = { ...p.headers }; const range = req.headers.get('range'); if (range) h.Range = range;
  try { return await ses.fetch(p.url, { headers: h, bypassCustomProtocolHandlers: true }); } catch (x) { return new Response('', { status: 502 }); }
}
function previewLink(wc, url, headers) {
  if (!/^https?:\/\//i.test(url)) return url;
  const ses = wc.session;
  for (const [k, v] of previewLinks) if (v.wc === wc.id || Date.now() - v.t > 3600e3) previewLinks.delete(k);   // one preview per window
  const tok = require('crypto').randomBytes(16).toString('hex');
  previewLinks.set(tok, { url, headers, wc: wc.id, t: Date.now(), ses });
  return 'ztpv://p/' + tok;
}
function mediaEngine() {
  if (media) return media;
  const { MediaEngine } = require('./media/engine');
  media = new MediaEngine({
    dir: path.join(app.getPath('userData'), 'media'),
    outDir: () => settings.data.mediaDir || path.join(app.getPath('downloads'), '3zT'),
    fetch: (u, o) => net.fetch(u, o),
    jsRuntime: process.execPath,
    packedDir: app.isPackaged ? path.join(process.resourcesPath, 'tools') : path.join(__dirname, '..', 'tools-cache'),
    userAgent: app.userAgentFallback,
    log: (...a) => console.log('[3zT media]', ...a),
    onChange: job => {
      if (job && job.state === 'done' && job.file && !mediaSaved.has(job.id)) {
        mediaSaved.set(job.id, true);
        const rec = host.dl().addFile({ name: path.basename(job.file), path: job.file, url: job.url, partition: job.partition || null });
        rec.winId = job.winId || null;
        host.dlNotify(rec, 'start'); host.dlNotify(rec, 'done');
      }
      if (!pageTimer) pageTimer = setTimeout(() => {
        pageTimer = null;
        for (const mw of windows()) mw.webContents.send('media:changed');
      }, job && job.state === 'running' ? 300 : 0);
    }
  });
  try { media.tools.copied = true; media.tools.copyPacked(); } catch (e) {}   // tools from the setup, ready at once
  return media;
}
/* the link of the video you are looking at. TikTok's "For You" feed keeps the address at tiktok.com/ while you
   scroll, so the page itself is asked which video is on screen (in a separate script world the page cannot touch) */
const FEED_JS = String.raw`(() => {
  const area = v => { const r = v.getBoundingClientRect(); return Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) * Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)); };
  const vids = [...document.querySelectorAll('video')].map(v => ({ v, a: area(v), p: !v.paused })).filter(x => x.a > 0).sort((x, y) => (y.p - x.p) || (y.a - x.a));
  for (const { v } of vids) {
    let user = '', vid = '';
    for (let el = v, i = 0; el && i < 14; el = el.parentElement, i++) {
      if (i && el.querySelectorAll('video').length > 1) break;   // left this video's own box: the rest belongs to other videos
      if (!user) { const u = el.querySelector && el.querySelector('a[href*="/@"]'); if (u) { const m = /\/@([\w.-]+)/.exec(u.getAttribute('href') || ''); if (m) user = m[1]; } }
      const a = el.querySelector && el.querySelector('a[href*="/video/"], a[href*="/photo/"]');
      if (a) { const m = /\/@([\w.-]+)\/(video|photo)\/(\d+)/.exec(a.href); if (m) return 'https://www.tiktok.com/@' + m[1] + '/' + m[2] + '/' + m[3]; }
      const id = /(?:^|[^\d])(\d{17,21})(?:[^\d]|$)/.exec(el.id || '');
      if (id && !vid) vid = id[1];
      if (vid && user) break;
    }
    if (vid) return 'https://www.tiktok.com/@' + user + '/video/' + vid;   // the account name is only a nicety (the number is enough)
  }
  return '';
})()`;
async function currentMediaUrl(t) {
  let u = t.url;
  try {
    const x = new URL(u);
    if (/(^|\.)tiktok\.com$/i.test(x.hostname) && !/\/(video|photo)\/\d+/.test(x.pathname) && t.view && !t.view.webContents.isDestroyed()) {
      const r = await Promise.race([t.view.webContents.executeJavaScriptInIsolatedWorld(1999, [{ code: FEED_JS }]), new Promise(res => setTimeout(() => res(''), 1500))]);
      if (typeof r === 'string' && /^https:\/\/www\.tiktok\.com\/@[\w.-]*\/(video|photo)\/\d+$/.test(r)) u = r;
    }
  } catch (e) {}
  return u;
}
/* the cookies of the link's own site only (for posts you can see because you are signed in); a short link's site is the one it leads to */
const HOME = { 'youtu.be': 'youtube.com', 'fb.watch': 'facebook.com', 'twitter.com': 'x.com', 'redd.it': 'reddit.com' };
async function mediaCookies(url, ses) {
  let host = ''; try { host = new URL(url).hostname; } catch (e) { return []; }
  const s = HOME[siteOf(host)] || siteOf(host); if (!s) return [];
  try { return (await ses.cookies.get({})).filter(c => { const d = c.domain.replace(/^\./, ''); return d === s || d.endsWith('.' + s); }); } catch (e) { return []; }
}
function setup() {
  const okPage = e => { try { return mediaWinPart.has(e.sender.id) && e.senderFrame.url.split(/[?#]/)[0] === pathToFileURL(MEDIA_FILE).href; } catch (x) { return false; } };
  const okList = e => okPage(e) || (() => { try { return host.isDownloads(e.senderFrame.url); } catch (x) { return false; } })();   // trimming list files
  // the downloader window of a private session uses that session's cookies; the normal one uses yours
  const sesFor = e => {
    const part = mediaWinPart.get(e.sender.id) || null;
    return { ses: part ? e.sender.session : session.defaultSession, partition: part };
  };
  const cleanUrl = u => { try { const x = new URL(String(u || '').trim()); return /^https?:$/.test(x.protocol) ? x.href : null; } catch (e) { return null; } };
  // the address-bar button: open the downloads page with this page's link
  ipcMain.on('media:open', async e => {
    const w = host.uiWin(e); if (!w) return;
    const t = w.active(); if (!t || !/^https?:/i.test(t.url)) return;
    open(await currentMediaUrl(t), w.private ? w.partition : null);
  });
  ipcMain.on('media:window', e => { const t = host.tabOfWc(e.sender); if (!t || !host.isDownloads(t.url)) return; open('', t.win.private ? t.win.partition : null); });
  ipcMain.handle('media:info', async (e, u) => {
    if (!okPage(e)) return { error: 'denied' };
    const url = cleanUrl(u); if (!url) return { error: 'bad-url' };
    const { ses } = sesFor(e);
    try {
      const r = await mediaEngine().info({ url, cookies: await mediaCookies(url, ses), key: e.sender.id });
      if (r && r.preview && r.previewHeaders) { r.previewDirect = r.preview; r.preview = previewLink(e.sender, r.preview, r.previewHeaders); }
      if (r) delete r.previewHeaders;
      return r;
    } catch (x) { return { error: String(x.message || x) }; }
  });
  // the link from the address-bar button, given once (a reload of the page does not fill it again)
  ipcMain.handle('media:take', e => { if (!okPage(e)) return null; const p = mediaPending.get(e.sender.id); if (!p || p.taken) return null; p.taken = true; return p.url; });
  ipcMain.handle('media:list', e => (okPage(e) ? { jobs: media ? media.list(mediaWinPart.get(e.sender.id) || null) : [], tools: mediaEngine().toolsInfo(), folder: settings.data.mediaDir || path.join(app.getPath('downloads'), '3zT') } : null));
  ipcMain.handle('media:start', async (e, o) => {
    if (!okPage(e) || !o) return { error: 'denied' };
    const url = cleanUrl(o.url); if (!url) return { error: 'bad-url' };
    const { ses, partition } = sesFor(e);
    const cookies = await mediaCookies(url, ses);
    try {
      const m = mediaEngine();
      const winId = (() => { const w = host.wins.find(x => (x.private ? x.partition : null) === partition); return w ? w.id : null; })();
      return o.mode === 'images' ? await m.startImages({ url, cookies, partition, winId }) : await m.startVideo({ url, mode: o.mode, q: o.q, trim: !!o.trim, cookies, partition, winId, start: o.start, end: o.end, exact: !!o.exact, infoId: o.infoId });
    } catch (x) { return { error: String(x.message || x) }; }
  });
  ipcMain.handle('media:cancel', (e, id) => (okPage(e) && media ? media.cancel(String(id)) : false));
  ipcMain.handle('media:save', (e, id, idx) => {
    if (!okPage(e) || !media) return { error: 'expired' };
    try {
      const files = media.saveImages(String(id), idx);
      const j = media.jobs.get(String(id));
      for (const f of files) { const r = host.dl().addFile({ name: path.basename(f), path: f, url: j && j.url, partition: j && j.partition }); host.dlNotify(r, 'refresh'); }
      return { saved: files.length, files };
    } catch (x) { return { error: String(x.message || x) }; }
  });
  ipcMain.handle('media:trim', async (e, id, o) => {
    if (!okPage(e) || !media || !o) return { error: 'expired' };
    try { return await media.finishTrim(String(id), { start: +o.start || 0, end: +o.end || 0, exact: !!o.exact, whole: !!o.whole }); }
    catch (x) { return { error: String(x.message || x) }; }
  });
  // trim a finished download from the list: a new "(clip)" file next to it
  ipcMain.handle('media:trimFile', async (e, id, o) => {
    if (!okList(e) || !o) return { error: 'denied' };
    const r = host.dl().get(String(id));
    if (!r || r.state !== 'completed' || !r.path || !fs.existsSync(r.path) || !/\.(mp4|webm|mov|m4v|mkv)$/i.test(r.path)) return { error: 'not-video' };
    const owner = {}; trimOwners.set(String(id), owner);
    try {
      const out = await mediaEngine().trimExisting(r.path, { start: +o.start || 0, end: +o.end || 0, exact: !!o.exact }, pc => { try { e.sender.send('media:trimPct', id, pc); } catch (x) {} }, owner);
      trimOwners.delete(String(id));
      const nr = host.dl().addFile({ name: path.basename(out), path: out, url: r.url, partition: r.partition || null }); host.dlNotify(nr, 'refresh');
      return { file: out };
    } catch (x) { trimOwners.delete(String(id)); return { error: owner.cancelled ? 'cancelled' : String(x.message || x) }; }
  });
  ipcMain.handle('media:trimCancel', (e, id) => {
    if (!okList(e)) return false;
    const o = trimOwners.get(String(id)); if (!o) return false;
    o.cancelled = true; if (media && o.proc) media.killTree(o.proc);
    return true;
  });
  ipcMain.handle('media:update', async e => { if (!okPage(e)) return null; try { return await mediaEngine().updateTools(); } catch (x) { return { error: String(x.message || x) }; } });
  ipcMain.handle('media:show', (e, f) => {
    if (!okPage(e) || typeof f !== 'string' || !media) return false;
    const known = [...media.jobs.values()].some(j => j.file === f || (j.items || []).some(x => x.path === f));
    if (known && fs.existsSync(f)) shell.showItemInFolder(f);
    return known;
  });
  ipcMain.handle('media:folder', async (e, choose) => {
    if (!okPage(e)) return null;
    const cur = settings.data.mediaDir || path.join(app.getPath('downloads'), '3zT');
    if (!choose) { fs.mkdirSync(cur, { recursive: true }); shell.openPath(cur); return cur; }
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender) || undefined, { title: T('اختر مجلد الحفظ', 'Choose a folder'), defaultPath: cur, properties: ['openDirectory', 'createDirectory'] });
    if (!r.canceled && r.filePaths[0]) { settings.data.mediaDir = r.filePaths[0]; settings.save(); }
    return settings.data.mediaDir || cur;
  });
}

const windows = () => [...mediaWins.values()].filter(w => !w.isDestroyed());
return {
  open, setup, windows, preview: previewServe,
  windowOf: wc => windows().find(w => w.webContents === wc) || null,
  forget(partition) { if (media) media.forgetPartition(partition); const w = mediaWins.get(partition); if (w && !w.isDestroyed()) w.close(); },   // a private session ended
  close() { if (media) media.close(); }
};
};
