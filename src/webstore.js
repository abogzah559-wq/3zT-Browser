'use strict';
/*
 * The Chrome Web Store: what its page asks for (page/webstore.js), installing, and keeping what came from there up to date.
 * Each extension has a folder: <profile>/webstore/<id>/<version>_0.
 * Derived from electron-chrome-web-store by Samuel Maddock (MIT, see THIRD_PARTY_NOTICES.md).
 *   host: ask(page, question), shim(), remove(page, id): asks the user, then removes it (extensions.js)
 */
const { app, ipcMain, nativeImage, net, powerMonitor, session } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { parseCrx, unzip, idOfKey } = require('./crx');
const { patch, readManifest, cmpVer, moveDir, rmDir, STORE } = require('./ext-import');
const { settings, T } = require('./settings');

const ID = /^[a-p]{32}$/, HOUR = 3600e3, UPDATES = 'https://clients2.google.com/service/update2/crx';
const root = () => path.join(app.getPath('userData'), 'webstore'), exts = () => session.defaultSession.extensions;
const ours = ext => ext.path.startsWith(root() + path.sep);
let host;

/* ---------- on the disk ---------- */
const names = dir => fs.promises.readdir(dir).catch(() => []);
/* loads what is installed. { started }: settles when their workers run */
async function loadAll() {
  const started = [];
  await Promise.all((await names(root())).filter(id => ID.test(id)).map(async id => {
    const found = [];
    for (const name of await names(path.join(root(), id))) {
      const dir = path.join(root(), id, name); let m = {}, own = '';
      try { m = readManifest(dir); own = idOfKey(Buffer.from(m.key, 'base64')); } catch (e) {}
      if (own === id && !name.endsWith('.new')) found.push({ dir, version: m.version });
      else if (!/_\d+$/.test(name)) await rmDir(dir);   // (a download that was not finished)
    }
    // the newest one that loads; what is older is not needed then
    found.sort((a, b) => cmpVer(b.version, a.version));
    for (let at; (at = found.shift());) try {
      const ext = exts().getExtension(id) || await exts().loadExtension(at.dir), m = ext.manifest;
      if (m.manifest_version === 3 && m.background && m.background.service_worker) started.push(session.defaultSession.serviceWorkers.startWorkerForScope(`chrome-extension://${id}`).catch(() => console.warn('[3zT] the worker of an extension did not start', id)));
      for (const old of found.splice(0)) await rmDir(old.dir);
    } catch (e) { console.warn('[3zT] extension failed', at.dir, e.message); }
  }));
  return { started: Promise.all(started) };
}
/* a package of the store, looked at and put beside the version in use: its folder. `agree` sees its manifest before that */
async function download(id, url, sha, agree) {
  if (!/^https:/.test(url)) throw new Error('not a safe address');
  const r = await net.fetch(url); if (!r.ok) throw new Error('Failed to download extension');
  const crx = await parseCrx(Buffer.from(await r.arrayBuffer()), sha); if (crx.extensionId !== id) throw new Error('another extension: ' + crx.extensionId);
  const dir = path.join(root(), id, crypto.randomUUID() + '.new');
  try {
    await fs.promises.mkdir(dir, { recursive: true }); await unzip(crx.contents, dir);
    const m = readManifest(dir);
    if (!/^\d+(\.\d+){0,3}$/.test(m.version)) throw new Error('not a version: ' + m.version);
    if (!await agree(m)) throw new Error('not wanted');   // (before 3zT adds what it needs itself)
    patch(dir, host.shim(), { store: true, key: crx.publicKey.toString('base64') });
    const to = path.join(root(), id, m.version + '_0'); await moveDir(dir, to); return to;
  } catch (e) { await rmDir(dir); await fs.promises.rmdir(path.dirname(dir)).catch(() => {}); throw e; }   // (its folder too, if nothing else is in it)
}

