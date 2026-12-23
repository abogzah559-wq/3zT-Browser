'use strict';
/*
 * Built-in download manager:
 *  - asks where to save every file (Windows "Save as" window, starts in the last folder used)
 *  - big files (5 MB and more) go to aria2 (src/aria2.js): up to 16 connections per file. Chromium starts every
 *    download and is only stopped once aria2 is really receiving the file, so a link aria2 can't fetch (a form
 *    sent with POST, a one-time link, a site that refuses it) simply carries on in Chromium, nothing lost.
 *    Smaller files, and the fallback: Chromium (parallel downloading, switched on in main.js)
 *  - pause / resume / cancel / retry, resume after a restart, speed and time left
 *  - a list that survives restarts (downloads.json)
 */
const fs = require('fs');
const path = require('path');
const { makeStore } = require('./store');

/* aria2 stopped because the disk was full or refused: its notes then count parts that never got there, so what it has is
   not gone on with (such a file would end "complete", with holes in it). Its numbers: 9 no room, 17 could not write */
const UNWRITTEN = (code, text) => /^(9|17)$/.test(code) || /disk cache flush|write into the file|disk space/i.test(text);

class DownloadManager {
  constructor({ app, settings, notify, aria = null, log = () => {}, headers = () => ({}) }) {
    this.app = app;
    this.aria = aria;                 // Aria2 (src/aria2.js), or null
    this.log = log;
    this.headers = headers;           // (address) => what a request for a file that no page asks for has to carry (requests.js)
    this.ariaLive = new Map();        // id -> { gid, rec } of a download aria2 is doing (rec kept: a private window's list may be gone)
    this.beginning = new Set();       // { id, part } of downloads aria2 is just being given: their files are not there yet
    this.dropping = new Set();        // what is being taken out of aria2 and off the disk right now
    this.ariaTimer = null;
    // anything that was running when the browser closed can be resumed
    this.store = makeStore('downloads.json', [], { later: true, fix: list => list.filter(Boolean).map(r => {   // (private downloads are saved as null)
      if (r.state === 'progressing' || r.state === 'paused') r.state = 'interrupted';
      delete r.handing; return r;
    }) });
    this.settings = settings;
    this.notify = notify;             // (rec, event) => void   event: 'start' | 'update' | 'done'
    this.live = new Map();            // id -> Electron DownloadItem
    this.speed = new Map();           // id -> { t, b, v }
    this.seq = Date.now();
    this.session = [];                // ids downloaded since the browser opened (the bar's download list)
  }

  list() { return this.store.data; }
  sessionList() { return this.session.map(id => this.get(id)).filter(Boolean); }
  get(id) { return this.store.data.find(r => r.id === id) || null; }
  activeCount() {
    return [...this.live.values()].filter(i => i.getState() === 'progressing').length
      + [...this.ariaLive.values()].filter(x => !x.rec.paused).length;
  }

