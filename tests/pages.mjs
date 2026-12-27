// What 3zT does beside a website's page: text you are typing keeps its tab awake, the reader view, translation, what a
// page can read back from a drawing, the eye button of TikTok, a video in the small window.
//   node tests/pages.mjs <3zT.exe | electron> [app folder]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sleep, poll, freshProfile, launch, connect } from './lib/browser.mjs';
import { ok, report } from './lib/report.mjs';
import { TT_PAGE, TT_ONE } from './lib/tiktok-page.mjs';

const [exe, app] = process.argv.slice(2), LIB = path.join(path.dirname(fileURLToPath(import.meta.url)), 'lib'), SRC = path.join(app || path.join(path.dirname(exe), 'resources', 'app'), 'src');
const box = '<div id="e" contenteditable style="min-height:80px;border:1px solid"></div>', LONG = 'A long paragraph of an article, with commas, and with many words in it. '.repeat(8);
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="green"/></svg>';
const article = `<article><h1>An article</h1><p>${LONG}</p><img alt="commas" src="/i/w_848,c_limit/a.svg" srcset="/i/w_424,c_limit/a.svg 424w, /i/w_848,c_limit/a.svg 848w" width=640 height=360><p>${LONG}</p>
  <img alt="tight" src="/i/a.svg" srcset="/i/a.svg 1x,/i/b.svg 2x" width=640 height=360><p>${LONG}</p><img alt="plain" src="/i/a.svg" width=640 height=360><p>${LONG}</p><p>${LONG}</p></article>`;
