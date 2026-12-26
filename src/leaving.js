'use strict';
/*
 * Closing the browser ends what cannot go on after the next start: a file that comes from a form, one of unknown length, all of
 * a private window. That is asked about first; the rest is kept and offered again (downloads.js: loses, keepHalves).
 *   may(w)    true at once when nothing would be lost, otherwise the answer to the question
 *   free(w)   for the last window, which is about to close: can it? If not, it is asked, and closed after a yes
 * stays(): the downloader's window is open, so 3zT goes on, and only what is private ends
 */
module.exports = ({ dl, ask, T, home, stays }) => {
  const losing = (w, on) => dl() && !w.ui.webContents.isCrashed() && dl().loses().find(r => !on || r.partition);   // (a bar that is gone can't ask)
  async function may(w) {
    const r = losing(w);
    return !r || (await ask(w, { risky: true, title: T('فيه تنزيل شغال. توقفه وتقفل المتصفح؟', 'A download is still running. Stop it and close the browser?'),
      detail: T(`الملف ${r.name} ما يقدر يكمل بعدين من مكانه.`, `${r.name} cannot go on later from where it is.`), ok: T('أوقفه وأقفل', 'Stop and close'), cancel: T('خله يكمل', 'Keep downloading') })).ok;
  }
  const asked = new WeakSet(), sure = new WeakSet();
  function free(w) {
    if (sure.has(w) || !losing(w, stays())) return true;
    if (!asked.has(w)) { asked.add(w); may(w).then(yes => {
      asked.delete(w); if (w.win.isDestroyed()) return;
      if (yes) { sure.add(w); w.win.close(); } else { w.sure = false; if (!w.tabs.length) home(w); }   // (its last tab was closed)
    }); }
    return false;
  }
  return { may, free };
};
