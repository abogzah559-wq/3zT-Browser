// Chrome's shortcuts on Windows (support.google.com/chrome/answer/157179), with the keyboard and the mouse: each is pressed, and
// what it has done is looked at. In Arabic with the letters of an Arabic keyboard, and in English.
//   node tests/shortcuts.mjs <3zT source folder with Electron>     ONLY=text: those with it in their name
// Keys and clicks go in through the DevTools protocol, the wheel and what Windows itself answers to through the real
// keyboard and mouse. tests/out/shortcuts.json has a line for each.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { sleep, poll, launch, connect, profileDir } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { sidesOf, probe } from './lib/sides.mjs';
import { pull, system } from './lib/screen.mjs';
import { ok, report } from './lib/report.mjs';

const [side] = sidesOf([process.argv[2]]), WIN = process.platform === 'win32', ONLY = process.env.ONLY || '', rows = []; let lost = 0;
const dir = path.join(profileDir(), 'shortcuts'), DOWN = path.join(profileDir(), 'shortcuts-files');

/* ---------- a website ---------- */
const PDF = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 400]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';
const FILM = fs.readFileSync(new URL('./lib/video.mp4', import.meta.url)), hits = [], srv = http.createServer((q, r) => {
  hits.push({ url: q.url, cache: q.headers['cache-control'] || '' });
  if (q.url === '/x.pdf') { r.setHeader('Content-Type', 'application/pdf'); r.end(PDF); return; }
  if (q.url === '/file.bin') { r.setHeader('Content-Type', 'application/octet-stream'); r.end(Buffer.alloc(5000, 7)); return; }
  if (q.url === '/film.mp4') { r.setHeader('Content-Type', 'video/mp4'); r.end(FILM); return; }
  if (q.url === '/never') return;   // (it has the connection, and that is all it ever gets)
  r.setHeader('Content-Type', 'text/html; charset=utf-8');
  r.end(`<title>${q.url}</title><style>body{margin:0;font:16px sans-serif;height:4000px;width:3000px}#link,#file,#second,#third{position:absolute;left:300px;top:90px}#file{top:140px}#second,#third{left:500px}#third{top:140px}#small{position:absolute;left:300px;top:260px}#words{position:absolute;left:300px;top:200px;width:300px}</style>
    <a id="link" href="/other">another page</a><a id="file" href="/file.bin">a file</a><a id="second" href="/second">second</a><a id="third" href="/third">third</a><input id="words" value="one two three"><button id="small" onclick="open('/small', 's', 'width=500,height=400')">sign in</button><p>apple one apple two apple three</p>${q.url === '/slow' ? '<img src="/never">' : ''}
    <script>window.got = []; for (const k of ['keydown', 'wheel']) addEventListener(k, e => { got.push(e.type === 'wheel' ? 'wheel' : (e.ctrlKey ? 'ctrl+' : '') + (e.altKey ? 'alt+' : '') + (e.shiftKey ? 'shift+' : '') + e.code); if (location.pathname === '/keeps') e.preventDefault(); }, { passive: false });</script>`);
});
await new Promise(done => srv.listen(0, '127.0.0.1', done)); const SITE = `http://127.0.0.1:${srv.address().port}`, HOST2 = SITE.replace('127.0.0.1', 'localhost');

/* ---------- the browser, and what there is to see of it ---------- */
fs.rmSync(DOWN, { recursive: true, force: true }); fs.mkdirSync(DOWN, { recursive: true });
await makeProfile('clean', { dir, settings: { memorySaverMin: 0, dlAsk: false, dlDir: DOWN, lang: 'ar', maximized: false, bounds: { x: 20, y: 20, width: 1200, height: 760 } } });
const br = launch({ ...side.probe, port: 9459, profile: dir, env: { ...side.probe.env, TZT_E2E: '1' }, log: 'shortcuts.log' }); await br.firstPage(); await sleep(3000);
const tb = await br.toolbar(), bar = code => tb.ev(code, true), S = async (k, c = tb) => JSON.parse((await c.ev(`JSON.stringify(${k ? 'S.' + k : 'S'})`)) || 'null');
const state = () => probe('state'), home = (await state()).windows[0].id;
const bars = async () => { const out = []; for (const t of (await br.targets()).filter(t => /ui\/toolbar\.html/.test(t.url))) { const c = await connect(t); out.push(c); } return out; };
/* the bar of the window that has just opened */
const newBar = async () => { for (const c of await bars()) { if (await poll(async () => (await S('tabs', c) || []).length, 5000, 100) && (await S('winId', c)) !== (await S('winId'))) return c; c.close(); } return null; };
const active = async (c = tb) => { const s = await S('', c); return s.tabs.find(t => t.id === s.activeId) || {}; };
const is = async (want, c = tb) => !!(await poll(async () => String((await active(c)).url || '').replace(SITE, '') === want, 6000, 60));
const windows = async () => (await state()).windows;
const wait = (fn, ms = 6000) => poll(fn, ms, 60);
const at = async (url, seen = true) => { for (const t of (await br.targets()).filter(t => t.type === 'page' && t.url === url)) { const c = await connect(t); if (!seen || await c.ev('document.visibilityState') === 'visible') return c; c.close(); } return null; };

/* the page on screen */
const front = () => wait(async () => at((await active()).url));