/* pages with a box to type in: ed() is the box, then() what happens after typing */
const TYPED = {
  plain: `${box}<script>ed = () => e</script>`,
  component: `<my-box></my-box><script>const r = document.querySelector('my-box').attachShadow({ mode: 'open' }); r.innerHTML = '${box}'; ed = () => r.firstChild</script>`,
  frame: `<iframe id=f src="/box" width=600 height=200></iframe><script>ed = () => f.contentDocument.getElementById('e')</script>`,
  'frame of another site': `<iframe id=f width=600 height=200></iframe><script>f.src = 'http://localhost:' + location.port + '/box'</script>`,
  'frame an editor writes': `<iframe id=f width=600 height=200></iframe><script>const d = f.contentDocument; d.open(); d.write('<body contenteditable></body>'); d.close(); ed = () => d.body</script>`,
  'frame with its page in it': `<iframe id=f srcdoc="<body contenteditable></body>" width=600 height=200></iframe><script>ed = () => f.contentDocument.body</script>`,
  'page with a download': `${box}<a id=a href="/file.zip">x</a><script>ed = () => e; then = () => a.click()</script>`,
  'camera and a download': `<a id=a href="/file.zip">x</a><script>const film = navigator.mediaDevices.getUserMedia({ video: true }); ed = () => a; then = () => film.then(() => a.click())</script>`,
  'page with a search': `${box}<form id=s onsubmit="return false"><input name=q></form><script>ed = () => e; then = () => s.requestSubmit()</script>`
};
const DONE = {
  empty: `${box}<script>ed = () => e</script>`,
  cleared: `<textarea id=e></textarea><script>ed = () => e; then = () => { e.select(); document.execCommand('delete'); }</script>`,
  sent: `<form id=s onsubmit="return false"><textarea id=e></textarea></form><script>ed = () => e; then = () => s.requestSubmit()</script>`,
  'frame that is gone': `<iframe id=f src="/box" width=600 height=200></iframe><script>ed = () => f.contentDocument.getElementById('e'); then = () => f.remove()</script>`,
  'frame that went on': `<iframe id=f src="/box" width=600 height=200></iframe><script>ed = () => f.contentDocument.getElementById('e'); then = () => { f.src = '/next'; }</script>`,
  'frame an editor took away': `<iframe id=f width=600 height=200></iframe><script>const d = f.contentDocument; d.open(); d.write('<body contenteditable></body>'); d.close(); ed = () => d.body; then = () => f.remove()</script>`,
  'chat with a button': `${box}<button id=a onclick="e.textContent = ''">send</button><script>ed = () => e; then = () => a.click()</script>`,
  'page that went on': `${box}<script>ed = () => e; then = () => { document.title = 'left'; location.href = '/next?page%20that%20went%20on'; }</script>`
};
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.slice(1)), html = (body, title = u) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(`<!doctype html><meta charset=utf-8><title>${title}</title>${body}`); };
  if (/^tt\./.test(q.headers.host) && !/clip/.test(u)) return html(/one/.test(u) ? TT_ONE : TT_PAGE);
  if (/clip\.mp4/.test(u)) { r.setHeader('content-type', 'video/mp4'); return r.end(fs.readFileSync(path.join(LIB, 'video.mp4'))); }
  if (/^i\//.test(u)) { if (!/^i\/(w_\d+,c_limit\/)?[ab]\.svg$/.test(u)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', 'image/svg+xml'); return r.end(svg); }
  if (u === 'file.zip') { r.setHeader('content-type', 'application/zip'); r.setHeader('content-disposition', 'attachment; filename="file.zip"'); return r.end('PK'); }
  if (u === 'box') return html(box);
  if (u.startsWith('next')) return html('next page', u.split('?')[1] || 'next');
  if (u === 'article' || u === 'spa/article') return html(article, 'An article');
  if (u === 'spa') return html(`<main id=m>menu</main><script>go = () => { history.pushState({}, '', '/spa/article'); m.innerHTML = ${JSON.stringify(article)}; }; home = () => { history.pushState({}, '', '/spa'); m.innerHTML = 'menu'; }</script>`);
  // (the page is busy for a while from the moment the browser has looked for a video in it, and the player answers slowly: the browser waits for the page)
  const slow = (ms, how) => `<script>const all = document.querySelectorAll; let asked = false; document.querySelectorAll = function (s) { if (!asked && /video/.test(s)) { asked = true; ${how}(() => { for (const t = Date.now(); Date.now() - t < ${ms};); }); } return all.apply(this, arguments); }</script>`;
  if (u === 'video') return html(`<iframe src="http://localhost:${srv.address().port}/player" width=700 height=420 allow="autoplay"></iframe>${slow(4000, 'setTimeout')}`);
  if (u === 'player') return html(`<video src="/clip.mp4" autoplay muted loop controls width=640></video>${slow(500, '(f => f())')}`);
  html(TYPED[u] || DONE[u] || 'hello world');
});
await new Promise(done => srv.listen(0, '127.0.0.1', done)); const PORT = srv.address().port, SITE = `http://127.0.0.1:${PORT}/`;

// (the memory saver's shortest time in the settings is five minutes: here three seconds. The translator is never there)
const profile = freshProfile({ 'settings.json': { restoreTabs: false, bookmarksImported: true, favImported: true, ntpImported: true, lang: 'en', dlAsk: false, memorySaverMin: 0.05, perms: { [SITE.slice(0, -1)]: { camera: 'allow' } } } });
const b = launch({ exe, app, port: 9485, args: ['--use-fake-device-for-media-stream', '--host-resolver-rules=MAP translate.googleapis.com ~NOTFOUND', ...JSON.parse(process.env.E2E_ARGS || '[]')], env: { TZT_E2E: '1' }, profile, log: 'pages.log' });
await b.firstPage(); await sleep(3000);
const tb = await b.toolbar(), tabs = () => tb.ev(`JSON.stringify(S.tabs.map(t => ({ id: t.id, title: t.title, asleep: !!t.discarded })))`).then(JSON.parse);
const visit = async at => { await b.go(at); const t = await b.find(u => u === encodeURI(at), 40), c = await connect(t); await poll(() => c.ev(`document.readyState === 'complete'`), 10000); return c; };
const closeAll = async () => { await tb.ev(`ui.send('tab', 'new'), 1`); await sleep(500); await tb.ev(`S.tabs.filter(t => t.id !== S.activeId).forEach(t => ui.send('tab', 'close', t.id)), 1`); await sleep(500); };