/* ---------- updates ---------- */
const busy = new Set();   // being installed or updated now
const mark = v => v + ' ' + process.versions.chrome;   // a version that this Chromium does not load is not downloaded again
/* what the store has that is newer: [{ ext, version, url, sha }] */
async function newer(list) {
  const chrome = process.versions.chrome;
  const r = await net.fetch('https://update.googleapis.com/service/update2/json', { method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Goog-Update-Interactivity': 'bg', 'X-Goog-Update-AppId': list.map(e => e.id).join(','), 'X-Goog-Update-Updater': 'chromiumcrx-' + chrome },
    body: JSON.stringify({ request: {
      '@updater': 'electron-chrome-web-store', acceptformat: 'crx3', app: list.map(e => ({ appid: e.id, updatecheck: {} })),   // (with a version it always answers "no update")
      os: { platform: process.platform === 'win32' ? 'win' : process.platform, arch: process.arch === 'ia32' ? 'x86' : process.arch },
      prodversion: chrome, protocol: '3.1', requestid: crypto.randomUUID(), sessionid: crypto.randomUUID(), testsource: 'electron_dev'
    } }) });
  if (!r.ok) return [];
  const apps = JSON.parse((await r.text()).replace(/^\)\]\}'\n/, '')).response.app || [];
  return apps.flatMap(a => {   // (one the store does not have any more has no `updatecheck`)
    const ext = list.find(e => e.id === a.appid), u = a.updatecheck; if (!ext || !u || u.status !== 'ok' || cmpVer(u.manifest.version, ext.version) <= 0 || (settings.data.extRefused || {})[ext.id] === mark(u.manifest.version)) return [];
    return [{ ext, version: u.manifest.version, sha: u.manifest.packages.package[0].hash_sha256, url: (u.urls.url.find(x => /^https:/.test(x.codebase)) || {}).codebase }];
  });
}
async function update() {
  const list = exts().getAllExtensions().filter(e => ours(e) && e.manifest.update_url === UPDATES);
  for (const { ext, version, url, sha } of list.length ? await newer(list) : []) {
    const { id } = ext; if (busy.has(id)) continue; busy.add(id);
    try {
      const dir = await download(id, url, sha, m => cmpVer(m.version, ext.version) > 0);
      if (!exts().getExtension(id)) { await rmDir(path.dirname(dir)); continue; }   // removed meanwhile
      exts().removeExtension(id);
      try { await exts().loadExtension(dir); } catch (e) {   // the version before goes on
        settings.data.extRefused = { ...settings.data.extRefused, [id]: mark(version) }; settings.save();
        await rmDir(dir); await exts().loadExtension(ext.path); throw e;
      }
      await rmDir(ext.path);
    } catch (e) { console.warn('[3zT] extension not updated', id, e.message); } finally { busy.delete(id); }
  }
}
let checked = 0;
function check() {
  if (Date.now() - checked < 3 * HOUR || powerMonitor.getSystemIdleState(3600) !== 'active') return;
  checked = Date.now(); update().catch(() => {});   // (offline)
}

