/* What 3zT changes in a page's own world (fingerprint.js, chrome.js, passkeys.js: `parts`), and how: a changed function
   behaves like a built-in one toward the page (toString shows the original source, no prototype, can't be "new"ed).
   Everything is applied again in the blank frames and windows the page makes (about:blank, window.open), the moment it can
   reach them: sites take untouched copies of functions from there. A frame with an address of its own has its own copy of
   this. It is left alone until its page is there: once anything has looked into it before, Chromium goes on with that
   window when the page is of the same site, and no script of 3zT runs in it any more. */
(function (parts) {
  'use strict';
  const fts0 = Function.prototype.toString, src = f => { try { return Object.getPrototypeOf(f).toString.call(f); } catch (e) { return 'function () { [native code] }'; } };
  const native = new WeakMap();      // our function -> the source text of the one it replaced
  const done = new WeakSet(), foreign = new WeakSet(), Weak = WeakRef, kin = []; let asking = false;   // kin: toString of the frames that have a copy of their own
  const look = (f, name, length, text) => { native.set(f, text); for (const [k, value] of [['name', name], ['length', length]]) try { Object.defineProperty(f, k, { value, configurable: true }); } catch (e) {} return f; };
  const same = (f, orig) => look(f, orig.name, orig.length, src(orig));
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
      const fts = realm.toString, builtIn = t => /\{\s*\[native code\]\s*\}$/.test(t), own = !builtIn(fts0.call(fts)); if (own) kin.push(new Weak(fts));
      // (what is ours in one of them is known there only, so it is asked. Two that know each other do not go round in circles)
      const ask = (f, text) => { if (asking || !kin.length || builtIn(text)) return text; asking = true; try { for (const k of kin) { const g = k.deref(), t = g && g !== fts ? g.call(f) : text; if (t !== text) return t; } } finally { asking = false; } return text; };
      setFn(realm, 'toString', () => ({ toString() { return native.has(this) ? native.get(this) : ask(this, fts.call(this)); } }).toString);
      if (own) return;   // (its own copy did the rest)
      for (const part of parts) try { part(w, { look, same, setFn, setGet }); } catch (e) {}
      // frames and windows made by this page get the same
      const NP = w.Node.prototype, EP = w.Element.prototype, DP = w.Document.prototype, frames = DP.querySelectorAll, attr = EP.getAttribute, win = Object.getOwnPropertyDescriptor(w.HTMLIFrameElement.prototype, 'contentWindow').get;
      const blank = f => attr.call(f, 'srcdoc') === null && /^\s*($|about:blank|javascript:)/i.test(attr.call(f, 'src') || '');
      const kids = () => { try {
        const all = frames.call(w.document, 'iframe');
        if (all.length < w.length) for (let i = 0; i < w.length; i++) install(w[i]);   // (some are in a shadow tree, or no <iframe>)
        else for (let i = 0; i < all.length; i++) if (blank(all[i])) install(win.call(all[i]));
      } catch (e) {} };
      const viaWin = g => ({ f() { const r = g.apply(this == null ? w : this, arguments); try { install(r); } catch (e) {} return r; } }).f;
      const viaDoc = g => ({ f() { const r = g.apply(this, arguments); try { if (r) install(r.defaultView); } catch (e) {} return r; } }).f;
      for (const C of [w.HTMLIFrameElement, w.HTMLFrameElement, w.HTMLObjectElement, w.HTMLEmbedElement]) if (C) { setGet(C.prototype, 'contentWindow', viaWin); setGet(C.prototype, 'contentDocument', viaDoc); setFn(C.prototype, 'getSVGDocument', viaDoc); }
      setFn(w, 'open', viaWin);
      // window[0] / frames[0]: there is no hook for those, so after anything is added to the page the new frames are covered
      let n = w.length;
      const added = () => { if (w.length !== n) { n = w.length; kids(); } }, after = f => ({ f() { const r = f.apply(this, arguments); added(); return r; } }).f;
      for (const k of ['appendChild', 'insertBefore', 'replaceChild']) setFn(NP, k, after);
      for (const k of ['append', 'prepend', 'after', 'before', 'replaceWith', 'replaceChildren', 'insertAdjacentElement', 'insertAdjacentHTML']) setFn(EP, k, after);
      for (const k of ['write', 'writeln']) setFn(DP, k, after);
      for (const k of ['innerHTML', 'outerHTML']) {
        const d = Object.getOwnPropertyDescriptor(EP, k), set0 = d && d.set; if (!set0) continue;
        const ns = Object.getOwnPropertyDescriptor({ set [k](v) { set0.call(this, v); added(); } }, k).set; same(ns, set0); try { Object.defineProperty(EP, k, Object.assign({}, d, { set: ns })); } catch (e) {}
      }
      kids();
    } catch (e) {}
  };
  install(window);
})
