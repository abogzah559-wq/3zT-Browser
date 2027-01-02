// Dark websites keep their own colours, light ones are darkened, and the bar above never stays white over a dark page.
//   node tests/dark.mjs <3zT.exe | electron> [app folder]      REPEAT (default 5), E2E_PROFILE clean | heavy
//
// Six local pages (dark without saying so, light, turning dark or light after 2 s, style sheet 3 s late, darkened by
// Dark Reader), each opened in five ways (in front, behind and shown 10 s later, with a link that starts the browser, in
// a minimised window, in a window that changes its size), REPEAT times, every time on a site never seen before. Then the
// second visit: no picture from the first one on may show a white part turned black. Then pages that are easily taken
// for something else (ODD). All from pictures of the page.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { sleep, poll, profileDir, launch, connect } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { pixels, lum } from './lib/png.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, ...app] = process.argv.slice(2), REPEAT = +process.env.REPEAT || 5, KIND = process.env.E2E_PROFILE || 'clean';
const ONLY = (process.env.DARK_ONLY || 'front,behind,link,minimised,resized,odd').split(',');
const NAMES = (process.env.DARK_PAGES || 'dark,light,turns,brightens,late,reader').split(',');
const WHITE = '<div id="bar" style="width:300px;height:40px;margin:120px 40px 20px;background:#fff"></div><button style="margin:0 40px;width:200px;height:50px;background:#fff;border:0">button</button>';
const TEXT = '<p>' + 'Some words to fill the page. '.repeat(120) + '</p>', page = (head, body = '') => `<!doctype html>${head}<title>t</title>${body}${WHITE}${TEXT}`;
const PAGES = {
  dark: { html: page('<style>body{margin:0;background:#101418;color:#ddd}</style>'), wait: 2500, dark: true },
  light: { html: page('<style>body{margin:0;background:#fafafa;color:#222}</style>'), wait: 2500, dark: false },
  turns: { html: page('<style>body{margin:0;background:#fafafa;color:#222}body.night{background:#101418;color:#ddd}</style>', '<script>setTimeout(() => document.body.classList.add("night"), 2000)</script>'), wait: 5000, dark: true },
  brightens: { html: page('<style>body{margin:0;background:#101418;color:#ddd}body.day{background:#fafafa;color:#222}</style>', '<script>setTimeout(() => document.body.classList.add("day"), 2000)</script>'), wait: 6000, dark: false },
  late: { html: page('') + '<link rel="stylesheet" href="/late.css">', wait: 6000, dark: true },
  reader: { html: page('<style class="darkreader">html{background:#181a1b!important}body{margin:0;color:#e8e6e3}</style>').replace('<!doctype html>', '<!doctype html><html data-darkreader-mode="dynamic" data-darkreader-scheme="dark">'), wait: 2500, dark: true }
};
/* a page per site, and what is on its first and on its second visit there: true: dark by itself, false: darkened */
const DARKLY = 'body{margin:0;background:#101418;color:#ddd}', LIGHTLY = 'body{margin:0;background:#fff;color:#222}', LAYER = '<div id="layer" style="position:fixed;inset:0;background:rgba(0,0,0,.65)"></div>';
const ODD = {
  hero: { html: page(`<style>${DARKLY}main{height:100vh;background:linear-gradient(rgba(10,10,10,.7),rgba(10,10,10,.7)),url("https://cdn.site.com/2024/a.1.jpg")}</style>`, '<main></main>').replace(WHITE, '').replace('<main></main>', `<main><br>${WHITE}</main>`), dark: true },
  meta: { html: page(`<meta name="color-scheme" content="light dark"><style>:root{color-scheme:light}${LIGHTLY}</style>`), dark: false },
  says: { html: page('<meta name="color-scheme" content="dark">'), dark: true },
  layer: { html: page(`<style>${LIGHTLY}</style>`, LAYER), dark: false, after: 'document.getElementById("layer").remove()' },
  captions: { html: page(`<style>${LIGHTLY}.shade{position:fixed;inset:0;background:linear-gradient(rgba(0,0,0,0),rgb(0,0,0) 90%);opacity:.02}</style>`, '<div class="shade"></div>'), dark: false },   // (a caption's shade over pictures; here all over the page, too thin to see)
  // it says it can be dark, and is white; and a dark layer over a white page that goes by itself, when nobody clicks and nothing else comes
  claims: { html: page(`<style>:root{color-scheme:light dark}${LIGHTLY}</style>`), dark: false },
  splash: { html: page(`<style>${LIGHTLY}</style>`, LAYER.replace('rgba(0,0,0,.65)', '#101418') + '<script>setTimeout(() => layer.remove(), 3500)</script>'), dark: false },
  root: { html: page(`<style>${LIGHTLY}</style>`, `<div id="root">${LAYER.replace('rgba(0,0,0,.65)', '#101418')}</div><script>setTimeout(() => layer.remove(), 3500)</script>`), dark: false },
  // an editor in its dark design: the sheet of paper in it is white, and stays so
  sheet: { html: page(`<style>:root{color-scheme:dark}${DARKLY}</style>`, '<div style="position:fixed;inset:0 12%;background:#fff"></div>'), dark: true },
  none: { html: page('<style>body{margin:0;background:color(srgb none 0.05 0.06)}</style>'), dark: true },
  // Dark Reader's first style, taken away again a moment later: it is switched off for this site
  leaves: { html: page(`<script>(s => { s.className = 'darkreader darkreader--fallback'; s.textContent = 'html,body,body :not(iframe){background-color:#181a1b!important;color:#e8e6e3!important}'; document.head.append(s); setTimeout(() => s.remove(), 900); })(document.createElement('style'))</script><style>${LIGHTLY}</style>`), dark: false }
};
if (KIND === 'heavy') delete ODD.leaves;   // (the real one is there)
const PIC = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const srv = http.createServer((q, r) => {
  if (q.url === '/a.png') { r.setHeader('Content-Type', 'image/png'); return r.end(PIC); }
  if (q.url === '/never') return;
  if (q.url === '/stuck') { r.setHeader('Content-Type', 'text/html'); return r.end(page(`<style>${LIGHTLY}</style><img src="/never">`)); }
  // frames in a light page: one of its site, one of another, one written in place, one of its site in a written one; two you can see through over all of it, with a square each of the colour of their text, and a green one of the page under them
  const box = (n, src) => `<iframe ${src} style="position:fixed;left:${20 + n % 3 * 220}px;top:${n < 3 ? 300 : 410}px;width:200px;height:100px;border:0"></iframe>`;
  // what stands in a frame you can see through, and a few of its own styles in a layer
  if (q.url === '/kinds') { r.setHeader('Content-Type', 'text/html'); return r.end(`<!doctype html><title>t</title><style>@layer base { a { color: inherit } html { color: #a00 } } @layer more { .w { color: #fff } }</style><p id="own">own</p><dialog id="white" open style="background:#fff">x</dialog><dialog id="plain" open>x</dialog><div id="system" style="background:Canvas;color:CanvasText">x</div><a id="layer" class="w" href="/x">x</a><p style="color:#0a0"><a id="green" href="/x">x</a></p>`); }
  if (q.url === '/frames') { r.setHeader('Content-Type', 'text/html'); return r.end(`<!doctype html><title>t</title><style>${LIGHTLY}</style>text${box(0, 'src="/in"')}${box(1, 'src="http://other.frame.test/in"')}${box(2, `srcdoc="<body style='background:#fff'>in</body>"`)}${box(3, `srcdoc="<body style='margin:0'><iframe src='/in' style='width:200px;height:100px;border:0'></iframe></body>"`)}<div style="position:fixed;left:240px;top:410px;width:100px;height:60px;background:#0a0"></div>${['/clear', 'http://other.frame.test/clear?2'].map(u => `<iframe src="${u}" style="position:fixed;inset:0;width:100%;height:100%;border:0;pointer-events:none"></iframe>`).join('')}`); }
  if (q.url === '/in') { r.setHeader('Content-Type', 'text/html'); return r.end('<!doctype html><body style="background:#fff;color:#222">in</body>'); }
  if (/^\/clear/.test(q.url)) { r.setHeader('Content-Type', 'text/html'); return r.end(`<!doctype html><body><div style="position:fixed;left:${/2/.test(q.url) ? 560 : 460}px;top:410px;width:60px;height:60px;background:currentColor"></div></body>`); }
  if (/^app/.test(q.headers.host)) { r.setHeader('Content-Type', 'text/html'); return r.end(page(`<style>${LIGHTLY}body.night{background:#101418;color:#ddd}</style>`, `<script>setTimeout(() => document.body.classList.add('night'), ${{ '/night': 0, '/soon': 1500 }[q.url] ?? 6000})</script>`)); }
  if (q.url === '/plain') { r.setHeader('Content-Type', 'text/html'); return r.end(page(`<style>${LIGHTLY}</style>`)); }
  if (q.url === '/late.css') { setTimeout(() => { r.setHeader('Content-Type', 'text/css'); r.end('body{margin:0;background:#101418;color:#ddd}'); }, 3000); return; }
  const p = PAGES[q.headers.host.split('-')[0]] || ODD[q.headers.host.split('-')[0]]; if (q.url !== '/' || !p) { r.statusCode = 404; return r.end(); }
  r.setHeader('Content-Type', 'text/html'); r.end(p.html);
});
await new Promise(done => srv.listen(0, '127.0.0.1', done));

