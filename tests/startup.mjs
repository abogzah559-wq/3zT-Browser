// Opening 3zT with a link while it is closed, many times over: what loads, what is in place for the first page, and
// what is left running afterwards.
//   node tests/startup.mjs <3zT.exe | electron> [app folder]      ROUNDS (default 20)
//
// Each round, with a session of 8 tabs:
//   - the link is the only website that loads in the first 5 seconds
//   - an extension's script runs in that first page, and nothing is requested from a host that is only in the full
//     block lists
//   - a tab opened behind it lays its page out for a real width
//   - 5 seconds after closing, no process is left; at the end nothing new starts with Windows
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, poll, profileDir, freshProfile, launch, connect } from './lib/browser.mjs';
import { ok, report } from './lib/report.mjs';

const WIN = process.platform === 'win32', [exe, ...app] = process.argv.slice(2), ROUNDS = +process.env.ROUNDS || 20;
const { AdBlocker } = createRequire(import.meta.url)(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'adblock.js'));

/* the websites: every name under .test is this server */
let seen = { pages: [], ads: 0, told: {} };
const PAGE = `<!doctype html><title>page</title><script src="http://only-in-the-list.test/ad.js"></script><a id="a" href="/behind" style="font-size:60px">behind</a>
<script>const tell = v => fetch('/tell?' + new URLSearchParams(v));
addEventListener('DOMContentLoaded', () => tell({ page: location.pathname, width: innerWidth, script: document.documentElement.dataset.marker || '' }));</script>`;
const srv = http.createServer((q, r) => {
  let u; try { u = new URL(q.url, 'http://' + q.headers.host); } catch (e) { r.statusCode = 400; return r.end(); }
  if (u.hostname === 'only-in-the-list.test') { seen.ads++; r.setHeader('Content-Type', 'text/javascript'); return r.end(''); }
  if (u.pathname === '/tell') { const v = Object.fromEntries(u.searchParams); seen.told[v.page] = v; return r.end(); }
  if (!/text\/html/.test(q.headers.accept)) { r.statusCode = 404; return r.end(); }
  seen.pages.push(u.pathname); r.setHeader('Content-Type', 'text/html'); r.end(PAGE);
});
await new Promise(done => srv.listen(0, '127.0.0.1', done));

/* somebody with 8 open tabs, an extension and the full block lists */
const dir = profileDir(), ext = path.join(dir, 'extensions', 'marker');
const settings = { extensions: [ext], extPatchLevel: 4, extImported: true, bookmarksImported: true, favImported: true, ntpImported: true, mergedExt: true, restoreTabs: true };
const session = { windows: [{ bounds: { x: 60, y: 40, width: 1200, height: 700 }, active: 7, tabs: Array.from({ length: 8 }, (_, i) => ({ url: `http://site.test/tab${i}`, title: 'Tab ' + i })) }] };
await freshProfile({ 'settings.json': settings, 'session.json': session });
fs.mkdirSync(ext, { recursive: true });
fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Marker', version: '1.0', action: { default_popup: 'own.html' }, content_scripts: [{ matches: ['http://*/*'], js: ['mark.js'], run_at: 'document_start' }] }));
fs.writeFileSync(path.join(ext, 'mark.js'), 'document.documentElement.dataset.marker = "here";'); fs.writeFileSync(path.join(ext, 'own.html'), '<!doctype html><title>own</title><p>own page</p>');
const lists = new AdBlocker(path.join(dir, 'adblock')); await lists.load();
await lists.refresh(async () => new Response(Array.from({ length: 12000 }, (_, i) => `||host${i}.example^`).join('\n') + '\n||only-in-the-list.test^\n'), true);