  /* does another download that is running write to this file? */
  running(p, id) {
    const at = [...this.live].map(([k, item]) => { try { return [k, item.getSavePath()]; } catch (e) { return [k, '']; } });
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

  // called from session 'will-download'
  handle(item, opts = {}) {
    const resumed = opts.resumeId && this.get(opts.resumeId);
    const rec = resumed || { id: String(++this.seq), added: Date.now() };
    Object.assign(rec, {
      url: item.getURL(), urlChain: item.getURLChain(), name: (resumed && rec.name) || pickName(item, opts.nameHint),
      mime: item.getMimeType(), total: item.getTotalBytes(), received: item.getReceivedBytes(),
      state: 'progressing', paused: false, startTime: item.getStartTime ? item.getStartTime() : Date.now() / 1000
    });
    // private window: the file is saved, but the list entry is never written to disk and goes with the window
    if (opts.partition && !resumed) Object.defineProperties(rec, { partition: { value: opts.partition }, toJSON: { value: () => null } });
    if (resumed && resumed.path) item.setSavePath(resumed.path);
    else {
      const p = path.join(this.folder(), rec.name);
      if ((this.settings.data.dlAsk !== false || opts.ask) && !opts.silent) {
        // the normal Windows save window, opened by Chromium itself (doesn't block the browser)
        item.setSaveDialogOptions({ title: this.T('وين تبي تحفظ الملف؟', 'Where do you want to save the file?'), defaultPath: this.promised(p) ? this.free(p) : p });   // (Windows asks about a file that is there)
      } else {
        item.setSavePath(this.free(p));
      }
    }
    if (!resumed) this.store.data.unshift(rec);
    this.session = [rec.id, ...this.session.filter(x => x !== rec.id)];
    this.shorten();
    this.live.set(rec.id, item);
    this.speed.set(rec.id, { t: Date.now(), b: rec.received, v: 0 });

    let announced = false, lastSave = 0;
    item.on('updated', (e, state) => {
      if (rec.engine === 'aria2') return;     // aria2 took it over
      const sp = item.getSavePath();
      if (sp && sp !== rec.path) {
        rec.path = sp; rec.name = path.basename(sp);
        // remember the folder chosen in the save window for next time
        if (this.settings.data.dlAsk !== false) { this.settings.data.dlDir = path.dirname(sp); this.settings.save(); }
      }
      if (!rec.path) return;             // still waiting in the save window
      rec.received = item.getReceivedBytes(); rec.total = item.getTotalBytes();
      rec.paused = item.isPaused(); rec.state = state === 'interrupted' ? 'interrupted' : 'progressing';
      rec.canResume = item.canResume();
      rec.etag = item.getETag(); rec.lastModified = item.getLastModifiedTime();
      const s = this.speed.get(rec.id), now = Date.now();
      if (s && now - s.t >= 700) { const v = (rec.received - s.b) / ((now - s.t) / 1000); s.v = s.v ? s.v * 0.6 + v * 0.4 : v; s.t = now; s.b = rec.received; }
      rec.speed = rec.paused ? 0 : Math.max(0, Math.round((s && s.v) || 0));
      if (!announced) { announced = true; this.notify(rec, 'start'); }
      this.notify(rec, 'update');
      if (now - lastSave > 3000) { lastSave = now; this.store.save(); }
      if (!rec.handing && this.wantsAria(item, rec, opts)) this.handOff(item, rec, opts);
    });
    item.once('done', (e, state) => {
      if (rec.engine === 'aria2') return;     // the Chromium copy that was stopped after the hand-over
      this.live.delete(rec.id); this.speed.delete(rec.id);
      rec.received = item.getReceivedBytes(); rec.total = item.getTotalBytes() || rec.received;
      rec.speed = 0; rec.paused = false; rec.end = Date.now();
      rec.state = state;                                  // completed | cancelled | interrupted
      if (!rec.path) { this.remove(rec.id); return; }      // closed the save window: nothing was downloaded
      if (state === 'interrupted') { rec.canResume = item.canResume(); rec.etag = item.getETag(); rec.lastModified = item.getLastModifiedTime(); }
      this.store.save();
      this.notify(rec, 'done');
    });
    return rec;
  }

  /* ---------- aria2 ---------- */
  wantsAria(item, rec, opts) {
    if (!this.aria || rec.noAria || opts.posted || !opts.ses || this.settings.data.dlEngine === 'chromium') return false;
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
  ariaOptions(rec, cookie, proxy) {
    const header = [];
    if (cookie) header.push('Cookie: ' + cookie);
    if (rec.referrer) header.push('Referer: ' + rec.referrer);
    return {
      dir: path.dirname(rec.part), out: path.basename(rec.part), header, 'user-agent': rec.ua || '', ...(proxy ? { 'all-proxy': proxy } : {}),
      split: '16', 'max-connection-per-server': '16', 'min-split-size': '1M',
      // big ones: every part right after the last one that was begun, so no connection runs out of work early (measured on
      // seven networks: up to 39% less time, where the line leaves room for it)
      ...(rec.total >= 256 << 20 ? { 'min-split-size': '4M', 'stream-piece-selector': 'inorder' } : {}),
      'allow-overwrite': 'true', 'auto-file-renaming': 'false', 'max-tries': '5', 'retry-wait': '2',
      'connect-timeout': '15', timeout: '30', 'max-file-not-found': '2'
    };
  }
  async cookieFor(ses, url) {
    try { const l = await ses.cookies.get({ url }); return l.map(c => c.name + '=' + c.value).join('; '); } catch (e) { return ''; }
  }
  // Chromium keeps the download (paused) until aria2 proves it gets the same file
  async handOff(item, rec, opts) {
    rec.handing = true;
    const own = { id: rec.id, part: '' }; this.beginning.add(own);
    const chain = item.getURLChain(), uri = chain[chain.length - 1] || item.getURL(), total = item.getTotalBytes();
    const back = why => {   // aria2 can't: Chromium carries on
      this.log('download stays in Chromium:', why);
      rec.noAria = true; rec.handing = false;
      try { if (item.getState() === 'progressing' && item.isPaused()) item.resume(); } catch (e) {}
    };
    let gid = null;
    try {
      item.pause();
      const proxy = await this.wayOut(opts.ses, uri); if (proxy === null) return back('a proxy aria2 has no way through');
      await this.aria.start();
      own.part = this.free(rec.path + '.part', rec.id);
      Object.assign(rec, { part: own.part, ariaUrl: uri, referrer: /^https?:/i.test(opts.referrer || '') ? opts.referrer : '', ua: opts.ses.getUserAgent() });
      gid = await this.aria.call('addUri', [uri], this.ariaOptions(rec, await this.cookieFor(opts.ses, uri), proxy));
      for (let i = 0; i < 60; i++) {   // up to 15 s for the first bytes
        await new Promise(r => setTimeout(r, 250));
        const s = await this.aria.call('tellStatus', gid, ['status', 'totalLength', 'completedLength', 'errorMessage']);
        if (item.getState() !== 'progressing') { await this.ariaDrop(gid, rec); return back('the Chromium download ended meanwhile'); }
        if (s.status === 'error' || s.status === 'removed') { await this.ariaDrop(gid, rec); return back('aria2: ' + (s.errorMessage || s.status)); }
        if (+s.totalLength && +s.totalLength !== total) { await this.ariaDrop(gid, rec); return back(`a different file (${s.totalLength} != ${total})`); }
        if (+s.completedLength > 0 || s.status === 'complete') {
          // it works: Chromium's copy goes, aria2 goes on
          rec.engine = 'aria2'; rec.handing = false; rec.canResume = true;
          this.live.delete(rec.id); this.speed.delete(rec.id);
          this.ariaLive.set(rec.id, { gid, rec, leaving: Date.now() + 10000 });
          try { item.cancel(); } catch (e) {}
          this.store.save();
          this.ariaWatch();
          return;
        }
      }
      await this.ariaDrop(gid, rec); back('no data from aria2 in 15 s');
    } catch (e) {
      if (gid) await this.ariaDrop(gid, rec);
      back(e.message);
    } finally { this.beginning.delete(own); this.ariaRest(); }
  }
  ariaDrop(gid, rec) { const p = this.dropNow(gid, rec); this.dropping.add(p); return p.finally(() => this.dropping.delete(p)); }
  async dropNow(gid, rec) {
    try { await this.aria.call('forceRemove', gid); } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
    try { await this.aria.call('removeDownloadResult', gid); } catch (e) {}
    if (rec && rec.part) for (const f of [rec.part, rec.part + '.aria2']) { try { fs.unlinkSync(f); } catch (e) {} }
  }
  // continue an aria2 download (paused by a restart or a broken connection): its .aria2 file says what is left
  async ariaRestart(rec, ses) {
    Object.assign(rec, { state: 'progressing', paused: false, error: '', torn: rec.torn || UNWRITTEN(0, rec.error) });
    const own = { id: rec.id, part: rec.part }, stopped = () => rec.state !== 'progressing' || !this.get(rec.id); this.beginning.add(own);
    try {
      const proxy = await this.wayOut(ses, rec.ariaUrl || rec.url); if (stopped()) return this.dropPart(rec);
      if (proxy === null) throw new Error('proxy');   // (begun without it: what is there stays, and the list says that only "Retry" gets it through this proxy, from the start)
      await this.aria.start();
      const cookie = await this.cookieFor(ses, rec.ariaUrl || rec.url); if (stopped()) return this.dropPart(rec);
      try { if (!fs.statSync(own.part + '.aria2').size) rec.torn = true; } catch (e) {}
      if (rec.torn || !rec.part) { this.dropPart(rec); rec.part = own.part = this.free(rec.path + '.part', rec.id); }   // (another one can have that name by now)
      const gid = await this.aria.call('addUri', [rec.ariaUrl || rec.url], { ...this.ariaOptions(rec, cookie, proxy), 'allow-overwrite': 'false', continue: 'true' });
      if (stopped()) return void await this.ariaDrop(gid, own);
      this.ariaLive.set(rec.id, { gid, rec }); rec.torn = false;
      this.notify(rec, 'update');
      this.ariaWatch();
    } catch (e) { if (!stopped()) { rec.state = 'interrupted'; rec.error = e.message; this.notify(rec, 'done'); } } finally { this.beginning.delete(own); this.ariaRest(); }
  }
  ariaWatch() {
    if (this.ariaTimer) return;
    let lastSave = 0;
    this.ariaTimer = setInterval(async () => {
      if (this.ariaBusy) return;
      if (!this.ariaLive.size) { clearInterval(this.ariaTimer); this.ariaTimer = null; this.ariaRest(); return; }
      this.ariaBusy = true;
      try {
        for (const [id, { gid, rec, leaving }] of [...this.ariaLive]) {
          let s;
          try { s = await this.aria.call('tellStatus', gid, ['status', 'totalLength', 'completedLength', 'downloadSpeed', 'errorCode', 'errorMessage']); }
          catch (e) {   // aria2 is gone (crashed or killed): what it had stays on disk and can be continued
            if (!this.aria.running()) { this.ariaLive.delete(id); Object.assign(rec, { state: 'interrupted', speed: 0, paused: false, end: Date.now() }); this.lost(rec); this.notify(rec, 'done'); }
            continue;
          }
          if (!this.ariaLive.has(id)) continue;   // cancelled while aria2 was answering
          rec.total = +s.totalLength || rec.total; rec.received = +s.completedLength;
          rec.paused = s.status === 'paused'; rec.speed = rec.paused ? 0 : +s.downloadSpeed;
          if (s.status === 'complete') {
            // Chromium deletes its own copy by name, a moment after it was stopped: the file gets the name after that
            if (leaving > Date.now() && fs.existsSync(rec.path)) continue;
            this.ariaLive.delete(id);
            if (fs.existsSync(rec.path) || this.running(rec.path, id)) { rec.path = this.free(rec.path, id); rec.name = path.basename(rec.path); }
            try { fs.renameSync(rec.part, rec.path); rec.state = 'completed'; }
            catch (e) { rec.state = 'interrupted'; rec.error = e.message; }
            try { fs.unlinkSync(rec.part + '.aria2'); } catch (e) {}
            try { await this.aria.call('removeDownloadResult', gid); } catch (e) {}
            Object.assign(rec, { speed: 0, paused: false, end: Date.now() });
            this.store.save(); this.notify(rec, 'done');
          } else if (s.status === 'error' || s.status === 'removed') {
            this.ariaLive.delete(id);
            if (s.status === 'error') { Object.assign(rec, { state: 'interrupted', canResume: true, error: s.errorMessage || '', torn: UNWRITTEN(s.errorCode, s.errorMessage), speed: 0, paused: false, end: Date.now() }); if (rec.torn) this.dropPart(rec); this.lost(rec); this.store.save(); this.notify(rec, 'done'); }   // (torn: at once, the list may not fit on that disk either)
            try { await this.aria.call('removeDownloadResult', gid); } catch (e) {}
          } else this.notify(rec, 'update');
        }
        if (Date.now() - lastSave > 3000) { lastSave = Date.now(); this.store.save(); }
      } finally { this.ariaBusy = false; }
      if (this.ariaIdle()) { clearInterval(this.ariaTimer); this.ariaTimer = null; this.store.save(); this.ariaRest(); }
    }, 700);
  }
  async ariaAction(rec, cmd, ses) {
    const gid = (this.ariaLive.get(rec.id) || {}).gid;
    switch (cmd) {
      case 'pause': if (gid) { try { await this.aria.call('forcePause', gid); rec.paused = true; rec.speed = 0; } catch (e) {} } break;
      case 'resume':
        if (gid) { clearTimeout(this.resting); try { await this.aria.call('unpause', gid); rec.paused = false; this.ariaWatch(); } catch (e) { this.ariaRest(); } }
        else if (rec.state === 'interrupted' || rec.paused) await this.ariaRestart(rec, ses);
        break;
      case 'cancel': case 'remove': case 'delete':
        if (gid) { this.ariaLive.delete(rec.id); await this.ariaDrop(gid, rec); }
        if (rec.state !== 'completed') this.dropPart(rec);
        if (cmd === 'cancel') { if (rec.state !== 'completed') Object.assign(rec, { state: 'cancelled', speed: 0, paused: false, end: Date.now() }); }
        else {
          if (cmd === 'delete' && rec.path && rec.state === 'completed') { try { require('electron').shell.trashItem(rec.path); } catch (e) {} }
          this.remove(rec.id);
        }
        break;
      case 'retry': if (!gid) { this.dropPart(rec); this.remove(rec.id); this.fetchAgain(ses, rec.url); } break;
    }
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
    const item = this.live.get(id);
    switch (cmd) {
      case 'pause': if (item && !item.isPaused()) item.pause(); break;
      case 'resume':
        if (item) { if (item.canResume()) item.resume(); }
        else if (rec.state === 'interrupted') this.resumeLater(rec, ses);
        break;
      case 'cancel': if (item) item.cancel(); else if (rec.state === 'interrupted') rec.state = 'cancelled'; break;
      case 'retry': if (!item) { this.remove(id); this.fetchAgain(ses, rec.url); } break;
      case 'remove': if (item) item.cancel(); this.remove(id); break;
      case 'delete':
        if (item) item.cancel();
        if (rec.path && rec.state === 'completed') { try { require('electron').shell.trashItem(rec.path); } catch (e) {} }
        this.remove(id); break;
    }
    this.store.save();
    return true;
  }
  fetchAgain(ses, url) { ses.downloadURL(url, { headers: this.headers(url) }); }
  // continue a download that stopped (also after restarting the browser)
  resumeLater(rec, ses) {
    let offset = 0; try { offset = fs.statSync(rec.path).size; } catch (e) {}
    const name = String(rec.path).toLowerCase(), other = this.store.data.slice(0, this.store.data.indexOf(rec)).some(r => r.path && r.path.toLowerCase() === name && r.state !== 'cancelled');   // (the file there is the newest one's)
    if (!rec.path || !offset || other || !rec.urlChain || !rec.urlChain.length) { this.fetchAgain(ses, rec.url); this.remove(rec.id); return; }
    this.pendingResume = rec.id;
    ses.createInterruptedDownload({
      path: rec.path, urlChain: rec.urlChain, mimeType: rec.mime || '', offset, length: rec.total || 0,
      lastModified: rec.lastModified || '', eTag: rec.etag || '', startTime: rec.startTime || 0
    });
  }
  takeResume() { const id = this.pendingResume; this.pendingResume = null; return id; }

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
    for (const r of this.store.data) if (gone.has(r.id) && r.engine === 'aria2' && r.paused && this.going(r)) this.ariaAction(r, 'cancel');   // (nothing can continue a paused one now)
    this.keep(r => !gone.has(r.id));
    this.session = this.session.filter(id => !gone.has(id));
  }
  remove(id) { const i = this.store.data.findIndex(r => r.id === id); if (i >= 0) this.store.data.splice(i, 1); this.store.save(); }
  going(r) { return this.live.has(r.id) || this.ariaLive.has(r.id) || r.state === 'progressing'; }
  clear() { this.keep(r => this.going(r)); this.store.save(); }
  shorten() { if (this.store.data.length > 300) this.keep((r, i) => i < 300); }
  /* what leaves the list half way leaves no part behind: nothing can continue it any more */
  keep(which) {
    const out = this.store.data.filter((r, i) => !which(r, i)); if (!out.length) return;
    this.store.data = this.store.data.filter(which);
    for (const r of out) if (r.state !== 'completed' && !this.going(r)) this.dropPart(r);
  }
  lost(r) { if (!this.get(r.id)) this.dropPart(r); }   // (its private window was closed: there is no list to continue it from)
  /* what aria2 had of a download. A cancelled one can have had the same file as a later one that goes on */
  dropPart(r) {
    if (r.engine !== 'aria2' || !r.part) return;
    const part = r.part, name = part.toLowerCase(); r.part = '';   // (from now on nothing there is this one's)
    const others = [...this.store.data, ...[...this.ariaLive.values()].map(x => x.rec), ...this.beginning];
    if (others.some(x => x.id !== r.id && x.part && x.part.toLowerCase() === name && x.state !== 'completed' && x.state !== 'cancelled')) return;
    for (const f of [part, part + '.aria2']) try { fs.unlinkSync(f); } catch (e) { if (f === part && e.code !== 'ENOENT') r.part = part; }   // (held by another program: later)
  }
  T(ar, en) { return this.settings.data.lang === 'en' ? en : ar; }
}

/* the file's name the way Chrome picks it. Electron's item.getFilename() gives up ("download") as soon as the
   name is not plain English (filename*=UTF-8''... or Arabic letters), so the header is read here. */
const MIME_EXT = { 'application/pdf': '.pdf', 'application/zip': '.zip', 'application/x-rar-compressed': '.rar', 'application/vnd.rar': '.rar',
  'application/x-7z-compressed': '.7z', 'video/mp4': '.mp4', 'video/webm': '.webm', 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a',
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp', 'text/plain': '.txt', 'application/json': '.json',
  'application/vnd.android.package-archive': '.apk', 'application/x-msdownload': '.exe', 'application/x-msi': '.msi' };
function nameFromDisposition(cd) {
  if (!cd) return '';
  // filename*=charset'lang'percent-encoded (RFC 5987) wins over filename=
  const star = /filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i.exec(cd);
  if (star) {
    const raw = star[2].trim().replace(/^"|"$/g, '');
    try {
      if (/^utf-?8$/i.test(star[1]) || !star[1]) return decodeURIComponent(raw);
      return Buffer.from(unescape(raw), 'latin1').toString('latin1');
    } catch (e) {}
  }
  const m = /(?:^|;)\s*filename\s*=\s*("((?:[^"\\]|\\.)*)"|[^;]+)/i.exec(cd);
  if (!m) return '';
  let n = (m[2] != null ? m[2].replace(/\\(.)/g, '$1') : m[1]).trim();
  if (/%[0-9a-f]{2}/i.test(n)) { try { n = decodeURIComponent(n); } catch (e) {} }   // some servers percent-encode it
  // UTF-8 bytes that arrived as Latin-1 letters
  if (/[\u00c0-\u00ff][\u0080-\u00bf]/.test(n)) { const u = Buffer.from(n, 'latin1').toString('utf8'); if (!u.includes('\ufffd')) n = u; }
  return n;
}
function nameFromUrl(u) {
  try { const seg = new URL(u).pathname.split('/').filter(Boolean).pop() || ''; return decodeURIComponent(seg); } catch (e) { return ''; }
}
function safeName(n) {
  // no path characters, and no invisible direction marks (they can disguise "invoice‮fdp.exe" as a PDF)
  n = String(n || '').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\u061c\ufeff]/g, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 200);
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) n = '_' + n;   // names Windows reserves
  return n;
}
function pickName(item, hint) {
  let n = '';
  try { n = nameFromDisposition(item.getContentDisposition()); } catch (e) {}
  const given = item.getFilename();
  if (!n && hint) n = hint;                 // the page's <a download="name">
  if (!n && given && given !== 'download') n = given;
  if (!n) n = nameFromUrl(item.getURL()) || nameFromUrl((item.getURLChain() || []).slice(-1)[0]) || 'download';
  n = safeName(n) || 'download';
  const ext = MIME_EXT[String(item.getMimeType() || '').split(';')[0].toLowerCase()];
  if (ext && !path.extname(n)) n += ext;
  return n;
}

module.exports = { DownloadManager };
