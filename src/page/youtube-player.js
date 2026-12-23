/* YouTube's player, in the page itself: its answer when a video is "unavailable" (EVENT is told to youtube.js, which
   explains it), and the best quality from the start (BEST): YouTube's own player functions, once per video (and once more if
   the player put it back); a quality you pick yourself stays */
(function (EVENT, BEST) {
  {
    let last = '';
    setInterval(() => {
      if (document.visibilityState !== 'visible' || location.pathname !== '/watch') return;
      let st = null;
      try { const p = document.getElementById('movie_player'); const r = p && typeof p.getPlayerResponse === 'function' ? p.getPlayerResponse() : null; st = r && r.playabilityStatus; } catch (e) {}
      if (!st || st.status === 'OK') { last = ''; return; }
      const mrm = st.errorCode === 'PLAYABILITY_ERROR_CODE_VIDEO_BLOCK_BY_MRM' || /Error code: 151\b/.test(JSON.stringify(st.errorScreen || ''));
      if (!mrm || last === location.href) return;
      last = location.href;
      document.dispatchEvent(new CustomEvent(EVENT));
    }, 3000);
  }
  if (BEST) {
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
  }
})
