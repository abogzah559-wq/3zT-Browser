// Extensions in the real browser, with stand-ins on this computer for the Chrome Web Store and Google's update server:
// installing and removing from the store's page, an update, what is saved in `storage.sync`, and who the store's page answers.
//   node tests/webstore.mjs <3zT.exe | electron> [app folder] [the app folder of the release before]
// With a release before, the extensions are installed and used in that one first, and it is ended from outside, as by an
// installer; then this version opens the same profile.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sleep, poll, profileDir, freshProfile, launch, connect } from './lib/browser.mjs';
import { maker, pack } from './lib/crx.mjs';
import { serve } from './lib/https.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, app, before] = process.argv.slice(2), STORE = 'https://chromewebstore.google.com', UPDATES = 'https://clients2.google.com/service/update2/crx';
const list = d => { try { return fs.readdirSync(d); } catch (e) { return []; } };

/* the extensions: one with its worker in a folder, that saves in both places; one that the store offers; one whose new
   version does not load, and whose worker says which storage it was given */
const PAGE = '<!doctype html><html><head><title>own</title></head><body><script src="/own.js"></script></body></html>';
const keeper = version => ({ 'manifest.json': { manifest_version: 3, name: 'Keeper', version, update_url: UPDATES, permissions: ['storage'], background: { service_worker: 'js/bg.js' } }, 'own.html': PAGE,
  'own.js': 'areas = []; chrome.storage.onChanged.addListener((c, area) => areas.push(area + ":" + Object.keys(c)));', 'js/lib.js': 'self.LIB = "with its library";', 'js/bg.js': `importScripts('lib.js'); chrome.storage.local.set({ worker: '${version} ' + LIB });` });
const plain = (name, version, more) => ({ 'manifest.json': { manifest_version: 3, name, version, update_url: UPDATES, ...more }, 'own.html': PAGE, 'own.js': '', 'a.js': '' });
const K = maker(), N = maker(), S = maker(), many = maker(), wanted = { content_scripts: [{ matches: ['https://*.site.test/*'], js: ['a.js'] }], permissions: ['storage'] };
const steady = { ...plain('Steady', '1.0', { permissions: ['storage'], background: { service_worker: 'bg.js' } }), 'bg.js': 'chrome.storage.local.set({ one: chrome.storage.sync === chrome.storage.local });' };
/* one that follows where pages go: Electron has no chrome.webNavigation (src/ext-nav.js), nor the first things its worker asks for */
const F = maker(), follower = { ...plain('Follower', '1.0', { permissions: ['storage', 'tabs', 'webNavigation', 'bookmarks', 'notifications'], host_permissions: ['<all_urls>'], background: { service_worker: 'bg.js' } }), 'bg.js': `
  chrome.bookmarks.onCreated.addListener(() => {}); chrome.notifications.create({ type: 'basic' });
  const log = [], add = x => { log.push(x); chrome.storage.local.set({ log }); }, at = u => new URL(u).pathname + new URL(u).hash;
  for (const k of ['Committed', 'Completed', 'HistoryStateUpdated', 'ReferenceFragmentUpdated']) chrome.webNavigation['on' + k].addListener(d => add([k, d.frameId ? 'frame' : 'page', d.parentFrameId, at(d.url)].join(' ')), { url: [{ hostSuffix: 'news.test', pathPrefix: '/follow' }] });
  chrome.webNavigation.onCommitted.addListener(() => add('of another site'), { url: [{ hostEquals: 'elsewhere.test' }] });
  chrome.tabs.onUpdated.addListener((id, now) => { if (now.url && /follow/.test(now.url)) add('tab ' + at(now.url)); });
  chrome.runtime.onMessage.addListener((m, s, answer) => { if (m !== 'frames') return add('a message that is not for it'); chrome.tabs.query({}).then(l => chrome.webNavigation.getAllFrames({ tabId: l.find(t => /follow/.test(t.url)).id })).then(l => answer(l.map(f => [at(f.url), f.parentFrameId === -1 ? 'no parent' : at(l.find(p => p.frameId === f.parentFrameId).url)].join(' in ')).sort())); return true; });` };
const files = { [F.id]: pack(F, follower), [K.id]: pack(K, keeper('1.0')), [N.id]: pack(N, plain('New one', '3.0', wanted)), [S.id]: pack(S, steady), [many.id]: pack(many, { ...plain('Many', '1.0', { permissions: ['storage'] }) }) }, updates = {};
const offer = (m, version, f) => { files[m.id + version] = pack(m, f); updates[m.id] = { status: 'ok', manifest: { version, packages: { package: [{ name: 'x.crx', hash_sha256: crypto.createHash('sha256').update(files[m.id + version]).digest('hex') }] } }, urls: { url: [{ codebase: `https://crx.test/${m.id}${version}` }] } }; };

