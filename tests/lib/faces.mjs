// Every interface of 3zT, and how to open it: for the pictures of them all and the checks of how they look (tests/faces.mjs).
import http from 'node:http';
import { sleep, poll, launch, connect } from './browser.mjs';
import { makeProfile } from './profiles.mjs';
import { PAGES, states } from './faces-states.mjs';

const ARTICLE = `<article><h1>How olive trees are grown</h1>${'<p>Olive trees like dry summers and mild winters. They are planted far apart, so that every tree gets its light, and are pruned once a year after the harvest. The fruit is picked by hand or shaken from the branches, and pressed on the same day.</p>'.repeat(14)}</article>`;
const FAULTS = `<!doctype html><title>faults</title><style>body{height:100vh;margin:0;direction:ltr;padding:20px;box-sizing:border-box;background:#111;color:#eee;font:16px sans-serif;overflow:hidden}body>*{position:absolute}::selection{background:#048;color:#fff}#wrong-edge::selection{background:none}#wrong-held:active{background:#ddd}:is(button,select):not(#wrong-still):hover{text-decoration:underline}#wrong-unseen,#right-unseen{opacity:0}#right-unseen:focus-visible{opacity:1}button{width:90px;height:32px;padding:0;background:#333;color:#fff;border:0;white-space:nowrap;overflow:visible}div{width:80px;text-align:right;overflow:hidden;white-space:nowrap}</style>
  <div style="top:20px">right</div><button title="right" style="top:20px;left:300px"></button><button id="wrong-still" style="top:60px;left:540px">wrong</button><button id="wrong-nameless" style="top:20px;left:420px"></button><button id="right-unseen" style="top:60px;left:300px">right</button><button id="wrong-unseen" style="top:60px;left:420px">wrong</button><div style="top:50px" class="wrong">these wrong words are longer than their place</div>
  <button style="top:100px">right</button><button id="wrong-out" style="top:100px;left:760px">x</button>
  <button style="top:150px">right</button><button id="wrong-over" style="top:150px;left:100px">wrong</button><button style="top:150px;left:200px">right</button>
  <button style="top:200px">right</button><button id="wrong-small" style="top:200px;left:150px;height:18px">x</button>
  <p style="top:240px">right</p><p id="wrong-pale" style="top:270px;color:#555">wrong</p>
  <input id="right-edge" title="right" style="top:330px;height:32px;padding:0 14px;border:1px solid #777;border-radius:16px;text-overflow:ellipsis"><input id="wrong-edge" title="wrong" style="top:330px;left:300px;height:32px;padding:0 4px;border:1px solid #777;border-radius:16px;text-overflow:ellipsis">
  <select id="right-list" title="right" style="top:380px;width:60px;height:32px;padding:0 24px 0 4px;appearance:none"><option>a</select><select id="wrong-list" title="wrong" style="top:380px;left:300px;height:32px;padding-right:24px"><option>a</select>
  <aside id="panel" style="top:420px;left:20px;width:200px;height:60px;padding:14px;background:#222"><button>right</button></aside><b id="wrong-over-the-panel" style="top:415px;left:150px;width:90px;height:30px;background:#333"></b>
  <p style="top:490px;width:300px;text-align:right">right</p><p id="wrong-aside" style="top:520px;width:300px;direction:ltr">wrong</p><button style="top:555px">right</button><button id="wrong-held" style="top:555px;left:150px">x</button><script>document.documentElement.dir = 'rtl'</script>`;