/* ---------- text you are typing ---------- */
{
  const TEXT = 'a long comment nobody has sent yet', file = path.join(profile, 'typed.html'); fs.writeFileSync(file, `<!doctype html><title>page from the disk</title>${box}<script>ed = () => e</script>`);
  const type = async (name, at) => {
    const c = await visit(at); await sleep(400);
    const other = name === 'frame of another site', f = other ? await connect(await poll(async () => (await b.targets()).find(t => t.type === 'iframe' && /localhost:\d+\/box/.test(t.url)), 8000)) : c;
    await c.send('Page.bringToFront'); await f.ev(other ? `document.getElementById('e').focus(), 1` : 'ed().focus(), 1', true); if (!/^(empty|camera)/.test(name)) await f.send('Input.insertText', { text: TEXT });
    await sleep(500); await c.ev(`typeof then === 'function' && then(), 1`, true); await sleep(1000); if (other) f.close(); c.close();
  };
  for (const name of Object.keys({ ...TYPED, ...DONE })) await type(name, SITE + name);
  await type('page from the disk', pathToFileURL(file).href);
  await tb.ev(`ui.send('tab', 'new'), 1`); const rest = Object.keys(DONE), awake = [...Object.keys(TYPED), 'page from the disk'], down = async () => (await tabs()).filter(t => t.asleep).map(t => t.title);
  await poll(async () => { const l = await down(); return rest.every(n => l.includes(n)); }, 70000, 500); await sleep(1500);
  const l = await down(), all = (await tabs()).map(t => t.title);
  ok('a tab holding text you typed and did not send, or using the camera, stays awake: in a frame, in a component, after a download too', awake.every(n => all.includes(n) && !l.includes(n)), awake.filter(n => !all.includes(n) || l.includes(n)).map(n => n + (all.includes(n) ? ' slept' : ' is not there')).join(', '));
  ok('and one where nothing is left to lose sleeps', rest.every(n => l.includes(n)), rest.filter(n => !l.includes(n)).map(n => n + (all.includes(n) ? ' stayed awake' : ' is not there')).join(', '));
  await closeAll();
}

/* ---------- the reader view ---------- */
{
  const button = () => tb.ev(`!document.getElementById('readerBtn').hidden && !!S.reader`);
  const c = await visit(SITE + 'article'); await poll(button, 15000); await tb.ev(`document.getElementById('readerBtn').click(), 1`);
  const r = await connect(await b.find('newtab/reader.html', 20)); await poll(() => r.ev(`document.querySelectorAll('#art img').length > 0`), 8000); await sleep(1500);
  const seen = await r.val(`[...document.querySelectorAll('#art img')].map(i => { i.loading = 'eager'; return i.alt + ' ' + i.srcset.split(/,\\s/).filter(Boolean).length; }).join()`); await sleep(800);
  ok('the reader view shows every picture of the article, with its sizes', seen === 'commas 2,tight 2,plain 0' && await r.ev(`[...document.querySelectorAll('#art img')].every(i => i.naturalWidth > 0)`), String(seen.evalError || seen)); r.close(); c.close();
  const s = await visit(SITE + 'spa'); await sleep(4500); const before = await button(); await s.ev('go(), 1', true); const there = await poll(button, 12000); await s.ev('home(), 1', true);
  ok('its button comes with an article a site opens without loading a page, and goes with it', !before && there && !!await poll(async () => !await button(), 12000), `${before} ${there}`); s.close(); await closeAll();
}

