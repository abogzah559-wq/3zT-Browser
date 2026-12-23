'use strict';
/*
 * Is anyone at the computer? The new tab page asks, once a minute while it is on screen, and stops its video and its
 * moving backgrounds when nobody has touched the mouse or the keyboard (in any program) for a while. It then waits for
 * the answer to "user:back", which comes with the first touch. Only while a page waits is there a timer.
 */
const { ipcMain, powerMonitor } = require('electron');

module.exports = ({ internalPage }) => {
  const idle = () => { try { return powerMonitor.getSystemIdleTime(); } catch (e) { return 0; } };   // seconds
  let waiting = [], timer = null;
  function look() {
    if (idle() >= 2) return;
    clearInterval(timer); timer = null;
    for (const come of waiting.splice(0)) come(true);
  }
  ipcMain.handle('user:idle', e => (internalPage(e) ? idle() : 0));
  ipcMain.handle('user:back', e => internalPage(e) && new Promise(come => { waiting.push(come); if (!timer) timer = setInterval(look, 200); }));
};
