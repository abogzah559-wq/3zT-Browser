// The new tab page and the browser's own pages (history, passwords, tasks, downloads) as they are used: the shortcuts and
// their folders, the search box, starting over, a list that is open already, and the keyboard in it.
//   node tests/newtab.mjs <3zT.exe | electron> [app folder]
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { launch, sleep, poll, connect, freshProfile } from './lib/browser.mjs';
import { pull } from './lib/screen.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, app] = process.argv.slice(2);
const srv = http.createServer((q, r) => { if (q.url === '/favicon.ico') { r.writeHead(404); return r.end(); } r.setHeader('Content-Type', 'text/html; charset=utf-8'); r.end(`<title>${q.url.slice(1)}</title>page`); });
await new Promise(done => srv.listen(0, '127.0.0.1', done)); const host = `127.0.0.1:${srv.address().port}`, site = 'http://' + host, now = Date.now(), year = new Date().getFullYear();
// (a website of its own, asked for nothing: who connects to it?)
let came = 0, asked = 0; const far = http.createServer((q, r) => { asked++; r.end(); }).on('connection', () => came++); await new Promise(done => far.listen(0, '127.0.0.1', done));
const link = n => ({ title: n, url: `${site}/${n}` }), marks = { children: [link('first'), link('second'), { title: 'Same', children: [link('in1'), link('in2')] }, { title: 'Same', children: [link('in3')] }, { title: 'Empty', children: [] }, ...Array.from({ length: 60 }, (_, i) => link('s' + i)), { title: 'far', url: `http://127.0.0.1:${far.address().port}/` }] };
const profile = freshProfile({ 'settings.json': { lang: 'en', memorySaverMin: 0, bounds: { x: 20, y: 20, width: 1200, height: 760 }, bookmarksImported: true, favImported: true, ntpImported: true, extImported: true }, 'bookmarks.json': marks });
fs.writeFileSync(path.join(profile, 'history.ndjson'), Array.from({ length: 1400 }, (_, i) => JSON.stringify({ url: `https://site${i % 50}.example/${i}`, title: `Page ${i}`, t: now - (1400 - i) * 3e5 - 864e5 }) + '\n').join(''));
fs.writeFileSync(path.join(profile, 'there.txt'), 'a file');
fs.writeFileSync(path.join(profile, 'downloads.json'), JSON.stringify([['there.txt', 0], ['gone.mp4', 400 * 864e5]].map(([name, ago], i) => ({ id: 'd' + i, name, url: `${site}/${name}`, path: path.join(profile, name), state: 'completed', total: 5000, received: 5000, added: now - ago }))));
const b = launch({ exe, app, port: 9487, args: JSON.parse(process.env.E2E_ARGS || '[]'), profile, env: { TZT_E2E: '1' } });
await b.firstPage(); await sleep(2500); const bar = await b.toolbar(), S = async k => JSON.parse(await bar.ev(`JSON.stringify(S.${k} ?? null)`) || 'null');
const page = async match => poll(async () => { for (const t of (await b.targets()).filter(t => t.type === 'page' && t.url.includes(match))) { const c = await connect(t); if (await c.ev('document.visibilityState') === 'visible') return c; c.close(); } }, 10000, 100);
const key = async (c, k, code, text) => { await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code, text }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code }); };
const turn = async id => { await bar.ev(`ui.send('tab', 'activate', ${id}), 1`); await poll(async () => await S('activeId') === id, 5000, 50); await sleep(600); };
const said = () => poll(async () => { const t = (await b.targets()).find(t => t.type === 'page' && t.url === 'about:blank'); if (!t) return; const c = await connect(t), text = await c.ev(`(e => e && e.innerText.replace(/\\s+/g, ' '))(document.getElementById('note'))`); if (text) return { c, text }; c.close(); }, 3000, 50);
const undo = async () => { const n = await said(); if (!n) return ''; await n.c.ev(`document.querySelector('#note button')?.click(), 1`); n.c.close(); await sleep(700); return n.text; };
const names = async (c, n = 6) => (await c.ev(`[...document.querySelectorAll('#tiles .tile span')].slice(0, ${n}).map(e => e.textContent).join()`)), tile = (i, more = '') => `document.querySelectorAll('#tiles .tile')[${i}]${more}`;
const newTab = async () => { await bar.ev(`ui.send('tab', 'new'), 1`); await sleep(1500); return page('newtab.html'); };

