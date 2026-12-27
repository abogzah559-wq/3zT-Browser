/* 3zT compatibility shim for Chrome extensions running in 3zT Browser (Electron).
   Fills small Chrome APIs Electron does not have, so extensions don't crash on them. */
(function () {
  try {
    // Chromium has the same APIs under two names, as two objects (what is in them can be the same): extensions use either
    var names = [globalThis.chrome, globalThis.browser].filter(function (c) { return c; }), ls = [], done = [], nativeFired = false, stay = [];
    var ret = function (v) {
      return function () {
        var a = Array.prototype.slice.call(arguments);
        var cb = typeof a[a.length - 1] === 'function' ? a.pop() : null;
        var val = typeof v === 'function' ? v.apply(null, a) : v;
        if (cb) setTimeout(function () { cb(val); }, 0);
        return Promise.resolve(val);
      };
    };
    var ev = function () { return { addListener: function () {}, removeListener: function () {}, hasListener: function () { return false; }, hasListeners: function () { return false; } }; };
    // a part of Chrome that is not here: nothing happens in it, and what listens to it does not end the extension's code
    var none = function (k) { return new Proxy(k ? ret(/^(getAll|search|getRecent)/.test(k) ? [] : undefined) : {}, { get: function (t, p) {
      return typeof p !== 'string' || p === 'then' || /^[A-Z]/.test(p) ? undefined : t['_' + p] || (t['_' + p] = /^on[A-Z]/.test(p) ? ev() : none(p));
    } }); };
    var def = function (obj, key, val) { try { Object.defineProperty(obj, key, { value: val, configurable: true, writable: true }); } catch (e) {} };

    names.forEach(function (c) {
    // its lists of rules for requests: Chromium got empty ones (ext-import.js), the extension's own are where they were
    var man = c.runtime && c.runtime.getManifest;
    if (man) def(c.runtime, 'getManifest', function () {
      var m = man.call(c.runtime), l = m && m.declarative_net_request && m.declarative_net_request.rule_resources;
      (l || []).forEach(function (r) { r.path = r.path.replace(/\.tzt\.json$/, ''); }); return m;
    });
    // and the rules it makes itself: Chromium gets each as one that never matches, with what it said written in it (1,000 with
    // a regular expression took 12 MB)
    var d = c.declarativeNetRequest; if (d && d.updateDynamicRules && done.indexOf(d) < 0) { done.push(d); ['Dynamic', 'Session'].forEach(function (k) {
      var get = d['get' + k + 'Rules'].bind(d), set = d['update' + k + 'Rules'].bind(d), MARK = '3zt-rule:';
      var sorted = function (v) { if (!v || typeof v !== 'object' || Array.isArray(v)) return v; var o = {}; Object.keys(v).sort().forEach(function (n) { o[n] = sorted(v[n]); }); return o; };   // (as Chromium gives them back)
      var pack = function (r) {
        if (!r || !r.action || !r.condition) return r;   // (not a rule: it says so)
        var s = JSON.stringify(sorted(r)).replace(/[^ -~]/g, function (x) { return '\\u' + ('000' + x.charCodeAt(0).toString(16)).slice(-4); });
        return { id: r.id, priority: r.priority, action: { type: 'block' }, condition: { urlFilter: MARK + s, isUrlFilterCaseSensitive: true, resourceTypes: ['other'] } };
      };
      var open = function (l) { return l && l.map(function (r) { var f = r.condition.urlFilter; return f && f.indexOf(MARK) === 0 ? JSON.parse(f.slice(MARK.length)) : r; }); };
      def(d, 'get' + k + 'Rules', function () {
        var a = [].slice.call(arguments), cb = typeof a[a.length - 1] === 'function' ? a.pop() : null;
        return cb ? get.apply(null, a.concat(function (l) { cb(open(l)); })) : get.apply(null, a).then(open);
      });
      var moving = null;   // (what it asks for meanwhile comes after that)
      def(d, 'update' + k + 'Rules', function (o) {
        var a = [].slice.call(arguments), go = function () { return set.apply(null, a); }; if (o && o.addRules) a[0] = Object.assign({}, o, { addRules: o.addRules.map(pack) });
        return moving ? moving.then(go) : go();
      });
      // (made before 3zT 0.25.2)
      if (k === 'Dynamic' && typeof ServiceWorkerGlobalScope !== 'undefined') moving = get().then(function (l) { l = l.filter(function (r) { return r.condition.regexFilter; }); return l.length && set({ removeRuleIds: l.map(function (r) { return r.id; }), addRules: l.map(pack) }); }).catch(function () {}).then(function () { moving = null; });
    }); }
    // `sync` was `local` under another name up to 0.25.1. It stays that where more was saved than `sync` can hold (extensions.js)
    if (c.storage && c.storage.local && c.runtime && stay.indexOf(c.runtime.id) >= 0) def(c.storage, 'sync', c.storage.local);
    // keyboard shortcuts list
    if (!c.commands) def(c, 'commands', { getAll: ret([]), onCommand: ev() });
    // one browser window
    if (!c.windows) {
      var win = { id: 1, focused: true, type: 'normal', state: 'normal', incognito: false, alwaysOnTop: false, top: 0, left: 0, width: 1280, height: 800 };
      def(c, 'windows', {
        WINDOW_ID_NONE: -1, WINDOW_ID_CURRENT: -2,
        get: ret(win), getCurrent: ret(win), getLastFocused: ret(win), getAll: ret([win]),
        update: ret(win), remove: ret(undefined),
        create: ret(function (o) { try { if (o && o.url && c.tabs && c.tabs.create) c.tabs.create({ url: [].concat(o.url)[0] }); } catch (e) {} return win; }),
        onFocusChanged: ev(), onCreated: ev(), onRemoved: ev(), onBoundsChanged: ev()
      });
    }
    if (c.extension) {
      if (!c.extension.isAllowedFileSchemeAccess) def(c.extension, 'isAllowedFileSchemeAccess', ret(false));
      if (!c.extension.isAllowedIncognitoAccess) def(c.extension, 'isAllowedIncognitoAccess', ret(false));
    }
    if (!c.fontSettings) def(c, 'fontSettings', { getFontList: ret([]) });
    if (!c.contextMenus) def(c, 'contextMenus', { create: ret(undefined), update: ret(undefined), remove: ret(undefined), removeAll: ret(undefined), onClicked: ev() });
    if (!c.tabs) return;   // (the part that is in websites: Chrome has little more there either)
    var m = c.runtime.getManifest();
    [].concat(m.permissions || [], m.optional_permissions || [], m.omnibox ? 'omnibox' : []).forEach(function (p) {
      if (!c[p] && /^(bookmarks|cookies|downloads|gcm|history|identity|notifications|omnibox|privacy|readingList|sessions|sidePanel|tabCapture|tabGroups|tts)$/.test(p)) def(c, p, none());
    });
    if (!c.tabs.create && globalThis.open) def(c.tabs, 'create', ret(function (o) { var url = new URL(o && o.url || 'about:blank', location).href; open(url); return { id: -1, index: 0, windowId: 1, active: true, pinned: false, incognito: false, url: url }; }));
    });
    // Electron never fires runtime.onInstalled for extensions added from the Chrome Web Store:
    // fire it once per version from the background worker (remembered in the worker's own IndexedDB)
    if (globalThis.__tztStore && typeof ServiceWorkerGlobalScope !== 'undefined' && self instanceof ServiceWorkerGlobalScope &&
        names[0] && names[0].runtime && names[0].runtime.onInstalled && self.indexedDB) {
      names.forEach(function (c) {
        var oi = c.runtime && c.runtime.onInstalled; if (!oi || done.indexOf(oi) >= 0) return; done.push(oi);
        var origAdd = oi.addListener.bind(oi);
        def(oi, 'addListener', function (f) { if (typeof f !== 'function') return; ls.push(f); try { origAdd(function (d) { nativeFired = true; f(d); }); } catch (e) {} });
      });
      setTimeout(function () {
        var ver = ''; try { ver = names[0].runtime.getManifest().version || ''; } catch (e) {}
        var rq = indexedDB.open('__tzt_ext', 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('kv'); };
        rq.onsuccess = function () {
          var db = rq.result, st = db.transaction('kv', 'readwrite').objectStore('kv'), g = st.get('installed');
          g.onsuccess = function () {
            if (g.result === undefined) return legacy(function (old) { decide(old, true); });
            decide(g.result, false);
          };
          // the version remembered by an install from before 0.22.0 (another database name), read once
          function legacy(cb) {
            var lr; try { lr = indexedDB.open('__zeus3zt'); } catch (e) { return cb(undefined); }
            lr.onerror = function () { cb(undefined); };
            lr.onsuccess = function () {
              var ldb = lr.result;
              if (!ldb.objectStoreNames.contains('kv')) { ldb.close(); try { indexedDB.deleteDatabase('__zeus3zt'); } catch (e) {} return cb(undefined); }
              var lg = ldb.transaction('kv').objectStore('kv').get('installed');
              lg.onsuccess = function () { var v = lg.result; ldb.close(); try { indexedDB.deleteDatabase('__zeus3zt'); } catch (e) {} cb(v); };
              lg.onerror = function () { ldb.close(); cb(undefined); };
            };
          }
          function decide(prev, late) {
            // late: the old database was read in between, so the first transaction has ended: a new one
            if (late) { try { db.transaction('kv', 'readwrite').objectStore('kv').put(ver, 'installed'); } catch (e) {} }
            else if (prev !== ver) st.put(ver, 'installed');
            if (prev === ver || nativeFired) return;
            var d = prev ? { reason: 'update', previousVersion: prev } : { reason: 'install' };
            ls.forEach(function (f) { try { f(d); } catch (e) { console.error(e); } });
          }
        };
      }, 250);
    }
  } catch (e) {}
})();
