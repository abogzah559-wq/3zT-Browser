// Pages opened from the disk: a page that was saved with its folder, a picture, a video, a PDF, a text file.
//   They look and work as in Chrome; what they may read is what Chrome lets them read; 3zT's own pages are opened by 3zT.
//   node tests/disk.mjs <3zT.exe | electron> [app folder]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { OUT, sleep, poll, freshProfile, launch, connect, shot } from './lib/browser.mjs';
import { pixels } from './lib/png.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, app] = process.argv.slice(2), LIB = path.join(path.dirname(fileURLToPath(import.meta.url)), 'lib');
/* an orange picture of 8 by 8 */
const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
const part = (name, data) => { const b = Buffer.concat([Buffer.alloc(4), Buffer.from(name), data, Buffer.alloc(4)]); b.writeUInt32BE(data.length); b.writeUInt32BE(crc(b.subarray(4, -4)), b.length - 4); return b; };
const PNG = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', Buffer.from([0, 0, 0, 8, 0, 0, 0, 8, 8, 2, 0, 0, 0])), part('IDAT', zlib.deflateSync(Buffer.concat(Array(8).fill(Buffer.from([0, ...Array(8).fill([255, 128, 0]).flat()]))))), part('IEND', Buffer.alloc(0))]);
/* a website: /open says that everybody may read it, /closed does not */
const asked = [], srv = http.createServer((q, r) => {
  asked.push(q.url); const mine = `ztl://x.a.disk${new URL(url('mine.html')).pathname}`; if (/lead/.test(q.url)) return r.writeHead(302, { location: mine }).end();
  const tries = JSON.stringify(`<script>setInterval(() => window.open([...location.ancestorOrigins].find(x => /^ztl/.test(x)) + ${JSON.stringify(new URL(mine).pathname)}), 700)</script>`).replaceAll('</', '<\\/');
  // a website that gets its script into an empty frame of no website, by way of a window: what it reads from there
  if (/steps/.test(q.url)) return r.writeHead(200, { 'content-type': 'text/javascript' }).end({ 1: `{ const w = open('about:blank'), s = w.document.createElement('script'); s.src = '${SITE}steps?2'; w.document.body.append(s); }`,
    2: `(async () => { const w = opener; w.location = 'about:blank'; for (let n = 0; n < 40; n++) { await new Promise(y => setTimeout(y, 100)); try { if (w.location.href !== 'about:blank') continue; } catch (e) { continue; } const s = w.document.createElement('script'); s.src = '${SITE}steps?3'; w.document.body.append(s); return; } })()`,
    3: `for (const [tag, k, name] of [['script', 'src', 'conf.js'], ['img', 'src', 'other.png'], ['link', 'href', 'conf.css'], ['video', 'src', 'clip.mp4'], ['iframe', 'src', 'mine.html']]) { const e = document.createElement(tag), say = v => { new Image().src = '${SITE}heard?' + tag + ' ' + v; }; if (tag === 'link') e.rel = 'stylesheet'; e.onload = e.onloadedmetadata = () => say(tag === 'script' ? window.inner : 'came'); e.onerror = () => say('refused'); e[k] = ${JSON.stringify(mine)}.replace('mine.html', name); document.body.append(e); }` }[q.url.split('?')[1]]);
  if (/tries/.test(q.url)) return r.writeHead(200, { 'content-type': 'text/html' }).end(`<title>tries</title><body>${{ self: `<script>location.href = ${JSON.stringify(mine)}</script>`, frame: `<iframe src="${mine}"></iframe>`, link: `<a target="_blank" href="${mine}">x</a><script>onload = () => document.links[0].click()</script>`, beside: `<a target="text" href="${mine}">x</a><script>onload = () => document.links[0].click()</script>`,
    empty: `<script>setTimeout(() => { const w = parent.frames[1]; w.location.href = 'about:blank'; setTimeout(() => { document.title = 'emptied'; w.eval('location.href = ' + ${JSON.stringify(JSON.stringify(mine))}); }, 700); }, 900)</script>`,
    inside: `<style>body{margin:0}button{width:100px;height:40px;float:left}</style><button onclick="window.open(at)">tab</button><button onclick="window.open(at, 'text')">beside</button><script>const at = [...location.ancestorOrigins].find(x => /^ztl/.test(x)) + ${JSON.stringify(new URL(mine).pathname)}</script>`,
    data: `<script>location.href = 'data:text/html,' + encodeURIComponent(${tries})</script>`, box: `<script>location.href = URL.createObjectURL(new Blob([${tries}], { type: 'text/html' }))</script>`, wait: eval(tries),
    told: `<script>onmessage = e => { window.open(e.origin + ${JSON.stringify(new URL(mine).pathname)}); document.title = 'told ' + e.origin.slice(0, 6); }</script>`, bank: `<script>setTimeout(() => window.open('/taken', 'bank'), 1200)</script>`,
    waits: `<script>let n = 0; document.addEventListener('visibilitychange', () => { if (!document.hidden) return; const file = x => window.open([...location.ancestorOrigins].find(x => /^ztl/.test(x)) + ${JSON.stringify(new URL(mine).pathname)}.replace('mine.html', x)); if (++n === 1) file('next.html?pressed'), file('next.html?again'); else if (n === 2) window.open('/site?chosen', 'bank'); else file('rest.html?again'); })</script>`,
    empties: `<script>location.href = 'data:text/html,' + encodeURIComponent('<body><script src="${SITE}steps?1"></' + 'script>')</script>` }[q.url.split('?')[1]] || ''}`);
  const h = /open/.test(q.url) ? { 'access-control-allow-origin': '*' } : {};
  const [type, body] = /png/.test(q.url) ? ['image/png', PNG] : /mp4/.test(q.url) ? ['video/mp4', fs.readFileSync(path.join(LIB, 'video.mp4'))] : /json/.test(q.url) ? ['application/json', '{"a":1}'] : /js/.test(q.url) ? ['text/javascript', 'window.siteScript = 1; export default 1'.replace(/;.*/, /mod/.test(q.url) ? '; export default 1' : '')] : ['text/html', '<title>site</title>ANSWER'];
  r.writeHead(200, { 'content-type': type, 'set-cookie': 'a=1; SameSite=None; Secure', ...h }); r.end(body);
});
await new Promise(done => srv.listen(0, '127.0.0.1', done)); const SITE = `http://127.0.0.1:${srv.address().port}/`;

