'use strict';
/*
 * Built-in download manager:
 *  - asks where to save every file (Windows "Save as" window, starts in the last folder used)
 *  - big files (5 MB and more) go to aria2 (src/aria2.js): up to 16 connections per file. Chromium starts every
 *    download and is only stopped once aria2 is really receiving the file, so a link aria2 can't fetch (a form
 *    sent with POST, a one-time link, a site that refuses it) simply carries on in Chromium, nothing lost.
 *    Smaller files, and the fallback: Chromium, over one connection, so what is there of a file has no holes
 *  - pause / resume / cancel / retry, resume after a restart, speed and time left
 *  - a list that survives restarts (downloads.json)
 */
const fs = require('fs');
const path = require('path');
const { makeStore } = require('./store');
const { copy } = require('./files');
const { pickName } = require('./dlnames');

/* aria2 stopped because the disk was full or refused: its notes then count parts that never got there, so what it has is
   not gone on with (such a file would end "complete", with holes in it). Its numbers: 9 no room, 17 could not write */
const UNWRITTEN = (code, text) => /^(9|17)$/.test(code) || /disk cache flush|write into the file|disk space/i.test(text);
/* the site does not give the file at this address (any more): signed addresses end after a while */
const REFUSED = (code, text) => /^(3|4|24)$/.test(code) || /status=4(0[134]|10)/.test(text);
/* Google Drive counts what is asked for: how big a big file is is asked there without asking for the file, unless that was refused */
const asksSize = rec => !rec.whole && Math.max(rec.total, rec.received) >= 256 << 20 && /^https?:\/\/drive\.usercontent\./.test(rec.ariaUrl);
const sizeRefused = (rec, s) => asksSize(rec) && !+s.totalLength && /^(3|4|2[249])$/.test(s.errorCode) && (rec.whole = true);
/* aria2 goes on in the file that is there */
const AS_IT_IS = { 'allow-overwrite': 'false', continue: 'true' };
/* what a site is told of the page a download came from, as Chromium does (another site only the page's site) */
function referer(page, to) {
  try {
    const a = new URL(page), b = new URL(to); if (!/^https?:$/.test(a.protocol) || (a.protocol === 'https:' && b.protocol !== 'https:')) return '';
    return a.origin + (a.origin === b.origin ? a.pathname + a.search : '/');
  } catch (e) { return ''; }
}

/* when the file there was made: it tells a download's own file from one that got its name later */
const made = p => { try { return fs.statSync(p).birthtimeMs; } catch (e) { return 0; } };
/* a file's number (FAT gives it again) and size (NaN: it can't be opened) */
const opens = p => { try { const f = fs.openSync(p), { ino, size } = fs.fstatSync(f); fs.closeSync(f); return ino + ' ' + size; } catch (e) { return NaN; } };
const firstOf = r => (r.urlChain || [])[0] || r.url, samePart = (r, part) => (r.partition || null) === (part || null);

class DownloadManager {
  constructor({ app, settings, notify, aria = null, log = () => {}, headers = () => ({}) }) {
    this.app = app;
    this.aria = aria;                 // Aria2 (src/aria2.js), or null
    this.log = log;
    this.headers = headers;           // (address) => what a request for a file that no page asks for has to carry (requests.js)
    this.ariaLive = new Map();        // id -> { gid, rec } of a download aria2 is doing (rec kept: a private window's list may be gone)
    this.beginning = new Set();       // { id, part, fresh } of downloads aria2 is just being given: their files are not there yet (fresh: Chromium has it still)
    this.names = new Map();           // address -> the name its page gave the file, for one that is asked for again (again)
    this.renews = new Map();          // first address -> the stopped download it is asked again for (askFirst)
    this.dropping = new Set();        // what is being taken out of aria2 and off the disk right now
    this.ariaTimer = null;
    // anything that was running when the browser closed can be resumed
    this.store = makeStore('downloads.json', [], { later: true, fix: list => list.filter(Boolean).map(r => {   // (private downloads are saved as null)
      if (r.state === 'progressing' || r.state === 'paused') r.state = 'interrupted';
      delete r.handing; return r;
    }) });
    this.settings = settings;
    this.notify = notify;             // (rec, event) => void   event: 'start' | 'update' | 'done'
    this.live = new Map();            // id -> { item: Electron's DownloadItem, rec, t, b, v: for its speed }
    this.seq = Date.now();
    this.session = [];                // ids downloaded since the browser opened (the bar's download list)
  }

