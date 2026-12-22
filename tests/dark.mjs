// Dark websites keep their own colours, light ones are darkened, and the bar above never stays white over a dark page.
//   node tests/dark.mjs <3zT.exe | electron> [app folder]      REPEAT (default 5), E2E_PROFILE clean | heavy
//
// Five local pages (dark without saying so, light, turning dark after 2 s, style sheet 3 s late, darkened by Dark
// Reader), each opened in five ways (in front, behind and shown 10 s later, with a link that starts the browser, in a
// minimised window, in a window that changes its size), REPEAT times, every time on a site never seen before. Then the
// second visit: no picture from the first one on may show a white part turned black. All from pictures of the page.
import http from 'node:http';
import { sleep, poll, profileDir, launch, connect } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { pixels, lum } from './lib/png.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, ...app] = process.argv.slice(2), REPEAT = +process.env.REPEAT || 5, KIND = process.env.E2E_PROFILE || 'clean';
const ONLY = (process.env.DARK_ONLY || 'front,behind,link,minimised,resized').split(',');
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
const srv = http.createServer((q, r) => {
  if (q.url === '/late.css') { setTimeout(() => { r.setHeader('Content-Type', 'text/css'); r.end('body{margin:0;background:#101418;color:#ddd}'); }, 3000); return; }
  const p = PAGES[q.headers.host.split('-')[0]]; if (q.url !== '/' || !p) { r.statusCode = 404; return r.end(); }
  r.setHeader('Content-Type', 'text/html'); r.end(p.html);
});
await new Promise(done => srv.listen(0, '127.0.0.1', done));

const dir = profileDir();
await makeProfile(KIND, { dir, tabs: 1, settings: { restoreTabs: false, memorySaverMin: 0 } });
const start = (...args) => launch({ exe, app: app[0], profile: dir, port: 9449, args: [...JSON.parse(process.env.E2E_ARGS || '[]'), '--no-proxy-server', `--host-resolver-rules=MAP *.test 127.0.0.1:${srv.address().port}`, ...args] });
const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const fine = {}, bad = [];
const count = (what, good, detail) => { const f = fine[what] = fine[what] || [0, 0]; f[1]++; if (good) f[0]++; else bad.push(`${what}: ${detail}`); };

const AT = `(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2, devicePixelRatio, innerWidth]))(document.getElementById('bar').getBoundingClientRect())`;
const picture = async c => {   // (a window that is just coming back has no picture yet)
  let r; for (let i = 0; i < 10; i++) { r = await c.send('Page.captureScreenshot', { format: 'png' }); if (r.result && r.result.data) return pixels(Buffer.from(r.result.data, 'base64')); await sleep(1000); }
  throw new Error('no picture: ' + JSON.stringify(r.error || r).slice(0, 300) + ' ' + await c.ev('location.href + " " + document.visibilityState + " " + innerWidth'));
};
/* the page as it is now, and the bar over it. -> the colour its white bar should have: white, unless Dark Reader (heavy
   profile) made the page over by itself; then its styles say what it wants, and nothing may change that a second time */
async function judge(b, name, how, host) {
  const c = await connect(await b.find(host)), [x, y, d] = JSON.parse(await c.ev(AT)), p = await picture(c), want = KIND === 'heavy' ? JSON.parse(await c.ev(`JSON.stringify(getComputedStyle(document.getElementById('bar')).backgroundColor.match(/\\d+/g).slice(0, 3).map(Number))`)) : [255, 255, 255], white = p.at(x * d, y * d), ground = p.at(x * d, (y - 60) * d), edge = p.at(p.width / 2, 8 * d); c.close();
  if (PAGES[name].dark) count(`${name}, ${how}: white parts stay white`, far(white, want) <= 14 && lum(ground) < 0.25, `${host} bar ${white} (its style: ${want}), page ${ground}`);
  else count(`${name}, ${how}: darkened`, lum(ground) < 0.25, `${host} page ${ground}`);
  await sleep(1000);
  const tb = await b.toolbar(), tint = await tb.ev(`document.body.classList.contains('tinted') ? getComputedStyle(document.documentElement).getPropertyValue('--tint') : ''`); tb.close();
  const t = (tint.match(/\d+/g) || []).map(Number);
  count(`the bar's colour, ${how}`, !t.length || (far(t, edge) <= 12 && lum(t) <= 0.6), `${host} bar ${tint}, page's edge ${edge}`);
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
  count('second visit: right from the first picture', !flipped.length && (KIND === 'heavy' || seen.some(([w]) => far(w, want) <= 25)), `${host} ${seen.length} pictures, ${JSON.stringify(flipped.slice(0, 2))}`);
}
const names = Object.keys(PAGES), hostOf = (name, how, i) => `${name}-${how}-${i}.dark${i}${how}.test`, url = h => `http://${h}/`;
const win = async (b, cmd) => { const tb = await b.toolbar(); await tb.ev(`ui.send('win', '${cmd}'), 1`); tb.close(); };

let b = start(); await b.firstPage(); await sleep(6000);
for (let i = 0; i < REPEAT; i++) for (const name of names) {
  for (const how of ['front', 'minimised', 'resized'].filter(h => ONLY.includes(h))) {
    const host = hostOf(name, how, i);
    if (how === 'minimised') { await b.go(url(host)); await win(b, 'min'); await sleep(PAGES[name].wait); b.open(''); await sleep(1500); }
    else if (how === 'resized') { await b.go(url(host)); for (let k = 0; k < 4; k++) { await sleep(250); await win(b, 'max'); } }
    else await b.go(url(host));
    await sleep(PAGES[name].wait); const want = await judge(b, name, how, host);
    if (how === 'front' && PAGES[name].dark) await again(b, host, want);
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
await b.quit();
if (ONLY.includes('link')) for (let i = 0; i < REPEAT; i++) for (const name of names) {
  const host = hostOf(name, 'link', i); b = start(url(host));
  await b.find(host); await sleep(PAGES[name].wait + 1500); await judge(b, name, 'link', host); await b.quit(); await sleep(1000);
}
srv.close();
for (const [what, [good, all]] of Object.entries(fine)) ok(what, good === all, `${good} of ${all}`);
if (bad.length) console.log(bad.slice(0, 40).join('\n'));
process.exit(report(`dark websites, ${KIND}`, bad.slice(0, 40).join('\n')));