/* ---------- keys and the mouse ---------- */
const VK = { Tab: 9, Enter: 13, Escape: 27, Space: 32, PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46, Backspace: 8, Equal: 187, Minus: 189, NumpadAdd: 107, NumpadSubtract: 109, Numpad0: 96 };
const TYPES = { Space: ' ', Equal: '=', Minus: '-', NumpadAdd: '+', NumpadSubtract: '-', Numpad0: '0' };
const ARABIC = { T: 'ف', N: 'ى', W: 'ص', J: 'ت', H: 'ا', F: 'ب', G: 'ل', D: 'ي', L: 'م', K: 'ن', E: 'ث', R: 'ق', U: 'ع', P: 'ح', S: 'س', O: 'خ', A: 'ش', B: 'لا', M: 'ة', I: 'ه', C: 'ؤ' };
let lang = 'ar';
/* 'Ctrl+Shift+T' into a page (or the bar); held: how often it repeats itself before it is let go */
async function key(c, combo, held = 0) {
  const p = combo.split('+'), k = p.pop(), modifiers = (p.includes('Alt') ? 1 : 0) + (p.includes('Ctrl') ? 2 : 0) + (p.includes('Shift') ? 8 : 0), letter = /^[A-Z]$/.test(k);
  const vk = letter ? k.charCodeAt(0) : /^\d$/.test(k) ? 48 + +k : /^F\d+$/.test(k) ? 111 + +k.slice(1) : VK[k];
  const e = { modifiers, code: letter ? 'Key' + k : /^\d$/.test(k) ? 'Digit' + k : k, key: letter ? (lang === 'ar' ? ARABIC[k] : p.includes('Shift') ? k : k.toLowerCase()) : TYPES[k] || k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  // (a page that is no longer on screen, because of the key, does not answer)
  const go = more => c.send('Input.dispatchKeyEvent', { ...e, ...more }, 400), text = !p.includes('Ctrl') && !p.includes('Alt') && { Enter: '\r', Space: ' ' }[k];
  await go({ type: 'rawKeyDown' }); if (text) await go({ type: 'char', text });
  for (let i = 0; i < held; i++) { await sleep(100); await go({ type: 'rawKeyDown', autoRepeat: true }); }
  await go({ type: 'keyUp' }); await sleep(60);
}
const typed = async (c, text, ms = 250) => { await c.send('Input.insertText', { text }); await sleep(ms); };
const middle = async (c, sel) => JSON.parse((await c.ev(`(e => e && JSON.stringify((r => [r.x + r.width / 2, r.y + r.height / 2])(e.getBoundingClientRect())))(document.querySelector(${JSON.stringify(sel)}))`)) || 'null');
const click = async (c, sel, { button = 'left', mods = 0, n = 1, hold = 0 } = {}) => {
  const p = typeof sel === 'string' ? await middle(c, sel) : sel; if (!p) return false; const [x, y] = p;
  const go = (type, more) => c.send('Input.dispatchMouseEvent', { type, x, y, modifiers: mods, ...more }, 600);
  await go('mouseMoved'); for (let i = 1; i <= n; i++) { await go('mousePressed', { button, clickCount: i }); await sleep(hold); await go('mouseReleased', { button, clickCount: i }); }
  await sleep(150); return true;
};
/* a link pulled from a page and let go over the bar */
const drop = async (sel, url) => { const [x, y] = Array.isArray(sel) ? sel : await middle(tb, sel), data = { items: [{ mimeType: 'text/uri-list', data: url }, { mimeType: 'text/plain', data: url }], dragOperationsMask: 7 }; for (const type of ['dragEnter', 'dragOver', 'dragOver', 'drop']) { await tb.send('Input.dispatchDragEvent', { type, x, y, data }); await sleep(60); } await sleep(200); };

/* ---------- before each: one window with /a, /b and /c, /b on screen with the keyboard ---------- */
let page;
async function base() {
  const t0 = Date.now(), say = process.env.DEBUG ? m => console.log('  base', m, Date.now() - t0) : () => {};
  for (let i = 0; i < 3; i++) {
    const others = (await windows()).filter(w => w.id !== home); if (!others.length) break;
    for (const c of await bars()) { if ((await S('winId', c)) !== (await S('winId'))) await c.ev(`ui.send('win', 'close'), 1`); c.close(); } await sleep(300);
  }
  await bar(`closeDrop(), closeFind(), 1`); const w = (await windows()).find(w => w.id === home); if (w && w.full) { await bar(`ui.send('misc', 'fullscreen'), 1`); await sleep(400); }
  say('windows'); let tabs = await S('tabs'); const want = ['/a', '/b', '/c'];
  if (tabs.map(t => t.url.replace(SITE, '')).join() !== want.join() || !page || (await page.ev('scrollX + scrollY')) !== 0) {
    for (const u of want) await bar(`ui.send('tab', 'go', { text: '${SITE}${u}', newTab: true }), 1`);
    for (const t of tabs) await bar(`ui.send('tab', 'close', ${t.id}), 1`);
    await wait(async () => { tabs = await S('tabs'); return tabs.length === 3 && tabs.every(t => !t.loading); }, 15000);
  }
  say('tabs ' + tabs.map(t => t.url)); await bar(`ui.send('tab', 'activate', ${tabs[1].id}), 1`); await wait(async () => (await S('activeId')) === tabs[1].id); say('activated');
  if (page) page.close(); page = await wait(() => at(SITE + '/b')); say('page'); await bar(`ui.send('tab', 'focusPage'), 1`); await wait(() => page.ev('document.hasFocus()'), 3000); say('focus'); await page.ev(`got.length = 0, getSelection().empty(), document.activeElement.blur(), 1`);
}
/* keys: as Chrome's help names them; doit: true, or what was there instead */
async function row(keys, what, doit) {
  if (ONLY && !(keys + ' ' + what).toLowerCase().includes(ONLY.toLowerCase())) return;
  let r; try { await base(); r = await doit(); } catch (e) { r = 'error: ' + e.message; }
  rows.push({ lang, keys, what, ok: r === true, saw: r === true ? '' : String(r) }); ok(`${lang}: ${keys}: ${what}`, r === true, String(r));
}
const count = async () => (await S('tabs')).length;
const focusOn = async () => (await bar(`document.hasFocus() ? (document.activeElement.id || document.activeElement.className || document.activeElement.tagName) : ''`)) || '';
const yes = (v, saw) => (v ? true : saw === undefined ? 'nothing happened' : JSON.stringify(saw));
const others = async () => (await S('tabs')).map(t => t.url.replace(SITE, ''));

const LINES = async () => {
  const key1 = combo => key(page, combo);
  // (by a click: a page that sent you on by itself is passed over on the way back, as in Chrome)
  const onto = async (link, url, c = page) => { await click(c, link); await is(url); };
  const addr = async text => { await key1('Ctrl+L'); await wait(async () => (await focusOn()) === 'addr'); await sleep(60); await bar(`addr.value = '', 1`); await typed(tb, text); };
  /* ----- tabs and windows ----- */
  await row('Ctrl+T', 'a new tab, ready to type in', async () => { await key1('Ctrl+T'); return yes(await wait(async () => (await count()) === 4 && (await S('isNewtab')) && (await focusOn()) === 'addr'), [await count(), await S('isNewtab'), await focusOn(), (await state()).pages.filter(p => p.focused).map(p => p.url), await bar('document.hasFocus() + document.activeElement.id')]); });
  await row('Ctrl+N', 'a new window', async () => { await key1('Ctrl+N'); const c = await wait(newBar); return yes(c && !(await S('private', c))); });
  await row('Ctrl+Shift+N', 'a new incognito window', async () => { await key1('Ctrl+Shift+N'); const c = await wait(newBar); return yes(c && await S('private', c)); });
  await row('a page that goes on by itself', 'leaves the keyboard, and what is typed, in the address bar', async () => { await addr('half a na'); await page.ev(`setTimeout(() => location.href = '/other', 100), 1`); await is('/other'); await sleep(500); return yes((await focusOn()) === 'addr' && (await bar('addr.value')) === 'half a na', [await focusOn(), await bar('addr.value')]); });
  await row('Ctrl+Shift+T', 'the tab closed last comes back', async () => { await key1('Ctrl+W'); await wait(async () => (await count()) === 2); await key(await front(), 'Ctrl+Shift+T'); return yes(await is('/b') && (await count()) === 3, await others()); });
  for (const k of ['Ctrl+Tab', 'Ctrl+PageDown']) await row(k, 'the next tab, after the last one the first', async () => { await key1(k); const a = await is('/c'); await key(await wait(() => at(SITE + '/c')), k); return yes(a && await is('/a')); });
  for (const k of ['Ctrl+Shift+Tab', 'Ctrl+PageUp']) await row(k, 'the tab before', async () => { await key1(k); return yes(await is('/a')); });
  await row('Ctrl+1 … Ctrl+8', 'the tab with that number', async () => {
    for (let i = 4; i <= 10; i++) await bar(`ui.send('tab', 'go', { text: '${SITE}/n${i}', newTab: true }), 1`); await wait(async () => (await S('tabs')).length === 10 && (await S('tabs')).every(t => !t.loading), 15000);
    const seen = []; for (let i = 1; i <= 8; i++) { await key(await front(), 'Ctrl+' + i); await sleep(120); const s = await S(''); seen.push(s.tabs.findIndex(t => t.id === s.activeId) + 1); }
    return yes(seen.join() === '1,2,3,4,5,6,7,8', seen);
  });
  await row('Ctrl+9', 'the last tab', async () => { await key1('Ctrl+9'); return yes(await is('/c')); });
  await row('Alt+Home', 'the home page (a new tab page) in this tab', async () => { await key1('Alt+Home'); return yes(await wait(async () => (await S('isNewtab')) && (await count()) === 3)); });
  await row('Alt+Left, Alt+Right', 'back and forward', async () => { await onto('#link', '/other'); await wait(async () => !(await S('loading'))); await key(await wait(() => at(SITE + '/other')), 'Alt+ArrowLeft'); const a = await is('/b'); await sleep(300); await key(await wait(() => at(SITE + '/b')), 'Alt+ArrowRight'); return yes(a && await is('/other'), await others()); });
  for (const k of ['Ctrl+W', 'Ctrl+F4']) await row(k, 'the tab is closed', async () => { await key1(k); return yes(await wait(async () => (await others()).join() === '/a,/c'), await others()); });
  await row('Ctrl+Shift+W', 'the window is closed', async () => { await bar(`ui.send('tab', 'newWindow'), 1`); const c = await wait(newBar); if (!c) return 'no second window'; await c.ev(`ui.send('tab', 'go', { text: '${SITE}/w' }), 1`); await key(await wait(() => at(SITE + '/w')), 'Ctrl+Shift+W'); return yes(await wait(async () => (await windows()).length === 1)); });
  await row('Ctrl+Shift+PageUp, Ctrl+Shift+PageDown', 'the tab goes one place on', async () => { await key1('Ctrl+Shift+PageDown'); const a = await wait(async () => (await others()).join() === '/a,/c,/b'); await key1('Ctrl+Shift+PageUp'); return yes(a && await wait(async () => (await others()).join() === '/a,/b,/c'), await others()); });
  await row('F11', 'the whole screen, and back', async () => { await key1('F11'); const a = await wait(async () => (await windows())[0].full); await sleep(500); await key1('F11'); return yes(a && await wait(async () => !(await windows())[0].full)); });
  await row('Escape held', 'back from the whole screen of F11', async () => { await key1('F11'); await wait(async () => (await windows())[0].full); await sleep(400); await key(page, 'Escape'); await sleep(300); const still = (await windows())[0].full; await key(page, 'Escape', 18); return yes(still && await wait(async () => !(await windows())[0].full, 2000), still ? 'it stays' : 'one short press ends it'); });
  if (WIN) {
    const second = async () => { await bar(`ui.send('tab', 'newWindow'), 1`); const c = await wait(newBar); await c.ev(`ui.send('tab', 'go', { text: '${SITE}/w' }), 1`); await wait(() => at(SITE + '/w')); await wait(async () => { const w = (await windows()).find(w => w.id !== home); return w && w.focused; }); return async () => (await windows()).find(w => w.id !== home); };
    // Windows' own menu is open over the page. When the main process has something to do in that very moment, the letter can
    // go to the page instead: 2 of 100 here and in 0.25.1, as many in an empty Electron with a timer, none in one that has
    // nothing to do. The menu stays open, and the letter is pressed again, as anybody would; how often is counted, and judged at the end
    const letter = async (k, done) => { for (let i = 0; i < 4; i++) { system('keys', k); if (await wait(done, 4000)) return true; if (system('menu') !== 'yes') break; lost++; console.log(`(the letter ${k} did not reach the open menu)`); } return await done(); };
    await row('Alt+F4', 'the window is closed (the real keys)', async () => { const w = await second(); system('keys', 'alt+f4'); return yes(await wait(async () => !(await w()))); });
    await row('Alt+Space, N', 'the window is put away (the real keys)', async () => { const w = await second(); system('keys', 'alt+space'); if (process.platform === 'win32' && system('menu') !== 'yes') return 'no menu'; await sleep(200); return yes(await letter('n', async () => ((await w()) || {}).min), await w()); });
    await row('Alt+Space, X', 'the window takes all of the screen (the real keys)', async () => { const w = await second(); system('keys', 'alt+space'); if (process.platform === 'win32' && system('menu') !== 'yes') return 'no menu'; await sleep(200); return yes(await letter('x', async () => ((await w()) || {}).max), await w()); });
  }

  /* ----- the browser's own places ----- */
  const drops = () => bar(`$('drop').hidden ? '' : openKind`);
  for (const k of ['Alt+F', 'Alt+E']) await row(k, 'the menu', async () => { await key1(k); return yes(await wait(async () => (await drops()) === 'menu')); });
  await row('Alt+F, arrows, Enter', 'the menu goes by the keyboard', async () => { await key1('Alt+F'); await wait(async () => (await drops()) === 'menu'); await key(tb, 'ArrowDown'); await key(tb, 'Enter'); return yes(await wait(async () => (await count()) === 4 && (await S('isNewtab')))); });
  await row('Ctrl+Shift+O', 'the bookmarks (they are on the new tab page)', async () => { await key1('Ctrl+Shift+O'); return yes(await wait(async () => (await count()) === 4 && (await S('isNewtab')))); });
  await row('Ctrl+H', 'the history', async () => { await key1('Ctrl+H'); return yes(await wait(async () => /history/.test((await active()).url)), await active()); });
  await row('Ctrl+J', 'the downloads', async () => { await key1('Ctrl+J'); return yes(await wait(async () => /downloads/.test((await active()).url)), await active()); });
  await row('Shift+Escape', 'the task manager', async () => { await key1('Shift+Escape'); return yes(await wait(async () => /tasks/.test((await active()).url)), await active()); });
  await row('Ctrl+Shift+Delete', 'where the history is deleted (settings)', async () => { await key1('Ctrl+Shift+Delete'); return yes(await wait(async () => /settings/.test((await active()).url)), await active()); });
  await row('Alt+Shift+T', 'the first button of the bar', async () => { await key1('Alt+Shift+T'); await sleep(150); const f = await focusOn(); return yes(f === 'back' || f === 'reload', f); });
  await row('F10', 'the last button of the bar', async () => { await key1('F10'); return yes(await wait(async () => (await focusOn()) === 'menuBtn', 1500), await focusOn()); });
  await row('F6', 'the address bar, and back to the page', async () => { await key1('F6'); const a = await wait(async () => (await focusOn()) === 'addr'); await key(tb, 'F6'); return yes(a && await wait(() => page.ev('document.hasFocus()'), 1500), await focusOn()); });
  await row('Ctrl+F6', 'the page has the keyboard', async () => { await bar(`addr.focus(), 1`); await key(tb, 'Ctrl+F6'); return yes(await wait(() => page.ev('document.hasFocus()'), 1500), await focusOn()); });
  for (const k of ['Ctrl+F', 'F3']) await row(k, 'search in the page', async () => { await key1(k); return yes(await wait(async () => (await focusOn()) === 'findq', 1500), await focusOn()); });
  const found = () => bar(`$('findCount').textContent`), look = async () => { await page.ev('location.reload()'); await sleep(400); page.close(); page = await front(); await bar(`ui.send('tab', 'focusPage'), 1`); await sleep(200); await key(page, 'Ctrl+F'); await wait(async () => (await focusOn()) === 'findq'); await bar(`fq.value = '', 1`); for (const x of 'apple') await typed(tb, x, 60); return wait(async () => /^1\/3$/.test(await found())); };
  for (const [next, back] of [['Ctrl+G', 'Ctrl+Shift+G'], ['F3', 'Shift+F3'], ['Enter', 'Shift+Enter']]) await row(`${next}, ${back}`, 'the next match, and the one before', async () => {
    if (!await look()) return 'not found: ' + await found(); await key(tb, next); const a = await wait(async () => (await found()) === '2/3', 2000), b = await found(); await key(tb, back); return yes(a && await wait(async () => (await found()) === '1/3', 2000), [b, await found()]);
  });
  for (const k of ['Ctrl+Shift+J', 'F12', 'Ctrl+Shift+I', 'Ctrl+Shift+C']) await row(k, 'the developer tools', async () => { await key1(k); const r = await wait(async () => (await state()).pages.find(p => p.tools), 8000); await bar(`ui.send('misc', 'devtools'), 1`); await wait(async () => !(await state()).pages.some(p => p.tools)); return yes(r); });
  await row('Ctrl+Shift+A', 'search in the tabs', async () => { await key1('Ctrl+Shift+A'); return yes(await wait(async () => (await drops()) === 'tabs')); });

  /* ----- the address bar ----- */
  for (const k of ['Ctrl+L', 'Alt+D', 'F6', 'Ctrl+K', 'Ctrl+E']) await row(k, 'the address bar', async () => { await key1(k); return yes(await wait(async () => (await focusOn()) === 'addr', 1500), await focusOn()); });
  await row('words, Enter', 'they are searched for', async () => { await addr('two words'); await key(tb, 'Enter'); return yes(await wait(async () => /google\.com\/search\?q=two%20words/.test(decodeURIComponent((await active()).url).replace('two words', 'two%20words'))), await active()); });
  await row('a name, Ctrl+Enter', 'www.name.com', async () => { await addr('tztexample'); await key(tb, 'Ctrl+Enter'); return yes(await wait(async () => /^(https?:\/\/)?www\.tztexample\.com/.test((await active()).url), 2500), await active()); });
  await row('a name, Ctrl+Shift+Enter', 'the same in a new window', async () => { await addr('tztexample'); await key(tb, 'Ctrl+Shift+Enter'); const c = await poll(newBar, 2500, 100); return yes(c && await wait(async () => /^(https?:\/\/)?www\.tztexample\.com/.test((await active(c)).url), 2500)); });
  await row('an address, Alt+Enter', 'in a new tab', async () => { await addr(SITE + '/typed'); await key(tb, 'Alt+Enter'); return yes(await wait(async () => (await count()) === 4) && await is('/typed'), await others()); });
  await row('Down, Up, Tab, Shift+Tab', 'through the suggestions', async () => {
    await addr('127.0.0.1'); if (!await wait(() => bar(`openKind === 'sug' && sugItems.length > 1`))) return 'no suggestions'; const n = () => bar('sugSel'), seen = []; for (const k of ['ArrowDown', 'ArrowDown', 'ArrowUp', 'Tab', 'Shift+Tab']) { await key(tb, k); seen.push(await n()); } return yes(seen.join() === '0,1,0,1,0', seen);
  });
  await row('Down, Shift+Delete', 'the suggestion is gone for good', async () => {
    await bar(`ui.send('tab', 'go', { text: '${HOST2}/forgetme', newTab: true }), 1`); await wait(async () => !(await S('loading')) && /forgetme/.test((await active()).url)); await sleep(300); await base(); await addr('forgetme');
    const has = () => bar(`sugItems.some(s => /forgetme$/.test(s.v) && /^http/.test(s.v))`); if (!await wait(has)) return 'it is not suggested'; for (let i = 0; i < 9 && !(await bar(`sugSel >= 0 && /^http.*forgetme$/.test(sugItems[sugSel].v)`)); i++) await key(tb, 'ArrowDown');
    await key(tb, 'Shift+Delete'); const gone = await wait(async () => !(await has()), 1500); await bar(`closeDrop(), 1`); await bar(`addr.value = '', 1`); await typed(tb, 'forgetme'); await sleep(500); return yes(gone && !(await has()));
  });
  await row('Escape', 'the address as it was, and the page has the keyboard', async () => { await addr('something'); await key(tb, 'Escape'); return yes(await wait(async () => (await bar('addr.value')) === SITE + '/b' && await page.ev('document.hasFocus()'), 1500), await bar('addr.value')); });

  /* ----- the page ----- */
  const asked = async (n, re) => wait(async () => (await state()).asked.slice(n).some(x => re.test(x)), 2500), had = async () => (await state()).asked.length;
  for (const k of ['Ctrl+P', 'Ctrl+Shift+P']) await row(k, 'print', async () => { const n = await had(); await key1(k); return yes(await asked(n, /^print .*\/b$/)); });
  await row('Ctrl+S', 'keep the page as a file', async () => { const f = path.join(DOWN, `kept-${lang}.html`), n = await had(); await probe('choose&save=' + encodeURIComponent(f)); await key1('Ctrl+S'); const a = await asked(n, /^save$/), b = await wait(() => fs.existsSync(f) && fs.readFileSync(f, 'utf8').includes('apple two'), 5000); await probe('choose'); return yes(a && b, { asked: a, file: b }); });
  await row('Ctrl+O', 'open a file', async () => { const f = path.join(DOWN, `my page ${lang}.html`); fs.writeFileSync(f, '<title>mine</title>'); await probe('choose&open=' + encodeURIComponent(f)); await key1('Ctrl+O'); const r = await wait(async () => /^file:.*my%20page/.test((await active()).url), 2500); await probe('choose'); return yes(r, await active()); });
  for (const k of ['F5', 'Ctrl+R']) await row(k, 'the page again', async () => { const n = hits.length; await key1(k); return yes(await wait(() => hits.slice(n).some(h => h.url === '/b' && !/no-cache/.test(h.cache))), hits.slice(n)); });
  for (const k of ['Shift+F5', 'Ctrl+Shift+R', 'Ctrl+F5']) await row(k, 'the page again, nothing from the cache', async () => { const n = hits.length; await key1(k); return yes(await wait(() => hits.slice(n).some(h => h.url === '/b' && /no-cache/.test(h.cache))), hits.slice(n)); });
  await row('Escape', 'a page that is still loading stops', async () => { await bar(`ui.send('tab', 'go', { text: '${SITE}/slow' }), 1`); const c = await wait(() => at(SITE + '/slow')); if (!await wait(() => S('loading'))) return 'it was not loading'; await sleep(300); await key(c, 'Escape'); return yes(await wait(async () => !(await S('loading')), 2500), 'still loading'); });
  await row('Tab, Shift+Tab', 'the next link or field, and the one before', async () => { const f = () => page.ev('document.activeElement.id'); await key1('Tab'); await key1('Tab'); const a = await f(); await key1('Shift+Tab'); return yes(a === 'file' && (await f()) === 'link', [a, await f()]); });
  await row('Ctrl+U', 'the source of the page', async () => { await key1('Ctrl+U'); return yes(await wait(async () => (await active()).url === 'view-source:' + SITE + '/b' && (await bar('addr.value')) === 'view-source:' + SITE + '/b'), await active()); });
  await row('Ctrl+D', 'the page is a bookmark', async () => { await key1('Ctrl+D'); const r = await wait(() => S('bookmarked'), 2000); if (r) { await key1('Ctrl+D'); await wait(async () => !(await S('bookmarked'))); } return yes(r); });
  await row('Ctrl+Shift+D', 'every open page is a bookmark, in a folder', async () => { await key1('Ctrl+Shift+D'); await sleep(900); const f = JSON.parse(fs.readFileSync(path.join(dir, 'bookmarks.json'), 'utf8')).children, d = f.find(x => x.children && x.children.length === 3); await bar(`ui.send('note:undo'), 1`); await sleep(900); const g = JSON.parse(fs.readFileSync(path.join(dir, 'bookmarks.json'), 'utf8')).children; return yes(d && d.children.map(x => x.url.replace(SITE, '')).join() === '/a,/b,/c' && d.title && !g.some(x => x.children), [f, g]); });
  const zoom = () => S('zoom'), here = async () => (await state()).pages.find(p => p.url === SITE + '/b').zoom;
  for (const [up, down] of [['Ctrl+Equal', 'Ctrl+Minus'], ['Ctrl+Shift+Equal', 'Ctrl+Minus'], ['Ctrl+NumpadAdd', 'Ctrl+NumpadSubtract']]) await row(`${up}, ${down}`, 'larger and smaller', async () => { await key1(up); const a = await wait(async () => (await zoom()) === 110 && (await here()) === 110, 2000); await key1(down); await key1(down); const b = await wait(async () => (await zoom()) === 90, 2000); await key1('Ctrl+0'); await wait(async () => (await zoom()) === 100); return yes(a && b, await zoom()); });
  for (const k of ['Ctrl+0', 'Ctrl+Numpad0']) await row(k, 'its own size again', async () => { await key1('Ctrl+Equal'); await key1('Ctrl+Equal'); await wait(async () => (await zoom()) === 120); await key1(k); return yes(await wait(async () => (await zoom()) === 100 && (await here()) === 100, 2000), await zoom()); });
  const y = () => page.ev('scrollY'), still = async () => { let a = -1, b = await y(); while (a !== b) { a = b; await sleep(120); b = await y(); } return b; };
  for (const [down, up] of [['Space', 'Shift+Space'], ['PageDown', 'PageUp']]) await row(`${down}, ${up}`, 'a screen on, and back', async () => { await key1(down); const a = await still(); await key1(up); const b = await still(); return yes(a > 300 && b === 0, [a, b]); });
  await row('End, Home', 'the end of the page, and its start', async () => { await key1('End'); const a = await still(); await key1('Home'); const b = await still(); return yes(a > 3000 && b === 0, [a, b]); });
  await row('Ctrl+Left, Ctrl+Right, Ctrl+Backspace', 'by whole words in a field', async () => { await page.ev(`words.value = 'one two three', words.focus(), words.setSelectionRange(13, 13), 1`); const p = () => page.ev('words.selectionStart'); await key1('Ctrl+ArrowLeft'); const a = await p(); await key1('Ctrl+ArrowLeft'); const b = await p(); await key1('Ctrl+ArrowRight'); const c = await p(); await page.ev(`words.setSelectionRange(13, 13), 1`); await key1('Ctrl+Backspace'); const v = await page.ev('words.value'); return yes(a === 8 && b === 4 && c > 4 && c <= 8 && v === 'one two ', [a, b, c, v]); });

  /* ----- the mouse ----- */
  for (const [k, o] of [['Ctrl+click on a link', { mods: 2 }], ['the wheel pressed on a link', { button: 'middle' }]]) await row(k, 'in a new tab behind this one', async () => { await click(page, '#link', o); return yes(await wait(async () => (await others()).join() === '/a,/b,/other,/c') && await is('/b'), await others()); });
  await row('Ctrl+Shift+click on a link', 'in a new tab, in front', async () => { await click(page, '#link', { mods: 10 }); return yes(await is('/other') && (await count()) === 4, await others()); });
  await row('Shift+click on a link', 'in a new window', async () => { await click(page, '#link', { mods: 8 }); const c = await poll(newBar, 2500, 100); return yes(c && await is('/other', c), await others()); });
  await row('Alt+click on a link', 'it is downloaded', async () => { const f = path.join(DOWN, 'file.bin'); fs.rmSync(f, { force: true }); await click(page, '#file', { mods: 1 }); const r = await wait(() => fs.existsSync(f) && fs.statSync(f).size === 5000); fs.rmSync(f, { force: true }); return yes(r); });
  await row('a link pulled onto a tab', 'opens in that tab', async () => { const id = (await S('tabs'))[2].id; await drop(`.tab[data-id="${id}"]`, SITE + '/dropped'); return yes(await wait(async () => (await S('tabs')).find(t => t.id === id).url === SITE + '/dropped', 2500), await others()); });
  await row('a link pulled onto the free part of the bar', 'opens in a new tab', async () => { await drop('#newTab', SITE + '/dropped'); return yes(await wait(async () => (await count()) === 4 && (await others()).includes('/dropped'), 2500), await others()); });
  for (const [k, o] of [['the right button on Back', { button: 'right' }], ['Back held down', { hold: 700 }]]) await row(k, 'the pages before, to choose from', async () => {
    await onto('#second', '/second'); await sleep(200); await onto('#third', '/third', await wait(() => at(SITE + '/second'))); await wait(async () => (await S('canGoBack')) && !(await S('loading'))); await click(tb, '#back', o);
    const m = () => bar(`openKind === 'ctx' ? [...$('drop').querySelectorAll('.mi .t')].map(e => e.textContent).join('|') : ''`), said = await wait(m, 2000); if (!said) return 'no list'; await click(tb, '#drop .mi:nth-of-type(2)'); return yes(/^\/second\|\/b/.test(said) && await is('/b'), [said, await others()]);
  });
  await row('the wheel pressed on Reload', 'the page once more in a new tab behind it', async () => { await click(tb, '#reload', { button: 'middle' }); return yes(await wait(async () => (await others()).join() === '/a,/b,/b,/c', 2500), await others()); });
  await row('the wheel pressed on Back', 'the page before in a new tab behind it', async () => { await onto('#second', '/second'); await wait(async () => (await S('canGoBack')) && !(await S('loading'))); await click(tb, '#back', { button: 'middle' }); return yes(await wait(async () => (await others()).join() === '/a,/second,/b,/c', 2500), await others()); });
  await row('the wheel pressed on a tab', 'it is closed', async () => { const id = (await S('tabs'))[2].id; await click(tb, `.tab[data-id="${id}"]`, { button: 'middle' }); return yes(await wait(async () => (await others()).join() === '/a,/b', 2500), await others()); });
  await row("the mouse's own buttons for back and forward", 'back and forward', async () => { await onto('#link', '/other'); await wait(async () => !(await S('loading'))); await click(await wait(() => at(SITE + '/other')), [400, 400], { button: 'back' }); const a = await is('/b'); await sleep(300); await click(await wait(() => at(SITE + '/b')), [400, 400], { button: 'forward' }); return yes(a && await is('/other'), await others()); });
  await row('Shift+wheel', 'sideways', async () => { await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 500, y: 300, deltaX: 0, deltaY: 200, modifiers: 8 }); return yes(await wait(async () => (await page.ev('scrollX')) > 50 && (await page.ev('scrollY')) === 0, 2000), await page.ev('[scrollX, scrollY]')); });

  const place = async (x, y) => { const w = (await windows()).find(w => w.id === home).bounds; return [Math.round(w.x + x), Math.round(w.y + y)]; }, spot = () => place(600, 450);
  await row('a link pulled onto a tab, with the real mouse', 'opens in that tab', async () => {
    const id = (await S('tabs'))[2].id, [x, y] = await middle(page, '#link'), [tx, ty] = await middle(tb, `.tab[data-id="${id}"]`); system('pull', ...(await place(x, y + 96)), ...(await place(tx, ty))); return yes(await wait(async () => (await S('tabs')).find(t => t.id === id).url === SITE + '/other', 2500), await others());
  });
  // (the real mouse holds it: without a pressed button the new window ends the move at the first word of the mouse)
  await row('Escape while a tab is pulled out', 'the tab is back in its place', async () => { const [x, y] = await middle(tb, `.tab[data-id="${(await S('tabs'))[1].id}"]`); let most = 1, on = true; const look = (async () => { while (on) { most = Math.max(most, (await windows()).length); await sleep(30); } })(); await pull(...(await place(x, y)), ...(await place(x, y + 260)), 'escape'); on = false; await look; return yes(most === 2 && await wait(async () => (await windows()).length === 1 && (await others()).join() === '/a,/b,/c' && (await is('/b')), 2500), [most, (await windows()).length, await others()]); });
  await row("the mouse's own buttons, the real ones", 'back and forward', async () => { await onto('#link', '/other'); await wait(async () => !(await S('loading'))); system('press', ...(await spot()), 'back'); const a = await is('/b'); await sleep(300); system('press', ...(await spot()), 'forward'); return yes(a && await is('/other'), await others()); });
  await row('the star pressed, then Page Down', 'the page has the keyboard again', async () => { const star = await place(...(await middle(tb, '#star'))); system('press', ...star); const lit = await wait(() => S('bookmarked')); system('press', ...star); await wait(async () => !(await S('bookmarked'))); return yes(lit && await wait(() => page.ev('document.hasFocus()'), 1500), await focusOn()); });

  /* ----- a small window of a site (signing in) ----- */
  const small = async () => { await click(page, '#small'); return wait(() => at(SITE + '/small')); }, sizeOf = async u => ((await state()).pages.find(p => p.url === u) || {}).zoom;
  for (const k of ['Ctrl+W', 'Ctrl+F4']) await row(`${k} in a small window`, 'it is closed', async () => { const c = await small(); if (!c) return 'no small window'; await key(c, k); return yes(await wait(async () => !(await at(SITE + '/small', false)), 2500) && (await count()) === 3); });
  await row('Alt', 'no menu of Windows comes out, in no window', async () => { const c = await small(); if (!c) return 'no small window'; const look = async () => (await state()).windows.map(w => [w.top, w.id === home ? 0 : +w.menu]).join(' '), a = await look(); system('keys', 'alt'); await sleep(500); const b = await look(); await bar(`ui.send('tab', 'focusPage'), 1`); system('keys', 'alt'); await sleep(500); const d = await look(); await c.ev('setTimeout(close, 50), 1'); await wait(async () => !(await at(SITE + '/small', false)), 2500); return yes(a === b && b === d && a.split(' ').every(x => x.endsWith(',0')) && a.includes('0,0'), [a, b, d]); });
  await row('Ctrl+=, Ctrl+-, F5 in a small window', 'its size, and once more', async () => { const c = await small(); if (!c) return 'no small window'; await key(c, 'Ctrl+Equal'); const a = await wait(async () => (await sizeOf(SITE + '/small')) === 110, 2000); await key(c, 'Ctrl+0'); const b = await wait(async () => (await sizeOf(SITE + '/small')) === 100, 2000), n = hits.length; await key(c, 'F5'); const d = await wait(() => hits.slice(n).some(h => h.url === '/small'), 2500); await key(await wait(() => at(SITE + '/small')), 'Ctrl+W'); await wait(async () => !(await at(SITE + '/small', false))); return yes(a && b && d, [a, b, d]); });

  /* ----- Ctrl and the wheel ----- */
  const wheel = async n => { system('wheel', ...(await spot()), n, 'ctrl'); await sleep(250); };
  await row('Ctrl+wheel', 'five steps larger and five smaller: the size it had, and the bar says the same', async () => { const seen = []; for (const n of [1, 1, 1, 1, 1, -1, -1, -1, -1, -1]) { await wheel(n); seen.push(await zoom(), await here()); } return yes(seen.join() === [110, 120, 130, 140, 150, 140, 130, 120, 110, 100].flatMap(v => [v, v]).join(), seen); });
  await row('Ctrl+wheel', 'the same limits as the keyboard, 30% and 300%', async () => { await wheel(-9); const a = await zoom(); await wheel(40); const b = await zoom(); await key1('Ctrl+0'); await wait(async () => (await zoom()) === 100); return yes(a === 30 && b === 300, [a, b]); });
  await row('Ctrl+wheel', "3zT's own pages too", async () => { await bar(`ui.send('tab', 'settings'), 1`); await wait(async () => /settings/.test((await active()).url) && !(await S('loading'))); await sleep(700); await wheel(1); await wheel(1); const a = await zoom(); await wheel(-1); await wheel(-1); return yes(a === 120 && (await zoom()) === 100, [a, await zoom()]); });
  await row('Ctrl+wheel', 'a page that uses it itself keeps it', async () => { await bar(`ui.send('tab', 'go', { text: '${SITE}/keeps' }), 1`); const c = await wait(() => at(SITE + '/keeps')); await sleep(500); await wheel(1); await wheel(1); const g = await c.ev(`got.filter(x => x === 'wheel').length`); return yes((await zoom()) === 100 && g === 2, [await zoom(), g]); });
  await row('Ctrl+wheel', 'a PDF', async () => { await bar(`ui.send('tab', 'go', { text: '${SITE}/x.pdf' }), 1`); await is('/x.pdf'); await sleep(2500); const seen = [await pdf()]; await wheel(1); await sleep(400); seen.push(await pdf()); await wheel(-1); await sleep(400); seen.push(await pdf()); rows.pdf = seen; return yes(seen[1] > seen[0] && seen[2] < seen[1], seen); });   // (its viewer has steps of its own, as in Chrome)
  await row('Ctrl+=, Ctrl+-', 'a PDF', async () => { await bar(`ui.send('tab', 'go', { text: '${SITE}/x.pdf' }), 1`); await is('/x.pdf'); await sleep(2500); const seen = [await pdf(), await zoom()]; await key(await front(), 'Ctrl+Equal'); await sleep(600); seen.push(await pdf(), await zoom()); await key(await front(), 'Ctrl+0'); await sleep(600); seen.push(await pdf(), await zoom()); rows.pdfKeys = seen; return yes(seen[2] > seen[0] || seen[3] > seen[1], seen); });
  await row('the size of a website', 'is that of all its tabs, not of other sites', async () => {
    await key1('Ctrl+Equal'); await wait(async () => (await zoom()) === 110); const z = async u => ((await state()).pages.find(p => p.url === u) || {}).zoom, same = await z(SITE + '/a'); await bar(`ui.send('tab', 'go', { text: '${HOST2}/z', newTab: true }), 1`); await wait(async () => (await active()).url === HOST2 + '/z' && !(await S('loading'))); const other = await z(HOST2 + '/z'), said = await zoom(); await base(); const back = await zoom(); await key1('Ctrl+0'); await wait(async () => (await zoom()) === 100); return yes(same === 110 && other === 100 && said === 100 && back === 110, [same, other, said, back]);
  });

  /* ----- 3zT's own ----- */
  await row('Alt+P', 'the video alone in a small window, and back into its page (the real keys)', async () => {
    await bar(`ui.send('tab', 'go', { text: '${SITE}/film.mp4' }), 1`); await is('/film.mp4'); await sleep(1500); const seen = [], small = async () => (await br.targets()).some(t => /ui\/pip\.html/.test(t.url));
    for (const want of [true, false, true, false]) { system('keys', 'alt+p'); seen.push(!!(await wait(async () => (await small()) === want, 6000))); await sleep(500); } return yes(seen.every(Boolean), seen);
  });

  /* ----- a page's own shortcuts ----- */
  await row('Ctrl+F, Ctrl+K, Ctrl+S, Ctrl+U, Ctrl+D, Ctrl+P, F3 …', 'a page that uses them itself has them', async () => {
    await bar(`ui.send('tab', 'go', { text: '${SITE}/keeps' }), 1`); const c = await wait(() => at(SITE + '/keeps')), n = await had(), all = ['Ctrl+F', 'Ctrl+K', 'Ctrl+S', 'Ctrl+U', 'Ctrl+D', 'Ctrl+P', 'Ctrl+H', 'Ctrl+J', 'Ctrl+G', 'Ctrl+O', 'Ctrl+E', 'Ctrl+L', 'Ctrl+Equal', 'F3', 'F6', 'F10', 'Alt+F', 'Alt+D', 'Ctrl+Shift+D', 'Ctrl+Shift+O']; await sleep(300); await bar(`ui.send('tab', 'focusPage'), 1`); await wait(() => c.ev('document.hasFocus()'));
    for (const k of all) await key(c, k); await sleep(300); const g = await c.ev('got.length'), s = await S(''); return yes(g === all.length && s.tabs.length === 3 && !s.bookmarked && s.zoom === 100 && (await had()) === n && !(await focusOn()) && !(await drops()), { got: g, of: all.length, tabs: await others(), zoom: s.zoom, bar: await focusOn(), menu: await drops(), asked: (await had()) - n });
  });
  await row('Ctrl+T, Ctrl+W, Ctrl+N, Ctrl+Tab', 'but these are always the browser\'s', async () => {
    await bar(`ui.send('tab', 'go', { text: '${SITE}/keeps' }), 1`); const c = await wait(() => at(SITE + '/keeps')); await sleep(300); await bar(`ui.send('tab', 'focusPage'), 1`); await key(c, 'Ctrl+T'); const a = await wait(async () => (await count()) === 4); await bar(`ui.send('tab', 'activate', ${(await S('tabs'))[1].id}), 1`); await sleep(200); await key(c, 'Ctrl+Tab'); const b = await is('/c'); await bar(`ui.send('tab', 'activate', ${(await S('tabs'))[1].id}), 1`); await sleep(200); await key(c, 'Ctrl+W'); return yes(a && b && await wait(async () => !(await others()).includes('/keeps')), await others());
  });
};
/* the size of the PDF on screen, as its own viewer says it */
async function pdf() {
  for (const t of (await br.targets()).filter(t => /^chrome-extension:\/\/mhjfbmdgcfjbbpaeojofohoefgiehjai/.test(t.url))) { const c = await connect(t), v = await c.ev(`(v => v ? Math.round(100 * (v.viewport_ || v.viewport).getZoom()) : '')(document.querySelector('pdf-viewer'))`); c.close(); if (v) return v; }
  return '?';
}

