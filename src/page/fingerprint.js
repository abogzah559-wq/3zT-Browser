/* Fingerprinting protection (light, like Brave's): many trackers recognise a computer by drawing on a hidden
   canvas or rendering a short sound and reading the result back, which differs slightly between computers. Here
   what a page reads back from a canvas that is NOT on the page, and from a sound rendered offline, is changed
   by a few imperceptible values, the same way on the same site and differently on every other site. Canvases on
   the page (drawings, editors, games) and live sound are never touched. The changed functions look built in. */
(function (S) {
  'use strict';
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
  const offscreen = c => typeof OffscreenCanvas !== 'undefined' && c instanceof OffscreenCanvas, offPage = c => !!c && (offscreen(c) || !c.isConnected);
  const C2D = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
  const getImageDataOrig = C2D && C2D.getImageData;   // (before it is wrapped: the copy below is changed only once)
  for (const P of [C2D, window.OffscreenCanvasRenderingContext2D && OffscreenCanvasRenderingContext2D.prototype]) wrap(P, 'getImageData', orig => ({ getImageData() {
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
    if (!offscreen(c)) return t;
    const o = new OffscreenCanvas(w, h); o.getContext('2d').drawImage(t, 0, 0); return o;
  };
  for (const [C, key] of [[window.HTMLCanvasElement, 'toDataURL'], [window.HTMLCanvasElement, 'toBlob'], [window.OffscreenCanvas, 'convertToBlob']]) wrap(C && C.prototype, key, orig => ({ [key]() {
    try { if (offPage(this)) { const t = copyOf(this); if (t) return orig.apply(t, arguments); } } catch (e) {}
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
  wrap(AB, 'copyFromChannel', orig => ({ copyFromChannel(to, ch) { try { if (rendered.has(this)) this.getChannelData(ch); } catch (e) {} return orig.apply(this, arguments); } }).copyFromChannel);   // (the same changed ones)
})
