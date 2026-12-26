// The bookmarks on the new tab page, in the first picture the page shows (their icons too), and nothing that moves after it.
//   node tests/firsttiles.mjs <3zT source folder with Electron> [the version before]
// Both profiles, with 5, 50 and 300 bookmarks: at the start, in a new tab, and after a star was lit. With a second folder the
// time from the start to that first picture is compared too, ROUNDS turns each (default 1). tests/out/firsttiles.json
import fs from 'node:fs';
import path from 'node:path';
import { sleep, poll, launch, connect, profileDir, median } from './lib/browser.mjs';
import { makeProfile, icon, random } from './lib/profiles.mjs';
import { sidesOf, turns } from './lib/sides.mjs';
import { ok, report } from './lib/report.mjs';

const sides = sidesOf(process.argv.slice(2)), ROUNDS = +process.env.ROUNDS || 1, KINDS = (process.env.PROFILES || 'clean,heavy').split(','), COUNTS = (process.env.COUNTS || '5,50,300').split(',').map(Number), all = [];
/* beside the page, from before its first line: when each icon was seen, when anything was, what moved, and every frame */
const WATCH = `if (/newtab\\/newtab\\.html/.test(location.href)) { const l = { paint: {}, icons: [], moved: 0, frames: [] };
  new MutationObserver(() => { document.querySelectorAll('#tiles .tile').forEach((t, n) => { const i = t.querySelector('img:not([elementtiming])'); if (i) i.setAttribute('elementtiming', 'icon ' + n); }); }).observe(document, { childList: true, subtree: true });
  new PerformanceObserver(x => { for (const e of x.getEntries()) if (e.identifier.startsWith('icon ')) l.icons.push([Math.round(e.renderTime), +e.identifier.slice(5)]); }).observe({ type: 'element', buffered: true });
  new PerformanceObserver(x => { for (const e of x.getEntries()) { l.paint[e.name] = Math.round(e.startTime); l.paint.drawn = e.paintTime; } }).observe({ type: 'paint', buffered: true });
  new PerformanceObserver(x => { for (const e of x.getEntries()) for (const s of e.sources) if (s.node && s.node.parentElement && s.node.parentElement.closest('#tiles')) l.moved++; }).observe({ type: 'layout-shift', buffered: true });
  const f = t => { const b = document.getElementById('tiles'), r = b && b.getBoundingClientRect(), without = b ? [...b.querySelectorAll('.tile img')].slice(0, innerWidth / 40).filter(i => !i.complete || !i.naturalWidth).length : -1; l.frames.push([Math.round(t), b ? b.querySelectorAll('.tile').length : 0, b ? b.querySelectorAll('.letter').length : 0, r ? Math.round(r.top) : 0, without, document.body && document.body.style.visibility === 'hidden' ? 1 : 0, performance.now()]); if (l.frames.length < 400) requestAnimationFrame(f); }; requestAnimationFrame(f);
  document.addEventListener('look', () => document.documentElement.setAttribute('data-look', JSON.stringify({ ...l, origin: performance.timeOrigin }))); }\n`;
