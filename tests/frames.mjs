// The bar with 30 tabs on a slow computer (the processor made four times slower): opening the menus and the suggestions
// and going from tab to tab, no frame of the bar takes longer than there is for it (16.7 ms, 60 frames in a second).
//   node tests/frames.mjs <3zT.exe | electron> [app folder]      SLOW 4   ROUNDS 5
//
// Counted from Chromium's own record of the bar's process: a frame is everything its main thread did from one picture
// to the next. Each step is done ROUNDS times; the middle one counts (a test machine stops for a moment now and then).
import { sleep, median, connect } from './lib/browser.mjs';
import { SITE, open, done } from './lib/faces.mjs';
import { ok, report, table } from './lib/report.mjs';

const [exe, app] = process.argv.slice(2), SLOW = +process.env.SLOW || 4, ROUNDS = +process.env.ROUNDS || 5, FRAME = 16.7, TABS = 30;
const b = await open(exe, app, { lang: process.env.FRAMES_LANG || 'ar', dir: process.env.TZT_PROFILE });
await b.go(SITE + '/', false); for (let i = 1; i < TABS; i++) { await b.go(`${SITE}/tab-${i}`); await sleep(250); } await sleep(4000);
const tb = await b.toolbar(), bar = code => tb.ev(code, true);
await tb.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
const STEPS = {
  'the menu': [`openDrop('menu', $('menuBtn'))`, `closeDrop()`], 'the ad blocker': [`openDrop('shield', $('menuBtn'))`, `closeDrop()`], 'tab search': [`openDrop('tabs', $('tabSearch'))`, `closeDrop()`],
  'downloads': [`openDrop('dl', $('dlBtn'))`, `closeDrop()`], 'a right-click menu': [`document.querySelector('.tab.on').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 20 }))`, `closeDrop()`],
  'suggestions': [`(a => { a.focus(); a.value = 'news'; a.dispatchEvent(new Event('input', { bubbles: true })); })($('addr'))`, `$('addr').blur(), closeDrop()`],
  'to the next tab': [`ui.send('tab', 'activate', S.tabs[(S.tabs.findIndex(t => t.id === S.activeId) + 1) % S.tabs.length].id)`, '0'],
};
const rows = Object.entries(STEPS).map(([name]) => ({ name, longest: [], count: [] }));
for (let r = 0; r < ROUNDS; r++) for (const [i, [name, [show, hide]]] of Object.entries(STEPS).entries()) {
  const [events] = await Promise.all([b.trace(1900, ['disabled-by-default-devtools.timeline', 'blink.user_timing']), (async () => { await sleep(500); await bar(`performance.mark('begins'), ${show}, 1`); await sleep(900); await bar(`performance.mark('ends'), 1`); })()]);
  const from = events.find(e => e.name === 'begins'), to = events.find(e => e.name === 'ends'); if (!from || !to) { rows[i].longest.push(NaN); continue; }
  const mine = events.filter(e => e.pid === from.pid && e.tid === from.tid && e.ts >= from.ts - 1000 && e.ts < to.ts), tasks = mine.filter(e => e.name === 'RunTask' && e.dur);
  // a frame ends where its picture is handed over
  const cuts = mine.filter(e => e.name === 'Commit').map(e => e.ts + (e.dur || 0)).sort((x, y) => x - y), frames = new Map();
  for (const t of tasks) { const k = cuts.findIndex(c => t.ts < c); frames.set(k, (frames.get(k) || 0) + t.dur / 1000); }
  if (process.env.SHOW) console.log(name, [...frames.values()].map(v => v.toFixed(1)).join(' '), '| tasks', tasks.map(t => t.dur / 1000).filter(v => v > 5).map(v => v.toFixed(1)).join(' '));
  rows[i].longest.push(Math.max(0, ...frames.values())); rows[i].count.push(frames.size); await bar(`${hide}, 1`); await sleep(350);
}
table(`The bar's longest frame, ${TABS} tabs, processor ${SLOW} times slower`, ['| step | longest frame, ms (middle of ' + ROUNDS + ') | each time |', '|---|---|---|', ...rows.map(r => `| ${r.name} | ${median(r.longest).toFixed(1)} | ${r.longest.map(v => v.toFixed(1)).join(' ')} |`)].join('\n'));
for (const r of rows) ok(`${r.name}: no frame is late`, r.longest.every(v => v > 0) && median(r.longest) <= FRAME, `${median(r.longest).toFixed(1)} ms at most`);
tb.close(); await b.quit(); done(); process.exit(report('frames'));
