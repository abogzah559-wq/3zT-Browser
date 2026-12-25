// The private memory of the toolbar's and the new tab page's process after a start, for several copies of the source in turn
//   ROUNDS=20 node tests/pagemem.mjs <name>=<folder> …
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { OUT, sleep, launch, freshProfile, tree } from './lib/browser.mjs';
import { turns } from './lib/sides.mjs';

const sides = process.argv.slice(2).map(a => { const [name, dir] = a.split('='); return { name, dir: path.resolve(dir) }; }), rows = [], exe = path.resolve('electron-bin/electron.exe');
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const mb = pids => execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${pids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { '{0} {1}' -f $_.Id, $_.PrivateMemorySize64 }`], { encoding: 'utf8' }).trim().split(/\r?\n/).map(l => +l.split(' ')[1] / 1048576).sort((a, b) => a - b);
for (const s of turns(sides, +process.env.ROUNDS || 10)) {
  freshProfile({ 'settings.json': { restoreTabs: false, dlAsk: false, memorySaverMin: 0 } });
  const br = launch({ exe, app: s.dir, port: 9444 }); await br.find('ui/toolbar.html'); await sleep(18000);
  const now = () => mb(tree(br.pid, null, br.started).filter(p => p.cmd.includes('--type=renderer')).map(p => p.pid)).map(x => +x.toFixed(2)); const v = now(); await sleep(17000); rows.push({ s: s.name, v, w: now() }); console.log(JSON.stringify(rows.at(-1))); await br.stop();
}
for (const k of ['v', 'w']) for (const { name } of sides) { const r = rows.filter(x => x.s === name && x[k].length === 2); console.log(`RESULT after ${k === 'v' ? 18 : 35} s ${name.padEnd(8)} ${r.length}: toolbar ${mean(r.map(x => x[k][0])).toFixed(2)}, new tab page ${mean(r.map(x => x[k][1])).toFixed(2)}, both ${mean(r.map(x => x[k][0] + x[k][1])).toFixed(2)}`); }
fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'pagemem.json'), JSON.stringify(rows)); process.exit(0);
