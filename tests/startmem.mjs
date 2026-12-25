// Memory and processor of a browser that was just opened, by kind of process, as tests/resources.mjs measures them
// (15 s to settle, then 20 s), for several copies in turn on one machine.
//   ROUNDS=20 node tests/startmem.mjs <name>=<folder> …
import fs from 'node:fs';
import path from 'node:path';
import { OUT, sleep, launch, freshProfile, tree, usage } from './lib/browser.mjs';
import { sidesOf, turns } from './lib/sides.mjs';

const sides = process.argv.slice(2).map(a => { const [name, dir] = a.split('='); return { ...sidesOf([dir])[0], name }; });
const mid = a => { const s = a.toSorted((x, y) => x - y), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; }, mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const kind = c => (/--type=(\S+)/.exec(c) || [, 'main'])[1].replace('utility', (/--utility-sub-type=(\S+)/.exec(c) || [, 'utility'])[1].replace(/\.mojom.*/, '')), rows = [], port = +process.env.PORT || 9444;
for (const s of turns(sides, +process.env.ROUNDS || 10)) {
  freshProfile({ 'settings.json': { restoreTabs: false, dlAsk: false, memorySaverMin: 0 } });
  const br = launch({ ...s.plain, ...(process.env.EXE ? { exe: process.env.EXE, app: s.dir } : {}), port }); await br.find('ui/toolbar.html');
  await sleep(15000); const a = br.usage(), t = Date.now(); await sleep(20000); const b = br.usage(), took = Date.now() - t;
  const names = tree(br.pid, null, br.started).map(p => [p.pid, kind(p.cmd)]).sort((x, y) => x[0] - y[0]), mem = {}, cpu = {}; let nth = 0;
  for (const [pid, k0] of names) { const k = k0 === 'renderer' ? `renderer${++nth}` : k0, u = process.env.EACH === '0' ? null : usage([pid]); if (u) mem[k] = (mem[k] || 0) + u.priv; if (a.cpuMs.has(pid)) cpu[k] = (cpu[k] || 0) + b.cpuMs.get(pid) - a.cpuMs.get(pid); }
  rows.push({ s: s.name, priv: b.priv, first: a.priv, cpu: Math.round(Object.values(cpu).reduce((x, y) => x + y, 0) / took * 1000) / 10, mem, ms: cpu }); await br.stop(); console.log(JSON.stringify(rows.at(-1)));
}
for (const { name } of sides) {
  const r = rows.filter(x => x.s === name), all = f => [...new Set(r.flatMap(x => Object.keys(x[f])))].map(k => `${k} ${mean(r.map(x => x[f][k] || 0)).toFixed(1)}`).join(', ');
  console.log(`RESULT ${name.padEnd(8)} ${r.length} starts: memory middle ${mid(r.map(x => x.priv))} mean ${mean(r.map(x => x.priv)).toFixed(2)}, processor middle ${mid(r.map(x => x.cpu))} mean ${mean(r.map(x => x.cpu)).toFixed(3)} | MB: ${all('mem')} | ms: ${all('ms')}`);
}
fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'startmem.json'), JSON.stringify(rows)); process.exit(0);
