'use strict';
/*
 * Site permissions: camera, microphone, location, notifications, clipboard reading, MIDI,
 * window placement, USB / HID / serial devices, screen sharing, the fonts of this computer, and
 * writing to files it was given.
 *
 *  - nothing sensitive is granted without asking; ordinary things (downloads, video, cookies,
 *    full screen, copying to the clipboard) never ask
 *  - the question is a small bar under the address bar, never a window that blocks browsing;
 *    if you ignore it, the site is refused this time only (and the bar's icon lets you allow later)
 *  - "Allow" / "Block" are remembered per site (private windows: only until they close)
 *  - everything can be seen and changed per site (site panel in the bar, and Settings)
 */
const fs = require('fs');
const path = require('path');
const { session, webContents } = require('electron');

// what a site is asked about (what it is called: ui/toolbar.js, newtab/settings.js)
const KINDS = new Set(['camera', 'microphone', 'geolocation', 'notifications', 'clipboard-read', 'midi', 'window-management', 'idle-detection', 'usb', 'hid', 'serial', 'screen', 'local-fonts', 'files']);
// harmless or needed for normal browsing: never asked. What is in neither list is refused
// ('display-capture' is let through here because the real question is the screen picker in main.js; the local network
// because Electron holds nobody back from it, so a "no" would only make sites give up)
const ALWAYS = new Set(['display-capture', 'fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'keyboardLock', 'speaker-selection', 'storage-access', 'top-level-storage-access',
  'screen-wake-lock', 'background-sync', 'background-fetch', 'payment-handler', 'sensors', 'local-network', 'local-network-access', 'loopback-network']);
// Chromium's names are the same as ours, except for these ('media': camera and microphone are separate)
const FROM_CHROMIUM = { midiSysex: 'midi', 'geolocation-approximate': 'geolocation', video: 'camera', audio: 'microphone' };
const kindOf = name => FROM_CHROMIUM[name] || (KINDS.has(name) ? name : null);

const originOf = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.origin : ''; } catch (e) { return ''; } };
const hostLabel = o => { try { return new URL(o).host; } catch (e) { return o; } };

/* what a device is known by, also after a restart (once it was chosen, Electron writes these names of a serial port in another way):
   any of them is enough; its name only when it has nothing else */
function deviceIds(d) {
  const at = k => d[k] ?? d[k.replace(/[A-Z]/g, c => '_' + c.toLowerCase())] ?? '';
  const ids = [at('deviceInstanceId'), [at('vendorId'), at('productId'), at('serialNumber')].join(' ').trim()].filter(Boolean);
  return ids.length ? ids : [String(d.displayName || d.portName || d.name).replace(/^.*[\\/]/, '')];
}

let lastId = 0;
class Permissions {
  /* host: settings (data.perms = { origin: { kind: 'allow' | 'block' } }), onChange, and what is asked of the browser: see main.js */
  constructor(host) {
    Object.assign(this, host);
    this.temp = new Map();       // private windows: partition -> the same tables
    this.beside = new Map();     // questions beside a "no" (askBeside)
    this.writable = new Set();   // what a site may write to since the start: '<private window> <site> <path>'
    const d = this.settings.data; if (!d.perms || typeof d.perms !== 'object') d.perms = {};
  }
  /* ---------- what was answered ---------- */
  table(partition, name = 'perms') {
    if (partition && !this.temp.has(partition)) this.temp.set(partition, {});
    const all = partition ? this.temp.get(partition) : this.settings.data;
    return all[name] || (all[name] = {});
  }
  get(origin, kind, partition) { return this.table(partition)[origin]?.[kind]; }
  /* value: 'allow' or 'block'; anything else is "ask again" */
  set(origin, kind, value, partition) {
    if (!origin || !KINDS.has(kind)) return;
    const all = this.table(partition), site = all[origin] || (all[origin] = {});
    if (value === 'allow' || value === 'block') site[kind] = value; else delete site[kind];
    if (!Object.keys(site).length) delete all[origin];
    if (value !== 'allow') delete this.table(partition, 'devices')[origin + ' ' + kind];
    if (!partition) this.settings.save();
    this.onChange(origin);
  }
  clearSite(origin, partition) { for (const kind of Object.keys(this.site(origin, partition))) this.set(origin, kind, null, partition); }
  forgetPartition(partition) { this.temp.delete(partition); }
  site(origin, partition) { return { ...this.table(partition)[origin] }; }
  all() {
    return Object.entries(this.settings.data.perms).map(([origin, kinds]) => ({ origin, kinds: { ...kinds } }))
      .filter(x => Object.keys(x.kinds).length).sort((a, b) => a.origin.localeCompare(b.origin));
  }
  /* USB / HID / serial: a site gets the devices picked for it, and no others of their kind */
  devices(origin, kind, partition) { return this.get(origin, kind, partition) === 'allow' && this.table(partition, 'devices')[origin + ' ' + kind] || []; }
  pick(origin, kind, device, partition) {
    this.table(partition, 'devices')[origin + ' ' + kind] = [...new Set([...this.devices(origin, kind, partition), ...deviceIds(device)])];
    this.set(origin, kind, 'allow', partition);
  }
  picked(origin, kind, device, partition) { const own = this.devices(origin, kind, partition); return deviceIds(device).some(x => own.includes(x)); }