const srv = http.createServer((q, r) => {
  const p = PAGES[q.url]; if (p) { if (typeof p === 'function') return p(q, r); r.setHeader('Content-Type', 'text/html; charset=utf-8'); return r.end(p); }
  if (q.url.startsWith('/file')) { r.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': 4e6, 'Content-Disposition': `attachment; filename="${q.url.slice(6) || 'file.zip'}"` }); const t = setInterval(() => r.write(Buffer.alloc(q.url.includes('slow') ? 2e4 : 2e6)) || 1, 500); r.on('close', () => clearInterval(t)); return; }
  r.setHeader('Content-Type', 'text/html; charset=utf-8'); if (q.url === '/faults') return r.end(FAULTS); r.end(`<!doctype html><html lang="en"><title>${q.url === '/article' ? 'How olive trees are grown' : 'A website about olive trees and how they are grown'}</title><link rel="icon" href="data:,"><style>body{font:16px sans-serif;margin:120px auto;max-width:700px}</style>${ARTICLE}<a id="link" href="/other">a link</a> <img id="pic" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='90' height='60'><rect width='90' height='60' fill='teal'/></svg>"> <input id="field" value="some text"></html>`);
});
await new Promise(y => srv.listen(0, '127.0.0.1', y));
export const SITE = `http://127.0.0.1:${srv.address().port}`;

/* a browser with a long history, its settings in one language */
export async function open(exe, app, { lang, port = +process.env.TZT_PORT || 9461, dir }) {
  await makeProfile('heavy', { dir, tabs: 1, settings: { lang, dlAsk: false, bounds: { x: 20, y: 20, width: 1366, height: 768 } } });
  const b = launch({ exe, app, profile: dir, port, args: JSON.parse(process.env.E2E_ARGS || '[]'), env: { TZT_E2E: '1' } }); await b.firstPage(); await sleep(3000);
  return b;
}

const bars = async b => (await b.targets()).filter(t => t.type === 'page' && t.url.includes('ui/toolbar.html'));
const bar = async (b, code) => { const c = await b.toolbar(); try { return await c.ev(code, true); } finally { c.close(); } };
const drop = (kind, btn) => async b => { await bar(b, `openKind && closeDrop(), openDrop('${kind}', $('${btn}')), 1`); await sleep(700); if (await bar(b, `$('drop').hidden || openKind`) !== kind) throw new Error('it did not open'); };
const shut = b => bar(b, `closeDrop(), hideToast(), 1`);
const site = async (b, at = '/') => { await b.go(SITE + at, false); await poll(async () => (await bar(b, `S.url`)).startsWith(SITE + at) && !(await bar(b, `S.loading`)), 15000, 200); await sleep(400); };
const only = async (b, n) => { for (let i = 0; i < 60; i++) { const k = await bar(b, `S.tabs.length`); if (k === n) return; if (k < n) await b.go(`${SITE}/tab-${k}`); else await bar(b, `ui.send('tab', 'close', S.tabs.find(t => t.id !== S.activeId).id), 1`); await sleep(120); } };
const own = name => async b => { await b.go('3zt://' + name, false); await sleep(1500); };
const inPage = async (b, match, code) => { const c = await connect(await b.find(match)); try { return await c.ev(code, true); } finally { c.close(); } };

// a question about a permission, until it is answered
const held = async b => { if (!await poll(() => bar(b, `!$('perm').hidden`), 5000, 100)) throw new Error('it did not ask'); await bar(b, `clearTimeout(permT), $('perm').classList.add('hold'), 1`); await sleep(500); };

// the right-click menu that was open (a new size closes it), again, near the edge of the window
const again = c => c.ev(`(m => { closeDrop(); showCtx({ ...m, at: { x: innerWidth - 40, y: innerHeight - 60, width: innerWidth, height: innerHeight } }); })(lastCtx), 1`);
const known = async b => { if (!await bar(b, `!!(globalThis.lastCtx = ctx)`)) throw new Error('it did not open'); };

/* [name, what shows it, where it is ('toolbar' or a piece of the page's address), what puts it away, { again: what to do after a new size, skip: what is not judged }] */
export const FACES = [
  ['bar, a new tab', async b => { await only(b, 1); await sleep(900); }, 'toolbar'],
  ['new tab page', () => sleep(600), 'newtab.html'],
  ['new tab page, its settings', async b => { await inPage(b, 'newtab.html', `document.getElementById('gear').click(), 1`); await sleep(700); }, 'newtab.html', b => inPage(b, 'newtab.html', `document.getElementById('gear').click(), 1`)],
  ['bar, one website', b => site(b), 'toolbar'],
  ...Object.entries({ white: [255, 255, 255], grey: [118, 118, 118], orange: [255, 149, 0], blue: [10, 102, 194] }).map(([name, rgb]) => [`bar over ${name}`, async b => { await bar(b, `tint(${JSON.stringify(rgb)}), 1`); await sleep(500); }, 'toolbar', b => bar(b, `tint(null), 1`)]),
  ['menu', drop('menu', 'menuBtn'), 'toolbar', shut],
  ['right-click menu of a page', async b => { const c = await connect(await b.find(SITE)); for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x: 300, y: 200, button: 'right', clickCount: 1 }); c.close(); await sleep(600); await known(b); }, 'toolbar', shut, { again }],
  ['right-click menu of a tab', async b => { await bar(b, `document.querySelector('.tab.on').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 20 })), 1`); await sleep(600); await known(b); }, 'toolbar', shut, { again }],
  ['question', async b => { await inPage(b, SITE, `location.href = 'tztnothing:hello', 1`); await poll(() => bar(b, `!!document.querySelector('dialog')`), 5000, 100); await sleep(400); }, 'toolbar', b => bar(b, `document.querySelector('dialog').close(), 1`)],
  ['ad blocker', drop('shield', 'menuBtn'), 'toolbar', shut],
  ['extensions', drop('ext', 'ext'), 'toolbar', shut],
  ['suggestions', async b => { await bar(b, `(a => { a.focus(); a.value = 'news'; a.dispatchEvent(new Event('input', { bubbles: true })); })($('addr')), 1`); await sleep(1200); if (await bar(b, `openKind`) !== 'sug') throw new Error('it did not open'); }, 'toolbar', b => bar(b, `$('addr').blur(), closeDrop(), 1`)],
  ['find in page', async b => { await bar(b, `openFind(), $('findq').value = 'olive', $('findq').dispatchEvent(new Event('input')), 1`); await sleep(500); }, 'toolbar', b => bar(b, `$('findq').value = '', closeFind(), 1`)],
  ['downloads list', async b => { await inPage(b, SITE, `for (const n of ['/file/slow report.zip', '/file/pictures from the trip.zip']) { const a = document.createElement('a'); a.href = n; a.download = ''; document.body.append(a); a.click(); } 1`); await sleep(3500); await drop('dl', 'dlBtn')(b); }, 'toolbar', shut],
  ['download note', async b => { await bar(b, `toast(L('تم التنزيل: ', 'Downloaded: ') + 'pictures from the trip.zip', [{ label: L('عرض في المجلد', 'Show in folder') }, { label: L('التنزيلات', 'Downloads') }]).then(() => clearTimeout(noteT)), 1`); await sleep(900); }, 'about:blank', b => bar(b, `hideNote(), 1`)],
  ['note of a deletion', async b => { await bar(b, `toast(L('انحذف', 'Deleted'), { label: L('تراجع', 'Undo') }).then(() => clearTimeout(noteT)), 1`); await sleep(900); }, 'about:blank', b => bar(b, `hideNote(), 1`)],
  ['update note', async b => { await bar(b, `updateInfo = { to: '9.9.9', notes: [] }, offer(L('تم تحديث 3zT إلى 9.9.9', '3zT was updated to 9.9.9'), [{ label: L('التفاصيل', 'Details'), alt: true }], { ok: true, ms: 9000 }), clearTimeout(toastT), 1`); await sleep(500); }, 'toolbar', shut],
  ['what is new', async b => { await bar(b, `updateInfo = { to: '9.9.9', notes: [L('التنزيلات تكمّل من مكانها', 'Downloads go on where they stopped'), L('الصفحات تفتح أسرع', 'Pages open faster')] }, 1`); await drop('notes', 'menuBtn')(b); }, 'toolbar', shut],
  ['song found', async b => { await bar(b, `songRes = { status: 'found', title: 'A Song About the Sea', artist: 'Some Singer' }, 1`); await drop('song', 'songBtn')(b); }, 'toolbar', shut],
  ['permission question', async b => { await inPage(b, SITE, `navigator.geolocation.getCurrentPosition(() => {}, () => {}), 1`); await held(b); }, 'toolbar', b => bar(b, `permAnswer('block'), 1`)],
  ['question for two things', async b => { await bar(b, `askPerm({ id: 0, type: 'ask', host: 'a-long-name-of-a-website.example.com', kinds: ['camera', 'microphone'] }), 1`); await held(b); }, 'toolbar', b => bar(b, `permAnswer('ignore'), 1`)],
  ['permission refused', drop('shield', 'menuBtn'), 'toolbar', shut],
  ['device question', async b => { await bar(b, `askPerm({ id: 0, type: 'device', kind: 'usb', host: 'example.com', devices: [{ id: 'a', name: 'A keyboard with lights' }, { id: 'b', name: 'A small printer' }] }), 1`); await held(b); }, 'toolbar', b => bar(b, `permAnswer('ignore'), 1`)],
  ['screen question', async b => { await bar(b, `askPerm({ id: 0, type: 'screen', host: 'example.com', audio: true, sources: [{ id: 's', screen: true, name: L('الشاشة كاملة', 'Entire screen') }, ...['Notes', 'A very long name of a window that nobody can read to its end', 'Pictures'].map(name => ({ id: name, name }))] }), 1`); await held(b); }, 'toolbar', b => bar(b, `permAnswer('ignore'), 1`)],
  ['10 tabs', async b => { await only(b, 10); await sleep(900); }, 'toolbar'],
  ['tab search', drop('tabs', 'tabSearch'), 'toolbar', shut],
  ['tab card', async b => { if (await bar(b, `S.tabs.length`) < 2) await only(b, 2); const id = await bar(b, `S.activeId`); await bar(b, `ui.send('tabs:strip'), 1`); await sleep(900); await bar(b, `ui.send('tab', 'activate', S.tabs.find(t => t.id !== S.activeId).id), 1`); await sleep(1200); await bar(b, `showPrev(document.querySelector('#tabList .tab[data-id="${id}"]')), 1`); await sleep(900); if (!await bar(b, `pvShown`)) throw new Error('it did not open'); }, 'toolbar', b => bar(b, `hidePrev(), 1`)],
  ['30 tabs', async b => { await only(b, 30); await sleep(1200); }, 'toolbar', b => only(b, 1)],
  ['settings', own('settings'), 'settings.html'],
  ['history', own('history'), 'history.html'],
  ['downloads', own('downloads'), 'downloads.html'],
  ['task manager', own('tasks'), 'tasks.html'],
  ['passwords, none kept', own('passwords'), 'passwords.html'],
  ['reader', async b => { await site(b, '/article'); await poll(async () => !(await bar(b, `$('readerBtn').hidden`)), 8000, 100); await bar(b, `ui.send('reader:toggle'), 1`); await sleep(2500); }, 'reader.html'],
  ['a page that did not open', async b => { await b.go('http://127.0.0.1:9/', false); await sleep(2500); }, 'failed'],
  ['downloader', async b => { await own('downloads')(b); await inPage(b, 'downloads.html', `tzt.mediaWindow(), 1`); await sleep(2500); }, 'media.html', async b => { const t = await b.find('media.html', 2); if (t) { const c = await connect(t); await c.ev(`document.getElementById('wClose').click(), 1`); c.close(); await sleep(800); } }],
  ['private window', async b => { await bar(b, `ui.send('tab', 'incognito'), 1`); await poll(async () => (await bars(b)).length > 1, 9000, 200); await sleep(1500); }, 'toolbar 2', async b => { const t = (await bars(b))[0]; const c = await connect(t); if (await c.ev(`S.private`)) await c.ev(`document.getElementById('wClose').click(), 1`); c.close(); await sleep(800); }],
  ...states({ SITE, bar, drop, shut, site, only, own, inPage, held, again, known })
];

/* the page (or the toolbar) a face is in, connected; null when it is not there */
export async function at(b, where) {
  if (where.startsWith('toolbar')) { const l = await bars(b); for (const t of l) { const c = await connect(t); if (where === 'toolbar' ? !(await c.ev(`S.private`)) : await c.ev(`S.private`)) return c; c.close(); } return null; }
  for (const t of (await b.targets()).filter(t => t.type === 'page' && (where === 'failed' ? /^(chrome-error|https?:\/\/(127\.0\.0\.1:9\/|127\.0\.0\.1:\d+\/(round)?$|nothing\.invalid)|3zt|file:.*failed)/.test(t.url) : t.url.includes(where)))) { const c = await connect(t); if (await c.ev(`document.visibilityState`) === 'visible') return c; c.close(); }
  return null;
}
export const done = () => srv.close();
