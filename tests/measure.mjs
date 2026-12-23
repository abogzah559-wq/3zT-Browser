// Before and after, on the same computer in the same run (Windows, GitHub machine).
//
//   node tests/measure.mjs <what,what…> <folder> [<folder to compare with>]
//
// A folder is a copy of the 3zT source with Electron in electron-bin/ and, if built, the program in dist/3zT.
// The two sides take turns (a b b a …). what:
//   start    program started → its first window on screen, after emptying the file memory (cold) and again (warm),
//            for a new and a long used profile, and the same for Chrome
//   link     started with a link and 8 saved tabs: the link asked for, its page ready, how many pages were loaded; the
//            website is on this computer, and then one that takes 100 ms to answer
//   second   a link opened while 3zT runs, 20 times: the link asked for
//   pages    messages pages wait for, work per network request, messages to the toolbar, delays of the main process
//   browse   10 minutes of browsing: files written while everything waits
//   exit     programs still running 5 seconds after the last window closed
// ROUNDS (default 10) is the number of turns of each side. Writes tests/out/measure-<what>.json.
import fs from 'node:fs';
import path from 'node:path';
import { OUT, sleep, poll, median, profileDir, launch, launchTimed } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { startSite } from './lib/site.mjs';
import { sidesOf, turns, probe } from './lib/sides.mjs';
import { table } from './lib/report.mjs';

const [what, ...folders] = process.argv.slice(2);
const ROUNDS = +process.env.ROUNDS || 10, ROOT = profileDir();
const CHROME = path.join(process.env.ProgramFiles || '', 'Google/Chrome/Application/chrome.exe'), hasChrome = fs.existsSync(CHROME);
const sides = sidesOf(folders);
const profile = (side, kind) => path.join(ROOT, `${side.name}-${kind}`);
const rows = [];   // { name, unit, values: { now: [], before: [] } }
const put = (name, unit, side, v) => { let r = rows.find(x => x.name === name); if (!r) rows.push(r = { name, unit, values: {} }); (r.values[side] = r.values[side] || []).push(v); console.log(`${side}  ${name}: ${v} ${unit}`); };
const round = v => Math.round(v * 10) / 10;
const sum = (o, k, f = () => true) => Object.entries(o).filter(([n]) => f(n)).reduce((a, [, x]) => a + x[k], 0);

