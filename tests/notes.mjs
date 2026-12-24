// Deleting a shortcut, and the small notes at the bottom of the window.
//   A shortcut's ✕ deletes its bookmark for good, wherever it is kept; the star goes out everywhere; "Undo" puts it back
//   in its place. Another part of the page (#…) is another bookmark. What an older version had only hidden is deleted by
//   nobody but the person.
//   A note stays for three seconds, covers nothing but its own place, and a press anywhere else takes it away and still
//   does what it was meant for. (The mouse is the real one, the pictures are of the whole screen;
//   two kinds of press are known from Windows' own messages, and judged there alone.)
//   node tests/notes.mjs <3zT.exe | electron> [app folder]      NOTES_ONLY gone,alone,kept,notes
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { sleep, poll, freshProfile, launch, connect, OUT } from './lib/browser.mjs';
import { system, picture, opened, light, contrast } from './lib/screen.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, app] = process.argv.slice(2), WIN = process.platform === 'win32', ONLY = (process.env.NOTES_ONLY || 'gone,alone,kept,notes').split(',');
const out = path.join(OUT, 'notes'); fs.mkdirSync(out, { recursive: true });
const srv = http.createServer((q, r) => {
  r.setHeader('Content-Type', 'text/html; charset=utf-8');
  // (a site in a frame of another site: its own process)
  r.end(`<title>${q.url}</title><style>body{margin:0;font:16px sans-serif;background:#123;color:#eee}iframe{position:fixed;left:0;top:200px;width:300px;height:200px;border:0}</style><p>${q.url}</p>${q.url === '/framed' ? `<iframe src="http://localhost:${srv.address().port}/inner"></iframe>` : ''}<script>window.keys = '', window.pressed = 0; addEventListener('keydown', e => { keys += e.key; }); addEventListener('mousedown', () => pressed++);</script>`);
});
await new Promise(done => srv.listen(0, '0.0.0.0', done)); const SITE = `http://127.0.0.1:${srv.address().port}`;
const page = (title, at) => ({ title, url: SITE + at });
const MARKS = { children: [page('One', '/one'), page('Two', '/two'), { title: 'Folder', children: [page('Three', '/three'), page('Two again', '/two/'), { title: 'Deeper', children: [page('Two once more', '/two#part'), page('Four', '/four')] }] }, page('Five', '/five')] };
const profile = {}; let b;
const start = async (files, lang = 'ar', bounds = { x: 0, y: 0, width: 1000, height: 720 }, scale = 1) => {
  const settings = { lang, restoreTabs: false, bookmarksImported: true, favImported: true, ntpImported: true, bounds };
  const go = { exe, app, port: 9479, args: [...JSON.parse(process.env.E2E_ARGS || '[]'), ...(scale === 1 ? [] : [`--force-device-scale-factor=${scale}`])], env: { TZT_E2E: '1' } };
  if (files) profile.dir = freshProfile({ 'settings.json': settings, ...files });
  b = launch({ ...go, profile: profile.dir }); await b.firstPage(); await sleep(3500);
};
const file = () => JSON.parse(fs.readFileSync(path.join(profile.dir, 'bookmarks.json'), 'utf8'));
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
const pages = async match => { const l = []; for (const t of (await b.targets()).filter(t => t.type === 'page' && t.url.includes(match))) l.push(await connect(t)); return l; };
const names = c => c.ev(`[...document.querySelectorAll('#tiles .tile span')].map(e => e.textContent).join()`);
const cross = (c, name) => c.ev(`[...document.querySelectorAll('#tiles .tile')].find(t => t.querySelector('span').textContent === ${JSON.stringify(name)}).querySelector('.x').click(), 1`);
/* the note that is there: its page, connected (what is asked while it is being made gets no answer: it is asked again) */
const note = async () => { const t = (await b.targets()).find(t => t.type === 'page' && t.url === 'about:blank'); if (!t) return null; const c = await connect(t); return await c.val(`document.visibilityState === 'visible' && !!document.getElementById('note')`, 300) === true ? c : (c.close(), null); };
const none = async () => !(await b.targets()).some(t => t.type === 'page' && t.url === 'about:blank');
const press = async (c, sel) => { const [x, y] = JSON.parse(await c.ev(`(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]))(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect())`)); for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
const undo = async () => { const n = await poll(note, 3000, 30); await press(n, '#note button'); n.close(); await sleep(700); };

/* ---------- a shortcut is deleted ---------- */
async function gone() {
  await start({ 'bookmarks.json': MARKS });
  const [c] = await pages('newtab.html'), [tb] = await pages('ui/toolbar.html');
  await tb.ev(`ui.send('tab', 'newWindow'), 1`); const bars = await poll(async () => { const l = await pages('ui/toolbar.html'); return l.length > 1 && l; }, 15000); await sleep(1500);
  let other; for (const t of bars) if ((await t.ev(`S.activeId`)) !== (await tb.ev(`S.activeId`))) other = t;
  const second = (await pages('newtab.html'))[1] || (await pages('newtab.html'))[0];
  await other.ev(`ui.send('tab', 'go', { text: '${SITE}/two', newTab: true }), 1`); const star = t => t.ev(`!!S.bookmarked`), on = await poll(() => star(other), 10000, 100);
  ok('before: the star is lit on the page, and the shortcuts are there', on && await names(c) === 'One,Two,Folder,Five', await names(c));
  await cross(c, 'Two');
  const dark = await poll(async () => !(await star(other)), 2000, 20), n = await poll(note, 2000, 20);
  ok('✕: the star goes out at once in the tab of another window', dark && await other.ev(`!$('star').classList.contains('on')`));
  ok('✕: a note says so and offers it back', n && await n.ev(`document.getElementById('note').innerText.replace(/\\s+/g, ' ')`) === 'انحذف تراجع', String(n && await n.ev(`document.body.innerText`)));
  ok('✕: the shortcut is gone here, and in the new tab page of the other window', await names(c) === 'One,Folder,Five' && !!await poll(async () => { await second.ev(`document.hidden ? document.dispatchEvent(new Event('visibilitychange')) : 1`); return !/Two/.test(await names(second)); }, 3000), `${await names(c)} / ${await names(second)}`);
  await undo(); await sleep(1500);
  ok('Undo: every copy is back in its place, in the file as it was', same(file(), MARKS), JSON.stringify(file()).slice(0, 600));
  ok('Undo: the shortcut is back in its place, and the star is lit', await names(c) === 'One,Two,Folder,Five' && await star(other), await names(c));
  // in a folder: it stays open
  await c.ev(`[...document.querySelectorAll('#tiles .tile')].find(t => t.textContent.includes('Folder')).click(), 1`); await sleep(400); const inside = await names(c); await cross(c, 'Three'); await sleep(900);
  ok('✕ in a folder: the folder stays open', /Three/.test(inside) && /Two again/.test(await names(c)) && !/Three|One/.test(await names(c)), `${inside} -> ${await names(c)}`);
  await poll(none, 5000, 50); await c.ev(`loadTiles(), 1`); await sleep(500); await cross(c, 'Two'); await poll(none, 6000, 50); await sleep(1500);
  const left = { children: [page('One', '/one'), { title: 'Folder', children: [{ title: 'Deeper', children: [page('Two once more', '/two#part'), page('Four', '/four')] }] }, page('Five', '/five')] };
  ok('nothing else has changed', same(file(), left), JSON.stringify(file()));
  // the star in the bar and ✕ are one thing
  await other.ev(`ui.send('tab', 'go', { text: '${SITE}/two', newTab: false }), 1`); await sleep(1500); await other.ev(`$('star').click(), 1`); await sleep(700); await c.ev(`loadTiles(), 1`); await sleep(500);
  ok('the star lit again brings the shortcut back', /,Two$|\/two$/.test(await names(c)), await names(c)); await c.ev(`document.querySelectorAll('#tiles .tile .x')[document.querySelectorAll('#tiles .tile .x').length - 1].click(), 1`); await poll(none, 6000, 50);
  await b.quit(); await start(); const [d] = await pages('newtab.html'), [t2] = await pages('ui/toolbar.html');
  ok('after a restart it is still gone', same(file(), left) && await names(d) === 'One,Folder,Five', await names(d));
  await b.go(SITE + '/two', false); await sleep(1500); ok('and its page has no star', await t2.ev(`S.url.endsWith('/two') && !S.bookmarked`));
  // who else may delete: nobody
  await b.go('3zt://settings', true); const s = await connect(await b.find('settings.html')); await sleep(800);
  ok('another page of ours cannot delete a bookmark', await s.ev(`tzt.removeBookmarks(['${SITE}/one'])`) === 0 && same(file(), left)); await b.quit();
}

/* ---------- that shortcut alone ---------- */
async function alone() {
  const folder = (...l) => ({ title: 'Same', children: l }), many = Array.from({ length: 60 }, (_, i) => page('Old ' + i, '/old' + i));
  const all = { children: [page('Inbox', '/mail#inbox'), page('Work', '/mail#work'), { title: 'Ext', url: 'chrome://extensions/' }, { title: 'Flags', url: 'chrome://flags/' }, folder(page('X', '/x')), folder(page('Y', '/y'), page('Z', '/z')), ...many] };
  await start({ 'bookmarks.json': all }); const [c] = await pages('newtab.html'), [tb] = await pages('ui/toolbar.html'), without = (...l) => ({ children: all.children.filter(x => !l.includes(x.title)) });
  await cross(c, 'Work'); await poll(none, 6000, 50); await sleep(1300); ok('✕ on one part of a page: the other part stays', same(file(), without('Work')), JSON.stringify(file()).slice(0, 300));
  await cross(c, 'Flags'); await poll(none, 6000, 50); await sleep(1300); ok('✕ on one page of the browser: the others stay', same(file(), without('Work', 'Flags')), JSON.stringify(file()).slice(0, 300));
  const lit = async at => { await tb.ev(`ui.send('tab', 'go', { text: '${SITE}${at}', newTab: true }), 1`); await poll(() => tb.ev(`S.url.endsWith('${at}')`), 8000, 50); await sleep(400); return tb.ev(`!!S.bookmarked`); };
  const stars = [await lit('/mail#inbox'), await lit('/mail#work'), await lit('/x'), await lit('/x#part')]; ok('the star is of that part, or of the whole page', same(stars, [true, false, true, true]), stars.join());
  await tb.ev(`ui.send('tab', 'activate', S.tabs[0].id), 1`); await sleep(600);
  await c.ev(`[...document.querySelectorAll('#tiles .tile')].filter(t => t.textContent.includes('Same'))[1].click(), 1`); await sleep(400); const second = await names(c); await cross(c, 'Y'); await sleep(900);
  ok('✕ in the second of two folders of one name: it stays open', /Y,Z/.test(second) && /Z$/.test(await names(c)) && !/X|Y/.test(await names(c)), `${second} -> ${await names(c)}`); await undo(); await sleep(1300);
  // many at once
  await c.ev(`Object.assign(S, { hidden: ${JSON.stringify(many.map(m => m.url))}.map(norm) }), save(), loadTiles(), $('panel').hidden && $('gear').click(), 1`); await sleep(600); await c.ev(`$('scGone').click(), 1`); await sleep(900); const during = c.ev(`S.hidden.length`); await undo(); await sleep(1300);
  ok('sixty deleted for good at once: Undo brings back all sixty', await during === 0 && same(file(), without('Work', 'Flags')) && await c.ev(`S.hidden.length`) === 60, `${file().children.length} ${await c.ev(`S.hidden.length`)}`);
  // Undo when that tab has gone to a website: the next new tab page has it
  await c.ev(`Object.assign(S, { hidden: [], mine: [{ title: 'Mine', url: '${SITE}/mine' }] }), save(), loadTiles(), 1`); await sleep(700); await cross(c, 'Mine'); await poll(note, 3000, 30); await tb.ev(`ui.send('tab', 'go', { text: '${SITE}/away', newTab: false }), 1`); await poll(() => tb.ev(`S.url.endsWith('/away')`), 5000, 30); await undo();
  await tb.ev(`ui.send('tab', 'new'), 1`); await sleep(2000); const l = []; for (const d of await pages('newtab.html')) l.push(await names(d)); ok('Undo after the tab has gone to a website: the shortcut is in the next new tab', l.some(n => /^Mine,/.test(n)), l.map(n => n.slice(0, 40)).join(' | '));
  // a private window's new tab page has lists of its own: what is taken back there stays there
  await tb.ev(`ui.send('tab', 'incognito'), 1`); const pb = await poll(async () => { for (const t of await pages('ui/toolbar.html')) if (await t.ev(`S.private`)) return t; }, 15000); await sleep(2500);
  let pc; for (const d of await pages('newtab.html')) if (!/^Mine,/.test(await names(d))) pc = d; await cross(pc, 'Inbox'); await poll(note, 3000, 30); await pb.ev(`ui.send('tab', 'go', { text: '${SITE}/away', newTab: false }), 1`); await poll(() => pb.ev(`S.url.endsWith('/away')`), 5000, 30); await undo();
  await tb.ev(`ui.send('tab', 'new'), 1`); await sleep(2000); const own = []; for (const d of await pages('newtab.html')) own.push(await names(d)); await sleep(800); ok('Undo in a private window leaves the lists of the others alone', own.length > 1 && own.every(n => /^Mine,Inbox/.test(n)) && same(file(), without('Work', 'Flags')), own.map(n => n.slice(0, 40)).join(' | '));
  await b.quit();
  // the star of a page with copies in folders
  await start({ 'bookmarks.json': MARKS }); const [t] = await pages('ui/toolbar.html'), lit2 = v => poll(async () => await t.ev(`!!S.bookmarked`) === v, 8000, 50); await t.ev(`ui.send('tab', 'go', { text: '${SITE}/two', newTab: true }), 1`); await lit2(true);
  await t.ev(`$('star').click(), 1`); const out = await lit2(false), offers = await poll(note, 3000, 30); await sleep(1300); const none2 = !JSON.stringify(file()).includes('/two"'); await undo(); const on2 = await lit2(true); await sleep(1300);
  ok('the star put out takes every copy, and a note offers them back', out && offers && none2 && on2 && same(file(), MARKS), `${out} ${!!offers} ${none2} ${on2}`);
  await t.ev(`ui.send('tab', 'go', { text: '${SITE}/five', newTab: true }), 1`); await sleep(1500); await t.ev(`$('star').click(), 1`); await lit2(false); await sleep(500); ok('one bookmark: no note, as before', await none());
  await b.quit();
  // two new tab pages in sight, and a colour that is being chosen in one of them
  await start({ 'bookmarks.json': all }); const [bar] = await pages('ui/toolbar.html'); await bar.ev(`ui.send('tab', 'newWindow'), 1`); const two = await poll(async () => { const p = await pages('newtab.html'); return p.length > 1 && p; }, 15000); await sleep(2500);
  for (const p of two) await p.ev(`globalThis.heard = 0, addEventListener('storage', () => heard++), $('panel').hidden && $('gear').click(), 1`);
  await two[0].ev(`new Promise(done => { let n = 0; const t = setInterval(() => { $('accent').value = '#' + (0x101010 + n * 517).toString(16).padStart(6, '0'); $('accent').dispatchEvent(new Event('input', { bubbles: true })); if (++n === 250) { clearInterval(t); done(); } }, 8); })`, true);
  await sleep(1500); const last = '#' + (0x101010 + 249 * 517).toString(16).padStart(6, '0'), got = () => Promise.all(two.map(p => p.ev(`S.accent + ' ' + heard`))), a = await got(); await sleep(1500); const z = await got();
  ok('a colour chosen in one window is the one both have, and then they are quiet', same(a, z) && a.every(s => s.startsWith(last)) && a[0].endsWith(' 0'), `${last}: ${a} -> ${z}`);
  await b.quit();
}

/* ---------- what an older version had hidden ---------- */
async function kept() {
  const TWO = { children: [page('One', '/one'), page('Two', '/two'), { title: 'Folder', children: [page('Three', '/three'), page('Two again', '/two/'), { title: 'Deeper', children: [page('Four', '/four')] }] }, page('Five', '/five'), page('Inbox', '/mail#inbox'), page('Work', '/mail#work'), { title: 'Flags', url: 'edge://flags/' }, { title: 'Set', url: 'edge://settings/' }] };
  await start({ 'bookmarks.json': TWO }); let [c] = await pages('newtab.html');
  const S = o => c.ev(`Object.assign(S, ${JSON.stringify(o)}), save(), loadTiles(), $('panel').hidden && $('gear').click(), 1`), old = () => c.ev(`JSON.stringify([$('scOld').hidden, $('scOld').innerText.replace(/\\s+/g, ' ').trim(), S.hidden.length])`).then(JSON.parse);
  await S({ hidden: [] }); await sleep(600); ok('nothing hidden: no button for it', (await old())[0]);
  const hidden = await c.ev(`JSON.stringify(['${SITE}/two', '${SITE}/five'].map(norm))`).then(JSON.parse); await S({ hidden }); await sleep(600);
  ok('hidden ones stay hidden, with two buttons', await names(c) === 'One,Folder,Inbox,Work,Flags,Set' && same(await old(), [false, 'إرجاع المحذوفة (2) حذفها نهائياً', 2]), `${await names(c)} ${await old()}`);
  await b.quit(); await start(); [c] = await pages('newtab.html');
  ok('and nobody deletes them: every bookmark is in the file after a restart', same(file(), TWO) && await names(c) === 'One,Folder,Inbox,Work,Flags,Set', await names(c));
  await c.ev(`$('gear').click(), 1`); await sleep(400); await c.ev(`$('scGone').click(), 1`); await undo(); await sleep(1300);
  ok('"for good" and Undo: all is as before', same(file(), TWO) && (await old())[2] === 2 && await names(c) === 'One,Folder,Inbox,Work,Flags,Set', `${await old()} ${await names(c)}`);
  await c.ev(`$('scRestore').click(), 1`); await sleep(500); ok('"Restore" shows them again, and the buttons go', await names(c) === 'One,Two,Folder,Five,Inbox,Work,Flags,Set' && (await old())[0], await names(c));
  await S({ hidden }); await sleep(500); await c.ev(`$('scGone').click(), 1`); await poll(note, 3000, 30); await poll(none, 6000, 50); await sleep(1300);
  ok('"for good" deletes them, and nothing else', same(file(), { children: [page('One', '/one'), { title: 'Folder', children: [page('Three', '/three'), { title: 'Deeper', children: [page('Four', '/four')] }] }, ...TWO.children.slice(4)] }) && (await old())[0], JSON.stringify(file()));
  // one ✕ had hidden every part of a page (and every page of another browser): which one was meant is not known, so none of them is deleted
  const parts = await c.ev(`JSON.stringify(['${SITE}/mail', '${SITE}/one', 'edge://flags/'].map(norm))`).then(JSON.parse); await S({ hidden: parts }); await sleep(600); const away = await names(c); await c.ev(`$('scGone').click(), 1`); const said = await (await poll(note, 3000, 30)).ev(`document.body.innerText`); await sleep(1300);
  ok('"for good" where one ✕ had hidden two parts of a page: both are back, the other page is deleted', away === 'Folder' && await names(c) === 'Folder,Inbox,Work,Flags,Set' && /رجع/.test(said) && !JSON.stringify(file()).includes('/one"'), `${away} -> ${await names(c)}: ${said}`);
  await S({ hidden: parts.slice(0, 1) }); await sleep(600); await c.ev(`$('scGone').click(), 1`); await undo(); await sleep(600); ok('and Undo there: as it was', await names(c) === 'Folder,Flags,Set' && (await old())[2] === 1, `${await names(c)} ${await old()}`); await S({ hidden: [] });
  // a shortcut that is this page's own, not a bookmark
  await S({ src: 'top', mine: [{ title: 'Mine', url: SITE + '/mine?of=http://a.b/' }, { title: 'Mine too', url: SITE + '/mine?of=http://a.b' }, { title: 'Mine and the part', url: SITE + '/mine?of=http://a.b/#c' }] }); await sleep(900); await cross(c, 'Mine'); await sleep(500); const less = await names(c); await undo();
  ok('a shortcut of its own: ✕ takes it away, Undo puts it back', /^Mine too,Mine and the part/.test(less) && /^Mine,Mine too,Mine and the part/.test(await names(c)), `${less} -> ${await names(c)}`); await b.quit();
}

/* ---------- the notes ---------- */
const LONG = 'a very long name of a file that somebody has downloaded from a website far away, with a date and a number in it 2026-12-24 (17).zip';
/* X, Y: where the window is   K: the scale of the screen. Places are the window's own, in its own measure */
async function notes(lang, [width, height, X = 0, Y = 0, K = 1]) {
  const px = v => Math.round(v * K), real = (how, x, y) => system(how, px(X + x), px(Y + y));
  await start({ 'bookmarks.json': MARKS }, lang, { x: X, y: Y, width, height }, K); const at = `${lang} ${width}x${height}${K === 1 ? '' : ` at ${K * 100}%`}`, [tb] = await pages('ui/toolbar.html'); let [c] = await pages('newtab.html');
  await c.ev(`Object.assign(S, { theme: 'black', clockOn: false, dateOn: false }), save(), apply(), 1`); await b.go(SITE + '/tab', true); await sleep(1200); await tb.ev(`ui.send('tab', 'activate', S.tabs[0].id), 1`); await sleep(900);
  const mid = async (c, sel) => JSON.parse(await c.ev(`(e => { const r = e.getBoundingClientRect(); return JSON.stringify([Math.round(screenX - ${X} + r.x + r.width / 2), Math.round(screenY - ${Y} + r.y + r.height / 2), Math.round(screenY - ${Y} + r.bottom)]); })(document.querySelector(${JSON.stringify(sel)}))`));
  // timed in the bar itself: from the moment it can be seen until it is taken away
  const timed = show => tb.ev(`(async () => { const tick = () => new Promise(r => setTimeout(r, 4)), old = noteWin; ${show}; while (!noteWin || noteWin === old || noteWin.document.visibilityState !== 'visible') await tick(); const a = performance.now(), w = noteWin; while (noteWin === w) await tick(); return Math.round(performance.now() - a); })()`);
  const KINDS = {
    'of a page': [`0`, () => c.ev(`tzt.note(${JSON.stringify(lang === 'ar' ? 'انتسخ سؤالك، الصقه بـ Ctrl+V' : 'Your question is copied: paste it with Ctrl+V')}), 1`)],
    'of a deletion': [`0`, () => cross(c, 'Five')],
    'of a download': [`toast(L('تم التنزيل: ', 'Downloaded: ') + 'report.zip', [{ label: L('عرض في المجلد', 'Show in folder'), fn() {} }, { label: L('التنزيلات', 'Downloads'), fn() {} }])`],
    'with a long name': [`toast(L('تم التنزيل: ', 'Downloaded: ') + ${JSON.stringify(LONG)}, [{ label: L('عرض في المجلد', 'Show in folder'), fn() {} }])`]
  };
  const top = Math.max((await mid(tb, '#strip'))[2], (await mid(c, '#tiles'))[2]), below = px(Y + top);
  for (const [kind, [show, also]] of Object.entries(KINDS)) {
    real('move', width / 2, height / 2); await sleep(500); const clean = picture(path.join(out, 'before.png'));
    const lasts = timed(show); if (also) await also(); await sleep(900); const p = picture(path.join(out, `${at} ${kind}.png`));
    // (a deletion changes the shortcuts too: the note is looked for below them)
    const box = opened(clean, p, kind === 'of a deletion' ? { t: below + 4 } : {}), ms = await lasts; await sleep(300); const after = opened(clean, picture(path.join(out, 'after.png')), { t: below + 4 });
    ok(`${at}: a note ${kind} is there for three seconds`, ms >= 2900 && ms <= 3200 && !after, `${ms} ms${after ? ', and something is left: ' + JSON.stringify(after) : ''}`);
    const back = box && p.at(box.l + 8, box.t + 6), mean = box ? Math.max(...Array.from({ length: box.w }, (_, x) => contrast(p.at(box.l + x, Math.round((box.t + box.b) / 2)), back))) : 0;
    ok(`${at}: a note ${kind} covers its own place alone, far from the bar, the tabs and the shortcuts`, !!box && box.t > below + px(40) && box.b < px(Y + height) && box.l >= px(X) && box.r < px(X + width) && box.h < px(90) && light(back) < .1 && mean >= 4.5, JSON.stringify([box, below]));
  }
  // a press somewhere else
  const show = async () => { await sleep(300); await tb.ev(`toast('note'), 1`); await poll(note, 2000, 20); await sleep(200); }, soon = async () => { const t = Date.now(); await poll(none, 2500, 15); return Date.now() - t; };
  const away = async (what, x, y) => {
    for (const how of WIN ? ['press', 'touch'] : ['press']) { await show(); real(how, x, y); const ms = await soon(); ok(`${at}: a ${how === 'touch' ? 'finger' : 'press'} ${what} takes the note away at once`, ms < 700, `${ms} ms`); }
  };
  await away('on an empty place', Math.round(width / 2), Math.round(height * .55));
  const y = (await mid(tb, '#bar'))[1], x = await tb.ev(`(() => { for (let x = 24; x < innerWidth - 24; x += 4) if ([0, 8, 16].every(d => { const e = document.elementFromPoint(x + d, ${y}); return !e || e === document.body || e === document.documentElement || e.id === 'strip'; })) return x + 8; return 0; })()`);
  console.log(`${at}: the window is moved at ${x},${y}`); if (WIN && x) await away('beside the bar, where it moves the window', x, y);
  await away('on the bar', ...(await mid(tb, '#addr')).slice(0, 2)); await tb.ev(`$('addr').blur(), 1`);
  // the mouse over it does not make it stay
  { const lasts = timed(`toast('note under the mouse')`); await sleep(400); real('move', width / 2, height - 45); const ms = await lasts; ok(`${at}: the mouse over a note does not make it stay`, ms >= 2900 && ms <= 3200, `${ms} ms`); real('move', width / 2, height / 2); }
  await show(); await tb.ev(`toast('the second'), 1`); await sleep(400); { const l = (await b.targets()).filter(t => t.url === 'about:blank'), n = await note(); ok(`${at}: a new note takes the place of the old one`, l.length === 1 && await n.ev(`document.body.textContent`) === 'the second', `${l.length}`); await poll(none, 5000, 50); }
  await show(); real('press', ...(await mid(c, '#tiles .tile')).slice(0, 2)); { const ms = await soon(), went = await poll(async () => (await tb.ev(`S.url`)).endsWith('/one'), 5000, 50); ok(`${at}: a press on a shortcut opens it, and takes the note away`, went && ms < 1500, `${await tb.ev(`S.url`)}, ${ms} ms`); }
  // on a website: also in a frame of another website, and Escape
  await b.go(SITE + '/framed', false); await sleep(1500); const w = await connect(await b.find('/framed')), f = JSON.parse(await w.ev(`(r => JSON.stringify([screenX - ${X} + r.x + 150, screenY - ${Y} + r.y + 100]))(document.querySelector('iframe').getBoundingClientRect())`));
  if (WIN) await away('in a frame of another website', ...f); await away('on a website', Math.round(width * .7), Math.round(height * .4)); ok(`${at}: and the website got it`, await w.ev(`pressed`) === (WIN ? 2 : 1), String(await w.ev(`pressed`)));
  await show(); for (const type of ['rawKeyDown', 'keyUp']) await w.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 }); { const ms = await soon(); ok(`${at}: Escape takes the note away, and the page hears it`, ms < 700 && await w.ev(`keys`) === 'Escape', `${ms} ms ${await w.ev(`keys`)}`); }
  await show(); for (const type of ['touchStart', 'touchEnd']) await w.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchStart' ? [{ x: 300, y: 120 }] : [] }); { const ms = await soon(); ok(`${at}: so does a finger on the website`, ms < 700, `${ms} ms`); }
  // its button does what it says; the keyboard stays with the page. x, y, wide, high: of the window, on the screen
  const button = async (how, [x, y, wide, high], where = '') => {
    await sleep(300); await tb.ev(`globalThis.did = 0, toast('note', { label: 'Go', fn() { did++; } }), 1`); await poll(note, 2000, 20); await sleep(300);
    const [bx, by, w1, h1] = JSON.parse(await (await note()).ev(`(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2, innerWidth, innerHeight]))(document.querySelector('button').getBoundingClientRect())`));
    system(how, px(x + wide / 2 - w1 / 2 + bx), px(y + high - 22 - h1 + by)); const ms = await soon(); await sleep(200);
    ok(`${at}: its button does what it says (${how}${where})`, await tb.ev(`did`) === 1 && ms < 700, `${await tb.ev(`did`)}, ${ms} ms`); ok(`${at}: the keyboard is with the page again (${how}${where})`, await w.ev(`document.hasFocus()`));
  };
  for (const how of WIN ? ['press', 'touch'] : ['press']) await button(how, [X, Y, width, height]);
  if (WIN && K !== 1) {
    await tb.ev(`ui.send('win', 'max'), 1`); await sleep(1500); const big = JSON.parse(await w.ev(`JSON.stringify([screen.availLeft, screen.availTop, screen.availWidth, screen.availHeight])`)); console.log(`${at}: maximized, ${big}`);
    for (const how of ['press', 'touch']) { await button(how, big, ', maximized'); picture(path.join(out, `${at} maximized.png`)); }
  }
  await b.quit();
}

if (ONLY.includes('gone')) await gone();
if (ONLY.includes('alone')) await alone();
if (ONLY.includes('kept')) await kept();
if (ONLY.includes('notes')) for (const [lang, size] of [['ar', [1000, 720]], ['en', [1000, 720]], ['ar', [700, 520, 200, 100]], ['en', [700, 520, 60, 30, 1.25]]]) await notes(lang, size);
for (const f of ['before.png', 'after.png']) fs.rmSync(path.join(out, f), { force: true });
srv.close(); process.exit(report('notes'));