/* ---------- translation ---------- */
{
  const c = await visit(SITE + 'words'); await tb.ev(`ui.send('tab', 'translate'), 1`);
  const said = await poll(async () => { for (const t of (await b.targets()).filter(t => /ui\/note\.html|^about:blank/.test(t.url))) { const n = await connect(t), v = await n.ev('document.body && document.body.innerText'); n.close(); if (/translate/i.test(v || '')) return v; } return ''; }, 15000);
  ok('no connection: a note says so, and the button does not say that the page is translated', !!said && await tb.ev('!S.translated'), String(said).trim());
  // the translator itself, with a made-up answer
  const code = fs.readFileSync(path.join(SRC, 'page', 'translate.js'), 'utf8');
  const r = await c.val(`(async () => { const wait = ms => new Promise(y => setTimeout(y, ms)), on = {}, asked = []; document.body.innerHTML = '<p id=p>hello</p><svg width="50" height="50" xmlns="http://www.w3.org/2000/svg"><style>.cls-1{fill:rgb(255,0,0)}</style><rect class="cls-1" width="50" height="50"/></svg><div id=feed></div>';
    (${code.trim()})({ ipcRenderer: { on: (n, f) => { on[n] = f; }, invoke: async (ch, texts) => { asked.push(...texts); return texts.map(t => 'x' + t + 'x'); } } }, {}, () => 'ar'); await wait(400);
    const o = { text: p.textContent, fill: getComputedStyle(document.querySelector('rect')).fill, style: asked.some(t => /fill/.test(t)) };
    window.refs = []; for (let i = 0; i < 20; i++) { const post = document.createElement('div'); post.innerHTML = '<p>post number ' + i + '</p>'; feed.replaceChildren(post); refs.push(new WeakRef(post)); await wait(330); }
    o.added = feed.textContent; p.firstChild.nodeValue = 'changed'; await wait(500); o.changed = p.textContent; window.off = on['tr:stop']; return o; })()`, 60000);
  ok('translation: the text of the page, also what comes later, and not the style of a drawing', r.text === 'xhellox' && r.added === 'xpost number 19x' && r.changed === 'xchangedx' && r.fill === 'rgb(255, 0, 0)' && !r.style, JSON.stringify(r));
  await c.send('HeapProfiler.enable'); for (let i = 0; i < 3; i++) { await c.send('HeapProfiler.collectGarbage'); await sleep(200); }
  const kept = await c.ev('refs.filter(r => r.deref()).length'); ok('what the page took out again is let go', kept <= 2, `${kept} of 20 still in memory`);
  ok('switched off, the page has its own words again', await c.ev(`off(), p.textContent + feed.textContent`) === 'changedpost number 19'); c.close(); await closeAll();
}