try {
/* ---------- the shortcuts ---------- */
const c = await page('newtab.html'), kept = () => JSON.parse(fs.readFileSync(path.join(profile, 'bookmarks.json'), 'utf8')).children, whole = names(c, 99);
{
  const wheel = async dy => { const [x, y] = JSON.parse(await c.ev(`(r => JSON.stringify([r.x + 300, r.y + r.height / 2]))(document.getElementById('tiles').getBoundingClientRect())`)); await c.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy }); await sleep(500); return c.ev(`Math.round(document.getElementById('tiles').scrollLeft)`); };
  const on = await wheel(200); ok('English: the wheel goes on in the row of shortcuts, and back', on > 100 && await wheel(-200) === 0, String(on));
  await bar.ev(`ui.send('set', 'lang', 'ar'), 1`); await sleep(900); const ar = await wheel(200); ok('  and in Arabic to the other side', ar < -100 && await wheel(-200) === 0, String(ar)); await bar.ev(`ui.send('set', 'lang', 'en'), 1`); await sleep(900);

  // the connection to a shortcut's website is open before the click
  const middle = async () => JSON.parse(await c.ev(`(t => { t.scrollIntoView({ block: 'nearest', inline: 'center' }); const r = t.getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })([...document.querySelectorAll('#tiles .tile')].find(t => t.textContent.includes('far')))`)); await middle(); await sleep(600);
  const [farX, farY] = await middle(), had = [came, asked]; await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: farX, y: farY }); await poll(async () => came > had[0], 3000, 50); await sleep(300); ok('the mouse on a shortcut: its website is connected to before the click, and asked for nothing', came === had[0] + 1 && asked === had[1], `${came - had[0]} connections, ${asked - had[1]} requests`);
  await c.ev(`document.getElementById('tiles').scrollLeft = 0, 1`); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 600, y: 740 }); await sleep(400);

  ok('a folder can be deleted, like a shortcut', await c.ev(`!!${tile(2, `.querySelector('.x')`)}`)); await c.ev(`${tile(2, `.querySelector('.x')?.click()`)}, 1`); const text = (await said())?.text, less = await names(c);
  await undo(); ok('  the note brings it back, in its place and with all that was in it', text === 'Deleted Undo' && less.startsWith('first,second,Same,Empty') && await names(c, 99) === await whole, `${text}: ${less} / ${await names(c)}`);
  await sleep(1500); ok('  also in the file', JSON.stringify(kept()) === JSON.stringify(marks.children), JSON.stringify(kept()).slice(0, 200));
  for (const gap of [40, 200]) {   // (a real double click: the second press comes to what has moved there)
    const mid = async what => JSON.parse(await c.ev(`(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]))(${tile(2, what)}.getBoundingClientRect())`)), over = async ([x, y]) => { await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(200); return [x, y]; };
    const was = await names(c); await over(await mid('')); const [x, y] = await over(await mid(`.querySelector('.x')`));   // (the ✕ is there when the mouse is)
    for (const n of [1, 2]) { for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: n }); if (n === 1) await sleep(gap); } await sleep(700);
    const now = await names(c); ok(`a double click on its ✕ (${gap} ms) deletes one, and it can be taken back`, now.startsWith('first,second,Same,Empty') && await undo() === 'Deleted Undo' && await names(c) === was, `${now} / ${await names(c)}`);
  }
  await c.ev(`${tile(3)}.click(), 1`); await sleep(300); const inside = await names(c); await turn((await S('tabs'))[0].id); await newTab(); await turn((await S('tabs'))[0].id); ok('a folder that is open stays open while you are in another tab', inside === 'Back,in3' && await names(c) === inside, `${inside} / ${await names(c)}`);
  ok('  its way back has no ✕', !await c.ev(`!!${tile(0, `.querySelector('.x')`)}`)); await c.ev(`(t => t.url || t.click())(${tile(0)}), 1`); await sleep(300);
  ok('two folders of one name are two', await c.ev(`${tile(2)}.dataset.key !== ${tile(3)}.dataset.key`));

  const at = async i => JSON.parse(await c.ev(`(r => JSON.stringify([Math.round(screenX + r.x + r.width / 2), Math.round(screenY + r.y + r.height / 2)]))(${tile(i)}.getBoundingClientRect())`)), was = await names(c), [x, y] = await at(0), [mid] = await at(3), x2 = mid + Math.round(await c.ev(`${tile(3)}.offsetWidth`) / 3);   // (well past its middle)
  await c.ev(`window.moved = '', document.addEventListener('dragover', () => { moved = [...document.querySelectorAll('#tiles .tile span')].slice(0, 6).map(e => e.textContent).join(); }), 1`);
  await pull(x, y, x2, y, 'escape'); await sleep(700); ok('Escape while a shortcut is held puts it back', await c.ev('moved') !== was && !!await c.ev('moved') && await names(c) === was, `${await c.ev('moved')} > ${await names(c)}`);
  // (X11 now and then says of one that was let go that nobody took it: there it is tried again)
  for (let i = process.platform === 'win32' ? 1 : 6; i && await names(c) === was; i--) { await pull(x, y, x2, y); await sleep(700); } ok('  and let go it stays where it is', await names(c) !== was && (await names(c)).split(',').indexOf('first') === 3, await names(c));
}
/* ---------- starting over ---------- */
{
  await c.ev(`S.clock = 90, S.mine = [{ title: 'my own', url: '${site}/mine' }], apply(), loadTiles(true), 1`); await sleep(500); const before = await names(c); await c.ev(`document.getElementById('reset').click(), 1`); await sleep(600);
  const empty = await names(c), size = await c.ev('S.clock'); await undo(); ok('"Reset" can be taken back, with the shortcuts of your own', !/my own/.test(empty) && size === 180 && await names(c) === before && await c.ev('S.clock') === 90 && await c.ev(`document.getElementById('clockSize').value`) === '90', `${empty}, ${size}; then ${await names(c)}, ${await c.ev('S.clock')}`);
  ok('the gear has its name in English', await c.ev(`document.getElementById('gear').title`) === 'Customize', await c.ev(`document.getElementById('gear').title`));
  const give = (id, type) => c.ev(`(e => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))], 'one.png', { type: '${type}' })); e.files = d.files; e.dispatchEvent(new Event('change')); })(document.getElementById('${id}')), 1`);
  const other = await (async () => { const c2 = await newTab(); await turn((await S('tabs'))[0].id); return c2; })(), shows = x => x.ev(`document.getElementById('bgi').src`);
  await give('file', 'image/png'); await poll(() => shows(c), 4000, 100); await sleep(500); const second = (await S('tabs')).at(-1).id; await turn(second); await poll(() => shows(other), 4000, 100); const one = await shows(other); await turn((await S('tabs'))[0].id);
  await give('file', 'image/png'); await sleep(900); await turn(second); await sleep(500); const two = await shows(other); ok('another picture comes in every new tab page that is open', !!one && !!two && one !== two, `${one} ${two}`); other.close(); await turn((await S('tabs'))[0].id);
  await c.ev(`S.theme = 'black', apply(), IDBObjectStore.prototype.put = function () { this.transaction.abort(); }, 1`); await give('file', 'image/png'); const n = await said(); n?.c.close(); ok('a picture that could not be kept: the page says so, and stays as it was', /Could not save/.test(n?.text) && await c.ev('S.theme') === 'black', `${n?.text}; ${await c.ev('S.theme')}`);
}
/* ---------- a new tab has the look that was chosen, whatever the computer is busy with ---------- */
// (its own script has run by then; a page is only 'complete' when Google has sent the icon of the shortcut, too)
{
  const look = await c.ev(`S.clock = 123, S.mine = [{ title: 'my own', url: '${site}/mine' }], apply(), S.clock`), busy = Array.from({ length: 2 * os.cpus().length }, () => spawn(process.execPath, ['-e', 'for (;;);'], { stdio: 'ignore' })), known = new Set((await b.targets()).map(t => t.id)); let bad = 0, n = 0; const seen = []; await sleep(300);
  for (const p of busy) try { os.setPriority(p.pid, 19); } catch (e) {}
  for (; n < 80; n++) { await bar.ev(`ui.send('tab', 'new'), 1`); const t = await poll(async () => (await b.targets()).find(t => t.url.includes('newtab.html') && !known.has(t.id)), 10000, 30); known.add(t.id); const p = await connect(t);
    const got = await poll(() => p.ev(`document.readyState !== 'loading' && S.clock + '/' + S.mine.length`).catch(() => null), 8000, 30); if (got !== '123/1') { bad++; seen.push(`${n}: ${got}, kept ${await p.ev(`(localStorage.getItem('ntp') || 'nothing').slice(0, 60)`).catch(e => e.message)}`); } p.close(); const id = await S('activeId'); await bar.ev(`ui.send('tab', 'close', ${id}), 1`); await sleep(100); }
  for (const p of busy) p.kill(); ok('every new tab has the look and the shortcuts of your own, on a busy computer too', look === 123 && !bad, `${bad} of ${n} had not ${seen.join('; ')}`); await turn((await S('tabs'))[0].id);
}
/* ---------- the search box ---------- */
{
  const went = [await c.ev(`tzt.urlOf?.('two words')`)]; for (const text of [host + '/typed', '3zt://settings', host.replace('127.0.0.1', 'localhost') + '/x', `view-source:${site}/typed`]) { const p = await newTab(); await p.ev(`document.getElementById('q').value = ${JSON.stringify(text)}, document.getElementById('search').requestSubmit(), 1`); await sleep(1200); p.close(); went.push(await S('url')); }
  ok('the search box takes an address for one, as the address bar does', went[1] === site + '/typed' && /settings/.test(went[2]) && went[3] === site.replace('127.0.0.1', 'localhost') + '/x' && went[4] === `view-source:${site}/typed` && /google\.com\/search\?q=two(%20|\+)words/.test(went[0]), went.join(' '));
}
/* ---------- the history ---------- */
{
  await b.go('3zt://history'); await sleep(1500); const h = await page('history.html'), id = await S('activeId'), first = () => h.ev(`document.querySelector('.it a').textContent`), was = await first(); await b.go(site + '/newer'); await sleep(1200); await turn(id);
  ok('the history that is open already shows what came since', was !== 'newer' && await poll(async () => await first() === 'newer', 3000, 100), `${was}, ${await first()}`);
  ok('  all of it is in the page, for a search in it', await poll(async () => await h.ev(`document.querySelectorAll('.it').length`) >= 1400, 5000, 100), String(await h.ev(`document.querySelectorAll('.it').length`)));
  await h.ev(`scrollTo(0, 3000), document.querySelectorAll('.del')[50].focus({ preventScroll: true }), 1`); const next = await h.ev(`document.querySelectorAll('.del')[51].dataset.url`); await key(h, 'Enter', 13, '\r'); await sleep(900);
  ok('  the keyboard is on the next one after a deletion, and the page where it was', await h.ev(`document.activeElement.dataset.url`) === next && await h.ev('scrollY') > 2900, `${await h.ev(`document.activeElement.dataset.url || document.activeElement.tagName`)}, ${await h.ev('scrollY')}`);
  await h.ev(`scrollTo(0, 0), document.getElementById('q').focus(), window.rows = [], new MutationObserver(l => rows.push(l.reduce((n, m) => n + m.addedNodes.length, 0))).observe(document.getElementById('list'), { childList: true }), 1`);
  for (const t of 'page') { await h.send('Input.insertText', { text: t }); await sleep(50); } await sleep(150); const early = await h.ev(`document.querySelectorAll('.it').length`), drawn = JSON.parse(await h.ev('JSON.stringify(rows)')); await sleep(1500);
  ok('  typing in its search draws the list once, the first rows of it first', drawn.length <= 3 && early > 0 && Math.max(...drawn) < 500 && await h.ev(`document.querySelectorAll('.it').length`) >= 1390, `${drawn.join()} rows; ${await h.ev(`document.querySelectorAll('.it').length`)} at the end`); h.close();
}
/* ---------- the other pages ---------- */
{
  await b.go('3zt://passwords'); await sleep(1200); const p = await page('passwords.html'), id = await S('activeId'); await p.ev(`window.asked = 0, document.getElementById('list').textContent = 'old', 1`); await turn((await S('tabs'))[0].id); await turn(id); ok('the passwords that are open already are asked for again', await poll(async () => await p.ev(`document.getElementById('list').textContent`) !== 'old', 3000, 100)); p.close();
  await b.go(site + '/quiet'); await sleep(800); await b.go('3zt://tasks'); await sleep(2500); const t = await page('tasks.html'); await poll(() => t.ev(`!!document.querySelector('[data-sleep]')`), 8000, 200); const on = await t.ev(`(e => { e.focus(); return e.dataset.sleep; })(document.querySelector('[data-sleep]'))`); await sleep(3300); ok('the keyboard stays on "Sleep" while the task manager counts', !!on && await t.ev('document.activeElement.dataset.sleep') === on, `${on}, ${await t.ev('document.activeElement.dataset.sleep || document.activeElement.tagName')}`); t.close();
  await b.go('3zt://downloads'); await sleep(1500); const d = await page('downloads.html'), days = await d.ev(`[...document.querySelectorAll('.day')].map(e => e.textContent).join(' | ')`), of = i => d.ev(`(e => e.querySelector('.st').className + ' ' + e.querySelector('.st').textContent + ' ' + [...e.querySelectorAll('[data-c]')].map(b => b.dataset.c).join())(document.querySelectorAll('.it')[${i}])`);
  ok('a download of another year has it', new RegExp(`Today \\| .*(${year - 1}|${year - 2})$`).test(days), days); ok('a file that is gone: it says so, and nothing offers to show it', /File moved or deleted/.test(await of(1)) && !/\bok\b|show|trim/.test(await of(1)) && /\bok\b.*show/.test(await of(0)), `${await of(0)} / ${await of(1)}`); d.close();
}
} catch (e) { ok('the test went to its end', false, e.stack); }
await b.quit(); srv.close(); process.exit(report('newtab'));
