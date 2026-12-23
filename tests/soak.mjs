// A long session: hours of ordinary use, repeated, to find what grows, slows down or fails with time (Windows CI).
//
//   node tests/soak.mjs <folder: see tests/measure.mjs>
//
// One round (about 10 minutes): 30 websites opened a few at a time and closed, a video left playing, some tabs left
// alone until they sleep and then opened again, a download, the window resized, quick switching between tabs.
// Every minute it notes memory by kind of process, delays of the main process, what the toolbar uses, how much was
// sent to it, and errors in the log. MINUTES (default 120), PROFILE (clean or heavy). Writes tests/out/soak.json.
// Three hours and longer: memory may not grow after the first hour, and has to come back when the tabs are closed.
import fs from 'node:fs';
import path from 'node:path';
import { OUT, sleep, profileDir, launch, connect } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { startSite } from './lib/site.mjs';
import { sidesOf, probe } from './lib/sides.mjs';
import { table, ok, report } from './lib/report.mjs';
import { GLOBAL, ARABIC } from './site-list.mjs';

const MINUTES = +process.env.MINUTES || 120, KIND = process.env.PROFILE || 'clean', LOG = path.join(OUT, 'soak.log');
const [side] = sidesOf(process.argv.slice(2)), site = await startSite();
const VIDEO = 'https://download.blender.org/peach/bigbuckbunny_movies/BigBuckBunny_640x360.m4v';
const real = GLOBAL.slice(0, 60).flatMap((u, i) => (ARABIC[i] ? [u, ARABIC[i]] : [u]));

fs.rmSync(LOG, { force: true });
await makeProfile(KIND, { dir: path.join(profileDir(), 'soak'), active: site.url + '/p0', settings: { dlAsk: false } });
const br = launch({ ...side.probe, env: { TZT_PROBE: 9601 }, port: 9444, profile: path.join(profileDir(), 'soak'), log: 'soak.log' }), bar = await br.toolbar();
await sleep(+process.env.FIRST || 60000); await probe('reset');
const go = (u, newTab = true) => bar.ev(`ui.send('tab','go',${JSON.stringify({ text: u, newTab })}),1`), tab = (cmd, id) => bar.ev(`ui.send('tab','${cmd}',${id}),1`);
const ids = async () => JSON.parse((await bar.ev('JSON.stringify(S.tabs.map(t => t.id))')) || '[]');

const minutes = [], begun = Date.now(), toolbar = (await probe('windows')).contents.find(c => /\/ui\/toolbar\.html/.test(c.url)).pid, over = () => Date.now() - begun > MINUTES * 60000;
let at = 0, woken = 0, round = 0, left = [];
async function note() {
  const r = await probe('read', 120000).catch(() => null); if (!r) return void minutes.push({ min: Math.round((Date.now() - begun) / 60000), silent: true });
  await probe('reset');
  const u = br.usage(), mem = {}; for (const p of r.processes) { const k = p.pid === toolbar ? 'Toolbar' : p.name || p.type; mem[k] = Math.round((mem[k] || 0) + (p.privateKB || p.workingSetKB) / 1024); }
  // what websites' and extensions' own workers report ("Extension Error" and its lines) is counted on its own
  const log = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '', own = log.replace(/Extension Error:.*(\r?\n(  .*|$))*/gm, '');
  const m = { min: Math.round((Date.now() - begun) / 60000), tabs: (await ids()).length, processes: u.n, memory: u.priv, byKind: mem, mainHeap: Math.round(r.heap / 1048576), barHeap: Math.round((await bar.ev('performance.memory.usedJSHeapSize')) / 1048576),
    delay99: Math.round(r.loop.p99), delayMax: Math.round(r.loop.max), toBarKB: Math.round(Object.entries(r.sent).filter(([k]) => k.startsWith('toolbar ')).reduce((a, [, x]) => a + x.bytes, 0) / 1024), errors: (own.match(/uncaught|unhandled|TypeError|ReferenceError/gi) || []).length, theirs: (log.match(/Extension Error:/g) || []).length };
  minutes.push(m); console.log(JSON.stringify(m)); fs.writeFileSync(path.join(OUT, 'soak.json'), JSON.stringify({ kind: KIND, minutes }, null, 1));
}
await sleep(10000); await note();   // how it is before anything was opened
import { parts } from './lib/growth.mjs';
const grown = []; let next = 0;
async function look(why) { try { const r = await parts(9444), [o] = Object.values(r.out).sort((a, b) => Object.keys(b.all).length - Object.keys(a.all).length); grown.push({ why, min: Math.round((Date.now() - begun) / 60000), totals: o.totals, all: o.all, v8: await probe('spaces').catch(() => null) }); fs.writeFileSync(path.join(OUT, 'growth.json'), JSON.stringify(grown, null, 1)); console.log('GROWTH', why, JSON.stringify(o.totals)); } catch (e) { console.log('GROWTH failed', e.message); } }
await look('start');
const timer = setInterval(() => note().catch(e => console.log(e.message)), 60000);

