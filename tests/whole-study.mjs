// A page has the whole screen and another tab is chosen: when does the page know that it has it no more, while it is hidden and when it is shown again?
//   node tests/whole-study.mjs <folder with Electron>       ROUNDS (default 20)
import { website, html, start, click, until, sleep, probe } from './lib/drive.mjs';
import { sidesOf } from './lib/sides.mjs';

const [side] = sidesOf([process.argv[2]]), ROUNDS = +process.env.ROUNDS || 20, WAITS = [0, 0, 0, 30, 100, 400];
const w = await website({ '/film': (q, r) => html(r, `<title>film</title><body style="margin:0"><button style="position:absolute;left:20px;top:20px;width:200px;height:60px" onclick="document.documentElement.requestFullscreen()">whole</button><script>window.log = []; const t0 = performance.now(); for (const n of ['fullscreenchange', 'fullscreenerror', 'visibilitychange', 'resize']) (n === 'resize' ? window : document).addEventListener(n, () => log.push([n, !!document.fullscreenElement, document.visibilityState, innerWidth + 'x' + innerHeight, Math.round(performance.now() - t0)]));</script>`) });
const windows = async () => (await probe('state')).windows.filter(x => !x.small), full = async () => (await windows())[0].full;
const b = await start(side, 'whole'); await b.go(w.base + '/other'); await b.page('/other'); await b.go(w.base + '/film'); const p = await b.page('/film'); await sleep(700); const whole = () => p.ev('!!document.fullscreenElement');
/* ms until it is so, or -1 */
const when = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return Date.now() - t; await sleep(20); } return -1; };
for (let i = 0; i < ROUNDS; i++) for (const wait of WAITS) {
  await p.ev('log.length = 0, 1'); await probe('whole-times'); await click(p, 60, 40); const on = await until(full, 4000) && await until(whole, 2000); await sleep(wait);
  await b.tab('/other', 'activate'); const win = await when(async () => !(await full()), 3000), hidden = await when(async () => !(await whole()), 2500), log = hidden === -1 || hidden > 400 ? await p.ev('log') : 0;
  await b.tab('film', 'activate'); const shown = await when(async () => !(await whole()), 3000), size = await p.ev(`innerWidth + 'x' + innerHeight + ' ' + document.visibilityState`);
  console.log('ROW ' + JSON.stringify({ wait, on: !!on, win, hidden, shown, size, times: await probe('whole-times'), ...(log ? { log, after: await p.ev('log') } : {}) }));
  if (shown === -1) await p.ev('document.exitFullscreen().catch(() => {}), 1'); await sleep(300);
}
await b.stop(); process.exit(0);
