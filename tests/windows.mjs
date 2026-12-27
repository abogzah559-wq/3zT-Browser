// Windows: what comes back when one is closed or 3zT is opened again, private ones, a page on the whole screen, tabs
// opened from a link, and the small windows of websites.
//   node tests/windows.mjs <3zT source folder with Electron>      ONLY=rules,back,again,place,private,whole,tabs,small
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { website, html, start, click, type, until, asked, sleep, probe, shot } from './lib/drive.mjs';
import { sidesOf } from './lib/sides.mjs';
import { ok, report } from './lib/report.mjs';
import { connect } from './lib/browser.mjs';

const ONLY = (process.env.ONLY || 'rules,back,again,place,private,whole,tabs,small').split(','), [side] = sidesOf([process.argv[2]]);
const BUTTON = (at, does, y = 20) => `<button style="position:absolute;left:20px;top:${y}px;width:200px;height:60px" onclick="${does}">${at}</button>`;
const w = await website({
  '/opener': (q, r) => html(r, `<title>opener</title><body style="margin:0">${BUTTON('open', "window.k = open('/small', 's', 'width=500,height=400')")}`),
  '/small': (q, r) => html(r, `<title>small</title><body style="margin:0"><input style="position:absolute;left:20px;top:20px;width:300px;height:40px"><a href="mailto:a@b.example" style="position:absolute;left:20px;top:100px;font-size:30px">mail</a><a href="/target" target="_blank" style="position:absolute;left:20px;top:160px;font-size:30px">page</a>`),
  '/dead': (q, r) => q.socket.destroy(), '/film': (q, r) => html(r, `<title>film</title><body style="margin:0">${BUTTON('whole', 'document.documentElement.requestFullscreen()')}`),
  '/words': (q, r) => html(r, '<title>words</title><body style="margin:0"><a href="mailto:a@b.example" style="position:absolute;left:20px;top:20px;font-size:30px">mail</a><p id=t style="position:absolute;left:20px;top:90px;margin:0;font-size:30px">example.com</p>'),
  '/cookie': (q, r) => html(r, `<title>cookie</title>`, { 'Set-Cookie': 'who=me; path=/' })
});
const windows = async () => (await probe('state')).windows.filter(x => !x.small), smalls = async () => (await probe('state')).windows.filter(x => x.small && /^http/.test(x.url));
const settle = async (b, n, bar) => { await until(async () => (await b.S('tabs', bar)).length === n && !(await b.S('tabs', bar)).some(t => t.loading)); await sleep(400); };
const saved = b => (b.read('session.json') || { windows: [] }).windows.map(x => x.tabs.map(t => t.url.replace(w.base, ''))), four = ['/1', '/2', '/3', '/4'];
const session = (extra = {}) => ({ 'session.json': { windows: [{ tabs: four.map(u => ({ url: w.base + u, title: u })), active: 1, ...extra }] } }), KEEP = { settings: { restoreTabs: true } };
const bars = async (b, n) => { await until(async () => (await b.bars()).length === n, 12000); return b.bars(); };

/* ---------- without the browser ---------- */
if (ONLY.includes('rules')) {
  const require = createRequire(path.join(side.dir, 'src', 'x.js')), load = Module._load; Module._load = (name, ...a) => (name === 'electron' ? { ipcMain: { on() {} }, screen: {}, BrowserWindow: {} } : load(name, ...a));
  const win = (priv, partition, x) => ({ private: priv, partition, stripH: 56, win: { isDestroyed: () => false, isVisible: () => true, isMinimized: () => false, getContentBounds: () => ({ x, y: 0, width: 100, height: 100 }) } }), all = [win(false, undefined, 0), win(true, 'one', 200), win(true, 'two', 400), win(true, 'one', 600)];
  const { stripHit } = require('./tabdrag')({ windows: () => all }), over = (x, w) => all.indexOf(stripHit({ x: x + 50, y: 20 }, w)); ok('a dragged tab goes into windows of its own session only', over(600, all[1]) === 3 && over(400, all[1]) === -1 && over(0, all[1]) === -1 && over(200, all[0]) === -1, [over(600, all[1]), over(400, all[1]), over(0, all[1]), over(200, all[0])].join());
  let asks = 0, stays = true; const free = loses => { asks = 0; return require('./leaving')({ dl: () => ({ loses: () => loses }), ask: async () => { asks++; return { ok: false }; }, T: (ar, en) => en, home() {}, stays: () => stays }).free({ ui: { webContents: { isCrashed: () => false } }, tabs: [1], win: { isDestroyed: () => false } }); };
  const goesOn = free([{ name: 'a' }]) && !asks, ends = !free([{ name: 'a' }, { name: 'b', partition: 'p' }]) && asks === 1; stays = false; ok('a download that goes on in the downloader\'s window is not asked about, one that ends is', goesOn && ends && !free([{ name: 'a' }]) && asks === 1, `${goesOn}, ${ends}`);
}

