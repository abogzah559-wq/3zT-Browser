/* The Chrome Web Store's own page: what its buttons ask of the browser, answered as in Chrome (`chrome.webstorePrivate` and
   `chrome.management`). What changes something is done in webstore.js, after a question to the user.
   Derived from electron-chrome-web-store by Samuel Maddock (MIT, see THIRD_PARTY_NOTICES.md). */
(function ({ contextBridge, ipcRenderer }, { app, chrome }) {
  // the store writes "Add to Chrome" on its buttons, and writes them again after each of these questions
  const brand = () => { const f = () => requestAnimationFrame(() => { for (const s of document.querySelectorAll('span')) if (s.innerText.includes('Chrome')) s.innerText = s.innerText.replace('Chrome', app); }); f(); setTimeout(f, 17); };
  const ask = (...a) => ipcRenderer.invoke('store', ...a);
  // installing and removing: only after a click of the user's, and once for each (on a slow connection the page may take a while)
  let click = 0; addEventListener('click', e => { if (e.isTrusted || navigator.userActivation.isActive) click = Date.now(); }, true);
  const asked = async (...a) => { const ok = Date.now() - click < 60000; click = 0; return ok ? ask(...a) : null; };
  const listen = (what, f) => { ipcRenderer.on('store:' + what, (e, x) => f(x)); };

  contextBridge.executeInMainWorld({ args: [ask, asked, listen, brand, chrome], func: (ask, asked, listen, brand, version) => {
    const c = globalThis.chrome ||= {}, runtime = c.runtime ||= {}, words = text => Object.fromEntries(text.split(' ').map(w => [w.toUpperCase(), w]));
    // a function of Chrome's: the answer goes to the callback given last, and to who waits for it
    const call = f => async (...a) => { const cb = typeof a.at(-1) === 'function' ? a.pop() : null, v = await f(...a); if (cb) cb(v); return v; };
    const fail = message => { (c.extension ||= {}).lastError = runtime.lastError = message ? { message } : null; };
    const event = what => { const all = new Set(); listen(what, x => { for (const f of [...all]) f(x); }); return { addListener: f => { all.add(f); }, removeListener: f => { all.delete(f); }, hasListener: f => all.has(f) }; };
    const store = {
      ExtensionInstallStatus: words('blacklisted blocked_by_policy can_request corrupted custodian_approval_required custodian_approval_required_for_installation deprecated_manifest_version disabled enabled force_installed installable request_pending terminated'),
      MV2DeprecationStatus: words('inactive soft_disable warning'), WebGlStatus: words('webgl_allowed webgl_blocked'),
      Result: words('already_installed blacklisted blocked_by_policy blocked_for_child_account feature_disabled icon_error install_error install_in_progress invalid_icon_url invalid_id launch_in_progress manifest_error missing_dependencies success unknown_error unsupported_extension_type user_cancelled user_gesture_required'),
      beginInstallWithManifest3: call(async d => { const r = await asked('install', d) || { result: 'user_gesture_required' }; fail(r.result === 'success' ? '' : r.message); return r.result; }),
      completeInstall: call(() => { brand(); return 'success'; }), getExtensionStatus: call(async (id, manifest) => { const r = await ask('status', id, manifest); brand(); return r; }),
      getFullChromeVersion: call(() => { brand(); return { version_number: version }; }), getWebGLStatus: call(() => ask('webgl'))
    };
    for (const [name, v] of Object.entries({ enableAppLauncher: true, getBrowserLogin: '', getIsLauncherEnabled: true, getMV2DeprecationStatus: 'soft_disable', getReferrerChain: 'EgIIAA==', getStoreLogin: '', install: 'success', isInIncognitoMode: false, isPendingCustodianApproval: false, setStoreLogin: true })) store[name] = call(() => v);
    c.webstorePrivate = store;
    Object.assign(runtime, { lastError: null, getManifest: async () => ({}) });
    Object.assign(c.management ||= {}, {
      onInstalled: event('onInstalled'), onUninstalled: event('onUninstalled'), getAll: call(() => ask('all')), setEnabled: call(() => true),
      uninstall: call(async id => { fail(await asked('remove', id) ? '' : 'The user did not remove it'); })
    });
    // (the store hides its buttons from some systems)
    Object.defineProperty(navigator, 'userAgent', { value: navigator.userAgent.replace(/\([^)]*\)/, '(Macintosh; Intel Mac OS X 10_15_7)') });
  } });
  brand(); if ('navigation' in window) navigation.addEventListener('navigate', brand);
})