  /* ---------- the question ---------- */
  /* asked in the bar, one at a time, once its page is in front: a page in the background waits.
     Resolves { choice: 'allow' | 'block' | 'ignore', pick } (pick = the device or screen chosen)
     known: an answer given since it was asked (a page may ask the same three times at once) */
  ask(tab, q, known) {
    const back = tab && this.forward && this.forward(tab);   // (from a small window: the one with the bar comes to the front)
    return new Promise(resolve => {
      if (!tab || tab.win.win.isDestroyed()) return resolve({ choice: 'ignore', pick: null });
      (tab.permQueue || (tab.permQueue = [])).push({ id: ++lastId, tab, q, resolve, known });
      this.show(tab.win);
    }).finally(back);
  }
  /* the first question of the page in front; one of another page goes back to waiting. again: the bar is a new one */
  show(w, again) {
    const t = w.active(), item = (t && t.permQueue && t.permQueue[0]) || null, was = w.permUp, ui = w.ui.webContents;
    if (item === was && !again) return;
    if (was) { clearTimeout(was.timer); if (!ui.isDestroyed()) ui.send('perm-cancel', was.id); }
    w.permUp = item; if (!item) return;
    const said = ui.isDestroyed() ? 'ignore' : item.known && item.known(); if (said) return this.finish(item, said);
    ui.send('perm-ask', { id: item.id, ...item.q }); if (item.q.over) { const take = () => { if (w.permUp === item && !ui.isDestroyed()) ui.focus(); }; if (item.q.show || w.win.isFocused()) take(); else w.win.once('focus', take); }   // (one over the page has the keyboard, once its window is in front)
    // a question nobody answers never hangs the page (the bar itself closes much sooner)
    item.timer = setTimeout(() => this.finish(item, 'ignore'), item.q.type === 'ask' ? 60000 : 10 * 60000);
  }
  finish(item, choice, pick) {
    const q = item.tab.permQueue, w = item.tab.win, ui = w.ui.webContents; if (!q.includes(item)) return;
    q.splice(q.indexOf(item), 1);
    item.resolve({ choice, pick: pick == null ? null : String(pick) });
    if (w.permUp !== item) return;
    clearTimeout(item.timer); w.permUp = null; if (!ui.isDestroyed()) ui.send('perm-cancel', item.id);
    if (item.q.over && item.tab.view && item.tab.id === w.activeId && ui.isFocused()) item.tab.view.webContents.focus();
    if (q.length) setTimeout(() => this.show(w), 250);
  }
  /* a page went away (closed or left): drop its questions. begun: it is on its way, and whether it may leave stands until it did */
  cancel(tab, begun) { for (const x of (tab.permQueue || []).slice()) if (!begun || !x.q.leave) this.finish(x, 'ignore'); }
  note(tab, origin, kinds) {   // refused this time: the bar shows a small icon to change it
    if (!tab.permDenied || tab.permOrigin !== origin) { tab.permOrigin = origin; tab.permDenied = new Set(); }
    for (const k of kinds) tab.permDenied.add(k);
    if (tab.id === tab.win.activeId) tab.win.pushState();
  }
  asked(tab, origin, kinds) {
    if (tab.permAskedOrigin !== origin) { tab.permAskedOrigin = origin; tab.permAsked = new Set(); }
    for (const k of kinds) tab.permAsked.add(k);
  }
  /* a site wants to use `kinds`: what was answered before, or the question. Settles with yes or no */
  async mayUse(tab, origin, kinds, part) {
    const saved = k => this.get(origin, k, part), known = () => (kinds.every(k => saved(k) === 'allow') ? 'allow' : kinds.some(k => saved(k) === 'block') ? 'block' : '');
    this.asked(tab, origin, kinds);
    if (!known()) {
      const ask = kinds.filter(k => saved(k) !== 'allow'), { choice } = await this.ask(tab, { type: 'ask', host: hostLabel(origin), kinds: ask }, known);
      if (choice === 'ignore') { this.note(tab, origin, ask); return false; }
      // (a site may write where it was allowed to, not to everything it is given later)
      if (choice === 'block' || ask[0] !== 'files') for (const k of ask) this.set(origin, k, choice, part);
      if (choice === 'allow') return true;
    }
    if (known() === 'allow') return true;
    this.note(tab, origin, kinds.filter(k => saved(k) === 'block')); return false;
  }
  /* About files and fonts Electron asks nobody, it only checks, and what it hears is the end of that try. So the question
     stands beside a "no", and the site's next try goes through. One question at a time for a site: `what` is added to it */
  askBeside(tab, origin, kind, part, what, then) {
    const key = [part, origin, kind].join(' '), more = this.beside.get(key); if (more) { more.add(what); return; }
    const all = tab ? [tab] : this.tabs().filter(x => this.partOf(x) === part && originOf(x.url) === origin), t = all.find(x => x.id === x.win.activeId) || all[0] || this.small(origin, part); if (!t) return;
    const list = new Set([what]); this.beside.set(key, list);
    this.mayUse(t, origin, [kind], part).then(yes => { this.beside.delete(key); if (yes && then) for (const x of list) then(x); });
  }
  /* the tab a small window of this site asks in */
  small(origin, part) { return webContents.getAllWebContents().filter(w => originOf(w.getURL()) === origin).map(w => this.tabOf(w)).find(t => t && this.partOf(t) === part); }
  /* may a site write to a file, or in a folder, it was given? A new or empty file: yes, there is nothing to lose. Else
     what you allowed it since the start, and what is in there */
  mayWrite(origin, part, { filePath: file, isDirectory }) {
    const saved = this.get(origin, 'files', part), at = p => [part, origin, p].join(' ');
    if (saved === 'allow') return true;
    if (saved !== 'block') {
      if (!isDirectory) try { if (!fs.statSync(file).size) this.writable.add(at(file)); } catch (e) { if (e.code === 'ENOENT') this.writable.add(at(file)); }
      for (let p = file, up; ; p = up) { if (this.writable.has(at(p))) return true; up = path.dirname(p); if (up === p) break; }
    }
    this.askBeside(null, origin, 'files', part, file, p => this.writable.add(at(p)));
    return false;
  }