const dir = profileDir();
await makeProfile(KIND, { dir, tabs: 1, settings: { restoreTabs: false, memorySaverMin: 0 } });
const start = (...args) => launch({ exe, app: app[0], profile: dir, port: 9449, args: [...JSON.parse(process.env.E2E_ARGS || '[]'), '--no-proxy-server', `--host-resolver-rules=MAP *.test 127.0.0.1:${srv.address().port},MAP www.gov.qa 127.0.0.1:${srv.address().port}`, ...args] });
const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const fine = {}, bad = [], anew = [];
const count = (what, good, detail) => { const f = fine[what] = fine[what] || [0, 0]; f[1]++; if (good) f[0]++; else bad.push(`${what}: ${detail}`); };

const AT = `(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2, devicePixelRatio, innerWidth]))(document.getElementById('bar').getBoundingClientRect())`;
const picture = async c => {   // (a window that is just coming back has no picture yet)
  let r; for (let i = 0; i < 10; i++) { r = await c.send('Page.captureScreenshot', { format: 'png' }); if (r.result && r.result.data) return pixels(Buffer.from(r.result.data, 'base64')); await sleep(1000); }
  throw new Error('no picture: ' + JSON.stringify(r.error || r).slice(0, 300) + ' ' + await c.ev('location.href + " " + document.visibilityState + " " + innerWidth'));
};
/* the page as it is now, and the bar over it. -> the colour its white bar should have: white, unless Dark Reader (heavy
   profile) made the page over by itself; then its styles say what it wants, and nothing may change that a second time */