/* the store's page: two buttons, as the real one asks for things; ?alone: without a click */
const SHOP = `<!doctype html><title>store</title><button id=add><span>Add to Chrome</span></button><button id=del>Remove</button><script>
const said = [], q = new URLSearchParams(location.search), id = q.get('id'), W = chrome.webstorePrivate, M = chrome.management;
const add = () => W && W.beginInstallWithManifest3({ id, manifest: q.get('m') || '{}', localizedName: q.get('n'), iconUrl: location.origin + '/icon' }, r => said.push('install ' + r));
const del = () => M && M.uninstall && M.uninstall(id, { showConfirmDialog: true }, () => said.push('removed ' + !(chrome.runtime.lastError)));
document.getElementById('add').onclick = add; document.getElementById('del').onclick = del;
const heard = (x, more) => said.push('installed ' + x.id + ' ' + x.version + ' ' + more), off = x => said.push('never'); if (W) { M.onInstalled.addListener(heard); M.onInstalled.addListener(off); M.onInstalled.removeListener(off); M.onUninstalled.addListener(x => said.push('gone ' + x)); }
if (q.has('alone')) { add(); del(); }</script>`;
const srv = await serve((q, r) => {
  const u = new URL(q.url, 'https://' + q.headers.host); let b = ''; q.on('data', d => { b += d; }).on('end', () => {
    if (u.hostname === 'update.googleapis.com') return r.end(")]}'\n" + JSON.stringify({ response: { app: JSON.parse(b).request.app.map(a => (updates[a.appid] ? { appid: a.appid, status: 'ok', updatecheck: updates[a.appid] } : { appid: a.appid, status: 'error-unknownApplication' })) } }));
    const file = files[u.hostname === 'clients2.google.com' ? new URLSearchParams(u.searchParams.get('x')).get('id') : u.pathname.slice(1)]; if (file) return r.end(file);
    r.setHeader('Content-Type', 'text/html'); if (/^\/follow/.test(u.pathname)) return r.end({ '/follow': '<title>follow</title><iframe src="/follow/in"></iframe><script>onload = () => setTimeout(() => { history.pushState({}, "", "/follow/next"); location.hash = "part"; }, 500)</script>', '/follow/in': '<iframe src="https://deep.site.test/follow/deep"></iframe>', '/follow/shadow': '<title>shadow</title><script>onload = () => { const a = document.body.appendChild(document.createElement("div")).attachShadow({ mode: "open" }); for (const x of [{ src: "/follow/leaf" }, {}, { srcdoc: "text" }]) a.append(Object.assign(document.createElement("iframe"), x)); }</script>' }[u.pathname] || 'deep');
    r.end(u.hostname === 'news.test' ? `<title>news</title><iframe src="${STORE}.site.test/?id=${K.id}&alone"></iframe><iframe src="${STORE}/?id=${K.id}&alone"></iframe>` : SHOP);
  });
});
const NAMES = ['chromewebstore.google.com', '*.site.test', 'news.test', 'crx.test', 'clients2.google.com', 'update.googleapis.com'];
const open = a => launch({ exe, app: a, port: 9452, log: 'webstore.log', args: [...JSON.parse(process.env.E2E_ARGS || '[]'), '--no-proxy-server', '--ignore-certificate-errors', `--host-resolver-rules=${NAMES.map(n => `MAP ${n} 127.0.0.1:${srv.address().port}`).join(', ')}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`] });

const dir = profileDir(), DONE = { lang: 'en', extImported: true, bookmarksImported: true, favImported: true, ntpImported: true, mergedExt: true };
let b, bar;
const start = async a => { b = open(a); bar = await connect(await b.find('ui/toolbar.html', 160)); await poll(() => bar.ev('typeof S === "object" && !!S.tabs'), 20000); };
const stop = async () => { bar.close(); await b.quit(); };
const has = () => bar.ev(`ui.invoke('ext:list').then(l => l.map(x => x.name + ' ' + x.version).sort().join())`);
const until = (f, ms = 15000) => poll(f, ms, 200);
const visit = async (url, find = url) => { await b.go(url); return connect(await b.find(find, 40)); };
const own = async m => { const c = await visit(`chrome-extension://${m.id}/own.html`); await until(() => c.ev('document.readyState === "complete"')); return c; };
const shop = async (m, name, manifest, more = '') => { const c = await visit(`${STORE}/?${new URLSearchParams({ id: m.id, n: name, m: JSON.stringify({ manifest_version: 3, ...manifest }), t: String(Date.now()) })}${more}`, u => u.startsWith(STORE + '/?id=' + m.id)); await until(() => c.ev('typeof said === "object"')); return c; };
/* a real click (Chromium drops one that comes before the page is painted, or its first half alone: then once more; one that the page
   got whole is never made again, whatever came of it), and the question it leads to */
