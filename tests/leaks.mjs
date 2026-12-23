// 200 tabs and 50 windows are opened and closed: nothing goes on listening for them, and the memory they left behind is
// given back once nobody touches the computer.
//   node tests/leaks.mjs <3zT source folder with Electron>         TABS, WINDOWS (default 200, 50)
import path from 'node:path';
import { launch, connect, sleep, poll, profileDir } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { startSite } from './lib/site.mjs';
import { sidesOf, probe } from './lib/sides.mjs';
import { ok, report } from './lib/report.mjs';

const TABS = +process.env.TABS || 200, WINDOWS = +process.env.WINDOWS || 50, dir = path.join(profileDir(), 'leaks');
const [side] = sidesOf([process.argv[2]]), site = await startSite();
await makeProfile('clean', { dir, settings: { memorySaverMin: 0, lang: 'en' } });
const br = launch({ ...side.probe, args: [...side.probe.args, '--js-flags=--expose-gc'], port: 9456, profile: dir }), bar = await br.toolbar();
const tabs = async n => {
  for (let left = n; left > 0; left -= 10) {
    for (let i = 0; i < Math.min(10, left); i++) await bar.ev(`ui.send('tab', 'go', { text: '${site.url}/p${i}?${left}', newTab: true }), 1`);
    await sleep(1500); await bar.ev(`S.tabs.slice(1).forEach(t => ui.send('tab', 'close', t.id)), 1`); await poll(() => bar.ev('S.tabs.length === 1'), 8000, 100);
  }
};
const windows = async n => {
  for (let i = 0; i < n; i++) {
    await bar.ev(`ui.send('tab', 'newWindow'), 1`); const other = await poll(async () => (await br.targets()).filter(t => /ui\/toolbar\.html/.test(t.url)).length > 1, 8000, 100); if (!other) return i;
    await sleep(300); for (const t of (await br.targets()).filter(t => /ui\/toolbar\.html/.test(t.url))) { const c = await connect(t), mine = await c.ev('window.name === "first"'); if (!mine) await c.ev(`ui.send('win', 'close'), 1`).catch(() => {}); c.close(); }
    await poll(async () => (await br.targets()).filter(t => /ui\/toolbar\.html/.test(t.url)).length === 1, 8000, 100);
  }
  return n;
};
await probe('idle&s=-1000000');   // (somebody is there)
await bar.ev('window.name = "first", 1'); await tabs(10); await windows(2); await sleep(4000);
const before = await probe('listeners'); console.log('before', JSON.stringify(before));
await tabs(TABS); const made = await windows(WINDOWS); await sleep(60000);   // (what goes by itself after closing them is gone by then)
const full = br.usage().priv; await probe('idle&s=60'); await sleep(45000); const less = br.usage().priv;
ok('nobody there for a moment: what they left in memory is given back', less < full - 8, `${full} → ${less} MB`);
const after = await probe('listeners'); console.log('after ', JSON.stringify(after));
ok(`${TABS} tabs and ${made} windows opened and closed: as many listeners as before`, made === WINDOWS && Object.keys(before).every(k => k === 'heap' || after[k] === before[k]), JSON.stringify({ before, after }));
ok('and the main process has no more in memory', after.heap - before.heap < 5, `${before.heap} → ${after.heap} MB`);
await br.quit(); site.stop(); process.exit(report('leaks'));
