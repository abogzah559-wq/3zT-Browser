// What the system draws over our interfaces, in windows of its own: the open lists, the place to pick a colour, the notes
// under the mouse. Judged from pictures of the whole screen, with Windows light and dark and the darkening of pages on
// and off: dark like the interface under it, and every word of it can be read.
//   node tests/drawn.mjs <3zT.exe | electron> [app folder]      DRAWN_ONLY lists,colour,tips   DRAWN_LANGS ar,en
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { sleep, poll, freshProfile, launch, connect, OUT } from './lib/browser.mjs';
import { pixels } from './lib/png.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, app] = process.argv.slice(2), WIN = process.platform === 'win32', ONLY = (process.env.DRAWN_ONLY || 'lists,colour,tips').split(','), LANGS = (process.env.DRAWN_LANGS || 'ar,en').split(',');
const dir = path.join(OUT, 'drawn'); fs.mkdirSync(dir, { recursive: true });
const system = (...a) => execFileSync(WIN ? 'python' : 'python3', ['tests/lib/screen.py', ...a.map(String)], { encoding: 'utf8' }).trim();
const screen = name => { const f = path.join(dir, name + '.png'); system('shot', f); return pixels(fs.readFileSync(f)); };

/* ---------- what is on a picture ---------- */
const light = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
/* the part of the screen that changed, in a place: what opened (single dots, like the place to type that blinks, are not it) */
function opened(a, b, { l = 0, t = 0, r = a.width, b: e = a.height } = {}) {
  const xs = new Int32Array(a.width), ys = new Int32Array(a.height);
  for (let y = Math.max(0, t); y < Math.min(e, a.height); y++) for (let x = Math.max(0, l); x < Math.min(r, a.width); x++) if (far(a.at(x, y), b.at(x, y)) > 6) { xs[x]++; ys[y]++; }
  const most = 12, L = xs.findIndex(n => n > most), R = xs.findLastIndex(n => n > most), T = ys.findIndex(n => n > most), B = ys.findLastIndex(n => n > most);
  return L < 0 || T < 0 ? null : { l: L, t: T, r: R, b: B, w: R - L + 1, h: B - T + 1 };
}
/* what is written on it: { text: [{ back: what the line stands on, contrast: of the strongest dot of its letters, t, b: where }], fields: its colours from top to bottom }.
   What a line stands on is seen where it begins, before its first letter; at its end may be a scrollbar */
function read(p, box, rtl, bar = 22) {
  const text = [], fields = [], from = box.l + (rtl ? bar : 6), to = box.r - (rtl ? 6 : bar), edge = rtl ? box.r - 6 : box.l + 6; let row = null, gap = 0, back;
  for (let y = box.t + 2; y <= box.b - 2; y++) {
    const was = back; let best = 1; back = p.at(edge, y);
    for (let x = from; x <= to; x++) best = Math.max(best, contrast(p.at(x, y), back));
    if (!was || far(was, back) > 6) { fields.push({ back, h: 0 }); row = null; }
    fields.at(-1).h++;
    if (best < 1.06) { if (++gap > 4) row = null; continue; }   // (white on white is a line too)
    if (!row) text.push(row = { back, contrast: 1, t: y }); gap = 0; row.b = y; row.contrast = Math.max(row.contrast, best);
  }
  return { text, fields: fields.filter(f => f.h > 6).map(f => f.back) };
}
const rgb = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');

