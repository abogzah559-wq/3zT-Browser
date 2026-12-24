'use strict';
/* ---------- notes: a few words at the bottom of the window ("Downloaded: …"), for three seconds ----------
   The only place they are made (src/notes.js has its view). A press anywhere else or Escape takes one away at once, and
   the next one takes the place of the one before. What waits for an answer is not a note: see offer() in toolbar.js. */
const NOTE_MS = 3000;
let noteWin = null, noteT = 0, noteN = 0;
/* btn: { label, fn, alt: not the main one }, or a list of them */
async function toast(text, btn) {
  hideNote();
  const w = noteWin = window.open('about:blank', 'note' + ++noteN); if (!w) return;
  const d = w.document, btns = [].concat(btn || []);
  d.documentElement.lang = document.documentElement.lang; d.documentElement.dir = document.documentElement.dir;
  d.head.innerHTML = '<meta name="color-scheme" content="dark">' + [...document.styleSheets].map(s => `<link rel="stylesheet" href="${esc(s.href)}">`).join('');
  d.body.innerHTML = `<div id="note" role="status"><span>${esc(text)}</span>${btns.map((b, i) => `<button class="${b.alt ? '' : 'main'}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div>`;
  d.body.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { hideNote(); btns[+b.dataset.i].fn(); } });
  // it is measured when it looks as it will: with its style and its letters
  await Promise.all([...d.querySelectorAll('link')].map(l => l.sheet || new Promise(done => { l.onload = l.onerror = done; })));
  await Promise.race([d.fonts.ready, new Promise(done => setTimeout(done, 300))]);
  if (noteWin !== w || w.closed) return;
  const r = d.getElementById('note').getBoundingClientRect(); ui.send('note:size', r.width, r.height);
  noteT = setTimeout(hideNote, NOTE_MS);
}
function hideNote() { clearTimeout(noteT); if (!noteWin) return; noteWin = null; ui.send('note:close'); }
addEventListener('pointerdown', hideNote, true);
ui.on('note:away', () => { clearTimeout(noteT); noteWin = null; });
ui.on('note', (text, undo) => toast(text, undo ? { label: L('تراجع', 'Undo'), fn: () => ui.send('note:undo') } : null));   // from a page of ours