while (!over()) {
  if (Date.now() - begun > next * 60000) { next += 30; await look('round'); }
  const start = await ids();
  await go(VIDEO); await sleep(5000);
  const v = (await br.targets()).find(t => t.url === VIDEO); if (v) { const c = await connect(v); await c.ev(`(() => { const v = document.querySelector('video'); v.muted = true; v.loop = true; v.play(); })()`); c.close(); }
  for (let i = 0; i < 30 && !over(); i++) {
    await go(i % 2 ? real[at++ % real.length] : `${site.url}/${i % 10 === 4 ? 'news' : 'p' + (i % 10)}?${at++}`); await sleep(i % 5 === 4 ? 25000 : 6000);
    const open = (await ids()).filter(x => !start.includes(x)); if (i % 5 === 4) for (const x of open.slice(1, 4)) await tab('close', x);
  }
  await go(`${site.url}/big.bin?mb=60`); await sleep(5000);
  // (every fourth round the ones left alone since the first are opened too: they have gone to sleep, and this wakes them)
  const wake = round % 4 === 3, pages = async () => (await probe('windows')).contents.length, was = await pages(), all = (await ids()).filter(x => wake || !left.includes(x)); for (let i = 0; i < 40; i++) { await tab('activate', all[i % all.length]); await sleep(150); }
  woken += Math.max(0, await pages() - was);
  for (const [w, h] of [[900, 700], [1366, 768], [1700, 950], [1366, 768]]) { await probe(`size&w=${w}&h=${h}`); await sleep(1500); }
  await tab('activate', start[0]); await sleep(60000);
  const others = (await ids()).filter(x => x !== start[0]); if (round++ % 4 === 0) left = others.slice(-8);   // (8 stay, and are left alone until they sleep)
  for (const x of others) if (!left.includes(x)) await tab('close', x);
}
clearInterval(timer); await sleep(5000);
for (const x of (await ids()).slice(1)) await tab('close', x);
await sleep(120000); await note(); await look('closed');

const good = minutes.filter(m => !m.silent), hours = (good.at(-1).min - good[Math.min(20, good.length - 1)].min) / 60 || 1, grow = k => Math.round((avg(good.slice(-15), k) - avg(good.slice(15, 30), k)) / hours);
function avg(a, k) { return a.length ? a.reduce((x, m) => x + (typeof k === 'function' ? k(m) : m[k]), 0) / a.length : 0; }
const main = m => m.byKind.Browser || 0;
table(`soak ${KIND} ${MINUTES} min`, `| | first half hour | last quarter of an hour | per hour |\n|---|---|---|---|\n` + [['Memory, all processes (MB)', 'memory'], ['Memory, main process (MB)', main], ['JavaScript memory, main process (MB)', 'mainHeap'], ['JavaScript memory, toolbar (MB)', 'barHeap'], ['Processes', 'processes'], ['Main process delay, 99% (ms)', 'delay99']].map(([n, k]) => `| ${n} | ${Math.round(avg(good.slice(15, 30), k))} | ${Math.round(avg(good.slice(-15), k))} | ${grow(k)} |\n`).join('')
  + `\nErrors in the log: ${good.at(-1).errors} (of extensions and websites: ${good.at(-1).theirs}). Minutes without an answer: ${minutes.length - good.length}. At the end, one tab: ${good.at(-1).memory} MB, ${good.at(-1).processes} processes.\n`);
ok('no errors in the log', good.at(-1).errors === 0, String(good.at(-1).errors)); ok('the browser answered every minute', minutes.length === good.length);
ok('main process delay stays under 30 ms (99%)', good.slice(5).every(m => m.delay99 <= 30), `highest ${Math.max(...good.slice(5).map(m => m.delay99))} ms`);
const first = good[0].memory, last = good.at(-1).memory, long = MINUTES >= 180, later = good.filter(m => m.min >= 60).slice(0, -1);
// megabytes per hour: the straight line closest to every minute after the first hour
const slope = k => { const x = later.map(m => m.min / 60), y = later.map(k), mx = x.reduce((a, b) => a + b, 0) / x.length, my = y.reduce((a, b) => a + b, 0) / y.length; return Math.round(10 * x.reduce((a, v, i) => a + (v - mx) * (y[i] - my), 0) / x.reduce((a, v) => a + (v - mx) ** 2, 0)) / 10; };
console.log(`Tabs woken: ${woken}. Memory before anything was opened ${first} MB, two minutes after everything was closed ${last} MB`, JSON.stringify([good[0].byKind, good.at(-1).byKind]));
if (MINUTES >= 45) ok('tabs slept and were woken', woken > 0, String(woken));
if (long) {
  for (const [n, k] of [['the main process', main], ['the toolbar', m => m.byKind.Toolbar || 0]]) { const v = slope(k); ok(`memory of ${n} does not grow after the first hour (3 MB an hour)`, v <= 3, `${v} MB an hour`); }
  ok('with everything closed the memory comes back (15%)', last <= first * 1.15, `${first} -> ${last} MB`);
}
bar.close(); await br.quit(); site.stop();
process.exit(process.env.ONLY_MEASURE ? (report('soak'), 0) : report('soak'));