const click = async (c, what) => {
  const at = JSON.parse(await c.ev(`(r => JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }))(document.getElementById('${what}').getBoundingClientRect())`));
  await c.ev(`got = 0; halves = new Set(); if (!window.hears) { hears = 1; for (const t of ['pointerdown', 'pointerup', 'click']) addEventListener(t, () => { halves.add(t); got = +(halves.has('click') || halves.size > 1); }, true); } 1`);
  for (let i = 0; i < 5 && !await c.ev('got'); i++) { for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 }); await until(() => c.ev('got'), 1000); }
};
const question = () => bar.ev(`(document.querySelector('dialog.ask') || {}).innerText || ''`);
const answer = async yes => { const q = await until(question, 8000); await bar.ev(`document.querySelector('dialog.ask ${yes ? '.main, dialog.ask .risky' : 'div button:last-child'}').click(), 1`); return q; };
const said = c => c.ev('said.join(" | ")');

/* ---------- the extensions, installed and used ---------- */
await freshProfile({ 'settings.json': DONE });
const old = before || app;
await start(old);
{
  // (its page is the same for both: an older release did not ask for a click, so a question is answered only if there is one)
  for (const [m, name] of [[K, 'Keeper'], [S, 'Steady'], [many, 'Many']]) { const c = await shop(m, name, { permissions: ['storage'] }); await click(c, 'add'); await answer(true); await until(async () => /install /.test(await said(c))); c.close(); }
  const l = await until(async () => { const l = await has(); return /Keeper.*Many.*Steady/.test(l) && l; }) || await has(); ok(`installed from the store's page${before ? ' in the release before' : ''}`, l === 'Keeper 1.0,Many 1.0,Steady 1.0', l);
  const c = await own(K); await c.ev(`chrome.storage.sync.set({ colour: 'red' }).then(() => chrome.storage.local.set({ cache: 'local' }))`); await sleep(500); c.close();
  // (more than \`sync\` takes: an older release put it into \`local\`)
  const d = await own(many); if (before) await d.ev(`(async () => { for (let i = 0; i < 30; i++) await chrome.storage.sync.set({ ['k' + i]: 'x'.repeat(5000) }); })()`); else await d.ev(`chrome.storage.sync.set({ k7: 'x'.repeat(5000) })`); await sleep(500); d.close();
  if (before) await bar.ev(`ui.send('ext:pin', '${K.id}'), 1`);
}
if (before) { await sleep(3000); process.kill(b.pid, 'SIGKILL'); bar.close(); await b.stop(); } else await stop();
const ids = list(path.join(dir, 'webstore')).sort().join();