  list() { return this.store.data; }
  sessionList() { return this.session.map(id => this.get(id)).filter(Boolean); }
  get(id) { return this.store.data.find(r => r.id === id) || null; }

  /* does another download that is running write to this file? */
  running(p, id) {
    const at = [...this.live].map(([k, { item }]) => { try { return [k, item.getSavePath()]; } catch (e) { return [k, '']; } });
    for (const { rec } of this.ariaLive.values()) at.push([rec.id, rec.path]);
    for (const { id: k, part } of this.beginning) at.push([k, part]);
    return at.some(([k, q]) => k !== id && q && q.toLowerCase() === p.toLowerCase());
  }
  /* aria2 writes beside the file: until it is done, a name can be promised without being on disk */
  promised(p, id) { return this.running(p, id) || fs.existsSync(p + '.part'); }
  free(p, id) {
    const dir = path.dirname(p), ext = path.extname(p), base = path.basename(p, ext);
    let n = 0, q = p; while (fs.existsSync(q) || this.promised(q, id)) q = path.join(dir, `${base} (${++n})${ext}`);
    return q;
  }

  /* a file that was there is to be replaced (the save window asked): Chromium writes beside it until it is done, so what has
     the name now is not this download's. Its own was begun with the download, or only now when that is another disk */
  taken({ id, path: p, startTime }) {
    let born; try { born = fs.statSync(p).birthtimeMs; } catch (e) { return false; }
    const start = startTime * 1000, name = p.toLowerCase();
    return born < start - 1500 || (born > start + 5000 && born < Date.now() - 5000) || this.store.data.some(r => r.id !== id && r.path && r.path.toLowerCase() === name && (r.state === 'progressing' || r.end > start));
  }