/* ---------- what the store's page asks for ---------- */
/* what an extension may do: [the websites it reads and changes ('*': every one), the rest] */
function wants(m) {
  const sites = new Set(), rest = new Set();
  for (const x of [...m.host_permissions || [], ...(m.content_scripts || []).filter(c => String(c.js) !== 'tzt_shim.js').flatMap(c => c.matches || []), ...m.permissions || []]) {
    const at = x === '<all_urls>' ? '*' : (/^(?:\*|https?|wss?):\/\/([^/]+)\//.exec(x) || [])[1];
    if (at) sites.add(at.replace(/^\*\.(?=.*\.)/, '')); else if (typeof x === 'string') rest.add(x);
  }
  return [sites.has('*') ? ['*'] : [...sites], [...rest]];
}
const some = l => l.slice(0, 8).join(T('، ', ', ')) + (l.length > 8 ? ' …' : '.');
function describe(m) {
  const [sites, rest] = wants(m);
  return [sites[0] === '*' ? T('تقدر تقرأ وتغيّر كل المواقع اللي تفتحها.', 'It can read and change every website you open.') : sites.length ? T('تقدر تقرأ وتغيّر هذي المواقع: ', 'It can read and change these websites: ') + some(sites) : '',
    rest.length ? T('تستعمل: ', 'It uses: ') + some(rest) : '',
    rest.some(x => /^(declarativeNetRequest|webRequest)/.test(x)) ? T('قواعدها على الطلبات (مثل حجب الإعلانات) ما لها أثر هنا: هذا شغل مانع الإعلانات اللي في 3zT.', "Its rules about requests (such as blocking ads) have no effect here: 3zT's own ad blocker does that.") : ''].filter(Boolean).join(' ');
}
let asking = false;   // one question at a time for all pages of the store
async function once(f) { if (asking) return false; asking = true; try { return await f(); } finally { asking = false; } }

const status = (e, id, manifest) => {
  let m = {}; try { m = JSON.parse(manifest) || m; } catch (x) {}
  return m.manifest_version < 3 ? 'deprecated_manifest_version' : exts().getExtension(String(id)) ? 'enabled' : 'installable';
};
async function install(e, d) {
  const id = String(d && d.id), page = e.senderFrame; let m = null, icon = '', no = false; if (!ID.test(id)) return { result: 'invalid_id' };
  try { m = JSON.parse(d.manifest); } catch (x) {} if (!m) return { result: 'manifest_error' };
  if (busy.has(id)) return { result: 'install_in_progress' };
  if (status(e, id, d.manifest) !== 'installable') return { result: 'unknown_error' };
  busy.add(id);
  try {
    try { if (/^https:/.test(d.iconUrl)) icon = nativeImage.createFromBuffer(Buffer.from(await (await net.fetch(d.iconUrl)).arrayBuffer())).resize({ width: 96 }).toDataURL(); } catch (x) {}
    // what the page says about it, and again if the package itself wants more than that
    let said = null;
    const agree = async m => {
      const all = wants(m).flat(); if (process.env.TZT_E2E === '1' || said && all.every(x => said.includes(x))) return true;   // (automated tests only)
      said = all; return !(no = !await once(async () => (await host.ask(e.sender, { site: true, icon, ok: T('إضافة الإضافة', 'Add extension'), title: T(`إضافة "${d.localizedName}"؟`, `Add "${d.localizedName}"?`), detail: describe(m) })).ok));
    };
    if (!await agree(m)) return { result: 'user_cancelled' };
    const x = new URLSearchParams({ id, uc: '' }), dir = await download(id, UPDATES + '?' + new URLSearchParams({ response: 'redirect', acceptformat: 'crx2,crx3', x, prodversion: process.versions.chrome }), '', agree);
    try { await exts().loadExtension(dir); } catch (x) { await rmDir(path.dirname(dir)); throw x; }
    try { page.send('store:onInstalled', info(exts().getExtension(id))); } catch (x) {}   // (it may be gone by now)
    return { result: 'success' };
  } catch (x) {
    if (no) return { result: 'user_cancelled' };
    console.warn('[3zT] extension not installed', id, x.message); return { result: 'install_error', message: x.message };
  } finally { busy.delete(id); }
}
function info(ext) {
  const m = ext.manifest;
  return {
    description: m.description || '', enabled: true, homepageUrl: m.homepage_url || '', hostPermissions: m.host_permissions || [],
    icons: Object.keys(m.icons || {}).map(size => ({ size: parseInt(size), url: `chrome://extension-icon/${ext.id}/${size}/0` })),
    id: ext.id, installType: 'normal', isApp: false, mayDisable: true, name: m.name, offlineEnabled: !!m.offline_enabled,
    optionsUrl: m.options_page ? `chrome-extension://${ext.id}/${m.options_page}` : '', permissions: m.permissions || [], shortName: m.short_name || m.name,
    type: 'extension', updateUrl: m.update_url || '', version: m.version
  };
}
const DOORS = {
  install, status, all: () => exts().getAllExtensions().map(info),
  async remove(e, id) { const page = e.senderFrame, done = await once(() => host.remove(e.sender, String(id))); if (done) try { page.send('store:onUninstalled', id); } catch (x) {} return done; },
  async webgl() { await app.getGPUInfo('basic'); return app.getGPUFeatureStatus().webgl.startsWith('enabled') ? 'webgl_allowed' : 'webgl_blocked'; }
};
/* only the store itself may ask, in a page of its own: not a frame, not a private window */
ipcMain.handle('store', (e, what, ...a) => {
  const page = e.senderFrame;
  if (page && page === e.sender.mainFrame && page.origin === STORE && e.sender.session === session.defaultSession && Object.hasOwn(DOORS, what)) return DOORS[what](e, ...a);
});

module.exports = {
  root,
  async start(h) {
    host = h; const loaded = await loadAll();
    // (when the start is over: a worker that is replaced while it starts may not run until the next start)
    setTimeout(() => { app.on('browser-window-focus', check); setInterval(check, 5 * HOUR); check(); }, 20000);
    return loaded;
  }
};
