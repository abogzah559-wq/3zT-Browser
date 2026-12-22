'use strict';
/*
 * Runs in every tab (main frame).
 *  - our own pages (file://.../newtab/*.html) get the `tzt` API
 *  - websites get the features that work inside a page, from this isolated world (the page can't touch them):
 *      * dark websites, fingerprinting protection, passkeys, cookie popups, empty ad boxes
 *      * password autofill (click a login field -> pick an account) + offer to save
 *      * on YouTube, TikTok and Instagram: ad blocking and the site features
 */
const { contextBridge, ipcRenderer, webFrame } = require('electron');

// frames inside a page (iframes) only get the passkey fix below; everything else is for the page itself
const SUB = typeof process !== 'undefined' && process.isMainFrame === false;
// human-verification frames (Cloudflare Turnstile, hCaptcha, reCAPTCHA) are left exactly as the engine made them:
// they check the page for any change, and a changed one fails its check after showing the green tick
const CAPTCHA_FRAME = /^(challenges\.cloudflare\.com|([a-z0-9-]+\.)?hcaptcha\.com|www\.recaptcha\.net)$/i.test(location.hostname) ||
  (/^www\.google\.com$/i.test(location.hostname) && /^\/recaptcha\//.test(location.pathname));
const inMainWorld = code => { try { contextBridge.executeInMainWorld({ func: new Function(code) }); } catch (e) { try { webFrame.executeJavaScript(code); } catch (x) {} } };
// a separate world of its own for YouTube rules that must run beside the page (main.js, YTR, can send them as
// 'isolated'; AdGuard's rules do not use it): it sees the page's DOM but not its scripts, and has none of this
// preload's powers (ipcRenderer...)
const UBO_WORLD = 1201;
const SOCIAL_WORLD = 1202;   // the TikTok / Instagram layout (see cfg.view below)
const inUboWorld = code => { try { webFrame.executeJavaScriptInIsolatedWorld(UBO_WORLD, [{ code }]); } catch (e) {} };
// AdGuard's YouTube rules (main.js, YTR): any isolated ones first, then the ones that run in the page itself
const runYtRules = r => { if (!r || !r.main) return false; if (r.isolated) inUboWorld(r.isolated); inMainWorld(r.main); return true; };
/* ================= dark websites =================
   Chromium darkens light pages. One that is dark by itself but does not say so (YouTube's dark theme, for example)
   would get its white parts (volume bar, icons) turned black, so it is told "this page is dark". `state` is what the
   site was last time (darkmode.js) and counts before the first picture. Then the page is looked at when something
   happened that can have changed it - never on a clock - until two looks agree, and `tell` gets the answer.
   'off': nothing is darkened, only tells when the page is on screen. */
function darkMode(state, tell) {
  // ("only dark" and not "dark": Dark Reader takes a page of plain "dark" for one that needs nothing, and leaves)
  // (a frame inherits it: under a plain "light" one it stays see-through where it is, under "only light" it gets a dark ground)
  const DARK = ':root{color-scheme:only dark!important}', RULE = { native: DARK, reader: DARK, light: ':root{color-scheme:only light!important}iframe{color-scheme:light}' };
  const POINTS = [[0.5, 0.5], [0.5, 0.12], [0.2, 0.7], [0.8, 0.7], [0.5, 0.9]];
  // the rule in use now, in a style sheet the page does not see (not one of `cssOrigin: 'user'`: those cannot be removed again)
  let rule = '', key = null;
  const use = r => {
    if (RULE[r] === RULE[rule]) { rule = r; return; }   // (every change is a new look at the whole page for Chromium)
    if (key !== null) webFrame.removeInsertedCSS(key);
    key = RULE[r] ? webFrame.insertCSS(RULE[r]) : null; rule = r;
  };
  use(RULE[state] ? state : '');
  /* a CSS colour (as computed styles write it): [how light it is, 0 to 1; how solid]. null: nothing to see */
  const light = css => {
    const m = /^(rgba?|color|oklab|oklch|lab|lch)\((?:[a-z][\w-]* )?(.*)\)$/.exec(css), n = m && (m[2].replace(/none/g, '0').match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number);
    if (!n || n.length < 3 || n.some(isNaN) || n[3] < 0.5) return null;
    return [/^ok/.test(m[1]) ? n[0] : /^l/.test(m[1]) ? n[0] / 100 : (0.299 * n[0] + 0.587 * n[1] + 0.114 * n[2]) / (m[1] === 'color' ? 1 : 255), n[3] ?? 1];
  };
  const back = el => {
    const s = getComputedStyle(el), own = light(s.backgroundColor); if (own) return own;
    // (a gradient that fades to nothing is the shade under a caption, not a background)
    const mix = (/gradient\(/.test(s.backgroundImage) && s.backgroundImage.match(/\b(rgba?|color|oklab|oklch|lab|lch)\([^()]*\)/g) || []).map(light);
    return mix.length && mix.every(Boolean) ? [0, 1].map(i => mix.reduce((x, y) => x + y[i], 0) / mix.length) : null;
  };
  /* the colour seen at a point: the first solid one, going down. A layer you can see through (the shade of a cookie
     popup) only counts when there is nothing solid under it */
  const behind = els => { let thin = null; for (const el of els) { const c = back(el); if (c && c[1] > 0.9) return c[0]; if (c) thin ??= c[0]; } return thin; };
  // Dark Reader is at work, or still finding out whether it is wanted here: from the start of a page until then it has a
  // dark style of its own there. Not remembered: it can be switched off at any time
  const works = () => { const h = document.documentElement; return !!h && h.hasAttribute('data-darkreader-scheme'); };
  const reader = () => works() || !!(document.head || document.documentElement || document).querySelector(':scope > style.darkreader--fallback');
  // the page says it is dark (its own style counts before its <meta>, as in Chromium)
  const says = () => {
    const was = rule; use(''); const own = getComputedStyle(document.documentElement).colorScheme; use(was);
    return /dark/i.test(own === 'normal' ? (document.querySelector('meta[name="color-scheme"]') || {}).content : own);
  };
  const look = () => {
    if (reader()) return 'reader';
    const body = document.body; if (!body || !innerWidth || !innerHeight || (SUB && (innerWidth < 300 || innerHeight < 150))) return '';
    if (rule !== 'native' && says()) return 'native';
    let dark = 0, lit = 0;
    for (const v of [...POINTS.map(([x, y]) => behind(document.elementsFromPoint(innerWidth * x, innerHeight * y))), behind([body, document.documentElement])]) if (v !== null) { if (v < 0.35) dark++; else lit++; }
    if (dark > lit) return 'native';
    // no colour anywhere: dark text is made for the white of an empty page
    if (!lit && rule === 'native' && (light(getComputedStyle(body).color) || [])[0] > 0.5) return says() ? 'native' : '';
    return rule === 'native' && says() ? 'native' : 'forced';
  };
  const painted = () => document.visibilityState === 'visible' && performance.getEntriesByType('paint').length > 0;
  let seen = '', times = 0, at = 0, timer = 0, told = '';
  const answer = s => { state = s; if (told !== s) tell(told = s); };
  const check = () => {
    timer = 0;
    if (state === 'off') { if (painted()) answer('off'); return; }
    if (state === 'light') { if (document.body) use(says() || reader() ? '' : 'light'); if (painted()) answer('light'); return; }
    const v = look(); if (!v) return;
    if (v !== 'forced') use(v);   // at once; taken back below if the next looks do not agree
    const now = performance.now();
    if (!painted()) return;
    // a site known to be dark is not light because it is still loading, or turns dark by a script a moment later
    const wait = document.readyState === 'complete' ? 4000 : 7000;
    if (v === 'forced' && state === 'native' && now < wait) { timer = setTimeout(check, now < 4000 ? 4000 - now : wait - now); return; }
    if (v !== seen) { seen = v; times = 1; at = now; } else if (now - at > 280) { times++; at = now; }
    if (times < (v === state ? 1 : state === 'native' ? 3 : 2)) { timer = setTimeout(check, 300); return; }
    // (from dark to darkened: Chromium only paints everything anew when the page is "light" in between)
    if (v === 'forced' && rule) { use('light'); getComputedStyle(document.documentElement).colorScheme; }
    use(v === 'forced' ? '' : v); answer(v);
  };
  const soon = ms => { if (!timer) timer = setTimeout(check, ms); };
  ipcRenderer.on('dark:set', (e, s) => { state = s; seen = told = ''; use(RULE[s] ? s : ''); soon(0); });
  // the site may switch its theme later, and Dark Reader comes when it likes: that changes attributes of <html> or <body>
  let begun = false;
  const changed = new MutationObserver(() => { if (!begun && document.documentElement) { begun = true; root(); } if (reader() && rule !== 'reader' && state !== 'light') check(); else soon(250); });
  // its first style goes when it is not wanted: Chromium takes over at once
  let had = false;
  const first = new MutationObserver(() => {
    const was = had; had = reader();
    if (was && !had) { if (rule === 'reader') use(state === 'native' ? 'native' : ''); seen = ''; soon(0); }
    if (works() || !had && document.readyState !== 'loading') first.disconnect(); else if (document.head) first.observe(document.head, { childList: true });
  });
  const watch = el => { if (el) changed.observe(el, { attributes: true, attributeFilter: ['class', 'style', 'dark', 'theme', 'data-theme', 'data-mode', 'data-color-mode', 'data-color-scheme', 'data-bs-theme', 'data-darkreader-scheme'] }); };
  const root = () => { const h = document.documentElement; watch(h); if (h) first.observe(h, { childList: true }); };
  changed.observe(document, { childList: true }); root();   // (<html> itself may still have to come)
  document.addEventListener('DOMContentLoaded', () => { check(); watch(document.documentElement); watch(document.body); }, { once: true });
  addEventListener('load', () => { soon(0); setTimeout(soon, 1000, 0); }, { once: true });
  document.addEventListener('visibilitychange', () => soon(0));
  addEventListener('pageshow', e => { if (e.persisted) told = ''; soon(0); });   // (back from the memory: tell again)
  let calm = 0; addEventListener('resize', () => { clearTimeout(calm); calm = setTimeout(soon, 250, 0); }, { passive: true });
  if (window.navigation) navigation.addEventListener('navigatesuccess', () => { soon(300); setTimeout(soon, 2000, 0); });
  addEventListener('click', () => soon(600), { passive: true, capture: true });   // (a popup that closes)
  // its first and its largest pictures: a page built by scripts is empty until then
  const po = new PerformanceObserver(() => soon(0)); for (const type of ['paint', 'largest-contentful-paint']) po.observe({ type, buffered: true });
}
/* sign-in pages and the "Windows Security" window: see where it is used below.
   mode: 'off'   = passkeys are off (the default): passkey requests are answered "no passkey" at once, so the site
                   carries on with the password. The one exception is a security key used as a second step for an
                   account (the site names the account's key) right after you clicked: that still reaches Windows.
         'on'    = passkeys allowed: only requests you did not ask for are refused (background, or "any passkey" without a click)
         'nofix' = tests only: nothing changed
   ua:   Google's sign-in only: look like Firefox (Google refuses Electron browsers)
   Everything is applied again inside blank frames and windows of the same page (about:blank, window.open), because
   sign-in pages take an untouched copy of navigator.credentials.get from such a frame. The changed functions
   behave like built-in ones toward the page (toString shows the original source, no prototype, can't be "new"ed). */
const pkCode = (mode, ua) => `(() => {
  'use strict';
  const MODE = ${JSON.stringify(mode)}, UA = ${JSON.stringify(ua || '')};
  const fts0 = Function.prototype.toString;
  const src = f => { try { return fts0.call(f); } catch (e) { return 'function () { [native code] }'; } };
  const native = new WeakMap();      // our function -> the source text of the one it replaced
  const done = new WeakSet(), foreign = new WeakSet();
  const same = (f, orig, name) => { native.set(f, src(orig)); try { Object.defineProperty(f, 'name', { value: name || orig.name, configurable: true }); } catch (e) {} try { Object.defineProperty(f, 'length', { value: orig.length, configurable: true }); } catch (e) {} return f; };
  const setFn = (o, k, f) => { const d = o && Object.getOwnPropertyDescriptor(o, k); if (!d || typeof d.value !== 'function') return; try { Object.defineProperty(o, k, { value: same(f(d.value), d.value), configurable: true, writable: true, enumerable: d.enumerable }); } catch (e) {} };
  const setGet = (o, k, f) => { const d = o && Object.getOwnPropertyDescriptor(o, k); if (!d || !d.get) return; try { Object.defineProperty(o, k, Object.assign({}, d, { get: same(f(d.get), d.get) })); } catch (e) {} };
  // methods written as { m() {} } are like built-in ones: no prototype, can't be called with "new"
  const install = w => {
    if (!w || foreign.has(w)) return;
    let realm;   // one per document's global (a frame that loads a new page gets a new one)
    try { realm = w.document && w.Function.prototype; } catch (e) { foreign.add(w); return; }   // another site's frame: its own copy of this runs there
    if (!realm || done.has(realm)) return;
    done.add(realm);
    try {
      // toString of a changed function shows the built-in source (checked by sign-in pages)
      const FP = w.Function.prototype, fts = FP.toString;
      if (!native.has(fts)) {
        const ts = ({ toString() { return native.has(this) ? native.get(this) : fts.call(this); } }).toString;
        native.set(ts, src(fts));
        try { Object.defineProperty(FP, 'toString', { value: ts, configurable: true, writable: true, enumerable: false }); } catch (e) {}
      }
      const DE = w.DOMException, P = w.Promise;
      const no = () => P.reject(new DE('The operation either timed out or was not allowed.', 'NotAllowedError'));
      if (UA) {
        const N = w.Navigator.prototype;
        const val = { userAgent: UA, appVersion: UA.slice(8), vendor: '', userAgentData: undefined, platform: UA.includes('Windows') ? 'Win32' : 'Linux x86_64', oscpu: UA.includes('Windows') ? 'Windows NT 10.0; Win64; x64' : 'Linux x86_64' };
        for (const k of Object.keys(val)) {
          const g = Object.getOwnPropertyDescriptor({ get [k]() { return val[k]; } }, k).get;
          const d = Object.getOwnPropertyDescriptor(N, k);
          if (d && d.get) { same(g, d.get); try { Object.defineProperty(N, k, Object.assign({}, d, { get: g })); } catch (e) {} }
          else { native.set(g, 'function get ' + k + '() { [native code] }'); try { Object.defineProperty(N, k, { get: g, configurable: true, enumerable: true }); } catch (e) {} }
        }
        try { delete w.chrome; } catch (e) {}
        // Chrome's passkeys live inside Chrome and aren't reachable here: straight to the password
        try { Object.defineProperty(w, 'PublicKeyCredential', { value: undefined, configurable: true, writable: true }); } catch (e) {}
      }
      if (MODE !== 'nofix') {
        const CC = w.CredentialsContainer && w.CredentialsContainer.prototype;
        setFn(CC, 'get', orig => ({ get(opts) {
          if (opts && opts.publicKey) {
            const ac = w.navigator.userActivation, youAsked = !!(ac && ac.isActive);
            if (opts.mediation === 'conditional') {
              // the background "passkey autofill" request: waits forever (no list to show), like Chrome when you pick nothing
              return new P((res, rej) => { const s = opts.signal; if (s) { if (s.aborted) return rej(s.reason || new DE('The operation was aborted.', 'AbortError')); s.addEventListener('abort', () => rej(s.reason || new DE('The operation was aborted.', 'AbortError')), { once: true }); } });
            }
            if (UA || opts.mediation === 'immediate') return no();
            // a request for "any passkey" (no account named) or one you didn't ask for (no click or key just before):
            // answered as if you pressed Cancel. Passkeys off: only an account's own security key after a click goes through.
            const named = Array.isArray(opts.publicKey.allowCredentials) && opts.publicKey.allowCredentials.length > 0;
            if (MODE === 'off' ? !(named && youAsked) : (!named && !youAsked)) return no();
          }
          return orig.apply(this, arguments);
        } }).get);
        const PKC = w.PublicKeyCredential;
        if (PKC) {
          setFn(PKC, 'isConditionalMediationAvailable', () => ({ isConditionalMediationAvailable() { return P.resolve(false); } }).isConditionalMediationAvailable);
          if (MODE === 'off') setFn(PKC, 'isUserVerifyingPlatformAuthenticatorAvailable', () => ({ isUserVerifyingPlatformAuthenticatorAvailable() { return P.resolve(false); } }).isUserVerifyingPlatformAuthenticatorAvailable);
          setFn(PKC, 'getClientCapabilities', orig => ({ getClientCapabilities() {
            return orig.apply(this, arguments).then(c => { const o = Object.assign({}, c, { conditionalGet: false }); if (MODE === 'off') { o.passkeyPlatformAuthenticator = false; o.userVerifyingPlatformAuthenticator = false; o.hybridTransport = false; } return o; });
          } }).getClientCapabilities);
        }
      }
      // frames and windows made by this page get the same, the moment the page can reach them
      const kids = () => { try { for (let i = 0; i < w.length; i++) install(w[i]); } catch (e) {} };
      const viaWin = g => ({ f() { const r = g.apply(this == null ? w : this, arguments); try { install(r); } catch (e) {} return r; } }).f;
      const viaDoc = g => ({ f() { const r = g.apply(this, arguments); try { if (r) install(r.defaultView); } catch (e) {} return r; } }).f;
      for (const C of [w.HTMLIFrameElement, w.HTMLFrameElement, w.HTMLObjectElement, w.HTMLEmbedElement]) if (C) { setGet(C.prototype, 'contentWindow', viaWin); setGet(C.prototype, 'contentDocument', viaDoc); if (C.prototype.getSVGDocument) setFn(C.prototype, 'getSVGDocument', viaDoc); }
      setFn(w, 'open', viaWin);
      // window[0] / frames[0]: there is no hook for those, so after anything is added to the page the new frames are covered
      let n = w.length;
      const after = f => ({ f() { const r = f.apply(this, arguments); if (w.length !== n) { n = w.length; kids(); } return r; } }).f;
      const NP = w.Node.prototype, EP = w.Element.prototype, DP = w.Document.prototype;
      for (const k of ['appendChild', 'insertBefore', 'replaceChild']) setFn(NP, k, after);
      for (const k of ['append', 'prepend', 'after', 'before', 'replaceWith', 'replaceChildren', 'insertAdjacentElement', 'insertAdjacentHTML']) setFn(EP, k, after);
      for (const k of ['write', 'writeln']) setFn(DP, k, after);
      for (const k of ['innerHTML', 'outerHTML']) {
        const d = Object.getOwnPropertyDescriptor(EP, k);
        if (d && d.set) { const set0 = d.set; const ns = Object.getOwnPropertyDescriptor({ set [k](v) { set0.call(this, v); if (w.length !== n) { n = w.length; kids(); } } }, k).set; same(ns, set0); try { Object.defineProperty(EP, k, Object.assign({}, d, { set: ns })); } catch (e) {} }
      }
      kids();
    } catch (e) {}
  };
  install(window);
})();`;

/* Fingerprinting protection (light, like Brave's): many trackers recognise a computer by drawing on a hidden
   canvas or rendering a short sound and reading the result back, which differs slightly between computers. Here
   what a page reads back from a canvas that is NOT on the page, and from a sound rendered offline, is changed
   by a few imperceptible values, the same way on the same site and differently on every other site. Canvases on
   the page (drawings, editors, games) and live sound are never touched. The changed functions look built in. */
const fpCode = seed => `(() => {
  'use strict';
  const S = ${seed >>> 0};
  const mix = i => { let x = (S ^ Math.imul((i + 0x9e3779b9) | 0, 0x85ebca6b)) >>> 0; x ^= x >>> 16; x = Math.imul(x, 0x7feb352d); x ^= x >>> 15; x = Math.imul(x, 0x846ca68b); x ^= x >>> 16; return x >>> 0; };
  const fts = Function.prototype.toString, native = new WeakMap();
  const ts = ({ toString() { return native.has(this) ? native.get(this) : fts.call(this); } }).toString;
  native.set(ts, fts.call(fts));
  try { Object.defineProperty(Function.prototype, 'toString', { value: ts, configurable: true, writable: true, enumerable: false }); } catch (e) { return; }
  const wrap = (proto, key, make) => {
    const d = proto && Object.getOwnPropertyDescriptor(proto, key); if (!d || typeof d.value !== 'function') return;
    const f = make(d.value); native.set(f, fts.call(d.value));
    try { Object.defineProperty(f, 'name', { value: d.value.name, configurable: true }); Object.defineProperty(f, 'length', { value: d.value.length, configurable: true }); } catch (e) {}
    try { Object.defineProperty(proto, key, { value: f, configurable: true, writable: true, enumerable: d.enumerable }); } catch (e) {}
  };
  // a few pixels' lowest bit, chosen by the site's number (a change no eye can see)
  const touch = (data, w, h) => {
    const px = (data.length / 4) | 0; if (!px) return;
    const n = Math.min(12, Math.max(1, px >> 6)), used = new Set();   // (twice on one pixel would undo it)
    for (let k = 0; k < n; k++) {
      const r = mix(k + w * 7 + h * 13); let i = r % px, left = px;
      while (data[i * 4 + 3] !== 255 || used.has(i)) { if (!--left) return; i = (i + 1) % px; }   // the next solid one: a see-through pixel keeps no colour
      used.add(i); data[i * 4 + (r >>> 24) % 3] ^= 1;
    }
  };
  const offPage = c => !!c && (typeof OffscreenCanvas !== 'undefined' && c instanceof OffscreenCanvas || !c.isConnected);
  const C2D = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
  const getImageDataOrig = C2D && C2D.getImageData;   // (before it is wrapped: the copy below is changed only once)
  wrap(C2D, 'getImageData', orig => ({ getImageData() {
    const img = orig.apply(this, arguments);
    try { if (offPage(this.canvas) && img.width * img.height <= 1048576) touch(img.data, img.width, img.height); } catch (e) {}
    return img;
  } }).getImageData);
  // a copy with the change, read back the normal way (the page's own canvas stays as it is)
  const copyOf = c => {
    const w = c.width, h = c.height; if (!w || !h || w * h > 1048576 || !getImageDataOrig) return null;
    const t = document.createElement('canvas'); t.width = w; t.height = h;
    const x = t.getContext('2d'); x.drawImage(c, 0, 0);
    const img = getImageDataOrig.call(x, 0, 0, w, h); touch(img.data, w, h); x.putImageData(img, 0, 0);
    return t;
  };
  const HC = window.HTMLCanvasElement && HTMLCanvasElement.prototype;
  for (const key of ['toDataURL', 'toBlob']) wrap(HC, key, orig => ({ [key]() {
    try { if (!this.isConnected) { const t = copyOf(this); if (t) return orig.apply(t, arguments); } } catch (e) {}
    return orig.apply(this, arguments);
  } })[key]);
  // sound rendered offline (never heard): a tiny change to a few samples of its result
  const rendered = new WeakSet(), done = new WeakSet();
  const OAC = window.OfflineAudioContext && OfflineAudioContext.prototype;
  wrap(OAC, 'startRendering', orig => ({ startRendering() {
    const p = orig.apply(this, arguments);
    return p && typeof p.then === 'function' ? p.then(b => { try { rendered.add(b); } catch (e) {} return b; }) : p;
  } }).startRendering);
  const nudge = (buf, ch, data) => {
    if (!rendered.has(buf) || !data || !data.length) return;
    if (done.has(data)) return; done.add(data);
    for (let k = 0; k < 8; k++) { const i = mix(k * 31 + ch) % data.length; data[i] += (mix(k + 99) & 1 ? 1 : -1) * 1e-7; }
  };
  const AB = window.AudioBuffer && AudioBuffer.prototype;
  wrap(AB, 'getChannelData', orig => ({ getChannelData(ch) { const d = orig.apply(this, arguments); try { nudge(this, ch, d); } catch (e) {} return d; } }).getChannelData);
})();`;

/* Browser properties a page can read, aligned with Google Chrome where Electron differs (bot checks compare them):
   - window.chrome: chrome.app, chrome.csi() and chrome.loadTimes(), as on every page in Chrome.
   - unanswered permissions read as "ask" (Notification.permission "default", permissions.query "prompt"), not
     "denied"; the actual request is still handled by main.js (setPermissionRequestHandler).
     look.blocked: the permissions this site was refused permanently.
   Applied to the page and to same-origin frames; replaced functions keep their native appearance. */
const chromeCode = look => `(() => {
  'use strict';
  const BLOCKED = ${JSON.stringify((look && look.blocked) || [])};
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
})();`;

const internal = !SUB && location.protocol === 'file:' && /\/newtab\/(newtab|history|tasks|passwords|settings|downloads|media)\.html$/i.test(decodeURIComponent(location.pathname));
// the reader view shows text taken from a website: it only gets its own article, nothing else of the browser
const readerPage = !SUB && location.protocol === 'file:' && /\/newtab\/reader\.html$/i.test(decodeURIComponent(location.pathname));

/* pop-up blocking (main.js, popupCheck): the link a click or Enter was on, if any. A new tab the page opens to
   another site is let through when it is that link (or the form being sent); one a script opens on a click
   anywhere else is a pop-under ad. Only real input counts (isTrusted). */
if (/^https?:$/.test(location.protocol)) {
  const tell = e => {
    if (!e.isTrusted) return;
    let href = '';
    try {
      for (const n of e.composedPath()) {
        if (!n || !n.tagName) continue;
        if ((n.tagName === 'A' || n.tagName === 'AREA') && typeof n.href === 'string' && n.href) { href = n.href; break; }
        if ((n.tagName === 'BUTTON' || n.tagName === 'INPUT') && n.form) { href = n.formAction || n.form.action || ''; break; }
      }
    } catch (x) {}
    ipcRenderer.send('pop:gesture', String(href).slice(0, 2048));
  };
  addEventListener('pointerdown', tell, true);
  addEventListener('keydown', e => { if (e.key === 'Enter') tell(e); }, true);
}

/* Empty ad slots. When the blocker stops an ad's picture or frame, the page would keep the box it made for it
   (a grey frame, sometimes with the ad's title under it). Such boxes are folded away, as uBlock Origin does:
   - a picture or frame the blocker stopped (main.js sends its address) is hidden, with the wrappers that held
     nothing else;
   - in the top page, a frame without an address that a script from another site wrote next to itself (how ad
     networks place their slots), whose inside still shows no picture or video a few seconds later.
   A user style marks them (attribute data-zt-fold), so the page's own !important styles cannot show them again. */
const FOLD = (() => {
  if (!/^https?:$/.test(location.protocol) || CAPTCHA_FRAME) return null;
  let css = false;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'NOSCRIPT', 'TEMPLATE', 'META']);
  const area = e => { const r = e.getBoundingClientRect(); return r.width * r.height; };
  const big = () => innerWidth * innerHeight * 0.5;
  // nothing else to see in p besides `keep`
  const onlyHolds = (p, keep) => {
    if (!p || p === document.body || p === document.documentElement || /^(MAIN|ARTICLE|BODY|HTML)$/.test(p.tagName) || area(p) > big()) return false;
    for (const n of p.childNodes) if (n.nodeType === 3 && n.textContent.trim()) return false;
    for (const c of p.children) {
      if (c === keep || SKIP.has(c.tagName) || c.hasAttribute('data-zt-fold')) continue;
      if (area(c) < 4 && !c.textContent.trim()) continue;
      return false;
    }
    return true;
  };
  const fold = el => {
    if (!el || el.hasAttribute('data-zt-fold') || area(el) > big()) return;
    if (!css) { css = true; try { webFrame.insertCSS('[data-zt-fold]{display:none!important}', { cssOrigin: 'user' }); } catch (e) {} }
    el.setAttribute('data-zt-fold', '');
    for (let p = el.parentElement, i = 0; i < 3 && onlyHolds(p, el); el = p, p = p.parentElement, i++) p.setAttribute('data-zt-fold', '');
  };
  const recent = [];   // stopped addresses whose element may not be in the page yet
  const abs = u => { try { return new URL(u, location.href).href; } catch (e) { return ''; } };
  const sweepBlocked = () => {
    if (!recent.length || !document.body) return;
    const set = new Set(recent);
    for (const el of document.querySelectorAll('img[src], iframe[src], embed[src]')) if (!el.hasAttribute('data-zt-fold') && set.has(abs(el.getAttribute('src')))) fold(el);
  };
  let FOLD_T = 0;
  ipcRenderer.on('ad:blocked', (e, url) => {
    if (typeof url !== 'string') return;
    recent.push(url); if (recent.length > 200) recent.shift();
    if (document.readyState === 'loading') return;
    clearTimeout(FOLD_T); FOLD_T = setTimeout(sweepBlocked, 50);
  });
  // the top page: empty slots made by a script from another site
  const siteOf = h => String(h || '').toLowerCase().split('.').slice(-2).join('.');
  const mySite = siteOf(location.hostname);
  const seen = new WeakMap();
  const madeByOtherSite = f => {
    for (let p = f.parentElement, i = 0; p && i < 2; p = p.parentElement, i++)
      for (const s of p.querySelectorAll(':scope > script[src]')) { try { if (siteOf(new URL(s.src).hostname) !== mySite) return true; } catch (e) {} }
    return false;
  };
  const shows = doc => {
    let n = 0;
    for (const m of doc.querySelectorAll('img, video, canvas, iframe, svg, picture, embed, object')) {
      const r = m.getBoundingClientRect(); if (r.width < 60 || r.height < 40) continue;
      if (m.tagName === 'IMG' && !(m.complete && m.naturalWidth > 0)) continue;
      return true;
    }
    for (const el of doc.body.querySelectorAll('*')) {
      if (++n > 400) return true;   // a real page, not an ad slot
      const r = el.getBoundingClientRect(); if (r.width < 60 || r.height < 40) continue;
      const bg = (doc.defaultView || window).getComputedStyle(el).backgroundImage; if (bg && bg !== 'none' && /url\(/.test(bg)) return true;
    }
    return false;
  };
  const emptySlot = f => {
    const src = (f.getAttribute('src') || '').trim();
    if (src && !/^(about:blank|javascript:)/i.test(src)) return false;
    const r = f.getBoundingClientRect(); if (r.width < 80 || r.height < 40) return false;
    if (!madeByOtherSite(f)) return false;
    let doc = null; try { doc = f.contentDocument; } catch (e) {}
    if (!doc || !doc.body || doc.designMode === 'on' || doc.body.isContentEditable) return false;
    return !shows(doc);
  };
  /* the boxes a site keeps for Google's and Taboola's ads: their scripts are stopped, so the box stays empty and
     only leaves a blank space (often with a dark or grey background) where the ad was meant to be */
  const SLOT = '[id^="div-gpt-ad"], ins.adsbygoogle, [id^="google_ads_iframe_"], [data-google-query-id], [id^="taboola-"], .trc_related_container';
  const holdsSomething = el => {
    if ((el.innerText || '').trim().length > 40) return true;
    for (const m of el.querySelectorAll('img, video, canvas, iframe, embed, object, picture')) {
      const r = m.getBoundingClientRect(); if (r.width < 30 || r.height < 20) continue;
      if (m.tagName === 'IMG' && !(m.complete && m.naturalWidth > 0)) continue;
      if (m.tagName === 'IFRAME' && !emptySlotFrame(m)) return true;
      if (m.tagName !== 'IFRAME') return true;
    }
    return false;
  };
  const emptySlotFrame = f => {
    const src = (f.getAttribute('src') || '').trim();
    if (/^https?:\/\/([\w-]+\.)*(googlesyndication\.com|doubleclick\.net|googleadservices\.com)\//i.test(src)) return true;   // an ad frame (stopped by the blocker)
    if (src && !/^(about:blank|javascript:)/i.test(src)) return false;
    let doc = null; try { doc = f.contentDocument; } catch (e) { return false; }
    return !doc || !doc.body || !shows(doc);
  };
  const scanSlots = () => {
    if (!document.body) return;
    const now = Date.now();
    for (const f of document.getElementsByTagName('iframe')) {
      if (f.hasAttribute('data-zt-fold')) continue;
      if (!seen.has(f)) { seen.set(f, now); continue; }
      if (now - seen.get(f) >= 2000 && emptySlot(f)) fold(f);
    }
    for (const el of document.querySelectorAll(SLOT)) {
      if (el.hasAttribute('data-zt-fold') || el.closest('[data-zt-fold]')) continue;
      if (!seen.has(el)) { seen.set(el, now); continue; }
      if (now - seen.get(el) >= 2000 && !holdsSomething(el)) fold(el);
    }
  };
  return { sweepBlocked, scanSlots };
})();

if (SUB) {
  // a sign-in box embedded from another site must not open Windows' passkey window by itself either
  if (/^https?:$/.test(location.protocol) && !CAPTCHA_FRAME) {
    const arg = (Array.isArray(process.argv) ? process.argv : []).find(x => x.startsWith('--3zt-pk='));
    const mode = arg ? arg.slice(9) : 'off';
    let ua = '';
    if (/^accounts\.(google|youtube)\.com$/i.test(location.hostname)) try { ua = ipcRenderer.sendSync('signin:ua'); } catch (e) {}
    if (mode !== 'nofix' || ua) inMainWorld(pkCode(mode, ua));
    let top = {}; try { top = ipcRenderer.sendSync('frame:cfg') || {}; } catch (e) {}
    if (top.fp) inMainWorld(fpCode(top.fp));
    { let k = null; try { k = ipcRenderer.sendSync('site:look'); } catch (e) {} inMainWorld(chromeCode(k)); }
    // a YouTube player embedded in another site: AdGuard's YouTube rules too (see main.js, YTR)
    if (/(^|\.)youtube(-nocookie)?\.com$/i.test(location.hostname)) {
      let st = null; try { st = ipcRenderer.sendSync('yt:adblock'); } catch (e) {}
      if (st && st.on && st.rules) { let r = null; try { r = ipcRenderer.sendSync('yt:rules'); } catch (e) {} runYtRules(r); }
    }
    if (top.dark) darkMode(top.dark, () => {});
  } else if (location.protocol === 'about:') {   // written by the page itself: as it was made when the page is
    let on = false; const made = () => { if (!on) { on = true; darkMode('light', () => {}); } };
    try { if (getComputedStyle(parent.document.documentElement).colorScheme === 'only light') made(); } catch (e) {}
    ipcRenderer.on('dark:set', (e, s) => { if (s === 'light') made(); });
  }
} else if (readerPage) {
  contextBridge.exposeInMainWorld('tzt', { readerGet: k => ipcRenderer.invoke('reader:get', String(k || '').slice(0, 64)) });
} else if (internal) {
  contextBridge.exposeInMainWorld('tzt', {
    getBookmarks: () => ipcRenderer.invoke('bm:get'),
    favicons: urls => ipcRenderer.invoke('fav:get', urls),
    searchHistory: (text, max) => ipcRenderer.invoke('history:search', text, max),
    deleteHistory: url => ipcRenderer.invoke('history:delete', url),
    clearHistory: () => ipcRenderer.invoke('history:clear'),
    suggest: (q, hl) => ipcRenderer.invoke('suggest', q, hl),
    getLang: () => ipcRenderer.invoke('lang:get'),
    setLang: l => ipcRenderer.send('set', 'lang', l),
    onLang: fn => ipcRenderer.on('lang', (e, l) => fn(l)),
    takeImport: () => ipcRenderer.invoke('ntp:take'),
    onImportReady: fn => ipcRenderer.on('import-ready', () => fn()),
    onStrip: fn => ipcRenderer.on('strip', (e, h) => fn(h)),
    note: text => ipcRenderer.send('note', text),
    tasks: () => ipcRenderer.invoke('tasks:get'),
    sleepTab: id => ipcRenderer.invoke('tasks:sleep', id),
    pwList: () => ipcRenderer.invoke('pw:list'),
    pwReveal: id => ipcRenderer.invoke('pw:reveal', id),
    pwDelete: id => ipcRenderer.invoke('pw:delete', id),
    pwImport: () => ipcRenderer.invoke('pw:import'),
    pwDeleteFile: f => ipcRenderer.invoke('pw:deleteFile', f),
    pwUnnever: s => ipcRenderer.invoke('pw:unnever', s),
    // settings page
    settings: () => ipcRenderer.invoke('settings:get'),
    set: (k, v) => ipcRenderer.send('set', k, v),
    act: (cmd, arg) => ipcRenderer.invoke('settings:act', cmd, arg),
    onSettings: fn => ipcRenderer.on('settings:changed', () => fn()),
    // downloads page
    dlList: () => ipcRenderer.invoke('dl:list'),
    dlAct: (id, cmd) => ipcRenderer.invoke('dl:act', id, cmd),
    dlClear: () => ipcRenderer.invoke('dl:clear'),
    dlFolder: () => ipcRenderer.invoke('dl:folder'),
    dlIcon: id => ipcRenderer.invoke('dl:icon', id),
    onDl: fn => ipcRenderer.on('dl:changed', () => fn()),
    dlDrag: id => ipcRenderer.send('dl:drag', id),
    // built-in media downloader (downloads page)
    mediaTake: () => ipcRenderer.invoke('media:take'),
    mediaInfo: url => ipcRenderer.invoke('media:info', url),
    mediaWindow: () => ipcRenderer.send('media:window'),
    win: cmd => ipcRenderer.send('win', cmd),
    onWinLook: fn => ipcRenderer.on('win:look', (e, look) => fn(look)),
    mediaList: () => ipcRenderer.invoke('media:list'),
    mediaStart: o => ipcRenderer.invoke('media:start', o),
    mediaCancel: id => ipcRenderer.invoke('media:cancel', id),
    mediaSave: (id, idx) => ipcRenderer.invoke('media:save', id, idx),
    mediaTrim: (id, o) => ipcRenderer.invoke('media:trim', id, o),
    mediaTrimFile: (id, o) => ipcRenderer.invoke('media:trimFile', id, o),
    mediaTrimCancel: id => ipcRenderer.invoke('media:trimCancel', id),
    mediaUpdate: () => ipcRenderer.invoke('media:update'),
    mediaShow: f => ipcRenderer.invoke('media:show', f),
    mediaFolder: choose => ipcRenderer.invoke('media:folder', !!choose),
    onMedia: fn => ipcRenderer.on('media:changed', () => fn()),
    onMediaUrl: fn => ipcRenderer.on('media:url', (e, u) => fn(u)),
    onTrimPct: fn => ipcRenderer.on('media:trimPct', (e, id, pc) => fn(id, pc))
  });
} else if (/^https?:$/.test(location.protocol)) {
  /* ================= names pages give their downloads (<a download="…">) =================
     Electron replaces any name that is not plain English with "download"; the name is passed along here. */
  (() => {
    // sent synchronously: the browser must know the name before the download it starts arrives
    const tell = (href, name) => { if (href && name && /[^\x20-\x7e]/.test(name)) { try { ipcRenderer.sendSync('dl:name', { href: String(href), name: String(name) }); } catch (e) {} } };
    addEventListener('click', e => { const a = e.target && e.target.closest && e.target.closest('a[download]'); if (a) tell(a.href, a.getAttribute('download')); }, true);
    // anchors made in script and clicked without being added to the page
    document.addEventListener('__3zt_dl', e => { try { const d = JSON.parse(e.detail); tell(d.href, d.name); } catch (x) {} });
    inMainWorld(`(() => {
      const orig = HTMLAnchorElement.prototype.click;
      Object.defineProperty(HTMLAnchorElement.prototype, 'click', { configurable: true, writable: true, value: function click() {
        try { if (this.hasAttribute('download')) document.dispatchEvent(new CustomEvent('__3zt_dl', { detail: JSON.stringify({ href: this.href, name: this.getAttribute('download') }) })); } catch (e) {}
        return orig.apply(this, arguments);
      } });
    })();`);
  })();

  /* ================= a real video on this page? (shows the download button in the address bar) ================= */
  (() => {
    let told = false;
    const look = v => {
      if (told || !v || v.tagName !== 'VIDEO') return;
      const d = v.duration, r = v.getBoundingClientRect();
      if ((d >= 5 || d === Infinity) && r.width >= 200 && r.height >= 110) { told = true; ipcRenderer.send('media:seen'); }
    };
    // media events don't bubble, but a capturing listener on the window sees them
    for (const ev of ['loadedmetadata', 'play', 'durationchange']) addEventListener(ev, e => look(e.target), { capture: true, passive: true });
    addEventListener('load', () => setTimeout(() => { for (const v of document.querySelectorAll('video')) look(v); }, 1500), { once: true });
  })();

  /* ================= faster clicks: while the mouse is on a link, connect to its site
     (address lookup + secure connection are done before you click, like Chrome) ================= */
  (() => {
    const seen = new Set(); let t = 0;
    const warm = a => {
      let u; try { u = new URL(a.href, location.href); } catch (e) { return; }
      if (!/^https?:$/.test(u.protocol) || u.origin === location.origin || seen.has(u.origin)) return;
      seen.add(u.origin); if (seen.size > 80) seen.clear();
      ipcRenderer.send('net:warm', u.origin);
    };
    const link = e => (e.target && e.target.closest ? e.target.closest('a[href]') : null);
    addEventListener('pointerover', e => { if (!e.isTrusted) return; clearTimeout(t); const a = link(e); if (a) t = setTimeout(() => warm(a), 60); }, { capture: true, passive: true });
    addEventListener('pointerdown', e => { if (!e.isTrusted) return; const a = link(e); if (a) warm(a); }, { capture: true, passive: true });
  })();
  /* ================= YouTube ad blocking ================= */
  if (/(^|\.)youtube\.com$/i.test(location.hostname)) {
    let st = { on: false, rules: false };
    try { st = ipcRenderer.sendSync('yt:adblock') || st; } catch (e) {}
    const on = !!st.on;
    // AdGuard's YouTube rules (main.js, YTR), kept up to date: they replace the built-in data cleaning below
    let rules = false;
    if (on && st.rules) { try { rules = runYtRules(ipcRenderer.sendSync('yt:rules')); } catch (e) {} }
    if (on) {
      const code = `(() => {
        const RULES = ${rules ? 'true' : 'false'};
        // what we replace must still look built in: YouTube checks Function.prototype.toString to spot blockers
        const native = new WeakMap();
        const fts = Function.prototype.toString;
        const ts = function toString() { return native.has(this) ? native.get(this) : fts.call(this); };
        native.set(ts, fts.call(fts));
        if (!RULES) Function.prototype.toString = ts;
        const disguise = (f, orig) => { native.set(f, fts.call(orig)); try { Object.defineProperty(f, 'name', { value: orig.name }); } catch (e) {} return f; };
        // the "Ad blockers are not allowed" popup: YouTube decides with these flags (uBlock Origin sets the same ones)
        const fixed = (obj, key, value) => { try { Object.defineProperty(obj, key, { configurable: true, get() { return value; }, set() {} }); } catch (e) {} };
        if (!RULES) fixed(Object.prototype, 'adBlocksFound', 0);
        // not 'hasAllowedInstreamAd': forcing it on every object stops YouTube from drawing the suggested videos
        const noPopup = () => { try { const p = window.yt && yt.config_ && yt.config_.openPopupConfig; if (p && p.supportedPopups) p.supportedPopups.adBlockMessageViewModel = false; } catch (e) {} };
        if (!RULES) { noPopup(); const np = setInterval(noPopup, 200); setTimeout(() => clearInterval(np), 30000); }
        const KEYS = ['adPlacements', 'adSlots', 'playerAds', 'adBreakHeartbeatParams'];
        const clean = o => {
          try {
            if (!o || typeof o !== 'object') return o;
            for (const k of KEYS) if (k in o) delete o[k];
            if (o.playerResponse && typeof o.playerResponse === 'object') for (const k of KEYS) delete o.playerResponse[k];
            if (Array.isArray(o)) for (const x of o) if (x && x.playerResponse) for (const k of KEYS) delete x.playerResponse[k];
          } catch (e) {}
          return o;
        };
        if (!RULES) {   // (AdGuard's rules do this their own way, which YouTube does not notice)
          const jp = JSON.parse;
          JSON.parse = disguise(function parse() { return clean(jp.apply(this, arguments)); }, jp);
          const rj = Response.prototype.json;
          Response.prototype.json = disguise(function json() { return rj.apply(this, arguments).then(clean); }, rj);
          let pr;
          try { Object.defineProperty(window, 'ytInitialPlayerResponse', { configurable: true, get() { return pr; }, set(v) { pr = clean(v); } }); } catch (e) {}
        }
        // anything that still slips through: mute, fast-forward, press "skip" (not with AdGuard's rules:
        // they handle it, and jumping a video to its end while YouTube switches to the next one stalls autoplay)
        let muted = null;
        if (!RULES) setInterval(() => {
          // if the popup still opens: close it and keep the video playing
          const enf = document.querySelector('ytd-enforcement-message-view-model');
          if (enf) {
            const d = enf.closest('tp-yt-paper-dialog'); if (d) d.remove(); else enf.remove();
            document.querySelectorAll('tp-yt-iron-overlay-backdrop').forEach(x => x.remove());
            const v0 = document.querySelector('#movie_player video'); if (v0 && v0.paused) v0.play().catch(() => {});
          }
          const p = document.querySelector('#movie_player'); if (!p) return;
          const v = p.querySelector('video');
          if (p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting')) {
            if (v) { if (muted === null) muted = v.muted; v.muted = true; if (isFinite(v.duration) && v.duration > 0) v.currentTime = v.duration; v.playbackRate = 16; }
            const b = document.querySelector('.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, button[id^="skip-button"]');
            if (b) b.click();
          } else if (muted !== null && v) { v.muted = muted; muted = null; if (v.playbackRate === 16) v.playbackRate = 1; }
        }, 250);
      })();`;
      inMainWorld(code);
      const css = `ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer, ytd-banner-promo-renderer, ytd-promoted-sparkles-web-renderer,
        ytd-promoted-video-renderer, ytd-display-ad-renderer, ytd-compact-promoted-video-renderer, ytd-action-companion-ad-renderer,
        ytd-player-legacy-desktop-watch-ads-renderer, ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"],
        #masthead-ad, #player-ads, .ytp-ad-overlay-container, .ytp-ad-message-container, ytd-merch-shelf-renderer,
        ytd-rich-item-renderer:has(ytd-ad-slot-renderer), ytd-rich-section-renderer:has(ytd-statement-banner-renderer),
        tp-yt-paper-dialog:has(ytd-enforcement-message-view-model), ytd-enforcement-message-view-model,
        body:has(ytd-enforcement-message-view-model) tp-yt-iron-overlay-backdrop { display: none !important; }`;
      // with AdGuard's rules only the feed's ad boxes are hidden (the ones EasyList hides): YouTube checks
      // whether the player's ad boxes were hidden, and then pauses the video behind an "ad blockers are not
      // allowed" message, which the full list above would also hide (a video paused for no visible reason)
      const feedCss = `ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer, ytd-banner-promo-renderer, ytd-promoted-sparkles-web-renderer,
        ytd-promoted-video-renderer, ytd-display-ad-renderer, ytd-compact-promoted-video-renderer, ytd-search-pyv-renderer,
        ytd-rich-item-renderer:has(> #content > ytd-ad-slot-renderer), ytd-rich-section-renderer:has(ytd-statement-banner-renderer),
        ytd-merch-shelf-renderer, #shopping-timely-shelf, yt-overlay-product-sticker, ytd-rich-grid-renderer > #masthead-ad,
        #shorts-inner-container > .ytd-shorts:has(> .ytd-reel-video-renderer > ytd-ad-slot-renderer) { display: none !important; }`;
      try { webFrame.insertCSS(rules ? feedCss : css); } catch (e) {}
    }
  }

  /* ================= built-in site features ================= */
  let cfg = {};
  try { cfg = ipcRenderer.sendSync('site:cfg', location.hostname) || {}; } catch (e) {}

  darkMode(cfg.dark || 'off', s => ipcRenderer.send('dark:is', s, /html/.test(document.contentType)));   // (a picture's own page says nothing about its site)
  /* --- fingerprinting protection (fpCode above) --- */
  if (cfg.fp) inMainWorld(fpCode(cfg.fp));
  /* --- what the page reads about the browser, as in Chrome (chromeCode above) --- */
  { let k = null; try { k = ipcRenderer.sendSync('site:look'); } catch (e) {} inMainWorld(chromeCode(k)); }

  /* --- YouTube keeps playing: after a while without mouse or keyboard it pauses ("Video paused. Continue
     watching?"), often right as the next video of a playlist or autoplay starts. Its idle clock (_lact) is kept
     fresh, and if the question still comes up while a video was playing, it is answered and the video goes on.
     A question that comes after you paused or clicked yourself (e.g. "Remove from playlist?") is left alone. --- */
  if (/(^|\.)youtube\.com$/i.test(location.hostname) || cfg.ytTest) inMainWorld(`(() => {
    const fresh = () => { try { window._lact = Date.now(); } catch (e) {} };
    fresh(); setInterval(fresh, 30000);
    // who paused last: you (a click or key just before) or the page by itself
    let you = 0, selfPause = false;
    for (const t of ['pointerdown', 'keydown']) addEventListener(t, e => { if (e.isTrusted) { you = Date.now(); selfPause = false; } }, true);
    document.addEventListener('pause', () => { selfPause = Date.now() - you > 2000; }, true);
    document.addEventListener('playing', () => { selfPause = false; }, true);
    const shown = el => { const b = el && el.closest('tp-yt-paper-dialog, ytmusic-popup-container, ytd-popup-container'); return !!el && el.getClientRects().length > 0 && (!b || getComputedStyle(b).display !== 'none'); };
    setInterval(() => {
      const music = document.querySelector('ytmusic-you-there-renderer');
      const dlg = music || document.querySelector('ytd-popup-container yt-confirm-dialog-renderer');
      if (!dlg || !shown(dlg)) return;
      const v = document.querySelector('#movie_player video, ytmusic-player video, video');
      // only the idle question: it pauses a video that was playing a moment ago, with no click or key from you
      if (!music && !(v && v.paused && selfPause)) return;
      const b = dlg.querySelector('#confirm-button button') || dlg.querySelector('#confirm-button') || dlg.querySelector('button');   // (the real button inside, not its wrapper)
      if (b) b.click();
      fresh();
      if (v && v.paused) v.play().catch(() => {});
    }, 700);
  })();`);

  /* --- empty ad slots (FOLD above): looked for while the page settles, then when it changes. A hidden tab
     is only looked at twice (once loaded, or left), so that they are gone by the time it is shown --- */
  if (cfg.collapse && FOLD) {
    let n = 0, t = 0, iv = 0;
    const tick = () => { FOLD.sweepBlocked(); FOLD.scanSlots(); };
    const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => { tick(); setTimeout(tick, 2200); }, 500); });
    const go = () => {
      clearInterval(iv); mo.disconnect();
      if (document.hidden) { if (document.readyState === 'complete') for (const ms of [500, 3500]) setTimeout(tick, ms); return; }
      tick(); if (n < 30) iv = setInterval(() => { tick(); if (++n >= 30) clearInterval(iv); }, 1000);   // the first 30 seconds
      if (document.readyState !== 'loading') mo.observe(document.documentElement, { childList: true, subtree: true });
    };
    go(); for (const ev of ['visibilitychange', 'DOMContentLoaded']) document.addEventListener(ev, go);
    addEventListener('load', () => { if (document.hidden) go(); }, { once: true });
  }

  /* --- Twitch ads (TwitchAdSolutions "vaft", runs before Twitch's own player) --- */
  if (cfg.twitch) {
    let c = ''; try { c = ipcRenderer.sendSync('site:code', 'twitch'); } catch (e) {} if (c) inMainWorld(c);
    // the video ad tile Twitch puts among the live channels of its browse pages
    try { webFrame.insertCSS('#directory-rectangle{display:none!important}'); } catch (e) {}
  }

  /* --- TikTok / Instagram: the highest quality the site sends, and no sponsored posts ---
     Both sites send every quality of a video with its details and let their player pick one, usually a low one
     for a browser window. Here the details are changed before the player reads them, so only the highest quality
     this computer can play is left: TikTok's list of streams (bitrateInfo, playAddr), Instagram's DASH list
     (video_dash_manifest) and plain file list (video_versions). With the ad blocker on, the sponsored posts the
     sites mix into their feeds are taken out of the same data (TikTok: isAd; Instagram: ad_id, injected, ad), so
     they never show and nothing is left blank. Nothing else is touched, and only on these two sites.
     JSON.parse and Response.json are wrapped with a Proxy: to the page they are still the built-in functions. */
  if (cfg.social && (cfg.social.site === 'tiktok' || cfg.social.site === 'instagram')) inMainWorld(`(() => {
    const SITE = ${JSON.stringify(cfg.social.site)}, HQ = ${!!cfg.social.hq}, ADS = ${!!cfg.social.ads};
    const can = (mime, codecs) => { try { return window.MediaSource ? MediaSource.isTypeSupported(mime + '; codecs="' + codecs + '"') : true; } catch (e) { return true; } };
    let hevc = null;
    const hevcOk = () => (hevc === null ? (hevc = can('video/mp4', 'hvc1.1.6.L120.90') || can('video/mp4', 'hev1.1.6.L120.90')) : hevc);
    /* TikTok: { video: { playAddr, PlayAddrStruct, bitrateInfo: [{ Bitrate, CodecType, PlayAddr: { UrlList, Width, Height } }] } } */
    const side = b => { const p = b.PlayAddr || {}; return Math.min(+p.Width || 0, +p.Height || 0) || +p.Height || 0; };
    const tiktok = v => {
      const list = v.bitrateInfo.filter(b => b && b.PlayAddr && Array.isArray(b.PlayAddr.UrlList) && b.PlayAddr.UrlList.length
        && (!/265|hevc|bytevc1/i.test(String(b.CodecType || '')) || hevcOk()));
      if (!list.length) return;
      list.sort((a, b) => side(b) - side(a) || (+b.Bitrate || 0) - (+a.Bitrate || 0));
      const top = side(list[0]);
      if (!(top > 0)) return;
      const best = list[0];
      v.bitrateInfo = list.filter(b => side(b) === top);   // the same size only (other codecs of it stay as a fallback)
      v.playAddr = best.PlayAddr.UrlList[0];
      if (v.PlayAddrStruct && typeof v.PlayAddrStruct === 'object') v.PlayAddrStruct = best.PlayAddr;
      if (best.PlayAddr.Width && best.PlayAddr.Height) { v.width = best.PlayAddr.Width; v.height = best.PlayAddr.Height; }
      if (best.Bitrate) v.bitrate = best.Bitrate;
      if (typeof v.definition === 'string' && best.GearName) { const m = /(\\d{3,4})/.exec(best.GearName); if (m) v.definition = m[1] + 'p'; }
    };
    /* Instagram: the DASH list keeps one video stream, the largest this computer can play */
    const mpd = text => {
      try {
        const doc = new DOMParser().parseFromString(text, 'application/xml');
        if (doc.getElementsByTagName('parsererror').length) return text;
        let changed = false;
        for (const as of [...doc.getElementsByTagName('AdaptationSet')]) {
          const reps = [...as.getElementsByTagName('Representation')];
          const type = (as.getAttribute('contentType') || '') + ' ' + (as.getAttribute('mimeType') || '') + ' ' + reps.map(r => r.getAttribute('mimeType') || '').join(' ');
          if (reps.length < 2 || !/video/i.test(type)) continue;
          const ok = reps.filter(r => { const c = r.getAttribute('codecs') || as.getAttribute('codecs'); return !c || can(r.getAttribute('mimeType') || as.getAttribute('mimeType') || 'video/mp4', c); });
          const area = r => (+r.getAttribute('width') || +as.getAttribute('width') || 0) * (+r.getAttribute('height') || +as.getAttribute('height') || 0);
          ok.sort((a, b) => area(b) - area(a) || (+b.getAttribute('bandwidth') || 0) - (+a.getAttribute('bandwidth') || 0));
          if (!ok[0]) continue;
          for (const r of reps) if (r !== ok[0]) { r.remove(); changed = true; }
        }
        return changed ? new XMLSerializer().serializeToString(doc) : text;
      } catch (e) { return text; }
    };
    const insta = o => {
      if (typeof o.video_dash_manifest === 'string' && o.video_dash_manifest.indexOf('<MPD') >= 0) o.video_dash_manifest = mpd(o.video_dash_manifest);
      if (Array.isArray(o.video_versions) && o.video_versions.length > 1)
        o.video_versions = o.video_versions.slice().sort((a, b) => ((b && b.width) || 0) * ((b && b.height) || 0) - ((a && a.width) || 0) * ((a && a.height) || 0));
    };
    /* a sponsored post (checked on the post and on what wraps it in a list) */
    const adObj = o => !!o && typeof o === 'object' && (SITE === 'tiktok'
      ? o.isAd === true || o.is_ad === true || (o.adAuthorization === true && !!o.adLabelVersion)
      : !!o.ad_id || o.is_ad === true || (!!o.injected && typeof o.injected === 'object') || (!!o.ad && typeof o.ad === 'object' && !Array.isArray(o.ad) && Object.keys(o.ad).length > 0));
    const isAd = e => adObj(e) || (!!e && typeof e === 'object' && (adObj(e.item) || adObj(e.itemStruct) || adObj(e.node) || adObj(e.media) || (e.node && adObj(e.node.media))));
    const walk = (o, depth) => {
      if (!o || typeof o !== 'object' || depth > 40) return;
      if (Array.isArray(o)) {
        if (ADS) for (let i = o.length - 1; i >= 0; i--) if (isAd(o[i])) o.splice(i, 1);
        for (let i = 0; i < o.length; i++) walk(o[i], depth + 1);
        return;
      }
      if (HQ) {
        if (SITE === 'tiktok') { if (o.video && typeof o.video === 'object' && Array.isArray(o.video.bitrateInfo)) try { tiktok(o.video); } catch (e) {} }
        else if ('video_dash_manifest' in o || 'video_versions' in o) try { insta(o); } catch (e) {}
      }
      for (const k in o) { const x = o[k]; if (x && typeof x === 'object') walk(x, depth + 1); }
    };
    const KEYS = SITE === 'tiktok' ? ['bitrateInfo', 'isAd'] : ['video_', 'ad_id', '"injected"', '"ad"'];
    const fix = o => { try { walk(o, 0); } catch (e) {} return o; };
    JSON.parse = new Proxy(JSON.parse, { apply(f, self, args) {
      const r = Reflect.apply(f, self, args);
      const s = args[0];
      return typeof s === 'string' && s.length > 64 && KEYS.some(k => s.indexOf(k) >= 0) ? fix(r) : r;
    } });
    Response.prototype.json = new Proxy(Response.prototype.json, { apply(f, self, args) { return Reflect.apply(f, self, args).then(fix); } });
  })();`);

  /* --- TikTok / Instagram layout (src/inject/social-view.*): the action buttons and caption in a fixed corner,
     hidden until the eye button is pressed; the arrows at the screen's left edge. Its own isolated world: it sees the
     page's elements but not its scripts, and has none of this preload's powers. --- */
  if (cfg.view) {
    let css = '', code = '';
    try { css = ipcRenderer.sendSync('site:code', 'socialCss'); code = ipcRenderer.sendSync('site:code', 'socialView'); } catch (e) {}
    if (css) try { webFrame.insertCSS(css); } catch (e) {}
    // (it needs the page's root element, which does not exist yet when this preload starts)
    const run = () => { try { webFrame.executeJavaScriptInIsolatedWorld(SOCIAL_WORLD, [{ code }]); } catch (e) {} };
    if (code && document.documentElement) run();
    else if (code) { const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); run(); } }); mo.observe(document, { childList: true }); }
  }

  /* --- sign-in pages and the "Windows Security" window ---
     Many sign-in pages (Google, Microsoft, GitHub...) ask for a passkey in the background as soon as they open
     (navigator.credentials.get with mediation "conditional"), so Chrome can offer saved passkeys in the
     username box. Electron has no such list: it hands that background request straight to Windows, which opens
     its "Windows Security" window (Windows Hello / security key / phone) without any user action.
     Sites are therefore told "no passkey autofill" and background requests wait, as in Chrome when no passkey is
     picked. Immediate requests (Google's sign-in, the "immediate" mode) are answered "no passkey" unless the user
     just clicked or the site names the account. A passkey the user asks for ("Sign in with a passkey", "Use a
     security key") still opens the Windows window.
     Passkeys are off unless enabled in Settings; Google's sign-in also gets the Firefox user agent here.
     All of it reaches blank frames and windows the page makes (see pkCode). */
  {
    let ua = '';
    if (/^accounts\.(google|youtube)\.com$/i.test(location.hostname)) try { ua = ipcRenderer.sendSync('signin:ua'); } catch (e) {}
    if (cfg.pk !== 'nofix' || ua) inMainWorld(pkCode(cfg.pk || 'off', ua));
  }

  /* ================= reader view: does this page look like an article? (after it has loaded, when the page is idle) =================
     Mozilla's isProbablyReaderable: a few element counts, no copy of the page. The article itself is only taken out
     when you press the button (reader:extract). */
  if (cfg.reader) {
    const probe = async () => {
      try {
        const code = await ipcRenderer.invoke('reader:code', 'probe'); if (!code) return;
        const m = { exports: {} }; new Function('module', code)(m);
        const yes = typeof m.exports === 'function' && m.exports(document, { minContentLength: 140, minScore: 20 });
        ipcRenderer.send('reader:able', !!yes);
      } catch (e) {}
    };
    const later = () => (window.requestIdleCallback ? requestIdleCallback(probe, { timeout: 3000 }) : setTimeout(probe, 800));
    if (document.readyState === 'complete') later(); else window.addEventListener('load', later, { once: true });
    ipcRenderer.on('reader:extract', async (e, nonce) => {
      let out = null;
      try {
        const code = await ipcRenderer.invoke('reader:code', 'full');
        const m = { exports: {} }; new Function('module', code)(m);
        const doc = document.cloneNode(true);
        // pictures that load only when scrolled to: their real address
        for (const img of doc.querySelectorAll('img')) {
          const real = img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-original') || img.getAttribute('data-url');
          if (real && (!img.getAttribute('src') || /^data:|blank|placeholder|spacer/i.test(img.getAttribute('src')))) img.setAttribute('src', real);
          const ss = img.getAttribute('data-srcset'); if (ss && !img.getAttribute('srcset')) img.setAttribute('srcset', ss);
        }
        const a = new m.exports(doc, { charThreshold: 300, keepClasses: false }).parse();
        if (a && a.content) out = { title: a.title, byline: a.byline, siteName: a.siteName, lang: a.lang || document.documentElement.lang || '', dir: a.dir || document.documentElement.dir || '', publishedTime: a.publishedTime, content: a.content };
      } catch (x) {}
      ipcRenderer.send('reader:article', nonce, out);
    });
  }

  /* ================= cookie popups: answered "reject" by DuckDuckGo's Autoconsent (see main.js, AC) =================
     Runs here, beside the page (not in it); the few checks that must read the page's own variables (a CMP's API)
     are its small built-in functions, run in the page. Starts after the first paint: the page never waits for it. */
  if (cfg.cookies) {
    const go = async () => {
      let r = null; try { r = await ipcRenderer.invoke('ac:get'); } catch (e) {}
      if (!r || !r.code) return;
      try {
        const m = { exports: {} }; new Function('module', 'exports', r.code)(m, m.exports);
        const AutoConsent = m.exports.default, snippets = m.exports.evalSnippets || {};
        if (typeof AutoConsent !== 'function') return;
        let ac = null;
        const send = async msg => {
          if (!msg || !ac) return;
          if (msg.type === 'eval') {
            let result = false;
            const f = snippets[msg.snippetId];
            if (typeof f === 'function') try { result = !!(await webFrame.executeJavaScript('(' + f.toString() + ')()')); } catch (e) {}
            ac.receiveMessageCallback({ type: 'evalResp', id: msg.id, result });
          } else if (msg.type === 'autoconsentDone' || (msg.type === 'optOutResult' && msg.result)) ipcRenderer.send('ac:done', msg.cmp);
        };
        ac = new AutoConsent(send, { enabled: true, autoAction: 'optOut', enablePrehide: false, enableCosmeticRules: true, enableGeneratedRules: true, detectRetries: 20, isMainWorld: false, logs: { lifecycle: false, rulesteps: false, detectionsteps: false, evals: false, errors: false, messages: false, waits: false } },
          { autoconsent: Array.isArray(r.own) ? r.own : [], compact: r.rules });
      } catch (e) {}
    };
    /* Most pages have no consent popup: the library is only loaded when the page shows signs of one (a consent
       manager's elements or frame). Checked when the page is ready, when it has loaded, and once more a little later
       (popups are often added late). */
    const SIGNS = '[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],[id*="gdpr" i],[class*="gdpr" i],[id*="cmp" i],[class*="cmp-" i],'
      + '[id^="onetrust"],[id*="didomi"],[id*="usercentrics"],[id^="sp_message"],[id*="truste"],[class*="truste"],[id^="qc-cmp"],[id*="cybot" i],[class*="privacy-banner" i],'
      + 'iframe[src*="consent"],iframe[src*="privacy-mgmt"],iframe[src*="cmp"]';
    let started = false;
    const look = () => { if (started || !document.documentElement) return; try { if (document.querySelector(SIGNS)) { started = true; go(); } } catch (e) {} };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', look, { once: true }); else look();
    window.addEventListener('load', () => { look(); setTimeout(look, 2500); }, { once: true });
  }

  if (cfg.yt) {
    const yt = cfg.yt;
    /* --- Clean YouTube: switches become attributes on <html>, the CSS hides things --- */
    let clean = yt.clean || {};
    try { webFrame.insertCSS(yt.cleanCss || ''); } catch (e) {}
    const applyClean = () => { const h = document.documentElement; if (h) for (const [k, v] of Object.entries(clean)) h.setAttribute(k, String(v)); };
    applyClean();
    document.addEventListener('readystatechange', applyClean);
    const autoplayOff = () => {
      if (!clean['hide-yt-autoplay']) return;
      const b = document.querySelector('.ytp-autonav-toggle-button-container > .ytp-autonav-toggle-button');
      if (b && b.getAttribute('aria-checked') === 'true') { const btn = document.querySelector('button.ytp-button[data-tooltip-target-id="ytp-autonav-toggle-button"]'); if (btn) btn.click(); }
    };
    ipcRenderer.on('site:update', (e, c) => { if (c && c.yt) { clean = c.yt.clean || {}; applyClean(); autoplayOff(); } });

    /* --- "Video unavailable ... Error code: 151": YouTube served the video under Restricted Mode
       (PLAYABILITY_ERROR_CODE_VIDEO_BLOCK_BY_MRM) although none is set for the network or the account; it came
       and went by itself, and closing the browser and opening it again cleared it. The player's own answer is read
       in the page (one look every 3 s, on a video page that is shown); the browser then does that part of a restart
       itself (main.js, ytRestricted) and loads the page again. */
    {
      const EV = 'zt-yt-' + Math.random().toString(36).slice(2);
      let sent = '';
      document.addEventListener(EV, () => {
        if (sent === location.href) return;
        sent = location.href;
        try { ipcRenderer.send('yt:restricted', location.href); } catch (e) {}
      });
      inMainWorld(`(() => {
        let last = '';
        setInterval(() => {
          if (document.visibilityState !== 'visible' || location.pathname !== '/watch') return;
          let st = null;
          try { const p = document.getElementById('movie_player'); const r = p && typeof p.getPlayerResponse === 'function' ? p.getPlayerResponse() : null; st = r && r.playabilityStatus; } catch (e) {}
          if (!st || st.status === 'OK') { last = ''; return; }
          const mrm = st.errorCode === 'PLAYABILITY_ERROR_CODE_VIDEO_BLOCK_BY_MRM' || /Error code: 151\\b/.test(JSON.stringify(st.errorScreen || ''));
          if (!mrm || last === location.href) return;
          last = location.href;
          document.dispatchEvent(new CustomEvent(${JSON.stringify(EV)}));
        }, 3000);
      })();`);
    }

    /* --- SponsorBlock: skip sponsor parts of the video --- */
    let segs = [], segFor = '', bound = null, muted = false, note = null;
    const vid = () => { try { const u = new URL(location.href); return u.pathname === '/watch' ? u.searchParams.get('v') || '' : (/^\/(shorts|live)\/([\w-]{11})/.exec(u.pathname) || [])[2] || ''; } catch (e) { return ''; } };
    const say = text => {
      if (!document.body) return;
      if (!note) {
        const host = document.createElement('div'); host.style.cssText = 'position:fixed;z-index:2147483647;bottom:84px;left:50%;transform:translateX(-50%);pointer-events:none';
        note = host.attachShadow({ mode: 'closed' });
        note.innerHTML = '<style>div{font:600 13px system-ui,sans-serif;color:#fff;background:rgba(20,20,24,.9);padding:8px 14px;border-radius:16px;opacity:0;transition:opacity .2s}div.on{opacity:1}</style><div></div>';
        document.body.appendChild(host);
      }
      const d = note.querySelector('div'); d.textContent = text; d.classList.add('on'); clearTimeout(d._t); d._t = setTimeout(() => d.classList.remove('on'), 2200);
    };
    const NAMES = { sponsor: ['إعلان', 'sponsor'], selfpromo: ['ترويج', 'self-promotion'], interaction: ['طلب اشتراك', 'subscribe reminder'], intro: ['المقدمة', 'intro'], outro: ['الخاتمة', 'outro'], preview: ['ملخص', 'preview'], filler: ['حشو', 'filler'], music_offtopic: ['جزء بدون موسيقى', 'non-music part'] };
    const onTime = e => {
      const v = e.target; if (!segs.length || !v || v.paused && v.currentTime === 0) return;
      const t = v.currentTime; let inMute = false;
      for (const s of segs) {
        if (t >= s.s && t < s.e - 0.25) {
          if (s.a === 'mute') { inMute = true; continue; }
          v.currentTime = s.e;
          const n = NAMES[s.c] || [s.c, s.c]; say(cfg.lang === 'en' ? `Skipped: ${n[1]}` : `⏭ تخطّيت: ${n[0]}`);
          return;
        }
      }
      if (inMute !== muted) { muted = inMute; v.muted = inMute; }
    };
    const bind = () => {
      const v = document.querySelector('#movie_player video, video.html5-main-video');
      if (v && v !== bound) { if (bound) bound.removeEventListener('timeupdate', onTime); v.addEventListener('timeupdate', onTime); bound = v; }
    };
    const refresh = async () => {
      autoplayOff();
      if (!yt.sponsor || !yt.sponsor.length) return;
      const id = vid(); if (id === segFor) { bind(); return; }
      segFor = id; segs = []; muted = false;
      if (!id) return;
      try { const r = await ipcRenderer.invoke('sb:get', id); if (segFor === id) segs = r || []; } catch (e) {}
      bind();
    };
    document.addEventListener('yt-navigate-finish', refresh);
    document.addEventListener('DOMContentLoaded', refresh);
    // (a video that starts in another player, or without YouTube saying that it went to another page; also in a hidden tab)
    for (const ev of ['loadstart', 'playing']) document.addEventListener(ev, () => { if (vid() !== segFor) refresh(); else bind(); }, true);

    /* --- Return YouTube Dislike: the count next to the dislike button --- */
    if (yt.dislikes) {
      let rydFor = '', rydVal = null;
      const fmtN = n => { try { return new Intl.NumberFormat(document.documentElement.lang || undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n); } catch (e) { return String(n); } };
      const paint = () => {
        const b = document.querySelector('ytd-watch-metadata dislike-button-view-model button, ytd-watch-metadata #segmented-dislike-button button');
        if (!b) return;
        let t = b.querySelector('.zt-ryd');
        if (rydVal == null) { if (t) t.remove(); return; }
        if (!t) {
          t = document.createElement('span'); t.className = 'zt-ryd';
          t.style.cssText = 'margin-inline-start:6px;font:500 14px/1 Roboto,Arial,sans-serif;white-space:nowrap';
          b.appendChild(t);
          b.style.width = 'auto'; b.style.paddingInline = '12px 14px';
        }
        const txt = fmtN(rydVal); if (t.textContent !== txt) t.textContent = txt;
      };
      const rydRefresh = async () => {
        const id = vid(); if (id === rydFor) return paint();
        rydFor = id; rydVal = null; paint();
        if (!id || location.pathname !== '/watch') return;
        try { const r = await ipcRenderer.invoke('ryd:get', id); if (rydFor === id && r) rydVal = r.dislikes; } catch (e) {}
        paint();
      };
      document.addEventListener('yt-navigate-finish', rydRefresh);
      // YouTube redraws the buttons: cheap check while the tab is shown, nothing is fetched twice
      let iv = 0; const shown = () => { clearInterval(iv); if (!document.hidden) { rydRefresh(); iv = setInterval(rydRefresh, 1500); } };
      shown(); document.addEventListener('visibilitychange', shown);
    }

    /* --- the best quality from the start: YouTube's own player functions, from the page's world.
           Once per video (and once more if the player put it back); a quality you pick yourself stays. --- */
    if (yt.maxQuality) inMainWorld(`(() => {
      let doneFor = '', tries = 0;
      const vid = () => { const u = new URL(location.href); return u.pathname === '/watch' ? u.searchParams.get('v') || '' : ''; };
      const apply = () => {
        const id = vid(); if (!id || doneFor === id) return;
        const p = document.getElementById('movie_player');
        if (!p || typeof p.getAvailableQualityLevels !== 'function' || p.classList.contains('ad-showing')) return;   // not on an ad before the video
        const lv = (p.getAvailableQualityLevels() || []).filter(q => q && q !== 'auto');
        if (!lv.length) return;
        const best = lv[0];
        try { p.setPlaybackQualityRange(best, best); } catch (e) {}
        try { p.setPlaybackQuality(best); } catch (e) {}
        doneFor = id; tries = 0;
        setTimeout(() => { if (vid() === id && p.getPlaybackQuality && p.getPlaybackQuality() !== best && tries++ < 1) { try { p.setPlaybackQualityRange(best, best); } catch (e) {} } }, 3000);
      };
      document.addEventListener('yt-navigate-finish', () => setTimeout(apply, 300));
      document.addEventListener('loadeddata', e => { if (e.target && e.target.classList && e.target.classList.contains('html5-main-video')) apply(); }, true);
      document.addEventListener('playing', e => { if (e.target && e.target.classList && e.target.classList.contains('html5-main-video')) apply(); }, true);
    })();`);
  }

  /* --- very fast mode: start loading a link the moment the mouse rests on it --- */
  if (cfg.fast) {
    const done = new Set();
    const SKIP = /log-?out|sign-?out|log-?off|delete|remove|unsubscribe|cart|checkout|\.(zip|exe|msi|rar|7z|pdf|mp4|mkv|iso)(\?|$)/i;
    const prefetch = href => {
      try {
        const u = new URL(href, location.href);
        if (u.origin !== location.origin || !/^https?:$/.test(u.protocol) || SKIP.test(u.href)) return;
        u.hash = ''; const k = u.href;
        if (k === location.href.split('#')[0] || done.has(k) || done.size > 40) return;
        done.add(k);
        const l = document.createElement('link'); l.rel = 'prefetch'; l.href = k; (document.head || document.documentElement).appendChild(l);
      } catch (e) {}
    };
    let hoverT = 0;
    document.addEventListener('mouseover', e => {
      const a = e.target && e.target.closest && e.target.closest('a[href]'); if (!a) return;
      clearTimeout(hoverT); hoverT = setTimeout(() => prefetch(a.href), 65);
    }, { capture: true, passive: true });
    document.addEventListener('mouseout', () => clearTimeout(hoverT), { capture: true, passive: true });
    document.addEventListener('mousedown', e => { const a = e.target && e.target.closest && e.target.closest('a[href]'); if (a) prefetch(a.href); }, { capture: true, passive: true });
  }

  /* ================= passwords ================= */
  const isPw = el => el instanceof HTMLInputElement && el.type === 'password';
  const isUserish = el => el instanceof HTMLInputElement && /^(text|email|tel|)$/i.test(el.type || 'text');
  const visible = el => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const follows = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  function pwFieldAfter(user) {
    const scope = user.form || document;
    return [...scope.querySelectorAll('input[type=password]')].find(p => visible(p) && follows(user, p)) || null;
  }
  function userFieldBefore(pw) {
    const scope = pw.form || document;
    let best = null;
    for (const i of scope.querySelectorAll('input')) if (isUserish(i) && visible(i) && follows(i, pw)) best = i;
    return best;
  }
  const looksLikeLogin = el => /user|mail|login|account|identifier|phone|اسم|بريد/i.test([el.autocomplete, el.name, el.id, el.placeholder, el.getAttribute('aria-label')].join(' '));
  function setVal(el, v) {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    el.focus();
    set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /* the account picker under the field (closed shadow DOM: the page can't read or restyle it) */
  let host = null, shadow = null, accounts = null;
  function hideMenu() { if (host) { host.remove(); host = null; } }
  function showMenu(field, list) {
    hideMenu();
    host = document.createElement('div');
    host.style.cssText = 'position:absolute;z-index:2147483647;top:0;left:0;';
    shadow = host.attachShadow({ mode: 'closed' });
    const r = field.getBoundingClientRect();
    const rtl = getComputedStyle(field).direction === 'rtl';
    shadow.innerHTML = `<style>
      .m{position:fixed;min-width:240px;max-width:360px;background:#202127;color:#eee;border:1px solid rgba(255,255,255,.14);border-radius:12px;
        box-shadow:0 12px 32px rgba(0,0,0,.45);padding:6px;font:13px "Segoe UI",Tahoma,sans-serif}
      .h{padding:4px 8px 6px;font-size:11px;opacity:.6}
      .i{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:8px;cursor:pointer}
      .i:hover{background:rgba(255,255,255,.1)}
      .k{width:26px;height:26px;border-radius:50%;background:#2f3a52;display:grid;place-items:center;font-size:12px;flex:none}
      .u{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.d{font-size:11px;opacity:.55}</style>
      <div class="m" dir="auto" style="top:${Math.round(r.bottom + 4)}px;${rtl ? 'right:' + Math.round(innerWidth - r.right) : 'left:' + Math.round(r.left)}px">
        <div class="h">3zT · كلمات السر المحفوظة</div>
        ${list.map(a => `<div class="i" data-id="${a.id}"><span class="k">🔑</span><span><div class="u"></div><div class="d"></div></span></div>`).join('')}
      </div>`;
    shadow.querySelectorAll('.i').forEach((el, n) => {
      el.querySelector('.u').textContent = list[n].username || '(بدون اسم مستخدم)';
      el.querySelector('.d').textContent = list[n].host + ' · ••••••••';
      el.addEventListener('mousedown', async ev => {
        ev.preventDefault(); ev.stopPropagation();
        const c = await ipcRenderer.invoke('pw:get', el.dataset.id);
        hideMenu(); if (!c) return;
        const pw = isPw(field) ? field : pwFieldAfter(field);
        const user = isPw(field) ? userFieldBefore(field) : field;
        if (user && c.username) setVal(user, c.username);
        if (pw) setVal(pw, c.password);
      });
    });
    document.documentElement.appendChild(host);
  }
  document.addEventListener('focusin', async e => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || !visible(el)) return;
    if (!isPw(el) && !(isUserish(el) && (pwFieldAfter(el) || looksLikeLogin(el)))) return;
    if (accounts === null) { try { accounts = await ipcRenderer.invoke('pw:query'); } catch (x) { accounts = []; } }
    if (accounts.length && document.activeElement === el) showMenu(el, accounts);
  }, true);
  document.addEventListener('focusout', () => setTimeout(hideMenu, 150), true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hideMenu(); }, true);
  addEventListener('scroll', hideMenu, true);

  /* offer to save: remember the user name across steps (sites that ask for the e-mail first) */
  let lastUser = '';
  try { lastUser = sessionStorage.getItem('__3zt_u') || ''; } catch (e) {}
  document.addEventListener('change', e => {
    const el = e.target;
    if (isUserish(el) && (looksLikeLogin(el) || pwFieldAfter(el)) && el.value) { lastUser = el.value; try { sessionStorage.setItem('__3zt_u', lastUser); } catch (x) {} }
  }, true);
  let offered = '';
  function offer(form) {
    const pws = [...(form || document).querySelectorAll('input[type=password]')].filter(p => p.value);
    if (!pws.length) return;
    const pw = pws[pws.length - 1];               // on sign-up / change forms, the new password is the last one
    const user = userFieldBefore(pws[0]);
    const username = (user && user.value) || lastUser || '';
    const key = username + '\u0000' + pw.value;
    if (key === offered) return; offered = key;
    ipcRenderer.send('pw:offer', { username, password: pw.value });
  }
  document.addEventListener('submit', e => offer(e.target), true);
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button, input[type=submit], [role=button]');
    if (b) offer(b.form || b.closest('form'));
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && isPw(e.target)) offer(e.target.form); }, true);
}