  /* ---------- the doors of a session ---------- */
  guard(ses) {
    const tabOf = wc => (wc && !wc.isDestroyed() && this.tabOf(wc)) || null, own = () => (ses === session.defaultSession ? null : this.partOfSession(ses) || 'private');
    // 1. a site asks (camera, microphone, location, notifications...)
    ses.setPermissionRequestHandler((wc, permission, cb0, details) => {
      const tab = tabOf(wc);
      // a page given the camera, microphone or screen is not put to sleep (a call would drop)
      const cb = ok => { if (ok && tab && (permission === 'media' || permission === 'display-capture')) tab.capture = true; cb0(ok); };
      if (ALWAYS.has(permission)) return cb(true);
      if (wc && this.listens(wc)) return cb(permission === 'media');   // the music button's own listener (sound of one tab)
      if (permission === 'clipboard-read' && wc && this.pastes(wc)) return cb(true);   // the downloader's "Paste" button
      const t = (details && details.mediaTypes) || [], kinds = (permission === 'media' ? (t.length ? t : ['video', 'audio']) : [permission]).map(kindOf);
      const origin = originOf((details && details.requestingUrl) || (wc && wc.getURL()));
      if (kinds.includes(null) || !origin || !tab) return cb(false);   // anything else sensitive; our own pages, extension popups...
      this.mayUse(tab, origin, kinds, this.partOf(tab)).then(cb);
    });
    // 2. a site checks what it may use (navigator.permissions, device labels...)
    const looks = new Map();   // site -> how often it has checked the fonts just now
    ses.setPermissionCheckHandler((wc, permission, requestingOrigin, details) => {
      if (ALWAYS.has(permission)) return true;
      if (wc && this.listens(wc)) return permission === 'media';
      const origin = originOf(requestingOrigin || details.requestingUrl || details.securityOrigin), part = own(), media = permission === 'media';
      const kind = kindOf(media ? details.mediaType : permission), saved = this.get(origin, kind, part);
      // 3zT's own pages, those of extensions, and a page that is a file of yours: they are not asked about
      if (!origin) return !kind && !media && /^(file|chrome-extension):/.test(requestingOrigin);
      if (media && !kind) return ['camera', 'microphone'].every(k => this.get(origin, k, part) === 'allow');
      if (permission === 'fileSystem') return details.fileAccessType !== 'writable' || this.mayWrite(origin, part, details);
      if (['usb', 'hid', 'serial'].includes(kind)) return saved !== 'block';   // (the question is which device)
      // to read the fonts is one check, to look whether it may (permissions.query) are two at once: only the first is a reason to ask
      if (kind === 'local-fonts' && !saved) {
        if (!looks.has(origin)) setTimeout(() => { if (looks.get(origin) % 2) this.askBeside(tabOf(wc), origin, kind, part); looks.delete(origin); }, 100);
        looks.set(origin, (looks.get(origin) || 0) + 1);
      }
      return saved === 'allow';   // (one that nobody here knows: no)
    });
    // 3. USB / HID / serial devices: the device is picked in the bar
    ses.setDevicePermissionHandler(d => this.picked(originOf(d.origin), d.deviceType, d.device, own()));
    const choose = (kind, frame, list, id, name, cb) => {
      let tab = null; try { tab = tabOf(webContents.fromFrame(frame)); } catch (e) {}
      const origin = tab && originOf(frame.url), part = this.partOf(tab);
      if (!origin || this.get(origin, kind, part) === 'block') return cb();
      this.asked(tab, origin, [kind]);
      this.ask(tab, { type: 'device', kind, host: hostLabel(origin), devices: list.slice(0, 40).map(x => ({ id: x[id], name: name(x) })) }).then(({ choice, pick }) => {
        const x = choice === 'allow' && list.find(x => x[id] === pick); if (!x) return cb();
        this.pick(origin, kind, x, part); cb(pick);
      });
    };
    ses.on('select-hid-device', (e, d, cb) => { e.preventDefault(); choose('hid', d.frame, d.deviceList || [], 'deviceId', x => x.name || 'HID ' + x.productId, id => cb(id || '')); });
    ses.on('select-usb-device', (e, d, cb) => { e.preventDefault(); choose('usb', d.frame, d.deviceList || [], 'deviceId', x => [x.manufacturerName, x.productName].filter(Boolean).join(' ') || 'USB ' + x.productId, cb); });
    ses.on('select-serial-port', (e, list, wc, cb) => { e.preventDefault(); choose('serial', wc && wc.mainFrame, list || [], 'portId', x => x.displayName || x.portName, id => cb(id || '')); });
  }
}

module.exports = { Permissions, originOf, hostLabel };
