// The right-click menus of a page and of a tab, and the questions of the browser: what they say, where they open, the
// mouse, the keyboard, and what each choice does, in Arabic and English. And the page that says why a page did not open.
//   node tests/menus.mjs <3zT.exe | electron> [app folder]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { sleep, poll, freshProfile, launch, connect, shot } from './lib/browser.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, ...app] = process.argv.slice(2);
const PIC = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#48c"/></svg>';
const srv = http.createServer((q, r) => {
  if (q.url.startsWith('/pic')) { r.setHeader('Content-Type', 'image/svg+xml'); r.end(PIC); return; }
  r.setHeader('Content-Type', 'text/html; charset=utf-8');
  r.end(`<title>${q.url}</title><style>body{margin:0;font:16px sans-serif;height:3000px}body>*{position:fixed}</style><a id="link" style="left:300px;top:90px" href="/other?utm_source=x">another page</a><img id="pic" style="left:300px;top:260px" src="/pic.svg">
    <input id="field" style="left:300px;top:380px" value="some words"><p id="words" style="left:300px;top:420px">words to look for</p><a id="prog" style="left:300px;top:520px" href="tztnothing:hello">a program</a>
    <div id="low" style="right:0;bottom:0;width:30px;height:30px;background:#999"></div><div id="low2" style="left:0;bottom:0;width:30px;height:30px;background:#999"></div><script>window.left = 0; addEventListener('blur', () => window.left++);</script>`);
});
await new Promise(done => srv.listen(0, '127.0.0.1', done)); const SITE = `http://127.0.0.1:${srv.address().port}`;
const dir = freshProfile({ 'settings.json': { lang: 'ar', bounds: { x: 20, y: 20, width: 1200, height: 760 } } });
const b = launch({ exe, app: app[0], profile: dir, port: 9453, args: JSON.parse(process.env.E2E_ARGS || '[]'), env: { TZT_E2E: '1' } }); await b.firstPage(); await sleep(4000);

const tb = await b.toolbar(), bar = code => tb.ev(code, true), S = async k => JSON.parse(await bar(`JSON.stringify(S.${k})`) || 'null');
const mouse = async (c, x, y, button = 'left') => { for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 }); };
const KEYS = { v: 86, ArrowDown: 40, ArrowUp: 38, Home: 36, End: 35, Enter: 13, Escape: 27, Tab: 9 };
const press = async (c, key) => { for (const type of ['rawKeyDown', ...(key === 'Enter' ? ['char'] : []), 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, ...(type === 'char' ? { text: '\r' } : {}), key, code: key, windowsVirtualKeyCode: KEYS[key], nativeVirtualKeyCode: KEYS[key] }); await sleep(120); };
const middle = async (c, sel) => JSON.parse(await c.ev(`(r => JSON.stringify([r.x + r.width / 2, Math.min(r.y + r.height / 2, innerHeight - 9)]))(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect())`));
/* the menu on screen: its words, where it is, the chosen one; null when there is none */
const menu = async () => JSON.parse(await bar(`JSON.stringify($('drop').hidden || openKind !== 'ctx' ? null : (r => ({ say: [...$('drop').children].map(e => e.dataset.n ? e.querySelector('.t').textContent + (e.disabled ? ' (off)' : '') : '-'), at: [r.left, r.top, r.right, r.bottom], room: [innerWidth, innerHeight], sel: ($('drop').querySelector('.sel .t') || {}).textContent || '', cut: [...$('drop').querySelectorAll('.t')].some(e => e.scrollWidth > e.clientWidth + 1) }))($('drop').getBoundingClientRect()))`) || 'null');
const right = async (c, sel) => { await mouse(c, ...(await middle(c, sel)), 'right'); await poll(menu, 4000, 60); await sleep(350); return menu(); };   // (it has come to rest then)
const pick = async word => { const at = JSON.parse(await bar(`(e => JSON.stringify(e && (r => [r.x + r.width / 2, r.y + r.height / 2])(e.getBoundingClientRect())))([...$('drop').querySelectorAll('.mi')].find(e => e.textContent.includes(${JSON.stringify(word)})))`) || 'null'); if (at) await mouse(tb, ...at); await sleep(400); return !!at; };
const asked = async (c = tb) => JSON.parse(await c.ev(`(d => JSON.stringify(d && { title: d.querySelector('h2').textContent, detail: (d.querySelector('p') || {}).textContent || '', on: document.activeElement.className || document.activeElement.textContent, box: !!d.querySelector('input'), seen: d.getBoundingClientRect().height > 60 }))(document.querySelector('dialog.ask'))`) || 'null');
const shown = async name => { for (const t of (await b.targets()).filter(t => t.type === 'page' && t.url.includes(name))) { const c = await connect(t); if (await c.ev(`document.visibilityState`) === 'visible') return c; c.close(); } };
const open = async at => { await b.go(SITE + at, false); await poll(async () => (await S('url')).startsWith(SITE + at) && !(await S('loading')), 15000, 100); await sleep(400); return poll(() => shown(SITE + at), 5000); };
const lang = async l => { await bar(`ui.send('set', 'lang', '${l}'), 1`); await poll(async () => (await S('lang')) === l); await sleep(200); };

