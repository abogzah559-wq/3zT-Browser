// How much 3zT asks of the computer, before and after, on the same computer in the same run (Windows, GitHub machine).
//
//   node tests/lightness.mjs <L1,L2…> <folder> <folder to compare with>        (folders: see tests/measure.mjs)
//
//   L1  a window on a page where nothing moves, nobody touching it: CPU time over 5 minutes, pictures drawn
//   L2  the same on the new tab page, 60 seconds after the last movement
//   L3  memory and processes, 60 seconds after opening on the new tab page
//   L4  the same ten local pages in 3zT and in Electron alone: what 3zT adds in memory and CPU time
//   L5  ten websites, a video, a second window, a download (tests/resources.mjs), and the same in Chrome
//   L6  our timers and watchers running in hidden tabs, over 60 seconds
//   L7  hidden helper windows and the download program, 60 seconds after they were last used
//   L8  size of the installed program, and of a new profile after some browsing
// Everything runs with the settings a new user has, except that tabs are kept awake, so a lower number never comes
// from tabs put to sleep. Nothing may be worse than before by more than the noise (tests/lib/noise.json, measured by
// comparing a version with itself). ROUNDS: turns of each side (default 3). Writes tests/out/lightness-<L>.json.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OUT, sleep, poll, median, profileDir, launch, connect, cpuBetween } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { startSite } from './lib/site.mjs';
import { sidesOf, turns, probe } from './lib/sides.mjs';
import { ok, report, table } from './lib/report.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [what, ...folders] = process.argv.slice(2);
const ROUNDS = +process.env.ROUNDS || 3, IDLE = 1000 * (+process.env.IDLE || 300), ROOT = profileDir(), AWAKE = { memorySaverMin: 0 };
const sides = sidesOf(folders), kinds = (process.env.PROFILES || 'clean,heavy').split(',');
const NOISE = JSON.parse(fs.readFileSync(path.join(HERE, 'lib', 'noise.json'), 'utf8'));
const dir = (s, k) => path.join(ROOT, `${s.name}-${k}`);
const rows = [];   // { id, name, unit, gate, values: { now: [], before: [] } }
const put = (id, name, unit, side, v, gate = true) => { let r = rows.find(x => x.name === name); if (!r) rows.push(r = { id, name, unit, gate, values: {} }); (r.values[side] = r.values[side] || []).push(v); console.log(`${side}  ${name}: ${v} ${unit}`); };
const round = v => Math.round(v * 100) / 100;

/* percent of one core used by a browser over `ms`, new and ended processes included as far as they can be seen */
async function cpu(br, ms) { const a = br.usage(), t = Date.now(); await sleep(ms); return round(100 * cpuBetween(a, br.usage()) / (Date.now() - t)); }
/* pictures drawn in `ms`: counted by Chromium's own tracing, after the CPU time was taken */
async function frames(br, ms) {
  const c = await connect(await (await fetch(`http://127.0.0.1:${br.port}/json/version`)).json()); let n = 0, end;
  const done = new Promise(r => { end = r; });
  c.on(m => { if (m.method === 'Tracing.dataCollected') n += m.params.value.filter(e => e.name === 'Display::DrawAndSwap' && e.ph !== 'E').length; if (m.method === 'Tracing.tracingComplete') end(); });
  await c.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['viz'], excludedCategories: ['*'] } });
  await sleep(ms); await c.send('Tracing.end'); await Promise.race([done, sleep(20000)]); c.close(); return n;
}
const go = (bar, url, newTab) => bar.ev(`ui.send('tab','go',${JSON.stringify({ text: url, newTab: !!newTab })}),1`);
const idle = async (L, label, open, settle) => {
  const site = await startSite();
  for (const kind of kinds) for (const s of turns(sides, ROUNDS)) {
    await makeProfile(kind, { dir: dir(s, L), tabs: 1, settings: AWAKE });
    const br = launch({ ...s.plain, port: 9444, profile: dir(s, L) }), bar = await br.toolbar();
    await sleep(8000); if (open) await go(bar, site.url + open); bar.close();
    await sleep(settle);
    put(L, `${label}, ${kind}: CPU`, '% of a core', s.name, await cpu(br, IDLE)); put(L, `${label}, ${kind}: pictures drawn in 30 s`, '', s.name, await frames(br, 30000));
    await br.stop();
  }
  site.stop();
};