  // called from session 'will-download'
  handle(item, opts = {}) {
    const chain = item.getURLChain(), total = item.getTotalBytes(), old = this.renews.get(chain[0]);
    if (old && samePart(old, opts.partition)) {
      this.renews.delete(chain[0]); item.cancel(); if (old.state !== 'progressing' || !this.get(old.id)) return null;
      if (total === old.total && (item.getETag() || item.getLastModifiedTime()) === (old.etag || old.lastModified || '')) {
        Object.assign(old, { url: item.getURL(), urlChain: chain, ariaUrl: item.getURL() });
        if (old.engine === 'aria2') this.ariaRestart(old, opts.ses); else this.resumeLater(old, opts.ses, true);
      } else { old.canResume = !total || /html/.test(item.getMimeType()); this.ended(old); }   // (refused, or a page to sign in: later. Another file by now: only from the start)
      return null;
    }
    // one that resumeLater() goes on with: Electron gives it stopped
    const halts = item.getState() === 'interrupted', resumed = halts && this.store.data.find(r => r.state === 'interrupted' && !this.live.has(r.id) && r.path === item.getSavePath());
    if (halts && !resumed) { item.cancel(); return null; }   // (cancelled or removed meanwhile)
    const hint = opts.nameHint || this.names.get(chain[0]) || ''; this.names.delete(chain[0]);
    const rec = resumed || { id: String(++this.seq), added: Date.now(), inOrder: true, ...(hint && { hint }) };   // (inOrder: written from front to back, which 0.25.1 and before did not)
    Object.assign(rec, {
      url: item.getURL(), urlChain: chain, name: (resumed && rec.name) || pickName(item, hint),
      mime: item.getMimeType(), total, received: item.getReceivedBytes(),
      state: 'progressing', paused: false, startTime: item.getStartTime ? item.getStartTime() : Date.now() / 1000
    });
    // from a form: only its page can send that again
    if (opts.posted) Object.assign(rec, { posted: true, page: /^https?:/i.test(opts.referrer) ? opts.referrer : '' });
    // private window: the file is saved, but the list entry is never written to disk and goes with the window
    if (opts.partition && !resumed) Object.defineProperties(rec, { partition: { value: opts.partition }, toJSON: { value: () => null } });
    if (resumed) item.setSavePath(rec.path);
    else {
      const p = path.join(this.folder(), rec.name);
      if (this.settings.data.dlAsk !== false || opts.ask) {
        // the normal Windows save window, opened by Chromium itself (doesn't block the browser)
        item.setSaveDialogOptions({ title: this.T('وين تبي تحفظ الملف؟', 'Where do you want to save the file?'), defaultPath: this.promised(p) ? this.free(p) : p });   // (Windows asks about a file that is there)
      } else {
        item.setSavePath(this.free(p));
      }
      this.store.data.unshift(rec);
    }
    this.session = [rec.id, ...this.session.filter(x => x !== rec.id)];
    this.shorten();
    const now = { item, rec, t: Date.now(), b: rec.received, v: 0 }; this.live.set(rec.id, now);

    let announced = false, lastSave = 0;
    item.on('updated', (e, state) => {
      if (this.live.get(rec.id) !== now) return;     // aria2 took it over
      const sp = item.getSavePath();
      if (sp && sp !== rec.path) {
        rec.path = sp; rec.name = path.basename(sp); if (this.taken(rec)) rec.over = true;
        // remember the folder chosen in the save window for next time
        if (this.settings.data.dlAsk !== false) { this.settings.data.dlDir = path.dirname(sp); this.settings.save(); }
      }
      if (!rec.path) return;             // still waiting in the save window
      if (!rec.born && !rec.over) rec.born = made(sp);
      rec.received = item.getReceivedBytes(); rec.total = item.getTotalBytes(); rec.paused = item.isPaused();
      rec.etag = item.getETag(); rec.lastModified = item.getLastModifiedTime();
      if (state === 'interrupted') { rec.canResume = item.canResume(); if (rec.state !== state) this.ended(rec); return; }   // (it stays Chromium's, and can go on)
      rec.state = 'progressing'; rec.canResume = this.lasts(rec);   // (after the browser ended suddenly)
      const s = now, at = Date.now();
      if (at - s.t >= 700) { const v = (rec.received - s.b) / ((at - s.t) / 1000); s.v = s.v ? s.v * 0.6 + v * 0.4 : v; s.t = at; s.b = rec.received; }
      rec.speed = rec.paused ? 0 : Math.max(0, Math.round(s.v));
      if (!announced) { announced = true; this.notify(rec, 'start'); }
      this.notify(rec, 'update');
      if (at - lastSave > 3000) { lastSave = at; this.store.save(); }
      // (Windows moves Chromium's file there late, over what is there, and Chromium deletes it by name: a finished one would go)
      if (!rec.handing && this.wantsAria(item, rec, opts) && (rec.over || opens(sp))) this.handOff(item, rec, opts);
    });
    item.once('done', (e, state) => {
      if (this.live.get(rec.id) !== now) return;     // Chromium's copy that was stopped: aria2 has it, or it left the list
      this.live.delete(rec.id);
      rec.path = rec.path || item.getSavePath(); if (!rec.path && state === 'cancelled') return this.remove(rec.id);   // closed the save window: nothing was downloaded
      rec.received = item.getReceivedBytes(); rec.total = item.getTotalBytes() || rec.received; rec.canResume = item.canResume();
      this.ended(rec, state);                           // completed | cancelled | interrupted
    });
    if (halts) item.resume();
    return rec;
  }
  /* it ended, or stands still until somebody goes on with it */
  ended(rec, state = 'interrupted') {
    Object.assign(rec, { state, speed: 0, paused: false, end: Date.now() });
    if (state === 'interrupted' && !this.get(rec.id)) this.dropPart(rec);   // (its private window was closed: there is no list to continue it from)
    this.store.save(); this.notify(rec, 'done');
  }

