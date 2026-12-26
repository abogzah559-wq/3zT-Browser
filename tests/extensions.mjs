// Extensions without a browser: updates and installs from the Chrome Web Store, who may ask for them, what the user is asked,
// copies from Chrome, folders added by hand, and removing. Chromium and Google's servers are stand-ins; the packages are
// made and signed here.
//   node tests/extensions.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { maker, hash, name, pack } from './lib/crx.mjs';
import { ok, report } from './lib/report.mjs';

const require = createRequire(import.meta.url), SRC = path.dirname(require.resolve('../src/main.js')), real = Module._load, STORE = 'https://chromewebstore.google.com', UPDATES = 'https://clients2.google.com/service/update2/crx';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-extensions-')), sleep = ms => new Promise(r => setTimeout(r, ms));
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return ''; } }, list = d => { try { return fs.readdirSync(d); } catch (e) { return []; } };
const put = (dir, files) => { for (const [n, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, n)), { recursive: true }); fs.writeFileSync(path.join(dir, n), typeof t === 'string' ? t : JSON.stringify(t)); } return dir; };
const manifest = (version, more) => ({ 'manifest.json': { manifest_version: 3, name: 'Test', version, update_url: UPDATES, ...more } });
const quiet = f => async (...a) => { const was = console.warn; console.warn = () => {}; try { return await f(...a); } finally { console.warn = was; } };
let n = 0;

