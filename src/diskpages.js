'use strict';
/*
 * Pages opened from the disk (a page that was saved, a picture, a PDF) have the rights they have in Chrome: they show
 * their neighbours and websites' pictures, and a script cannot read those.
 *   What such a page takes from the disk or from a website comes to it under an address of its own (ztl:), so for
 *   Chromium it is another website's. Each file has another one, made of its path and a secret of this run.
 *   What a website answers a script is given out when that website allows it.
 *   Its windows and those of another file do not know each other.
 *   Only 3zT itself opens 3zT's own pages (they are files too).
 * A website's own requests are not looked at here (requests.js), and those for our own files do not even get that far.
 */
const { app, ipcMain } = require('electron');
const { createHmac, randomUUID } = require('crypto');
const fs = require('fs');
const { fileURLToPath, pathToFileURL } = require('url');

const OURS = pathToFileURL(__dirname).href + '/', SECRET = randomUUID();
const FONT = /\.(woff2?|ttf|otf)$/i;   // (pages may use the fonts beside them, in Chrome too)
/* (however it is spelled) */
const plain = u => { try { return decodeURIComponent(u).toLowerCase().replace(/^file:\/\/localhost\//, 'file:///'); } catch (e) { return ''; } };
const HERE = plain(OURS), own = u => plain(u).startsWith(HERE);
/* file:///C:/a.html <-> ztl://…/C:/a.html   file://server/a.html <-> ztl://…//server/a.html
   https://a.b/c <-> ztl://…/?https%3A…, or ztl://…/ask?https%3A… when a script wants to read it
   (one site for all of them: Chromium gives each site a process) */
const place = s => createHmac('sha256', SECRET).update(s).digest('hex').slice(0, 40) + '.a.disk';
function under(url, ask = '') {
  if (!/^file:/i.test(url)) return `ztl://${place(ask + url)}/${ask}?${encodeURIComponent(url)}`;
  const u = new URL(url), at = (u.host && '//' + u.host) + u.pathname;
  return `ztl://${place(at)}${at}${u.search}${u.hash}`;
}
function real(url) {
  if (!/^ztl:/i.test(url)) return url;
  const { pathname: at, search, hash } = new URL(url), [, web] = /^\/(?:ask)?\?(https?%3A.*)/i.exec(at + search) || [];
  return web ? decodeURIComponent(web) : (at.startsWith('//') ? 'file:' : 'file://') + at + search + hash;
}

const DISK = /^(file|ztl):/i;
/* the page a frame belongs to: an empty one, and one that its page wrote, are part of the page around them. One that a website emptied is
   not: it has that website's origin, or none (and then only `srcdoc` is sure to be of the page around it) */
const EMPTY = /^(about:|$)/, part = f => f.origin === 'null' ? f.url === 'about:srcdoc' : EMPTY.test(f.url) && !/^http/.test(f.origin);
const pageOf = f => { while (f.parent && part(f)) f = f.parent; return /^http/.test(f.origin) ? f.origin : f.url; };
/* the first things a page asks for can come before the word that it has opened: whose they are is known then */
const early = ({ url, resourceType: type, frame: f }) => { try { return !/^(http|ws)/.test(url) && !/(Frame|object)$/.test(type) && !f.url && f.origin === 'null'; } catch (e) { return false; } };
/* a request of such a page, or for a file: what becomes of it. (What is to be in a frame is asked for by the page around it: who
   sent the frame there was looked at before, below. A frame with `sandbox` has no origin, and goes by its address) */
function request({ url, resourceType: type, frame }) {
  let from = '', page = ''; try { page = frame.url; const f = type === 'subFrame' && frame.parent || frame; from = f.origin === 'null' ? pageOf(f) : f.origin; } catch (e) {}
  if (type === 'mainFrame' || own(page) || url.endsWith('?' + SECRET)) return {};
  const it = real(url), file = it === url, script = type === 'xhr';
  if (!/^file:/i.test(it)) return file && /^file:/.test(from) && /^(image|media|xhr)$/.test(type) ? { redirectURL: under(url, script ? 'ask' : '') } : {};
  if (script || !DISK.test(from)) return { cancel: true };   // (a worker, too)
  // (a film's own page asks for the film)
  if (file && (url.split('#')[0] === page.split('#')[0] || type === 'font' || type === 'stylesheet' && /\.css$/i.test(new URL(url).pathname))) return {};
  const at = under(it); return new URL(at).host === new URL(url).host ? {} : { redirectURL: at };   // (what a page in a frame asks for is not at its own address)
}

/* the answer to it */
async function serve(ses, q) {
  const url = real(q.url), web = !/^file:/i.test(url), { host, pathname: at } = new URL(q.url), ask = web ? at.slice(1) : '';
  const reads = ask || q.headers.has('origin') || !web && /^(application\/json|text\/plain),/.test(q.headers.get('accept'));   // (a script; the others only show it)
  if (new URL(under(url, ask)).host !== host || reads && !web && !FONT.test(at)) return Response.error();
  try {
    if (web) {
      const headers = new Headers(q.headers); if (reads) headers.set('origin', 'null');   // (Chromium looks for the website's permission then)
      else if (/^image/.test(q.headers.get('accept'))) headers.set('sec-fetch-dest', 'image');
      return await ses.fetch(url, { method: q.method, headers, body: q.body, duplex: 'half', credentials: 'omit' });
    }
    const [, kind] = /\.(png|jpe?g|gif|webp)$/i.exec(at) || []; if (kind) return new Response(await fs.promises.readFile(fileURLToPath(url.split(/[?#]/)[0])), { headers: { 'content-type': 'image/' + kind.toLowerCase().replace('jpg', 'jpeg') } });   // (twice as fast as by way of Chromium)
    const Range = q.headers.get('range'), [, a, b] = /^bytes=(\d+)-(\d*)$/.exec(Range || '') || [];
    const r = await ses.fetch(url.split(/[?#]/)[0] + '?' + SECRET, a ? { headers: { Range } } : {}); if (!a) return r;
    const { size } = await fs.promises.stat(fileURLToPath(url)), end = Math.min(b ? +b : size, size - 1);
    return new Response(r.body, { status: 206, headers: { 'content-type': r.headers.get('content-type') || '', 'content-length': String(end - a + 1), 'content-range': `bytes ${a}-${end}/${size}`, 'accept-ranges': 'bytes' } });
  } catch (e) { return Response.error(); }
}

const server = u => (/^(?:file:|ztl:\/\/[^/]*)(?:[\\/]{2}|[\\/]{4,})([^\\/]+)/i.exec(u) || [])[1];   // (three: this computer. Four and more are a server too, on Windows)
/* an address a page asks to be opened: as it is really called; none when it is one of ours and that page is not, or a file and
   that page is a website's (or, on another computer, not from there) */
const open = (url, from) => {
  const u = real(url); if (u !== url && !(DISK.test(from) && [undefined, server(from)].includes(server(u)))) return '';
  return own(u) && !(own(from) && !/newtab\/reader\.html/i.test(from)) ? '' : u;
};
const host = x => new URL(x).host, given = url => host(under(real(url))) === host(url);
/* the same for a window of this page. Which of its frames wants it is not known there, and a file's page asks for the files beside it under
   its own name, which a website in a frame may have learned. So with anything on the page that is not from the disk it is
   what such a page has just said itself that it opens (preload-newtab.js), once, and nothing else. (What a form adds to its address
   is not known when it says so) */
const alone = wc => wc.mainFrame.framesInSubtree.every(f => /^(file|ztl|chrome-extension):/i.test(f.origin === 'null' ? pageOf(f) : f.origin));
const cut = (url, form) => (form ? url.replace(/[?#].*/s, '') : url).slice(0, 4096); let said = [];
ipcMain.on('disk:opens', (e, url, name, form, at) => {
  const t = Date.now(); e.returnValue = null; said = said.filter(x => t - x.t < 4000).slice(-50);
  if (e.senderFrame && DISK.test(pageOf(e.senderFrame))) said.push({ wc: e.sender.id, url: cut(String(url), form), name: String(name || ''), form, at, t });
});
const told = (url, wc, name) => said.findLast(x => x.wc === wc.id && x.url === cut(url, x.form) && (name === undefined || x.name === name) && Date.now() - x.t < 4000);
const done = (url, wc, name) => { const x = told(url, wc, name); said = said.filter(y => y !== x && !(x?.at && y.at === x.at && y.wc === x.wc)); };   // (at: one press can say it twice)
function wanted(url, wc) {
  if (!/^ztl:/i.test(url)) return open(url, wc.getURL());
  const from = wc.mainFrame.framesInSubtree.find(f => /^ztl:/i.test(f.url) && host(f.url) === host(url));
  return given(url) || from && (alone(wc) || told(url, wc)) ? open(url, from ? from.url : wc.getURL()) : '';
}
const opens = (url, wc) => { const to = wanted(url, wc); done(url, wc); return to; };
/* a link of such a page for the frame beside it, as in a manual with its table of contents. Chromium lets frames that are not
   each other's send each other somewhere for `file:` alone, and asks for a new window: the page around them does it */
function beside(wc, { url, frameName, postBody }) {
  if (!frameName || postBody || !/^(ztl|https?):/i.test(url) || !DISK.test(wc.getURL()) || !wanted(url, wc) || !alone(wc) && !told(url, wc, frameName)) return false;
  const f = wc.mainFrame.framesInSubtree.find(f => f.name === frameName && f.parent && DISK.test(pageOf(f.parent))); if (!f) return false;
  f.parent.executeJavaScript(`self[${f.parent.frames.indexOf(f)}].location.href = ${JSON.stringify(url)}`).catch(() => {}); done(url, wc, frameName); return true;
}
app.on('web-contents-created', (e, wc) => {
  wc.on('will-frame-navigate', d => {
    const by = d.initiator, to = open(d.url, by && !(by.origin === 'null' && EMPTY.test(by.url)) ? pageOf(by) : '');   // (one with `sandbox` that somebody wrote goes to no file, as in Chrome)
    if (to === d.url || (to ? !d.isMainFrame : d.isMainFrame && wc.navigationHistory.getAllEntries().some(x => x.url === d.url))) return;   // (it goes back to it)
    d.preventDefault(); if (to) wc.loadURL(to).catch(() => {});
  });
  // (a website's answer can lead on to another website, not to a file)
  wc.on('will-redirect', d => { if (/^ztl:/i.test(d.url) && !given(d.url)) d.preventDefault(); });
  wc.on('did-create-window', w => w.webContents.setWindowOpenHandler(d => ({ action: opens(d.url, w.webContents) === d.url ? 'allow' : 'deny' })));
});

module.exports = {
  ours: OURS, open: opens, beside, request, early,
  /* the addresses in a right-click menu: that is asked for in a frame that is known */
  menu(p) { const from = p.frame ? pageOf(p.frame) : ''; for (const k of ['linkURL', 'srcURL']) p[k] = open(p[k], from); },
  /* a page of this address is watched, and so is one that is not known yet */
  watched: url => !/^(https?|chrome-extension|devtools):/i.test(url) && !own(url),
  watch(ses) {
    ses.protocol.handle('ztl', q => serve(ses, q));
    ses.webRequest.onHeadersReceived({ urls: ['file:///*'], excludeUrls: [OURS + '*'], types: ['mainFrame'] }, (d, cb) => cb({ responseHeaders: { ...d.responseHeaders, 'Cross-Origin-Opener-Policy': ['noopener-allow-popups'] } }));
  }
};
