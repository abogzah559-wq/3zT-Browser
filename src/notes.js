'use strict';
/*
 * The small notes of a window ("Downloaded: …"): each is a view of its own at the bottom of the window, as large as what is
 * drawn in it, so nothing else is covered or kept from the mouse. The toolbar writes it (ui/note.js), in an empty page it
 * opens itself: that one lives in the toolbar's process and ends with the note. A press anywhere else, or Escape, takes
 * it away at once, and still does what it was meant for.
 */
const { ipcMain, screen, WebContentsView } = require('electron');

const UP = 22;                              // from the window's bottom edge
// Windows' messages for presses no page of ours hears of: where the bar moves the window, and in a frame of another website
const HELD = [0xA1, 0xA4, 0xA7], CHILD = 0x210, DOWN = [0x201, 0x204, 0x207];

class Note {
  /* keys(input): what the browser's own keys do, for when the note has been clicked; true when it was one */
  constructor(w, keys) {
    this.w = w; this.keys = keys; this.view = null; this.size = null;
    this.undo = null;                       // what "Undo" in it takes back: { page, ids }
    w.ui.webContents.setWindowOpenHandler(d => (/^note\d+$/.test(d.frameName) ? { action: 'allow', createWindow: o => this.open(o) } : { action: 'deny' }));
    if (process.platform !== 'win32') return;
    for (const m of HELD) w.win.hookWindowMessage(m, () => this.away());
    w.win.hookWindowMessage(CHILD, (what, at) => { if (this.view && DOWN.includes(what.readUInt16LE(0)) && !this.over(at.readInt16LE(0), at.readInt16LE(2))) this.away(); });
  }
  open(o) {
    this.close();
    const v = this.view = new WebContentsView({ webContents: o.webContents, webPreferences: o.webPreferences }), wc = v.webContents;
    v.setBackgroundColor('#00000000'); v.setVisible(false);
    v.setBounds({ x: 0, y: 0, width: Math.min(560, this.w.size().width - 32), height: 200 });   // room to be written in
    wc.setWindowOpenHandler(() => ({ action: 'deny' })); wc.on('will-navigate', e => e.preventDefault());
    wc.on('before-input-event', (e, i) => { if (this.keys(i)) e.preventDefault(); });
    this.w.win.contentView.addChildView(v);
    return wc;
  }
  place() {
    if (!this.view || !this.size) return;
    const { width, height } = this.w.size(), [w, h] = this.size;
    this.view.setBounds({ x: Math.round((width - w) / 2), y: height - h - UP, width: w, height: h });
    this.view.setVisible(!this.w.htmlFs);   // (not over a video on the whole screen)
  }
  /* is this dot of the screen in the note? */
  over(x, y) {
    const k = screen.getDisplayMatching(this.w.win.getBounds()).scaleFactor, b = this.view.getBounds(); x /= k; y /= k;
    return x >= b.x && y >= b.y && x < b.x + b.width && y < b.y + b.height;
  }
  /* pressed somewhere else */
  away() {
    if (!this.view) return;
    this.close(); if (!this.w.ui.webContents.isDestroyed()) this.w.ui.webContents.send('note:away');
  }
  close() {
    const v = this.view; if (!v) return;
    this.view = this.size = null; const wc = v.webContents;
    // (a button in it was pressed: the keyboard goes back to the page)
    const t = !this.w.win.isDestroyed() && !wc.isDestroyed() && wc.isFocused() && this.w.active();
    if (t) (t.view && !t.pip ? t.view : this.w.ui).webContents.focus();
    try { this.w.win.contentView.removeChildView(v); } catch (e) {}
    if (!wc.isDestroyed()) wc.close();
  }
}

/* windowOf(e): the window whose toolbar it is   tabOf(e): the tab, when it is one of our own pages   restore(ids): bookmarks */
function setup({ windowOf, tabOf, restore }) {
  // from a page of ours: it stays while the next page opens
  ipcMain.on('note', (e, text, undo) => {
    const t = tabOf(e), ids = Array.isArray(undo) ? undo.slice(0, 5000).map(Number).filter(Number.isInteger) : null; if (!t) return;
    t.win.note.undo = ids && { page: e.sender, ids };
    t.win.ui.webContents.send('note', String(text).slice(0, 300), !!ids);
  });
  const on = (name, fn) => ipcMain.on(name, (e, ...a) => { const w = windowOf(e); if (w) fn(w.note, ...a); });
  on('note:size', (n, w, h) => { if (n.view && w > 0 && h > 0) { n.size = [Math.ceil(w), Math.ceil(h)]; n.place(); } });
  on('note:close', n => n.close());
  on('note:undo', n => {
    const u = n.undo; n.undo = null; if (!u) return;
    if (u.ids.length) restore(u.ids);
    if (!u.page.isDestroyed()) u.page.send('note:undo');   // (what the page itself keeps)
  });
}
module.exports = { Note, setup };
