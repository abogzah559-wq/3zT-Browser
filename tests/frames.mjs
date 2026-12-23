// The bar with 30 tabs on a slow computer (the processor made four times slower): opening the menus and the suggestions
// and going from tab to tab, no frame of the bar takes longer than there is for it (16.7 ms, 60 frames in a second).
//   node tests/frames.mjs <3zT.exe | electron> [app folder]      SLOW 4   ROUNDS 5
//   node tests/frames.mjs <exe> <app folder or ""> <electron> <app folder of the last release>
//
// Counted from Chromium's own record of the bar's process: a frame is everything its main thread did from one picture
// to the next. Each step is done ROUNDS times; the middle one counts (a test machine stops for a moment now and then).
//
// GitHub's machines are not equally fast: the same bar took 13 ms on one and 18 on another. With the last release given,
// that one is measured on the same machine too, before and after; a step over 16.7 ms fails unless it took the last
// release as long (10% for chance; its menu stands for a step it does not have). The table says all of it.
import { sleep, poll, median } from './lib/browser.mjs';
import { SITE, open, done } from './lib/faces.mjs';
import { ok, report, table } from './lib/report.mjs';

const [exe, app, exe0, app0] = process.argv.slice(2), SLOW = +process.env.SLOW || 4, ROUNDS = +process.env.ROUNDS || 5, FRAME = 16.7, TABS = 30;
const STEPS = {
  'the menu': [`openDrop('menu', $('menuBtn'))`, `closeDrop()`], 'the ad blocker': [`openDrop('shield', $('menuBtn'))`, `closeDrop()`], 'tab search': [`openDrop('tabs', $('tabSearch'))`, `closeDrop()`],
  'downloads': [`openDrop('dl', $('dlBtn'))`, `closeDrop()`], 'a right-click menu': [`document.querySelector('.tab.on').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 20 }))`, `closeDrop()`, `typeof showCtx === 'function'`],
  'suggestions': [`(a => { a.focus(); a.value = 'news'; a.dispatchEvent(new Event('input', { bubbles: true })); })($('addr'))`, `$('addr').blur(), closeDrop()`],
  'to the next tab': [`ui.send('tab', 'activate', S.tabs[(S.tabs.findIndex(t => t.id === S.activeId) + 1) % S.tabs.length].id)`, '0'],
};
// how much slower the processor is made, truly: the same work of some milliseconds in the bar, before and after
const WORK = `(() => { const l = []; for (let k = 0; k < 15; k++) { const t = performance.now(); let x = 0; for (let i = 0; i < 1500000; i++) x = (x + i * 7) % 1000003; l.push(performance.now() - t + (x < 0)); } return l.sort((a, b) => a - b)[7]; })()`;
const now = {}, then = {}, slower = [], closed = []; for (const n of Object.keys(STEPS)) { now[n] = []; then[n] = []; }

async function run(exe, app, rounds, into) {
  const b = await open(exe, app, { lang: process.env.FRAMES_LANG || 'ar', dir: process.env.TZT_PROFILE });
  await b.go(SITE + '/', false); for (let i = 1; i < TABS; i++) { await b.go(`${SITE}/tab-${i}`); await sleep(250); } await sleep(4000);
  const tb = await b.toolbar(), bar = code => tb.ev(code, true);
  await bar(WORK); const fast = await bar(WORK); await tb.send('Emulation.setCPUThrottlingRate', { rate: SLOW }); await sleep(500); slower.push(await bar(WORK) / fast);
  for (let r = 0; r < rounds; r++) for (const [name, [show, hide, has]] of Object.entries(STEPS)) {
    if (has && !await bar(has)) continue;
    const [events] = await Promise.all([b.trace(name === 'suggestions' ? 4400 : 1900, ['disabled-by-default-devtools.timeline', 'blink.user_timing']), (async () => { await sleep(500); await bar(`performance.mark('begins'), ${show}, 1`); if (name === 'suggestions') await poll(() => bar(`!$('drop').hidden`), 2400, 50);   // (they come from the internet)
      await sleep(900); await bar(`performance.mark('ends'), 1`); if (hide !== '0' && await bar(`$('drop').hidden || !$('drop').children.length`)) closed.push(name); })()]);
    const from = events.find(e => e.name === 'begins'), to = events.find(e => e.name === 'ends'); if (!from || !to) { into[name].push(NaN); continue; }
    const tasks = events.filter(e => e.pid === from.pid && e.tid === from.tid && e.ts >= from.ts - 1000 && e.ts < to.ts), frames = new Map();
    // a frame ends where its picture is handed over
    const cuts = tasks.filter(e => e.name === 'Commit').map(e => e.ts + (e.dur || 0)).sort((x, y) => x - y);
    for (const t of tasks) if (t.name === 'RunTask' && t.dur) { const k = cuts.findIndex(c => t.ts < c); frames.set(k, (frames.get(k) || 0) + t.dur / 1000); }
    if (process.env.SHOW) console.log(name, [...frames.values()].map(v => v.toFixed(1)).join(' '));
    into[name].push(Math.max(0, ...frames.values())); await bar(`${hide}, 1`); await sleep(350);
  }
  tb.close(); await b.quit();
}
if (exe0) await run(exe0, app0, 3, then);
await run(exe, app, ROUNDS, now);
if (exe0) await run(exe0, app0, 3, then);
done();

ok(`the processor is ${SLOW} times slower`, slower.every(v => v > SLOW * .75), slower.map(v => v.toFixed(1)).join(' '));
ok('every menu was there', !closed.length, closed.join(', '));
const f = v => v.toFixed(1), last = Object.fromEntries(Object.entries(then).filter(([, l]) => l.length).map(([n, l]) => [n, median(l)])), names = Object.keys(STEPS);
table(`The bar's longest frame, ${TABS} tabs, processor ${SLOW} times slower`, [`| step | longest frame, ms (middle of ${ROUNDS}) | ${exe0 ? 'the last release | ' : ''}each time |`, `|---|---|${exe0 ? '---|' : ''}---|`,
  ...names.map(n => `| ${n} | ${f(median(now[n]))}${median(now[n]) > FRAME ? ' (over 16.7)' : ''} | ${exe0 ? (last[n] ? f(last[n]) : 'not there') + ' | ' : ''}${now[n].map(f).join(' ')} |`)].join('\n'));
for (const n of names) { const ms = median(now[n]), ref = last[n] || last['the menu'] || 0; ok(`${n}: no frame is late`, now[n].length === ROUNDS && now[n].every(v => v > 0) && (ms <= FRAME || ms <= ref * 1.1), `${f(ms)} ms at most${exe0 ? `, ${last[n] ? f(last[n]) : 'not there'} in the last release` : ''}`); }
process.exit(report('frames'));