async function judge(b, name, how, host, more) {
  const c = await connect(await b.find(host)), at = await c.val(AT);
  if (typeof at !== 'string') {   // (what is there instead is worth knowing)
    const there = await c.ev(`[location.href, document.readyState, document.visibilityState, (document.body || {}).innerText].join(' ').replace(/\\s+/g, ' ').slice(0, 400)`);
    // (Windows had no room for one more connection, once in some ten thousand pages: none came, dark or light. A new one is opened, and more than one in a whole run is a failure)
    if (more && /ERR_NO_BUFFER_SPACE/.test(there)) { anew.push(`${host}: ${there}`); c.close(); return 'again'; }
    count(`${name}, ${how}: the page is there`, false, `${host} ${at && at.evalError}; ${there}`);
    c.close(); return null;
  }
  const [x, y, d] = JSON.parse(at);
  const style = async () => JSON.parse(await c.ev(`JSON.stringify(getComputedStyle(document.getElementById('bar')).backgroundColor.match(/\\d+/g).slice(0, 3).map(Number))`));
  // (Dark Reader starts when the machine lets it: on a page it is still to come to, up to 10 seconds more)
  if (KIND === 'heavy' && name === 'light') for (let i = 0; i < 20 && lum(await style()) >= 0.25; i++) await sleep(500);
  const p = await picture(c), want = KIND === 'heavy' ? await style() : [255, 255, 255], white = p.at(x * d, y * d), ground = p.at(x * d, (y - 60) * d), edge = p.at(p.width / 2, 8 * d); c.close();
  if (KIND === 'heavy' && name === 'light') count('Dark Reader itself made the light page over', lum(want) < 0.25, `${host} bar's style ${want}`);
  if (PAGES[name].dark) count(`${name}, ${how}: white parts stay white`, far(white, want) <= 14 && lum(ground) < 0.25, `${host} bar ${white} (its style: ${want}), page ${ground}`);
  else count(`${name}, ${how}: darkened`, lum(ground) < 0.25, `${host} page ${ground}`);
  await sleep(1000);
  const tb = await b.toolbar(), tint = await tb.ev(`document.body.classList.contains('tinted') ? getComputedStyle(document.documentElement).getPropertyValue('--tint') : ''`); tb.close();
  const t = (tint.match(/\d+/g) || []).map(Number);
  count(`the bar's colour, ${how}`, t.length === 3 && far(t, edge) <= 12 && lum(t) <= 0.6, `${host} bar ${tint}, page's edge ${edge}`);
  return want;
}
/* the second visit: every picture of the first moments */
async function again(b, host, want) {
  const c = await connect(await b.find(host)), [x, y, d] = JSON.parse(await c.ev(AT)), shots = [];
  c.on(m => { if (m.method === 'Page.screencastFrame') { shots.push(m.params.data); c.send('Page.screencastFrameAck', { sessionId: m.params.sessionId }); } });
  await c.send('Page.enable'); await c.send('Page.navigate', { url: 'about:blank' }); await sleep(300);
  await c.send('Page.startScreencast', { format: 'png' }); const old = shots.length;
  c.send('Page.navigate', { url: `http://${host}/` }); await sleep(900); await c.send('Page.stopScreencast');
  const seen = shots.slice(old).map(s => { const p = pixels(Buffer.from(s, 'base64')); return [p.at(x * d, y * d), p.at(x * d, (y - 60) * d)]; });
  c.close();
  // (before the page's first picture there is only the empty ground; Dark Reader takes its own time in the first second)
  const flipped = seen.filter(([w, g]) => far(w, want) > 25 && far(w, g) > 6);
  count('second visit: right from the first picture', seen.length > 0 && !flipped.length && (KIND === 'heavy' || seen.some(([w]) => far(w, want) <= 25)), `${host} ${seen.length} pictures, ${JSON.stringify(flipped.slice(0, 2))}`);
}
// (the stand-in for a page of Dark Reader is for the profile without it: the real one cleans its marks away)
const names = NAMES.filter(n => KIND !== 'heavy' || n !== 'reader'), hostOf = (name, how, i) => `${name}-${how}-${i}.dark${i}${how}.test`, url = h => `http://${h}/`;
const win = async (b, cmd) => { const tb = await b.toolbar(); await tb.ev(`ui.send('win', '${cmd}'), 1`); tb.close(); };