for (lang of ['ar', 'en']) { await bar(`ui.send('set', 'lang', '${lang}'), 1`); await wait(async () => (await S('lang')) === lang); await sleep(300); await LINES(); }
if (WIN && !ONLY) ok('the letters reach the open menu of Windows (one of four may be lost)', lost < 2, `${lost} lost`);
/* the size of a website, after the browser was closed */
if (!ONLY || 'closed and opened'.includes(ONLY)) {
  await base(); await key(page, 'Ctrl+Equal'); await key(page, 'Ctrl+Equal'); await wait(async () => (await S('zoom')) === 120); await sleep(1500); await br.quit();
  const b2 = launch({ ...side.probe, port: 9459, profile: dir, env: { ...side.probe.env, TZT_E2E: '1' }, log: 'shortcuts2.log' }); await b2.firstPage(); await sleep(2500);
  const t2 = await b2.toolbar(); await t2.ev(`ui.send('tab', 'go', { text: '${SITE}/a', newTab: true }), 1`, true); await sleep(1500); const z = await S('zoom', t2);
  rows.push({ lang: '', keys: 'the size of a website', what: 'after the browser was closed and opened', ok: z === 120, saw: z }); ok('the size of a website: after the browser was closed and opened', z === 120, z); await b2.quit();
}
fs.writeFileSync('tests/out/shortcuts.json', JSON.stringify({ rows, pdf: rows.pdf, pdfKeys: rows.pdfKeys }, null, 1));
await br.quit(); srv.close(); srv.closeAllConnections(); process.exit(report('shortcuts'));
