// For one run: ten websites, a second window, everything closed but one tab. What does the browser do in the 40 s after that?
// As tests/resources.mjs measures it (from 20 s to 40 s after the last was closed), and the whole time from 8 s on, by process
import fs from 'node:fs'; import path from 'node:path';
import { OUT, sleep, launch, connect, freshProfile, cpuBetween, median } from './lib/browser.mjs'; import { sidesOf, turns } from './lib/sides.mjs';
const SITES = /const SITES = (\[[\s\S]*?\]);/.exec(fs.readFileSync(new URL('resources.mjs', import.meta.url), 'utf8'))[1].match(/https:[^']+/g), sides = sidesOf(['.', 'base']), N = +process.env.N || 12, got = {};
const ev = async (t, x) => { const c = await connect(t), v = await c.ev(x); c.close(); return v; };
for (const s of turns(sides, N)) {
  freshProfile({ 'settings.json': { restoreTabs: false, dlAsk: false, memorySaverMin: 0 } }); const b = launch({ ...s.plain, port: 9444 }), bar = await b.find('ui/toolbar.html'), send = x => ev(bar, x); await sleep(5000);
  for (const [i, u] of SITES.entries()) { await send(`ui.send('tab','go',${JSON.stringify({ text: u, newTab: !!i })}),1`); await sleep(1500); } await sleep(12000); await send(`ui.send('tab','newWindow'),1`); await sleep(6000);
  for (const x of (await b.targets()).filter(x => x.url.includes('ui/toolbar.html') && x.id !== bar.id)) await ev(x, `ui.send('win','close'),1`);
  await send(`(() => { for (const t of S.tabs.slice(1)) ui.send('tab','close',t.id); return 1; })()`); const t0 = Date.now(), at = async s => { await sleep(Math.max(0, t0 + s * 1000 - Date.now())); };
  await at(8); const early = b.usage(); await at(20); const a = b.usage(), ta = Date.now(); await sleep(20000); const z = b.usage(), tz = Date.now();
  const r = { gate: cpuBetween(a, z) / (tz - ta) * 100, whole: cpuBetween(early, z), before20: cpuBetween(early, a), by: [...z.cpuMs].map(([p, ms]) => Math.round(ms - (early.cpuMs.get(p) ?? ms))).filter(x => x > 0).sort((x, y) => y - x) };
  (got[s.name] ||= []).push(r); console.log(`${s.name}: as the gate ${r.gate.toFixed(2)} %, from 8 s to 40 s ${r.whole.toFixed(0)} ms (${r.before20.toFixed(0)} of them before the gate looks), by process ${r.by.join(' ')}`); await b.quit(); await sleep(1500);
}
for (const [k, l] of Object.entries(got)) console.log(`RESULT ${k}: as the gate ${median(l.map(r => r.gate)).toFixed(2)} %, whole ${median(l.map(r => r.whole))} ms, mean ${(l.reduce((x, r) => x + r.whole, 0) / l.length).toFixed(0)} ms`);
process.exit(0);