/* ---------- what comes back ---------- */
if (ONLY.includes('back')) {
  // two windows, one is closed
  let b = await start(side, 'back', { ...KEEP, files: session() }), all, one; await settle(b, 4);
  await b.bar.ev(`ui.send('tab', 'newWindow'), 1`); all = await bars(b, 2); one = all[1]; await b.go(w.base + '/5', false, one); await settle(b, 1, one); await b.go(w.base + '/6', true, one); await settle(b, 2, one); await b.go(w.base + '/7', true, one); await settle(b, 3, one);
  await one.ev(`ui.send('tab', 'activate', S.tabs[1].id), 1`); await probe(`win&id=${(await windows())[1].id}&what=maximize`); await sleep(500);
  await b.win('close', one); await bars(b, 1); await sleep(1500); const without = JSON.stringify(saved(b)); await b.bar.ev(`ui.send('tab', 'reopen'), 1`); all = await bars(b, 2); one = all[1]; await sleep(1200);
  const row = one ? await b.S('tabs', one) : [], last = (await windows()).at(-1);
  ok('one of two windows is closed: Ctrl+Shift+T brings it back as a window', all.length === 2 && row.map(t => t.title).join() === '/5,/6,/7' && (await b.S('tabs')).length === 4, `${all.length} windows, ${row.map(t => t.title)}`);
  ok('on the tab it was on, the others asleep, and filling the screen as before', row.length === 3 && row.map(t => t.discarded).join() === 'true,false,true' && (await b.S('url', one)).endsWith('/6') && last.max, JSON.stringify([row.map(t => t.discarded), last && last.max])); ok('(it was not in the session in between)', without === '[["/1","/2","/3","/4"]]', without);
  await b.stop();
}

/* ---------- only a private one stays, and then a normal one is wanted ---------- */
if (ONLY.includes('again')) {
  const b = await start(side, 'again', { ...KEEP, files: session() }); let all, one; await settle(b, 4); await b.bar.ev(`ui.send('tab', 'incognito'), 1`); all = await bars(b, 2); const priv = all[1]; await b.win('close'); await bars(b, 1); await sleep(1500);
  await priv.ev(`ui.send('tab', 'newWindow'), 1`); all = await bars(b, 2); one = all.find(x => x.id !== priv.id); await sleep(2500);
  ok('only a private window was left: Ctrl+N brings the tabs back', !!one && (await b.tabs(one)).join() === four.join() && JSON.stringify(saved(b)) === '[["/1","/2","/3","/4"]]', `${one && await b.tabs(one)}; saved ${JSON.stringify(saved(b))}`);
  if (one) await b.win('close', one); await bars(b, 1); b.open(w.base + '/link'); all = await bars(b, 2); one = all.find(x => x.id !== priv.id); await sleep(2500);
  ok('the same for a link from another program, which opens beside them', !!one && (await b.tabs(one)).join() === [...four, '/link'].join() && (await b.S('url', one)).endsWith('/link'), `${one && await b.tabs(one)}`); await b.stop();
}

