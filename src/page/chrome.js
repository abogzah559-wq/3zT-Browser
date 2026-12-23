/* Browser properties a page can read, aligned with Google Chrome where Electron differs (bot checks compare them):
   - window.chrome: chrome.app, chrome.csi() and chrome.loadTimes(), as on every page in Chrome.
   - unanswered permissions read as "ask" (Notification.permission "default", permissions.query "prompt"), not
     "denied"; the actual request is still handled by main.js (setPermissionRequestHandler).
     look.blocked: the permissions this site was refused permanently.
   Applied to the page and to same-origin frames; replaced functions keep their native appearance. */
(function (BLOCKED) {
  'use strict';
  const KIND = { notifications: 'notifications', push: 'notifications', geolocation: 'geolocation', camera: 'camera', microphone: 'microphone',
    'clipboard-read': 'clipboard-read', midi: 'midi', 'window-management': 'window-management', 'idle-detection': 'idle-detection' };
  const fts0 = Function.prototype.toString;
  const src = f => { try { return fts0.call(f); } catch (e) { return 'function () { [native code] }'; } };
  const native = new WeakMap(), done = new WeakSet(), asked = new WeakSet();
  const nat = (f, name, len, text) => {
    native.set(f, text || 'function ' + name + '() { [native code] }');
    try { Object.defineProperty(f, 'name', { value: name, configurable: true }); Object.defineProperty(f, 'length', { value: len, configurable: true }); } catch (e) {}
    return f;
  };
  const install = w => {
    let FP; try { FP = w.Function.prototype; } catch (e) { return; }   // another site's frame: its own copy runs there
    if (!FP || done.has(FP)) return;
    done.add(FP);
    try {
      const fts = FP.toString;
      const ts = ({ toString() { return native.has(this) ? native.get(this) : fts.call(this); } }).toString;
      native.set(ts, src(fts));
      Object.defineProperty(FP, 'toString', { value: ts, configurable: true, writable: true, enumerable: false });
    } catch (e) {}
    try {
      let c = w.chrome;
      if (!c || typeof c !== 'object') { c = {}; Object.defineProperty(w, 'chrome', { value: c, writable: true, configurable: true, enumerable: true }); }
      if (!('app' in c)) {
        const m = {
          getDetails() { return null; }, getIsInstalled() { return false; }, runningState() { return 'cannot_run'; },
          installState(cb) { if (typeof cb === 'function') w.setTimeout(() => cb('not_installed'), 0); }
        };
        const app = { isInstalled: false };   // (in Chrome's order)
        for (const k of ['getDetails', 'getIsInstalled', 'installState', 'runningState']) app[k] = nat(m[k], k, 0);
        app.InstallState = { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' };
        app.RunningState = { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' };
        c.app = app;
      }
      const perf = w.performance;
      const nav = () => { try { return perf.getEntriesByType('navigation')[0] || {}; } catch (e) { return {}; } };
      const at = ms => (perf.timeOrigin + (ms || 0)) / 1000;
      if (!('csi' in c)) c.csi = nat(({ csi() { const n = nav(); return { startE: Math.round(perf.timeOrigin), onloadT: Math.round(perf.timeOrigin + (n.domContentLoadedEventEnd || 0)), pageT: perf.now(), tran: 15 }; } }).csi, '', 0, 'function () { [native code] }');
      if (!('loadTimes' in c)) c.loadTimes = nat(({ loadTimes() {
        const n = nav(), proto = n.nextHopProtocol || '', h2 = proto === 'h2' || proto === 'h3';
        let paint = 0; try { const p = perf.getEntriesByName('first-paint')[0]; if (p) paint = at(p.startTime); } catch (e) {}
        return { requestTime: at(n.requestStart || 0), startLoadTime: at(0), commitLoadTime: at(n.responseStart), finishDocumentLoadTime: at(n.domContentLoadedEventEnd),
          finishLoadTime: at(n.loadEventEnd), firstPaintTime: paint, firstPaintAfterLoadTime: 0, navigationType: 'Other', wasFetchedViaSpdy: h2,
          wasNpnNegotiated: h2, npnNegotiatedProtocol: h2 ? proto : 'unknown', wasAlternateProtocolAvailable: false, connectionInfo: proto || 'http/1.1' };
      } }).loadTimes, '', 0, 'function () { [native code] }');
    } catch (e) {}
    try {
      const N = w.Notification, d = N && Object.getOwnPropertyDescriptor(N, 'permission');
      if (d && d.get && !BLOCKED.includes('notifications')) {
        const g = d.get;
        Object.defineProperty(N, 'permission', Object.assign({}, d, { get: nat(({ get permission() { const v = g.call(this); return v === 'denied' ? 'default' : v; } }).__lookupGetter__('permission'), 'get permission', 0, src(g)) }));
      }
    } catch (e) {}
    try {
      const PP = w.Permissions && w.Permissions.prototype, q = PP && PP.query;
      const SP = w.PermissionStatus && w.PermissionStatus.prototype, sd = SP && Object.getOwnPropertyDescriptor(SP, 'state');
      if (typeof q === 'function' && sd && sd.get) {
        const sg = sd.get;
        Object.defineProperty(PP, 'query', { value: nat(({ query(desc) {
          const r = q.apply(this, arguments);
          const k = KIND[desc && desc.name];
          if (!k || BLOCKED.includes(k) || !r || typeof r.then !== 'function') return r;
          return r.then(st => { try { asked.add(st); } catch (e) {} return st; });
        } }).query, 'query', 1, src(q)), configurable: true, writable: true, enumerable: true });
        Object.defineProperty(SP, 'state', Object.assign({}, sd, { get: nat(({ get state() { const v = sg.call(this); return v === 'denied' && asked.has(this) ? 'prompt' : v; } }).__lookupGetter__('state'), 'get state', 0, src(sg)) }));
      }
    } catch (e) {}
    // frames of this page get the same as soon as the page can reach them
    try {
      const IP = w.HTMLIFrameElement.prototype, cd = Object.getOwnPropertyDescriptor(IP, 'contentWindow');
      if (cd && cd.get) {
        const cg = cd.get;
        Object.defineProperty(IP, 'contentWindow', Object.assign({}, cd, { get: nat(({ get contentWindow() { const r = cg.call(this); if (r) { try { install(r); } catch (e) {} } return r; } }).__lookupGetter__('contentWindow'), 'get contentWindow', 0, src(cg)) }));
      }
    } catch (e) {}
  };
  install(window);
})