/* ---------- opened again: what was there, and then two updates ---------- */
const stored = async (m, key, want) => { const c = await own(m), get = () => c.ev(`chrome.storage.local.get('${key}').then(x => String(x.${key}))`), v = await until(async () => { const v = await get(); return v === want && v; }, 8000) || await get(); c.close(); return v; };
await start(app);
{ const v = [await stored(S, 'one', 'false'), await stored(K, 'worker', '1.0 with its library')].join(); ok('their workers run, one in a folder with the file beside it, and `sync` is not `local` for them', v === 'false,1.0 with its library', v); }
await stop();
offer(K, '1.0.1', keeper('1.0.1')); offer(S, '2.0', plain('Steady', '2.0', { minimum_chrome_version: '999' }));
await start(app);
const l = await until(async () => { const l = await has(); return l === 'Keeper 1.0.1,Many 1.0,Steady 1.0' && l; }, 60000) || await has();
ok('one is updated by the last of its numbers; one whose new version does not load goes on as it was', l === 'Keeper 1.0.1,Many 1.0,Steady 1.0', l);
await sleep(1000); ok('every one has its folder and one version in it', list(path.join(dir, 'webstore')).sort().join() === ids && list(path.join(dir, 'webstore', K.id)).join() === '1.0.1_0' && list(path.join(dir, 'webstore', S.id)).join() === '1.0_0', `${list(path.join(dir, 'webstore', K.id))} | ${list(path.join(dir, 'webstore', S.id))}`);
{
  const c = await own(K), get = x => c.ev(`chrome.storage.${x}.get(null).then(x => JSON.stringify(Object.fromEntries(Object.entries(x).sort())))`);
  ok('what it saved is there, each in its place', JSON.parse(await get('sync')).colour === 'red' && JSON.parse(await get('local')).cache === 'local', `sync ${await get('sync')} | local ${await get('local')}`);
  const w = await stored(K, 'worker', '1.0.1 with its library'); ok('the worker of the new version runs', w === '1.0.1 with its library', w);
  const v = await c.ev(`(async () => { areas.length = 0; await chrome.storage.sync.set({ colour: 'blue' }); await new Promise(r => setTimeout(r, 500)); return areas.join() + ' ' + (await chrome.storage.local.get('colour')).colour + ' ' + chrome.storage.sync.QUOTA_BYTES_PER_ITEM; })()`);
  ok('`storage.sync` says that it is `sync`, and has its own things', /^sync:colour (undefined|red) 8192$/.test(v), v); c.close();
  const d = await own(many), k = await d.ev(`chrome.storage.sync.set({ k7: 'y'.repeat(9) }).then(() => chrome.storage.sync.get(null)).then(x => Object.keys(x).length + ' ' + x.k7, e => e.message)`); ok('one that saved more than fits keeps all of it, and can save', k === (before ? '30' : '1') + ' yyyyyyyyy', k); d.close();
  if (before) ok('it is still pinned to the bar', (await bar.ev('S.pinned.map(x => x.id).join()')) === K.id);
}
/* the settings are not whole at one start: what the extensions saved since is still what they find, then and afterwards */
{
  await stop(); const at = path.join(dir, 'settings.json'), whole = fs.readFileSync(at), seen = []; fs.writeFileSync(at, whole.subarray(0, 40));
  for (const back of [null, whole]) {
    if (back) { await stop(); fs.writeFileSync(at, back); } await start(app); const c = await own(K), d = await own(many);
    seen.push(await until(() => c.ev(`chrome.storage.sync.get('colour').then(x => x.colour)`), 8000), await until(() => d.ev(`chrome.storage.sync.get('k7').then(x => x.k7)`), 8000)); c.close(); d.close();
  }
  ok('settings.json damaged at one start: `sync` has what was saved last', seen.join() === 'blue,yyyyyyyyy,blue,yyyyyyyyy', seen.join());
}