const WANT = {
  ar: { link: ['فتح الرابط في تبويب جديد', 'فتح الرابط في نافذة جديدة', 'فتح الرابط في نافذة متخفية', 'حفظ الرابط باسم…', 'نسخ الرابط', '-'], page: ['رجوع', 'للأمام (off)', 'تحديث', '-', 'ترجمة الصفحة', 'طباعة…', 'عرض مصدر الصفحة', 'فحص العنصر'],
    pic: ['فتح الصورة في تبويب جديد', 'نسخ الصورة', 'حفظ الصورة', 'نسخ عنوان الصورة', '-'], field: ['قص (off)', 'نسخ (off)', 'لصق', 'تحديد الكل', '-'], words: ['نسخ', 'ابحث في Google عن "\u2068words to look for\u2069"', '-'] },
  en: { link: ['Open link in new tab', 'Open link in new window', 'Open link in incognito window', 'Save link as…', 'Copy link', '-'], page: ['Back', 'Forward (off)', 'Reload', '-', 'Translate page', 'Print…', 'View page source', 'Inspect'],
    pic: ['Open image in new tab', 'Copy image', 'Save image', 'Copy image address', '-'], field: ['Cut (off)', 'Copy (off)', 'Paste', 'Select all', '-'], words: ['Copy', 'Search Google for "\u2068words to look for\u2069"', '-'] },
};
const same = (m, ...parts) => !!m && JSON.stringify(m.say.map(s => s.replace(/^(رجوع|Back) \(off\)$/, '$1').replace(/^(لصق|Paste) \(off\)$/, '$1'))) === JSON.stringify(parts.flat());
await open('/first'); let c;
for (const l of ['ar', 'en']) {
  await lang(l); c = await open('/page-' + l); const W = WANT[l]; let m;
  m = await right(c, '#link'); ok(`${l}: on a link`, same(m, W.link, W.page), JSON.stringify(m && m.say));
  const [x, y] = await middle(c, '#link'), top = await bar(`$('strip').getBoundingClientRect().height`);
  ok(`${l}: it opens at the mouse, on the side the language goes to`, m && Math.abs((l === 'ar' ? m.at[2] : m.at[0]) - x) < 2 && Math.abs(m.at[1] - y - top) < 2, `${m && m.at} for ${x},${y + top}`);
  ok(`${l}: no word is cut off`, m && !m.cut); await shot(tb, `menus-page-${l}`);
  ok(`${l}: the page does not think that it was left`, (await c.ev(`left`)) === 0 && await c.ev(`document.hasFocus()`));
  await press(c, 'Escape'); ok(`${l}: Escape closes it`, !(await menu()));
  m = await right(c, '#pic'); ok(`${l}: on a picture`, same(m, W.pic, W.page), JSON.stringify(m && m.say)); await mouse(tb, 900, 600); await sleep(200); ok(`${l}: a click elsewhere closes it`, !(await menu()));
  await c.ev(`getSelection().removeAllRanges(), 1`); m = await right(c, '#field'); ok(`${l}: in a field`, same(m, W.field, W.page), JSON.stringify(m && m.say)); await press(c, 'Escape');
  await c.ev(`document.activeElement.blur(), getSelection().selectAllChildren(document.getElementById('words')), 1`); m = await right(c, '#words'); ok(`${l}: on chosen words`, same(m, W.words, W.page), JSON.stringify(m && m.say)); await press(c, 'Escape'); await c.ev(`getSelection().removeAllRanges(), 1`);
  for (const sel of ['#low', '#low2']) { m = await right(c, sel); ok(`${l}: at the edge of the window it stays inside (${sel})`, m && m.at[0] >= 0 && m.at[1] >= 0 && m.at[2] <= m.room[0] && m.at[3] <= m.room[1], JSON.stringify(m && [m.at, m.room])); await press(c, 'Escape'); }
  if (l === 'ar') c.close();
}

