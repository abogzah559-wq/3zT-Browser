// 3zT from source with a small website of this computer, driven the way a person would: for tests/asks.mjs, windows.mjs
// and tabs.mjs.
//   const w = await website({ '/form': (q, r) => … });  const b = await start(side, name, { settings, files })
//     b.bar  b.S('url')  b.go(address, newTab)  b.tab(name, what)  b.page(part of its address)  b.asks()  b.answer(yes, fields)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { launch, sleep, poll, connect, freshProfile, profileDir, shot } from './browser.mjs';
import { probe } from './sides.mjs';

export const html = (r, body, head = {}) => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...head }); r.end(body); };
/* every page that is not named has its address as title and text, and a link (at 320, 165) to /other */
export async function website(routes = {}) {
  const hits = [], s = http.createServer((q, r) => {
    hits.push({ url: q.url, method: q.method, cookie: q.headers.cookie || '' }); const f = routes[q.url.split('?')[0]]; if (f) return f(q, r);
    html(r, `<title>${q.url}</title><body style="margin:0"><h1>${q.url}</h1><a href="/other" style="position:absolute;left:300px;top:150px;font-size:30px">link</a>`);
  });
  await new Promise(done => s.listen(0, '127.0.0.1', done));
  return { hits, base: `http://127.0.0.1:${s.address().port}`, port: s.address().port, close: () => { s.closeAllConnections(); s.close(); } };
}
export const click = async (c, x, y, o = {}) => { await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, 2000); for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...o }, 2000); };
export const type = (c, text) => c.send('Input.insertText', { text }, 2000);

const FLAGS = { bookmarksImported: true, favImported: true, ntpImported: true, extImported: true, mergedExt: true };
/* keep: with the profile of the last start of that name */
export async function start(side, name, { files = {}, settings = {}, keep = false, args = [], port = 9490 } = {}) {
  const dir = path.join(profileDir(), name), down = path.join(dir, 'down');
  if (!keep) freshProfile({ 'settings.json': { lang: 'en', memorySaverMin: 0, dlDir: down, dlAsk: false, ...FLAGS, ...settings }, ...files }, dir);
  fs.mkdirSync(down, { recursive: true });
  const b = launch({ ...side.probe, args: [...side.probe.args, ...args], port, profile: dir, log: name + '.log' }), bars = new Map();
  /* the bars of all windows, the oldest first */
  b.bars = async () => { for (const t of (await b.targets()).filter(t => /ui\/toolbar\.html/.test(t.url))) if (!bars.has(t.id)) { const c = await connect(t); c.id = await poll(() => c.ev('S.winId'), 10000, 100); bars.set(t.id, c); } const open = new Set((await b.targets()).map(t => t.id)); for (const k of [...bars.keys()]) if (!open.has(k)) bars.delete(k); return [...bars.values()].sort((x, y) => x.id - y.id); };
  await b.toolbar().then(c => c.close()); b.bar = (await b.bars())[0]; await poll(() => b.bar.ev('S.tabs.length'), 20000, 200);
  Object.assign(b, {
    dir, down, bars: b.bars, read: n => { try { return JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (e) { return null; } },
    S: async (what, bar = b.bar) => JSON.parse(await bar.ev(`JSON.stringify(S.${what})`) || 'null'),
    tabs: async (bar = b.bar) => (await b.S('tabs', bar)).map(t => t.title || t.url || ''),
    go: (text, newTab = true, bar = b.bar) => bar.ev(`ui.send('tab', 'go', ${JSON.stringify({ text, newTab })}), 1`),
    tab: async (name, what, bar = b.bar) => { const t = (await b.S('tabs', bar)).find(t => (t.title || t.url || '').includes(name)); return t && bar.ev(`ui.send('tab', '${what}', ${t.id}), 1`); },
    page: async part => connect(await b.find(u => u.includes(part) && !/toolbar\.html/.test(u) && (part[0] !== '/' || /^http/.test(u)), 20)),   // ('/a' is a page of the website, not our own in a folder of that name)
    win: (what, bar = b.bar) => bar.ev(`ui.send('win', '${what}'), 1`),
    // the question in the middle of the window, if one comes, and its answer
    asks: async (ms = 3000, bar = b.bar) => (await poll(() => bar.ev(`(d => d ? d.innerText.replace(/\\n+/g, ' / ') : '')(document.querySelector('dialog.ask'))`), ms, 50)) || '',
    answer: (yes, fields = [], bar = b.bar) => bar.ev(`(d => { if (!d) return 0; ${JSON.stringify(fields)}.forEach((v, i) => { d.querySelectorAll('.field input')[i].value = v; }); d.querySelectorAll('button')[${yes ? 0 : 1}].click(); return 1; })(document.querySelector('dialog.ask'))`)
  });
  return b;
}
export const asked = async () => (await probe('state')).asked;
/* until it is so; the last value there was */
export const until = (f, ms = 8000) => poll(f, ms, 60);
export { sleep, poll, connect, probe, profileDir, shot };
