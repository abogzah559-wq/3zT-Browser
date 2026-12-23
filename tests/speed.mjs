// Page-load speed: 3zT vs Google Chrome vs Brave (Windows CI).
//   node tests/speed.mjs <3zT.exe> [chrome.exe] [brave.exe] [an older 3zT.exe]
// Each browser starts with a new profile and opens the same websites one after another,
// first with an empty cache (cold) and then again (warm). Times come from the page itself
// (Navigation Timing): when the page is usable (DOMContentLoaded) and fully loaded (load event).
// Two passes (PASSES) in opposite browser order; medians are reported. Writes tests/out/speed.md.
import fs from 'node:fs';
import path from 'node:path';
import { OUT, sleep, median, launch, connect, freshProfile } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { table } from './lib/report.mjs';

const [zt, chrome, brave, older] = process.argv.slice(2);
const SITES = ['https://en.wikipedia.org/wiki/Web_browser', 'https://github.com/microsoft/vscode', 'https://stackoverflow.com/questions',
  'https://www.bbc.com/news', 'https://www.cnn.com/', 'https://www.amazon.com/'];

async function run(label, exe, { env = {}, kind, settings, delay } = {}) {
  if (!exe || !fs.existsSync(exe)) return null;
  const is3zt = /3zT/.test(label);
  if (is3zt) { if (kind) { const dir = await makeProfile(kind, { tabs: 1 }); if (settings === 'none') fs.rmSync(path.join(dir, 'extensions'), { recursive: true, force: true }); } else freshProfile(); }
  const br = launch({ exe, port: 9400, other: !is3zt, env, args: is3zt ? [] : ['about:blank'] });
  const page = await br.firstPage(60);
  if (!page) { await br.stop(); return null; }
  await sleep(3000);   // let the browser settle
  const c = await connect(page);
  await c.send('Page.enable'); if (delay) { await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: delay, downloadThroughput: -1, uploadThroughput: -1 }); }
  const rows = [];
  for (const round of ['cold', 'warm']) {
    for (const url of SITES) {
      const loaded = new Promise(r => { const f = d => { if (d.method === 'Page.loadEventFired') { c.off(f); r(); } }; c.on(f); setTimeout(() => { c.off(f); r(); }, 30000); });
      await c.send('Page.navigate', { url });
      await loaded; await sleep(800);
      const v = await c.ev(`(() => { const n = performance.getEntriesByType('navigation')[0]; return n ? [Math.round(n.responseStart), Math.round(n.domContentLoadedEventEnd), Math.round(n.loadEventEnd), location.host] : null; })()`);
      rows.push({ round, url, ttfb: v ? v[0] : 0, dcl: v ? v[1] : 0, load: v ? v[2] : 0 });
    }
  }
  c.close(); await br.stop();
  return { label, rows };
}

const all = [];
const nets = d => [[`3zT, ${d} ms`, zt, { delay: d }], [`3zT, own resolver, ${d} ms`, zt, { delay: d, env: { TZT_TRY: 'dns' } }], [`3zT, background networking, ${d} ms`, zt, { delay: d, env: { TZT_TRY: 'net' } }]];
const order = [...nets(0), ...nets(150), ['Google Chrome', chrome], ['Older 3zT', older], ['3zT, used, two extensions', zt, { kind: 'heavy' }], ['3zT, used, no extensions', zt, { kind: 'heavy', settings: 'none' }]], PASSES = +process.env.PASSES || 2;
for (const pass of Array.from({ length: PASSES }, (_, i) => (i % 2 ? [...order].reverse() : order))) for (const [l, e, o] of pass) { const r = await run(l, e, o); if (r) all.push(r); }
const by = {};
for (const r of all) (by[r.label] = by[r.label] || []).push(...r.rows);
let md = '| Browser | Usable, empty cache | Fully loaded, empty cache | Usable, cached | Fully loaded, cached |\n|---|---|---|---|---|\n';
const res = [];
for (const [label, rows] of Object.entries(by)) {
  const pick = (round, k) => median(rows.filter(x => x.round === round).map(x => x[k]));
  const o = { label, coldDcl: pick('cold', 'dcl'), coldLoad: pick('cold', 'load'), warmDcl: pick('warm', 'dcl'), warmLoad: pick('warm', 'load') };
  res.push(o);
  md += `| ${label} | ${o.coldDcl} ms | ${o.coldLoad} ms | ${o.warmDcl} ms | ${o.warmLoad} ms |\n`;
}
md += `\nMedian over ${SITES.length} websites × ${PASSES} passes (${SITES.map(u => new URL(u).host).join(', ')}).\n`;
fs.writeFileSync(path.join(OUT, 'speed.md'), md);
fs.writeFileSync(path.join(OUT, 'speed.json'), JSON.stringify({ res, all }, null, 1));
table('speed', md);