/* what the choices do */
const tabs = async () => (await S('tabs')).length; let n = await tabs(), m;
await right(c, '#link'); await press(c, 'ArrowDown'); m = await menu(); ok('the arrow keys choose', m && m.sel === 'Open link in new tab', m && m.sel);
await press(c, 'End'); m = await menu(); ok('End goes to the last', m && m.sel === 'Inspect', m && m.sel); await press(c, 'ArrowDown'); m = await menu(); ok('and on from there to the first', m && m.sel === 'Open link in new tab', m && m.sel);
await press(c, 'v'); m = await menu(); ok('a letter goes to what begins with it', m && m.sel === 'View page source', m && m.sel); await press(c, 'Home');
await press(c, 'Enter'); await sleep(900); ok('Enter opens the link in a tab beside this one', !(await menu()) && await tabs() === n + 1 && (await S('url')).includes('/page-en'), `${await tabs()} tabs`);
await right(c, '#link'); await pick('Copy link'); await right(c, '#field'); await pick('Select all'); await right(c, '#field'); await pick('Paste'); await sleep(300);
ok('"Copy link" copies it without what follows people, "Select all" and "Paste" work in a field', await c.ev(`document.getElementById('field').value`) === SITE + '/other', await c.ev(`document.getElementById('field').value`));
n = await tabs(); await right(c, '#pic'); await pick('Open image in new tab'); await sleep(700); ok('"Open image in new tab"', await tabs() === n + 1);
n = await tabs(); await right(c, '#low'); await pick('View page source'); await sleep(900); const src = (await b.targets()).filter(t => t.url.startsWith('view-source:')).length; ok('"View page source"', await tabs() === n + 1 && src === 1, `${src} pages of source`);
await bar(`ui.send('tab', 'close', S.activeId), 1`); await sleep(600);
c.close(); c = await open('/page-en'); await right(c, '#low'); await pick('Back'); await sleep(900); ok('"Back"', !(await S('url')).includes('/page-en') || await S('canGoForward'), await S('url')); c.close(); c = await open('/whole');
await c.ev(`document.documentElement.requestFullscreen(), 1`, true); await poll(() => c.ev(`innerHeight === screen.height || !!document.fullscreenElement`)); let was = ''; await poll(async () => { const now = await c.ev(`innerWidth + 'x' + innerHeight + ' ' + ${!!(await bar(`!!S.alone`))}`), same = now === was && now.endsWith('true'); was = now; return same; }, 12000, 700);   // (it has its size)
 m = await right(c, 'html'); ok('over a page on the whole screen it opens without the bar', !!m && await bar(`$('strip').hidden`), JSON.stringify(m && m.at));
await press(tb, 'Escape'); ok('Escape closes only the menu then', !(await menu()) && await c.ev(`!!document.fullscreenElement && document.hasFocus()`), `${JSON.stringify(await menu())} ${await c.ev(`!!document.fullscreenElement + ' ' + document.hasFocus()`)}`); await c.ev(`document.exitFullscreen(), 1`); await sleep(1500); ok('and the bar is there again after it', !(await bar(`$('strip').hidden`)));