const RUN = ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce'];
const autoStart = () => (WIN ? RUN.map(k => { try { return execFileSync('reg', ['query', k], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) { return ''; } }).join('\n')
  + execFileSync('powershell', ['-NoProfile', '-Command', "Get-ScheduledTask | Where-Object { $_.TaskName -match '3zT' } | ForEach-Object TaskName; Get-ChildItem ([Environment]::GetFolderPath('Startup')) -Name"]).toString() : '');
const before = autoStart(), fine = { alone: 0, script: 0, list: 0, width: 0, gone: 0 }, bad = [];
const count = (what, good, detail) => { if (good) fine[what]++; else bad.push(`round ${round} ${what}: ${detail}`); };
let round = 1;
for (; round <= ROUNDS; round++) {
  fs.writeFileSync(path.join(dir, 'session.json'), JSON.stringify(session));
  seen = { pages: [], ads: 0, told: {} };
  const b = launch({ exe, app: app[0], port: 9448, args: [...JSON.parse(process.env.E2E_ARGS || '[]'), '--no-proxy-server', `--host-resolver-rules=MAP *.test 127.0.0.1:${srv.address().port}`, 'http://site.test/first'] });
  // (the very first start of all can take longer than that on a busy machine)
  await sleep(5000); const t = await poll(() => seen.told['/first'], 20000, 100) || {};
  count('alone', seen.pages.join() === '/first', seen.pages.join(' ') || 'nothing loaded');
  count('script', t.script === 'here', JSON.stringify(t)); count('list', !seen.ads && t.page, `${seen.ads} request(s)`);
  // a click with Ctrl opens the link behind the page
  const c = await connect(await b.find('/first')), at = JSON.parse(await c.ev('(r => JSON.stringify({ x: r.x + 20, y: r.y + 20 }))(document.getElementById("a").getBoundingClientRect())'));
  for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1, modifiers: 2 });
  const back = await poll(() => seen.told['/behind'], 5000, 100); c.close();
  count('width', back && +back.width > 1000, JSON.stringify(back));
  const all = b.tree().map(p => p.pid);
  const alone = await b.quit(); await sleep(5000);
  const left = all.filter(pid => { try { process.kill(pid, 0); return true; } catch (e) { return false; } });
  count('gone', alone && !left.length, alone ? left.length + ' left' : 'had to be ended');
}
/* addresses typed wrong that Chromium refuses: the page of last time, or the link it is started with */
for (const [what, url, link] of [['the last page', 'http://site.test:99999/'], ['the last page', 'http://exa mple.test/x'], ['the last page', 'http://[bad'], ['a link', '', 'http://%%%/']]) {
  const tabs = [{ url: 'http://site.test/tab0', title: 'Tab 0' }, { url: url || 'http://site.test/tab1', title: 'Tab 1' }];
  fs.writeFileSync(path.join(dir, 'session.json'), JSON.stringify({ windows: [{ ...session.windows[0], active: 1, tabs }] }));
  seen = { pages: [], ads: 0, told: {} };
  const b = launch({ exe, app: app[0], port: 9448, args: [...JSON.parse(process.env.E2E_ARGS || '[]'), '--no-proxy-server', `--host-resolver-rules=MAP *.test 127.0.0.1:${srv.address().port}`, ...(link ? [link] : [])] });
  const t = await b.find('ui/toolbar.html', 40), bar = t && await connect(t), n = bar && await poll(() => bar.ev('typeof S === "object" && S.tabs && S.tabs.length'), 10000, 200);
  if (bar) await bar.ev(`ui.send('tab', 'go', { text: 'http://site.test/good', newTab: true }), 1`);
  const works = bar && await poll(() => seen.told['/good'], 10000, 100), after = bar && await poll(() => bar.ev('S.tabs.length === ' + (n + 1)), 5000, 200);
  if (bar) bar.close(); await b.quit();
  ok(`an address that is not one, ${what} (${url || link}): the window opens with its tabs, and websites load`, n >= 2 && works && after, `window ${!!bar}, tabs ${n}, a website ${!!works}, its tab ${!!after}`);
}
/* an extension's own page closes itself, also after it has gone on inside itself: its small window, and a tab */
{
  fs.writeFileSync(path.join(dir, 'session.json'), JSON.stringify({ windows: [{ ...session.windows[0], active: 0, tabs: [{ url: 'http://site.test/tab0', title: 'Tab 0' }] }] }));
  const b = launch({ exe, app: app[0], port: 9448, args: [...JSON.parse(process.env.E2E_ARGS || '[]'), '--no-proxy-server', `--host-resolver-rules=MAP *.test 127.0.0.1:${srv.address().port}`] });
  const bar = await connect(await b.find('ui/toolbar.html', 40)), own = u => /^chrome-extension:.*own\.html/.test(u), done = [];
  const id = await poll(() => bar.ev(`ui.invoke('ext:list').then(l => (l.find(x => x.name === 'Marker') || {}).id)`), 10000, 200);
  for (const [open, on] of [['small', ''], ['small', `location.hash = '#two'`], ['small', `history.pushState(1, '', '#three')`], ['window', ''], ['tab', `location.hash = '#two'`]]) {
    if (open === 'window') { await bar.ev(`ui.send('tab', 'go', { text: 'chrome-extension://${id}/own.html', newTab: true }), 1`); const from = await connect(await b.find(own, 20)); await sleep(500); await from.ev(`window.open('own.html?window', '', 'width=300,height=300'), 1`, true); from.close(); }
    else if (open === 'small') await bar.ev(`ui.send('ext:popup', { id: '${id}', rect: { x: 300, y: 10, w: 30, h: 30 } }), 1`);   // ('tab': the one that opened the window)
    const mine = u => own(u) && u.includes('?window') === (open === 'window'), t = await b.find(mine, 20); if (!t) { done.push(open + ' never opened'); continue; }
    const c = await connect(t); await sleep(500); await c.ev(on || '1', true); await sleep(300); await c.ev('window.close(), 1'); c.close();
    done.push(await poll(async () => !(await b.targets()).some(x => mine(x.url)), 4000) ? '' : `${open} after "${on}" stays`);
  }
  await poll(() => bar.ev('S.tabs.length === 1'), 4000, 100); const tabs = await bar.ev('S.tabs.length'), which = await bar.ev('S.tabs.map(t => t.url).join(" ")'); bar.close(); await b.quit();
  ok("an extension's own page can close itself: its small window, a window it has opened, and a tab", !!id && !done.some(Boolean) && tabs === 1, done.filter(Boolean).join(', ') || `${tabs} tab(s) left: ${which}`);
}
srv.close();
const all = (what, name) => ok(name, fine[what] === ROUNDS, `${fine[what]} of ${ROUNDS}`);
all('alone', 'start with a link: only the link loads, the 8 tabs of last time sleep');
all('script', 'start with a link: an extension\'s script runs in the first page');
all('list', 'start with a link: the first page requests nothing from a host of the full block lists');
all('width', 'a tab opened behind the page has a real width when its page is ready');
all('gone', 'it closes by itself, and 5 seconds later no process is left');
ok('nothing starts with Windows', autoStart() === before);
process.exit(report('startup', bad.slice(0, 20).join('\n')));
