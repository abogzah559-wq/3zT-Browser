// What a page asks before it goes on: to be left while something typed on it is not saved, and a name and a password;
// and what it can do to the person: its messages, and links for the mail program.
//   node tests/asks.mjs <3zT source folder with Electron>      ONLY=leave,close,loop,sleep,login,says
import http from 'node:http';
import { website, html, start, click, type, until, asked, sleep, probe } from './lib/drive.mjs';
import { sidesOf } from './lib/sides.mjs';
import { ok, report } from './lib/report.mjs';

const ONLY = (process.env.ONLY || 'leave,close,loop,sleep,login,says').split(','), [side] = sidesOf([process.argv[2]]);
const ASK = '<script>addEventListener("beforeunload", e => e.preventDefault())</script>';
const FORM = `<body style="margin:0"><input id=i style="position:absolute;left:20px;top:20px;width:300px;height:40px"><a href="/next" style="position:absolute;left:300px;top:150px;font-size:30px">link</a><form method=post action="/posted"><input name=a value=b><button style="position:absolute;left:20px;top:250px;width:200px;height:50px">send</button></form>${ASK}`;
const basic = (user, pass, realm) => (q, r) => { if (q.headers.authorization === 'Basic ' + Buffer.from(user + ':' + pass).toString('base64')) return html(r, `<title>inside</title>inside`); r.writeHead(401, { 'WWW-Authenticate': `Basic realm="${realm}"`, 'Content-Type': 'text/html' }); r.end('<title>refused</title>refused'); };
let outs = 0;   // times the bank signed somebody out
const w = await website({
  '/form': (q, r) => html(r, `<title>${q.url.slice(1)}</title>` + FORM), '/frame': (q, r) => html(r, '<title>frame</title><body style="margin:0"><iframe src="/form" style="border:0;width:700px;height:400px"></iframe>'),
  // one that goes somewhere else again and again once it was touched, and one that does it after a while
  '/loop': (q, r) => html(r, `<title>loop</title>${FORM}<script>addEventListener('input', () => setInterval(() => { location.href = '/loop?' + Math.random(); }, 150), { once: true })</script>`),
  '/later': (q, r) => html(r, `<title>later</title>${FORM}<script>addEventListener('input', () => setTimeout(() => { location.href = '/next'; }, 5000), { once: true })</script>`),
  '/plain': (q, r) => html(r, `<title>plain</title>${FORM.replace(ASK, '')}`), '/posted': (q, r) => { let b = ''; q.on('data', d => { b += d; }).on('end', () => html(r, `<title>posted</title>${b}`)); },
  '/fixed': (q, r) => html(r, `<title>fixed</title>${FORM}<script>Object.defineProperty(window, 'alert', { value() {}, writable: false }); Object.defineProperty(window, 'confirm', { get: () => () => true })</script>`),
  '/stuck': (q, r) => html(r, `<title>stuck</title>${FORM}<script>addEventListener('beforeunload', () => { for (;;); })</script>`),
  // one that signs you out when it is left and says goodbye, and one that is at work most of the time
  '/bank': (q, r) => html(r, `<title>bank</title>${FORM.replace(ASK, '')}<script>addEventListener('beforeunload', () => { navigator.sendBeacon('/signed-out'); alert('bye'); })</script>`), '/signed-out': (q, r) => { outs++; r.writeHead(204); r.end(); },
  '/busy': (q, r) => html(r, `<title>${q.url.slice(1)}</title><script>setInterval(() => { const t = Date.now(); while (Date.now() - t < 450); }, 500)</script>`),
  '/router': basic('admin', 'secret', 'router'), '/shop': (q, r) => html(r, `<title>shop</title><img src="http://localhost:${w.port}/router"><img src="/router">`), '/inner': (q, r) => html(r, '<title>inner</title><iframe src="/router"></iframe>'),
  '/says': (q, r) => html(r, '<title>says</title><body style="margin:0"><a href="mailto:a@b.example?subject=hi" style="position:absolute;left:20px;top:20px;font-size:30px">write to us</a>')
});
const typed = async (b, url, at = [60, 40]) => { await b.go(w.base + url); const p = await b.page(url); await until(() => p.ev('document.readyState === "complete"')); await sleep(400); await click(p, ...at); await type(p, 'my work'); return p; };
const text = p => p.ev('(document.getElementById("i") || {}).value || document.body.innerText');