// (the list under the address field is the same piece of the bar)
await right(c, '#low'); await press(c, 'Escape'); await bar(`(a => { a.focus(); a.value = 'whole'; a.dispatchEvent(new Event('input', { bubbles: true })); })($('addr')), 1`); await poll(() => bar(`openKind === 'sug'`), 4000); await sleep(400);
ok('after a menu, the suggestions open under the address field as before', await bar(`(d => !d.classList.contains('ctx') && Math.abs(d.getBoundingClientRect().width - $('omni').getBoundingClientRect().width) < 2 && d.getBoundingClientRect().top >= $('omni').getBoundingClientRect().bottom)($('drop'))`)); await bar(`$('addr').blur(), closeDrop(), 1`); await sleep(300);
// (the panel is there a moment before the bar has got the whole window: a scrollbar of that moment stayed in the picture)
const way = JSON.parse(await bar(`(async () => { const o = {}; for (const [k, a] of [['menu', 'menuBtn'], ['shield', 'menuBtn'], ['ext', 'ext'], ['tabs', 'tabSearch']]) { openDrop(k, $(a)); let w = 0; for (let t = performance.now(); performance.now() - t < 250; await new Promise(requestAnimationFrame)) w = Math.max(w, $('drop').offsetWidth - 2 - $('drop').clientWidth); o[k] = w; closeDrop(); await new Promise(y => setTimeout(y, 200)); } return JSON.stringify(o); })()`));
ok('no panel shows a scrollbar while it opens', Object.values(way).every(w => w === 0), JSON.stringify(way));

/* a tab's */
const TAB = ['New tab next to it', '-', 'Reload', 'Duplicate', 'Pin tab', 'Mute site', 'Move to new window', '-', 'Close', 'Close other tabs', 'Close tabs to the right'];
const onTab = async (sel = '.tab.on') => right(tb, '#tabList ' + sel);
while (await tabs() < 4) { await b.go(SITE + '/t' + await tabs()); await sleep(700); }
await bar(`ui.send('tab', 'activate', S.tabs[1].id), 1`); await sleep(500);
m = await onTab(); ok('on a tab', JSON.stringify(m && m.say) === JSON.stringify(TAB), JSON.stringify(m && m.say)); await shot(tb, 'menus-tab-en'); await pick('Pin tab'); ok('"Pin tab" moves it to the start', (await S('tabs'))[0].pinned === true);
await onTab(); await pick('Unpin'); await onTab(); await pick('Mute site'); ok('"Unpin tab" and "Mute site"', (await S('tabs')).every(t => !t.pinned) && (await S('tabs'))[0].muted === true);
n = await tabs(); await onTab(); await pick('Duplicate'); await sleep(700); ok('"Duplicate"', await tabs() === n + 1);
await bar(`ui.send('tab', 'activate', S.tabs[1].id), 1`); await sleep(400); await onTab(); await pick('to the right'); await sleep(700); ok('"Close tabs to the right"', await tabs() === 2, `${await tabs()} left`);
await onTab(); await pick('other tabs'); await sleep(700); m = await onTab(); ok('"Close other tabs"; then what needs others is off', await tabs() === 1 && m && ['Move to new window (off)', 'Close other tabs (off)', 'Close tabs to the right (off)'].every(s => m.say.includes(s)), JSON.stringify(m && m.say));
await press(tb, 'Escape'); ok('Escape closes a tab\'s menu', !(await menu())); await onTab(); await mouse(tb, 4, 80); await sleep(200); ok('and so does a press on the bar beside its buttons', !(await menu())); await lang('ar'); m = await onTab(); await shot(tb, 'menus-tab-ar'); ok('ar: on a tab', m && m.say.includes('إغلاق التبويبات على اليسار (off)') && !m.cut, JSON.stringify(m && m.say)); await press(tb, 'Escape'); await lang('en');

/* questions */
const click = async (c, sel) => { await mouse(c, ...(await middle(c, sel))); await sleep(500); };
c.close(); c = await open('/asks'); await click(c, '#prog'); let q = await poll(() => asked(), 5000, 80); await shot(tb, 'menus-question-en');
ok('a link that belongs to a program asks first, and starts on "Cancel"', q && q.title === 'Open tztnothing?' && q.box && q.seen && q.on === 'Cancel', JSON.stringify(q)); await press(tb, 'Escape'); await sleep(300);
n = await tabs(); await click(c, '#prog'); await poll(() => asked(), 5000, 80); await tb.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: 2, key: 't', code: 'KeyT', windowsVirtualKeyCode: 84, nativeVirtualKeyCode: 84 }); await sleep(400); ok('Ctrl+T waits for the answer', await tabs() === n && !!(await asked())); await press(tb, 'Escape'); await sleep(300);
ok('Escape is a no, and the page has the keyboard again', !(await asked()) && await c.ev(`document.hasFocus()`));
await click(c, '#prog'); await poll(() => asked(), 5000, 80); await click(tb, '.ask input'); await click(tb, '.ask .main'); await sleep(1500);
const kept = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).extProto || []; } catch (e) { return []; } };
ok('"Always allow" is remembered', await poll(() => kept().some(k => k.endsWith('|tztnothing')), 5000), JSON.stringify(kept()));
/* a page of 3zT, once `ready` is true in it (10 s at most). Once, on a fresh machine, the history page took seconds, and why is
   not known: one that is late is a warning on the run's page, with where the time went, so that it is seen when it comes again */
