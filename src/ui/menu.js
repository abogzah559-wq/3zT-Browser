'use strict';
/* The right-click menu in the small window of a website, which has no bar to draw it (src/smallwindows.js): the same look
   and keys as toolbar.js, showCtx and ctxKey. The view it is in lies over the whole page, so a press beside it is seen too. */
const d = document.getElementById('drop'), lines = () => [...d.querySelectorAll('.mi:not(:disabled)')];
let done;
/* items: { label, keys, off } or null for a line. Gives the number of the one that was pressed, or -1 */
function shown(items, x, y, rtl) {
  document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  d.append(...items.map((it, i) => {
    const e = document.createElement(it ? 'button' : 'div'); e.className = it ? 'mi' : 'sep'; if (!it) return e;
    e.disabled = it.off; e.role = 'menuitem'; e.onclick = () => done(i);
    for (const [cls, text] of [['t', it.label], ['sub', it.keys]]) if (text) { const s = document.createElement('span'); s.className = cls; s.textContent = text; e.append(s); }
    return e;
  }));
  d.style.maxHeight = innerHeight - 16 + 'px'; const w = d.offsetWidth, h = d.offsetHeight;
  d.style.left = Math.max(8, Math.min(innerWidth - w - 8, rtl ? x - w : x)) + 'px'; d.style.top = Math.max(8, y + h <= innerHeight - 8 ? y : Math.min(y - h, innerHeight - h - 8)) + 'px';
  return new Promise(r => { done = r; });
}
addEventListener('mousedown', e => { if (!d.contains(e.target)) done(-1); });
function key(k) {
  const all = lines(), at = all.findIndex(e => e.classList.contains('sel')), n = all.length;
  if (k === 'Escape' || k === 'Tab') return done(-1);
  if (k === 'Enter' || k === ' ') return all[at] && all[at].click();
  const to = { Home: 0, End: n - 1, ArrowDown: (at + 1) % n, ArrowUp: at < 1 ? n - 1 : at - 1 }[k]; if (to === undefined) return;
  all.forEach((e, i) => e.classList.toggle('sel', i === to)); all[to].scrollIntoView({ block: 'nearest' });
}
d.addEventListener('mousemove', () => { for (const e of lines()) e.classList.remove('sel'); });