/* ---------- a page goes somewhere else ---------- */
if (ONLY.includes('leave')) {
  const b = await start(side, 'leave'); await b.go(w.base + '/first'); await b.page('/first'); await sleep(500);
  await b.go(w.base + '/form', false); let p = await b.page('/form'); await sleep(500);
  await b.bar.ev(`ui.send('tab', 'reload'), 1`); ok('a page nobody has touched is left without a question', !await b.asks(1200)); await sleep(300);
  await click(p, 60, 40); await type(p, 'my work'); const { hits } = w, from = () => hits.filter(h => !/favicon/.test(h.url)).length; let n = from();
  const ways = { 'a link': () => click(p, 320, 165), 'a sent form': () => click(p, 60, 270), 'a script': () => p.ev(`setTimeout(() => { location.href = '/next'; }, 10), 1`), 'reload of its own': () => p.ev(`setTimeout(() => location.reload(), 10), 1`), 'back of its own': () => p.ev(`setTimeout(() => history.back(), 10), 1`),
    'the reload button': () => b.bar.ev(`ui.send('tab', 'reload'), 1`), 'the back button': () => b.bar.ev(`ui.send('tab', 'back'), 1`), 'a typed address': () => b.go(w.base + '/next', false) };
  for (const [name, go] of Object.entries(ways)) {
    await go(); const q = await b.asks(); await b.answer(false); await sleep(400);
    ok(`left by ${name}: it is asked, and with "Stay" the text is there and nothing was sent`, /Leave this page\?/.test(q) && await text(p) === 'my work' && from() === n && (await b.S('url')).endsWith('/form') && !await b.asks(1), `${q || 'no question'}; ${await text(p)}; ${await b.S('url')}`);
  }
  const back = { 'the back button': ['/first', () => b.bar.ev(`ui.send('tab', 'back'), 1`)], 'back of its own': ['/first', () => p.ev(`setTimeout(() => history.back(), 10), 1`)], 'the reload button': ['/form', () => b.bar.ev(`ui.send('tab', 'reload'), 1`)], 'a typed address': ['/typed', () => b.go(w.base + '/typed', false)], 'a link': ['/next', () => click(p, 320, 165)], 'a sent form': ['/posted', () => click(p, 60, 270)] };
  for (const [name, [to, go]] of Object.entries(back)) {
    if (await text(p) !== 'my work') { await b.go(w.base + '/form', false); await until(async () => (await b.S('url')).endsWith('/form') && !(await b.S('loading'))); await sleep(500); await click(p, 60, 40); await type(p, 'my work'); }
    await go(); await b.asks(); const said = await b.answer(true); await until(async () => (await b.S('url')).endsWith(to) && await text(p) !== 'my work'); await sleep(300); const now = await b.S('url'), there = await text(p);
    ok(`left by ${name}: with "Leave" it goes on as it would have`, said && now.endsWith(to) && there !== 'my work' && (to !== '/posted' || there === 'a=b') && (!/back/.test(name) || await b.S('canGoForward')), `${now}: ${String(there).slice(0, 40)}`);
  }
  await b.stop();
}