let b = start(); await b.firstPage(); await sleep(6000);
for (let i = 0; i < REPEAT; i++) for (const name of names) {
  for (const how of ['front', 'minimised', 'resized'].filter(h => ONLY.includes(h))) for (let turn = 0, want = 'again'; want === 'again'; turn++) {
    const host = hostOf(name, how, i + 10000 * turn);
    if (how === 'minimised') { await b.go(url(host)); await win(b, 'min'); await sleep(PAGES[name].wait); b.open(''); await sleep(1500); }
    else if (how === 'resized') { await b.go(url(host)); for (let k = 0; k < 4; k++) { await sleep(250); await win(b, 'max'); } }
    else await b.go(url(host));
    await sleep(PAGES[name].wait); want = await judge(b, name, how, host, turn < 2);
    if (want && want !== 'again' && how === 'front' && PAGES[name].dark) await again(b, host, want);
    const tb = await b.toolbar(); await tb.ev(`ui.send('tab', 'close', S.activeId), 1`); tb.close(); await sleep(500);
  }
}
if (ONLY.includes('behind')) for (let i = 0; i < REPEAT; i++) {
  const front = await b.toolbar(), first = await front.ev('S.activeId'), hosts = names.map(n => hostOf(n, 'behind', i));
  // (a new tab opens in front: the page that was there is shown again at once)
  for (const h of hosts) { await front.ev(`ui.send('tab', 'go', { text: '${url(h)}', newTab: true }), 1`); await front.ev(`ui.send('tab', 'activate', ${first}), 1`); }
  await sleep(10000);
  for (const [k, h] of hosts.entries()) {
    await front.ev(`ui.send('tab', 'activate', S.tabs.find(t => t.url.includes('${h}')).id), 1`); await sleep(2500);
    await judge(b, names[k], 'behind', h);
  }
  await front.ev(`S.tabs.filter(t => t.id !== ${first}).forEach(t => ui.send('tab', 'close', t.id)), 1`); front.close(); await sleep(500);
}
// a page that has settled is left in peace
if (ONLY.includes('front')) {
  const host = 'dark-calm-0.calm.test'; await b.go(url(host)); await sleep(35000);   // (empty ad slots are looked for in the first 30 seconds)
  const c = await connect(await b.find(host)); await c.send('Performance.enable');
  const ran = async () => (await c.send('Performance.getMetrics')).result.metrics.find(m => m.name === 'ScriptDuration').value;
  const from = await ran(); await sleep(60000); const ms = 1000 * (await ran() - from); c.close();
  ok('nothing runs in a page that has settled, for a minute', ms < 1, `${ms.toFixed(2)} ms of scripts`);
}
if (ONLY.includes('odd')) {
  /* how light the ground is, and the white bar on it */
  const see = async (host, ms) => { await sleep(ms); const t = await b.find(host, 6); if (!t) throw new Error(`${host} is not open: ${(await b.targets()).map(t => t.url)}`); const c = await connect(t), p = await picture(c), at = await c.ev(`!!document.getElementById('bar') && ${AT}`), [x, y, d] = at ? JSON.parse(at) : [20, 60, 1]; c.close(); return { ground: lum(p.at(20 * d, (at ? y - 60 : y) * d)), bar: at ? lum(p.at(x * d, y * d)) : 0 }; };
  const right = (o, s) => s.ground < 0.25 && (KIND === 'heavy' || (o.dark ? s.bar > 0.9 : s.bar < 0.4)), say = s => `ground ${s.ground.toFixed(2)}, white bar ${s.bar.toFixed(2)}`;
  for (const [name, o] of Object.entries(ODD)) for (const visit of ['first', 'second']) {
    const host = `${name}-odd.${name}.test`; await b.go(url(host)); let s = await see(host, name === 'layer' && visit === 'first' ? 3500 : 5500);
    if (o.after) { const c = await connect(await b.find(host)); await c.ev(o.after); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 5, y: 5, button: 'left', clickCount: 1 }); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 5, y: 5, button: 'left', clickCount: 1 }); c.close(); s = await see(host, 5000); }
    count(`${name}, ${visit} visit`, right(o, s), say(s));
  }
  // an app that was dark the last time, and whose own dark comes with its scripts, six seconds late (Google Drive): not white until then, and its own colours after that
  if (KIND !== 'heavy') { const host = 'app-odd.app.test'; await b.go(`http://${host}/night`); await see(host, 4000); await b.go(url(host)); const first = await see(host, 2500), then = await see(host, 5000); await b.go(`http://${host}/soon`); const soon = await see(host, 2400); count('an app whose own dark comes after a second and a half has its own colours at once', right({ dark: true }, soon), say(soon)); count('an app whose own dark comes late is not white until then', first.ground < 0.25, say(first)); count('…and has its own colours after that', right({ dark: true }, then), say(then)); }
  // a picture's own page (Chromium shows it on black) says nothing about its site
  await b.go('http://pic-odd.pic.test/a.png'); await sleep(2500); await b.go('http://pic-odd.pic.test/plain'); let s = await see('pic-odd.pic.test/plain', 1500); count('a light page after a picture of the same site', right({ dark: false }, s), say(s));
  // a light page of a site known to be dark that never finishes loading
  const host = 'dark-stuck.stuck.test'; await b.go(url(host)); await sleep(3000); await b.go(`http://${host}/stuck`); s = await see(host + '/stuck', 9000); count('a light page of a dark site, still loading', right({ dark: false }, s), say(s));
  // opened by a page: a link with target=_blank, and a window with a size
  for (const [how, open] of [['a new tab', `(a => { a.href = 'http://dark-tab.stuck.test/'; a.target = '_blank'; document.body.append(a); a.click(); })(document.createElement('a')), 1`], ['a popup window', `window.open('http://dark-pop.stuck.test/', '', 'width=500,height=400'), 1`]]) {
    const c = await connect(await b.find(host + '/stuck')); await c.ev(open, true, true); c.close(); const at = how === 'a new tab' ? 'dark-tab.stuck.test' : 'dark-pop.stuck.test'; s = await see(at, 3500); { const c = await connect(await b.find(at)); s.is = await c.ev(`[getComputedStyle(document.documentElement).colorScheme, innerWidth, innerHeight, document.visibilityState, performance.getEntriesByType('paint').length].join()`); c.close(); } count(`opened by a page in ${how}`, right({ dark: true }, s), `${say(s)} (${s.is})`);
  }
  // "This site" in the menu, on a site whose name is www. and a public suffix (gov.qa): the page, every frame in it, and after a reload
  if (KIND !== 'heavy') {
    const at = 'www.gov.qa/frames', press = async tb => { const own = !tb; tb ||= await b.toolbar(); await tb.ev(`ui.send('tab', 'darkSite'), 1`); if (own) tb.close(); };
    const spots = async t => { const c = await connect(t || await b.find(at)), p = await picture(c), d = await c.ev('devicePixelRatio'); c.close(); return [[600, 100], [120, 370], [340, 370], [560, 370], [120, 440], [290, 440], [490, 440], [590, 440]].map(([x, y]) => +lum(p.at(x * d, y * d)).toFixed(2)); };
    const all = (l, light) => l.slice(0, 5).every(v => (light ? v > 0.95 : v < 0.25)) && (light ? Math.abs(l[5] - 0.39) < 0.03 && l.slice(6).every(v => v < 0.05) : l[5] > l[0] + 0.05), test = (what, l, light) => count(`This site: ${what}`, all(l, light), `page, own frame, other site's frame, written frame, own frame in a written one, the page's square under the clear frames, theirs: ${l}`);
    const reload = async t => { const c = await connect(t || await b.find(at)); await c.send('Page.reload'); c.close(); await sleep(3500); };
    const again = async () => { const c = await connect(await b.find(at)); await c.ev(`document.querySelectorAll('iframe[src]').forEach(f => f.src = f.src), 1`); c.close(); await sleep(2500); };   // (frames that are opened later)
    await b.go(`http://${at}`); await sleep(3500); test('darkened by itself', await spots(), false);
    await press(); await sleep(1200); test('as it was made, frames too', await spots(), true);
    { const c = await connect(await b.find(at)); await c.ev(`document.body.append(Object.assign(document.createElement('iframe'), { id: 'kinds', src: '/kinds', style: 'position:fixed;right:0;top:0;width:200px;height:300px' })), 1`); await sleep(1500);
      const got = await c.val(`(D => Object.fromEntries([...D.querySelectorAll('[id]')].map(e => [e.id, (s => s.color + (e.id === 'own' || e.href ? '' : ' on ' + s.backgroundColor))(D.defaultView.getComputedStyle(e))])))(kinds.contentDocument)`), [K, W] = ['rgb(0, 0, 0)', 'rgb(255, 255, 255)']; await c.ev('kinds.remove(), 1'); c.close();
      count('This site: what stands in a clear frame has the colours of a light page', JSON.stringify(got) === JSON.stringify({ own: 'rgb(170, 0, 0)', white: `${K} on ${W}`, plain: `${K} on ${W}`, system: `${K} on ${W}`, layer: W, green: 'rgb(0, 170, 0)' }), JSON.stringify(got)); } await again(); test('…and frames opened after that', await spots(), true); await reload(); test('…and after a reload', await spots(), true);
    { const had = (await b.targets()).map(t => t.id), c = await connect(await b.find(at)); await c.ev(`window.open(location.href, '', 'width=720,height=480'), 1`, true); c.close(); await sleep(3500);
      const pop = (await b.targets()).find(t => !had.includes(t.id) && t.url.includes(at)); test('in a popup window of it too', await spots(pop), true); const p = await connect(pop); await p.ev('window.close(), 1').catch(() => {}); p.close(); await sleep(500); }
    await press(); await sleep(1200); test('darkened again', await spots(), false); await again(); test('…and frames opened after that, darkened', await spots(), false); await reload(); test('…and after a reload, darkened', await spots(), false);
    // a private window: its choice stays in it
    const old = (await b.targets()).map(t => t.id); { const tb = await b.toolbar(); await tb.ev(`ui.send('tab', 'incognito'), 1`); tb.close(); } await sleep(3000);
    const privBar = (await b.targets()).find(t => !old.includes(t.id) && t.url.includes('ui/toolbar.html')), privId = privBar.id, priv = await connect(privBar); await priv.ev(`ui.send('tab', 'go', { text: 'http://${at}', newTab: false }), 1`); await sleep(4000);
    const pt = async () => (await b.targets()).find(t => !old.includes(t.id) && t.url.includes(at)); await press(priv); await sleep(1200);
    test('in a private window', await spots(await pt()), true); await reload(await pt()); test('…and after a reload there', await spots(await pt()), true);
    // a tab of it dragged out into a window of its own
    await priv.ev(`ui.send('tab', 'go', { text: 'http://dark-tab.stuck.test/', newTab: true }), 1`); await sleep(1500); await priv.ev(`ui.send('tab:dragout', { id: S.tabs.find(t => t.url.includes('${at}')).id, offX: 100 }), 1`); await sleep(400); await priv.ev(`ui.send('tab:dragend', {}), 1`); await sleep(1500);
    count('This site: the tab has its own window', (await b.targets()).filter(t => !old.includes(t.id) && t.url.includes('ui/toolbar.html')).length === 2, ''); await reload(await pt()); test('in a private window of its own', await spots(await pt()), true);
    const normal = await connect((await b.targets()).find(t => old.includes(t.id) && t.url.includes(at))); await normal.send('Page.reload'); normal.close(); await sleep(3500);
    test('the other window does not know', await spots((await b.targets()).find(t => old.includes(t.id) && t.url.includes(at))), false); await sleep(1500);
    const kept = (() => { try { return fs.readFileSync(path.join(dir, 'dark-sites.json'), 'utf8'); } catch (e) { return ''; } })(); count('This site: nothing of it on the disk', !/"light"/.test(kept), kept.slice(0, 200));
    await priv.ev(`ui.send('win', 'close'), 1`); priv.close(); { const own = (await b.targets()).find(t => !old.includes(t.id) && t.url.includes('ui/toolbar.html') && t.id !== privId); if (own) { const c = await connect(own); await c.ev(`ui.send('win', 'close'), 1`); c.close(); } } await sleep(1000);
  }
}
await b.quit();
if (ONLY.includes('link')) for (let i = 0; i < REPEAT; i++) for (const name of names) {
  const host = hostOf(name, 'link', i); b = start(url(host));
  await b.find(host); await sleep(PAGES[name].wait + 1500); await judge(b, name, 'link', host); await b.quit(); await sleep(1000);
}
srv.close();
for (const [what, [good, all]] of Object.entries(fine)) ok(what, good === all, `${good} of ${all}`);
ok('hardly a page had to be opened anew', anew.length < 2, `${anew.length} ${anew.join('; ')}`.trim());
if (bad.length) console.log(bad.slice(0, 40).join('\n'));
process.exit(report(`dark websites, ${KIND}`, bad.slice(0, 40).join('\n')));
