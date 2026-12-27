'use strict';
/*
 * Every request of every page passes here, on its way out of the browser: as little as possible is done for each.
 *   before it is sent   the ad blocker; the tracking parts of an address; which addresses were asked for by sending a form
 *   its headers         only for pages and frames: Chrome's client hints, and Google's sign-in pages, which see Firefox
 *   host: what it needs of the browser (main.js)
 */
const { app, webContents } = require('electron');
const { settings } = require('./settings');
const { hostOf } = require('./urls');
const { site } = require('./domains');
const Kept = require('./kept');
const DISK = require('./diskpages');

const FIREFOX_UA = process.platform === 'win32'
  ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0'
  : 'Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0';
/* Google blocks sign-in from Electron-based browsers ("this browser may not be secure").
   Only on Google's sign-in pages we look like Firefox (which Google allows); every other site sees Chrome. */
const SIGNIN_HOST = /^accounts\.(google|youtube)\.com$/i;
// one line that YouTube loads to see whether ads can load (it only sets google_ad_status = 1)
const AD_STATUS = /^https?:\/\/([a-z0-9-]+\.)*doubleclick\.net\/instream\/ad_status\.js(\?|$)/i;
const WEB = ['http://*/*', 'https://*/*'];

module.exports = host => {
/* ---------- the page a request is for ----------
   What every web contents shows, noted when it changes: asking its frame for each request costs more than the blocker.
   next: the page on its way. Its first requests can come before the word that it has opened, and say where they are from. */
const pages = new Map();   // web contents id -> { url, next, disk }   (disk: a page from the disk, or not known yet: diskpages.js)
app.on('web-contents-created', (e, wc) => {
  const at = { url: '', next: '', disk: true }, id = wc.id; pages.set(id, at);
  wc.on('did-navigate', (e2, url) => { at.url = /^https?:/i.test(url) ? url : ''; at.next = ''; at.disk = DISK.watched(url); });
  wc.on('did-stop-loading', () => { at.next = ''; at.disk = DISK.watched(wc.getURL()); });
  wc.once('destroyed', () => { pages.delete(id); for (const [k, x] of sending) if (x.page === id) sent(k); });
});
function pageOf(d) {
  const at = pages.get(d.webContentsId), from = d.referrer || '';
  return !at || !at.url || (at.next && hostOf(from) === at.next) ? from : at.url;
}

/* ---------- addresses asked for by sending a form ----------
   A download from one can't be fetched again by another program, so it stays in Chromium (downloads.js) */
const nonGet = new Kept(200);
const posted = chain => chain.some(u => { const t = nonGet.get(u); return t && Date.now() - t < 10 * 60000; });

/* ---------- files and long texts on their way out ----------
   A page that sends one stays awake (tabsleep.js). Only these are followed, until the website begins to answer */
const sending = new Map();   // request id -> { page: web contents id, ses, site }
const LONG = 100000;         // bytes: less than that is gone at once
function follow(ses) {
  const urls = [...new Set([...sending.values()].filter(x => x.ses === ses).map(x => x.site))];
  for (const on of ['onResponseStarted', 'onErrorOccurred']) if (urls.length) ses.webRequest[on]({ urls }, d => sent(d.id)); else ses.webRequest[on](null);
}
function sent(id) {
  const x = sending.get(id); if (!x) return;
  sending.delete(id); const at = pages.get(x.page); if (at) at.sentAt = Date.now(); follow(x.ses);
}
function send(d, ses) {
  sent(d.id);   // (sent on to another address)
  if (!(d.uploadData || []).some(x => x.file || x.blobUUID || x.bytes && x.bytes.length > LONG) || !pages.has(d.webContentsId)) return;
  sending.set(d.id, { page: d.webContentsId, ses, site: new URL(d.url).origin + '/*' }); follow(ses);
}

/* ---------- before a request is sent ---------- */
let saving = null;   // the running total is kept in memory and written at most once a minute
function before(d, cb, ses) {
  const { url, resourceType: type, method } = d;
  if (method !== 'GET' && method !== 'HEAD') { nonGet.set(url, Date.now()); send(d, ses); }
  if (type === 'mainFrame') {
    // a page about to open: without the tracking parts of its address (utm_source, fbclid...), or straight to the
    // real address of a tracking redirect
    const cleaner = host.cleaner(), at = pages.get(d.webContentsId) || {}, { hold } = at;
    if (hold) { at.hold = null; return hold(go => (go ? before(d, cb, ses) : cb({ cancel: true }))); }   // (a form: may the page before it go? pageasks.js)
    if (method === 'GET' && cleaner && settings.data.cleanLinks !== false) {
      const c = cleaner.clean(url);
      // to the same address only once: a website that puts the parts back (its server, or a script on the page) gets
      // them, instead of sending the two of us round in circles
      if (at.id !== d.id) { at.id = d.id; at.sent = (at.sent || []).filter(x => x === at.url); }
      if (c !== url && !at.sent.includes(c)) { at.sent.push(c); if (process.env.TZT_E2E) console.log('[3zT] link cleaned', url.slice(0, 160)); return cb({ redirectURL: c }); }
    }
    at.next = hostOf(url);
    return cb({});
  }
  if (settings.data.adblock === false) return cb({});
  const page = pageOf(d);
  if (!/^https?:/i.test(page)) return cb({});            // only websites (not our own pages)
  const { adblock } = host, at = adblock.page(page);
  if (!adblock.shouldBlock(url, page, type) || host.allowed(at.site, d.webContents)) return cb({});
  // when the ad status script is blocked, YouTube's player waits (slow start, "Experiencing interruptions?"). Chromium
  // refuses a stand-in from here (data: redirects are "unsafe"), so on YouTube this one file is let through
  if (AD_STATUS.test(url) && host.isYTAny(at.host)) return cb({});
  cb({ cancel: true });
  const tab = d.webContents && host.tabOfWc(d.webContents);
  if (tab) host.blocked(tab);
  // a blocked picture or frame: the page folds the element away instead of keeping an empty box
  if (tab && (type === 'image' || type === 'subFrame')) {
    const f = d.frame || d.webContents.mainFrame, short = url.slice(0, 4096);
    // (for a frame, to the page it sits in)
    for (const x of type === 'subFrame' ? [f.parent, f] : [f]) if (x) try { x.send('ad:blocked', short); } catch (e) {}
  }
  settings.data.adBlockedTotal = (settings.data.adBlockedTotal || 0) + 1;
  if (!saving) saving = setTimeout(() => { saving = null; settings.save(); }, 60000);
}

/* ---------- headers ----------
   Client hints on page loads. Chromium tells every secure request which browser it is (Sec-CH-UA, -Mobile,
   -Platform: the same as navigator.userAgentData). Electron leaves them off page and frame loads (it sends them
   only with a page's images, scripts and data), so to a website the page itself arrived from a "Chrome" with no
   hints: what scripts and bots look like. Cloudflare and many video sites judge exactly those requests, hence the
   "verify you are human" pages and refused players. The values are the engine's own, asked of the toolbar's page once
   per Chromium version and kept, so the first website has them too: nothing is invented, only completed. */
const hints = () => { const c = settings.data.clientHints; return c && c.chrome === process.versions.chrome && c.ua ? c : null; };
async function askHints(wc) {
  if (hints()) return;
  const d = await wc.executeJavaScript('(d => ({ brands: d.brands, mobile: d.mobile, platform: d.platform }))(navigator.userAgentData)'), q = JSON.stringify;
  settings.data.clientHints = { chrome: process.versions.chrome, ua: d.brands.map(b => `${q(b.brand)};v=${q(b.version)}`).join(', '), mobile: d.mobile ? '?1' : '?0', platform: q(d.platform) };
  settings.save();
}
// secure addresses only, like Chromium (this computer's own addresses count as secure)
const hintsFor = url => { const v = hints(); return v && /^(https:|http:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/])/i.test(url) ? { 'sec-ch-ua': v.ua, 'sec-ch-ua-mobile': v.mobile, 'sec-ch-ua-platform': v.platform } : {}; };
/* Electron allows one listener with one filter: pages and frames. For a while it is every request:
     while a sign-in page is open: what it loads has to come from the same browser as the page itself
     while a download or a service worker is asked for: these come without hints too, and there is no filter for them */