/* ---------- the browser ---------- */
const KEYS = { ArrowDown: 40, Escape: 27, End: 35 };
const key = async (c, k, n = 1) => { for (let i = 0; i < n; i++) for (const type of ['keyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: KEYS[k] }); };
const place = async (c, id) => { const [l, t, w, h, X, Y] = JSON.parse(await c.ev(`(e => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return JSON.stringify([r.x, r.y, r.width, r.height, screenX, screenY]); })(document.getElementById('${id}'))`)); return { x: l + w / 2, y: t + h / 2, l: Math.round(X + l), t: Math.round(Y + t), r: Math.round(X + l + w), b: Math.round(Y + t + h) }; };
const click = async (c, { x, y }) => { for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };

/* a list, opened: every line of it, down to its last one */
async function list(c, id, at, panel) {
  const [n, had] = JSON.parse(await c.ev(`(e => { e.focus(); return JSON.stringify([[...e.options].filter(o => !o.hidden).length, e.value]); })(document.getElementById('${id}'))`)), long = n > 9; await sleep(long ? 3500 : 0);   // (fonts come from the internet with their list, and may change the words around it)
  const s = await place(c, id); await sleep(400);
  const before = screen('.before'); await click(c, s); await sleep(long ? 1500 : 700);
  let p = screen(`${at} ${id}`); const side = { l: s.l - 200, r: s.r + 200 }, under = opened(before, p, { ...side, t: s.b + 2 }), over = opened(before, p, { ...side, b: s.t - 2 }), box = [under, over].sort((a, b) => (b ? b.w * b.h : 0) - (a ? a.w * a.h : 0))[0];
  if (!box || box.w < 60 || box.h < 40) { ok(`${at}: the list "${id}" opens`, false, JSON.stringify([s, under, over])); return; }
  const rtl = await c.ev(`document.documentElement.dir === 'rtl'`), seen = [read(p, box, rtl)];
  for (let i = 0; i < n - 1; i += 8) { await key(c, 'ArrowDown', Math.min(8, n - 1 - i)); await sleep(250); p = screen('.next'); seen.push(read(p, box, rtl)); }
  if (long) fs.copyFileSync(path.join(dir, '.next.png'), path.join(dir, `${at} ${id} end.png`));
  await key(c, 'Escape'); await c.ev(`(e => { e.value = ${JSON.stringify(had)}; e.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('${id}')), 1`); await sleep(500);
  const text = seen.flatMap(p => p.text).filter(l => !long || (l.t > box.t + 4 && l.b < box.b - 4)), worst = text.reduce((a, l) => l.contrast < a.contrast ? l : a, { contrast: 99, back: [0, 0, 0] });
  ok(`${at}: the list "${id}" can be read`, text.length >= n && worst.contrast >= 4.5, `${n} entries, ${text.length} lines seen, the weakest ${worst.contrast.toFixed(1)} on ${rgb(worst.back)}`);
  // in each picture: one line under the keys, the one in use marked, all others and what is between them like the panel
  const other = seen.map(p => p.fields.filter(f => far(f, panel) > 6).map(f => (light(f) > .1 ? 'L' : 'm') + rgb(f))), marks = new Set(other.flat().filter(v => v[0] === 'm'));
  ok(`${at}: the list "${id}" has the colour of the panel, and the one in use is marked`, other.every(o => o.filter(v => v[0] === 'L').length <= 1 && o.length <= 2) && other[0].length === 1 && marks.size <= 1, `on ${rgb(panel)}: ${other.map(o => o.join('+')).join(' | ')}`);
}

const was = WIN ? system('theme') : '';
for (const theme of WIN ? ['light', 'dark'] : ['x11']) for (const darkPages of [true, false]) {
  if (WIN) system('theme', theme);
  const b = launch({ exe, app, port: 9477, args: JSON.parse(process.env.E2E_ARGS || '[]'), profile: freshProfile({ 'settings.json': { lang: 'ar', darkPages, restoreTabs: false, bounds: { x: 0, y: 0, width: 1000, height: 720 } } }) });
  try {
    await b.firstPage(); await sleep(4000);
    const tb = await b.toolbar(), c = await connect(await b.find('newtab.html'));
    await c.ev(`Object.assign(S, { theme: 'black', clockOn: false, dateOn: false }), apply(), $('gear').click(), 1`); await click(c, { x: 700, y: 600 });   // (the keyboard leaves the address bar)
    for (const lang of LANGS) {
      const at = `Windows ${theme}, pages ${darkPages ? 'darkened' : 'as they are'}, ${lang}`;
      await tb.ev(`ui.send('set', 'lang', '${lang}'), 1`); await poll(() => c.ev(`S.lang === '${lang}'`), 5000, 100); await sleep(500);
      const panel = JSON.parse(await c.ev(`JSON.stringify(getComputedStyle($('panel')).backgroundColor.match(/\\d+/g).map(Number))`));
      if (ONLY.includes('lists')) for (const s of JSON.parse(await c.ev(`JSON.stringify([...document.querySelectorAll('select')].map(s => s.id))`))) await list(c, s, at, panel);
      if (ONLY.includes('colour')) {
        await c.ev(`$('accent').scrollIntoView({ block: 'center' }), 1`); await sleep(400); const before = screen('.before'); await click(c, await place(c, 'accent')); await sleep(900);
        const p = screen(`${at} colour`), box = opened(before, p); await key(c, 'Escape'); await sleep(300); const edge = box && [p.at(box.l + 4, box.b - 4), p.at(box.r - 4, box.b - 4)];
        ok(`${at}: the place to pick a colour is dark`, !!box && edge.every(e => light(e) < .1), box ? `${box.w}x${box.h}, ${edge.map(rgb)}` : 'it did not open');
      }
      if (ONLY.includes('tips')) for (const [name, page, id] of [['the bar', tb, 'menuBtn'], ['the new tab page', c, 'aiMore']]) {
        await c.ev(`$('panel').hidden = true, 1`);   // (it may lie over the button)
        const e = await place(page, id), x = Math.round((e.l + e.r) / 2), y = Math.round((e.t + e.b) / 2); system('move', 700, 500); await sleep(500); system('move', x, y); await sleep(150); const before = screen('.before'); await sleep(1500);
        const p = screen(`${at} tip of ${name}`), box = opened(before, p, { l: x - 250, r: x + 250, t: y - 60, b: y + 60 }), l = box ? read(p, box, false, 6).text : []; system('move', 700, 500); await c.ev(`$('panel').hidden = false, 1`); await sleep(400);
        ok(`${at}: the note under the mouse on ${name} is dark and can be read`, l.length === 1 && light(l[0].back) < .1 && l[0].contrast >= 4.5, box ? `${box.w}x${box.h} ${l.map(v => rgb(v.back) + ' ' + v.contrast.toFixed(1))}` : 'none');
      }
      if (ONLY.includes('lists') && lang === LANGS.at(-1)) {
        await b.go('3zt://downloads', false); const d = await connect(await b.find('downloads.html')); await sleep(800); await d.ev(`tzt.mediaWindow(), 1`); d.close(); await sleep(2500);
        const m = await connect(await b.find('newtab/media.html')); const card = JSON.parse(await m.ev(`JSON.stringify(getComputedStyle(document.getElementById('mq')).backgroundColor.match(/\\d+/g).map(Number))`)); await list(m, 'mq', at, card.length === 3 ? card : panel); m.close();
      }
    }
  } catch (e) { ok(`Windows ${theme}, pages ${darkPages ? 'darkened' : 'as they are'}`, false, e.stack); }
  await b.stop();
}
if (WIN) system('theme', was);
if (!process.env.KEEP) for (const f of fs.readdirSync(dir)) if (f.startsWith('.')) fs.rmSync(path.join(dir, f));
process.exit(report('drawn by the system'));
