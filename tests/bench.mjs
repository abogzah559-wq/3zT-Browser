// Memory comparison: 3zT vs Google Chrome vs Brave (Windows).
//   node tests/bench.mjs <3zT.exe> [chrome.exe] [brave.exe]
// Each browser: its own new profile, the same 3 websites in 3 tabs, measured 30 s and 60 s after the last tab opened,
// two rounds in opposite order, averaged. Sums every process of the browser. Writes tests/out/bench.json and bench.md.
import fs from 'node:fs';
import path from 'node:path';
import { OUT, sleep, launch, freshProfile } from './lib/browser.mjs';
import { table } from './lib/report.mjs';

const [zt, chrome, brave] = process.argv.slice(2);
const SITES = ['https://en.wikipedia.org/wiki/Web_browser', 'https://github.com/electron/electron', 'https://stackoverflow.com/questions'];
const avg = a => Math.round(a.reduce((x, y) => x + y, 0) / a.length);

async function run(label, exe) {
  if (!exe || !fs.existsSync(exe)) { console.log(`skip ${label} (not found: ${exe || ''})`); return null; }
  const is3zt = label === '3zT';
  if (is3zt) freshProfile();
  const br = launch({ exe, other: !is3zt, args: is3zt ? [SITES[0]] : SITES });
  if (is3zt) { await sleep(8000); for (const s of SITES.slice(1)) { br.open(s); await sleep(4000); } }
  await sleep(30000); const a = br.usage();
  await sleep(30000); const b = br.usage();
  await br.stop();
  const r = { label, processes: b.n, ws: avg([a.ws, b.ws]), priv: avg([a.priv, b.priv]) };
  console.log(JSON.stringify(r));
  return r;
}

const order = [['3zT', zt], ['Google Chrome', chrome], ['Brave', brave]], all = [];
for (const round of [order, [...order].reverse()]) for (const [l, e] of round) { const r = await run(l, e); if (r) all.push(r); }
const res = order.map(([label]) => all.filter(r => r.label === label)).filter(g => g.length)
  .map(g => ({ browser: g[0].label, processes: avg(g.map(r => r.processes)), workingSetMB: avg(g.map(r => r.ws)), privateMB: avg(g.map(r => r.priv)) }));
fs.writeFileSync(path.join(OUT, 'bench.json'), JSON.stringify(res, null, 1));
const md = '| Browser | Processes | Memory (working set) | Memory (private) |\n|---|---|---|---|\n'
  + res.map(r => `| ${r.browser} | ${r.processes} | ${r.workingSetMB} MB | ${r.privateMB} MB |\n`).join('');
fs.writeFileSync(path.join(OUT, 'bench.md'), md);
table('bench', md);
