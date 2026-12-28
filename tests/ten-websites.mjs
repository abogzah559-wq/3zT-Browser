// The first steps of tests/resources.mjs, with the same waits and the same way of counting, for the built programs:
// this version, the one to compare with, and that one a second time (what the numbers do by themselves). Who comes
// first is drawn by lot in every round.
//
//   node tests/ten-websites.mjs <folder> <folder to compare with>
//
// One line of JSON for every turn: percent of one core in the 20 seconds of each step, and by kind of process with ten websites.
import { sleep, launch, connect, freshProfile, cpuBetween } from './lib/browser.mjs';
import { sidesOf } from './lib/sides.mjs';

const SITES = ['https://en.wikipedia.org/wiki/Web_browser', 'https://github.com/electron/electron', 'https://stackoverflow.com/questions',
  'https://www.bbc.com/news', 'https://developer.mozilla.org/en-US/', 'https://www.reddit.com/r/programming/', 'https://news.ycombinator.com/',
  'https://www.cnn.com/', 'https://www.amazon.com/', 'https://www.nytimes.com/'];
const [now, before] = sidesOf(process.argv.slice(2, 4)), sides = [now, before, { ...before, name: 'again' }], ROUNDS = +process.env.ROUNDS || 3;
const quick = process.env.QUICK ? 0.1 : 1;   // (to try this file)
const lot = list => { const a = [...list], o = []; while (a.length) o.push(a.splice(Math.floor(Math.random() * a.length), 1)[0]); return o; };
const kindOf = cmd => { const t = (/--type=([\w-]+)/.exec(cmd) || [])[1], sub = (/--utility-sub-type=([\w.]+)/.exec(cmd) || [])[1]; return !t ? 'main' : t === 'utility' ? (sub || t).split('.').at(-1) : t; };

let turn = 0;
for (let round = 0; round < ROUNDS; round++) for (const s of lot(sides)) {
  freshProfile({ 'settings.json': { restoreTabs: false, dlAsk: false, memorySaverMin: 0 } });
  const br = launch({ ...s.plain, port: 9444 });
  try {
    const bar = await br.find('ui/toolbar.html'), ev = async js => { const c = await connect(bar), v = await c.ev(js); c.close(); return v; };
    const go = (url, newTab) => ev(`ui.send('tab','go',${JSON.stringify({ text: url, newTab: !!newTab })}),1`), out = {};
    const step = async name => {
      await sleep(15000 * quick); const a = br.usage(), t = Date.now(); await sleep(20000 * quick); const b = br.usage(), ms = Date.now() - t;
      out[name] = Math.round(1000 * cpuBetween(a, b) / ms) / 10; return { a, b };
    };
    await step('start'); await go(SITES[0]); await step('1');
    for (const u of SITES.slice(1, 5)) { await go(u, true); await sleep(1500); }
    await step('5');
    for (const u of SITES.slice(5)) { await go(u, true); await sleep(1500); }
    const { a, b } = await step('10'), kinds = {}, pages = [];
    for (const p of br.tree()) { const d = a.cpuMs.has(p.pid) && b.cpuMs.has(p.pid) ? b.cpuMs.get(p.pid) - a.cpuMs.get(p.pid) : 0, k = kindOf(p.cmd || ''); if (d > 0) { kinds[k] = (kinds[k] || 0) + d; if (k === 'renderer') pages.push(d); } }
    console.log('TURN ' + JSON.stringify({ side: s.name, round, turn: turn++, ...out, priv: b.priv, n: b.n, kinds, pages: pages.sort((x, y) => y - x), blocked: await ev('S.blockedTotal') }));
  } catch (e) { console.log('LOST ' + s.name + ' ' + e.message); }
  await br.stop();
}
process.exit(0);
