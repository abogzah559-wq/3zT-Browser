// The save window of the system with a file of that name already there, answered with real keys: "Replace" puts the new
// file in its place, whole, whoever downloads it; and one that does not get to its end leaves the old file as it was.
//   node tests/savewindow.mjs <3zT source folder with Electron>      (aria2 in its tools-cache: what the big one is for)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { website, html, start, until, sleep } from './lib/drive.mjs';
import { system, picture } from './lib/screen.mjs';
import { sidesOf } from './lib/sides.mjs';
import { ok, report } from './lib/report.mjs';

const [side] = sidesOf([process.argv[2]]), WIN = process.platform === 'win32', MB = 1 << 20, OLD = Buffer.alloc(2 * MB, 'o');
const sizes = { big: 40 * MB, small: 4 * MB }, files = Object.fromEntries(Object.entries(sizes).map(([n, size]) => [n, crypto.randomBytes(size)]));
let rate = 0;   // (bytes in a tenth of a second; 0: as fast as it goes)
const give = name => async (q, r) => {
  const all = files[name], m = /^bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), from = m ? +m[1] : 0, to = m && m[2] ? +m[2] : all.length - 1; let open = true; r.on('close', () => { open = false; });
  r.writeHead(m ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${name}.bin"`, 'Content-Length': to - from + 1, ETag: '"1"', 'Accept-Ranges': 'bytes', ...(m ? { 'Content-Range': `bytes ${from}-${to}/${all.length}` } : {}) });
  for (let i = from; i <= to && open;) { const n = rate || MB; r.write(all.subarray(i, Math.min(to + 1, i + n))); i += n; if (rate) await sleep(100); } if (open) r.end();
};
const w = await website({ '/links': (q, r) => html(r, '<title>links</title><a id=big href="/big">big</a><a id=small href="/small">small</a>'), '/big': give('big'), '/small': give('small') });
/* a new profile with the old file in its folder; a click, the save window, and the keys a person presses in it */
async function save(name, there = true) {
  const b = await start(side, 'save', { settings: { dlAsk: true } }), file = path.join(b.down, name + '.bin'); if (there) fs.writeFileSync(file, OLD); await sleep(1500);   // (it was there before)
  await b.go(w.base + '/links'); const p = await b.page('/links'); await sleep(500); await p.ev(`document.getElementById('${name}').click()`, true); await sleep(3000); picture(`tests/out/save-${name}-1.png`);
  system('keys', WIN ? 'enter' : 'alt+s'); await sleep(1200); picture(`tests/out/save-${name}-2.png`); if (there) system('keys', WIN ? 'alt+y' : 'alt+r'); await sleep(700);
  const row = () => (b.read('downloads.json') || []).find(r => r && r.name), what = f => { let d; try { d = fs.readFileSync(f); } catch (e) { return 'nothing'; } return d.equals(files[name]) ? 'new' : d.equals(OLD) ? 'old' : d.equals(files[name].subarray(0, d.length)) ? 'its beginning' : 'a mixture'; };
  return { b, file, row, says: () => `${path.basename(file)}: ${what(file)}; ${fs.readdirSync(b.down).join()}; ${row() ? [row().name, row().state, row().engine].join(' ') : 'no entry'}`, is: () => what(file) };
}
for (const name of ['big', 'small']) {
  rate = name === 'big' ? 400000 : 0;   // (some of the big one comes while the window is open, not all of it)
  const s = await save(name); await until(() => s.row() && s.row().state === 'completed', 30000); await sleep(600);
  ok(`${name}: "Replace" puts the new one there, and nothing beside it`, s.is() === 'new' && fs.readdirSync(s.b.down).length === 1 && s.row().name === name + '.bin' && (name === 'small' || s.row().engine === 'aria2'), s.says()); await s.b.stop();
}
rate = 15000;   // (it is still coming when the last key has been pressed)
for (const there of [true, false]) {
  const s = await save('small', there); await until(() => s.row() && s.row().received > 0, 8000); await s.b.quit(); const shut = s.says(), old = s.is(); rate = 0;
  const b = await start(side, 'save', { keep: true }); await b.go('3zt://downloads'); const d = await b.page('downloads.html'); await sleep(900); const offers = await d.ev(`[...document.querySelectorAll('.it .acts button')].map(x => x.dataset.c).join()`);
  if (there) { ok('closed half way: the old one is as it was, and starting over is offered', old === 'old' && offers === 'retry,remove', `${shut}; ${offers}`); await d.ev(`document.querySelector('.it [data-c=remove]').click(), 1`); await sleep(800); ok('  taken off the list: it stays too', s.is() === 'old', s.says()); }
  else { await d.ev(`document.querySelector('.it [data-c=resume]')?.click(), 1`); await until(() => s.is() === 'new'); ok('where none was there it goes on from what came', offers.startsWith('resume') && s.is() === 'new', `${shut}; ${offers}; ${s.says()}`); }
  await b.stop(); rate = 15000;
}
w.close(); process.exit(report('The save window'));