/* ---------- its place, and "restore my tabs" off ---------- */
if (ONLY.includes('place')) {
  let b = await start(side, 'back', { settings: { restoreTabs: false }, files: { 'session.json': { windows: [{ tabs: four.map(u => ({ url: w.base + u, title: u })), active: 1, bounds: { x: 200, y: 150, width: 900, height: 600 } }] } } }); await sleep(800); const { bounds } = (await windows())[0];
  ok('without the tabs of last time the window is where it was', bounds.x === 200 && bounds.y === 150 && bounds.width === 900 && bounds.height === 600, JSON.stringify(bounds)); w.hits.length = 0;
  await b.bar.ev(`ui.send('tab', 'reopen'), 1`); await until(async () => (await b.S('tabs')).length === 5); await sleep(1500); const got = four.filter(u => w.hits.some(h => h.url === u)); ok('Ctrl+Shift+T brings them all, and loads the one that is shown', (await b.S('tabs')).length === 5 && got.length === 1, `loaded ${got}`);
  await b.stop();
  // put away, it still filled the screen
  b = await start(side, 'back', { ...KEEP, files: session({ maximized: true }) }); await settle(b, 4); const before = (await windows())[0].max; await probe(`win&id=${(await windows())[0].id}&what=minimize`); await sleep(500); await b.go(w.base + '/8'); await sleep(2500);
  const s = b.read('session.json').windows[0]; ok('a window that filled the screen and is put away is saved as filling it', before && s.maximized === true && s.tabs.length === 5, `${before}, ${s.maximized}, ${JSON.stringify(s.bounds)}`); await b.stop();
}

/* ---------- private windows ---------- */
if (ONLY.includes('private')) {
  const b = await start(side, 'private', { ...KEEP, files: { Preferences: { electron: { devtools: { preferences: { 'ui-theme': '"dark"' } } } } } }); await b.go(w.base + '/kept'); await settle(b, 2); await b.tab('/kept', 'close'); await sleep(300);
  await b.bar.ev(`ui.send('tab', 'incognito'), 1`); const priv = (await bars(b, 2))[1]; await b.go(w.base + '/cookie', false, priv); await until(async () => (await b.tabs(priv)).includes('cookie')); await b.go(w.base + '/secret-page', false, priv); const p = await b.page('/secret-page'); await sleep(600);
  await priv.ev(`ui.send('tab', 'reopen'), 1`); await sleep(700); ok('Ctrl+Shift+T in a private window brings nothing of the others', (await b.S('tabs', priv)).length === 1);
  // its menu: a link in a new window
  await click(p, 320, 165, { button: 'right' }); await until(() => priv.ev(`!!document.querySelector('#drop .mi')`), 4000); await priv.ev(`[...document.querySelectorAll('#drop .mi')].find(e => /new window/.test(e.textContent)).click(), 1`); const all = await bars(b, 3), nw = all[2]; await sleep(1500);
  const hit = w.hits.filter(h => h.url === '/other').at(-1) || {}, past = fs.existsSync(path.join(b.dir, 'history.ndjson')) ? fs.readFileSync(path.join(b.dir, 'history.ndjson'), 'utf8') : '';
  ok('"Open link in new window" of a private window opens a private one, of the same session', !!nw && await b.S('private', nw) === true && hit.cookie === 'who=me' && !/other|secret/.test(past), `private ${nw && await b.S('private', nw)}, cookie ${hit.cookie}, in the history ${/other/.test(past)}`);
  await probe(`win&id=${(await windows())[1].id}&what=focus`); await sleep(500); b.open(w.base + '/from-outside'); await until(async () => (await b.tabs()).includes('/from-outside')); await sleep(300);
  ok('a link of another program opens in a normal window', (await b.tabs()).includes('/from-outside') && !(await b.tabs(priv)).includes('/from-outside'), `${await b.tabs()} | ${await b.tabs(priv)}`);
  // the developer tools of a private window look as somebody set them in the others
  await probe(`win&id=${(await windows())[1].id}&what=focus`); await sleep(500); await priv.ev(`ui.send('misc', 'devtools'), 1`); const tools = await b.find(u => /^devtools:/.test(u), 20), dt = tools && await connect(tools); let theme = ''; await until(async () => { theme = await dt.ev(`new Promise(y => InspectorFrontendHost.getPreferences(p => y(p['ui-theme'] || 'none')))`).catch(() => ''); return !!theme; }, 8000);
  ok('the developer tools of a private window look as they do in the others', theme === '"dark"', theme); await priv.ev(`ui.send('misc', 'devtools'), 1`); await sleep(500);
  // Chromium writes the settings of a session down ten seconds after they changed, and those of a private window or of the bar are not the tabs'
  const { sessions } = await probe('language&is=fr'), file = path.join(b.dir, 'Preferences'), text = () => fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''; let others = '', own = path.join(b.dir, 'In memory', 'Preferences'); const at = Date.now(); while (Date.now() - at < 12500) { if (/"fr"/.test(text())) others = text(); await sleep(50); }
  ok('what Chromium keeps for a private window and for the bar is not written over what it keeps for the tabs', sessions === 2 && text().includes('spellcheck') && !others && /"fr"/.test(fs.existsSync(own) ? fs.readFileSync(own, 'utf8') : ''), `${sessions} sessions; ${others || text()}; theirs ${fs.existsSync(own) && fs.readFileSync(own, 'utf8')}`.slice(0, 400)); await b.stop();
}