/* ---------- the store's page ---------- */
{
  const c = await shop(N, 'New one', wanted, '&alone'); await sleep(1500);
  ok('without a click nothing is asked and nothing is done', await said(c) === 'install user_gesture_required | removed false' && !await question(), await said(c));
  ok("the button has the browser's name", await until(async () => (await c.ev('document.getElementById("add").innerText')) === 'Add to 3zT', 4000), await c.ev('document.getElementById("add").innerText'));
  await c.ev('said.length = 0'); await click(c, 'add'); const q = await answer(false); await until(async () => !!await said(c));
  ok('a click on it asks, with the websites first', /New one[\s\S]*site\.test[\s\S]*storage/.test(q), q.replace(/\s+/g, ' ')); ok('no is no', await said(c) === 'install user_cancelled' && !/New one/.test(await has()), await said(c));
  await c.ev('said.length = 0'); await click(c, 'add'); await answer(true); await until(async () => /install /.test(await said(c)));
  ok('yes installs it, and the page is told of it once', await said(c) === `installed ${N.id} 3.0 undefined | install success` || await said(c) === `install success | installed ${N.id} 3.0 undefined`, await said(c)); ok('it is in the list', /New one 3\.0/.test(await has()), await has());
  await c.ev('said.length = 0'); await click(c, 'del'); const r = await answer(false); await sleep(500); ok('removing asks too, and no is no', /Remove "New one"/.test(r) && /New one/.test(await has()) && await said(c) === 'removed false', `${r.replace(/\s+/g, ' ')} | ${await said(c)}`);
  await c.ev('said.length = 0'); await click(c, 'del'); await answer(true); await until(async () => /gone/.test(await said(c))); ok('yes removes it', !/New one/.test(await has()) && !fs.existsSync(path.join(dir, 'webstore', N.id)) && /removed true/.test(await said(c)), `${await has()} | ${await said(c)}`); c.close();
}
/* the same questions from anywhere else: a page with frames of the store, and of a name that begins like it */
{
  const c = await visit('https://news.test/', u => u.startsWith('https://news.test')); await sleep(2500); const frames = (await b.targets()).filter(t => t.type === 'iframe'), seen = [];
  for (const t of frames) { const f = await connect(t); seen.push(await f.ev(`location.host + ' ' + typeof chrome.webstorePrivate + ' ' + typeof (chrome.management || {}).getAll`)); f.close(); }
  ok('a frame gets no part of it, whatever its name', seen.length === 2 && seen.every(x => /undefined \w+$/.test(x)) && !await question() && /Keeper/.test(await has()), seen.join(' | ')); c.close();
  const d = await visit(`${STORE}.site.test/?id=${K.id}&alone`, u => u.startsWith(STORE + '.site.test')); await sleep(1000); ok('nor does a page of such a name', await d.ev('typeof chrome.webstorePrivate') === 'undefined' && /Keeper/.test(await has()), await d.ev('typeof chrome.webstorePrivate')); d.close();
}
/* one that asks where pages go */
{
  const c = await shop(F, 'Follower', follower['manifest.json']); await click(c, 'add'); await answer(true); await until(async () => /install /.test(await said(c))); c.close(); await sleep(1500);
  const d = await visit('https://news.test/follow', u => u.startsWith('https://news.test/follow')); await sleep(3000); const o = await own(F);
  const log = async () => (await o.ev(`chrome.storage.local.get('log').then(x => (x.log || []).join('|'))`)).split('|'), l = await log(), has1 = x => l.includes(x);
  ok('an extension that asks where pages go is told: pages, frames, addresses a page changes by itself', ['Committed page -1 /follow', 'Committed frame 0 /follow/in', 'Completed page -1 /follow', 'HistoryStateUpdated page -1 /follow/next', 'ReferenceFragmentUpdated page -1 /follow/next#part', 'tab /follow'].every(has1), l.join(' | '));
  ok('only of the addresses it asked for, and its own messages have nothing in between', !has1('of another site') && !has1('a message that is not for it') && !l.some(x => /deep/.test(x)), l.join(' | '));
  const all = await o.ev(`chrome.runtime.sendMessage('frames').then(l => l.join(' | '))`); ok('and it can ask for every frame of a page, with the one around it', all === '/follow/deep in /follow/in | /follow/in in /follow/next#part | /follow/next#part in no parent', all);
  await o.ev(`chrome.tabs.create({ url: 'https://news.test/follow/in' }), 1`, true); ok('its page opens another one in a tab', !!await b.find(u => u === 'https://news.test/follow/in', 20)); o.close(); d.close();
  const s = await visit('https://news.test/follow/shadow', u => u.startsWith('https://news.test/follow/shadow')); await sleep(1500); const alive = await Promise.race([s.ev(`document.querySelector('div').shadowRoot.querySelectorAll('iframe').length`), sleep(8000)]); ok('a page with frames in a shadow tree goes on', alive === 3, String(alive)); s.close();
}
/* the ✕ in the bar's list */
{
  const cross = async m => { await until(() => bar.ev('openKind !== "ask" && (openKind === "ext" || document.getElementById("ext").click(), 1)')); await until(() => bar.ev(`(b => b && (b.click(), 1))(document.querySelector('[data-rm="${m.id}"]'))`)); };
  await cross(S); const q = await answer(false); await sleep(300); const kept = /Steady/.test(await has());
  await cross(S); await answer(true); ok("the ✕ in the bar's list asks first", /Remove "Steady"/.test(q) && kept && await until(async () => !/Steady/.test(await has()), 4000), q.replace(/\s+/g, ' '));
  await cross(F); await answer(true); await until(async () => !/Follower/.test(await has()));
  await cross(K); await answer(true); await until(async () => !/Keeper/.test(await has())); await sleep(2500);
}
await stop(); await start(app); await sleep(3000);
ok('after a restart what was removed is away, with what it had saved', await has() === 'Many 1.0' && !['Local', 'Sync'].some(k => fs.existsSync(path.join(dir, k + ' Extension Settings', K.id))) && list(path.join(dir, 'webstore')).join() === many.id, `${await has()} | ${list(path.join(dir, 'webstore'))}`);
await stop(); srv.close();
process.exit(report('store'));
