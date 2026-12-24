// How much processor a browser that was just opened uses, exactly as tests/resources.mjs measures it (15 s to settle, then
// 20 s), but many more times: this version and the last release in turn on the same machine.
//   ROUNDS=30 node tests/startcpu.mjs . base
import fs from 'node:fs';
import path from 'node:path';
import { OUT, sleep, launch, freshProfile, cpuBetween, tree } from './lib/browser.mjs';
import { sidesOf, turns } from './lib/sides.mjs';

const sides = sidesOf(process.argv.slice(2)), rows = [], mid = a => { const s = a.toSorted((x, y) => x - y), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; }, mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const kind = c => (/--type=(\S+)/.exec(c) || [, 'main'])[1].replace('utility', (/--utility-sub-type=(\S+)/.exec(c) || [, 'utility'])[1].replace(/\.mojom.*/, ''));
for (const s of turns(sides, +process.env.ROUNDS || 10)) {
  freshProfile({ 'settings.json': { restoreTabs: false, dlAsk: false, memorySaverMin: 0 } });
  const br = launch({ ...s.plain, port: 9444 }); const bar = await br.toolbar(); bar.close();
  await sleep(15000); const names = new Map(tree(br.pid, null, br.started).map(p => [p.pid, kind(p.cmd)])), a = br.usage(), t = Date.now(), at = new Date().getSeconds();
  await sleep(20000); const b = br.usage(), for_ = Date.now() - t, by = {};
  for (const [pid, ms] of b.cpuMs) if (a.cpuMs.has(pid)) by[names.get(pid) || '?'] = (by[names.get(pid) || '?'] || 0) + ms - a.cpuMs.get(pid);
  rows.push({ s: s.name, cpu: Math.round(cpuBetween(a, b) / for_ * 1000) / 10, ms: Math.round(cpuBetween(a, b)), minute: at + for_ / 1000 >= 60, by }); await br.stop();
  console.log(JSON.stringify(rows.at(-1)));
}
for (const n of ['before', 'now']) { const r = rows.filter(x => x.s === n), k = [...new Set(r.flatMap(x => Object.keys(x.by)))]; console.log(`RESULT ${n.padEnd(6)} ${r.length} starts: middle ${mid(r.map(x => x.cpu))}%, mean ${mean(r.map(x => x.cpu)).toFixed(3)}%, least ${Math.min(...r.map(x => x.cpu))}, most ${Math.max(...r.map(x => x.cpu))}; ms by process: ${k.map(q => `${q} ${mean(r.map(x => x.by[q] || 0)).toFixed(1)}`).join(', ')}`); }
// how often the middle of ten is more than 19% above the middle of ten others of the SAME version
for (const n of ['before', 'now']) { const v = rows.filter(x => x.s === n).map(x => x.cpu), pick = () => Array.from({ length: 10 }, () => v[Math.random() * v.length | 0]); let over = 0; for (let i = 0; i < 20000; i++) { const a = mid(pick()), b = mid(pick()); if (b > a * 1.19) over++; } console.log(`RESULT ${n} against itself, ten starts each: over the limit in ${(over / 200).toFixed(1)}% of tries`); }
fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'startcpu.json'), JSON.stringify(rows)); process.exit(0);