/* ---------- a page cannot keep itself open, or in the way of others ---------- */
if (ONLY.includes('loop')) {
  let b = await start(side, 'loop'); const here = async (name = 'loop') => (await b.tabs()).includes(name), gone = name => until(async () => !await here(name), 3000), press = async () => { const at = await b.bar.ev(`(b => { const r = b && b.getBoundingClientRect(); return r && [r.left + r.width / 2, r.top + r.height / 2]; })(document.querySelector('dialog.ask button'))`); if (at) await click(b.bar, ...at); };
  await b.go(w.base + '/other'); await b.page('/other'); await typed(b, '/loop'); await b.asks(); await sleep(1200); await b.tab('loop', 'close'); await sleep(900); if (await here()) await b.tab('loop', 'close');
  ok('a page that keeps going somewhere else: its tab closes with × once more', await gone('loop'), String(await b.tabs()));
  let p = await typed(b, '/loop'); await b.asks(); await sleep(1200); await press(); ok('  and "Leave" can be pressed', await until(async () => await text(p) !== 'my work', 3000), await b.S('url')); await b.tab('loop', 'close'); await gone('loop'); p.close();
  // two pages that ask: a question nobody answered is not in the way of the other one
  await typed(b, '/form?A'); await typed(b, '/form?B'); await b.tab('form?A', 'close'); await b.asks(); await b.tab('form?B', 'activate'); await sleep(700); const none = await b.asks(1);
  await b.tab('form?B', 'close'); const q = await b.asks(1500), at = await until(async () => (await b.S('url')).endsWith('?B'), 1500); for (let i = 0; i < 2; i++) { await b.tab('form?B', 'close'); await sleep(100); } await b.answer(false); await sleep(900);
  ok('a question that stands in another tab does not hold this one up, and × pressed three times asks once', !none && /Leave/.test(q) && at && !await b.asks(400) && await here('form?A') && await here('form?B'), `${none} | ${q} | ${await b.tabs()}`);
  // in a window behind: it waits there, and the window in front keeps the keyboard
  await typed(b, '/later'); await b.bar.ev(`ui.send('tab', 'newWindow'), 1`); await until(async () => (await b.bars()).length === 2, 8000); const two = (await b.bars())[1], front = async () => (await probe('state')).windows.filter(x => x.focused).map(x => x.id).join(); await sleep(1500); const was = await front();
  const asks = await b.asks(8000); await sleep(400); ok('a page in a window behind asks there, and the window in front keeps the keyboard', /Leave/.test(asks) && was !== '' && await front() === was, `${was} > ${await front()}`); await b.win('close', two); await sleep(500); await b.stop();
  // the whole browser
  b = await start(side, 'loop'); await typed(b, '/loop'); await b.asks(); await sleep(1200); for (let i = 0; i < 2 && !b.ended; i++) { await b.win('close').catch(() => {}); await sleep(1100); } ok('  and the browser ends', await until(() => !!b.ended, 15000), b.ended || 'still open'); await b.stop();
}