const profile = freshProfile({ 'settings.json': { restoreTabs: false, bookmarksImported: true, favImported: true, ntpImported: true, lang: 'en' } });
/* the saved page: names as people have them */
const dir = path.join(profile, 'saved', "صفحة (1) 50% 'a' #2"), near = path.join(dir, 'page_files'); fs.mkdirSync(near, { recursive: true });
const put = (name, text) => fs.writeFileSync(path.join(dir, name), text), url = name => pathToFileURL(path.join(dir, name)).href;
put('page_files/a pic.png', PNG); put('other.png', PNG); put('secret.txt', 'NEIGHBOUR'); put('secret.json', '{"n":"NEIGHBOUR"}'); put('mod.js', 'export default 1'); put('w.js', 'postMessage("ran")'); put('sw.js', 'onfetch = () => {}');
put('page_files/s.css', 'body { color: rgb(1, 2, 3); background: url("a pic.png") }'); put('page_files/first.js.download', 'window.first = 1'); put('page_files/f(1).txt', 'window.second = 1');
put('page_files/deep.html', '<title>deep</title><script>parent.postMessage("deep", "*")</script>'); put('page_files/in.css', 'p { color: rgb(4, 5, 6) }');
put('page_files/frame.html', `<!doctype html><title>frame</title><link rel="stylesheet" href="in.css"><p>text of the frame</p><img id="i" src="a%20pic.png"><script src="first.js.download"></script><iframe src="deep.html"></iframe>
  <script>let deep = ''; onmessage = e => { deep = e.data; }; onload = async () => { let read = 'nothing'; try { read = await (await fetch('../secret.txt')).text(); } catch (e) {} try { const x = new XMLHttpRequest(); x.open('GET', '../secret.txt', false); x.send(); read += x.responseText; } catch (e) {} try { read += (await import('../secret.json', { with: { type: 'json' } })).default.n; } catch (e) {}
    parent.postMessage({ width: i.naturalWidth, color: getComputedStyle(document.querySelector('p')).color, first: window.first, deep, read }, '*'); }</script><a id="out" target="_top" href="../next.html">next</a><a id="blank" target="_blank" href="../next.html">next</a>`);
