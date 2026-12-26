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
