/* --- TikTok / Instagram: the highest quality the site sends, and no sponsored posts ---
   Both sites send every quality of a video with its details and let their player pick one, usually a low one
   for a browser window. Here the details are changed before the player reads them, so only the highest quality
   this computer can play is left: TikTok's list of streams (bitrateInfo, playAddr), Instagram's DASH list
   (video_dash_manifest) and plain file list (video_versions). With the ad blocker on, the sponsored posts the
   sites mix into their feeds are taken out of the same data (TikTok: isAd; Instagram: ad_id, injected, ad), so
   they never show and nothing is left blank. Nothing else is touched, and only on these two sites.
   JSON.parse and Response.json are wrapped with a Proxy: to the page they are still the built-in functions. */
(function (SITE, HQ, ADS) {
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
    if (typeof v.definition === 'string' && best.GearName) { const m = /(\d{3,4})/.exec(best.GearName); if (m) v.definition = m[1] + 'p'; }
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
})
