/* Fingerprinting protection (light, like Brave's): many trackers recognise a computer by drawing on a hidden
   canvas or rendering a short sound and reading the result back, which differs slightly between computers. Here
   what a page reads back from a canvas that is NOT on the page, and from a sound rendered offline, is changed
   by a few imperceptible values, the same way on the same site and differently on every other site. Canvases on
   the page (drawings, editors, games) and live sound are never touched. */
(function (S) {
  'use strict';
  const mix = i => { let x = (S ^ Math.imul((i + 0x9e3779b9) | 0, 0x85ebca6b)) >>> 0; x ^= x >>> 16; x = Math.imul(x, 0x7feb352d); x ^= x >>> 15; x = Math.imul(x, 0x846ca68b); x ^= x >>> 16; return x >>> 0; };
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
  const offscreen = c => !('isConnected' in c), offPage = c => !!c && !c.isConnected;
  const rendered = new WeakSet(), done = new WeakSet();
  const nudge = (buf, ch, data) => {
    if (!rendered.has(buf) || !data || !data.length) return;
    if (done.has(data)) return; done.add(data);
    for (let k = 0; k < 8; k++) { const i = mix(k * 31 + ch) % data.length; data[i] += (mix(k + 99) & 1 ? 1 : -1) * 1e-7; }
  };
  return (w, { setFn }) => {
    const proto = name => w[name] && w[name].prototype, C2D = proto('CanvasRenderingContext2D');
    const getImageDataOrig = C2D && C2D.getImageData;   // (before it is changed: the copy below is changed only once)
    for (const P of [C2D, proto('OffscreenCanvasRenderingContext2D')]) setFn(P, 'getImageData', orig => ({ getImageData() {
      const img = orig.apply(this, arguments);
      try { if (offPage(this.canvas) && img.width * img.height <= 1048576) touch(img.data, img.width, img.height); } catch (e) {}
      return img;
    } }).getImageData);
    // a copy with the change, read back the normal way (the page's own canvas stays as it is)
    const copyOf = c => {
      const { width, height } = c; if (!width || !height || width * height > 1048576 || !getImageDataOrig) return null;
      const t = w.document.createElement('canvas'); t.width = width; t.height = height;
      const x = t.getContext('2d'); x.drawImage(c, 0, 0);
      const img = getImageDataOrig.call(x, 0, 0, width, height); touch(img.data, width, height); x.putImageData(img, 0, 0);
      if (!offscreen(c)) return t;
      const o = new w.OffscreenCanvas(width, height); o.getContext('2d').drawImage(t, 0, 0); return o;
    };
    for (const [C, key] of [['HTMLCanvasElement', 'toDataURL'], ['HTMLCanvasElement', 'toBlob'], ['OffscreenCanvas', 'convertToBlob']]) setFn(proto(C), key, orig => ({ [key]() {
      try { if (offPage(this)) { const t = copyOf(this); if (t) return orig.apply(t, arguments); } } catch (e) {}
      return orig.apply(this, arguments);
    } })[key]);
    // sound rendered offline (never heard): a tiny change to a few samples of its result
    setFn(proto('OfflineAudioContext'), 'startRendering', orig => ({ startRendering() {
      const p = orig.apply(this, arguments);
      return p && typeof p.then === 'function' ? p.then(b => { try { rendered.add(b); } catch (e) {} return b; }) : p;
    } }).startRendering);
    const AB = proto('AudioBuffer');
    setFn(AB, 'getChannelData', orig => ({ getChannelData(ch) { const d = orig.apply(this, arguments); try { nudge(this, ch, d); } catch (e) {} return d; } }).getChannelData);
    setFn(AB, 'copyFromChannel', orig => ({ copyFromChannel(to, ch) { try { if (rendered.has(this)) this.getChannelData(ch); } catch (e) {} return orig.apply(this, arguments); } }).copyFromChannel);   // (the same changed ones)
  };
})
