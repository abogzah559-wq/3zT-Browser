// Well-known extensions of different kinds, installed from the Chrome Web Store as anybody does it, and then used: what
// each one is for has to happen on a page, its own window opens, and all of it again after 3zT was closed and opened.
//
//   node tests/known-extensions.mjs <3zT.exe | electron> [app folder]     ONLY=text: those with it in their name
//
// Needs the internet for the store; the pages are on this computer.
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sleep, poll, freshProfile, launch, connect, shot } from './lib/browser.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, app] = process.argv.slice(2), ONLY = (process.env.ONLY || '').toLowerCase();
const CLIP = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'lib', 'video.mp4'));
const srv = http.createServer((q, r) => {
  const type = t => r.setHeader('Content-Type', t), u = q.url.split('?')[0];
  if (u === '/clip.mp4') { const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), from = m ? +m[1] : 0, to = m && m[2] ? +m[2] : CLIP.length - 1; r.writeHead(m ? 206 : 200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': to - from + 1, ...(m ? { 'Content-Range': `bytes ${from}-${to}/${CLIP.length}` } : {}) }); return r.end(CLIP.subarray(from, to + 1)); }
  type('text/html'); r.end(`<!doctype html><title>${u}</title><body style="background:#fff;color:#111"><h1>Heading</h1><p>${'Some words to read. '.repeat(60)}</p><p><a href="/second">second page</a></p>${u === '/video' ? '<video src="/clip.mp4" width=640 height=360 controls muted autoplay loop></video>' : ''}<div class="ad_banner" style="width:728px;height:90px">an ad</div><div style="height:3000px"></div>`);
});
await new Promise(done => srv.listen(0, 'localhost', done)); const at = `http://localhost:${srv.address().port}`;

freshProfile({ 'settings.json': { lang: 'en', dlAsk: false, extImported: true, bookmarksImported: true, favImported: true, ntpImported: true, mergedExt: true } });
let br, tb, page = null;
const start = async () => { br = launch({ exe, app, port: 9337, args: JSON.parse(process.env.E2E_ARGS || '[]'), env: { TZT_E2E: '1' }, log: 'known-ext.log' }); tb = await connect(await br.find('ui/toolbar.html', 160)); await poll(() => tb.ev('typeof S === "object" && !!S.tabs'), 20000); };
const visit = async (url, ready = '1', again = '1') => { if (page) page.close(); await br.go(url); page = await connect(await br.find(u => u.startsWith(url), 60)); await poll(() => page.ev(`document.readyState === 'complete' && !!(${ready})`), 25000, 300); return page.ev(again); };
const list = () => tb.ev(`ui.invoke('ext:list')`), key = async k => { const code = k.length === 1 ? 'Key' + k.toUpperCase() : k, vk = k.length === 1 ? k.toUpperCase().charCodeAt(0) : { Enter: 13 }[k]; for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, ...(type === 'keyDown' && k.length === 1 ? { text: k } : {}) }); await sleep(120); };
const store = async id => {
  await visit(`https://chromewebstore.google.com/detail/x/${id}`.replace(/x\/.*/, '')).catch(() => {}); if (page) { page.close(); page = null; }
  await br.go(`https://chromewebstore.google.com/detail/x/${id}`); page = await connect(await br.find(u => u.startsWith('https://chromewebstore') && u.includes(id), 80));
  const button = `[...document.querySelectorAll('button')].find(b => /^\\s*add to (3zt|chrome)\\s*$/i.test(b.textContent) && !b.disabled)`;
  if (!await poll(() => page.ev(`!!(${button})`), 60000)) return false;
  await page.ev(`(${button}).click(), 1`, true); return !!await poll(async () => (await list()).some(x => x.id === id), 120000, 1000);
};
/* the extension's window, as a press on its button opens it: what it says, and what went wrong in it */
const own = async id => {
  await tb.ev(`ui.send('ext:popup', { id: '${id}', rect: { x: 900, y: 60, w: 30, h: 30 } }), 1`); const t = await br.find(u => u.startsWith(`chrome-extension://${id}/`), 30); if (!t) return 'did not open';
  const c = await connect(t); await poll(() => c.ev('document.body && document.body.innerText.trim().length > 8'), 12000, 300); await sleep(700); const r = await c.val(`document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 90)`, 3000); await shot(c, 'known-window-' + id.slice(0, 6)).catch(() => {}); c.close(); await tb.ev(`ui.send('ext:popupClose'), 1`); await sleep(300); return r || 'empty';
};
const lum = `(c => (c[0] * 299 + c[1] * 587 + c[2] * 114) / 1000)((getComputedStyle(document.body).backgroundColor.match(/[\\d.]+/g) || [255, 255, 255]).map(Number))`;

