'use strict';
/*
 * A tab dragged out of the strip becomes a window that follows the mouse; let go over another window's strip it goes in
 * there, at an edge of the screen the window takes its half, quarter or all of it, as Windows does.
 */
const { BrowserWindow, ipcMain, screen } = require('electron');

/* windows: the one used last, then the rest   uiWin(event): the window a toolbar belongs to   detach(tab, at): the tab in
   a window of its own   moved(): the tabs are somewhere else now */
module.exports = ({ windows, uiWin, detach, moved }) => {
let tabDrag = null;   // { mover: the window that moves, tabId, offX, offY, hover: the window under it, snap, timer }
function stripHit(p, except) {
  for (const w of windows()) {
    if (!w || w === except || w.win.isDestroyed() || !w.win.isVisible() || w.win.isMinimized()) continue;
    if (except && w.partition !== except.partition) continue;   // never mix incognito and normal tabs, or those of two incognito sessions
    const b = w.win.getContentBounds();
    if (p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + Math.max(w.stripH, 56)) return w;
  }
  return null;
}
/* the strip under the mouse shows where the tab would go in, the one it came from does not any more */
function hint(from, to, p) {
  if (from !== to && from && !from.ui.webContents.isDestroyed()) from.ui.webContents.send('drop-hint', null);
  if (to) to.ui.webContents.send('drop-hint', p.x - to.win.getContentBounds().x);
  return to;
}
/* its place among the tabs there (none when that bar does not answer: at the end) */
const placeIn = async (w, p) => { try { return await w.ui.webContents.executeJavaScript(`tabIndexAt(${p.x - w.win.getContentBounds().x})`); } catch (e) {} };
/* Windows-style snapping for a window we move ourselves: screen edges = halves, corners = quarters, top = maximize */
function snapZone(p) {
  const d = screen.getDisplayNearestPoint(p), b = d.bounds, wa = d.workArea, E = 6;
  const L = p.x <= b.x + E, R = p.x >= b.x + b.width - 1 - E, T = p.y <= b.y + E, B = p.y >= b.y + b.height - 1 - E;
  if (!L && !R) return T ? { max: true, ...wa } : null;
  const hw = Math.max(560, Math.round(wa.width / 2)), hh = Math.max(320, Math.round(wa.height / 2));   // (a window is never smaller: on a small screen it would stick out)
  return { x: L ? wa.x : wa.x + wa.width - hw, y: B ? wa.y + wa.height - hh : wa.y, width: hw, height: T || B ? hh : wa.height };
}
/* where the window would go, shown under it. The window that shows it is made when it is needed, and ended 30 seconds
   after it was last */
let ghost = null, resting = null;
function showGhost(r) {
  clearTimeout(resting);
  if (!r) { if (ghost && !ghost.isDestroyed()) { ghost.hide(); resting = setTimeout(() => { if (ghost && !ghost.isDestroyed()) ghost.destroy(); ghost = null; }, 30000); } return; }
  if (!ghost || ghost.isDestroyed()) {
    ghost = new BrowserWindow({ show: false, frame: false, transparent: true, focusable: false, skipTaskbar: true, resizable: false, hasShadow: false, alwaysOnTop: true,
      webPreferences: { sandbox: true, contextIsolation: true } });
    ghost.setIgnoreMouseEvents(true);
    ghost.loadURL('data:text/html,' + encodeURIComponent('<body style="margin:0;background:transparent"><div style="position:fixed;inset:6px;border-radius:10px;background:rgba(138,180,248,.18);border:2px solid rgba(138,180,248,.75);backdrop-filter:blur(2px)"></div>'));
  }
  ghost.setBounds({ x: r.x, y: r.y, width: r.width, height: r.height });
  if (!ghost.isVisible()) ghost.showInactive();
}
function dragTick() {
  if (!tabDrag) return;
  const p = screen.getCursorScreenPoint();
  const mw = tabDrag.mover;
  if (mw.win.isDestroyed()) { stopTabDrag(); return; }
  mw.win.setPosition(Math.round(p.x - tabDrag.offX), Math.round(p.y - tabDrag.offY));
  const hit = stripHit(p, mw);
  tabDrag.snap = hit ? null : snapZone(p);
  showGhost(tabDrag.snap);
  tabDrag.hover = hint(tabDrag.hover, hit, p);
}
function stopTabDrag() {
  if (!tabDrag) return null;
  clearInterval(tabDrag.timer);
  showGhost(null);
  try { if (!tabDrag.mover.ui.webContents.isDestroyed()) tabDrag.mover.ui.webContents.send('being-moved', false); } catch (e) {}
  hint(tabDrag.hover);
  const d = tabDrag; tabDrag = null; return d;
}

/* tab dragged out of the strip: split into its own window, follow the mouse */
ipcMain.on('tab:dragout', (e, a) => {
  const w = uiWin(e);
  if (process.env.TZT_DEBUG) console.log('[drag] out', a, !!w, !!tabDrag);
  if (!w || tabDrag) return;
  const t = w.tab(a.id); if (!t) return;
  const p = screen.getCursorScreenPoint();
  let mover; const was = { at: w.tabs.indexOf(t), bounds: w.win.getNormalBounds(), max: w.win.isMaximized() };
  if (w.tabs.length === 1) {
    mover = w;                       // only tab: the whole window moves
    if (w.win.isMaximized()) w.win.unmaximize();
    if (w.win.isFullScreen()) w.win.setFullScreen(false);
  } else {
    mover = detach(t, { x: p.x - 200, y: p.y - 20 });
  }
  const b = mover.win.getBounds();
  // keep the mouse over the tab's spot in the new window (roughly the strip, near the middle)
  const offX = Math.min(b.width - 60, Math.max(60, a.offX != null ? a.offX : b.width / 2));
  tabDrag = { mover, tabId: t.id, offX, offY: 22, hover: null, source: w, was };
  tabDrag.timer = setInterval(dragTick, 8);
  dragTick();
  ready(mover);
});
// the moving window sits under the mouse, so on Windows it is the one that hears the button being let go (a new one: once its bar is there)
function ready(w) { if (tabDrag && tabDrag.mover === w && !w.ui.webContents.isDestroyed()) w.ui.webContents.send('being-moved', true); }
ipcMain.on('tab:dragend', async e => {
  const d = uiWin(e) && stopTabDrag(); if (!d) return;
  const p = screen.getCursorScreenPoint();
  const target = stripHit(p, d.mover);
  const t = d.mover.tab(d.tabId);
  if (target && t && d.mover.tabs.length === 1) {
    const index = await placeIn(target, p);
    if (target.win.isDestroyed() || d.mover.tab(t.id) !== t) return;   // (closed in the meantime: it stays where it is)
    d.mover.releaseTab(t);
    target.adoptTab(t, index);
    d.mover.win.close();
    target.win.focus();
  } else if (!d.mover.win.isDestroyed()) {
    const z = snapZone(p);
    if (z && z.max) d.mover.win.maximize();
    else if (z) d.mover.win.setBounds(z);
    d.mover.win.show(); d.mover.win.focus();
  }
  moved();
});

/* Escape while it follows the mouse: all as it was */
function key(i) {
  const d = i.type === 'keyDown' && i.key === 'Escape' && stopTabDrag(); if (!d) return false;
  const { mover, source, was } = d, t = mover.tab(d.tabId);
  if (mover === source) { mover.win.setBounds(was.bounds); if (was.max) mover.win.maximize(); }
  else if (t && !source.win.isDestroyed()) { mover.releaseTab(t); source.adoptTab(t, was.at); mover.win.close(); source.win.focus(); }
  moved(); return true;
}
/* the bar that says when the button is let go is not there any more */
const gone = w => { if (tabDrag && (tabDrag.source === w || tabDrag.mover === w)) stopTabDrag(); };

return { active: () => !!tabDrag, key, ready, stripHit, snapZone, hint, placeIn, gone };
};