const own = async (name, ready) => {
  const asking = Date.now(); await b.go('3zt://' + name, false); await sleep(1200); const p = await poll(() => shown(name + '.html'), 10000, 100), works = p && await poll(() => p.ev(ready), 10000, 100), took = Date.now() - asking;
  if (!works) { ok(`3zt://${name} opens`, false, p ? 'it is there, and was not ready in 10 seconds' : 'not in 10 seconds'); await b.stop(); process.exit(report('menus')); }
  if (took > 2500) console.log(`::warning::3zt://${name} took ${took} ms; in the page: ${await p.ev(`(e => JSON.stringify([e.responseStart, e.responseEnd, e.domInteractive, e.loadEventEnd].map(Math.round)) + ' of ' + Math.round(performance.now()))(performance.getEntriesByType('navigation')[0])`)}`);
  await sleep(300); return p;
};
const ROWS = `document.querySelectorAll('#list .it').length`; let h = await own('history', ROWS); const rows = () => h.ev(ROWS), before = await rows();
await h.ev(`document.getElementById('clear').click(), 1`); q = await poll(() => asked(h), 4000, 80); await shot(h, 'menus-question-page');
ok('clearing the history asks in the page, and starts on "Cancel"', q && q.title === 'Clear all history?' && q.on === 'Cancel', JSON.stringify(q)); await press(h, 'Enter'); await sleep(500); ok('so Enter clears nothing', !(await asked(h)) && before > 0 && await rows() === before, `${before} rows`);
await h.ev(`document.getElementById('clear').click(), 1`); await poll(() => asked(h), 4000, 80); await click(h, '.ask .risky'); await sleep(900); ok('"Clear" clears it', await rows() === 0, `${await rows()} rows`); h.close();
h = await own('settings', `document.readyState === 'complete' && !!window.tzt`); h.ev(`tzt.act('clearData'), 1`); q = await poll(() => asked(), 5000, 80);
ok('clearing everything asks over the window, and starts on "Cancel"', q && /cookies/.test(q.title) && q.on === 'Cancel', JSON.stringify(q)); await press(tb, 'Escape'); await sleep(300); ok('and goes away', !(await asked()) && await bar(`openKind`) == null); h.close();