/* ---------- what a page reads back from a drawing and a sound ---------- */
{
  const c = await visit(SITE + 'drawing');
  const v = await c.val(`(async () => { const paint = k => { const g = k.getContext('2d'); g.fillStyle = '#336699'; g.fillRect(0, 0, 64, 64); return g; }, of = g => { const a = g.getImageData(0, 0, 64, 64).data; let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] !== 0x33 || a[i + 1] !== 0x66 || a[i + 2] !== 0x99) n++; return n; };
    const made = () => Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), shown = document.body.appendChild(made()), off = new OffscreenCanvas(64, 64), o = { canvas: of(paint(made())), offscreen: of(paint(off)), onThePage: of(paint(shown)) };
    const g = shown.getContext('2d'); g.drawImage(await createImageBitmap(await off.convertToBlob()), 0, 0); o.file = of(g);
    const a = new OfflineAudioContext(1, 5000, 44100), s = a.createOscillator(); s.connect(a.destination); s.start(); const heard = await a.startRendering(), copy = new Float32Array(5000); heard.copyFromChannel(copy, 0); o.sound = copy.every((x, i) => x === heard.getChannelData(0)[i]);
    o.names = [OffscreenCanvas.prototype.convertToBlob, AudioBuffer.prototype.copyFromChannel, OffscreenCanvasRenderingContext2D.prototype.getImageData].every(f => /^function \\w+\\(\\) \\{ \\[native code\\] \\}$/.test(f + '')); return o; })()`);
  // (looked at from the page, from a frame of its own site, and the other way round; 'text of' what each has instead of its own)
  const own = await c.ev(`(async () => { const bad = [], T = Function.prototype.toString, add = async (k, v) => { const f = document.createElement('iframe'), there = new Promise(r => { f.onload = r; }); f[k] = v; document.body.append(f); await there; return f.contentWindow; };
    for (const w of [await add('src', location.pathname), await add('srcdoc', '<p>x'), await add('src', 'about:blank')]) for (const [a, b] of [[w, window], [window, w], [w, w], [window, window]]) for (const f of [b.Node.prototype.appendChild, b.CanvasRenderingContext2D.prototype.getImageData, b.open, b.Document.prototype.write, b.Function.prototype.toString]) if (!/\\{\\s*\\[native code\\]\\s*\\}$/.test(a.Function.prototype.toString.call(f))) bad.push(f.name);
    const mine = function (a) { return a; }; if (T.call(mine) !== 'function (a) { return a; }') bad.push(T.call(mine)); return bad.join() || 'none'; })()`, true); ok("no frame of the page's own site shows what 3zT changed", own === 'none', own);
  ok('a hidden drawing and a sound are read back a little changed, by every way; one on the page as it is', v.canvas > 0 && v.offscreen > 0 && v.file > 0 && v.onThePage === 0 && v.sound && v.names, JSON.stringify(v)); c.close();
}

/* ---------- the eye button ---------- */
{
  await b.go(`http://tt.localhost:${PORT}/`); const c = await connect(await b.find('tt.localhost', 40)), title = () => c.ev(`(document.getElementById('tzt-toggle') || {}).title`);
  ok("TikTok's eye button speaks the language of the browser", await poll(title, 15000) === 'Show the buttons', String(await title())); c.close(); await closeAll();
  // the second design of its page of one video: everything in a box that holds what is fixed in it
  await b.go(`http://tt.localhost:${PORT}/one`); const o = await connect(await b.find('tt.localhost', 40)), where = async () => JSON.parse(await o.ev(`JSON.stringify([document.documentElement.classList.contains('tzt-placed'), ...['[data-tzt-part="actions"]', '[data-tzt-part="caption"]', '#tzt-toggle', '#v'].map(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { id: e.id, seen: getComputedStyle(e).visibility === 'visible', l: r.left, r: r.right, t: r.top, b: r.bottom }; })])`));
  await poll(async () => (await where())[0], 10000); await sleep(900); const was = await where(); await o.ev(`document.getElementById('tzt-toggle').click(), 1`); await sleep(1200); const [on, act, cap, eye, v] = await where(), near = (x, y) => Math.abs(x - y) <= 3;
  ok("TikTok's page of one video, second design: buttons and caption in the corner of the video, away until the eye is pressed", was[0] && !was[1].seen && !was[2].seen && on && act.id === 'column' && act.seen && cap.id === 'words' && cap.seen && near(act.r, v.r - 12) && near(cap.r, v.r - 12) && cap.l >= v.l && cap.b <= v.b && eye.b <= cap.t + 2 && act.b <= eye.t, JSON.stringify([was, [on, act, cap, eye, v]].flat().map(x => x && x.r ? Object.values(x).map(y => +y ? Math.round(y) : y).join() : x)));
  o.close(); await closeAll();
}

