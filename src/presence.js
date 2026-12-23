'use strict';
/*
 * Is anyone at the computer? The new tab page asks, once a minute while it is on screen, and stops its video and its
 * moving backgrounds when nobody has touched the mouse or the keyboard (in any program) for a while. It then waits for
 * the answer to "user:back", which comes with the first touch. Only while a page waits is there a timer: one that went
 * on to a website, with nobody there, does not wait any more.
 */
const { ipcMain, powerMonitor } = require('electron');

module.exports = ({ internalPage }) => {
  const idle = () => { try { return powerMonitor.getSystemIdleTime(); } catch (e) { return 0; } };   // seconds
  let waiting = [], timer = null;
  function look() {
    waiting = waiting.filter(w => !w.page.isDestroyed() && w.page.getURL() === w.url);
    if (waiting.length && idle() >= 2) return;
    clearInterval(timer); timer = null;
    for (const w of waiting.splice(0)) w.come(true);
  }
  ipcMain.handle('user:idle', e => (internalPage(e) ? idle() : 0));
  ipcMain.handle('user:back', e => internalPage(e) && new Promise(come => { waiting.push({ come, page: e.sender, url: e.sender.getURL() }); if (!timer) timer = setInterval(look, 100); }));
};
