// 200 tabs and 50 windows are opened and closed: nothing goes on listening for them, and the memory they left behind is
// given back once nobody touches the computer.
//   node tests/leaks.mjs <3zT source folder with Electron>         TABS, WINDOWS (default 200, 50)
import path from 'node:path';
import { usage, launch, connect, sleep, poll, profileDir } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { startSite } from './lib/site.mjs';
import { keeps } from './lib/keeps.mjs';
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
await bar.ev('window.name = "first", 1'); await tabs(10); await windows(2); await sleep(20000);   // (the start is over then: 20 s after it the updates of extensions begin to look when a window comes to the front)
const before = await probe('listeners'); console.log('before', JSON.stringify(before));
const { contents } = await probe('windows'), bars = contents.filter(c => /ui\/toolbar\.html/.test(c.url)).map(c => c.pid), mains = (await probe('read')).processes.filter(p => p.type === 'Browser').map(p => p.pid);
const held = () => [mains, bars].map(p => usage(p).priv), first = held();
await tabs(TABS); const made = await windows(WINDOWS); await sleep(6000);
const after = await probe('listeners'); console.log('after ', JSON.stringify(after));
ok(`${TABS} tabs and ${made} windows opened and closed: as many listeners as before`, made === WINDOWS && Object.keys(before).every(k => k === 'heap' || after[k] === before[k]), JSON.stringify({ before, after }));
ok('and the main process has no more in memory', after.heap - before.heap < 5, `${before.heap} → ${after.heap} MB`);
// thirty tabs at a time, four times over: they leave memory behind in the main process, and that is given back; the bar is tidied
// up in between and never takes it (it has 1 to 3 MB more than at first, and had 10 to 20 more when it was only tidied up at the end).
// What V8 holds in the main process says whether it was given back: 3.7 to 6 MB with src/giveback.js, 1 or less without. The process
// as a whole does not: it falls by 2 to 7 MB in this half minute by itself, and by 2 to 13 when it is cleaned up. It has to end where
// it began, on Windows (on Linux it stays above)
// (after 20 s without anybody, not a minute: then the new tab page gives its video back too)
for (let r = 0; r < 4; r++) { for (let i = 0; i < 30; i++) { await bar.ev(`ui.send('tab', 'go', { text: '${site.url}/${i % 10 === 4 ? 'news' : 'p' + i % 10}?${r}${i}', newTab: true }), 1`); await sleep(800); } await bar.ev(`S.tabs.slice(1).forEach(t => ui.send('tab', 'close', t.id)), 1`); await poll(() => bar.ev('S.tabs.length === 1'), 8000, 100); }
await sleep(30000);
const room = async () => Math.round((await probe('read')).room / 104857.6) / 10, had = await room(), full = held(); await probe('idle&s=20'); await sleep(30000); const less = held(), has = await room();
ok('nobody there for a moment: what they left in the main process is given back', has <= had - 2.5, `V8 ${had} → ${has} MB`);
ok('  and it has no more than at first', less[0] <= first[0], `${first[0]} at first, ${full[0]} → ${less[0]} MB`);
ok('  and the bar has not grown with them', Math.max(full[1], less[1]) <= first[1] + 5, `${first[1]} at first, ${full[1]} → ${less[1]} MB`);
// a website reads 12 MB of its database, and is closed with five others
await probe('idle&s=-1000000'); for (let i = 0; i < 6; i++) { await bar.ev(`ui.send('tab', 'go', { text: '${site.url}/p${i}?db', newTab: true }), 1`); await sleep(800); }
const page = await connect(await br.find(u => /p5\?db/.test(u))), cache = async () => { const main = Object.values(await keeps(9456)).find(p => p.name === 'Browser' && p.size.malloc); return main ? main.size['leveldatabase/block_cache/web'] || 0 : -1; };   // (-1: no report came)
await page.ev(`(async () => { const db = await new Promise((y, n) => { const q = indexedDB.open('box', 1); q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onsuccess = () => y(q.result); q.onerror = n; });
  for (let k = 0; k < 20; k++) await new Promise(y => { const t = db.transaction('s', 'readwrite'); for (let i = 0; i < 200; i++) t.objectStore('s').put(crypto.getRandomValues(new Uint8Array(3000)), k * 1000 + i); t.oncomplete = y; });
  await new Promise(y => { const q = db.transaction('s').objectStore('s').openCursor(); q.onsuccess = () => { if (q.result) q.result.continue(); else y(); }; }); db.close(); return 1; })()`); page.close();
await bar.ev(`S.tabs.slice(1).forEach(t => ui.send('tab', 'close', t.id)), 1`); await poll(() => bar.ev('S.tabs.length === 1'), 8000, 100); await sleep(3000);
const kept = await cache(); await probe('idle&s=20'); await sleep(30000); const later = await cache();
ok('and what websites have read from their databases', kept >= 4 && later >= 0 && later < 1, `${kept} → ${later} MB`);
await br.quit(); site.stop(); process.exit(report('leaks'));