const DO = {
  L1: () => idle('L1', 'Page where nothing moves', '/p0', 60000),
  L2: () => idle('L2', 'New tab page, nobody there', '', 60000),
  async L3() {
    for (const kind of kinds) for (const s of turns(sides, ROUNDS)) {
      await makeProfile(kind, { dir: dir(s, 'L3'), settings: AWAKE });
      const br = launch({ ...s.plain, port: 9444, profile: dir(s, 'L3') }); await sleep(60000);
      const u = br.usage(); put('L3', `Just opened, ${kind}: memory`, 'MB', s.name, u.priv); put('L3', `Just opened, ${kind}: processes`, '', s.name, u.n);
      await br.stop();
    }
  },
  async L4() {
    const site = await startSite(), PAGES = Array.from({ length: 10 }, (_, i) => `${site.url}/p${i}`);
    const run = async (br, open) => {
      await sleep(12000); const a = br.usage(), t = Date.now();
      for (const u of PAGES) { await open(u); await sleep(1500); }
      const b = br.usage(), after = round(100 * await cpu(br, 20000) / 100);
      const r = { priv: b.priv, loading: Math.round([...b.cpuMs].reduce((x, [pid, ms]) => x + ms - (a.cpuMs.get(pid) || 0), 0)), after, for: Date.now() - t };
      await br.stop(); return r;
    };
    for (const kind of kinds) for (const s of turns(sides, ROUNDS)) {
      await makeProfile(kind, { dir: dir(s, 'L4'), tabs: 1, settings: AWAKE }); await makeProfile('clean', { dir: dir(s, 'blank') });
      const blank = launch({ ...s.blank, port: 9445, profile: dir(s, 'blank') });
      const empty = await run(blank, async u => { const c = await connect(await blank.find(() => true)); await c.ev(`window.open(${JSON.stringify(u)}),1`, true); c.close(); });
      const br = launch({ ...s.plain, port: 9444, profile: dir(s, 'L4') }), bar = await br.toolbar(), ours = await run(br, u => go(bar, u, true));
      put('L4', `Ten pages, ${kind}: memory above Electron alone`, 'MB', s.name, ours.priv - empty.priv); put('L4', `Ten pages, ${kind}: CPU time to load them above Electron alone`, 'ms', s.name, ours.loading - empty.loading);
      put('L4', `Ten pages, ${kind}: CPU afterwards above Electron alone`, '% of a core', s.name, round(ours.after - empty.after)); put('L4', `Electron alone, ${kind}: memory`, 'MB', s.name, empty.priv, false); put('L4', `Electron alone, ${kind}: CPU time to load them`, 'ms', s.name, empty.loading, false);
    }
    site.stop();
  },
  async L5() {
    const chrome = path.join(process.env.ProgramFiles || '', 'Google/Chrome/Application/chrome.exe');
    for (const s of turns([...sides, ...(fs.existsSync(chrome) ? [{ name: 'chrome', plain: { exe: chrome } }] : [])], ROUNDS)) {
      execFileSync(process.execPath, [path.join(HERE, 'resources.mjs'), s.plain.exe, ...(s.plain.app ? [s.plain.app] : [])], { stdio: 'inherit', env: { ...process.env, TZT_PROFILE: dir(s, 'L5'), RESOURCES_AWAKE: '1', GITHUB_ACTIONS: '' } });
      for (const r of JSON.parse(fs.readFileSync(path.join(OUT, 'resources.json'), 'utf8'))) { put('L5', `${r.label}: memory`, 'MB', s.name, r.priv); put('L5', `${r.label}: CPU`, '% of a core', s.name, r.cpu); }
    }
  },
  async L6() {
    const site = await startSite();
    for (const s of sides) {
      await makeProfile('clean', { dir: dir(s, 'L6'), settings: AWAKE });
      const br = launch({ ...s.probe, port: 9444, profile: dir(s, 'L6') }), bar = await br.toolbar(); await sleep(5000);
      for (const u of ['https://www.youtube.com/watch?v=aqz-KE-bpKQ', site.url + '/news', site.url + '/p3', 'https://en.wikipedia.org/wiki/Web_browser', 'https://www.tiktok.com/@tiktok', site.url + '/p0']) { await go(bar, u, true); await sleep(4000); }
      await sleep(15000); await probe('reset'); await sleep(60000);
      const pages = (await probe('read')).pages.filter(p => /^https?:/.test(p.url)), by = {};
      for (const p of pages) for (const [k, n] of Object.entries(p.n)) if (k.startsWith('hidden ')) by[`${new URL(p.url).host} ${k.slice(7)}`] = (by[`${new URL(p.url).host} ${k.slice(7)}`] || 0) + n;
      put('L6', 'Our work in hidden tabs, one minute', 'calls', s.name, Object.values(by).reduce((a, n) => a + n, 0)); console.log(s.name, by);
      bar.close(); await br.stop();
    }
    site.stop();
  },
  async L7() {
    const site = await startSite();
    for (const s of sides) {
      await makeProfile('clean', { dir: dir(s, 'L7'), settings: { ...AWAKE, dlAsk: false } });
      const br = launch({ ...s.probe, port: 9444, profile: dir(s, 'L7') }), bar = await br.toolbar(); await sleep(5000);
      await go(bar, site.url + '/p0'); await go(bar, site.url + '/big.bin?mb=30', true); await sleep(10000);
      const engine = () => br.tree().filter(p => /aria2c|ytdl|yt-dlp|gallery-dl|surge/i.test(p.name)).length, used = engine();
      await sleep(60000); const w = await probe('windows');
      put('L7', 'Hidden windows left', '', s.name, w.windows.filter(x => !x.visible).length); put('L7', 'Download programs left', '', s.name, engine()); put('L7', 'Download programs while downloading', '', s.name, used, false);
      bar.close(); await br.stop();
    }
    site.stop();
  },
  async L8() {
    const size = f => (fs.statSync(f).isDirectory() ? fs.readdirSync(f).reduce((a, n) => a + size(path.join(f, n)), 0) : fs.statSync(f).size), mb = f => round(size(f) / 1048576);
    const site = await startSite();
    for (const s of sides) {
      const setup = path.join(s.dir, 'dist'), exe = fs.existsSync(setup) && fs.readdirSync(setup).find(f => /setup.*\.exe$/i.test(f));
      if (fs.existsSync(path.join(setup, '3zT'))) put('L8', 'Installed program', 'MB', s.name, mb(path.join(setup, '3zT'))); if (exe) put('L8', 'Installer', 'MB', s.name, mb(path.join(setup, exe)));
      await makeProfile('clean', { dir: dir(s, 'L8') });
      const br = launch({ ...s.plain, port: 9444, profile: dir(s, 'L8') }), bar = await br.toolbar();
      for (let i = 0; i < 60; i++) { await go(bar, `${site.url}/p${i % 10}?${i}`, i % 6 === 5); await sleep(1000); }
      bar.close(); await br.quit(); put('L8', 'New profile after some browsing', 'MB', s.name, mb(dir(s, 'L8')));
    }
    site.stop();
  }
};

