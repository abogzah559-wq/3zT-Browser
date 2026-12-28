// The step "10 websites" of tests/resources.mjs, with the same waits, process by process: whose CPU time is it?
//
//   node tests/ten-websites.mjs <folder> <folder to compare with> [folders with only package.json, src and assets: run by the first one's Electron]
//
// One line of JSON for every turn: CPU time in the 20 seconds that resources.mjs measures, and since the first website was asked for.
import path from 'node:path';
import { sleep, launch, connect, freshProfile } from './lib/browser.mjs';
import { sidesOf, turns, probe } from './lib/sides.mjs';

const SITES = ['https://en.wikipedia.org/wiki/Web_browser', 'https://github.com/electron/electron', 'https://stackoverflow.com/questions',
  'https://www.bbc.com/news', 'https://developer.mozilla.org/en-US/', 'https://www.reddit.com/r/programming/', 'https://news.ycombinator.com/',
  'https://www.cnn.com/', 'https://www.amazon.com/', 'https://www.nytimes.com/'];
const folders = process.argv.slice(2), sides = sidesOf(folders.slice(0, 2)), ROUNDS = +process.env.ROUNDS || 3;
const quick = process.env.QUICK ? 0.1 : 1;   // (to try this file)
for (const f of folders.slice(2)) sides.push({ name: path.basename(f), probe: { ...sides[0].probe, app: [sides[0].probe.app[0], path.resolve(f)] } });

const kindOf = cmd => { const t = (/--type=([\w-]+)/.exec(cmd) || [])[1], sub = (/--utility-sub-type=([\w.]+)/.exec(cmd) || [])[1]; return !t ? 'main' : t === 'utility' ? (sub || t).split('.').at(-1) : t === 'gpu-process' ? 'gpu' : t; };
const host = u => { try { return new URL(u).hostname.replace(/^www\./, '') || u.split('/').at(-1); } catch (e) { return '?'; } };
const over = (a, b, name) => { const o = {}; let all = 0; for (const [pid, ms] of b.cpuMs) { const d = ms - (a.cpuMs.get(pid) || 0); if (d <= 0) continue; const k = name(pid); o[k] = (o[k] || 0) + d; all += d; } return { all, ...o }; };

let turn = 0;
for (const s of turns(sides, ROUNDS)) {
  freshProfile({ 'settings.json': { restoreTabs: false, dlAsk: false, memorySaverMin: 0 } });
  const br = launch({ ...s.probe, env: { TZT_PROBE: 9601 }, port: 9444 });
  try {
    const bar = await br.find('ui/toolbar.html'), ev = async js => { const c = await connect(bar), v = await c.ev(js); c.close(); return v; };
    const go = (url, newTab) => ev(`ui.send('tab','go',${JSON.stringify({ text: url, newTab: !!newTab })}),1`);
    await sleep(35000 * quick); await probe('reset'); const start = br.usage();
    await go(SITES[0]); await sleep(35000 * quick);
    for (const u of SITES.slice(1, 5)) { await go(u, true); await sleep(1500); }
    await sleep(35000 * quick);
    for (const u of SITES.slice(5)) { await go(u, true); await sleep(1500); }
    await sleep(15000 * quick);
    const a = br.usage(), who0 = await probe('who'); await sleep(20000 * quick); const b = br.usage();
    const who = { ...who0, ...await probe('who') }, cmd = new Map(br.tree().map(p => [p.pid, p.cmd]));
    const name = pid => { const w = who[pid]; return !w ? kindOf(cmd.get(pid) || '--type=gone') : /ui\/toolbar\.html/.test(w[1]) ? 'bar' : `${w[0]} ${host(w[1])}`; };
    const r = await probe('read'), sum = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [v.n, Math.round(v.ms)]]));
    const pages = (await probe('windows')).contents.length;
    console.log('TURN ' + JSON.stringify({ side: s.name, turn: turn++, priv: b.priv, n: b.n, pages, window: over(a, b, name), whole: over(start, b, name), requests: sum(r.requests), sent: sum(r.sent), ipc: sum(r.ipc), blocked: await ev('S.blockedTotal') }));
  } catch (e) { console.log('LOST ' + s.name + ' ' + e.message); }
  await br.stop();
}
process.exit(0);