const DO = {
  async start() {
    for (const kind of ['clean', 'heavy']) {
      for (const s of sides) { await makeProfile(kind, { dir: profile(s, kind) }); const b = launch({ ...s.plain, profile: profile(s, kind) }); await sleep(20000); await b.quit(); }
      if (kind === 'clean' && hasChrome) { const b = launch({ exe: CHROME, other: path.join(ROOT, 'chrome') }); await sleep(15000); await b.quit(); }
      for (const s of turns(sides, ROUNDS)) for (const cold of [true, false]) {
        const b = launchTimed({ ...s.plain, profile: profile(s, kind), cold }); put(`${cold ? 'Cold' : 'Warm'} start, ${kind}`, 'ms', s.name, b.windowMs);
        await sleep(4000); await b.quit();
      }
      if (kind === 'clean' && hasChrome) for (let i = 0; i < ROUNDS; i++) for (const cold of [true, false]) {
        const b = launchTimed({ exe: CHROME, other: path.join(ROOT, 'chrome'), cold }); put(`${cold ? 'Cold' : 'Warm'} start, clean`, 'ms', 'chrome', b.windowMs);
        await sleep(4000); await b.quit();
      }
    }
  },
  async link() {
    const site = await startSite();
    for (const s of turns(sides, ROUNDS)) {
      const dir = profile(s, 'link');
      await makeProfile('heavy', { dir, tabs: 8, site: site.url, active: site.url + '/tab/active' });
      const warm = launch({ ...s.plain, profile: dir }); await sleep(9000); await warm.quit();
      for (const [url, label] of [['/link', 'Start with a link'], ['/link?away=100', 'Start with a link, website 100 ms away']]) {
        site.reset();
        const t = Date.now(), b = launch({ ...s.plain, args: [...s.plain.args, site.url + url], profile: dir });
        const ready = await poll(() => site.ready.find(x => x.url === url), 60000, 20), hit = site.hits.find(x => x.url === url);
        await sleep(5000);
        put(`${label}: asked for`, 'ms', s.name, hit ? hit.t - t : null); put(`${label}: page ready`, 'ms', s.name, ready ? ready.t - t : null);
        put(`${label}: pages loaded`, '', s.name, site.hits.filter(x => x.dest === 'document').length);
        await b.quit(); await sleep(1000);
      }
    }
    site.stop();
  },
  async second() {
    const site = await startSite();
    for (const [mode, label] of [['plain', ''], ['probe', ', received']]) for (const s of sides) await makeProfile('heavy', { dir: profile(s, mode), tabs: 8, site: site.url }).then(async () => {
      const b = launch({ ...s[mode], profile: profile(s, mode) }); await sleep(15000);
      site.reset();
      for (let i = 0; i < 20; i++) {
        const t = Date.now(); b.open(`${site.url}/link?${mode}${i}`);
        const hit = await poll(() => site.hits.find(x => x.url === `/link?${mode}${i}`), 30000, 5);
        if (mode === 'plain') put('Link while running: asked for', 'ms', s.name, hit ? hit.t - t : null);
        else put('Link while running' + label, 'ms', s.name, (await probe('read')).second.find(x => x >= t) - t);
        await sleep(1500);
      }
      await b.quit();
    });
    site.stop();
  },
  async pages() {
    const site = await startSite();
    for (const s of turns(sides, Math.max(1, Math.round(ROUNDS / 5)))) {
      const dir = profile(s, 'pages'); await makeProfile('heavy', { dir, tabs: 1 });
      const b = launch({ ...s.probe, port: 9444, profile: dir, log: `measure-${s.name}.log` }), bar = await b.toolbar();
      const go = (u, newTab) => bar.ev(`ui.send('tab','go',${JSON.stringify({ text: /^http/.test(u) ? u : site.url + u, newTab: !!newTab })}),1`);
      await sleep(10000); const boot = await probe('read');
      put('Main process delay while starting, longest', 'ms', s.name, round(boot.loop.max)); put('Main process delay while starting, 99%', 'ms', s.name, round(boot.loop.p99));
      put('Files written while waiting, first 10 s', 'KB', s.name, round(boot.writes.reduce((a, x) => a + x.bytes, 0) / 1024));
      for (const [u, label] of [['/p0', 'ordinary page'], ['/news', 'page with 10 frames'], ['https://www.youtube.com/watch?v=aqz-KE-bpKQ', 'YouTube video page'], ['https://en.wikipedia.org/wiki/Web_browser', 'Wikipedia']]) {
        await probe('reset'); await go(u); await sleep(9000);
        const r = await probe('read'), top = Object.entries(r.frames).filter(([k]) => k.startsWith('page '));
        put(`Messages a page waits for: ${label}`, '', s.name, sum(r.ipc, 'n', k => k.startsWith('sync '))); put(`Time pages waited for them: ${label}`, 'ms', s.name, round(sum(r.ipc, 'ms', k => k.startsWith('sync '))));
        put(`  in its main document: ${label}`, '', s.name, top.reduce((a, [, x]) => a + x.n, 0));
        put(`Work per network request: ${label}`, 'calls', s.name, round(sum(r.requests, 'n') / Math.max(1, sum(r.requests, 'n', k => k.startsWith('onBeforeRequest')))));
        put(`Work per network request that is not a page: ${label}`, 'calls', s.name, round(sum(r.requests, 'n', k => k.endsWith(' other')) / Math.max(1, sum(r.requests, 'n', k => k === 'onBeforeRequest other'))));
        put(`Time in network handlers: ${label}`, 'ms', s.name, round(sum(r.requests, 'ms')));
        put(`Our scripts put into the page: ${label}`, 'KB', s.name, round((r.scripts + r.pages.reduce((a, p) => a + r.preloadBytes + (p.n.scriptBytes || 0), 0)) / 1024));
        put(`Our page script running at document start, all frames: ${label}`, 'ms', s.name, round(r.pages.reduce((a, p) => a + (p.n.runMs || 0), 0)));
        put(`Our page script from its first line to its last, middle of the frames: ${label}`, 'ms', s.name, median(r.pages.map(p => Math.round((p.n.endMs || 0) * 100) / 100)));
      }
      for (const n of [1, 10, 30]) {
        while ((await bar.ev('S.tabs.length')) < n) { await go('/tab/' + Math.random().toString().slice(2, 8), true); await sleep(250); }
        await sleep(4000); await probe('reset'); await go('/news'); await sleep(7000);
        const r = await probe('read');
        put(`Sent to the toolbar loading a page, ${n} tab${n > 1 ? 's' : ''}`, 'KB', s.name, round(sum(r.sent, 'bytes', k => k.startsWith('toolbar ')) / 1024));
        put(`Messages to the toolbar loading a page, ${n} tab${n > 1 ? 's' : ''}`, '', s.name, sum(r.sent, 'n', k => k.startsWith('toolbar ')));
      }
      await probe('reset'); for (let i = 0; i < 5; i++) await go('/p' + i, true); await sleep(6000);
      const five = await probe('read');
      put('Main process delay loading 5 tabs, longest', 'ms', s.name, round(five.loop.max)); put('Main process delay loading 5 tabs, 99%', 'ms', s.name, round(five.loop.p99));
      put('Main process memory (JavaScript)', 'MB', s.name, round(five.heap / 1048576));
      bar.close(); await b.quit();
    }
    site.stop();
  },
  async browse() {
    const site = await startSite(), minutes = +process.env.MINUTES || 10;
    for (const s of sides) {
      await makeProfile('heavy', { dir: profile(s, 'browse'), tabs: 5, site: site.url });
      const b = launch({ ...s.probe, port: 9444, profile: profile(s, 'browse') }), bar = await b.toolbar();
      await sleep(20000); await probe('reset');
      let n = 0; for (const end = Date.now() + minutes * 60000; Date.now() < end; n++) { await bar.ev(`ui.send('tab','go',{text:'${site.url}/p${n % 10}?${n}',newTab:${n % 7 === 6}}),1`); await sleep(4000); }
      const r = await probe('read'), by = {};
      for (const w of r.writes) { const x = by[w.file] = by[w.file] || { n: 0, KB: 0, ms: 0 }; x.n++; x.KB += w.bytes / 1024; x.ms += w.ms; }
      put('Files written while waiting, for each page opened', 'ms', s.name, Math.round(1000 * r.writes.reduce((a, w) => a + w.ms, 0) / n) / 1000);
      put('Files written while waiting, for each page opened', 'KB', s.name, round(r.writes.reduce((a, w) => a + w.bytes, 0) / 1024 / n)); put('Writes that made everything wait', '', s.name, r.writes.length);
      put('Main process delay while browsing, 99%', 'ms', s.name, round(r.loop.p99));
      console.log(s.name, Object.entries(by).sort((a, z) => z[1].ms - a[1].ms).slice(0, 12).map(([f, x]) => `${f}: ${x.n} times, ${Math.round(x.KB)} KB, ${round(x.ms)} ms`).join('\n'));
      fs.writeFileSync(path.join(OUT, `writes-${s.name}.json`), JSON.stringify(by, null, 1));
      bar.close(); await b.quit();
    }
    site.stop();
  },
  async exit() {
    const site = await startSite();
    for (const s of turns(sides, 3)) {
      await makeProfile('heavy', { dir: profile(s, 'exit'), tabs: 5, site: site.url, settings: { dlAsk: false } });
      const b = launch({ ...s.plain, profile: profile(s, 'exit'), port: 9444 }), bar = await b.toolbar();
      for (let i = 0; i < 4; i++) { await bar.ev(`ui.send('tab','go',{text:'${site.url}/p${i}',newTab:true}),1`); await sleep(1000); }
      await bar.ev(`ui.send('tab','go',{text:'${site.url}/big.bin?mb=40',newTab:true}),1`); await sleep(8000);
      const pids = b.tree().map(p => p.pid);
      bar.close(); (await b.toolbar()).ev(`ui.send('win','close'),1`); await sleep(5000);
      const left = b.tree().filter(p => pids.includes(p.pid));
      put('Programs left 5 s after closing', '', s.name, left.length); if (left.length) console.log(left.map(p => p.cmd.slice(0, 200)).join('\n'));
      await b.stop();
    }
    site.stop();
  }
};