const states = new WeakMap();   // session -> { every, signIn: the clock that looks whether one is still open, bare: ids of the requests that have none }
const bare = d => d.resourceType === 'other' || (d.resourceType === 'script' && d.webContentsId === undefined);
function listen(ses) {
  const s = states.get(ses), every = !!s.signIn || s.bare.size > 0;
  if (s.every === every) return;
  s.every = every;
  ses.webRequest.onBeforeSendHeaders(every ? { urls: WEB } : { urls: WEB, types: ['mainFrame', 'subFrame'] }, (d, cb) => {
    const h = d.requestHeaders;
    const read = s.bare.get(d.id); if (s.bare.delete(d.id)) listen(ses);
    if (read && /^(application\/json|text\/plain),/.test(h.Accept)) return cb({ cancel: true });   // (a page from the disk takes a website's scripts, not its data: diskpages.js)
    if (d.resourceType === 'mainFrame' && h['Sec-Purpose'] && leaves(d, h)) return cb({ cancel: true });   // (what a page loads ahead for itself, scripts for the next one, is its own business)
    if (SIGNIN_HOST.test(hostOf(d.url))) {
      h['User-Agent'] = FIREFOX_UA;
      for (const k of Object.keys(h)) if (/^sec-ch-ua/i.test(k)) delete h[k];   // Firefox sends no client hints
      cb({ requestHeaders: h });
      if (d.resourceType.endsWith('Frame') && !s.signIn) { s.signIn = setInterval(() => { if (!signInOpen(ses)) { clearInterval(s.signIn); s.signIn = null; listen(ses); } }, 60000); listen(ses); }
      return;
    }
    if (Object.keys(h).some(k => k.toLowerCase() === 'sec-ch-ua')) return cb({});
    cb({ requestHeaders: Object.assign(h, hintsFor(d.url)) });
  });
}
/* a page loaded ahead stays on its website: an address there that only sends on to another one is followed when it is clicked */
const leaves = (d, h) => {   // (what a page's own rules ask for says so in its tags; where that sends on to has none)
  const at = pages.get(d.webContentsId); return !!at && !!at.url && !('Sec-Speculation-Tags' in h) && site(hostOf(d.url)) !== site(hostOf(at.url)); };