/* ---------- a page has the whole screen ---------- */
if (ONLY.includes('whole')) {
  const b = await start(side, 'whole'); await b.go(w.base + '/other'); await b.page('/other'); await b.go(w.base + '/film'); const p = await b.page('/film'); await sleep(700); const full = async () => (await windows())[0].full, whole = () => p.ev('!!document.fullscreenElement');
  await click(p, 60, 40); const on = await until(full, 4000) && await until(whole, 2000); await b.tab('/other', 'activate'); await until(async () => !(await full()), 3000); await sleep(400);
  ok('another tab is chosen: the page gives the whole screen back', on && !(await full()) && !(await whole()) && !(await b.S('alone')), `on ${on}; after: window ${await full()}, page ${await whole()}, bar ${await b.S('alone')}`);
  await b.tab('film', 'activate'); await sleep(500); await b.bar.ev(`ui.send('misc', 'fullscreen'), 1`); await until(full, 3000); await sleep(400); await click(p, 60, 40); await until(whole, 3000); await sleep(500); await p.ev('document.exitFullscreen()'); await sleep(900);
  ok('after F11 the window stays on the whole screen when the page ends its own', await full() && !(await b.S('alone')), `window ${await full()}`);
  await click(p, 60, 40); await until(whole, 3000); await sleep(400); await probe(`win&id=${(await windows())[0].id}&what=whole`); await sleep(900); ok('the window leaves the whole screen: so does the page', !(await full()) && !(await whole()), `window ${await full()}, page ${await whole()}`);
  await b.stop();
}

