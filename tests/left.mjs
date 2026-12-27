// What stays in memory when a long session is over, process by process, and what lets go of it (Windows CI).
//
//   node tests/left.mjs <3zt | blank | chrome> <folder: see tests/measure.mjs>
//
// The session of tests/soak.mjs, TIMES rounds of it (default 3) or MINUTES long, in 3zT, in Electron with nothing of ours or in Chrome.
// Read at the start and two minutes after everything was closed: each process, what is open, what Chromium itself says it
// keeps (its memory-infra report) and, of 3zT, all that JavaScript holds in the main process and in the bar.
// FLUSH: names of the ways to give memory back that are then tried, one after the other (tests/lib/probe/main.js).
// SWITCHES: for Chromium's start. FEATURES_ON, FEATURES_OFF: names of its features. PROFILE: clean or heavy. Writes tests/out/left-….json
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { OUT, sleep, profileDir, connect } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { startSite } from './lib/site.mjs';
import { sidesOf, probe } from './lib/sides.mjs';
import { open3zt, openBlank, openChrome, round } from './lib/session.mjs';
import { summary, grown } from './lib/heap.mjs';

const [what, folder] = process.argv.slice(2), TIMES = +process.env.TIMES || 3, MINUTES = +process.env.MINUTES || 0, KIND = process.env.PROFILE || 'clean', QUICK = +process.env.QUICK || 1, NAME = process.env.NAME || `${what}-${KIND}`;
const [side] = sidesOf([folder]), site = await startSite(), dir = path.join(profileDir(), 'left'), args = (process.env.SWITCHES || '').split(' ').filter(Boolean);
const chrome = process.env.CHROME || [`${process.env.ProgramFiles}/Google/Chrome/Application/chrome.exe`, '/usr/bin/google-chrome'].find(f => fs.existsSync(f));
await makeProfile(what === 'chrome' ? 'clean' : KIND, { dir, active: KIND === 'heavy' ? site.url + '/p0' : '', settings: { dlAsk: false } });
if (process.env.NOEXT) fs.rmSync(path.join(dir, 'webstore'), { recursive: true, force: true });
// (in the empty Electron the extensions run as well: as 3zT makes them ready, or they stop at the first thing of Chrome's that Electron does not have)
if (what === 'blank' && KIND === 'heavy') {
  const at = path.join(side.dir, 'src'), { patch } = createRequire(import.meta.url)(path.join(at, 'ext-import.js')), shim = fs.readFileSync(path.join(at, 'ext-shim.js'), 'utf8'), kept = path.join(dir, 'webstore');
  for (const id of fs.readdirSync(kept)) for (const v of fs.readdirSync(path.join(kept, id))) patch(path.join(kept, id, v), shim, { store: true });
}
const o = { args, first: [site.url + '/p0'], launch: { profile: dir, log: `left-${NAME}.log` }, env: /clear/.test(process.env.FLUSH || '') ? { TZT_PROBE_CLEAR: '1' } : {} }, app = what === '3zt' ? await open3zt(side, o) : what === 'blank' ? await openBlank(side, o) : await openChrome(chrome, o);
const MB = v => Math.round(v / 104857.6) / 10;