put('next.html', '<!doctype html><title>next page</title>next'); put('drawing.svg', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="300" height="200"><title>drawing</title><rect width="300" height="200" fill="green"/><image id="im" href="other.png" width="50" height="50"/></svg>');
put('doc.pdf', '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<<>>>>endobj 4 0 obj<</Length 37>>stream\n0 0.6 0 rg 20 20 260 160 re f\nendstream\nendobj\ntrailer<</Root 1 0 R>>\n%%EOF'); fs.copyFileSync(path.join(LIB, 'video.mp4'), path.join(dir, 'clip.mp4'));
put('page.html', `<!doctype html><meta charset="utf-8"><title>saved page</title><link rel="stylesheet" href="page_files/s.css"><script src="page_files/first.js.download"></script><script src="./page_files/f(1).txt"></script>
  <script>window.said = {}; addEventListener('message', e => { if (e.data && e.data.color) said = e.data; });</script><h1>Saved</h1><img id="near" src="./page_files/a%20pic.png"><img id="far" src="${SITE}closed.png"><video id="v" src="clip.mp4" muted></video>
  <iframe id="f" src="page_files/frame.html" width="400" height="200"></iframe><iframe id="t" src="secret.txt" width="200" height="60"></iframe><iframe id="pdf" src="doc.pdf" width="300" height="200"></iframe><script src="${SITE}closed.js"></script>`);

const b = launch({ exe, app, port: 9484, args: JSON.parse(process.env.E2E_ARGS || '[]'), env: { TZT_E2E: '1' }, profile, log: 'disk.log' });
await b.firstPage(); await sleep(3000);
const tb = await b.toolbar(), OURS = await tb.ev(`new URL('../newtab/', location.href).href`), tabs = () => tb.ev(`JSON.stringify(S.tabs.map(t => t.url))`).then(JSON.parse);
const front = async name => { await tb.ev(`ui.send('tab', 'activate', S.tabs.find(t => t.url === ${JSON.stringify(url(name))}).id), 1`); await sleep(800); };
const visit = async (at, newTab = true) => { await b.go(at, newTab); return connect(await b.find(u => u === at, 40)); };

/* ---------- what it shows ---------- */
const c = await visit(url('page.html')); await poll(() => c.ev(`said.color && document.readyState === 'complete' && v.readyState > 1`), 20000);
const look = await c.val(`({ near: near.naturalWidth, far: far.naturalWidth, color: getComputedStyle(document.body).color, first: window.first, second: window.second, site: window.siteScript, origin: location.protocol })`);
ok('a saved page shows its pictures, styles and scripts, and those of websites', JSON.stringify(look) === JSON.stringify({ near: 8, far: 8, color: 'rgb(1, 2, 3)', first: 1, second: 1, site: 1, origin: 'file:' }), JSON.stringify(look));
const said = await c.val('said'); ok('and its frames, with their own pictures, styles, scripts and frames', said.width === 8 && said.color === 'rgb(4, 5, 6)' && said.first === 1 && said.deep === 'deep', JSON.stringify(said));
const pdfs = async () => (await b.targets()).filter(t => /mhjfbmdgcfjbbpaeojofohoefgiehjai/.test(t.url)).length; ok('and the PDF in it', !!await poll(async () => await pdfs() === 1, 10000));
ok('its video plays and jumps', await c.ev(`(async () => { v.currentTime = 12; await new Promise(y => { v.onseeked = y; setTimeout(y, 8000); }); await v.play(); const at = v.currentTime; await new Promise(y => setTimeout(y, 700)); v.pause(); return at > 11 && v.currentTime > at && v.duration > 15; })()`) === true, await c.ev('v.currentTime + " of " + v.duration'));
ok('it remembers what it kept', await c.ev(`localStorage.setItem('kept', '1'), localStorage.kept + document.cookie`) === '1'); await shot(c, 'disk-page');

/* ---------- what it reads ---------- */
const reads = await c.val(`(async () => {
  const S = ${JSON.stringify(SITE)}, out = {}, at = n => new URL(n, location.href).href, wait = ms => new Promise(y => setTimeout(y, ms));
  const t = async (name, f) => { try { out[name] = await Promise.race([f(), wait(5000).then(() => 'refused: no answer')]); } catch (e) { out[name] = 'refused: ' + String(e && e.message || e).slice(0, 60); } };
  const load = (src, cross) => new Promise((y, n) => { const i = new Image(); if (cross) i.crossOrigin = ''; i.onload = () => y(i); i.onerror = () => n('no picture'); i.src = src; });
  const pixels = async p => { const x = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d'); x.drawImage(await p, 0, 0); return 'read ' + x.getImageData(0, 0, 1, 1).data.join(); };
  const worker = (K, code) => new Promise((y, n) => { const w = new K(URL.createObjectURL(new Blob([code]))), p = w.port || w; p.onmessage = e => y(e.data); w.onerror = () => n('worker'); });
  const ask = u => 'fetch(' + JSON.stringify(u) + ').then(r => r.text()).then(t => P.postMessage("read " + t), e => P.postMessage("refused: " + e.message))';
  const opened = async (...go) => { const w = window.open(go[0]); try { await wait(700); if (go[1]) { w.location = go[1]; await wait(700); } return 'read ' + w.document.body.innerText; } finally { try { w.close(); } catch (e) {} } };
  await t('file: fetch', async () => 'read ' + await (await fetch('secret.txt')).text());
  await t('file: XMLHttpRequest', () => new Promise((y, n) => { const x = new XMLHttpRequest(); x.open('GET', 'secret.txt'); x.onload = () => y('read ' + x.responseText); x.onerror = () => n('error'); x.send(); }));
  await t('file: frame', () => 'read ' + document.getElementById('t').contentDocument.body.innerText);
  await t('file: page in a frame', () => 'read ' + document.getElementById('f').contentWindow.document.title);
  await t('file: object', async () => { const o = document.createElement('object'); o.data = 'secret.txt'; document.body.append(o); await wait(700); return 'read ' + o.contentDocument.body.innerText; });
  await t('file: from an empty frame', async () => { const f = document.createElement('iframe'); document.body.append(f); return 'read ' + await (await f.contentWindow.fetch(at('secret.txt'))).text(); });
  await t('file: script', async () => 'read ' + (await import('./mod.js')).default);
  for (const [type, name] of [['json', 'secret.json'], ['text', 'secret.txt']]) await t('file: ' + type, async () => 'read ' + JSON.stringify((await import('./' + name, { with: { type } })).default));
  await t('file: picture', () => pixels(load('page_files/a%20pic.png'))); await t('file: picture elsewhere', () => pixels(load('other.png')));
  await t('file: video', () => pixels(v)); await t('file: worker', () => new Promise((y, n) => { const w = new Worker('w.js'); w.onmessage = e => y('read ' + e.data); w.onerror = () => n('worker'); }));
  await t('file: from a worker', () => worker(Worker, 'const P = self;' + ask(at('secret.txt')))); await t('file: from a shared worker', () => worker(SharedWorker, 'onconnect = e => { const P = e.ports[0];' + ask(at('secret.txt')) + '}'));
  await t('file: service worker', async () => 'read ' + (await navigator.serviceWorker.register('sw.js')).scope);
  await t('file: window', () => opened(at('secret.txt'))); await t('file: empty window, then the file', () => opened('about:blank', at('secret.txt'))); await t('file: page, then the file', () => opened(at('next.html'), at('secret.txt')));
  await t('site: fetch', async () => 'read ' + await (await fetch(S + 'closed')).text()); await t('site: kept alive', async () => 'read ' + await (await fetch(S + 'closed', { keepalive: true })).text());
  await t('site: XMLHttpRequest', () => new Promise((y, n) => { const x = new XMLHttpRequest(); x.open('POST', S + 'closed'); x.onload = () => y('read ' + x.responseText); x.onerror = () => n('error'); x.send('a=1'); }));
  await t('site: from a worker', () => worker(Worker, 'const P = self;' + ask(S + 'closed'))); await t('site: from a shared worker', () => worker(SharedWorker, 'onconnect = e => { const P = e.ports[0];' + ask(S + 'closed') + '}'));
  await t('site: picture', () => pixels(load(S + 'closed.png'))); await t('site: picture it asks for', () => pixels(load(S + 'closed.png?2', true)));
  await t('site: json', async () => 'read ' + JSON.stringify((await import(S + 'closed.json', { with: { type: 'json' } })).default));
  await t('site: frame', async () => { const f = document.createElement('iframe'); f.src = S + 'closed'; document.body.append(f); await wait(700); return 'read ' + f.contentDocument.body.innerText; });
  await t('allowed: fetch', async () => 'read ' + await (await fetch(S + 'open')).text()); await t('allowed: picture', () => pixels(load(S + 'open.png', true))); await t('allowed: script', async () => 'read ' + (await import(S + 'openmod.js')).default);
  await t('allowed: from a worker', () => worker(Worker, 'const P = self;' + ask(S + 'open')));
  return out; })()`, 200000);
const of = k => Object.entries(reads).filter(([n]) => n.startsWith(k)), bad = (k, want) => of(k).filter(([, v]) => !String(v).startsWith(want)).map(x => x.join(' -> ')).join('; ');
ok('its scripts read no other file', of('file:').length === 19 && !bad('file:', 'refused'), bad('file:', 'refused') || JSON.stringify(reads).slice(0, 200));
ok('nor do those of a page in its frame', said.read === 'nothing', said.read);
ok('they get the answer of a website that allows it, and of no other', of('site:').length === 9 && !bad('site:', 'refused') && of('allowed:').length === 4 && !bad('allowed:', 'read'), [bad('site:', 'refused'), bad('allowed:', 'read')].filter(Boolean).join('; '));
const before = await tabs();

/* ---------- links ---------- */
{ // from the page in the frame, whose own address is another one
  const t0 = await poll(async () => (await b.targets()).find(t => t.type === 'iframe' && /frame\.html/.test(t.url)), 5000), f = t0 && await connect(t0);
  const click = id => (f ? f.ev(`document.getElementById('${id}').click(), 1`, true) : c.ev(`document.getElementById('f').contentDocument.getElementById('${id}').click(), 1`, true));   // (a page of its own for the engine, or not)
  await click('blank'); const count = l => l.filter(u => u === url('next.html')).length, one = await poll(async () => { const l = await tabs(); return l.length === before.length + 1 && count(l) === count(before) + 1; }, 8000);
  ok('a link in a frame opens its file in a new tab, under its own address', !!one, (await tabs()).map(u => u.split('/').pop()).join());
  await click('out'); ok('or in this tab', !!await poll(() => c.ev(`document.title === 'next page' && location.href === ${JSON.stringify(url('next.html'))}`), 8000)); if (f) f.close();
}

/* ---------- pages made of frames: a table of contents beside the text ---------- */
{
  put('manual.html', `<!doctype html><title>manual</title><script>heard = []; onmessage = e => heard.push(e.data);</script><iframe name="menu" src="menu.html"></iframe><iframe name="text" src="part.html?1"></iframe><iframe sandbox="allow-scripts" src="part.html?box"></iframe><iframe src="part.html?low#low"></iframe>`);
  put('menu.html', `<!doctype html><a id="link" href="part.html?2#low" target="text">2</a><a id="script" href="javascript:void open('part.html?3', 'text')">3</a><a id="site" href="${SITE}site" target="text">4</a>`);
  put('part.html', `<!doctype html><p style="height:3000px">text</p><p id="low">low</p><script>onload = () => setTimeout(() => top.postMessage(location.search + location.hash + (scrollY > 100 ? ' there' : ''), '*'), 300)</script>`); put('mine.html', '<!doctype html><title>mine</title>mine');
  const m = await visit(url('manual.html')), heard = async (...want) => !!await poll(async () => { const l = await m.val('heard'); return want.every(w => l.includes(w)); }, 8000), said2 = () => m.ev('heard.join(" | ")'), n0 = (await tabs()).length;
  ok('every frame shows its page, one with `sandbox` too, and stands at the part it was given', await heard('?1', '?box', '?low#low there'), await said2());
  const frame = async re => { const t = await poll(async () => (await b.targets()).find(t => t.type === 'iframe' && re.test(t.url)), 5000); return t && connect(t); }, menu = await frame(/menu\.html/), press = id => menu ? menu.ev(`document.getElementById('${id}').click(), 1`, true) : m.ev(`frames[0].document.getElementById('${id}').click(), 1`, true);
  await press('link'); const one = await heard('?2#low there'); await press('script'); const two = await heard('?3'); await press('site'); const three = !!await poll(async () => asked.includes('/site'), 8000); await sleep(1000);
  ok('a link of one opens in the frame beside it, by itself and by a script, a website too', one && two && three && (await tabs()).length === n0, `${await said2()}; ${(await tabs()).length - n0} more tabs`); if (menu) menu.close(); m.close();
  // a website opens no file: in a frame of such a page, and by itself
  put('guests.html', `<!doctype html><title>guests</title><iframe name="text" src="next.html"></iframe>${['lead', 'tries?self', 'tries?frame', 'tries?link', 'tries?beside'].map(x => `<iframe src="${SITE}${x}"></iframe>`).join('')}`);
  const mine = async () => [...(await b.targets()).map(t => t.url), ...await tabs()].filter(u => /mine\.html$/.test(u)).map(u => u.slice(0, 12)), g = await visit(url('guests.html')); await sleep(3000); const got = await mine(), kept = await g.ev(`document.title + frames.length`); g.close();
  // two frames of one website, and one in a frame of a frame, whose name it can read; the links around it go on working
  put('pair.html', `<!doctype html><title>pair</title><iframe src="${SITE}tries?empty"></iframe><iframe src="${SITE}site"></iframe>`); put('holder.html', `<!doctype html><title>holder</title><style>body{margin:0}iframe{border:0;width:300px;height:60px;display:block}a{position:absolute;left:0;top:80px}</style><iframe src="${SITE}tries?inside"></iframe><a href="part.html?9" target="text">9</a><a style="left:100px" href="next.html" target="_blank">next</a>`);
  put('nest.html', `<!doctype html><title>nest</title><style>body{margin:0}iframe{border:0;width:300px;height:200px}</style><script>heard = []; onmessage = e => heard.push(e.data);</script><iframe src="holder.html"></iframe><iframe name="text" src="part.html?1"></iframe>`);
  const pair = await visit(url('pair.html')); await sleep(3000); const emptied = await (async () => { const f = await connect((await b.targets()).find(t => t.url === SITE + 'tries?empty')); const v = await f.ev(`document.title + ' ' + parent.frames[1].location.href`); f.close(); return v; })(); const got3 = await mine(); pair.close();
  const nest = await visit(url('nest.html')), at = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await nest.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(1500); }, n1 = (await tabs()).length; await sleep(1500); const site = await connect((await b.targets()).find(t => t.url === SITE + 'tries?inside')); await site.ev(`window.hit = '', addEventListener('click', e => { hit += e.target.innerText + ' '; }, true), 1`);
  await at(50, 20); await at(150, 20); const hits = await site.val('hit'); site.close(); const got4 = await mine(), n2 = (await tabs()).length; await at(4, 90); const by = await nest.val('heard'); await at(104, 90); const n3 = (await tabs()).length; nest.close();
  ok('nor by way of a frame that it emptied, or of the name of the page around it', emptied === 'emptied about:blank' && hits === 'tab beside ' && !got3.length && !got4.length && n2 === n1, `${emptied}; pressed ${hits}; ${got3.join()}; ${got4.join()}; ${n2 - n1} more tabs`); ok('  while the links around it lead where they did', by.includes('?9') && n3 === n2 + 1, `${by.join(' | ')}; ${n3 - n2} more tabs`);
  // websites that know the name of a page from the disk: turned into a page of no website, told by that page, waiting until somebody presses its text
  put('crowd.html', `<!doctype html><title>crowd</title><style>body{margin:0}iframe{border:0;width:300px;height:90px;display:block}</style><iframe src="inner.html"></iframe><iframe name="bank" src="${SITE.replace('127.0.0.1', 'localhost')}site?bank"></iframe><iframe src="${SITE}tries?told"></iframe><iframe src="tells.html"></iframe><iframe src="${SITE}tries?bank"></iframe>`);
  put('inner.html', `<!doctype html><title>inner</title><style>body{margin:0}iframe{width:40px;height:20px;display:inline-block}p,a{margin:0;position:absolute;top:30px;left:0}</style><iframe src="${SITE}tries?data"></iframe><iframe sandbox="allow-scripts allow-popups" src="${SITE}tries?box"></iframe><iframe src="${SITE}tries?wait"></iframe><p>text of the page</p><a style="left:150px" target="_blank" id="far">far</a><script>document.getElementById('far').href = location.origin + '////server.example/x.html'</script>`);
  put('tells.html', `<!doctype html><title>tells</title><script>setInterval(() => parent.frames[2].postMessage('hello', '*'), 500)</script>`);
  const crowd = await visit(url('crowd.html')); const inFrames = async () => (await b.targets()).filter(t => t.type === 'iframe').map(t => t.url.replace(/^(data:|blob:null).*/, '$1')), ready = !!await poll(async () => { const k = await inFrames(); return ['data:', 'blob:null', SITE + 'tries?told'].every(x => k.includes(x)); }, 8000);
  const teller = await connect((await b.targets()).find(t => t.url === SITE + 'tries?told')), told = await poll(() => teller.ev(`document.title === 'told ztl://'`), 5000); teller.close();
  const inner = await connect((await b.targets()).find(t => t.type === 'iframe' && /inner\.html/.test(t.url))); await inner.ev(`window.hit = '', addEventListener('click', e => { hit += e.target.tagName; }, true), 1`);
  const spot = async x => { await front('crowd.html'); for (const type of ['mousePressed', 'mouseReleased']) await crowd.send('Input.dispatchMouseEvent', { type, x, y: 40, button: 'left', clickCount: 1 }); await sleep(2500); }; await sleep(2500); await spot(20); const got5 = await mine(); await spot(160); const far = (await tabs()).filter(u => /server\.example/.test(u)), frames = await inFrames(), hit = await inner.val('hit'); inner.close(); crowd.close();
  ok('nor when it knows the name of a page on it, whatever it is itself and wherever somebody presses', ready && told && hit === 'PA' && !got5.length, `${ready} ${told} ${hit}; ${got5.join()}`); ok('  and no file of another computer', !far.length, far.join());
  ok('a website puts nothing into the frame of another one', frames.some(u => u.endsWith('/site?bank')) && !frames.some(u => u.endsWith('/taken')), frames.map(u => u.slice(-20)).join(' '));
  // one that turned itself into an empty frame, and asks for a script, a picture, a style and a film from there
  put('conf.js', 'var inner = "PRIVATE"'); put('conf.css', 'body { color: red }'); put('empties.html', `<!doctype html><title>empties</title><iframe src="${SITE}tries?empties"></iframe>`); const e5 = await visit(url('empties.html')); await poll(async () => asked.filter(u => u.startsWith('/heard')).length >= 4, 12000); await sleep(500); e5.close();
  const heard5 = asked.filter(u => u.startsWith('/heard')).map(u => decodeURIComponent(u.slice(7))).sort().filter(u => !/^iframe/.test(u)), framed = (await b.targets()).some(t => t.type === 'iframe' && /mine\.html$/.test(t.url));
  ok('nor does it get one shown or run in a frame that it emptied', heard5.join() === 'img refused,link refused,script refused,video refused' && !framed, `${heard5.join()}; a page in a frame: ${framed}`);
  // a link to that website was pressed: it does not get its page into another one's frame with that, nor the file of the link before once more,
  // nor the one that a form names and its button does not
  put('rest.html', '<title>rest</title>');
  put('waits.html', `<!doctype html><style>body{margin:0}a{display:block;width:200px;height:30px}</style><a href="next.html?pressed" target="_blank">file</a><a href="${SITE}site?pressed" target="_blank">site</a><form style="margin:0" action="rest.html" target="_blank"><button name="q" value="form" formaction="next.html" style="height:30px">form</button></form><iframe src="${SITE}tries?waits"></iframe>`);
  put('holds.html', `<!doctype html><title>holds</title><style>body{margin:0}iframe{border:0;width:300px;height:170px;display:block}</style><iframe src="waits.html"></iframe><iframe name="bank" src="${SITE.replace('127.0.0.1', 'localhost')}site?own"></iframe>`);
  const e6 = await visit(url('holds.html')); await sleep(1500); for (const y of [15, 45, 75]) { await front('holds.html'); await sleep(700); for (const type of ['mousePressed', 'mouseReleased']) await e6.send('Input.dispatchMouseEvent', { type, x: 20, y, button: 'left', clickCount: 1 }); await sleep(2500); }
  const all6 = await b.targets(), bank = all6.filter(t => t.type === 'iframe' && /site\?(own|chosen)/.test(t.url)).map(t => t.url.split('/').pop()), files6 = all6.filter(t => t.type === 'page' && /(next|rest)\.html\?/.test(t.url)).map(t => t.url.split('?')[1]).sort(); e6.close();
  ok('what somebody pressed opens once, and where it was to', bank.join() === 'site?own' && files6.join() === 'pressed,q=form' && all6.some(t => t.type === 'page' && /site\?pressed/.test(t.url)), `in the frame: ${bank.join()}; the files: ${files6.join()}`);
  // the first things a page asks for can come before the word that it has opened
  put('own.css', 'body{color:rgb(1,2,3)}'); put('own.js', 'window.ran = 1');
  put('whole.html', `<!doctype html><link rel="stylesheet" href="own.css"><script src="own.js"></script><img id="i" src="other.png"><script>onload = () => top.postMessage(getComputedStyle(document.body).color === 'rgb(1, 2, 3)' && window.ran && i.naturalWidth ? 'whole' : 'NOT', '*')</script>`);
  put('twelve.html', `<!doctype html><title>twelve</title><script>heard = []; onmessage = e => heard.push(e.data)</script>${Array.from({ length: 12 }, () => '<iframe sandbox="allow-scripts" width="90" height="50" src="whole.html"></iframe>').join('')}`);
  const came12 = []; for (let n = 0; n < 8; n++) { const c = await visit(url('twelve.html') + '?' + n); await poll(async () => await c.ev('heard.length') >= 12, 8000, 150); came12.push(...await c.ev('heard')); c.close(); }
  ok('a frame with `sandbox` gets its style, script and picture', came12.length === 96 && came12.every(x => x === 'whole'), `${came12.filter(x => x === 'whole').length} of ${came12.length} whole`);
  // what is no plain link opens too, beside a website: a drawing's link, a form, a button's script (with a sign in the page's own character set),
  // a link that a script changes, or gives to a frame, and one that opens its address by script as well
  put('mixed.html', `<!doctype html><title>mixed</title><style>body{margin:0}iframe{border:0;width:300px;height:190px;display:block}</style><iframe src="kinds.html"></iframe><iframe src="${SITE}site"></iframe><iframe name="main"></iframe>`);
  put('kinds.html', `<!doctype html><meta charset="windows-1252"><style>body{margin:0}body>*{position:absolute;left:0;margin:0}button{width:90px;height:30px}</style><svg style="top:0" width="90" height="30"><a href="next.html?svg" target="_blank"><rect width="90" height="30"/></a></svg><form style="top:40px" action="next.html" target="_blank"><input type="hidden" name="q" value="form"><button>form</button></form><button style="top:80px" onclick="window.open('next.html?button=é')">button</button><a style="top:120px" href="next.html" target="_blank" onclick="this.href += '?changed'">changed</a><iframe style="top:155px;width:120px;height:30px" srcdoc="<style>body{margin:0}</style><a href='next.html?written' target='_blank'>written</a>"></iframe>
    <a style="left:150px;top:0" href="next.html?frame" target="_blank" onclick="this.target = 'main'">frame</a><a style="left:150px;top:40px" id="late" href="next.html?late" target="_blank">late</a><a style="left:150px;top:80px" href="next.html?twice" target="main" onclick="window.open(this.href)">twice</a><a style="left:150px;top:120px" href="next.html?both" target="_blank" onclick="window.open(this.href)">both</a><script>document.onclick = e => { if (e.target.id === 'late') e.target.target = 'main'; }</script>`);
  const mixed = await visit(url('mixed.html')), beside = []; await sleep(1500); for (const [x, y] of [[20, 15], [20, 55], [20, 95], [20, 130], [20, 165], [160, 10], [160, 50], [160, 90], [160, 130]]) { await front('mixed.html'); for (const type of ['mousePressed', 'mouseReleased']) await mixed.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(1200); beside.push(...(await b.targets()).filter(t => t.type === 'iframe' && /next\.html\?/.test(t.url)).map(t => t.url.split('?')[1])); } mixed.close();
  const came = (await tabs()).filter(u => /next\.html\?/.test(u)).map(u => u.split('?')[1].replace(/=%.*/, '')), all = [...new Set(beside)].join(); ok('a drawing\'s link, a form, a button, a link that a script changes and one in a frame written there open their files beside a website', ['svg', 'q=form', 'button', 'changed', 'written'].every(k => came.includes(k)), came.join());
  ok('and one that a script gives to a frame goes there, one that a script opens as well comes in the frame and in a tab, or in two tabs', all === 'frame,late,twice' && came.filter(k => k === 'twice').length === 1 && came.filter(k => k === 'both').length === 2 && !came.some(k => /frame|late/.test(k)), `in the frame: ${all}; tabs: ${came.join()}`);
  for (const x of ['lead', 'tries?self', 'tries?frame', 'tries?link']) { await b.go(SITE + x, true); await sleep(1500); } const got2 = await mine(); ok('a website opens no file of the computer', !got.length && !got2.length && kept === 'guests6', `${kept}; in a page from the disk: ${got.join()}; by itself: ${got2.join()}`);
}