for (const w of what.split(',')) {
  rows.length = 0; await DO[w]();
  const names = ['before', 'now', 'chrome'].filter(n => rows.some(r => r.values[n]));
  const cell = v => (v ? `${median(v) || (v.some(x => x === null) ? '-' : 0)}` : '');
  const change = r => { const a = r.values.before && median(r.values.before), b = r.values.now && median(r.values.now); return a && b !== undefined ? `${b > a ? '+' : ''}${Math.round((b / a - 1) * 100) || 0}%` : ''; };
  table(`measure ${w}`, `| | ${names.join(' | ')} | change |\n|---|${names.map(() => '---|').join('')}---|\n` + rows.map(r => `| ${r.name}${r.unit ? ` (${r.unit})` : ''} | ${names.map(n => cell(r.values[n])).join(' | ')} | ${change(r)} |\n`).join(''));
  // (where the time of each start went: src/startlog.js)
  for (const s of sides) for (const kind of ['clean', 'heavy', 'link']) try { fs.copyFileSync(path.join(profile(s, kind), 'logs', 'startup.jsonl'), path.join(OUT, `startup-${s.name}-${kind}.jsonl`)); } catch (e) {}
  fs.writeFileSync(path.join(OUT, `measure-${w}.json`), JSON.stringify({ electron: process.env.ELECTRON_VERSIONS || '', rows }, null, 1));
}
process.exit(0);