const KNOWN = [
  { name: 'Dark Reader', id: 'eimadpbcbfnmbkopoojfekhnkhdbieeh', job: 'a white page is dark', works: async () => { await visit(at + '/dark'); const l = await poll(async () => { const x = await page.ev(lum); return x < 80 ? String(x) : null; }, 15000); return [!!l, l || await page.ev(lum)]; } },
  // (what it hides, that is. Its rules about requests have no effect in Electron while the browser looks at them itself: 3zT's own
  // blocker does that, and 3zT says so before it is installed)
  { name: 'uBlock Origin Lite', id: 'ddkjiahejlhfcafbddmgiahcphecmpfh', job: 'an ad in a page is hidden', before: async () => [await hidden() === 'seen', "3zT's own is off, and the ad is there"], works: async first => {
    if (first) { await visit('chrome-extension://ddkjiahejlhfcafbddmgiahcphecmpfh/dashboard.html'); await page.ev(`chrome.runtime.sendMessage({ what: 'setFilteringMode', hostname: 'all-urls', level: 3 })`); await sleep(2000); }
    const on = await poll(async () => (await hidden() === 'hidden' ? 'hidden' : null), 25000, 1000); return [!!on, on]; } },
  { name: 'Video Speed Controller', id: 'nffaoalbilbmmfgbnbgppjihopabppdk', job: 'its number is over the video, and d makes it faster', works: async () => {
    await visit(at + '/video', `document.querySelector('video').readyState > 2`); const there = await poll(() => page.ev(`!!document.querySelector('vsc-controller, .vsc-controller')`), 12000); await page.ev(`document.querySelector('video').playbackRate = 1, document.body.focus(), 1`); await sleep(500);
    await key('d'); const v = await poll(async () => { const x = await page.ev(`document.querySelector('video').playbackRate`); return x > 1 ? x : null; }, 4000, 100); return [there && v > 1, there, v]; } },
  { name: 'Vimium', id: 'dbepggeogbaibhgnhhndojpepiihcmeb', job: 'f shows a name on each link, and its letters open it', works: async () => {
    await visit(at + '/keys'); await sleep(1500); await page.ev('document.body.focus(), 1'); const hint = `(m => m && m.textContent.trim())(document.querySelector('.vimiumHintMarker'))`;
    await key('f'); const h = await poll(() => page.ev(hint), 4000, 100); if (!h) return [false, 'no names']; for (const l of h.toLowerCase()) await key(l); const went = await poll(() => page.ev(`location.pathname === '/second'`), 5000, 200); return [!!went, h, await page.ev('location.pathname')]; } },
  { name: 'Stylus', id: 'clngdbkpkpeebahjckkjfobafhncgmne', job: 'a style written in its editor changes the page', works: async first => {
    if (first) {
      await visit(`chrome-extension://clngdbkpkpeebahjckkjfobafhncgmne/edit.html?domain=localhost`, `document.querySelector('.CodeMirror')`); await sleep(1500);
      await page.ev(`document.querySelector('.CodeMirror').CodeMirror.setValue('h1 { color: rgb(200, 10, 20) !important }'), 1`); await page.ev(`(n => { n.value = 'Red heading'; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('name')), 1`);
      await sleep(800); await page.ev(`document.getElementById('save-button').click(), 1`, true); await sleep(2500); }
    await visit(at + '/style'); const c = await poll(async () => { const x = await page.ev(`getComputedStyle(document.querySelector('h1')).color`); return x === 'rgb(200, 10, 20)' ? x : null; }, 8000); return [!!c, c || await page.ev(`getComputedStyle(document.querySelector('h1')).color`)]; } }
];
const hidden = async () => { await visit(at + '/ads'); await sleep(1200); return page.ev(`document.querySelector('.ad_banner').offsetHeight ? 'seen' : 'hidden'`); };

await start(); const mine = KNOWN.filter(k => k.name.toLowerCase().includes(ONLY)), there = [];
await tb.ev(`ui.send('set', 'adblock', false), 1`); await sleep(500);
for (const k of mine) {
  if (k.before) ok(`${k.name}: before it is there`, ...await k.before());
  const got = await store(k.id); ok(`${k.name} installs from the store`, got); if (!got) { if (page) await shot(page, 'known-store-' + k.id.slice(0, 6)).catch(() => {}); continue; }
  there.push(k); await sleep(3000); const [is, ...info] = await k.works(true); await shot(page, 'known-' + k.name.replace(/\W+/g, '')).catch(() => {}); ok(`${k.name}: ${k.job}`, is, JSON.stringify(info));
  const w = await own(k.id); ok(`${k.name}: its window opens`, !/^(did not open|empty)$/.test(w), w);
}
if (page) { page.close(); page = null; } tb.close(); await br.quit(); await start(); await sleep(3000);
for (const k of there.toReversed()) { const [is, ...info] = await k.works(false); ok(`${k.name}, after 3zT was closed and opened: ${k.job}`, is, JSON.stringify(info)); await tb.ev(`ui.invoke('ext:remove', '${k.id}')`); }   // (Vimium goes first: it takes the key of the video's)
await sleep(1500); ok('all of them can be removed', !(await list()).length, (await list()).map(x => x.name).join());
if (page) page.close(); tb.close(); await br.quit(); srv.close(); report('known-extensions');
