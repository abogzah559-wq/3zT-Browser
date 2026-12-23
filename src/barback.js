'use strict';
/*
 * The process of a window's bar ended by itself (a fault in Chromium, no memory left). A window is of no use without its
 * bar: it is loaded again. Its page says that it is there (ui:ready in main.js), and is told everything again.
 */
const OFTEN = 10000, REST = 5000;   // it ended again within ten seconds: a rest between two tries

/* log(kind, why)   gone(): what waits for an answer of this bar   newtab(url): is it the new tab page */
module.exports = (w, { log, gone, newtab }) => {
  const bar = w.ui.webContents; let fell = 0;
  const load = () => {
    if (w.win.isDestroyed()) return;
    const t = w.active(), page = t && t.view && t.view.webContents, typing = page && page.isFocused();
    bar.once('did-finish-load', () => {   // (loading it took the keyboard)
      const now = w.win.isDestroyed() || !w.win.isFocused() ? null : w.active(); if (!now) return;
      if (typing && now.view && now.view.webContents === page) page.focus(); else if (newtab(now.url)) w.focusAddress();
    });
    bar.reload();
  };
  bar.on('render-process-gone', (e, d) => {
    if (w.win.isDestroyed()) return;
    log('bar', `${d.reason} ${d.exitCode}`); gone(); w.uiExpanded = false; w.layout();
    setTimeout(load, Date.now() - fell > OFTEN ? 0 : REST); fell = Date.now();
  });
};