/* ---------- tabs ---------- */
if (ONLY.includes('tabs')) {
  const b = await start(side, 'tabs'); await b.go(w.base + '/a'); const p = await b.page('/a'); await b.go(w.base + '/z'); await b.page('/z'); await b.tab('/a', 'activate'); await sleep(600);
  await p.ev(`(() => { window.seen = []; const t0 = performance.now(); for (const k of ['pointerdown', 'mousedown', 'mouseup', 'click', 'auxclick']) addEventListener(k, e => seen.push(k + ' ' + e.target.tagName + ' ' + e.button + (e.ctrlKey ? 'C' : '') + (e.shiftKey ? 'S' : '') + ' ' + Math.round(performance.now() - t0)), true); })()`); const before1 = await p.ev(`document.visibilityState + ' ' + document.hasFocus() + ' ' + (document.elementFromPoint(320, 165) || {}).tagName`);
  await click(p, 320, 165, { modifiers: 2 | 8 }); await until(async () => (await b.tabs()).includes('/other')); console.log('SEEN ' + before1 + ' | ' + (await p.ev('seen.join()')) + ' | log ' + (b.log ? '' : '')); await sleep(500); const at = await b.S('url'), row = await b.tabs(); await b.tab('/other', 'close'); await sleep(500);
  ok('a tab opened from a link and closed right away: back to the page with the link', at.endsWith('/other') && row.join() === 'New tab,/a,/other,/z' && (await b.S('url')).endsWith('/a'), `${row}: ${at} then ${await b.S('url')}`);
  // what the menu says of a mail link, and what it looks for
  await b.go(w.base + '/words'); const m = await b.page('/words'); await sleep(600); const lines = async (x, y) => { await click(m, x, y, { button: 'right' }); await until(() => b.bar.ev(`!!document.querySelector('#drop .mi')`), 4000); return JSON.parse(await b.bar.ev(`JSON.stringify([...document.querySelectorAll('#drop .mi')].map(e => e.innerText.trim()))`) || '[]'); }, mail = await lines(40, 40);
  ok('a mail link has no "Open link in new tab"', mail.some(l => /Copy link/.test(l)) && !mail.some(l => /in new tab|window/.test(l)), mail.join()); await b.bar.ev(`document.querySelector('#drop').hidden || ui.send('menu:done', -1), 1`); await click(m, 700, 400); await sleep(400);
  await m.ev(`getSelection().selectAllChildren(document.getElementById('t')), 1`); await lines(40, 112); await b.bar.ev(`[...document.querySelectorAll('#drop .mi')].find(e => /Search Google/.test(e.innerText)).click(), 1`); await sleep(900); const looked = await b.S('url'); ok('"Search Google for" searches, whatever the words look like', /^https:\/\/www\.google\.com\/search\?q=example\.com(&|$)/.test(looked.includes('/sorry/') ? decodeURIComponent(new URL(looked).searchParams.get('continue')) : looked), looked);   // (it may ask a computer it does not know who is there first: that page names the search)
  await b.tab(looked.startsWith('https://www.google') ? 'google' : 'example.com', 'close'); await b.tab('Could not', 'close'); await b.tab('words', 'close'); await sleep(500); await b.tab('/a', 'activate');
  await b.tab('New tab', 'pin'); await sleep(200); await b.bar.ev(`ui.send('tab', 'menu', { id: S.tabs.find(t => t.title === '/a').id, x: 60, y: 30 }), 1`); await until(() => b.bar.ev(`!!document.querySelector('#drop .mi')`), 4000);
  if (!(await b.S('tabs'))[0].pinned) { await b.bar.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), ui.send('tab', 'menu', { id: S.tabs[0].id, x: 60, y: 30 }), 1`); await sleep(500); await b.bar.ev(`[...document.querySelectorAll('#drop .mi')].find(e => /Pin/.test(e.textContent)).click(), 1`); await sleep(400); await b.bar.ev(`ui.send('tab', 'menu', { id: S.tabs.find(t => t.title === '/a').id, x: 60, y: 30 }), 1`); await sleep(500); }
  const pinned = (await b.S('tabs'))[0].pinned; await b.bar.ev(`[...document.querySelectorAll('#drop .mi')].find(e => /Close other/.test(e.textContent)).click(), 1`); await sleep(700); ok('"Close other tabs" leaves the pinned ones', pinned && (await b.tabs()).join() === 'New tab,/a', `pinned ${pinned}: ${await b.tabs()}`);
  await b.stop();
}

/* ---------- the small windows of websites ---------- */
if (ONLY.includes('small')) {
  const site = `http://localhost:${w.port}`, b = await start(side, 'small', { args: ['--use-fake-device-for-media-stream'] }); let p, s;
  const open = async () => { await b.go(site + '/opener'); p = await b.page('/opener'); await sleep(700); await click(p, 60, 40); await until(async () => (await smalls()).length > 0); s = await b.page('/small'); await sleep(500); };
  await open(); const mic = () => s.ev(`Promise.race([navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 'given', e => e.name), new Promise(done => setTimeout(done, 1500, 'waiting'))])`, true);
  const none = await mic(), asks = await b.bar.ev(`!$('perm').hidden && $('perm').innerText`); await b.bar.ev(`$('perm').querySelector('[data-p=allow], .main, button').click(), 1`); await sleep(600); const then = await mic();
  ok('it may use the microphone after its website was allowed to, asked in the window it came from', none === 'waiting' && /microphone/i.test(asks) && then === 'given', `${none}; ${asks}; ${then}`);
  const menu = async () => { await click(s, 60, 40, { button: 'right' }); const m = await b.page('ui/menu.html'); await until(() => m.ev(`!!document.querySelector('.mi')`)); return m; }; let m = await menu(); const lines = JSON.parse(await m.ev(`JSON.stringify([...document.querySelectorAll('.mi .t')].map(e => e.textContent))`)), box = JSON.parse(await m.ev(`(r => JSON.stringify([r.left, r.top, r.right <= innerWidth && r.bottom <= innerHeight && r.height > 100]))(document.getElementById('drop').getBoundingClientRect())`)); await shot(m, 'small-menu');
  ok('it has the right-click menu, at the mouse and inside the window', lines.includes('Paste') && lines.includes('Back') && !lines.some(l => /Translate/.test(l)) && box[0] === 60 && box[2], `${lines}; ${box}`);
  for (const type of ['rawKeyDown', 'keyUp']) await s.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 }); await sleep(400); const gone = !(await b.targets()).some(t => /menu\.html/.test(t.url)); m = await menu(); await click(m, 480, 390); await sleep(400); const beside = !(await b.targets()).some(t => /menu\.html/.test(t.url)); ok('Escape and a press beside it close it', gone && beside, `Escape ${gone}, beside ${beside}`);
  m = await menu(); await s.ev('window.old = 1'); await m.ev(`[...document.querySelectorAll('.mi')].find(e => /Reload/.test(e.textContent)).click(), 1`); await sleep(900); s = await b.page('/small'); await sleep(300);
  await click(s, 40, 120); await sleep(700); ok('its mail links open the mail program', (await asked()).includes('external mailto:a@b.example'));
  await click(s, 40, 180); await until(async () => (await b.tabs()).some(t => t === '/target')); ok('its links open in a tab of the window it came from', (await b.tabs()).includes('/target') && (await smalls()).length === 1, `${await b.tabs()}; ${(await smalls()).length} small`);
  await s.ev(`location.href = '/dead', 1`, true); await sleep(1500); ok('a page that does not come says so', /localhost/.test(await s.ev('document.body.innerText') || ''), String(await s.ev('document.body.innerText')).slice(0, 100)); await s.ev(`location.href = '${site}/small', 1`, true); await sleep(900);
  await b.tab('opener', 'close'); await sleep(900); ok('it stays when the page that opened it is closed', (await smalls()).length === 1);
  await click(s, 60, 40); await type(s, 'my work'); await s.ev(`addEventListener('beforeunload', e => e.preventDefault()), 1`); const { id } = (await smalls())[0] || {}; if (id) await probe(`win&id=${id}&what=close`); const q = await b.asks(); await b.answer(false); await sleep(400); const stays = (await smalls()).length; if (id) await probe(`win&id=${id}&what=close`); await b.asks(); await b.answer(true);
  ok('it asks before unsaved text goes', /Leave this page/.test(q) && stays === 1 && await until(async () => !(await smalls()).length, 3000), `${q}; ${stays}`);
  await open(); await s.ev(`setTimeout(() => window.close(), 50), 1`, true); ok('it can close itself', await until(async () => !(await smalls()).length, 3000)); await b.tab('opener', 'close'); await sleep(400);
  await open(); await click(s, 60, 40); await type(s, 'x'); await s.ev(`addEventListener('beforeunload', e => e.preventDefault()), 1`); await b.win('close'); const last = await b.asks(); await b.answer(true); ok('3zT is closed: it is asked about, and holds nothing up', /Leave this page/.test(last) && await until(() => !!b.ended, 15000), last); await b.stop();
  // the window it came from is gone, only a private one is left: its link brings the tabs of last time back
  { const c = await start(side, 'smalls', { files: { 'session.json': { windows: [{ tabs: [...four, '/opener'].map(u => ({ url: w.base + u, title: u })), active: 4 }] } }, settings: { restoreTabs: true } }), o = await c.page('/opener'); await sleep(1200); await click(o, 60, 50); const k = await c.page('/small'); await sleep(600);
    await c.bar.ev(`ui.send('tab', 'incognito'), 1`); await bars(c, 2); await c.win('close'); await bars(c, 1); await sleep(1200); await click(k, 40, 180); await until(() => /target/.test(saved(c).join()), 8000); const now = saved(c).map(x => x.slice().sort().join()).join(' + ');
    ok('its link, when the window it came from was closed and a private one is left: the tabs of last time are there with it', now === [...four, '/opener', '/target'].sort().join(), now); await c.stop(); }
}
w.close(); process.exit(report('Windows'));