const signInOpen = ses => webContents.getAllWebContents().some(wc => !wc.isDestroyed() && wc.session === ses && wc.mainFrame.framesInSubtree.some(f => SIGNIN_HOST.test(hostOf(f.url))));

return {
  FIREFOX_UA, SIGNIN_HOST, posted, askHints, hintsFor, at: wc => pages.get(wc.id) || {},
  /* it sends something, or did just now (a long one goes in pieces) */
  sending: id => [...sending.values()].some(x => x.page === id) || Date.now() - (pages.get(id) || {}).sentAt < 60000,
  watch(ses) {
    const s = { every: null, signIn: null, bare: new Kept(50) }; states.set(ses, s); listen(ses);
    DISK.watch(ses);
    ses.webRequest.onBeforeRequest({ urls: [...WEB, 'ws://*/*', 'wss://*/*', 'file:///*', 'ztl://*/*'], excludeUrls: [DISK.ours + '*'] }, function ask(d, cb, n = 0) {
      if (DISK.early(d) && n < 400) return setTimeout(ask, 5, d, cb, n + 1);
      const at = pages.get(d.webContentsId), web = d.url.startsWith('http') || d.url.startsWith('ws');
      if (!web && at && d.resourceType === 'mainFrame') at.disk = true;   // (its first requests can come before the word that it has opened)
      if (!web || at && at.disk) { const a = DISK.request(d); if (!web || a.redirectURL) return cb(a); }
      const read = at && at.disk && d.resourceType === 'script';
      if (read || bare(d)) { s.bare.set(d.id, read); listen(ses); setTimeout(() => { if (s.bare.delete(d.id)) listen(ses); }, 5000); }   // (one that is stopped never gets to its headers)
      if (d.url.startsWith('ws')) { const t = Date.now(), c = cb; console.log('[ws] asked', d.id, d.url.slice(0, 60), at && at.url.slice(0, 40), !!(at && at.disk)); cb = x => { console.log('[ws] told', d.id, JSON.stringify(x), Date.now() - t, 'ms'); c(x); }; }
      before(d, cb, ses);
    });
  },
  /* before the browser closes */
  flush() { if (saving) { clearTimeout(saving); saving = null; settings.save(); } }
};
};