/* ---------- a tab, a window and the browser are closed ---------- */
if (ONLY.includes('close')) {
  let b = await start(side, 'close', { settings: { restoreTabs: true } }); const p = await typed(b, '/form'), shut = () => b.tab('form', 'close'), here = async () => (await b.tabs()).includes('form');
  await b.go(w.base + '/plain'); const plain = await b.page('/plain'); await sleep(500); await click(plain, 60, 40); await type(plain, 'x');
  await b.tab('plain', 'close'); ok('a tab whose page does not ask closes at once', await until(async () => !(await b.tabs()).includes('plain'), 1500) && !await b.asks(1));
  await b.go(w.base + '/other'); await b.page('/other'); await sleep(300);
  await shut(); const q = await b.asks(); ok('× on a tab with unsaved text: that tab comes to the front and asks', /Leave this page\?/.test(q) && await until(async () => (await b.S('url')).endsWith('/form'), 2000) && await here(), `${q}; ${await b.S('url')}`);
  await b.answer(false); await sleep(400); ok('"Stay": it stays, with its text', await here() && await text(p) === 'my work' && !await b.asks(1));
  await shut(); await b.asks(); await shut(); await sleep(150); const twice = await here(); await sleep(600); await shut(); ok('a double click on × is no answer, pressing it again is', twice && await until(async () => !await here(), 2000) && !await b.asks(1));
  await b.go(w.base + '/stuck'); const s = await b.page('/stuck'); await sleep(500); await click(s, 60, 40); await type(s, 'x'); const t0 = Date.now(); await b.tab('stuck', 'close'); ok('a page that does not answer closes all the same', await until(async () => !(await b.tabs()).includes('stuck'), 4000), `${Date.now() - t0} ms`);
  await typed(b, '/fixed'); await b.tab('fixed', 'close'); ok('one whose messages cannot be replaced asks like any other', /Leave this page\?/.test(await b.asks()) && (await b.tabs()).includes('fixed')); await b.answer(true); await until(async () => !(await b.tabs()).includes('fixed'), 3000);
  await b.go(w.base + '/bank'); const bank = await b.page('/bank'); await sleep(500); await click(bank, 60, 40); await sleep(200); await b.tab('bank', 'close'); await until(async () => !(await b.tabs()).includes('bank'), 3000); await sleep(300);
  ok('a page that is left does what it does then, but shows no message', outs === 1 && !(await b.tabs()).includes('bank') && !(await asked()).some(a => /^message .*bye/.test(a)), `${outs}; ${(await asked()).filter(a => /^message/.test(a))}`);
  for (const n of [1, 2, 3]) { await b.go(w.base + '/busy?' + n); await sleep(500); } const had = (await b.S('tabs')).length; await b.bar.ev(`ui.send('tab', 'close'), ui.send('tab', 'close'), 1`); await sleep(2500);
  ok('closed twice in a row while the page is at work: two tabs go', (await b.S('tabs')).length === had - 2 && (await b.tabs()).includes('busy?1'), `${had} to ${await b.tabs()}`); await b.tab('busy?1', 'close'); await sleep(900);
  const f = await typed(b, '/frame'); await b.tab('frame', 'close'); ok('text in a frame of the page counts too', /Leave/.test(await b.asks())); await b.answer(true); await sleep(400); f.close();
  // two pages that ask, in a window with others
  await typed(b, '/form?1'); await typed(b, '/form?2'); await b.go(w.base + '/other'); await sleep(500);
  await b.win('close'); const one = await b.asks(); await b.answer(true); await sleep(500); const two = await b.asks(); await b.answer(false); await sleep(500);
  ok('the last window: each page that asks is asked about, and one "Stay" keeps them all', /Leave/.test(one) && /Leave/.test(two) && (await b.tabs()).filter(t => /^form\?/.test(t)).length === 2, `${one} | ${two} | ${await b.tabs()}`);
  await b.bar.ev(`ui.send('misc', 'relaunch'), 1`); const again = await b.asks(); await b.answer(false); await sleep(500); ok('"Restart" asks as well', /Leave/.test(again) && !b.ended, again);
  // "Close other tabs": one after the other
  await b.bar.ev(`ui.send('tab', 'menu', { id: S.tabs[0].id, x: 60, y: 30 }), 1`); await until(() => b.bar.ev(`!!document.querySelector('#drop .mi')`), 4000); await b.bar.ev(`[...document.querySelectorAll('#drop .mi')].find(e => /Close other/.test(e.textContent)).click(), 1`); const a1 = await b.asks(); await sleep(300); const u1 = await b.S('url'); await b.answer(false); await sleep(500); const a2 = await b.asks(); await until(async () => await b.S('url') !== u1, 2000); const u2 = await b.S('url'); await b.answer(false); await sleep(400);
  ok('"Close other tabs": the pages that ask are asked about one after the other', /Leave/.test(a1) && /Leave/.test(a2) && u1 !== u2 && (await b.tabs()).filter(t => /^form\?/.test(t)).length === 2 && !await b.asks(300), `${u1} ${u2}; ${await b.tabs()}`);
  // somebody goes to the other one instead of answering, and closes it
  await b.bar.ev(`S.tabs.filter(t => /^form/.test(t.title)).forEach(t => ui.send('tab', 'close', t.id)), 1`); await b.asks(); await sleep(400);
  const kept = await b.S('activeId'), other = (await b.S('tabs')).find(t => /^form/.test(t.title) && t.id !== kept); await b.bar.ev(`ui.send('tab', 'activate', ${other.id}), 1`); await sleep(500); const none = await b.asks(400);
  await b.bar.ev(`ui.send('tab', 'close', ${other.id}), 1`); const its = await b.asks(); await sleep(400); const there = await b.S('activeId') === other.id; await b.answer(false); await sleep(400);
  ok('closed while the one before it is still asked about: it is asked about then', !none && /Leave/.test(its) && there && (await b.S('tabs')).some(t => t.id === kept) && !await b.asks(300), `${none || 'nothing'} | ${its || 'nothing'} | ${await b.tabs()}`);
  await b.win('close'); await b.asks(); await sleep(600); await b.win('close'); await sleep(400); const three = await b.asks(); await sleep(400); b.win('close'); await sleep(200);
  ok('and pressing × again is a yes for each', /Leave/.test(three) && await until(() => !!b.ended, 15000), `${three}; ${b.ended || 'still open'}`); await b.stop();
}