  /* ---------- aria2 ---------- */
  wantsAria(item, rec, opts) {
    if (!this.aria || rec.noAria || rec.posted || !opts.ses || this.settings.data.dlEngine === 'chromium') return false;
    if (item.getState() !== 'progressing' || item.isPaused()) return false;
    const chain = item.getURLChain() || [];
    if (!chain.length || !chain.every(u => /^https?:\/\//i.test(u))) return false;
    const total = item.getTotalBytes();
    if (!total || total < 5 * 1024 * 1024) return false;      // small or unknown size (a stream): Chromium
    if (total - item.getReceivedBytes() < 2 * 1024 * 1024) return false;   // almost done anyway
    return this.aria.available();
  }
  // the way out Chromium takes to this address: '' for straight there, a proxy, or null for one aria2 has no way through
  async wayOut(ses, url) {
    let p = ''; try { p = (await ses.resolveProxy(url)).split(';')[0].trim(); } catch (e) {}
    return !p || /^direct$/i.test(p) ? '' : /^(proxy|http) \S+$/i.test(p) ? 'http://' + p.split(' ')[1] : null;
  }
  ariaOptions(rec, cookie, proxy, part = rec.part) {
    const header = [];
    if (cookie) header.push('Cookie: ' + cookie);
    const from = referer(rec.referrer, rec.ariaUrl || rec.url); if (from) header.push('Referer: ' + from);
    return {
      dir: path.dirname(part), out: path.basename(part), header, 'user-agent': rec.ua || '', ...(proxy ? { 'all-proxy': proxy } : {}),
      split: '16', 'max-connection-per-server': '16', 'min-split-size': '1M',
      // big ones: every part right after the last one that was begun, so no connection runs out of work early (measured on
      // seven networks: up to 39% less time, where the line leaves room for it). Each is asked for up to the end of the file,
      // 45 times the file in all. Google counts that, and gives nothing more for a day: there each is asked for by its length
      ...(Math.max(rec.total, rec.received) >= 256 << 20 ? { 'min-split-size': '4M', 'stream-piece-selector': 'inorder',
        ...(/^https?:\/\/[^/]+\.google\w*\.com\//.test(rec.ariaUrl) ? { 'piece-length': '4M', 'enable-http-pipelining': 'true', 'use-head': String(asksSize(rec)) } : {}) } : {}),
      'allow-piece-length-change': 'true', 'allow-overwrite': 'true', 'auto-file-renaming': 'false', 'max-tries': '5', 'retry-wait': '2',
      'connect-timeout': '15', timeout: '30', 'max-file-not-found': '2'
    };
  }
  async cookieFor(ses, url) {
    try { const l = await ses.cookies.get({ url }); return l.map(c => c.name + '=' + c.value).join('; '); } catch (e) { return ''; }
  }
  // Chromium keeps the download (paused) until aria2 proves it gets the same file
  async handOff(item, rec, opts) {
    rec.handing = true;
    const own = { id: rec.id, part: '', fresh: true }; this.beginning.add(own);
    const chain = item.getURLChain(), uri = chain[chain.length - 1] || item.getURL(), total = item.getTotalBytes();
    const back = (why, once) => {   // aria2 can't: Chromium carries on (once: the address gives the file only once)
      this.log('download stays in Chromium:', why);
      Object.assign(rec, { noAria: true, handing: false, once });
      try { if (item.getState() === 'progressing' && item.isPaused()) item.resume(); } catch (e) {}
    };
    let gid = null;
    try {
      item.pause();
      const proxy = await this.wayOut(opts.ses, uri); if (proxy === null) return back('a proxy aria2 has no way through');
      await this.aria.start();
      own.part = this.free(rec.path + '.part', rec.id);
      Object.assign(rec, { ariaUrl: uri, referrer: opts.referrer || '', ua: opts.ses.getUserAgent() });
      // the save window was open for a while: what came is not fetched twice
      let had = 0; if (item.getReceivedBytes() > 2 << 20 && !rec.over) try { await copy(rec.path, own.part); had = fs.statSync(own.part).size; } catch (e) {}
      const add = async () => { gid = await this.aria.call('addUri', [uri], { ...this.ariaOptions(rec, await this.cookieFor(opts.ses, uri), proxy, own.part), ...(had ? AS_IT_IS : {}) }); }; await add();
      for (let i = 0; i < 60; i++) {   // up to 15 s for the first bytes
        await new Promise(r => setTimeout(r, 250));
        const s = await this.aria.call('tellStatus', gid, ['status', 'totalLength', 'completedLength', 'errorCode', 'errorMessage']);
        if (item.getState() !== 'progressing') { await this.ariaDrop(gid, own); return back('the Chromium download ended meanwhile'); }
        if (sizeRefused(rec, s)) { await add(); continue; }
        if (s.status === 'error' || s.status === 'removed') { await this.ariaDrop(gid, own); return back('aria2: ' + (s.errorMessage || s.status), REFUSED(s.errorCode, s.errorMessage)); }
        if (+s.totalLength && +s.totalLength !== total) { await this.ariaDrop(gid, own); return back(`a different file (${s.totalLength} != ${total})`, true); }
        if (+s.completedLength > had || s.status === 'complete') {
          // it works: Chromium's copy goes, aria2 goes on
          Object.assign(rec, { engine: 'aria2', handing: false, canResume: true, part: own.part });
          this.live.delete(rec.id);
          this.ariaLive.set(rec.id, { gid, rec, ses: opts.ses, leaving: Date.now() + 10000, ino: !rec.over && opens(rec.path) });
          try { item.cancel(); } catch (e) {}
          this.store.save();
          this.ariaWatch();
          return;
        }
      }
      await this.ariaDrop(gid, own); back('no data from aria2 in 15 s');
    } catch (e) {
      await this.ariaDrop(gid, own);
      back(e.message);
    } finally { this.beginning.delete(own); this.ariaRest(); }
  }
  ariaDrop(gid, rec) { const p = this.dropNow(gid, rec); this.dropping.add(p); return p.finally(() => this.dropping.delete(p)); }
  async dropNow(gid, rec) {
    if (gid) {
      try { await this.aria.call('forceRemove', gid); } catch (e) {}
      await new Promise(r => setTimeout(r, 300));
      try { await this.aria.call('removeDownloadResult', gid); } catch (e) {}
    }
    if (rec.part) for (const f of [rec.part, rec.part + '.aria2']) { try { fs.unlinkSync(f); } catch (e) {} }
  }
  // continue an aria2 download (after a restart or a broken connection): its .aria2 file says what is left
  async ariaRestart(rec, ses, wait = 0) {
    Object.assign(rec, { state: 'progressing', paused: false, error: '', torn: rec.torn || UNWRITTEN(0, rec.error) });
    const own = { id: rec.id, part: rec.part, rec }, stopped = () => rec.state !== 'progressing' || !this.get(rec.id); this.beginning.add(own);
    try {
      if (wait) await new Promise(r => { own.now = r; setTimeout(r, wait); });
      const proxy = await this.wayOut(ses, rec.ariaUrl || rec.url); if (stopped()) return this.dropPart(rec);
      if (proxy === null) throw new Error('proxy');   // (begun without it: what is there stays, and the list says that only "Retry" gets it through this proxy, from the start)
      await this.aria.start();
      const cookie = await this.cookieFor(ses, rec.ariaUrl || rec.url); if (stopped()) return this.dropPart(rec);
      try { if (!fs.statSync(own.part + '.aria2').size) rec.torn = true; } catch (e) {}
      if (rec.torn || !rec.part) { this.dropPart(rec); rec.part = own.part = this.free(rec.path + '.part', rec.id); }   // (another one can have that name by now)
      const gid = await this.aria.call('addUri', [rec.ariaUrl || rec.url], { ...this.ariaOptions(rec, cookie, proxy), ...AS_IT_IS });
      if (stopped()) return void await this.ariaDrop(gid, own);
      this.ariaLive.set(rec.id, { gid, rec, ses }); rec.torn = false;
      if (rec.paused) await this.ariaAction(rec, 'pause');   // (asked for meanwhile)
      this.notify(rec, 'update');
      this.ariaWatch();
    } catch (e) { if (!stopped()) { rec.error = e.message; this.ended(rec); } } finally { this.beginning.delete(own); this.ariaRest(); }
  }
  ariaWatch() {
    if (this.ariaTimer) return;
    let lastSave = 0;
    this.ariaTimer = setInterval(async () => {
      if (this.ariaBusy) return;
      if (!this.ariaLive.size) { clearInterval(this.ariaTimer); this.ariaTimer = null; this.ariaRest(); return; }
      this.ariaBusy = true;
      try {
        for (const [id, x] of [...this.ariaLive]) {
          const { gid, rec, leaving, ino } = x; let s;
          try { s = await this.aria.call('tellStatus', gid, ['status', 'totalLength', 'completedLength', 'downloadSpeed', 'errorCode', 'errorMessage']); }
          catch (e) {   // aria2 is gone (crashed or killed): what it had stays and can be continued
            if (!this.aria.running() || /not found/i.test(e.message)) { this.ariaLive.delete(id); this.ended(rec); }   // (or another one already: that does not know it)
            continue;
          }
          if (!this.ariaLive.has(id)) continue;   // cancelled while aria2 was answering
          // what came is a page that says why there is no file. Come whole it stands in the place of the file: that ends it
          if (+s.totalLength && s.totalLength * 10 < Math.max(rec.total, rec.received)) {
            s.errorMessage = 'not the file'; if (s.status === 'complete') { s.status = 'error'; this.dropPart(rec); rec.received = 0; rec.got = rec.tries = rec.total; }
          } else { rec.total = +s.totalLength || rec.total; rec.received = +s.completedLength || rec.received; }   // (0: it ended before it had read what is there)
          rec.paused = s.status === 'paused'; rec.speed = rec.paused ? 0 : +s.downloadSpeed;
          if (s.status === 'complete') {
            // Chromium deletes its own copy by name, a moment after it was stopped: the file gets the name after that (over: the copy is beside it)
            const used = this.running(rec.path, id) || (!rec.over && fs.existsSync(rec.path)); if (used && leaving > Date.now()) continue;
            if (used) { if (opens(rec.path) === ino) fs.rm(rec.path, () => {}); rec.path = this.free(rec.path, id); rec.name = path.basename(rec.path); }
            let state = 'completed';
            try { fs.renameSync(rec.part, rec.path); }
            catch (e) {   // (another program reads it for a moment, an antivirus: tried again for a minute)
              x.until = x.until || Date.now() + 60000; if (e.code !== 'ENOENT' && Date.now() < x.until) continue;
              if (e.code !== 'ENOENT' && rec.over) { rec.over = false; continue; }   // (what it was to replace is in use: beside it then)
              state = 'interrupted'; rec.error = e.message;
            }
            this.ariaLive.delete(id);
            try { fs.unlinkSync(rec.part + '.aria2'); } catch (e) {}
            try { await this.aria.call('removeDownloadResult', gid); } catch (e) {}
            this.ended(rec, state);
          } else if (s.status === 'error' || s.status === 'removed') {
            this.ariaLive.delete(id);
            const why = s.errorMessage || '', first = firstOf(rec);
            if (s.status === 'removed') { /* asked for */ }
            else if (sizeRefused(rec, s)) this.ariaRestart(rec, x.ses);
            else if (REFUSED(s.errorCode, why) && first !== rec.ariaUrl && rec.asked !== rec.received && this.get(id)) { rec.asked = rec.received; this.askFirst(rec, x.ses); }   // (once, unless more of it came since)
            // the network was gone, or the site wants to see the cookies of now: from its place, for two minutes or as long as more of it comes
            else if (this.get(id) && !UNWRITTEN(s.errorCode, why) && (rec.tries = rec.received > (rec.got ?? -1) ? 0 : rec.tries + 1) < (REFUSED(s.errorCode, why) ? 1 : 7)) { rec.got = Math.max(rec.got ?? 0, rec.received); this.ariaRestart(rec, x.ses, 1000 << rec.tries); }
            else {
              Object.assign(rec, { canResume: true, error: why, torn: UNWRITTEN(s.errorCode, why) });
              if (rec.torn) { this.dropPart(rec); rec.received = 0; }   // (at once: the list may not fit on that disk either)
              this.ended(rec);
            }
            try { await this.aria.call('removeDownloadResult', gid); } catch (e) {}
          } else this.notify(rec, 'update');
        }
        if (Date.now() - lastSave > 3000) { lastSave = Date.now(); this.store.save(); }
      } finally { this.ariaBusy = false; }
      if (this.ariaIdle()) { clearInterval(this.ariaTimer); this.ariaTimer = null; this.store.save(); this.ariaRest(); }
    }, 700);
  }
  async ariaAction(rec, cmd, ses) {
    const gid = (this.ariaLive.get(rec.id) || {}).gid, begins = [...this.beginning].find(x => x.id === rec.id);
    switch (cmd) {
      case 'pause': if (!gid) rec.paused = !!begins; else { try { await this.aria.call('forcePause', gid); rec.paused = true; rec.speed = 0; } catch (e) {} } break;
      case 'resume':
        if (gid) { clearTimeout(this.resting); try { await this.aria.call('unpause', gid); rec.paused = false; this.ariaWatch(); } catch (e) { this.ariaRest(); } }
        else if (begins) rec.paused = false;
        else if (rec.state === 'interrupted' || rec.paused) { rec.asked = rec.got = -1; rec.whole = false; await this.ariaRestart(rec, ses); }
        break;
      case 'cancel': case 'remove':
        if (gid) { this.ariaLive.delete(rec.id); await this.ariaDrop(gid, rec); }
        if (rec.state !== 'completed') this.dropPart(rec);
        if (cmd === 'cancel') { if (rec.state !== 'completed') Object.assign(rec, { state: 'cancelled', speed: 0, paused: false, end: Date.now() }); }
        else this.remove(rec.id);
        break;
      case 'retry': if (!gid) this.again(rec, ses); break;
    }
    if (begins && begins.now && cmd !== 'pause') begins.now();   // (it waits no longer for its next turn)
    this.store.save();
    this.notify(rec, 'refresh');
    return true;
  }
  /* nothing to download any more, or all of it paused: aria2 ends a little later, and is started again when it is
     needed (a paused download goes on from its .aria2 file, as after a restart) */
  ariaIdle() { return [...this.ariaLive.values()].every(x => x.rec.paused); }
  ariaRest() {
    clearTimeout(this.resting);
    this.resting = setTimeout(() => { if (this.ariaIdle() && !this.beginning.size && this.ariaRunning()) { this.ariaLive.clear(); this.aria.shutdown(); } }, 45000);
  }
  ariaRunning() { return !!(this.aria && this.aria.running()); }
  async stopAll() {
    if (this.aria) await this.aria.shutdown();
    for (const x of this.beginning) if (x.fresh) this.ariaDrop(null, x);
    await Promise.all(this.dropping);
    for (const { rec } of this.ariaLive.values()) if (rec.partition && !(rec.total && rec.received >= rec.total)) this.dropPart(rec);   // (a private window's: no list is kept to continue it from)
  }

  folder() {
    const d = this.settings.data.dlDir;
    try { if (d && fs.statSync(d).isDirectory()) return d; } catch (e) {}
    return this.app.getPath('downloads');
  }

  action(id, cmd, ses) {
    const rec = this.get(id); if (!rec) return false;
    if (rec.engine === 'aria2' && this.aria) { this.ariaAction(rec, cmd, ses); return true; }
    const { item } = this.live.get(id) || {};
    switch (cmd) {
      case 'pause': if (item && !item.isPaused()) item.pause(); break;
      case 'resume':
        if (item) { if (item.canResume()) item.resume(); }
        else if (rec.state === 'interrupted') this.resumeLater(rec, ses);
        break;
      case 'cancel': if (item) item.cancel(); else if (rec.state !== 'completed') { this.dropPart(rec); rec.state = 'cancelled'; } break;
      case 'retry': if (rec.state !== 'progressing') this.again(rec, ses); break;
      case 'remove': if (rec.state !== 'completed') this.dropPart(rec); this.remove(id); break;
    }
    this.store.save();
    return true;
  }
  /* the address a link led to can have ended by now: is it still good? */
  async good(rec, ses, from = 0) {
    try { const r = await ses.fetch(rec.url, { credentials: 'include', headers: { Range: `bytes=${from}-` }, signal: AbortSignal.timeout(15000) }); r.body.cancel(); return !REFUSED(0, 'status=' + r.status); } catch (e) { return true; }
  }
  ask(url, ses) { ses.downloadURL(url, { headers: this.headers(url) }); }
  /* from the start */
  async again(rec, ses) {
    this.dropPart(rec); this.remove(rec.id); const url = firstOf(rec) === rec.url || await this.good(rec, ses) ? rec.url : firstOf(rec);
    if (rec.hint) this.names.set(url, rec.hint); this.ask(url, ses);
  }
  /* it is not: the link itself leads to one that works (handle() goes on from there) */
  askFirst(rec, ses) { rec.state = 'progressing'; rec.whole = false; this.renews.set(firstOf(rec), rec); this.ask(firstOf(rec), ses); }
  // continue a download of Chromium's that stopped before the browser was closed (renewed: its address is a new one)
  async resumeLater(rec, ses, renewed) {
    if (rec.inOrder && rec.part && fs.existsSync(rec.part)) try {
      if (fs.existsSync(rec.path)) { rec.path = this.free(rec.path, rec.id); rec.name = path.basename(rec.path); }
      fs.renameSync(rec.part, rec.path); rec.part = ''; rec.born = made(rec.path);
    } catch (e) { return this.ended(rec); }   // (another program holds it: it stays as it is)
    const offset = this.half(rec);
    if (!rec.inOrder || !rec.total || !offset || !rec.urlChain || !rec.urlChain.length) return this.again(rec, ses);
    // (looked at first: Chromium deletes what is there when it is refused)
    if (!renewed && firstOf(rec) !== rec.url) {
      rec.state = 'progressing'; const good = await this.good(rec, ses, offset); if (rec.state !== 'progressing' || !this.get(rec.id)) return;
      if (!good) return this.askFirst(rec, ses);
    }
    rec.state = 'interrupted';
    ses.createInterruptedDownload({
      path: rec.path, urlChain: rec.urlChain, mimeType: rec.mime || '', offset, length: rec.total,
      lastModified: rec.lastModified || '', eTag: rec.etag || '', startTime: rec.startTime || 0
    });
  }
  /* how much of it is there, under the file's own name (0: nothing, or the file is another one's: made at another time, or
     the newest's with that name) */
  half(rec) {
    let at = null; if (!rec.over) try { at = fs.statSync(rec.path); } catch (e) {} if (!at || !at.size || (rec.born && Math.abs(at.birthtimeMs - rec.born) > 2000)) return 0;
    const { size } = at;
    const name = rec.path.toLowerCase(), other = this.store.data.some(r => +r.id > +rec.id && r.path && r.path.toLowerCase() === name && r.state !== 'cancelled');
    return (rec.total && size >= rec.total) || other || this.running(rec.path, rec.id) ? 0 : size;
  }
  /* can Chromium go on with it after a restart? That takes an address, the length, and what shows that it is the same file still */
  lasts(r) { return !r.over && !r.posted && !r.once && r.total > 0 && !!(r.etag || r.lastModified) && /^https?:/i.test(r.url); }
  /* what would be lost if the browser closed now: that, and all of a private window */
  loses() { return [...this.live.values(), ...this.ariaLive.values(), ...this.beginning].map(x => x.rec).filter(r => r && r.path && r.state === 'progressing' && (r.partition || (r.engine !== 'aria2' && !this.lasts(r)))); }
  /* the browser closes, and Chromium deletes its unfinished files: what can go on later stays beside them, under a second name */
  keepHalves() {
    for (const [id, { item, rec }] of this.live) {
      let part = '', received = 0;
      if (rec.path && !rec.partition && this.lasts(rec) && opens(rec.path)) try {
        part = this.free(rec.path + '.part');   // (not the one aria2 is just being given: that one goes)
        if (rec.state === 'interrupted') fs.renameSync(rec.path, part);
        else { item.pause(); try { fs.linkSync(rec.path, part); } catch (e) { fs.copyFileSync(rec.path, part); } }   // (FAT has no second names)
        received = fs.statSync(part).size;
      } catch (e) { part = ''; }
      this.live.delete(id); if (!part) item.cancel();
      Object.assign(rec, { state: 'interrupted', part, received, born: part ? made(part) : 0 }); this.store.save();
    }
  }

  /* a file made by the built-in media downloader: listed like any finished download */
  addFile({ name, path: p, url, partition }) {
    let size = 0; try { size = fs.statSync(p).size; } catch (e) {}
    const rec = { id: String(++this.seq), added: Date.now(), url: url || '', urlChain: [], name, path: p, mime: '', total: size, received: size, state: 'completed', paused: false, media: true, end: Date.now() };
    if (partition) Object.defineProperties(rec, { partition: { value: partition }, toJSON: { value: () => null } });
    this.store.data.unshift(rec);
    this.session = [rec.id, ...this.session];
    this.shorten(); this.store.save();
    return rec;
  }
  forgetPartition(part) {
    const gone = new Set(this.store.data.filter(r => r.partition === part).map(r => r.id));
    if (!gone.size) return;
    for (const r of this.store.data) if (gone.has(r.id) && r.engine === 'aria2' && (r.paused || !this.ariaLive.has(r.id)) && this.going(r)) this.ariaAction(r, 'cancel');   // (nothing can continue one that is paused or waits for the network now)
    this.keep(r => !gone.has(r.id));
    this.session = this.session.filter(id => !gone.has(id));
  }
  remove(id) { const i = this.store.data.findIndex(r => r.id === id); if (i >= 0) this.store.data.splice(i, 1); this.store.save(); }
  going(r) { return this.ariaLive.has(r.id) || r.state === 'progressing'; }
  clear(mine = () => true) { this.keep(r => this.going(r) || !mine(r)); this.store.save(); }
  shorten() { if (this.store.data.length > 300) this.keep((r, i) => i < 300); }
  /* what leaves the list half way leaves no part behind: nothing can continue it any more */
  keep(which) {
    const out = this.store.data.filter((r, i) => !which(r, i)); if (!out.length) return;
    this.store.data = this.store.data.filter(which);
    for (const r of out) if (r.state !== 'completed' && !this.going(r)) this.dropPart(r);
  }
  /* what is there of a download. A cancelled one can have had the same file as a later one that goes on */
  dropPart(r) {
    const { item } = this.live.get(r.id) || {}; if (item) { this.live.delete(r.id); item.cancel(); return; }   // (Chromium takes it away)
    // (after a crash Chromium's half has the file's own name. A list of 0.25.1 does not say when it was made)
    if (!r.part) { if (!/^c/.test(r.state) && r.received && (r.born || !this.taken(r)) && this.half(r) >= r.received) try { fs.unlinkSync(r.path); } catch (e) {} return; }
    const part = r.part, name = part.toLowerCase(); r.part = '';   // (from now on nothing there is this one's)
    const others = [...this.store.data, ...[...this.ariaLive.values()].map(x => x.rec), ...this.beginning];
    if (others.some(x => x.id !== r.id && x.part && x.part.toLowerCase() === name && x.state !== 'completed' && x.state !== 'cancelled')) return;
    for (const f of [part, part + '.aria2']) try { fs.unlinkSync(f); } catch (e) { if (f === part && e.code !== 'ENOENT') r.part = part; }   // (held by another program: later)
  }
  T(ar, en) { return this.settings.data.lang === 'en' ? en : ar; }
}

module.exports = { DownloadManager };
