// who uses the processor while nobody is there, per process every 15 s, and what the tasks were.   node tests/idlewho.mjs <minutes> <kind> <folder…>
import path from 'node:path';
import { launch, sleep, usage } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { startSite } from './lib/site.mjs';
const [, , MIN, KIND, ...dirs] = process.argv, ROOT = process.env.TZT_PROFILE, site = await startSite(), electron = path.resolve('electron-bin/electron.exe');
for (const d of dirs) {
  const dir = path.join(ROOT, path.basename(d)); await makeProfile(KIND, { dir, tabs: 1, settings: { memorySaverMin: 0 } });
  const br = launch({ exe: electron, app: path.resolve(d), args: [], port: 9444, profile: dir }), bar = await br.toolbar();
  await sleep(8000); await bar.ev(`ui.send('tab','go',{text:'${site.url}/p0'}),1`); bar.close(); const t0 = Date.now(), all = {};
  const look = () => { const ps = br.tree(), u = usage(ps.map(p => p.pid)).cpuMs; return Object.fromEntries(ps.map(p => [p.pid + ' ' + ((/--utility-sub-type=\S*?(\w+\.\w+)(?:\s|$)/.exec(p.cmd) || /--type=(\S+)/.exec(p.cmd) || [])[1] || 'main'), u.get(p.pid) || 0])); };
  console.log(`##[group]${d} ${KIND}`);
  let a = look(); for (let i = 0; i < MIN * 4; i++) {
    await sleep(15000); const b = look(), s = Math.round((Date.now() - t0) / 1000), l = Object.entries(b).map(([k, v]) => [k, v - (a[k] || 0)]).filter(x => x[1] > 0); a = b;
    console.log(s + 's', l.reduce((n, x) => n + x[1], 0) + ' ms', l.map(x => x.join(':')).join('  ')); if (s > 60) for (const [k, v] of l) all[k] = (all[k] || 0) + v;
  }
  console.log('##[endgroup]'); console.log(`${d} ${KIND}: after the first minute, ms:`, Object.values(all).reduce((n, x) => n + x, 0), JSON.stringify(all));
  const ev = await br.trace(60000, ['toplevel', 'toplevel.flow', 'v8', 'devtools.timeline', 'viz', 'electron', 'mojom', 'power', 'base']), by = {}, names = {};
  for (const e of ev) { if (e.name === 'process_name') names[e.pid] = e.args.name; if (e.name === 'thread_name') names[e.pid + '/' + e.tid] = e.args.name; }
  for (const e of ev) if (/RunTask$/.test(e.name) && e.ph === 'X') { const k = `${names[e.pid] || e.pid} ${names[e.pid + '/' + e.tid] || e.tid} | ${(e.args.src_file || (e.args.task && e.args.task.posted_from && e.args.task.posted_from.file_name) || '?')}:${e.args.src_func || (e.args.task && e.args.task.posted_from && e.args.task.posted_from.function_name) || ''}`; by[k] ||= [0, 0]; by[k][0]++; by[k][1] += (e.tdur || e.dur || 0) / 1000; }
  console.log(`${d}: tasks in 60 s (times, ms)`); for (const [k, v] of Object.entries(by).sort((x, y) => y[1][1] - x[1][1]).slice(0, 22)) console.log('   ', v[0], v[1].toFixed(1), k);
  await br.stop();
}
site.stop(); process.exit(0);
