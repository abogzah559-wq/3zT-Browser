'use strict';
/*
 * The small notes of a window ("Downloaded: …"): each is a view of its own at the window's bottom, as large as what is drawn
 * in it, so nothing else is covered. The toolbar writes it (ui/note.js) in an empty page it opens itself, which lives in
 * the toolbar's process. A press anywhere else, or Escape, takes it away and still does what it was meant for.
 */
const { ipcMain, screen, WebContentsView } = require('electron');
const { T } = require('./settings');

const UP = 22;   // from the window's bottom edge
// Windows' messages for presses no page of ours hears of: where the bar moves the window, and in a frame of another website
const HELD = [0xA1, 0xA4, 0xA7, 0x242], CHILD = 0x210, DOWN = [0x201, 0x204, 0x207, 0x246];   // (the last of each: a finger)
const press = i => i.type === 'mouseDown' || i.type === 'touchStart';   // (what a page hears of)

class Note {
  /* keys(input): what the browser's own keys do, for when the note has been clicked; true when it was one */
  constructor(w, keys) {
    this.w = w; this.keys = keys; this.view = null; this.size = null;
    this.undo = null;   // what "Undo" in it takes back: { id: of the bookmarks }, and from a page { page, of: its session, was: what it had }
    w.ui.webContents.setWindowOpenHandler(d => (/^note\d+$/.test(d.frameName) ? { action: 'allow', createWindow: o => this.open(o) } : { action: 'deny' }));
    if (process.platform !== 'win32') return;
    for (const m of HELD) w.win.hookWindowMessage(m, () => this.away());
    w.win.hookWindowMessage(CHILD, (what, at) => { const m = what.readUInt16LE(0); if (this.view && DOWN.includes(m) && !this.over(at.readInt16LE(0), at.readInt16LE(2), m === DOWN[3])) this.away(); });
  }
  say(text, undo) { this.undo = undo; this.since = Date.now(); this.w.ui.webContents.send('note', text, !!undo); }
  open(o) {
    this.close();
    const v = this.view = new WebContentsView({ webContents: o.webContents, webPreferences: o.webPreferences }), wc = v.webContents; wc.isNote = true;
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
  /* is this dot in the note? The mouse's is counted from the window's corner, a finger's from the screen's */
  over(x, y, finger) {
    const win = this.w.win, w = win.getContentBounds(), k = screen.getDisplayMatching(w).scaleFactor, b = this.view.getBounds();
    if (finger) { const at = screen.dipToScreenRect(win, w); x -= at.x; y -= at.y; } x /= k; y /= k;
    return x >= b.x && y >= b.y && x < b.x + b.width && y < b.y + b.height;
  }
  /* pressed somewhere else (not with the press that was the second of a double click on what "Undo" takes back) */
  away() {
    if (!this.view || this.undo && Date.now() - this.since < 500) return;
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

let undone = null;   // { of, was } for the next new tab page: the one it was deleted in is gone, and there is no other
/* windowOf(e): the window whose toolbar it is   tabOf(e): the tab, when it is one of our own pages
   restore(id): bookmarks   newtabs(): the new tab pages that are open. A private window's have lists of their own */
function setup({ windowOf, tabOf, restore, newtabs }) {
  // from a page of ours: it stays while the next page opens
  ipcMain.on('note', (e, text, id, was) => {
    const t = tabOf(e); if (t) t.win.note.say(String(text).slice(0, 300), was ? { page: e.sender, of: e.sender.session, id: Number(id), was } : null);
  });
  const on = (name, fn) => ipcMain.on(name, (e, ...a) => { const w = windowOf(e); if (w) fn(w.note, ...a); });
  on('note:size', (n, w, h) => { if (n.view && w > 0 && h > 0) { n.size = [Math.ceil(w), Math.ceil(h)]; n.place(); } });
  on('note:close', n => n.close());
  on('note:undo', n => {
    const u = n.undo; n.undo = null; if (!u) return;
    restore(u.id); if (!u.was) return;
    const l = newtabs().filter(wc => wc.session === u.of && wc.getURL()), to = l.includes(u.page) ? u.page : l[0];
    if (to) to.send('note:undo', u.was); else undone = u;
  });
}
/* what to say once at the start about files that could not be read (store.js, `lost`). list: [store, its name] */
function unread(list) {
  const held = list.filter(([s]) => s.lost === 'held'), of = (held.length ? held : list.filter(([s]) => s.lost)).map(([, name]) => name).join(T(' و', ' and '));
  return !of ? '' : held.length ? T(`ما قدرت أقرأ ${of}، لأن برنامج ثاني ماسك الملف. ما ضاع شي: أقفل 3zT وافتحه من جديد. واللي تغيّره فيها الحين ما ينحفظ.`, `3zT could not read your ${of}: another program is using the file. Nothing is lost: close 3zT and open it again. What you change there until then is not kept.`)
    : T(`ملف ${of} خربان، فبدت من جديد. الملف القديم محفوظ جنب الجديد في مجلد 3zT (‎.bad).`, `The file with your ${of} is damaged, so 3zT began a new one. The old one is kept beside it in 3zT's folder (.bad).`);
}
module.exports = { Note, setup, press, unread, undone: of => { if (!undone || undone.of !== of) return null; const { was } = undone; undone = null; return { undo: was }; } };