/* somebody's profile, and runs of the browser on it */
function user(settings = {}) {
  const home = path.join(tmp, String(++n)), profile = path.join(home, 'profile'), chrome = path.join(home, '.config/google-chrome/Default'), local = path.join(home, 'Google/Chrome/User Data/Default');
  put(profile, { 'settings.json': { lang: 'en', extImported: true, extPatchLevel: 5, mergedExt: true, ...settings } });
  const u = {
    home, profile, chrome: process.platform === 'win32' ? local : chrome, asked: [], answer: true, cannotLoad: () => '', updates: {}, files: {},
    saved: () => JSON.parse(read(path.join(profile, 'settings.json'))), store: (...p) => path.join(profile, 'webstore', ...p),
    /* a version of `m` that came from the store */
    has: (m, version, folder = version + '_0', more) => put(u.store(m.id, folder), manifest(version, { key: m.key.toString('base64'), ...more })),
    /* the store has this one now */
    offers(m, version, { files = manifest(version), as = m, sha, url } = {}) {
      const file = Buffer.isBuffer(files) ? files : pack(as, files); url ||= `https://crx.test/${m.id}/${version}.crx`; u.files[url] = u.files[UPDATES + m.id] = file;
      u.updates[m.id] = { status: 'ok', updatecheck: { status: 'ok', manifest: { version, packages: { package: [{ name: 'x.crx', hash_sha256: sha || crypto.createHash('sha256').update(file).digest('hex') }] } }, urls: { url: [{ codebase: url }] } } };
    },
    start: quiet(start)
  };
  async function start() {
    const onLoad = [], loaded = new Map(), doors = new Map(), sent = [], idOf = (m, p) => name(hash(m.key ? Buffer.from(m.key, 'base64') : p));
    const extensions = {
      getExtension: id => loaded.get(id) || null, getAllExtensions: () => [...loaded.values()], removeExtension: id => { loaded.delete(id); }, on: (k, f) => { if (k === 'extension-loaded') onLoad.push(f); },
      async loadExtension(p) { const m = JSON.parse(read(path.join(p, 'manifest.json'))), why = u.cannotLoad(m); if (why) throw new Error(why); const e = { id: idOf(m, p), path: p, name: m.name, version: m.version, manifest: m }; loaded.set(e.id, e); for (const f of onLoad) f(0, e); return e; }
    };
    let asks = 0, over; const timer = globalThis.setTimeout;   // (the end of the start does not take 20 seconds here)
    const fetch = async (url, o = {}) => {
      if (/update2\/json$/.test(url)) return asks++, new Response(")]}'\n" + JSON.stringify({ response: { app: JSON.parse(o.body).request.app.map(a => ({ appid: a.appid, ...(u.updates[a.appid] || { status: 'error-unknownApplication' }) })) } }));
      const at = new URL(url), id = new URLSearchParams(at.searchParams.get('x') || '').get('id'), file = u.files[id ? UPDATES + id : url]; if (u.during) await u.during();
      return new Response(file || '', { status: file ? 200 : 404 });
    };
    const session = { extensions, registerPreloadScript() {}, serviceWorkers: { startWorkerForScope: async () => {} }, clearStorageData: async () => {} }, image = { isEmpty: () => true, resize: () => image, toDataURL: () => '' };
    const electron = {
      app: { getPath: k => (k === 'home' ? home : profile), whenReady: async () => {}, on() {}, getName: () => '3zT', getLocale: () => 'en' }, session: { defaultSession: session }, net: { fetch }, nativeImage: { createFromBuffer: () => image, createFromPath: () => image },
      ipcMain: { handle: (k, f) => { doors.set(k, f); }, on() {} }, powerMonitor: { getSystemIdleState: () => 'active' }, webContents: { fromFrame: () => null }, BrowserWindow: { fromWebContents: () => null }, shell: {}
    };
    for (const k of Object.keys(require.cache)) if (k.startsWith(SRC)) delete require.cache[k];
    Module._load = (k, ...a) => (k === 'electron' ? electron : real(k, ...a));
    const env = { LOCALAPPDATA: home }, was = Object.keys(env).map(k => [k, process.env[k]]); Object.assign(process.env, env);
    const EXT = require('../src/extensions.js'), { settings } = require('../src/settings.js');
    globalThis.setTimeout = (f, ms, ...a) => (ms === 20000 ? (over = f) : timer(f, ms, ...a));
    await EXT.loadAll({ ask: async (w, q) => { u.asked.push(q); return { ok: typeof u.answer === 'function' ? await u.answer(q) : u.answer }; }, logError() {}, changed() {} }); await sleep(50);
    globalThis.setTimeout = timer; const early = asks; if (over) over(); await sleep(150);
    const page = { origin: STORE, isDestroyed: () => false, send: (...a) => sent.push(a) }, tab = { session, mainFrame: page, send: (...a) => sent.push(a) };
    const run = {
      EXT, settings, sent, asks: () => [early, asks].join(), loaded: () => [...loaded.values()].map(e => `${e.name} ${e.version}`).sort().join(), ids: () => [...loaded.keys()],
      door: (what, a = [], from = {}) => doors.get('store')({ sender: from.tab || tab, senderFrame: from.frame || page }, what, ...a), page, tab,
      install: (m, manifest, more) => quiet(run.door)('install', [{ id: m.id, manifest: JSON.stringify(manifest), localizedName: 'Test', iconUrl: 'https://crx.test/icon', ...more }]),
      end() { settings.end(); for (const [k, v] of was) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    };
    return run;
  }
  return u;
}
/* one start of the browser, and what is loaded then */
const once = async (u, f = r => r.loaded()) => { const r = await u.start(); try { return await f(r); } finally { r.end(); } };
const A = maker(), B = maker(), C = maker('ec');

{ const u = user(); u.has(A, '1.0'); const n = await once(u, async r => r.asks()); ok('updates are looked for when the start is over', n === '0,1', n); }

/* ---------- updates ---------- */
{
  const seen = []; for (const [from, to, yes] of [['1.0.0', '1.0.1', 1], ['1.2', '1.2.1', 1], ['1.0.0.6', '1.0.0.7', 1], ['3', '3.1', 1], ['1.10', '1.9', 0], ['2.0', '2.0.0', 0]]) { const u = user(); u.has(A, from); u.offers(A, to); const v = await once(u); if (v !== `Test ${yes ? to : from}`) seen.push(`${from} to ${to}: ${v}`); }
  ok('an update is recognised by all its numbers', !seen.length, seen.join(', '));
}
{ const u = user(); u.has(A, '1.0'); u.has(B, '1.0', '1.0_0', { name: 'Gone' }); u.has(C, '1.0', '1.0_0', { name: 'Third' }); u.offers(A, '2.0'); u.offers(C, '2.0', { files: manifest('2.0', { name: 'Third' }) });
  const v = await once(u); ok('one that the store does not have any more does not hold up the others', v === 'Gone 1.0,Test 2.0,Third 2.0', v); ok('only the new version is left on the disk', list(u.store(A.id)).join() === '2.0_0', list(u.store(A.id)).join()); }
for (const [what, o] of [['is not the file the update server named', { sha: '0'.repeat(64) }], ['comes from an address without https', { url: 'http://crx.test/a.crx' }], ['is another extension', { as: B }], ['has no real version', { files: manifest('2.0 beta') }]]) {
  const u = user(); u.has(A, '1.0'); u.offers(A, '2.0', o); const v = await once(u); ok(`an update that ${what} is not taken`, v === 'Test 1.0' && list(u.store(A.id)).join() === '1.0_0' && list(u.home).join() === 'profile', `${v} | ${list(u.store(A.id))} | ${list(u.home)}`);
}
{ const u = user(); u.has(A, '1.0'); u.offers(A, '2.0'); u.cannotLoad = m => (m.version === '2.0' ? 'no' : ''); let asks = 0; u.during = () => { asks++; }; const v = await once(u), again = await once(u);
  ok('an update that does not load: the version before goes on, also after a restart', v === 'Test 1.0' && again === 'Test 1.0', `${v} | ${again} | ${list(u.store(A.id))}`); ok('and it is not downloaded at every start', asks === 1, asks + ' downloads');
  u.cannotLoad = () => ''; u.offers(A, '2.1'); const next = await once(u); ok('the next one is taken', next === 'Test 2.1', next); }
{ const u = user(); u.has(A, '1.0'); u.has(A, '2.0'); fs.mkdirSync(u.store(A.id, crypto.randomUUID())); u.has(A, '9.0', crypto.randomUUID() + '.new'); u.cannotLoad = m => (m.version === '2.0' ? 'no' : ''); const v = await once(u);
  ok('two versions on the disk, and the newer one does not load: the older one', v === 'Test 1.0', v); ok('what a broken download left is gone', list(u.store(A.id)).every(x => /_0$/.test(x)), list(u.store(A.id)).join()); }
{ const u = user(), bad = fs.promises.rename; u.has(A, '1.0'); u.offers(A, '2.0'); fs.promises.rename = async (a, b) => { if (String(b).endsWith('2.0_0')) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return bad(a, b); };
  let v; try { v = await once(u); } finally { fs.promises.rename = bad; } ok('an update while another program holds its folder', v === 'Test 2.0' && list(u.store(A.id)).join() === '2.0_0', `${v} | ${list(u.store(A.id))}`); }
{ const u = user(); u.has(A, '1.0', crypto.randomUUID()); u.offers(A, '1.1'); const v = await once(u); ok('one in a folder without a version (a rename that failed in an older 3zT) is updated too', v === 'Test 1.1' && list(u.store(A.id)).join() === '1.1_0', `${v} | ${list(u.store(A.id))}`); }
{ const u = user(); u.has(A, '1.0'); u.offers(A, '2.0'); let r; u.during = () => { r.EXT.removeExtension(A.id); }; const load = u.start; u.offers(A, '2.0');
  // (the package arrives after it has been removed)
  let go; const held = new Promise(done => { go = done; }); u.during = () => held; r = await load(); r.EXT.removeExtension(A.id); go(); await sleep(300); const now = r.loaded(); r.end(); const after = await once(u);
  ok('removed while its update arrives: it stays away', !now && !after && !list(u.store(A.id)).length, `${now} | ${after}`); }
{ const u = user(), dir = u.has(A, '1.0'); u.has(B, '1.0', '1.0_0', { name: 'Other' }); const was = fs.promises.readdir; fs.promises.readdir = async (p, ...a) => { if (String(p) === path.dirname(dir)) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return was(p, ...a); };
  let v; try { v = await once(u); } finally { fs.promises.readdir = was; } ok('a folder that cannot be read keeps nothing else from loading', v === 'Other 1.0', v); }

/* ---------- the store's page ---------- */
{ const u = user(); u.has(A, '1.0'); u.offers(B, '1.0');
  await once(u, async r => {
    const { page, tab } = r, sees = async from => JSON.stringify([await r.door('all', [], from), await r.door('status', [A.id, '{}'], from)]), none = '[null,null]', strange = [];
    for (const [what, from] of Object.entries({ 'another website': { frame: { ...page, origin: 'https://site.test' } }, 'a longer name': { frame: { ...page, origin: STORE + '.site.test' } }, 'without https': { frame: { ...page, origin: STORE.replace('https', 'http') } }, 'a frame in a page': { tab: { ...tab, mainFrame: {} } }, 'another session': { tab: { ...tab, session: {} } } })) {
      const at = from.frame ? { frame: from.frame, tab: { ...tab, mainFrame: from.frame } } : { frame: page, tab: { ...from.tab } }, v = await sees(at); if (v !== none) strange.push(what); await r.door('remove', [A.id], at); }
    ok('only the store itself, in a page of its own, is answered', !strange.length && r.ids().includes(A.id) && !u.asked.length && (await sees({})) !== none, strange.join(', '));
    const odd = []; for (const id of ['x', '', undefined, A.id + 'a', A.id + ' ', A.id.toUpperCase()]) { const v = await r.install({ id }, { manifest_version: 3 }); if (v.result !== 'invalid_id') odd.push(id); await r.door('remove', [id]); }
    ok('and only about something that is an id', !odd.length && !u.asked.length && r.ids().join() === A.id, odd.join(', '));
  }); }
{ const u = user(); u.offers(A, '1.0', { files: { ...manifest('1.0', { background: { service_worker: 'js/bg.js' }, content_scripts: [{ matches: ['<all_urls>'], js: ['a.js'] }] }), 'js/bg.js': '', 'a.js': '' } });
  const m = { manifest_version: 3, permissions: ['storage'], content_scripts: [{ matches: ['<all_urls>'], js: ['a.js'] }] };
  const [no, yes, sent, status] = await once(u, async r => { u.answer = false; const no = await r.install(A, m), left = r.loaded(); u.answer = true; const yes = await r.install(A, m); return [no.result + left, yes.result, JSON.stringify(r.sent), await r.door('status', [A.id, JSON.stringify(m)])]; });
  ok('an install asks first: no is no, and yes installs it', no === 'user_cancelled' && yes === 'success' && u.asked.length === 2 && status === 'enabled', [no, yes, u.asked.length, status].join());
  ok('the page is told of it', /store:onInstalled/.test(sent) && sent.includes(A.id), sent.slice(0, 120)); ok('it is there after a restart, and is updated from the store', (await once(u)) === 'Test 1.0' && JSON.parse(read(u.store(A.id, '1.0_0', 'manifest.json'))).update_url === UPDATES);
  u.answer = false; await once(u, async r => { await r.door('remove', [A.id]); const kept = r.loaded(); u.answer = true; const n = u.asked.length; await r.door('remove', [A.id]); ok('removing asks too', kept === 'Test 1.0' && n === 3 && !r.loaded() && /Remove/.test(u.asked[2].title), kept); });
  ok('and it stays away', !(await once(u)) && !list(u.store()).includes(A.id)); }
{ const text = async m => { const u = user({ lang: 'en' }); u.answer = false; u.offers(A, '1.0'); await once(u, r => r.install(A, { manifest_version: 3, ...m })); return u.asked[0].detail; };
  const every = await text({ content_scripts: [{ matches: ['*://*/*'], js: [] }] }), long = await text({ permissions: 'storage tabs alarms cookies history downloads bookmarks scripting notifications'.split(' '), host_permissions: ['<all_urls>'] }), few = await text({ host_permissions: ['https://*.site.test/*'], content_scripts: [{ matches: ['http://other.test/a/*'] }] });
  ok('the question names the websites first, also those of its scripts', /^It can .*every website/.test(every) && /^It can .*every website/.test(long) && /storage/.test(long) && /site\.test.*other\.test/.test(few), [every, long, few].join(' | ')); }
{ const u = user(); u.offers(A, '1.0', { files: manifest('1.0', { host_permissions: ['<all_urls>'] }) }); u.answer = () => u.asked.length < 2; const v = await once(u, async r => { const x = await r.install(A, { manifest_version: 3, permissions: ['storage'] }); return x.result + r.loaded(); });
  ok('a package that wants more than its page said: asked again, with that', v === 'user_cancelled' && u.asked.length === 2 && /every website/.test(u.asked[1].detail) && !list(u.store(A.id)).length, v + JSON.stringify(u.asked)); }
{ const u = user(); u.offers(A, '1.0'); const [v, now] = await once(u, async r => { u.answer = async () => { await sleep(100); return true; }; const m = { manifest_version: 3 }; return [(await Promise.all([r.install(A, m), r.install(A, m)])).map(x => x.result), r.loaded()]; });
  ok('asked for twice at once: one question, one install', v.join() === 'success,install_in_progress' && u.asked.length === 1 && now === 'Test 1.0' && list(u.store(A.id)).join() === '1.0_0', `${v} | ${u.asked.length} | ${list(u.store(A.id))}`); }
{ const u = user(); u.offers(A, '1.0'); u.cannotLoad = () => 'no'; const [a, b] = await once(u, async r => { const m = { manifest_version: 3 }, a = await r.install(A, m), left = list(u.store()).join(); u.cannotLoad = () => ''; return [a.result + left, (await r.install(A, m)).result]; });
  ok('an install that does not load leaves nothing, and can be tried again', a === 'install_error' && b === 'success', `${a} | ${b}`); }

/* ---------- from Chrome, and by hand ---------- */
const inChrome = (u, m, version, more, files) => put(path.join(u.chrome, 'Extensions', m.id, version + '_0'), { ...manifest(version, { key: m.key.toString('base64'), ...more }), ...files });
{ const u = user({ extImported: false }), folder = put(path.join(u.home, 'mine'), { ...manifest('1.0', { name: 'Mine' }) }); inChrome(u, A, '1.0', { name: 'FromChrome' }); put(path.join(u.chrome, 'Local Extension Settings', A.id), { '000003.log': 'local', LOCK: '' }); put(path.join(u.chrome, 'Sync Extension Settings', A.id), { '000003.log': 'sync' });
  const now = await once(u, async r => { await r.EXT.addExtensionFolder(folder); if (!r.loaded().includes('Mine')) { const e = await r.EXT.loadExtensionDir(path.join(u.profile, 'extensions/manual', list(path.join(u.profile, 'extensions/manual'))[0])); r.settings.data.extensions = [...r.settings.data.extensions, e.path]; } await r.EXT.importAgain(); return r.loaded(); });
  const after = await once(u); ok('Chrome\'s extensions again: the ones added by hand stay, also after a restart', now === 'FromChrome 1.0,Mine 1.0' && after === now, `${now} | ${after}`);
  const has = kind => read(path.join(u.profile, kind + ' Extension Settings', A.id, '000003.log')); ok('what it had saved comes along, both kinds', has('Local') === 'local' && has('Sync') === 'sync', `${has('Local')} | ${has('Sync')}`);
  fs.rmSync(path.join(u.chrome, 'Extensions'), { recursive: true }); const gone = await once(u, async r => { await r.EXT.importAgain(); return r.loaded(); }); ok('and with Chrome gone from the computer nothing is lost', gone === now, gone);
  inChrome(u, A, '2.0', { name: 'FromChrome' }); const was = fs.promises.copyFile, sync = fs.copyFileSync, fail = f => (a, ...b) => { if (String(a).includes('2.0_0')) throw new Error('EBUSY'); return f(a, ...b); }; fs.promises.copyFile = fail(was); fs.copyFileSync = fail(sync); fs.writeFileSync(path.join(u.chrome, 'Extensions', A.id, '2.0_0', 'manifest.json'), '{');
  let half; try { half = await once(u, async r => { await r.EXT.importAgain(); return r.loaded(); }); } finally { fs.promises.copyFile = was; fs.copyFileSync = sync; } ok('a file of Chrome\'s that cannot be read: the copy from before goes on', half === now, half); }
{ const u = user({ extImported: false }), text = (x, y) => ({ '_locales/en/messages.json': { extName: { message: x } } }); inChrome(u, A, '1.0', { name: '__MSG_extName__', default_locale: 'en' }, text('Weather')); const folder = put(path.join(u.home, 'mine'), { ...manifest('1.0', { name: '__MSG_extName__', default_locale: 'en' }), ...text('Notes') });
  const v = await once(u, async r => { await r.EXT.addExtensionFolder(folder); return (await r.EXT.importAgain()).imported.length + ' ' + r.settings.data.extensions.length; }); ok('another one with the same placeholder for its name is brought over as well', v === '1 2', v); }
{ const u = user(), folder = put(path.join(u.home, 'mine'), manifest('1.0', { name: 'Keyed', key: A.key.toString('base64') })), copies = () => list(path.join(u.profile, 'extensions/manual')).length;
  await once(u, async r => { await r.EXT.addExtensionFolder(folder); await sleep(5); await r.EXT.addExtensionFolder(folder); }); const two = copies(); await once(u, async r => { for (const id of r.ids()) r.EXT.removeExtension(id); });
  const v = await once(u); ok('a folder added twice is there once, and removing it removes it', two === 1 && !copies() && !v, `${two} copies, then ${copies()} | ${v}`);
  u.cannotLoad = () => 'no'; await once(u, r => r.EXT.addExtensionFolder(folder).catch(() => {})); ok('a folder that does not load leaves no copy', !copies(), copies() + ' left');
  u.cannotLoad = () => ''; put(folder, { 'manifest.json': '{ // a note\n "manifest_version": 3, "name": "Not//a note", /* two */ "version": "1.0" }' }); const c = await once(u, async r => { await r.EXT.addExtensionFolder(folder).catch(() => {}); return r.loaded(); }); ok('notes in a manifest are read over', c === 'Not//a note 1.0', c); }

/* ---------- what extensions saved up to 0.25.1: all of it as `local` ---------- */
{ const u = user({ extPatchLevel: 4 }), at = (kind, m) => path.join(u.profile, kind + ' Extension Settings', m.id), log = (...sizes) => Buffer.concat(sizes.map((n, i) => {   // (a LevelDB file: one entry of n bytes in each of its blocks)
    const v = Buffer.from(JSON.stringify('x'.repeat(n))), body = Buffer.concat([Buffer.from([i + 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 2]), Buffer.from('k' + i), Buffer.from([v.length % 128 + 128, v.length >> 7 & 127 | 128, v.length >> 14]), v]), head = Buffer.alloc(7); head.writeUInt16LE(body.length, 4); head[6] = 1; const b = Buffer.alloc(32768); head.copy(b); body.copy(b, 7); return b; }));
  for (const [m, name, ...sizes] of [[A, 'Small', 300, 9000], [B, 'Large', 30000, 30000, 30000], [C, 'Both', 300]]) { u.has(m, '1.0', '1.0_0', { name }); fs.mkdirSync(at('Local', m), { recursive: true }); fs.writeFileSync(path.join(at('Local', m), '000003.log'), log(...sizes)); fs.writeFileSync(path.join(at('Local', m), 'LOCK'), ''); }
  fs.mkdirSync(at('Sync', C), { recursive: true }); fs.writeFileSync(path.join(at('Sync', C), '000003.log'), log(500));
  await once(u); const f = (kind, m) => { try { return fs.readFileSync(path.join(at(kind, m), '000003.log')); } catch (e) { return Buffer.alloc(0); } }, stay = () => u.saved().extSyncInLocal || [];
  ok('what fits is in both places after the update', f('Sync', A).length > 0 && f('Sync', A).equals(f('Local', A)) && !fs.existsSync(path.join(at('Sync', A), 'LOCK')), `${f('Sync', A).length} of ${f('Local', A).length}`);
  ok('more than `sync` takes, or something in both already: nothing is moved, and the extension goes on with the one place it had', !fs.existsSync(at('Sync', B)) && f('Local', B).length === 3 * 32768 && f('Sync', C).equals(log(500)) && stay().slice().sort().join() === [B.id, C.id].sort().join() && read(u.store(B.id, '1.0_0', 'tzt_shim.js')).includes(`stay = ${JSON.stringify(stay())}`), stay().length + ' stay');
  fs.rmSync(at('Sync', A), { recursive: true }); await once(u, async r => { r.EXT.removeExtension(B.id); }); ok('that is done once, and forgotten for one that is removed', !fs.existsSync(at('Sync', A)) && stay().join() === C.id, stay().join()); }

/* ---------- one is removed, and Windows does not let go of what it saved before 3zT ends ---------- */
{ const u = user(), kept = m => path.join(u.profile, 'Local Extension Settings', m.id, 'log'), save = m => put(u.profile, { [`Local Extension Settings/${m.id}/log`]: 'mine' }); for (const m of [A, B, C]) { u.has(m, '1.0'); save(m); }
  await once(u, async r => { for (const m of [A, B]) r.EXT.removeExtension(m.id); u.offers(B, '1.0'); await r.install(B, manifest('1.0')); await sleep(1700); }); const there = [A, B, C].map(m => fs.existsSync(kept(m))).join(); save(A);
  const left = u.saved().extGone; await once(u); ok('what a removed one saved goes at once, or with the next start; that of others and of one that is back stays', there === 'false,true,true' && String(left) === A.id && [A, B, C].map(m => fs.existsSync(kept(m))).join() === 'false,true,true' && !(u.saved().extGone || []).length, `${there} ${left} ${[A, B, C].map(m => fs.existsSync(kept(m)))}`); }

/* ---------- the changes made to a copy ---------- */
{ const { patch } = require('../src/ext-import.js'), dir = path.join(tmp, 'patch'), at = f => read(path.join(dir, f)), m = () => JSON.parse(at('manifest.json'));
  const page = { 'a.html': '<!doctype html><header><p>x</header><script src="own.js"></script>', 'b.html': '<HEAD lang="en"><script src="own.js"></script></HEAD>' }, own = { 'js/bg.js': 'importScripts("lib.js")', 'js/lib.js': '' };
  put(dir, { ...manifest('1.0', { background: { service_worker: 'js/bg.js' }, content_scripts: [{ matches: ['<all_urls>'], js: ['c.js'] }] }), ...page, ...own });
  // as 0.25.1 left it: its worker at the top
  put(dir, { 'tzt_bg.js': "importScripts('tzt_store.js');\nimportScripts('tzt_shim.js', 'js/bg.js');\n", 'tzt_store.js': '', 'manifest.json': { ...m(), background: { service_worker: 'tzt_bg.js' } } });
  for (let i = 0; i < 2; i++) patch(dir, '/* shim */', { store: true });
  const bg = m().background.service_worker; ok("a worker is started from its own folder, after 3zT's part", /^js\/tzt_bg_\w{8}\.js$/.test(bg) && /^importScripts\("\/tzt_store\.js", "\/tzt_shim\.js", "\/js\/bg\.js"\)/.test(at(bg)) && !at('tzt_bg.js'), `${bg}: ${at(bg)}`);
  const again = (shim, version = '1.0') => { put(dir, { 'manifest.json': { ...m(), version } }); patch(dir, shim, { store: true }); return m().background.service_worker; }, one = again('1'), next = again('1', '1.1'), two = again('2');
  ok('its file has another name for another version and when what 3zT puts in is another, and only then', new Set([one, next, two]).size === 3 && again('2') === two && list(path.join(dir, 'js')).filter(f => f.startsWith('tzt_bg')).join() === path.basename(two) && at(two).includes('"/js/bg.js"'), [one, next, two].join());
  ok("3zT's part comes first in a page, with a <head> and without, but after its first line", at('a.html').indexOf('tzt_shim') === at('a.html').indexOf('<script src') + 14 && at('a.html').startsWith('<!doctype html><script') && /^<HEAD lang="en"><script src="\/tzt_shim/.test(at('b.html')) && at('a.html').split('tzt_shim').length === 2, at('a.html'));
  // a copy of the store's from before 0.22.0, with the names of that time
  const was = put(path.join(tmp, 'legacy'), { ...manifest('1.0', { background: { service_worker: 'zeus_bg.js', type: 'module' }, content_scripts: [{ matches: ['http://a.test/*'], js: ['zeus_shim.js', 'c.js'] }] }), 'zeus_bg.js': "import './zeus_store.js';\nimport './zeus_shim.js';\nimport './sw/main.mjs';\n", 'zeus_shim.js': '', 'zeus_store.js': '', 'sw/main.mjs': '', 'p.html': '<head><script src="/zeus_shim.js"></script></head>' });
  patch(was, ''); const w = JSON.parse(read(path.join(was, 'manifest.json'))), all = list(was).concat(list(path.join(was, 'sw'))).sort().join();
  ok('a copy from before 0.22.0 is brought to the names of now, and is still updated', !/zeus/.test(all + JSON.stringify(w) + read(path.join(was, 'p.html'))) && w.update_url === UPDATES && /sw\/main\.mjs['"];$/.test(read(path.join(was, w.background.service_worker)).trim()), all);
  // names in a manifest that lead out of the folder: nothing outside is written or taken away
  const near = put(path.join(tmp, 'near'), { 'tzt_bg_12345678.js': "importScripts('/own.js');", 'zeus_bg.js': "importScripts('own.js');" }), wild = ['../near/tzt_bg_12345678.js', '..\\near\\tzt_bg_12345678.js', '../near/zeus_bg.js', '..\\..\\near/x.js', '/../near/x.js'].map((name, i) => { const d = put(path.join(tmp, 'wild' + i), { ...manifest('1.0', { background: { service_worker: name } }), 'near/x.js': '' }); try { patch(d, '', { store: true }); return JSON.parse(read(path.join(d, 'manifest.json'))).background?.service_worker || ''; } catch (e) { return e.code; } });
  ok('a name that leads out of its folder stays in it', list(near).sort().join() === 'tzt_bg_12345678.js,zeus_bg.js' && wild.every(x => !/\.\.|\\/.test(x)), `${list(near)} | ${wild.join(' ')}`);
  // one that asks where pages go: the part that tells it is in every page and frame, once, and not in the store's; and it goes with the wish
  const nav = put(path.join(tmp, 'nav'), manifest('1.0', { permissions: ['webNavigation'], background: { service_worker: 'bg.js' } })), nm = () => JSON.parse(read(path.join(nav, 'manifest.json'))), shim = () => read(path.join(nav, 'tzt_shim.js'));
  for (let i = 0; i < 2; i++) patch(nav, '/* shim */', { store: true }); const [first, ...others] = nm().content_scripts; const there = [others.length, first.all_frames, first.run_at, first.js.join(), (first.exclude_matches || []).includes(STORE + '/*'), nm().permissions.join(), /webNavigation/.test(shim())].join(' ');
  put(nav, { 'manifest.json': { ...nm(), permissions: [] } }); patch(nav, '/* shim */', { store: true }); ok('one that asks where pages go is told by a part of its own in every page', there === '0 true document_start tzt_shim.js true webNavigation,scripting true' && !(nm().content_scripts || []).length && !/webNavigation/.test(shim()), `${there} | ${JSON.stringify(nm())}`);
  ok("no extension's scripts run in the store's page", (m().content_scripts[0].exclude_matches || []).join() === STORE + '/*'); }

/* ---------- links and files from Windows, and an update being installed ---------- */
{ const u = user(); await once(u); const { urlFromArgv } = require('../src/default-browser.js'), miss = ['a.html', 'a.HTM', 'a.shtml', 'a.xhtml', 'a.pdf', 'a.mhtml'].filter(f => { const p = path.join(tmp, f); fs.writeFileSync(p, ''); return !/^file:/.test(urlFromArgv(['3zT.exe', p])); }); ok('every kind of file 3zT is registered for opens', !miss.length, miss.join()); }
{ const { waitIfInstalling } = require('../src/installing.js'), dir = put(path.join(tmp, 'updates'), {}), was = process.platform, set = v => Object.defineProperty(process, 'platform', { value: v, configurable: true }), at = ms => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'installing.lock'), String(Date.now() + ms)); return waitIfInstalling(dir); };
  let v; set('win32'); try { v = [at(-1000), at(-600000), at(600000)].join(); } finally { set(was); } ok('an update being installed is waited for, but not a mark from long ago or from a clock that was wrong', v === 'true,false,false', v); }

fs.rmSync(tmp, { recursive: true, force: true });
process.exit(report('extensions'));