/* ---------- a page nobody looks at ---------- */
if (ONLY.includes('sleep')) {
  const b = await start(side, 'sleep'); const p = await typed(b, '/form'); await b.go(w.base + '/plain'); await b.page('/plain'); await b.go('3zt://tasks'); const tasks = await b.page('tasks.html'); await sleep(800);
  const doze = async name => { await tasks.ev(`tzt.sleepTab(${(await b.S('tabs')).find(t => t.title === name).id})`); await sleep(500); return (await b.S('tabs')).find(t => t.title === name).discarded; };
  ok('a page that would ask is not put to sleep, another is', !await doze('form') && await doze('plain') && await text(p) === 'my work' && !await b.asks(1), JSON.stringify((await b.S('tabs')).map(t => [t.title, t.discarded])));
  await b.stop();
  // the memory saver itself, after three seconds instead of a quarter of an hour (it looks every half a minute)
  const c = await start(side, 'sleep', { settings: { memorySaverMin: 0.05 } }); outs = 0; await c.go(w.base + '/bank'); const bank = await c.page('/bank'); await sleep(500); await click(bank, 60, 40); await sleep(200); await c.go(w.base + '/plain');
  const slept = await until(async () => (await c.S('tabs')).find(t => t.title === 'bank').discarded, 70000); await sleep(500); ok('a page that goes to sleep by itself is not told that it is left', slept && !outs, `${slept ? 'asleep' : 'awake'}, signed out ${outs} times`); await c.stop();
}