async function profile(side, kind, n) {
  const dir = path.join(profileDir(), `tiles-${side.name}`); await makeProfile(kind, { dir, settings: { restoreTabs: false, lang: 'ar' } });
  fs.writeFileSync(path.join(dir, 'bookmarks.json'), JSON.stringify({ children: Array.from({ length: n }, (_, i) => ({ title: 'site ' + i, url: `https://s${i}.example.com/` })) }));
  const at = path.join(dir, 'favicons.json'), old = fs.existsSync(at) ? JSON.parse(fs.readFileSync(at, 'utf8')) : {};
  for (let i = 0; i < n; i++) old[`h:s${i}.example.com`] = icon(random(i)); fs.writeFileSync(at, JSON.stringify(old));
  return dir;
}
/* what the page saw: the first picture, and the last icon of those that are in sight (the others can only be seen after the row was moved) */
async function look(c) {
  await poll(() => c.ev(`document.querySelectorAll('#tiles .tile').length`), 8000, 50); await sleep(1500);
  const l = JSON.parse(await c.ev(`document.dispatchEvent(new Event('look')), document.documentElement.getAttribute('data-look')`)), box = await c.ev(`(() => { const b = document.getElementById('tiles').getBoundingClientRect(), t = [...document.querySelectorAll('#tiles .tile')], r = t.map(x => x.getBoundingClientRect()); return { tiles: t.length, seen: r.filter(x => x.right > b.left + 8 && x.left < b.right - 8).length, top: b.top }; })()`);
  const first = l.paint['first-contentful-paint']   /* (before it all is black, like the window) */, icons = l.icons.filter(i => i[1] < box.seen), last = Math.max(...icons.map(i => i[0])), f = l.frames.filter(x => x[0] >= first - 17), whole = f.find(x => x[1] === box.tiles && !x[2]);
  return { ...box, first, last, icons: icons.length, moved: l.moved, late: f.filter(x => x[0] < last).length - 1, tops: [...new Set(f.map(x => x[3]))], letters: Math.max(0, ...f.map(x => x[2])), whole: whole && whole[0], at: l.origin + first, picture: l.frames.findLast(x => x[6] <= l.paint.drawn) || [] };
}
// picture: how the page was when the first picture of it was painted (time, tiles, tiles with a letter, their place, icons that are not there yet, hidden).
// (Not from the time Chromium gives for each icon: under load it gives one of the next picture to icons that its own record shows painted in the first.)
const good = (r, n) => { const [, tiles, letters, , without, hidden] = r.picture; return tiles === n && !letters && !without && !hidden && r.tiles === n && r.icons >= r.seen && !r.moved && r.tops.length === 1 && !r.letters; };
for (const kind of KINDS) for (const n of COUNTS) for (const [turn, side] of turns(sides, ROUNDS).entries()) {
  const dir = await profile(side, kind, n), t0 = Date.now(), br = launch({ ...side.probe, port: 9461, profile: dir, env: { ...side.probe.env, TZT_PROBE_FIRST: WATCH }, log: 'firsttiles.log' }), name = `${kind}, ${n} bookmarks`;
  const page = await connect(await br.firstPage()), start = await look(page); start.at = Math.round(start.at - t0); const row = { side: side.name, kind, n, start };
  if (turn < sides.length) {
    const bar = await br.toolbar(), next = async () => { const was = new Set((await br.targets()).map(t => t.id)); await bar.ev(`ui.send('tab', 'new'), 1`, true); const t = await poll(async () => (await br.targets()).find(t => !was.has(t.id) && /newtab\.html/.test(t.url)), 8000, 50); const c = await connect(t); const r = await look(c); c.close(); return r; };
    row.tab = await next();
  }
  all.push(row); await br.quit(); console.log(side.name, name, JSON.stringify(row));
  if (side.name === 'now' && turn < sides.length) { ok(`${name}: with their icons in the first picture`, good(start, n), JSON.stringify(start)); ok(`${name}: and in a new tab`, good(row.tab, n), JSON.stringify(row.tab)); }
}
fs.writeFileSync('tests/out/firsttiles.json', JSON.stringify(all, null, 1));
if (sides[1]) {   // when, after the start: the first picture, and the last icon that is in sight
  const mid = (s, kind, n, f) => median(all.filter(r => r.side === s && r.kind === kind && r.n === n).map(r => f(r.start)));
  console.log('\n| profile, bookmarks | first picture before | now | last icon before | now |\n|---|---|---|---|---|\n' + KINDS.flatMap(k => COUNTS.map(n => `| ${k}, ${n} | ${[r => r.at, r => r.at - r.first + r.last].flatMap(f => ['before', 'now'].map(s => mid(s, k, n, f))).join(' ms | ')} ms |`)).join('\n'));
}
process.exit(report('firsttiles'));
