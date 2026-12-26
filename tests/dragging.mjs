// A tab is dragged out of the strip to the edges of the screen, and back into another window. The mouse is a stand-in
// (tests/lib/probe/main.js), all the rest is the browser's own.
//   node tests/dragging.mjs <3zT source folder with Electron>
import path from 'node:path';
import { launch, connect, sleep, poll, profileDir } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { startSite } from './lib/site.mjs';
import { sidesOf, probe } from './lib/sides.mjs';
import { ok, report } from './lib/report.mjs';

const [side] = sidesOf([process.argv[2]]), dir = path.join(profileDir(), 'dragging'), site = await startSite();
await makeProfile('clean', { dir, settings: { memorySaverMin: 0, lang: 'en', maximized: false, bounds: { x: 300, y: 120, width: 1100, height: 700 } } });
const br = launch({ ...side.probe, port: 9459, profile: dir }), first = await br.toolbar();
for (const n of [1, 2, 3]) await first.ev(`ui.send('tab', 'go', { text: '${site.url}/p${n}', newTab: true }), 1`);
await poll(() => first.ev('S.tabs.length === 4 && S.tabs.every(t => !t.loading)'), 15000, 100);
const windows = async () => (await probe('windows')).windows, mouse = (x, y) => probe(`cursor&x=${x}&y=${y}`), near = (a, b, d = 24) => ['x', 'y', 'width', 'height'].every(k => Math.abs(a[k] - b[k]) <= d);
const tab = n => first.ev(`S.tabs.find(t => t.url.endsWith('/p${n}')).id`), home = (await windows())[0].bounds, { all, area } = await mouse(900, 480);   // (the real mouse of a Windows runner rests in the middle, 512 x 384: a window that is there hears that no button is down)
const bars = async () => { const out = []; for (const t of (await br.targets()).filter(t => /ui\/toolbar\.html/.test(t.url))) { const c = await connect(t); out.push({ c, urls: await c.ev('S.tabs.map(t => t.url).join(" ")') }); } return out; };

/* out of the strip, over the left edge: the half of the screen is shown before, and taken after */
const w2 = Math.max(560, Math.round(area.width / 2)), h2 = Math.max(320, Math.round(area.height / 2)), half = { x: area.x, y: area.y, width: w2, height: area.height };   // (a window's smallest size)
await first.ev(`ui.send('tab:dragout', { id: ${await tab(3)}, offX: 200 }), 1`); await poll(async () => (await windows()).length === 2, 5000, 50); await sleep(300);
await mouse(800, 500); await sleep(200); const out = (await windows()).find(w => !near(w.bounds, home, 2));
ok('a tab dragged out of the strip is a window that follows the mouse', out && Math.abs(out.bounds.x - 600) < 30 && Math.abs(out.bounds.y - 478) < 30, JSON.stringify(out && out.bounds));
await mouse(all.x + 2, all.y + 480); const ghost = await poll(async () => (await windows()).find(w => w.visible && near(w.bounds, half)), 5000, 50);
ok('at the edge of the screen the place it would take is shown', !!ghost, JSON.stringify((await windows()).map(w => w.bounds)));
await first.ev(`ui.send('tab:dragend'), 1`); await sleep(800); const after = await windows();
ok('let go there, it takes that half of the screen', after.filter(w => w.visible && near(w.bounds, half)).length === 1 && after.filter(w => w.visible).length === 2, JSON.stringify(after));
const both = await bars(), other = both.find(b => b.urls.endsWith('/p3') && !b.urls.includes('/p1'));
ok('and the tab is in it, with the page it had', !!other, both.map(b => b.urls).join(' | '));

/* back over the first window's strip */
await sleep(31000); ok('the window that showed the place is gone half a minute later', (await windows()).length === 2, JSON.stringify(await windows()));
await mouse(900, 480); await other.c.ev(`ui.send('tab:dragout', { id: S.activeId, offX: 200 }), 1`); await sleep(300); await mouse(home.x + 500, home.y + 20); await sleep(400);
await other.c.ev(`ui.send('tab:dragend'), 1`); const back = await poll(() => first.ev(`S.tabs.length === 4 && S.tabs.some(t => t.url.endsWith('/p3'))`), 5000, 50);
ok('let go over the strip of another window, it goes in there', back && await poll(async () => (await windows()).filter(w => w.visible).length === 1, 5000, 50), `${await first.ev('S.tabs.map(t => t.url).join(" ")')}, ${(await windows()).length} windows`);

/* a corner: a quarter; the top edge: all of the screen (without Windows there is nobody here to make a window that large) */
const drag = async (n, x, y) => { await mouse(900, 480); await first.ev(`ui.send('tab:dragout', { id: ${await tab(n)}, offX: 200 }), 1`); await sleep(500); await mouse(x, y); await sleep(300); await first.ev(`ui.send('tab:dragend'), 1`); await sleep(1200); };
const quarter = { x: area.x + area.width - w2, y: area.y + area.height - h2, width: w2, height: h2 };
await drag(3, all.x + all.width - 2, all.y + all.height - 2); ok('in a corner it takes a quarter', (await windows()).some(w => w.visible && near(w.bounds, quarter)), JSON.stringify(await windows()));
if (process.platform === 'win32') {
await drag(2, all.x + 700, all.y + 1);
ok('at the top edge, all of the screen', (await windows()).some(w => w.visible && w.bounds.width >= area.width && w.bounds.height >= area.height), JSON.stringify(await windows()));
}
await br.quit(); site.stop(); process.exit(report('dragging'));
