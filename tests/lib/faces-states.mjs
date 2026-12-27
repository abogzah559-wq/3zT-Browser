// The interfaces of faces.mjs in their other states: loading, empty, full, off, refused, failed, chosen, held open.
// An entry looks like the ones there. A page of 3zT is given what it would have been told, and draws that itself.
import fs from 'node:fs';
import { sleep, poll, connect } from './browser.mjs';

const src = (name, how) => fs.readFileSync(new URL('../../src/' + name, import.meta.url), how), FILM = () => src('newtab/media/anime.mp4');
const LONG = 'https://a-website-with-a-long-name.example.com/articles/2026/12/how-olive-trees-are-grown-in-dry-summers-and-mild-winters?page=2';
const page = (title, body) => `<!doctype html><html lang="en"><title>${title}</title><link rel="icon" href="data:,"><style>body{font:16px sans-serif;margin:0;padding:40px}body>*{display:block;margin:0 0 12px}</style>${body}</html>`;
/* what the small website of faces.mjs answers with besides its own pages */
export const PAGES = {
  '/things': page('Things to press', `<a id="link" href="/other">a link</a><a id="mail" href="mailto:a@b.example">a mail address</a><p id="words">some words that can be marked and looked for</p><img id="pic" width="90" height="60" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='90' height='60'><rect width='90' height='60' fill='teal'/></svg>">
    <input id="field" value="some text"><video id="film" src="/film" style="width:240px;height:130px;background:#333"></video><audio id="sound" src="/film" controls></audio>`),
  '/film-page': page('A film', '<video src="/film" muted loop autoplay style="width:640px;height:360px"></video>'),
  '/film': (q, r) => { const b = FILM(); r.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': b.length }); r.end(b); },
  '/opens': page('It opens a window', `<button style="width:300px;height:80px" onclick="open('/things', 'small', 'width=520,height=420')">open</button>`),
  '/waits': (q, r) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.write('<!doctype html><title>It takes its time</title><p>the beginning'); },
  '/sign-in': page('Sign in', `<form><input id="user" name="user"><input type="password"></form>`), '/sign-in-ar': page('دخول', `<script>document.documentElement.dir = 'rtl'</script><form><input id="user" name="user"><input type="password"></form>`),
  '/round': (q, r) => { r.writeHead(302, { Location: '/round' }); r.end(); },
  '/secret': (q, r) => { r.writeHead(401, { 'WWW-Authenticate': 'Basic realm="The members of the club"' }); r.end(); },
  '/size-unknown.zip': (q, r) => { r.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="size unknown.zip"' }); const t = setInterval(() => r.write(Buffer.alloc(9e4)), 500); r.on('close', () => clearInterval(t)); },
  '/breaks-off.zip': (q, r) => { r.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': 4e6, 'Accept-Ranges': 'none', 'Content-Disposition': 'attachment; filename="breaks off.zip"' }); r.write(Buffer.alloc(3e5)); setTimeout(() => r.destroy(), 400); },
  '/arabic': `<!doctype html><html lang="ar" dir="rtl"><title>كيف تنزرع أشجار الزيتون</title><link rel="icon" href="data:,"><article><h1>كيف تنزرع أشجار الزيتون</h1><p class="byline">سالم بن ناصر</p>${'<p>أشجار الزيتون تحب الصيف الجاف والشتاء الدافئ، وتنزرع بعيدة عن بعضها عشان توصل الشمس لكل شجرة. تتقلّم مرة في السنة بعد الحصاد، والثمر ينقطف باليد أو ينهزّ من الأغصان وينعصر في نفس اليوم (temperature below 27 °C).</p>'.repeat(6)}
    <h2>الأدوات</h2><ul><li>مقص تقليم</li><li>شبكة تحت الشجرة</li></ul><blockquote>الزيتون يعيش أطول من اللي زرعه.</blockquote><pre>water: 40 l / tree</pre><table><tr><th>الشهر</th><th>الشغل</th></tr><tr><td>أكتوبر</td><td>الحصاد</td></tr></table>${'<p>وبعد الحصاد ترتاح الأرض شهرين، وتنسقى الأشجار الصغيرة مرة كل أسبوع لين يجي المطر.</p>'.repeat(4)}</article></html>`
};

const NOW = Date.now(), DAY = 864e5, PERMS = ['camera', 'microphone', 'geolocation', 'notifications', 'clipboard-read', 'midi', 'window-management', 'idle-detection', 'local-fonts', 'files', 'usb', 'hid', 'serial', 'screen'];
const file = (id, name, more) => ({ id, name, url: `https://files.example.com/${encodeURIComponent(name)}`, added: NOW, total: 48e6, received: 48e6, state: 'completed', exists: true, ...more });
/* a download in each of its states */
const FILES = [file('a', 'a film of the trip.mp4'), file('b', 'report.zip', { state: 'progressing', received: 19e6, speed: 2.4e6 }), file('c', 'paused.iso', { state: 'progressing', paused: true, received: 7e6 }), file('d', 'nobody knows how large.bin', { state: 'progressing', total: 0, received: 7e5, speed: 9e4 }),
  file('e', 'it was moved.pdf', { exists: false, added: NOW - DAY }), file('f', 'it stopped.zip', { state: 'interrupted', received: 12e6, canResume: true, added: NOW - DAY }), file('g', 'no room for it.zip', { state: 'interrupted', torn: true, received: 12e6, canResume: false, added: NOW - 9 * DAY }),
  file('h', 'the proxy does not go on.zip', { state: 'interrupted', error: 'proxy', received: 12e6, added: NOW - 9 * DAY }), file('i', 'it came from a form.csv', { state: 'interrupted', posted: true, page: 'https://example.com/form', received: 2e3, added: NOW - 99 * DAY }), file('j', 'nobody wanted it.zip', { state: 'cancelled', received: 2e6, added: NOW - 400 * DAY })];
const job = (id, state, more) => ({ id, url: 'https://video.example.com/watch?v=' + id, title: 'A film about olive trees and the people who grow them, the second part', kind: 'video', state, pct: 0, ...more });

/* the helpers of faces.mjs */
export const states = ({ SITE, bar, drop, shut, site, only, own, inPage, held, again, known }) => {
  /* what the main process would tell the bar, and the truth again */
  const told = (b, p) => bar(b, `(p => { globalThis.truth ||= Object.fromEntries(Object.keys(p).map(k => [k, S[k]])); pageState(p); drawPermChip(); })(${JSON.stringify(p)}), 1`);
  const truth = b => bar(b, `closeDrop(), hideToast(), globalThis.truth && (pageState(truth), drawPermChip(), truth = null), 1`);
  const inBar = (p, then) => [async b => { await told(b, p); if (then) await bar(b, then + ', 1'); await sleep(500); }, 'toolbar', truth];
  const menuOf = (kind, btn, p, then) => [async b => { await told(b, p); await drop(kind, btn)(b); if (then) { await bar(b, then + ', 1'); await sleep(300); } }, 'toolbar', truth];
  const song = r => [async b => { await bar(b, `songRes = ${JSON.stringify(r)}, 1`); await drop('song', 'songBtn')(b); }, 'toolbar', shut];
  const things = b => site(b, '/things');
  const press = (c, x, y, button = 'left') => Promise.all(['mousePressed', 'mouseReleased'].map(type => c.send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 })));
  const middle = (c, id) => c.val(`(r => [r.x + r.width / 2, r.y + r.height / 2])(document.querySelector('${id}').getBoundingClientRect())`);
  /* the mouse rests on something that has a few words to say (it goes there again when the keyboard went to another window meanwhile: a note is over then) */
  const rest = id => async c => { const there = () => c.val(`!!document.querySelector('.tip:popover-open')`);
    for (let i = 0; !await there(); i++) { if (i > 2) throw new Error('it says nothing; under the mouse: ' + await c.val(`(e => e && (e.id || e.className))(document.elementFromPoint(...${JSON.stringify(await middle(c, id))}))`)); for (const [x, y] of [[3, 3], await middle(c, id)]) { await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(80); } for (let j = 0; j < 15 && !await there(); j++) await sleep(80); if (i) console.log(`      (${id}: the mouse went there ${i + 1} times)`); } await sleep(100); };
  const rightOn = (id, before) => [async b => { if (!(await bar(b, 'S.url')).endsWith('/things')) await things(b); const c = await connect(await b.find(SITE)); if (before) await c.ev(before + ', 1'); await press(c, ...await middle(c, id), 'right'); c.close(); await sleep(600); await known(b); }, 'toolbar', shut, { again }];
  const asks = kinds => [async b => { await bar(b, `askPerm({ id: 0, type: 'ask', host: 'example.com', kinds: ${JSON.stringify(kinds)} }), 1`); await held(b); }, 'toolbar', b => bar(b, `permAnswer('ignore'), 1`)];
  const picks = q => [async b => { await bar(b, `askPerm(${JSON.stringify({ id: 0, host: 'example.com', ...q })}), 1`); await held(b); }, 'toolbar', b => bar(b, `permAnswer('ignore'), 1`)];
  /* a page of 3zT, and what is done in it. (opened anew each time: nothing of the state before is left) */
  const inOurs = (name, code, more = {}) => [async b => { await own(name)(b); await inPage(b, name.split('#')[0] + '.html', code + ', 1'); await sleep(more.wait || 500); }, name.split('#')[0] + '.html', more.hide, more.how];
  const settings = (section, code = '') => inOurs('settings', `open.clear(), ['perms', 'ads', 'sb', 'clean'].forEach(k => open.add(k)), Object.assign(S, { adblock: true, sponsorBlock: true }), ${code || 0}, cur = '${section}', render()`);
  /* the new tab page, with other settings of its own; they are as before afterwards */
  const start = (code, more = {}) => [async b => { if (!await bar(b, 'S.isNewtab')) { await bar(b, `ui.send('tab', 'new'), 1`); await sleep(900); await only(b, 1); } await sleep(900); await inPage(b, 'newtab.html', `globalThis.mine = JSON.stringify(S), ${code}, 1`); await sleep(more.wait || 700); }, 'newtab.html', b => inPage(b, 'newtab.html', `S = JSON.parse(mine), setAI(false), $('q').value = '', $('panel').hidden = true, save(), location.reload(), 1`), more.how];
  /* the downloader's window, and what is at the link */
  const loader = (code, skip = '.tl input') => [async b => { if (!await b.find('media.html', 1)) { await own('downloads')(b); await inPage(b, 'downloads.html', `tzt.mediaWindow(), 1`); await sleep(2500); } await inPage(b, 'media.html', `M = { jobs: [], tools: { ready: true }, folder: 'C:\\\\Users\\\\somebody\\\\Downloads' }, note = '', noteBad = false, cut = { s: 0, e: 0 }, showError(''), setMode('video'), ${code}, draw(), 1`); await sleep(400); }, 'media.html', null,
    { skip, again: c => c.ev(`document.querySelectorAll('.nm').forEach(e => e.classList.add('cut-off')), 1`) }];   // (two handles on one line; names of films)
  const film = (more = {}) => `$('card').hidden = false, $('mempty').hidden = true, told('https://video.example.com/watch?v=1', ${JSON.stringify({ title: 'A film about olive trees and the people who grow them', uploader: 'The olive channel', duration: 754, site: 'youtube', heights: [1080, 720, 480], ...more })})`;
  const loaderAway = async b => { const t = await b.find('media.html', 2); if (t) { const c = await connect(t); await c.ev(`document.getElementById('wClose').click(), 1`); c.close(); await sleep(800); } };
  const failed = (at, where) => [async b => { await b.go(at, false); await sleep(2500); }, where || 'failed'];
  const dialog = b => bar(b, `(d => d && d.close())(document.querySelector('dialog')), 1`);

  return [
    /* the bar */
    ['bar, a page that loads', async b => { await b.go(SITE + '/waits', false); if (!await poll(() => bar(b, 'S.loading'), 5000, 100)) throw new Error('it does not load'); await sleep(400); }, 'toolbar', async b => { await bar(b, `ui.send('tab', 'stop'), 1`); await site(b); }],
    ['bar, all its buttons', ...inBar({ canGoBack: true, canGoForward: true, bookmarked: true, translated: true, media: true, reader: true, readerOn: true, dl: { active: 1, session: 1, progress: .4 }, pinned: ['a', 'b', 'c'].map(id => ({ id, name: 'An extension', icon: '' })), perm: { origin: SITE, site: {}, asked: [], denied: ['camera'] } })],
    ['bar, a download of unknown size', ...inBar({ dl: { active: 1, session: 1, progress: -1 } })],
    ['bar, a download is there', ...inBar({ dl: { active: 0, session: 1, progress: -1 } }, 'dlFresh = true, drawDl()')],
    ['bar, it listens to a song', b => bar(b, `$('songBtn').classList.add('listening'), 1`), 'toolbar', b => bar(b, `$('songBtn').classList.remove('listening'), 1`)],
    ['bar, a large window, its buttons on the other side', async b => { await bar(b, `placeButtons({ ...S.buttons, maximized: true, side: en() ? 'left' : 'right' }), 1`); await sleep(500); }, 'toolbar', b => bar(b, `placeButtons(S.buttons), 1`)],
    ['tabs of every kind', async b => { await only(b, 7); await sleep(600); await bar(b, `[{ pinned: true }, { pinned: true, loading: true }, { audible: true }, { muted: true }, { discarded: true, favicon: '' }, { loading: true }, {}].forEach((p, i) => { Object.assign(S.tabs[i], p); drawTab(S.tabs[i]); }), sizeTabs(), 1`); await sleep(300); }, 'toolbar'],
    ['a tab is dropped here', b => bar(b, `$('tabs').classList.add('dropping'), $('dropMark').hidden = false, $('dropMark').style.left = '200px', 1`), 'toolbar', async b => { await bar(b, `$('tabs').classList.remove('dropping'), $('dropMark').hidden = true, 1`); await only(b, 1); await things(b); }],
    /* menus and lists */
    ['menu, all that can be in it', ...menuOf('menu', 'menuBtn', { asMade: false, closedCount: 1, translated: true, zoom: 125 })],
    ['menu, a page of ours', ...menuOf('menu', 'menuBtn', { asMade: null, closedCount: 0, isWeb: false, isNewtab: true, adblock: false })],
    ['ad blocker, off for this site', ...menuOf('shield', 'menuBtn', { adSiteOff: true, blockedTotal: 1234567 })],
    ['ad blocker, off', ...menuOf('shield', 'menuBtn', { adblock: false })],
    ['ad blocker, a page of ours', ...menuOf('shield', 'menuBtn', { isWeb: false, perm: null })],
    ['permissions of a site', ...menuOf('shield', 'menuBtn', { perm: { origin: SITE, site: Object.fromEntries(PERMS.map((k, i) => [k, i % 3 ? 'allow' : 'block'])), asked: ['camera', 'usb'], denied: [] } }, `permChanged = true, renderMenu('shield'), $('drop').scrollTop = 1e4`)],
    ['permissions of a site, asked each time', ...menuOf('shield', 'menuBtn', { perm: { origin: SITE, site: {}, asked: ['camera', 'geolocation', 'idle-detection'], denied: ['camera'] } })],
    ['downloads list, in every state', async b => {
      await inPage(b, SITE, `for (const n of ['/size-unknown.zip', '/breaks-off.zip', '/file/moved away.zip', '/file/slow and paused.zip', '/file/slow and given up.zip']) { const a = document.createElement('a'); a.href = n; a.download = ''; document.body.append(a); a.click(); } 1`); await sleep(4500);
      const l = JSON.parse(await bar(b, `(async () => JSON.stringify(await ui.invoke('dl:session')))()`)), of = n => l.find(x => x.name.includes(n)) || {}; for (const [n, what] of [['paused', 'pause'], ['given up', 'cancel']]) await bar(b, `ui.send('dl:uiAct', ${JSON.stringify(of(n).id)}, '${what}'), 1`);
      if (of('moved').path) fs.rmSync(of('moved').path, { force: true }); await sleep(800); await drop('dl', 'dlBtn')(b); }, 'toolbar', async b => { await bar(b, `(async () => { for (const x of await ui.invoke('dl:session')) if (x.state === 'progressing') ui.send('dl:uiAct', x.id, 'cancel'); })()`); await shut(b); }],
    ['what is new, no list of it', async b => { await bar(b, `updateInfo = { to: '9.9.9', notes: [] }, 1`); await drop('notes', 'menuBtn')(b); }, 'toolbar', shut],
    ['song, no sound', ...song({ status: 'silent' })], ['song, not found', ...song({ status: 'none' })], ['song, no answer', ...song({ status: 'error' })],
    ['song found, a long name', ...song({ status: 'found', title: 'A Very Long Song About the Sea, the Sky and Everything That Lies Between Them (Live at the Old Theatre, 1998)', artist: 'Some Singer, Another Singer & The Orchestra of the Old Theatre' })],
    ['tab search, nothing found', async b => { await drop('tabs', 'tabSearch')(b); await bar(b, `(i => { i.value = 'zzzz'; i.dispatchEvent(new Event('input')); })($('tsIn')), 1`); await sleep(300); }, 'toolbar', shut],
    ['suggestions, what was looked for before', async b => { await bar(b, `(a => { a.focus(); a.value = ''; showSug(['olive trees', 'كيف تنزرع أشجار الزيتون', 'a long search about the weather of the next days in a city by the sea with many streets'].map(s => ({ v: s, label: s, ico: ICO.clock, past: { search: s } }))); })($('addr')), 1`); await sleep(400); await bar(b, `sugSel = 1, drawSug(), 1`); }, 'toolbar', b => bar(b, `$('addr').blur(), closeDrop(), 1`)],
    ['find in page, not there', async b => { await bar(b, `openFind(), $('findq').value = 'zzzz', $('findq').dispatchEvent(new Event('input')), 1`); await sleep(500); }, 'toolbar', b => bar(b, `$('findq').value = '', closeFind(), 1`)],
    /* right-click menus */
    ['right-click menu of a link', ...rightOn('#link')], ['right-click menu of a mail address', ...rightOn('#mail')], ['right-click menu of a picture', ...rightOn('#pic')], ['right-click menu of a video', ...rightOn('#film')], ['right-click menu of a sound', ...rightOn('#sound')],
    ['right-click menu of marked words', ...rightOn('#words', `getSelection().selectAllChildren(document.getElementById('words'))`)], ['right-click menu of a field', ...rightOn('#field')],
    ['right-click menu of the address', async b => { const c = await b.toolbar(); await press(c, ...await middle(c, '#addr'), 'right'); c.close(); await sleep(500); await known(b); }, 'toolbar', shut, { again }],
    ['pages before this one', async b => { await bar(b, `ui.send('tab', 'pages', { d: -1, x: 200, y: 90 }), 1`); await sleep(500); await known(b); }, 'toolbar', shut, { again: async c => { await again(c); await c.ev(`document.querySelectorAll('#drop .t').forEach(t => t.classList.add('cut-off')), 1`); } }],   // (titles of websites)
    /* offers and notes */
    ['offer to keep a password', async b => { await bar(b, `pwOffer({ id: 0, host: 'a-website-with-a-long-name.example.com', username: 'somebody@example.com' }), clearTimeout(toastT), 1`); await sleep(500); }, 'toolbar', shut],
    ['offer to change a password', async b => { await bar(b, `pwOffer({ id: 0, host: 'example.com', username: '', update: true }), clearTimeout(toastT), 1`); await sleep(500); }, 'toolbar', shut],
    ['a long note', async b => { await bar(b, `toast(L('ما قدرت أقرأ ملف الإعدادات والمفضلة، يمكن برنامج ثاني ماسكها. ما ضاع منها شي: أقفل المتصفح وافتحه مرة ثانية.', 'The settings and bookmarks files could not be read, another program may be using them. Nothing is lost: close the browser and open it again.'), { label: L('تراجع', 'Undo') }).then(() => clearTimeout(noteT)), 1`); await sleep(900); }, 'about:blank', b => bar(b, `hideNote(), 1`)],
    /* questions */
    ...['notifications', 'clipboard-read', 'midi', 'window-management', 'idle-detection', 'local-fonts', 'files'].map(k => [`permission question: ${k}`, ...asks([k])]),
    ['question for all of it', ...asks(['camera', 'microphone', 'geolocation'])],
    ['device question, none there', ...picks({ type: 'device', kind: 'serial', devices: [] })], ['device question, many', ...picks({ type: 'device', kind: 'hid', devices: Array.from({ length: 14 }, (_, i) => ({ id: String(i), name: 'A keyboard with lights ' + (i + 1) })) })],
    ['screen question, one screen', ...picks({ type: 'screen', audio: false, sources: [{ id: 's', screen: true, name: 'Screen 1' }] })],
    ['question: leave the page', async b => { await things(b); const c = await connect(await b.find('/things')); await press(c, ...await middle(c, '#field')); await c.send('Input.insertText', { text: 'x' }); await c.ev(`addEventListener('beforeunload', globalThis.stay = e => e.preventDefault()), 1`); c.close(); await b.go(SITE + '/other', false); if (!await poll(() => bar(b, `!!document.querySelector('dialog')`), 5000, 100)) throw new Error('it did not ask'); await sleep(400); }, 'toolbar', async b => { await dialog(b); await inPage(b, '/things', `removeEventListener('beforeunload', stay), 1`); }],
    ['question: a name and a password', async b => { await b.go(SITE + '/secret', false); if (!await poll(() => bar(b, `!!document.querySelector('dialog .field')`), 5000, 100)) throw new Error('it did not ask'); await sleep(400); }, 'toolbar', async b => { await dialog(b); await sleep(300); await site(b); }],
    ['question: clear everything', async b => { await own('settings')(b); await inPage(b, 'settings.html', `tzt.act('clearData'), 1`); if (!await poll(() => bar(b, `!!document.querySelector('dialog')`), 5000, 100)) throw new Error('it did not ask'); await sleep(400); }, 'toolbar', dialog],
    ['question: an extension', async b => { await bar(b, `openKind = 'ask', expand(true), ask({ icon: 'app.png', site: true, ok: L('إضافة الإضافة', 'Add extension'), cancel: L('إلغاء', 'Cancel'), title: L('إضافة "A blocker of everything that moves"؟', 'Add "A blocker of everything that moves"?'), detail: '${LONG}' }).then(() => { openKind = null; expand(false); }), 1`); await sleep(500); }, 'toolbar', dialog],
    /* the new tab page */
    ['new tab page, where the AI button goes', ...start(`$('aiMore').click()`)],
    ['new tab page, a picture for the AI', ...start(`attach(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="teal"/></svg>'], { type: 'image/svg+xml' })), setAI(true)`)],
    ['new tab page, suggestions', ...start(`$('q').focus(), $('q').value = 'olive', setTimeout(() => { sugSeq++; sugItems = [{ t: 'olive trees', h: 1 }, { t: 'أشجار الزيتون', h: 1 }, { t: 'olive oil and everything that can be cooked with it on a rainy day in a small kitchen', h: 0 }, ...Array.from({ length: 7 }, (_, i) => ({ t: 'olive ' + i, h: 0 }))]; sugSel = 9; renderSug(); document.querySelectorAll('.sg span').forEach(e => e.classList.add('cut-off')); }, 500)`, { wait: 1200, how: { again: c => c.ev(`(async () => { sug.hidden = true; await new Promise(r => setTimeout(r, 60)); sug.hidden = false; })()`) } })],   // (as long as it gets, the last one chosen)
    ['new tab page, names under the shortcuts', ...start(`S.names = true, apply()`)],
    ['new tab page, a folder', ...start(`[...document.querySelectorAll('.tile')].find(t => !t.url).click(), S.names = true, apply()`)],
    ['new tab page, only the clock', ...start(`S.src = 'off', S.searchOn = S.dateOn = false, apply()`)],
    ['new tab page, its settings to the end', ...start(`$('gear').click(), $('scOld').hidden = false, buildList(), $('panel').scrollTop = 1e4`)],
    ['new tab page, shortcuts that were hidden', ...start(`S.hidden = [norm(document.querySelector('.tile[href^=http]').url)], loadTiles(), $('gear').click(), setTimeout(() => { $('panel').scrollTop = 1e4; }, 400)`)],
    /* 3zT's pages */
    ['settings: speed', ...settings('perf', `Object.assign(S, { perfMode: 'fast', perfActive: 'normal', hwAccel: false, hwAccelActive: true })`)],
    ['settings: ads and privacy', ...settings('privacy', `Object.assign(S, { adAllow: ['example.com', 'a-website-with-a-long-name.example.com'], perms: [{ origin: 'https://a-website-with-a-long-name.example.com', kinds: ${JSON.stringify(Object.fromEntries(PERMS.map((k, i) => [k, i % 2 ? 'allow' : 'block'])))} }] })`)],
    ['settings: ads and privacy, nothing kept', ...settings('privacy', `Object.assign(S, { adAllow: [], perms: [] })`)],
    ['settings: YouTube', ...settings('youtube')], ['settings: YouTube, the blocker is off', ...settings('youtube', `Object.assign(S, { adblock: false, sponsorBlock: false })`)],
    ['settings: extensions', ...settings('ext', `S.extensions.push({ id: 'x', name: 'An extension with a very long name that nobody can read to its end in a small window', version: '1.0', options: 'x' })`)],
    ['settings: downloads', ...settings('downloads')], ['settings: from Chrome', ...settings('import')],
    ['settings: about', ...settings('about')], ['settings: about, an update is ready', ...settings('about', `upd = { state: 'ready', text: L('نزل التحديث 9.9.9 وجاهز. أعد التشغيل وتثبّت في ثواني، وتبويباتك ترجع.', 'Update 9.9.9 is downloaded and checked. Restart to install it; your tabs come back.') }`)],
    ['settings: remove an extension?', ...inOurs('settings', `cur = 'ext', S.extensions = [{ id: 'x', name: 'A blocker of everything that moves', version: '1.0' }], render(), document.querySelector('[data-act=extRemove]').click()`)],
    ['history, nothing found', ...inOurs('history', `$('q').value = 'zzzz', load()`)],
    ['downloads, in every state', ...inOurs('downloads', `D = { ask: true, folder: 'C:\\\\Users\\\\somebody\\\\Downloads', items: ${JSON.stringify(FILES)} }, draw()`)],
    ['downloads, none yet', ...inOurs('downloads', `D = { ask: false, folder: 'C:\\\\Users\\\\somebody\\\\Downloads', items: [] }, draw()`)],
    ['downloads, a part of a film', ...inOurs('downloads', `openTrim({ file: decodeURI(new URL('media/anime.mp4', location.href).pathname.replace(/^\\/(?=[a-z]:)/i, '')), listId: 'a' })`, { wait: 1500, how: { skip: '.tl input' } })],
    ['downloads, a part of a film that cannot be shown', ...inOurs('downloads', `openTrim({ file: '/nothing/here.mkv', listId: 'a' })`, { wait: 1200, how: { skip: '.tl input' } })],
    ['task manager, tabs that sleep', async b => { await only(b, 4); await sleep(800); await own('tasks')(b); await inPage(b, 'tasks.html', `document.querySelector('[data-sleep]').click(), 1`); await sleep(1800); }, 'tasks.html', b => only(b, 1)],
    ['passwords', ...inOurs('passwords', `data = { encrypted: true, never: ['example.com', 'a-website-with-a-long-name.example.com'], entries: [['example.com', 'somebody@example.com'], ['a-website-with-a-long-name.example.com', 'a-very-long-name-of-somebody@a-website-with-a-long-name.example.com'], ['shop.example.com', '']].map(([host, username], i) => ({ id: String(i), host, username, origin: 'https://' + host })) }, shown.set('0', 'not a real one'), note(), draw(), $('result').hidden = false, $('result').className = 'card banner ok', $('result').textContent = 'x'`)],
    ['passwords, nothing can be kept', ...inOurs('passwords', `data = { encrypted: false, never: [], entries: [] }, note(), draw()`)], ['passwords, the file is held', ...inOurs('passwords', `data = { encrypted: true, held: true, never: [], entries: [] }, note(), draw()`)],
    ['reader, an Arabic article', async b => { await site(b, '/arabic'); if (!await poll(async () => !(await bar(b, `$('readerBtn').hidden`)), 8000, 100)) throw new Error('no reader for it'); await bar(b, `ui.send('reader:toggle'), 1`); await sleep(2500);
      const gap = await inPage(b, 'reader.html', `showBar(), (l => l[1] ? Math.max(l[0].left - l[1].right, l[1].left - l[0].right) : 99)([...$('meta').querySelectorAll('span')].map(s => { const r = document.createRange(); r.selectNodeContents(s); return r.getBoundingClientRect(); }))`); if (gap < 20) throw new Error('the dot does not stand between the writer and the minutes'); }, 'reader.html', null, { again: c => c.ev('showBar(), clearTimeout(barT), 1') }],
    ['reader, its largest letters', b => inPage(b, 'reader.html', `size = 5, width = 'w', applyLook(), showBar(), 1`), 'reader.html', b => inPage(b, 'reader.html', `size = 3, width = 'm', applyLook(), 1`), { again: c => c.ev('showBar(), clearTimeout(barT), 1') }],
    /* a page that did not open: why */
    ['no such site', ...failed('http://nothing.invalid/', 'failed')], ['a site that sends you around', ...failed(SITE + '/round', 'failed')], ['a site that is not secure', ...failed(SITE.replace('http:', 'https:') + '/', 'failed')],
    /* the downloader */
    ['downloader, it looks at the link', ...loader(`$('card').hidden = false, $('mempty').hidden = true, info = { url: 'x', loading: true }, $('card').className = 'card loading', $('ptitle').textContent = $('pby').textContent = 'loading'`, '.meta')],
    ['downloader, a film', ...loader(film())], ['downloader, a part of a film', ...loader(`${film({ duration: 7540 })}, cut = { s: 61.5, e: 3725 }`)],
    ['downloader, the link is of no use', ...loader(film({ error: 'ERROR: [generic] Unable to download webpage: HTTP Error 418: a teapot (caused by <HTTPError 418: a teapot>)' }) + `, $('perrD').open = true`)],
    ['downloader, only sound', ...loader(film({ sound: true }))],
    ['downloader, its jobs', ...loader(`M.jobs = ${JSON.stringify([job('1', 'running', { pct: 42 }), job('4', 'done', { file: 'x' }), job('5', 'error', { error: 'HTTP Error 403' }), job('2', 'running', { stage: 'preparing' }), job('3', 'running', { stage: 'converting', pct: 80 })])}`)],
    ['downloader, one was stopped', ...loader(`M.jobs = ${JSON.stringify([job('6', 'cancelled'), job('7', 'error', { error: 'the disk said no: no space left' })])}, note = L('الصق الرابط أول.', 'Paste a link first.'), noteBad = true`)],
    ['downloader, photos to pick from', ...loader(`M.jobs = ${JSON.stringify([job('8', 'done', { kind: 'images', items: Array.from({ length: 7 }, (_, i) => ({ i, type: i === 5 ? 'video' : i === 6 ? 'other' : 'image', name: i === 6 ? 'a.mp3' : 'a.jpg', file: '/nothing/' + i })) })])}, setMode('images')`)],
    ['downloader, close it?', loader(`ask({ risky: true, title: L('فيه تحميل شغال. توقفه وتقفل النافذة؟', 'A download is still running. Stop it and close?'), ok: L('أوقفه وأقفل', 'Stop and close'), cancel: L('إلغاء', 'Cancel') })`)[0], 'media.html', loaderAway],
    /* windows of their own */
    ['picture in picture', async b => { await site(b, '/film-page'); await sleep(1500); const c = await connect(await b.find('/film-page')); for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, modifiers: 1, key: 'p', code: 'KeyP', windowsVirtualKeyCode: 80, nativeVirtualKeyCode: 80 }); c.close(); await sleep(2500); if (await inPage(b, 'ui/pip.html', `inside = true, wake(), clearTimeout(idleT), $('bar').offsetHeight`) < 28) throw new Error('its line of time is too thin to press'); await sleep(400); }, 'ui/pip.html', null, { again: c => c.ev(`st = { ...st, tracks: true }, wake(), clearTimeout(idleT), paint(), 1`) }],
    ['its place in the tab', async b => { if (!await bar(b, `!$('pipNote').hidden`)) throw new Error('no note'); }, 'toolbar', async b => { await bar(b, `$('pipBack').click(), 1`); await sleep(1200); }],
    ['right-click menu of a small window', async b => { await site(b, '/opens'); const c = await connect(await b.find('/opens')); await press(c, 100, 80); c.close(); const s = await connect(await b.find('/things')); await sleep(800); await press(s, ...await middle(s, '#field'), 'right'); s.close(); await sleep(900); }, 'ui/menu.html', async b => { await inPage(b, '/things', `close(), 1`); await sleep(500); }, { again: c => c.ev(`d.style.left = Math.max(8, innerWidth - d.offsetWidth - 8) + 'px', d.style.top = '8px', d.style.maxHeight = innerHeight - 16 + 'px', 1`) }],
    /* what is drawn into a website: the list under a name to sign in with, given made-up names, and in the page itself instead of out of its reach */
    ['saved passwords, on a website', async b => { const ar = await bar(b, `S.lang === 'ar'`); await site(b, ar ? '/sign-in-ar' : '/sign-in'); const look = /:root\{([^}]*)\}/.exec(src('ui/tokens.css', 'utf8'))[1].replace(/\/\*[^*]*\*\/|\n */g, '');
      const list = [['somebody@example.com', 'example.com'], ['', 'accounts.example.com'], ['a-very-long-name-of-somebody@a-website-with-a-long-name.example.com', 'example.com'], ['سالم', 'example.com']].map(([username, host], id) => ({ id, username, host })), code = src('page/passwords.js', 'utf8').replace(/^\/\*[^]*?\*\/\s*/, '').replace(/host\.attachShadow\([^)]*\)/, 'host').replace('shadow.adopted', 'document.adopted');
      await inPage(b, '/sign-in', `document.getElementById('user').focus(), (${code})({ ipcRenderer: { invoke: async () => (${JSON.stringify(list)}), send() {} } }, ${JSON.stringify({ look, en: !ar })}), 1`); await sleep(700); if (!await inPage(b, '/sign-in', `document.querySelectorAll('.i').length === 4`)) throw new Error('no list'); }, '/sign-in', null, { skip: 'form' }],
    /* (the last one: what the profile had is gone) */
    ['extensions, none', async b => { await bar(b, `(async () => { for (const x of await ui.invoke('ext:list')) await ui.invoke('ext:remove', x.id); })()`); await drop('ext', 'ext')(b); }, 'toolbar', shut],
    ['the words of a button', async b => { const c = await b.toolbar(); await rest('#songBtn')(c); c.close(); }, 'toolbar', async b => { const c = await b.toolbar(); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 3, y: 3 }); c.close(); }, { again: rest('#songBtn') }],
    ['the words of a button, in a page', ...(l => [async b => { await l[0](b); const c = await connect(await b.find('settings.html')); await rest('.pflip')(c); c.close(); }, ...l.slice(1), { again: rest('.pflip') }])(settings('privacy', `S.perms = [{ origin: 'https://example.com', kinds: { camera: 'allow' } }]`).slice(0, 3))],
    ['settings: extensions, none', ...settings('ext', `S.extensions = []`)]
  ];
};