/* a page that did not open */
const late = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>late</title><h1>here at last</h1>'); }); await new Promise(done => late.listen(0, '127.0.0.1', done));
const at = `http://127.0.0.1:${late.address().port}/late`; await new Promise(done => late.close(done)); await open('/before');
await b.go(at, false); const fails = async () => poll(async () => { const x = await shown('chrome-error:') || await shown(at); if (x && await x.ev(`!!document.querySelector('main button')`)) return x; if (x) x.close(); }, 9000, 200); h = await fails();
const said = h && JSON.parse(await h.ev(`JSON.stringify([...document.querySelector('main').children].map(e => e.textContent))`)); ok('a page that did not open says so', said && said[0] === 'The site did not answer' && said[2] === at && said[3] === 'Try again' && said[4] === 'ERR_CONNECTION_REFUSED', JSON.stringify(said));
ok('the address stays that of the page, and "Back" works', (await S('url')) === at && await S('canGoBack'), await S('url')); await shot(h, 'menus-failed'); await click(h, 'main button'); h.close(); h = await fails(); ok('trying again while it is still away says so again', !!h);
await new Promise(done => late.listen(+new URL(at).port, '127.0.0.1', done)); await click(h, 'main button'); h.close(); h = await poll(async () => { const x = await shown(at); if (x && await x.ev(`document.title`) === 'late') return x; if (x) x.close(); }, 9000, 200);
ok('and when it is there again, it opens', !!h); await bar(`ui.send('tab', 'back'), 1`); await sleep(900); ok('one step back is the page before it', (await S('url')) === SITE + '/before' && (await S('tabs')).some(t => t.title === '/before'), await S('url')); if (h) h.close();
// what the history calls a page stays, also when the page does not open any more
await b.go(at, false); await poll(async () => (await S('tabs')).some(t => t.title === 'late'), 8000); late.closeAllConnections(); await new Promise(done => late.close(done)); await bar(`ui.send('tab', 'reload', S.activeId), 1`); h = await fails(); await sleep(4500);   // (a name is written 3 s after it changed)
const names = fs.readFileSync(path.join(dir, 'history.ndjson'), 'utf8').split('\n').filter(l => l.includes(at)).map(l => JSON.parse(l).title); ok('the tab says that it did not open, the history keeps the name of the page', !!h && (await S('tabs')).some(t => t.title === 'Could not open page') && names.at(-1) === 'late', JSON.stringify([(await S('tabs')).map(t => t.title), names])); if (h) h.close();
const half = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html', 'Content-Length': 90000 }); r.write('<title>half</title><h1>the beginning</h1>' + ' '.repeat(3000)); setTimeout(() => r.destroy(), 1200); }); await new Promise(done => half.listen(0, '127.0.0.1', done));
await b.go(`http://127.0.0.1:${half.address().port}/`, false); await sleep(3500); h = await shown(`http://127.0.0.1:${half.address().port}/`); if (h) { await h.ev(`document.title = 'half, renamed', 1`); await sleep(500); h.close(); }
ok('a page that broke off half way is no page that did not open: its own names go on', !!h && (await S('tabs')).some(t => t.title === 'half, renamed'), JSON.stringify((await S('tabs')).map(t => t.title))); half.close();
await b.go(SITE + '/again', false); await sleep(1200); await b.go(at, false); h = await fails(); if (h) h.close(); await bar(`ui.send('tab', 'back'), 1`); await sleep(1500); ok('back from a page that did not open, the tab has the name of the page again', (await S('tabs')).some(t => t.title === '/again'), JSON.stringify((await S('tabs')).map(t => t.title)));
const file = path.join(dir, 'missing page.html'), there = String(new URL('file://' + (file[0] === '/' ? '' : '/') + file.replaceAll('\\', '/'))), said2 = async () => poll(async () => { const x = await shown('chrome-error:') || await shown('file:'); if (x && await x.ev(`!!document.querySelector('main button')`)) return x; if (x) x.close(); }, 9000, 200);
await b.go(there, false); h = await said2(); fs.writeFileSync(file, '<title>found</title>found'); if (h) { await click(h, 'main button'); h.close(); } ok('a file that was not there: the button opens it when it is', !!h && !!await poll(async () => (await S('tabs')).some(t => t.title === 'found'), 6000), await S('url'));

/* less movement, when Windows is set to it */
h = await own('history', `document.readyState === 'complete'`); await h.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); const time = name => h.ev(`document.body.classList.add('${name}'), (x => (document.body.classList.remove('${name}'), x))(parseFloat(getComputedStyle(document.body).animationDuration))`);
ok('a page of 3zT does not slide in, where less movement is asked for', await h.ev(`getComputedStyle(document.body).animationName`) !== 'none' && await time('x') <= .001, String(await time('x'))); h.close();

/* the bar goes away with a question on it (last: this window has none after it) */
h = await own('settings', `document.readyState === 'complete' && !!window.tzt`); h.ev(`tzt.act('clearData'), 1`); q = await poll(() => asked(), 5000, 80); const pages = async () => (await b.targets()).filter(t => t.type === 'page' && !t.url.includes('ui/toolbar.html')).length, had = await pages(); tb.send('Page.crash').catch(() => {}); await sleep(1500);
await h.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: 2, key: 't', code: 'KeyT', windowsVirtualKeyCode: 84, nativeVirtualKeyCode: 84 }); ok('the bar crashed with a question open: that is a no, and the keyboard works', !!q && !!await poll(async () => await pages() === had + 1, 5000), `${had} pages, ${await pages()} after Ctrl+T`);
c.close(); tb.close(); await b.stop(); srv.close(); process.exit(report('menus'));
