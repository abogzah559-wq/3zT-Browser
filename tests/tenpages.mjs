// The memory of ten ordinary pages as gate L4 measures it (tests/lightness.mjs), many more times and process by process:
// this version and the last release in turn on the same machine.
//   ROUNDS=30 node tests/tenpages.mjs . base
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { OUT, sleep, launch } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { startSite } from './lib/site.mjs';
import { sidesOf, turns } from './lib/sides.mjs';

const sides = sidesOf(process.argv.slice(2)), rows = [], ROOT = process.env.TZT_PROFILE, site = await startSite(), mid = a => { const s = a.toSorted((x, y) => x - y), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; }, mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const kind = c => (/--type=(\S+)/.exec(c) || [, 'main'])[1].replace('utility', (/--utility-sub-type=(\S+)/.exec(c) || [, 'utility'])[1].replace(/\.mojom.*/, ''));
const priv = pids => (process.platform === 'win32'
  ? execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${pids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { '{0} {1}' -f $_.Id, $_.PrivateMemorySize64 }; exit 0`]).toString().trim().split(/\r?\n/).map(l => l.split(' ').map(Number))
  : pids.map(p => { try { const t = fs.readFileSync(`/proc/${p}/smaps_rollup`, 'utf8'), kb = k => +(new RegExp(`^${k}:\\s+(\\d+)`, 'm').exec(t) || [])[1] * 1024; return [p, kb('Private_Clean') + kb('Private_Dirty')]; } catch (e) { return [p, 0]; } }));
const parts = br => { const by = {}, l = br.tree(), m = new Map(priv(l.map(p => p.pid))); for (const p of l) (by[kind(p.cmd)] ||= []).push(Math.round((m.get(p.pid) || 0) / 1048576)); for (const k in by) by[k].sort((a, b) => b - a); return by; };
for (const s of turns(sides, +process.env.ROUNDS || 10)) {
  await makeProfile('clean', { dir: path.join(ROOT, `${s.name}-L4`), tabs: 1, settings: { memorySaverMin: 0 } });
  const br = launch({ ...s.plain, port: 9444, profile: path.join(ROOT, `${s.name}-L4`) }), bar = await br.toolbar(); await sleep(12000);
  const first = parts(br); for (let i = 0; i < 10; i++) { await bar.ev(`ui.send('tab','go',${JSON.stringify({ text: `${site.url}/p${i}`, newTab: true })}),1`); await sleep(1500); }
  const u = br.usage(), at = parts(br); await sleep(20000); const v = br.usage(), later = parts(br); bar.close(); await br.stop();
  rows.push({ s: s.name, priv: u.priv, n: u.n, laterPriv: v.priv, laterN: v.n, first, at, later }); console.log(JSON.stringify(rows.at(-1)));
}
const sum = a => (a || []).reduce((x, y) => x + y, 0);
for (const n of ['before', 'now']) { const r = rows.filter(x => x.s === n), p = r.map(x => x.priv), all = [...new Set(rows.flatMap(x => Object.keys(x.at)))];
  console.log(`RESULT ${n.padEnd(6)} ${r.length}: middle ${mid(p)} MB, mean ${mean(p).toFixed(1)}, least ${Math.min(...p)}, most ${Math.max(...p)} | 20 s later: middle ${mid(r.map(x => x.laterPriv))}, mean ${mean(r.map(x => x.laterPriv)).toFixed(1)}`);
  console.log(`RESULT ${n.padEnd(6)} by kind, mean: ${all.map(k => `${k} ${mean(r.map(x => sum(x.at[k]))).toFixed(1)}`).join(', ')}`); console.log(`RESULT ${n.padEnd(6)} every one: ${p.toSorted((a, b) => a - b).join(' ')}`); }
fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'tenpages.json'), JSON.stringify(rows)); process.exit(0);
