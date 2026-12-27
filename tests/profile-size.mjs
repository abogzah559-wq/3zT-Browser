// The files of a new profile after the browsing of L8 (tests/lightness.mjs), in two versions, file by file.
import fs from 'node:fs';
import path from 'node:path';
import { sleep, profileDir, launch } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { startSite } from './lib/site.mjs';
import { sidesOf, turns } from './lib/sides.mjs';

const site = await startSite(), all = {}, names = [];
const files = (d, r = '') => fs.readdirSync(path.join(d, r), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(d, path.join(r, e.name)) : [[path.join(r, e.name), fs.statSync(path.join(d, r, e.name)).size]]));
let k = 0;
for (const s of turns(sidesOf(process.argv.slice(2)), 3)) {
  const dir = path.join(profileDir(), `size-${k++}`), name = `${s.name}${k}`; names.push(name);
  await makeProfile('clean', { dir });
  const br = launch({ ...s.plain, port: 9444, profile: dir }), bar = await br.toolbar();
  for (let i = 0; i < 60; i++) { await bar.ev(`ui.send('tab','go',${JSON.stringify({ text: `${site.url}/p${i % 10}?${i}`, newTab: i % 6 === 5 })}),1`); await sleep(1000); }
  bar.close(); await br.quit(); let sum = 0;
  for (const [f, n] of files(dir)) { const g = f.replace(/[0-9a-f]{8,}/gi, '#').split(path.sep).slice(0, 3).join('/'); (all[g] ||= {})[name] = (all[g][name] || 0) + n; sum += n; }
  console.log(name, (sum / 1048576).toFixed(2), 'MB');
}
const gap = r => { const v = names.map(n => r[n] || 0); return Math.max(...v) - Math.min(...v); };
console.log(['KB'.padEnd(64), ...names.map(n => n.padStart(9))].join(''));
for (const [g, r] of Object.entries(all).sort((a, b) => gap(b[1]) - gap(a[1])).slice(0, 40)) console.log([g.padEnd(64), ...names.map(n => ((r[n] || 0) / 1024).toFixed(1).padStart(9))].join(''));
site.stop(); process.exit(0);
