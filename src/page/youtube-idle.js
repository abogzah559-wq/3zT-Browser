/* --- YouTube keeps playing: after a while without mouse or keyboard it pauses ("Video paused. Continue
   watching?"), often right as the next video of a playlist or autoplay starts. Its idle clock (_lact) is kept
   fresh, and if the question still comes up while a video was playing, it is answered and the video goes on.
   A question of your own (e.g. "Remove from playlist?") is left alone, also when the video ends while you read it:
   it comes right after a click or key of yours, or while the video goes on. --- */
(function () {
  const fresh = () => { try { window._lact = Date.now(); } catch (e) {} };
  fresh(); setInterval(fresh, 30000);
  // who paused last: you (a click or key just before) or the page by itself
  let you = 0, selfPause = false, open = false, yours = false;
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, e => { if (e.isTrusted) { you = Date.now(); selfPause = false; } }, true);
  document.addEventListener('pause', () => { selfPause = Date.now() - you > 2000; }, true);
  document.addEventListener('playing', () => { selfPause = false; }, true);
  const shown = el => { const b = el && el.closest('tp-yt-paper-dialog, ytmusic-popup-container, ytd-popup-container'); return !!el && el.getClientRects().length > 0 && (!b || getComputedStyle(b).display !== 'none'); };
  setInterval(() => {
    const music = document.querySelector('ytmusic-you-there-renderer');
    const dlg = music || document.querySelector('ytd-popup-container yt-confirm-dialog-renderer');
    if (!dlg || !shown(dlg)) { open = false; return; }
    const v = document.querySelector('#movie_player video, ytmusic-player video, video');
    if (!open) { open = true; yours = Date.now() - you < 3000; } else if (v && !v.paused) yours = true;
    // only the idle question: it pauses a video that was playing a moment ago, with no click or key from you
    if (!music && (yours || !(v && v.paused && selfPause))) return;
    const b = dlg.querySelector('#confirm-button button') || dlg.querySelector('#confirm-button') || dlg.querySelector('button');   // (the real button inside, not its wrapper)
    if (b) b.click();
    fresh();
    if (v && v.paused) v.play().catch(() => {});
  }, 700);
})