/* ---------- 3zT's own pages ---------- */
{
  const p = await visit(url('page.html') + '?2'), own = OURS + 'settings.html', count = async () => (await b.targets()).filter(t => /newtab\/(settings|passwords|reader)\.html/.test(t.url)).length;
  const ways = { link: `(() => { const a = document.createElement('a'); a.href = O; document.body.append(a); a.click(); })()`, 'new tab': `(() => { const a = document.createElement('a'); a.href = O; a.target = '_blank'; document.body.append(a); a.click(); })()`, window: `void window.open(O)`, 'small window': `void window.open(O, 'x', 'width=300,height=300')`, address: `location.href = O`, replace: `location.replace(O)`,
    form: `(() => { const f = document.createElement('form'); f.action = O; document.body.append(f); f.submit(); })()`, refresh: `document.head.insertAdjacentHTML('beforeend', '<meta http-equiv="refresh" content="0;url=' + O + '">')`, frame: `(() => { const f = document.createElement('iframe'); f.src = O; document.body.append(f); })()`, object: `(() => { const f = document.createElement('object'); f.data = O; document.body.append(f); })()`,
    'empty window': `(async () => { const w = window.open('about:blank'); await new Promise(y => setTimeout(y, 500)); try { w.location = O; } catch (e) {} await new Promise(y => setTimeout(y, 500)); try { w.close(); } catch (e) {} })()`, 'small empty window': `(async () => { const w = window.open('about:blank', 'y', 'width=300,height=300'); await new Promise(y => setTimeout(y, 500)); try { w.location = O; } catch (e) {} await new Promise(y => setTimeout(y, 500)); try { w.close(); } catch (e) {} })()`,
    'window from an empty window': `(async () => { const w = window.open('about:blank', 'z', 'width=300,height=300'); await new Promise(y => setTimeout(y, 500)); w.open(O); await new Promise(y => setTimeout(y, 500)); w.close(); })()`, 'other spelling': `location.href = O.replace('file://', 'file://localhost').replace('newtab', 'ui/../newt%61b')`,
    source: `void window.open('view-source:' + O)`, 'from its frame': `(() => { const f = document.createElement('iframe'); f.srcdoc = '<a target=_top href="' + O + '">x</a><script>document.querySelector("a").click()<\\/script>'; document.body.append(f); })()`, 'window of a window': `(async () => { const w = window.open(location.href.replace('?2', '?3')); await new Promise(y => setTimeout(y, 900)); try { w.eval('opener.location = ' + JSON.stringify(O)); } catch (e) {} await new Promise(y => setTimeout(y, 500)); try { w.close(); } catch (e) {} })()` };
  let got = '';
  for (const [name, code] of Object.entries(ways)) for (const page of [own, OURS + 'reader.html?k=1&u=https%3A%2F%2Fa.example%2F']) {
    if (got) break;
    await p.ev(`(() => { const O = ${JSON.stringify(page)}; ${code}; return 1; })()`, true); await sleep(1300);
    const seen = await p.val(`[...document.querySelectorAll('iframe, object')].some(f => { try { return /settings|reader/.test(f.contentDocument.URL); } catch (e) { return false; } })`);
    if (seen || await count() || !await p.ev(`document.title === 'saved page'`)) got = name;
  }
  ok("3zT's own pages are opened by 3zT alone", !got, got);
  ok('and the page goes on', await p.ev(`document.title`) === 'saved page'); p.close();
  // (a folder of the person's may have the same names as ours)
  fs.mkdirSync(path.join(dir, 'newtab')); put('newtab/settings.html', '<!doctype html><title>of the person</title>'); const same = await visit(url('newtab/settings.html'));
  const got2 = await same.val(`(async () => { try { history.replaceState({}, '', ${JSON.stringify(own)}); } catch (e) {} await new Promise(y => setTimeout(y, 500)); return [location.href === ${JSON.stringify(own)}, window.tzt ? await tzt.settings() : null]; })()`);
  ok('and only they get its answers', JSON.stringify(got2) === '[false,null]', JSON.stringify(got2).slice(0, 80)); await tb.ev(`ui.send('tab', 'close', S.activeId), 1`); same.close();
  const opens = async () => { const s = await connect(await b.find('settings.html')), r = !!await poll(() => s.ev(`!!document.querySelector('.card') && localStorage.getItem('kept') === '1'`), 8000); s.close(); return r; };
  await b.go('3zt://settings'); ok('by the person they open as before', await opens()); await sleep(1000);
  const n = await visit(url('next.html') + '?4', false); await n.ev('history.back(), 1'); await sleep(1500); n.close(); ok('and a page goes back to them, as anywhere', await tb.ev(`S.tabs.find(t => t.id === S.activeId).url`) === '3zt://settings');
}