/* ---------- a name and a password ---------- */
if (ONLY.includes('login')) {
  const b = await start(side, 'login'), inside = async () => (await b.tabs()).includes('inside');
  await b.go(w.base + '/router'); let q = await b.asks(); ok('a page that wants a name and a password: they are asked for, with its address', /Sign in to 127\.0\.0\.1:\d+/.test(q) && /not encrypted/.test(q) && !/wrong/.test(q), q || 'no question');
  const high = () => b.bar.ev('innerHeight'), at = async s => JSON.parse(await b.bar.ev(`(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]))(document.querySelector('${s}').getBoundingClientRect())`)), was = await high(), then = [];
  for (const s of ['#menuBtn', '#menuBtn', '.tab.on .tt']) { await click(b.bar, ...await at(s)); await sleep(500); then.push(await high()); } ok('  the menu opened and closed, its own tab pressed: the question can still be seen', was > 400 && then.every(h => h === was) && !!await b.asks(1), `${was}: ${then}`);
  await b.answer(true, ['admin', 'no']); await sleep(400); q = await b.asks(); ok('wrong ones: it says so and asks again', /is wrong/.test(q), q);
  await b.answer(true, ['admin', 'secret']); ok('right ones: the page is there', await until(inside)); await b.go(w.base + '/router?2'); await sleep(900); ok('and it is not asked about again', !await b.asks(1) && (await b.tabs()).filter(t => t === 'inside').length === 2);
  const logs = JSON.stringify([b.read('settings.json'), b.read('session.json')]); ok('they are kept nowhere', !/secret|admin/.test(logs)); await b.stop();
  const c = await start(side, 'login'); await c.go(w.base + '/other'); await c.page('/other'); await sleep(300);
  await c.bar.ev(`ui.send('tab', 'go', { text: '${w.base}/inner', newTab: true }), ui.send('tab', 'activate', S.tabs.find(t => /other/.test(t.title)).id), 1`); await sleep(1200); const early = await c.asks(1); await c.tab('inner', 'activate'); q = await c.asks(); ok('a page in the background asks when somebody looks at it', !early && /Sign in to/.test(q), `${early} | ${q}`);
  await c.answer(false); await sleep(600); ok('"Cancel": the page goes on without it', !await c.asks(1) && (await c.tabs()).includes('inner'));
  await c.go(w.base + '/shop'); q = await c.asks(1500); ok('a picture of another website asks nothing, one of its own does', /127\.0\.0\.1/.test(q), q); await c.answer(false); await sleep(500); ok('and only once', !await c.asks(1));
  await c.go(w.base + '/router'); await c.asks(); await c.tab('127.0.0.1', 'close'); ok('a tab that is closed takes its question along', await until(async () => !await c.asks(1), 3000)); await c.stop();
  // a proxy with a name and a password
  const px = http.createServer((q, r) => { if (q.headers['proxy-authorization'] !== 'Basic ' + Buffer.from('me:word').toString('base64')) { r.writeHead(407, { 'Proxy-Authenticate': 'Basic realm="office"' }); return r.end(); } html(r, `<title>through</title>${q.url}`); }).on('connect', (q, s) => s.end('HTTP/1.1 407 No\r\nProxy-Authenticate: Basic realm="office"\r\n\r\n'));
  await new Promise(done => px.listen(0, '127.0.0.1', done)); const d = await start(side, 'proxy', { args: [`--proxy-server=http://127.0.0.1:${px.address().port}`] });
  await d.go('http://shop.example/'); q = await d.asks(5000); await d.answer(true, ['me', 'word']); ok('a proxy asks for its own, once for all that wait for it', /goes through this server/.test(q) && await until(async () => (await d.tabs()).includes('through')) && !await d.asks(300), q || 'no question');
  await d.stop();
  // two pages wait for it, and each is asked about when it is looked at: one answer is enough
  const f = await start(side, 'proxy', { args: [`--proxy-server=http://127.0.0.1:${px.address().port}`] }); await f.go('http://one.example/'); await sleep(900); await f.go('http://two.example/'); await sleep(900); q = await f.asks(); await f.tab('one.example', 'activate'); const first = await f.asks(); await f.answer(true, ['me', 'word']);
  ok('two pages that wait for the same: each asks when it is in front, and one answer is enough', /goes through/.test(q) && /goes through/.test(first) && await until(async () => (await f.tabs()).filter(t => t === 'through').length === 2) && !await f.asks(300), `${await f.tabs()}`); await f.stop(); px.closeAllConnections(); px.close();
}

/* ---------- messages, and links for the mail program ---------- */
if (ONLY.includes('says')) {
  const b = await start(side, 'says'); await b.go(w.base + '/says'); const p = await b.page('/says'); await sleep(600); const n = async () => (await asked()).filter(a => /^external mailto:/.test(a)).length;
  await p.ev(`setTimeout(() => { for (let i = 0; i < 4; i++) location.href = 'mailto:x' + i + '@b.example'; }, 10), 1`); let q = await b.asks(1500); ok('a mail link the page opens by itself is asked about', await n() === 0 && /wants to open/.test(q), `${await n()} opened; ${q}`); await b.answer(false); await sleep(300);
  await click(p, 60, 40); await until(async () => await n() > 0, 2000); ok('one that is pressed opens the mail program', await n() === 1 && !await b.asks(300), `${await n()} opened`);
  const boxes = async () => (await asked()).filter(a => /^message /.test(a)); await p.ev(`setTimeout(() => { for (let i = 0; i < 20; i++) alert('no ' + i); window.over = 1; }, 10), 1`); await until(() => p.ev('window.over'), 10000); const seen = await boxes();
  ok('messages one after the other: the second one can end the rest', seen.length === 2 && /Show no more messages from this page$/.test(seen[1]) && await p.ev('window.over') === 1, `${seen.length} shown; ${seen[1]}`);
  await b.stop();
}
w.close(); process.exit(report('What a page asks'));
