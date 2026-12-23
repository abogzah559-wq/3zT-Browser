/* YouTube's ads, in the page itself (before YouTube's own scripts run).
   RULES: AdGuard's YouTube rules are at work (main.js, YTR), kept up to date: they replace the cleaning of the data here */
(function (RULES) {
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
})