/* ---------- a tab closed while its video goes to the small window ---------- */
{
  const altP = async c => { await c.send('Page.bringToFront'); await sleep(500); for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, modifiers: 1, key: 'p', code: 'KeyP', windowsVirtualKeyCode: 80, nativeVirtualKeyCode: 80 }); };
  const small = async () => (await b.targets()).some(t => /ui\/pip\.html/.test(t.url));
  const c = await visit(SITE + 'video'), f = await connect(await poll(async () => (await b.targets()).find(t => /\/player$/.test(t.url)), 8000)); await poll(() => f.ev(`document.querySelector('video').currentTime > 0.3`), 10000); f.close();
  await altP(c); await sleep(1500); await tb.ev(`ui.send('tab', 'close', S.activeId), 1`); await sleep(4500); c.close(); const left = await small();
  const p = await visit(SITE + 'player'); await poll(() => p.ev(`document.querySelector('video').currentTime > 0.3`), 10000); await altP(p); const opens = await poll(small, 8000);
  ok('a tab closed while its video goes to the small window: the next video still gets one', !left && !!opens, `${left} ${opens}`); p.close();
  // its signs over a white film: how far each is from what is behind it (3 is what a sign needs)
  const w = await connect(await b.find('ui/pip.html')); await poll(() => w.ev(`document.readyState === 'complete' && getComputedStyle(document.body).overflow === 'hidden'`), 8000); const far = await w.val(`(() => { const x = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }), lum = (...over) => { for (const c of ['#fff', ...over]) { x.fillStyle = c; x.fillRect(0, 0, 1, 1); } const [r, g, b] = [...x.getImageData(0, 0, 1, 1).data].map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    return [...document.querySelectorAll('button')].map(e => { const s = getComputedStyle(e), a = lum(s.backgroundColor), b = lum(s.backgroundColor, s.color); return [e.id || e.className, +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(1)]; }); })()`);
  ok('the buttons of the small window are seen over a white film', far.length > 3 && far.every(([, v]) => v >= 3), far.join(' ')); w.close();
}

/* ---------- the keyboard in 3zT's own pages ---------- */
{
  const key = async (c, k, vk) => { for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...(k === ' ' && type === 'rawKeyDown' ? { type: 'keyDown', text: ' ' } : {}) }); await sleep(500); };
  await b.go('3zt://settings'); const s = await connect(await b.find('settings.html')), at = `document.querySelector('[data-tog="ytAds"]')`; await poll(() => s.ev(`[...document.querySelectorAll('[data-nav]')].some(n => (document.querySelector('[data-nav="' + n.dataset.nav + '"]').click(), ${at}))`), 8000); await s.send('Page.bringToFront'); await s.ev(`document.querySelectorAll('[data-grp][aria-expanded=false]').forEach(e => e.click()), 1`);
  const other = on => s.ev(`tzt.set('adblock', ${on}), 1`).then(() => poll(() => s.ev(`S.adblock === ${on} && !!${at}.closest('.dis') === ${!on}`), 5000)); await other(true);
  const press = async () => { const was = await s.ev('S.ytAds'); await s.ev(`${at}.focus(), 1`); await key(s, ' ', 32); return await s.ev('S.ytAds') !== was; }, works = await press(); if (works) await press();
  await other(false); const pale = await press(); await other(true); s.close();
  ok('a setting that is pale because of another one is not changed by the keyboard', works && !pale, `${works} ${pale}`);
  await b.go('3zt://downloads'); const d = await connect(await b.find('downloads.html')); await poll(() => d.ev('typeof openTrim === "function"'), 8000); await d.send('Page.bringToFront');
  await d.ev(`openTrim({ file: ${JSON.stringify(path.join(LIB, 'video.mp4'))}, listId: 'a' }), 1`); await sleep(1200); const open = await d.ev(`!!document.querySelector('#trim:modal')`); await key(d, 'Escape', 27); await sleep(500); const shut = await d.ev(`!document.querySelector('#trim[open]') && document.activeElement !== document.querySelector('#trim')`); d.close();
  ok('the window to cut a part is alone while it is open, and Escape closes it', open && shut, `${open} ${shut}`);
}
await tb.ev(`ui.send('win', 'close'), 1`).catch(() => {}); tb.close(); ok('and the browser ends by itself, the small window with it', await b.quit(12000));   // (with ×: Windows' taskkill only tells the window on top, and that is the small one) srv.close();
process.exit(report('beside the page'));
