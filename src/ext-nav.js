/* chrome.webNavigation for an extension that asks for it: Electron does not have it, and the extension's worker ended at its
   first line. The part of the extension that is in every frame of a page tells its worker what happens there (which also wakes
   the worker, as Chrome's own events do). It follows ext-shim.js in the same file (ext-import.js). */
(function () {
  var c = globalThis.chrome, KEY = '__tztNav'; if (!c || !c.runtime || !c.runtime.id || globalThis[KEY]) return;
  // where this frame is among the frames of its page: [2, 0] is the first one in the third one (one in a shadow tree is not
  // among them, and comes after them all)
  var place = function () { for (var at = [], w = self, i; w !== w.parent; w = w.parent) { for (i = 0; i < w.parent.length && w.parent[i] !== w;) i++; at.unshift(i); } return at; };
  globalThis[KEY] = place;
  if (!c.tabs) {   // in a page
    var tell = function (what) { var m = { url: location.href, at: place() }; m[KEY] = what; try { c.runtime.sendMessage(m).catch(function () {}); } catch (e) {} }, was = location.href;   // (the extension may be gone)
    if (document.readyState === 'loading') tell(['BeforeNavigate', 'Committed']);
    document.addEventListener('DOMContentLoaded', function () { tell(['DOMContentLoaded']); }); addEventListener('load', function () { tell(['Completed']); });
    addEventListener('pageshow', function (e) { if (e.persisted) tell(['BeforeNavigate', 'Committed', 'DOMContentLoaded', 'Completed']); });
    navigation.addEventListener('currententrychange', function (e) {
      var a = was.split('#')[0], b = (was = location.href).split('#')[0]; if (e.navigationType) tell([a === b && was !== a ? 'ReferenceFragmentUpdated' : 'HistoryStateUpdated']);
    });
    return;
  }

  /* { url: [{ hostSuffix: 'example.com', schemes: ['https'] }, …] }: every condition of one of them */
  var fits = function (url, filter) {
    var u = new URL(url), whole = u.href.split('#')[0], of = { host: '.' + u.hostname, path: u.pathname, query: u.search.slice(1), url: whole, originAndPath: u.origin + u.pathname };
    return !filter || !filter.url || filter.url.some(function (f) { return Object.keys(f).every(function (k) {
      var m = /^(\w+?)(Contains|Equals|Prefix|Suffix|Matches)$/.exec(k), v = f[k], s;
      if (k === 'schemes') return v.includes(u.protocol.slice(0, -1));
      if (k === 'ports') { s = +u.port || { 'http:': 80, 'https:': 443 }[u.protocol]; return v.some(function (p) { return Array.isArray(p) ? s >= p[0] && s <= p[1] : s === p; }); }
      if (!m || (s = of[m[1]]) === undefined) return true;
      if (m[1] === 'host' && m[2] !== 'Contains' && m[2] !== 'Suffix') s = s.slice(1);
      return m[2] === 'Contains' ? s.includes(v) : m[2] === 'Equals' ? s === v : m[2] === 'Prefix' ? s.startsWith(v) : m[2] === 'Suffix' ? s.endsWith(v) : new RegExp(v).test(s);
    }); });
  };
  /* every frame of a page that the extension may look into */
  var list = function (tab) {
    return c.scripting.executeScript({ target: { tabId: tab, allFrames: true }, injectImmediately: true, func: function () { return [location.href, __tztNav()]; } }).then(function (all) {
      var ids = {}; all.forEach(function (r) { if (r.result) ids[r.result[1]] = r.frameId; });
      return all.filter(function (r) { return r.result; }).map(function (r) { return about(r.frameId, r.documentId, r.result[0], ids[r.result[1].slice(0, -1)], r.result[1]); });
    }, function () { return null; });   // (no such page, or not one for extensions)
  };
  var about = function (id, doc, url, parent, at) { return { frameId: id, parentFrameId: at.length ? parent === undefined ? 0 : parent : -1, documentId: doc, documentLifecycle: 'active', frameType: at.length ? 'sub_frame' : 'outermost_frame', errorOccurred: false, processId: -1, url: url }; };
  var tabs = c.tabs.onUpdated, told = new Set(), ask = function (f) { return function (d, cb) { var p = f(d || {}); if (cb) p.then(cb); return p; }; }, nav = {}, on = {};
  ['BeforeNavigate', 'Committed', 'DOMContentLoaded', 'Completed', 'ErrorOccurred', 'CreatedNavigationTarget', 'ReferenceFragmentUpdated', 'TabReplaced', 'HistoryStateUpdated'].forEach(function (k) {
    var l = on[k] = new Map(); nav['on' + k] = { addListener: function (f, filter) { l.set(f, filter); }, removeListener: function (f) { l.delete(f); }, hasListener: function (f) { return l.has(f); }, hasListeners: function () { return l.size > 0; } };
  });
  nav.getAllFrames = ask(function (d) { return list(d.tabId); });
  nav.getFrame = ask(function (d) { return list(d.tabId).then(function (l) { return l && l.find(function (f) { return d.documentId ? f.documentId === d.documentId : f.frameId === d.frameId; }) || null; }); });
  Object.defineProperty(c, 'webNavigation', { value: nav, configurable: true, writable: true }); if (globalThis.browser) Object.defineProperty(browser, 'webNavigation', { value: nav, configurable: true, writable: true });

  // (an object that Electron has, and in which nothing ever happens)
  tabs.addListener = function (f) { told.add(f); }; tabs.removeListener = function (f) { told.delete(f); }; tabs.hasListener = function (f) { return told.has(f); };

  // what the frames tell is not for the extension's own listeners
  var heard = c.runtime.onMessage, add = heard.addListener.bind(heard), del = heard.removeListener.bind(heard), has = heard.hasListener.bind(heard), own = new Map(), ids = {};
  heard.addListener = function (f) { if (own.has(f)) return; var g = function (m, s, r) { if (!m || !m[KEY]) return f(m, s, r); }; own.set(f, g); add(g); };
  heard.removeListener = function (f) { del(own.get(f) || f); own.delete(f); };
  heard.hasListener = function (f) { return own.has(f) || has(f); };
  add(function (m, s) {
    if (!m || !m[KEY] || !s.tab) return; var tab = s.tab.id, at = m.at, up = at.slice(0, -1);
    if (!at.length && m[KEY].includes('Committed')) ids[tab] = {}; var known = ids[tab] || (ids[tab] = {}); known[at] = s.frameId;
    var fire = function (parent) {
      m[KEY].forEach(function (k) { on[k].forEach(function (filter, f) {
        if (!fits(m.url, filter)) return; var d = Object.assign(about(s.frameId, s.documentId, m.url, parent, at), { tabId: tab, timeStamp: Date.now() }); if (k !== 'BeforeNavigate') Object.assign(d, { transitionType: at.length ? 'auto_subframe' : 'link', transitionQualifiers: [] });
        try { f(d); } catch (e) { console.error(e); }
      }); });
    };
    if (!at.length) m[KEY].forEach(function (k) {
      var now = k === 'Committed' ? { status: 'loading', url: m.url } : k === 'Completed' ? { status: 'complete' } : /Updated$/.test(k) ? { url: m.url } : null;
      if (now) told.forEach(function (f) { try { f(tab, now, Object.assign({}, s.tab, now)); } catch (e) { console.error(e); } });
    });
    if (up.length && !(up in known)) list(tab).then(function (l) { var me = l && l.find(function (f) { return f.frameId === s.frameId; }); fire(me ? me.parentFrameId : 0); }); else fire(known[up]);
  });
})();