/* ================= page translation in place (3zT's translate button) ================= */
if (!SUB && /^https?:$/.test(location.protocol)) {
  let on = false, tl = 'ar', obs = null, timer = null;
  const orig = new Map();      // text node -> its original text
  const shown = new Map();     // text node -> the translation we put there
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'TEXTAREA', 'KBD', 'SAMP', 'VAR', 'SVG', 'MATH', 'TEMPLATE']);
  const skipEl = el => { for (let p = el; p; p = p.parentElement) { if (SKIP.has(p.tagName) || p.isContentEditable || p.getAttribute('translate') === 'no' || p.classList.contains('notranslate')) return true; } return false; };
  const wanted = n => { const v = n.nodeValue; return v && /\p{L}/u.test(v) && v.trim().length > 0 && !(shown.get(n) === v) && n.parentElement && !skipEl(n.parentElement); };
  const collect = root => {
    const out = []; if (!root) return out;
    if (root.nodeType === 3) { if (wanted(root)) out.push(root); return out; }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) if (wanted(n)) out.push(n);
    return out;
  };
  const inView = n => { try { const r = n.parentElement.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight * 1.5 && r.width > 0; } catch (e) { return false; } };
  async function run(nodes) {
    if (!nodes.length) return;
    nodes.sort((a, b) => inView(b) - inView(a));   // what you are looking at first
    const parts = []; for (let i = 0; i < nodes.length; i += 60) parts.push(nodes.slice(i, i + 60));
    let next = 0;
    const worker = async () => {
      while (on && next < parts.length) {
        const part = parts[next++];
        let res = []; try { res = await ipcRenderer.invoke('tr:batch', part.map(n => n.nodeValue.trim()), tl); } catch (e) {}
        if (!on) return;
        part.forEach((n, j) => {
          const r = res[j]; if (!r || !n.isConnected) return;
          const v = n.nodeValue, lead = v.match(/^\s*/)[0], trail = v.match(/\s*$/)[0], t = lead + r + trail;
          if (!orig.has(n) || shown.get(n) !== v) orig.set(n, v);
          shown.set(n, t); n.nodeValue = t;
        });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }
  const pending = new Set();
  const flush = () => { timer = null; const nodes = []; for (const r of pending) if (r.isConnected) nodes.push(...collect(r)); pending.clear(); run([...new Set(nodes)]); };
  function start() {
    if (on) return; on = true;
    const go = () => {
      if (!on || !document.body) return;
      run(collect(document.body));
      obs = new MutationObserver(ms => {
        for (const m of ms) {
          if (m.type === 'characterData') { if (shown.get(m.target) !== m.target.nodeValue) pending.add(m.target); }
          else for (const a of m.addedNodes) pending.add(a);
        }
        if (pending.size && !timer) timer = setTimeout(flush, 300);
      });
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
  }
  function stop() {
    on = false; if (obs) { obs.disconnect(); obs = null; } clearTimeout(timer); timer = null; pending.clear();
    for (const [n, v] of orig) if (n.isConnected && shown.get(n) === n.nodeValue) n.nodeValue = v;
    orig.clear(); shown.clear();
  }
  ipcRenderer.on('tr:start', (e, lang) => { tl = lang === 'en' ? 'en' : 'ar'; start(); });
  ipcRenderer.on('tr:stop', stop);
}

/* memory saver: a page holding text the user typed and has not sent is not put to sleep (main.js, canSleep).
   Only the state change is reported, never the text. */
if (!SUB && /^https?:$/.test(location.protocol)) {
  let typed = false;
  const report = v => { if (v !== typed) { typed = v; try { ipcRenderer.send('tab:typed', v); } catch (e) {} } };
  const editable = el => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && !/^(button|submit|reset|checkbox|radio|range|color|file|image|hidden|search)$/i.test(el.type)));
  const empty = el => !(el.isContentEditable ? el.textContent : el.value || '').trim();
  const filled = new Set();   // fields holding typed text
  const update = el => {
    if (empty(el)) filled.delete(el); else filled.add(el);
    for (const f of filled) if (!f.isConnected) filled.delete(f);
    report(filled.size > 0);
  };
  document.addEventListener('input', e => { if (e.isTrusted && editable(e.target)) update(e.target); }, true);
  document.addEventListener('submit', () => { filled.clear(); report(false); }, true);
  // chat boxes send on Enter and clear the field from script (no input event): looked at again just after
  document.addEventListener('keydown', e => {
    const el = e.target;
    if (filled.has(el) && e.key === 'Enter' && !e.shiftKey) setTimeout(() => update(el), 400);
  }, true);
}
