// A tab: which address and which name it has (a file, an empty answer, a page that does not come, one without a title),
// when it may sleep, searching in it, and clearing what websites have stored.
//   node tests/tabs.mjs <3zT source folder with Electron>      ONLY=address,sleep,clear
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { website, html, start, click, until, sleep, connect, probe, profileDir } from './lib/drive.mjs';
import { sidesOf } from './lib/sides.mjs';
import { ok, report } from './lib/report.mjs';

const ONLY = (process.env.ONLY || 'address,sleep,clear').split(','), [side] = sidesOf([process.argv[2]]);
let up = null;   // (an upload that stands still until it is let go)
const w = await website({
  '/file.bin': (q, r) => { r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment' }); r.end('abc'); }, '/empty': (q, r) => { r.writeHead(204); r.end(); }, '/dead': (q, r) => q.socket.destroy(), '/slow': () => {},
  '/untitled': (q, r) => html(r, '<p>nothing is called anything here'), '/up': (q, r) => { up = () => { q.resume().on('end', () => r.end('ok')); }; q.pause(); }
});
const read = b => (b.read('session.json') || { windows: [] }).windows.flatMap(x => x.tabs.map(t => t.url.replace(w.base, '')));

/* ---------- one from last time that was stopped before anything came ---------- */
if (ONLY.includes('address')) {
  const b = await start(side, 'slow', { settings: { restoreTabs: true }, files: { 'session.json': { windows: [{ tabs: [{ url: w.base + '/slow', title: 'mine' }, { url: w.base + '/two', title: 'two' }], active: 0 }] } } }); await until(() => b.S('loading')); await sleep(600);
  await b.bar.ev(`ui.send('tab', 'stop'), 1`); await sleep(500); await b.go(w.base + '/page'); await b.page('/page'); await until(() => /page/.test(read(b)), 8000); const now = read(b).join(); ok('a tab of last time, stopped before its page came, is there again the next time', now === '/slow,/two,/page', now); await b.stop();
}

/* ---------- its address and its name ---------- */
if (ONLY.includes('address')) {
  let b = await start(side, 'tabs', { settings: { restoreTabs: true } }); const url = async () => (await b.S('url')).replace(w.base, ''), here = async () => [await url(), (await b.tabs()).at(-1)].join(' ');
  // from the new tab page: it stays as it is until the other page is there
  await b.page('newtab.html'); await sleep(1200); const size = async () => { const h = (await probe('state')).windows[0].views.map(v => v.height); return Math.max(...h) - Math.min(...h); }, look1 = async () => [await b.S('isNewtab'), await b.S('url'), await size()].join(' ');
  const first = await look1(); await b.go(w.base + '/slow', false); await sleep(800); const going = await look1(); await b.bar.ev(`ui.send('tab', 'stop'), 1`); await sleep(500); const stopped = await look1();
  ok('an address typed on the new tab page: the page keeps its size while it loads, and its empty address when it is stopped', going === first.replace(' ', ` ${w.base}/slow`) && stopped === first, `${first} | ${going} | ${stopped}`);
  await b.go(w.base + '/page'); await b.page('/page'); await sleep(600);
  b.go(w.base + '/slow', false); await sleep(700); const on = await url(); await b.bar.ev(`ui.send('tab', 'stop'), 1`); await sleep(500); ok('an address on its way is in the bar; stopped, it is that of the page again', on === '/slow' && await here() === '/page /page', `${on}, then ${await here()}`);
  await b.go(w.base + '/empty', false); await sleep(900); ok('an empty answer: the page stays, and so does its address', await here() === '/page /page', await here());
  await b.go(w.base + '/file.bin', false); await until(() => fs.existsSync(path.join(b.down, 'file.bin'))); await sleep(900); ok('the address of a file: the same, and the file is there', await here() === '/page /page' && fs.existsSync(path.join(b.down, 'file.bin')), await here());
  const p = await b.page('/page'); await p.ev(`location.href = '/dead', 1`, true); await until(async () => /Could not/.test((await b.tabs()).at(-1))); await sleep(400); ok('a link that does not come: the bar has its address', await here() === '/dead Could not open page', await here());
  await sleep(1500); ok('and so has the saved session', read(b).join() === ',/dead', read(b).join()); await b.go(w.base + '/page?2', false); await until(async () => (await url()) === '/page?2'); await sleep(500); ok('and the next page its own name', await here() === '/page?2 /page?2', await here());
  await b.go(w.base + '/untitled', false); await until(async () => (await url()) === '/untitled'); await sleep(900); const name = (await b.tabs()).at(-1); await b.bar.ev(`ui.send('tab', 'bookmark'), 1`); await sleep(1500); const mark = (b.read('bookmarks.json') || { children: [] }).children.at(-1) || {};
  ok('a page without a title has its address for a name, in its bookmark too', /\/untitled$/.test(name) && /\/untitled$/.test(mark.title), `${name}; ${mark.title}`);
  await b.go(w.base + '/page?3', false); await until(async () => (await url()) === '/page?3'); const q = await b.page('/page?3'); await sleep(500); q.send('Page.crash', {}, 1000); await until(async () => /crashed/.test((await b.tabs()).at(-1))); const crashed = (await b.tabs()).at(-1); await b.bar.ev(`ui.send('tab', 'reload'), 1`); await sleep(1500); ok('a page that crashed has its name back after a reload', /crashed/.test(crashed) && await here() === '/page?3 /page?3', `${crashed}; ${await here()}`);
  // a new tab whose first address is a file
  const n = (await b.tabs()).length; w.hits.length = 0; await b.go(w.base + '/file.bin?new'); await until(() => fs.existsSync(path.join(b.down, 'file (1).bin'))); await sleep(2000); const saved = read(b).join(); await b.quit();
  b = await start(side, 'tabs', { keep: true }); await sleep(2500); const again = w.hits.filter(h => /file\.bin/.test(h.url)).length; ok('a file is not fetched again at the next start', again === 1 && !/file/.test(saved), `asked for ${again} times; saved ${saved}`);
  // what is typed on our own page
  await b.bar.ev(`ui.send('tab', 'new'), 1`); const nt = await b.page('newtab.html'); const of = t => nt.ev(`tzt.urlOf ? tzt.urlOf(${JSON.stringify(t)}) : null`); ok('the new tab page asks the same rule as the bar', await of('example.com?q=1') === 'https://example.com?q=1' && await of('node.js') === 'https://www.google.com/search?q=node.js', `${await of('example.com?q=1')} ${await of('node.js')}`);
  // searching in a tab, and leaving it
  await b.go(w.base + '/find'); const f = await b.page('/find'), look = async () => { await sleep(700); return (await f.send('Page.captureScreenshot', { format: 'png' })).result.data; }, clean = await look(), { id } = (await b.S('tabs')).at(-1);
  await b.bar.ev(`ui.send('find', { text: 'link' }), 1`); const lit = await look(); await b.go(w.base + '/later'); await sleep(700); await b.bar.ev(`ui.send('find:stop', ${id}), 1`); await sleep(300); await b.tab('/find', 'activate'); const then = await look();
  ok('the search ends in the tab it was in, also from another one', lit !== clean && then === clean, `found ${lit !== clean}, marks gone ${then === clean}`); await b.stop();
}

/* ---------- asleep ---------- */
if (ONLY.includes('sleep')) {
  const host = `http://localhost:${w.port}`, b = await start(side, 'sleeps', { settings: { memorySaverMin: 0.02, perms: { [host]: { notifications: 'allow' } } } }), asleep = async name => ((await b.S('tabs')).find(t => t.title === name) || {}).discarded;
  await b.go(w.base + '/quiet'); await b.page('/quiet'); const before = (await probe('read')).requests; await b.go(w.base + '/sends'); const s = await b.page('/sends'); await sleep(500); await s.ev(`fetch('/up', { method: 'POST', body: new Blob([new Uint8Array(3e7)]) }).then(() => { window.sent = 1; }), 1`);
  await b.go(host + '/tells'); await b.page('/tells'); await b.go(w.base + '/front'); await until(async () => await asleep('/quiet'), 45000); await sleep(1500);
  ok('a page nobody uses goes to sleep', await asleep('/quiet') === true); ok('one that sends something stays awake', await asleep('/sends') === false); ok('one that may notify you stays awake', await asleep('/tells') === false);
  if (up) up(); const done = await until(() => s.ev('window.sent'), 15000), heard = (await probe('read')).requests; ok('what it sent has arrived, and other requests were not followed', done === 1 && !Object.keys(before).some(k => /^onResponseStarted/.test(k)) && ((heard['onResponseStarted other'] || {}).n || 0) <= 2, JSON.stringify(heard['onResponseStarted other'])); await b.stop();
}

/* ---------- "Clear history, cache and cookies" ---------- */
if (ONLY.includes('clear')) {
  const ext = path.join(profileDir(), 'clears-ext'); fs.rmSync(ext, { recursive: true, force: true }); fs.mkdirSync(ext, { recursive: true });
  fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Keeper', version: '1.0', permissions: ['storage'], options_ui: { page: 'own.html', open_in_tab: true } })); fs.writeFileSync(path.join(ext, 'own.html'), '<!doctype html><title>keeper</title>own');
  const b = await start(side, 'clears', { settings: { extensions: [ext], extPatchLevel: 4 } }), n = await b.page('newtab.html'); await b.go(w.base + '/shop'); const p = await b.page('/shop'); await sleep(800);
  const { id } = JSON.parse(await b.bar.ev(`ui.invoke ? ui.invoke('ext:list').then(l => JSON.stringify(l.find(x => x.name === 'Keeper') || {})) : '{}'`) || '{}'); await b.go(`chrome-extension://${id}/own.html`); const x = await b.page(`${id}/own.html`); await sleep(500);
  // (a website in a frame of a page from the disk)
  const disk = path.join(b.dir, 'disk'); fs.mkdirSync(disk); fs.writeFileSync(path.join(disk, 'page.html'), '<!doctype html><title>disk</title><iframe src="' + w.base + '/framed"></iframe>');
  await b.go(pathToFileURL(path.join(disk, 'page.html')).href); const f = await connect(await until(async () => (await b.targets()).find(t => /\/framed$/.test(t.url)))); await sleep(500);
  await b.go('3zt://settings'); const set = await b.page('settings.html'); await sleep(800);
  for (const c of [n, p, x, f]) await c.ev(`localStorage.mark = 'kept', new Promise(done => { const q = indexedDB.open('box', 1); q.onsuccess = () => { q.result.close(); done(1); }; })`); await x.ev(`chrome.storage.local.set({ mark: 'kept' })`); await p.ev(`document.cookie = 'who=me'`);
  const see = c => c.ev(`indexedDB.databases().then(l => (localStorage.mark || 'gone') + ' ' + l.length)`), had = await see(p), framed = await see(f); fs.writeFileSync(path.join(b.dir, 'passwords.json'), '{"none":1}');
  set.ev(`tzt.act('clearData').then(() => { window.done = 1; })`); await b.asks(); await b.answer(true); await until(() => set.ev('window.done'), 15000); await sleep(500);
  ok('what a website has stored is gone', had === 'kept 1' && await see(p) === 'gone 0' && !(await p.ev('document.cookie')), `${had}; ${await see(p)}`); ok('the new tab page has its settings', await see(n) === 'kept 1', await see(n));
  ok('also in a frame of a page from the disk', framed === 'kept 1' && await see(f) === 'gone 0', `${framed}; ${await see(f)}`);
  ok('an extension has what it stored', await see(x) === 'kept 1' && await x.ev(`chrome.storage.local.get('mark').then(o => o.mark)`) === 'kept', await see(x)); ok('the passwords are untouched', fs.readFileSync(path.join(b.dir, 'passwords.json'), 'utf8') === '{"none":1}');
  await b.stop();
}
w.close(); process.exit(report('A tab'));