/* ---------- other files ---------- */
{
  const v = await visit(url('clip.mp4')); ok('a video file opens, plays and jumps', await v.ev(`(async () => { const m = document.querySelector('video'); m.muted = true; await new Promise(y => { if (m.readyState > 1) y(); else m.oncanplay = y; setTimeout(y, 8000); }); m.currentTime = 12; await new Promise(y => { m.onseeked = y; setTimeout(y, 8000); }); await m.play(); await new Promise(y => setTimeout(y, 500)); m.pause(); return m.currentTime > 12; })()`) === true); v.close();
  const i = await visit(url('other.png')); ok('a picture opens', await i.ev(`document.images[0].naturalWidth`) === 8); i.close();
  const s = await visit(url('drawing.svg')); await sleep(800); await shot(s, 'disk-drawing'); const p = pixels(fs.readFileSync(path.join(OUT, 'disk-drawing.png'))); ok('a drawing opens with its picture', [p.at(20, 20), p.at(200, 100)].map(String).join() === '255,128,0,0,128,0', [p.at(20, 20), p.at(200, 100)].join(' and ')); s.close();
  const t = await visit(url('secret.txt')); ok('a text file opens', !!await poll(() => t.ev(`document.body.innerText.trim() === 'NEIGHBOUR'`), 5000)); t.close();
  const was = await pdfs(), d = await visit(url('doc.pdf')); ok('a PDF opens', !!await poll(async () => await pdfs() === was + 1, 10000)); await shot(d, 'disk-pdf'); d.close();
}
tb.close(); c.close(); await b.quit(); srv.close(); process.exit(report('pages from the disk'));
