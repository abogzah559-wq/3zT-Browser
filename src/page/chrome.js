/* Browser properties a page can read, aligned with Google Chrome where Electron differs (bot checks compare them):
   - window.chrome: chrome.app, chrome.csi() and chrome.loadTimes(), as on every page in Chrome.
   - unanswered permissions read as "ask" (Notification.permission "default", permissions.query "prompt"), not
     "denied"; the actual request is still handled by main.js (setPermissionRequestHandler).
     look.blocked: the permissions this site was refused permanently.
   The page may not see the difference (kit.js). */
(function (BLOCKED) {
  'use strict';
  const ASKED = ['notifications', 'push', 'geolocation', 'camera', 'microphone', 'clipboard-read', 'midi', 'window-management', 'idle-detection', 'local-fonts', 'persistent-storage', 'captured-surface-control'];
  const asked = new WeakSet(), CODE = 'function () { [native code] }';
  return (w, { look, setFn, setGet }) => {
    try {
      let c = w.chrome;
      if (!c || typeof c !== 'object') { c = {}; Object.defineProperty(w, 'chrome', { value: c, writable: true, configurable: true, enumerable: true }); }
      if (!('app' in c)) {
        const m = {
          getDetails() { return null; }, getIsInstalled() { return false; }, runningState() { return 'cannot_run'; },
          installState(cb) { if (typeof cb === 'function') w.setTimeout(() => cb('not_installed'), 0); }
        };
        const app = { isInstalled: false };   // (in Chrome's order)
        for (const k of ['getDetails', 'getIsInstalled', 'installState', 'runningState']) app[k] = look(m[k], k, 0, `function ${k}() { [native code] }`);
        app.InstallState = { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' };
        app.RunningState = { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' };
        c.app = app;
      }
      const perf = w.performance;
      const nav = () => { try { return perf.getEntriesByType('navigation')[0] || {}; } catch (e) { return {}; } };
      const at = ms => (perf.timeOrigin + (ms || 0)) / 1000;
      if (!('csi' in c)) c.csi = look(({ csi() { const n = nav(); return { startE: Math.round(perf.timeOrigin), onloadT: Math.round(perf.timeOrigin + (n.domContentLoadedEventEnd || 0)), pageT: perf.now(), tran: 15 }; } }).csi, '', 0, CODE);
      if (!('loadTimes' in c)) c.loadTimes = look(({ loadTimes() {
        const n = nav(), proto = n.nextHopProtocol || '', h2 = proto === 'h2' || proto === 'h3';
        let paint = 0; try { const p = perf.getEntriesByName('first-paint')[0]; if (p) paint = at(p.startTime); } catch (e) {}
        return { requestTime: at(n.requestStart || 0), startLoadTime: at(0), commitLoadTime: at(n.responseStart), finishDocumentLoadTime: at(n.domContentLoadedEventEnd),
          finishLoadTime: at(n.loadEventEnd), firstPaintTime: paint, firstPaintAfterLoadTime: 0, navigationType: 'Other', wasFetchedViaSpdy: h2,
          wasNpnNegotiated: h2, npnNegotiatedProtocol: h2 ? proto : 'unknown', wasAlternateProtocolAvailable: false, connectionInfo: proto || 'http/1.1' };
      } }).loadTimes, '', 0, CODE);
    } catch (e) {}
    if (!BLOCKED.includes('notifications')) setGet(w.Notification, 'permission', g => ({ f() { const v = g.call(this); return v === 'denied' ? 'default' : v; } }).f);
    const SP = w.PermissionStatus && w.PermissionStatus.prototype, sd = SP && Object.getOwnPropertyDescriptor(SP, 'state');
    if (!sd || !sd.get) return;
    setFn(w.Permissions && w.Permissions.prototype, 'query', q => ({ query(desc) {
      const r = q.apply(this, arguments), k = desc && desc.name;
      if (!ASKED.includes(k) || BLOCKED.includes(k === 'push' ? 'notifications' : k) || !r || typeof r.then !== 'function') return r;
      return r.then(st => { try { asked.add(st); } catch (e) {} return st; });
    } }).query);
    setGet(SP, 'state', g => ({ f() { const v = g.call(this); return v === 'denied' && asked.has(this) ? 'prompt' : v; } }).f);
  };
})
