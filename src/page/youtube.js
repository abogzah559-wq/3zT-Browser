/* YouTube beside the page (it sees the page's elements, not its scripts): Clean YouTube, SponsorBlock, the dislike count */
(function ({ ipcRenderer, webFrame }, cfg) {
  /* --- Clean YouTube: switches become attributes on <html>, the CSS hides things --- */
  let clean = cfg.clean;
  const applyClean = () => { const h = document.documentElement; if (h) for (const [k, v] of Object.entries(clean)) h.setAttribute(k, String(v)); };
  applyClean();
  document.addEventListener('readystatechange', applyClean);
  const autoplayOff = () => {
    if (!clean['hide-yt-autoplay']) return;
    const b = document.querySelector('.ytp-autonav-toggle-button-container > .ytp-autonav-toggle-button');
    if (b && b.getAttribute('aria-checked') === 'true') { const btn = document.querySelector('button.ytp-button[data-tooltip-target-id="ytp-autonav-toggle-button"]'); if (btn) btn.click(); }
  };
  ipcRenderer.on('site:update', (e, c) => { clean = c.clean; applyClean(); autoplayOff(); });

  /* --- "Video unavailable ... Error code: 151": YouTube served the video under Restricted Mode
     (PLAYABILITY_ERROR_CODE_VIDEO_BLOCK_BY_MRM) although none is set for the network or the account; it came
     and went by itself, and closing the browser and opening it again cleared it. The player's own answer is read
     in the page (one look every 3 s, on a video page that is shown); the browser then does that part of a restart
     itself (main.js, ytRestricted) and loads the page again. */
  {
    let sent = '';
    document.addEventListener(cfg.event, () => {
      if (sent === location.href) return;
      sent = location.href;
      try { ipcRenderer.send('yt:restricted', location.href); } catch (e) {}
    });
  }

  /* --- SponsorBlock: skip sponsor parts of the video --- */
  let segs = [], segFor = '', bound = null, muted = false, was = false, note = null;   // (was: you had muted it yourself)
  const vid = () => { try { const u = new URL(location.href); return u.pathname === '/watch' ? u.searchParams.get('v') || '' : (/^\/(shorts|live)\/([\w-]{11})/.exec(u.pathname) || [])[2] || ''; } catch (e) { return ''; } };
  const say = text => {
    if (!document.body) return;
    if (!note) {
      const host = document.createElement('div'); host.style.cssText = 'position:fixed;z-index:2147483647;bottom:84px;left:50%;transform:translateX(-50%);pointer-events:none';
      note = host.attachShadow({ mode: 'closed' }); const sheet = new CSSStyleSheet(); note.adoptedStyleSheets = [sheet];   // (YouTube allows no HTML from text)
      sheet.replaceSync('div{font:600 13px system-ui,sans-serif;color:#f2f2f5;background:#18181f;padding:8px 14px;border-radius:14px;opacity:0;transition:opacity .2s}div.on{opacity:1}');
      note.append(document.createElement('div'));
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
    if (inMute !== muted) { muted = inMute; if (inMute) was = v.muted; v.muted = inMute || was; }
  };
  const bind = () => {
    const v = document.querySelector('#movie_player video, video.html5-main-video');
    if (v && v !== bound) { if (bound) bound.removeEventListener('timeupdate', onTime); v.addEventListener('timeupdate', onTime); bound = v; }
  };
  const refresh = async () => {
    autoplayOff();
    if (!cfg.sponsor || !cfg.sponsor.length) return;
    const id = vid(); if (id === segFor) { bind(); return; }
    if (muted) bound.muted = was;   // (another video, from the middle of a silent part)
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
  if (cfg.dislikes) {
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
})