/* Chromium's own report: { pid: { name, size: { malloc: MB, … } } } */
async function report() {
  const c = await connect(await (await fetch('http://127.0.0.1:9444/json/version')).json()), events = []; let end; const done = new Promise(r => { end = r; });
  c.on(m => { if (m.method === 'Tracing.dataCollected') events.push(...m.params.value); if (m.method === 'Tracing.tracingComplete') end(); });
  await c.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['disabled-by-default-memory-infra'], excludedCategories: ['*'], memoryDumpConfig: {} } });
  await c.send('Tracing.requestMemoryDump', { levelOfDetail: 'detailed' }, 60000); await c.send('Tracing.end'); await Promise.race([done, sleep(30000)]); c.close();
  const out = {}, size = a => (a && a.attrs && a.attrs.size && parseInt(a.attrs.size.value, 16)) || 0;
  for (const e of events) if (e.name === 'process_name') (out[e.pid] ||= { size: {} }).name = e.args.name;
  for (const e of events) {
    const all = e.ph === 'v' && e.args.dumps && e.args.dumps.allocators; if (!all) continue; const p = (out[e.pid] ||= { size: {} });
    // (what has a size of its own, down to the third step of its name)
    for (const [k, a] of Object.entries(all)) { const n = k.split('/'), s = size(a); if (s < 104857 || n[0] === 'global' || /^(shared_memory|tracing)$/.test(n[0])) continue; if (n.length <= 3) p.size[k] = MB(s); }
  }
  return out;
}
const kinds = l => l.reduce((o, p) => { o[p.kind] = Math.round(10 * ((o[p.kind] || 0) + p.mb)) / 10; return o; }, {}), sum = l => Math.round(l.reduce((a, p) => a + p.mb, 0));
async function read(name, deep = true) {
  const l = (await app.memory()).filter(p => p.kind !== 'Tracing'), r =   // (that one is started by the report itself)
     { name, total: sum(l), kinds: kinds(l), processes: l };
  if (deep) r.chromium = await report().catch(e => ({ error: e.message }));
  r.open = (await app.ids()).length; if (what === '3zt') r.alive = await probe('alive');
  console.log(name, r.total + ' MB', r.open + ' open', JSON.stringify(r.kinds), r.alive ? JSON.stringify(r.alive) : ''); return r;
}
async function bar(file) {   // everything the toolbar's JavaScript holds
  const f = fs.openSync(file, 'w'), on = m => { if (m.method === 'HeapProfiler.addHeapSnapshotChunk') fs.writeSync(f, m.params.chunk); }; app.bar.on(on);
  await app.bar.send('HeapProfiler.enable'); await app.bar.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false }, 120000); await sleep(1000); app.bar.off(on); await app.bar.send('HeapProfiler.disable'); fs.closeSync(f); return file;
}
const shots = async when => what !== '3zt' ? null : { main: (await probe('heap&file=' + encodeURIComponent(path.join(OUT, `${NAME}-main-${when}.heapsnapshot`)), 120000)).file, bar: await bar(path.join(OUT, `${NAME}-bar-${when}.heapsnapshot`)) };

const all = [], st = { at: 0, round: 0, left: [], still: [], woken: 0 };
await sleep(70000 / QUICK); all.push(await read('start')); const s0 = process.env.HEAP ? await shots('start') : null; await sleep(5000);
const begun = Date.now(), over = () => MINUTES > 0 && Date.now() - begun > MINUTES * 60000;
for (let i = 0; MINUTES ? !over() : i < TIMES; i++) { await round(app, site, st, { over, quick: QUICK }); all.push(await read(`round ${i + 1}`, !!process.env.DEEP && i % +process.env.DEEP === 0)); }
for (let i = 0; i < 5; i++) { const l = (await app.ids()).slice(1); if (!l.length) break; for (const x of l) await app.close(x); await sleep(3000); }
await sleep(120000 / QUICK); all.push(await read('closed'));
for (const how of (process.env.FLUSH || '').split(',').filter(Boolean)) {
  let r;
  if (/critical|moderate/.test(how)) { const c = await connect((await app.br.targets()).find(t => t.type === 'page')); r = await c.send('Memory.simulatePressureNotification', { level: how }); c.close(); } else r = await probe('flush&how=' + how);
  console.log('flush', JSON.stringify(r)); await sleep(30000 / QUICK); all.push(await read('after ' + how));
}
if (process.env.LATER) { await sleep(+process.env.LATER * 1000); all.push(await read('later')); }
if (s0) {
  const s1 = await shots('end'); for (const k of ['main', 'bar']) { const a = summary(s0[k]), b = summary(s1[k]), g = grown(a, b); all.push({ name: 'heap ' + k, start: a.total, end: b.total, grown: g }); console.log(`JavaScript, ${k}: ${MB(a.total)} -> ${MB(b.total)} MB`); for (const x of g.slice(0, 25)) console.log(`  ${(x.size / 1024).toFixed(0)} KB, ${x.count} more: ${x.name}  <- ${x.held}`); }
}
fs.writeFileSync(path.join(OUT, `left-${NAME}.json`), JSON.stringify({ what, KIND, args, still: st.still, woken: st.woken, all }, null, 1));
const [a, b] = ['start', 'closed'].map(n => all.find(x => x.name === n)), names = [...new Set([...Object.keys(a.kinds), ...Object.keys(b.kinds)])];
console.log(`\n| ${app.name} (${KIND}) | start | closed | more |\n|---|---|---|---|\n` + [...names.map(n => [n, a.kinds[n] || 0, b.kinds[n] || 0]), ['all', a.total, b.total]].map(([n, x, y]) => `| ${n} | ${x} | ${y} | ${Math.round(10 * (y - x)) / 10} |`).join('\n'));
if (app.bar) app.bar.close(); await app.br.quit(); site.stop(); process.exit(0);