for (const L of what.split(',')) {
  rows.length = 0; await DO[L]();
  const names = ['before', 'now', 'chrome'].filter(n => rows.some(r => r.values[n]));
  const mid = v => { const a = [...v].sort((x, y) => x - y); return a.length % 2 ? a[(a.length - 1) / 2] : round((a[a.length / 2 - 1] + a[a.length / 2]) / 2); };
  table(`lightness ${L}`, `| | ${names.join(' | ')} |\n|---|${names.map(() => '---|').join('')}\n` + rows.map(r => `| ${r.name}${r.unit ? ` (${r.unit})` : ''} | ${names.map(n => (r.values[n] ? mid(r.values[n]) : '')).join(' | ')} |\n`).join(''));
  for (const r of rows.filter(x => x.gate && x.values.before && x.values.now)) {
    const [share, least] = NOISE[r.name] || NOISE[r.id] || [0, 0], a = mid(r.values.before), b = mid(r.values.now), limit = a + Math.max(Math.abs(a) * share, least);
    ok(`${r.id} ${r.name}`, b <= limit, `${a} → ${b} ${r.unit} (limit ${round(limit)})`);
  }
  fs.writeFileSync(path.join(OUT, `lightness-${L}.json`), JSON.stringify(rows, null, 1));
}
process.exit(process.env.ONLY_MEASURE ? (report('lightness'), 0) : report('lightness'));
