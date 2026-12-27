'use strict';
/*
 * Browser extensions: the ones brought over from Chrome, folders added by hand, and installs from the Chrome Web
 * Store. All of them are adapted to Electron (ext-import.js) as copies in the profile folder.
 */
const { app, session, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const Kept = require('./kept');
const { settings, T } = require('./settings');
const { profiles, readExtStorage } = require('./chrome-import');
const EXT = require('./ext-import');
const WEBSTORE = require('./webstore');
const { idOfKey } = require('./crx');
const FEAT = require('./features');
const PROFILE = require('./profile');

let ask = async () => ({ ok: false }), logError = console.warn;   // (from main.js, see loadAll)
/* The scripts extensions put into pages are read only after `loadExtension` has answered, and a page that begins before that
   never gets them: Dark Reader was not at work on the first page after most starts. They are read by the same queue that
   looks for an extension's folder, so an answer about a folder that is not there means: all read. Some extensions name
   their scripts only when their worker runs (uBlock Origin Lite), so that is waited for too. Meanwhile the first website is
   asked for, and waits with its first line (its question to the browser is answered then). */
let reading = null;
const whenRead = f => { if (reading) reading.then(f); else f(); };

const extApi = () => session.defaultSession.extensions;
/* the folder with the manifest: this one, or one just inside it */
function folderOf(dir) {
  const d = [dir, ...fs.readdirSync(dir).map(n => path.join(dir, n))].find(p => fs.existsSync(path.join(p, 'manifest.json')));
  if (!d) throw new Error('no manifest.json');
  return d;
}
async function loadExtensionDir(dir) {
  // websites only: never our new tab / toolbar (file:// pages)
  return extApi().loadExtension(folderOf(dir), { allowFileAccess: false });
}
const icons = new Kept(100);   // path + version -> its picture (the bar asks for it with every change)
function extIcon(ext) {
  const key = ext.path + ' ' + ext.version;
  if (!icons.has(key)) icons.set(key, readIcon(ext));
  return icons.get(key);
}
function readIcon(ext) {
  try {
    const m = ext.manifest || {};
    const icons = m.icons || (m.action && m.action.default_icon) || (m.browser_action && m.browser_action.default_icon) || {};
    const pick = typeof icons === 'string' ? icons : icons[Object.keys(icons).sort((a, b) => b - a)[0]];
    if (!pick) return '';
    const img = nativeImage.createFromPath(path.join(ext.path, pick));
    return img.isEmpty() ? '' : img.resize({ width: 32 }).toDataURL();
  } catch (e) { return ''; }
}
function extInfo(e) {
  const m = e.manifest || {};
  const opt = (m.options_ui && m.options_ui.page) || m.options_page || '';
  const act = m.action || m.browser_action || {};
  return {
    id: e.id, name: e.name, version: e.version, icon: extIcon(e),
    options: opt ? `chrome-extension://${e.id}/${opt.replace(/^\//, '')}` : '',
    popup: act.default_popup ? act.default_popup.replace(/^\//, '') : '',
    pinned: (settings.data.pinnedExt || []).includes(e.id)
  };
}
function listExtensions() { return extApi().getAllExtensions().map(extInfo); }
function pinnedExtensions() {
  const ids = settings.data.pinnedExt || [];
  return ids.map(id => extApi().getExtension(id)).filter(Boolean).map(extInfo);
}
let shimText = '';
const shim = () => (shimText ||= fs.readFileSync(path.join(__dirname, 'ext-shim.js'), 'utf8')).replace('stay = []', () => 'stay = ' + JSON.stringify(settings.data.extSyncInLocal || []));
const extRoot = () => path.join(app.getPath('userData'), 'extensions');
/* the id a folder's extension has everywhere, if its manifest names its maker's key */
const idAt = dir => { try { return idOfKey(Buffer.from(EXT.readManifest(dir).key, 'base64')); } catch (e) { return ''; } };
/* every copy of an extension goes, but for the one in `but` */
function forget(id, but) {
  const gone = settings.data.extensions.filter(p => p !== but && idAt(p) === id);
  settings.data.extensions = settings.data.extensions.filter(p => !gone.includes(p));
  for (const p of [...gone.filter(p => p.startsWith(extRoot() + path.sep)), path.join(WEBSTORE.root(), id)]) try { fs.rmSync(p, { recursive: true, force: true }); } catch (e) {}
}
/* bring the user's Chrome extensions in (compatible ones, patched for Electron, with their settings): their names. A copy
   from an earlier time stays when Chrome does not have it any more */
async function importChromeExtensions() {
  const got = await EXT.importFromChrome(profiles(app), app.getPath('userData'), shim()), fromChrome = p => path.dirname(p) === extRoot();
  // a folder added by hand (for example a modified build) wins over the copy imported from Chrome
  const own = settings.data.extensions.filter(p => !fromChrome(p)), nameAt = p => EXT.nameOf(p).toLowerCase(), names = new Set(own.map(nameAt).filter(Boolean)), other = p => !names.has(nameAt(p));
  settings.data.extensions = [...own, ...new Set([...settings.data.extensions.filter(fromChrome), ...got.map(x => x.path)].filter(other))];
  settings.save();
  return got.filter(x => other(x.path)).map(x => x.name);
}
/* the user picked a folder: copy it into our extensions folder, patch the copy (the original folder is not changed) and
   load it. Returns its name */
async function addExtensionFolder(dir) {
  const d = folderOf(dir);
  const slug = (path.basename(d === dir ? dir : path.dirname(d)) + '-' + Date.now().toString(36)).replace(/[^\w.-]+/g, '_');
  const dst = path.join(extRoot(), 'manual', slug);
  try {
    await EXT.copyDir(d, dst, '_metadata'); EXT.patch(dst, shim());
    const ext = await loadExtensionDir(dst);
    settings.data.extensions = [...settings.data.extensions, dst]; forget(ext.id, dst); settings.save();   // (the same one from before is replaced)
    return ext.name;
  } catch (e) { await EXT.rmDir(dst); throw e; }
}

/* the ✕ in the bar's list, and "Remove" on the store's page. `page`: who asks */
async function askRemove(page, id) {
  const ext = extApi().getExtension(id); if (!ext) return false;
  const sure = process.env.TZT_E2E === '1' || (await ask(page, { icon: extIcon(ext), title: T(`إزالة "${ext.name}"؟`, `Remove "${ext.name}"?`), ok: T('إزالة', 'Remove'), risky: true })).ok;   // (automated tests only)
  return sure && removeExtension(id);
}
/* like Chrome: with an extension goes what it saved. Windows lets nobody delete a file that Chromium has open, and that is
   until 3zT ends: the next start deletes the rest (extGone), unless the extension is back by then */
const saved = id => ['Local', 'Sync', 'Managed'].map(k => path.join(app.getPath('userData'), k + ' Extension Settings', id));
const gone = (id, yes) => { const list = (settings.data.extGone || []).filter(x => x !== id); if (yes || list.length !== (settings.data.extGone || []).length) { settings.data.extGone = yes ? [...list, id] : list; settings.save(); } };
function removeExtension(id) {
  const ext = extApi().getExtension(id); if (!ext) return false;
  extApi().removeExtension(id);
  if (ext.path.startsWith(extRoot() + path.sep)) try { fs.rmSync(ext.path, { recursive: true, force: true }); } catch (err) {}
  settings.data.extensions = settings.data.extensions.filter(p => p !== ext.path); forget(id);
  for (const list of ['pinnedExt', 'extSyncInLocal']) if (settings.data[list]) settings.data[list] = settings.data[list].filter(x => x !== id);
  gone(id, true);
  session.defaultSession.clearStorageData({ origin: `chrome-extension://${id}` }).catch(() => {});
  setTimeout(() => { if (!extApi().getExtension(id)) for (const d of saved(id)) try { fs.rmSync(d, { recursive: true, force: true }); } catch (err) {} }, 1500);
  return true;
}

/* the extensions that are now built in: carry their settings over once, then remove them */
const MERGED = { sponsorBlock: 'mnjggcdmjocbbbhaepdhchncahnbgone', cleanYT: 'kalhfjomailhflienkfajocjodgjipie' };
function mergeBuiltInExtensions() {
  if (settings.data.mergedExt) return;
  const ud = app.getPath('userData');
  const local = id => readExtStorage(path.join(ud, 'Local Extension Settings', id));
  const chromeStore = (kind, id) => { for (const p of profiles(app)) { const s = readExtStorage(path.join(p, kind, id)); if (Object.keys(s).length) return s; } return {}; };
  try {
    let cy = local(MERGED.cleanYT); if (!Object.keys(cy).length) cy = chromeStore('Sync Extension Settings', MERGED.cleanYT);
    const clean = FEAT.cleanFromExtension(cy);
    if (Object.keys(clean).length) settings.data.ytClean = Object.assign({}, settings.data.ytClean, clean);
  } catch (e) {}
  const ids = Object.values(MERGED);
  settings.data.extensions = (settings.data.extensions || []).filter(p => !ids.some(id => p.includes(id)));
  settings.data.pinnedExt = (settings.data.pinnedExt || []).filter(id => !ids.includes(id));
  for (const id of ids) { try { fs.rmSync(path.join(extRoot(), id), { recursive: true, force: true }); } catch (e) {} }
  settings.data.mergedExt = true; settings.save();
}

/* The standalone "3zT TikTok View" extension duplicates the built-in layout (src/inject/social-view.*): a copy
   added as an extension is not loaded, so the two never run together. Its source folder is not touched. */
function retireTikTokView() {   // (every start: a few small files read; Chrome's import could bring it back)
  const isTTV = dir => EXT.nameOf(dir) === '3zT TikTok View';
  // (and any extension copy whose folder is gone: it can't load, and it was tried again at every start)
  const lost = (settings.data.extensions || []).filter(p => p.startsWith(extRoot() + path.sep) && !fs.existsSync(path.join(p, 'manifest.json')));
  if (lost.length) { settings.data.extensions = settings.data.extensions.filter(p => !lost.includes(p)); settings.save(); }
  const gone = (settings.data.extensions || []).filter(isTTV);
  if (gone.length) {
    settings.data.extensions = settings.data.extensions.filter(p => !gone.includes(p));
    for (const p of gone) if (p.startsWith(extRoot() + path.sep)) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (e) {} }
    console.log('[3zT] 3zT TikTok View is built in now: the extension copy was removed');
    settings.save();
  }
}

/* what extensions saved in `storage.sync` was in the folder of `storage.local` up to 0.25.1 (ext-shim.js). Once, before they
   run: everything is put into the folder of `sync` as well, `local` keeps it. `sync` takes 100 KB, as in Chrome; who has more
   than fits with some room stays with one folder for both */
async function splitStorage() {
  const [local, sync] = EXT.SAVED.map(kind => path.join(app.getPath('userData'), kind)), stay = [];
  let ids = []; try { ids = fs.readdirSync(local); } catch (e) {}
  for (const id of ids) {
    const from = path.join(local, id), to = path.join(sync, id), all = Object.entries(readExtStorage(from));
    if (settings.lost && Object.keys(readExtStorage(to)).length) continue;   // (it was done before: only the note of it is gone)
    if (all.length > 400 || Buffer.byteLength(JSON.stringify(all)) > 80000 || Object.keys(readExtStorage(to)).length) { stay.push(id); continue; }
    await EXT.rmDir(to); await EXT.copyDir(from, to, 'LOCK').catch(() => { stay.push(id); return EXT.rmDir(to); });
  }
  if (stay.length) settings.data.extSyncInLocal = stay;
}
/* the copies already on disk, when the patcher improved (also refreshes the shim)
   (level 5: `storage.sync` is Chromium's own, a worker in a folder finds what is beside it, 4: what is missing in `chrome` is
   filled in for `browser` too, 3: the files it adds were renamed; Chrome Web Store installs keep their update address) */
function repatchAll() {
  const list = base => { try { return fs.readdirSync(base).map(n => path.join(base, n)); } catch (e) { return []; } };
  const repatch = (dirs, opts) => { for (const d of dirs) if (fs.existsSync(path.join(d, 'manifest.json'))) try { EXT.patch(d, shim(), opts); } catch (e) { logError('extension patch ' + path.basename(d), e); } };
  repatch([...list(extRoot()), ...list(path.join(extRoot(), 'manual'))]); repatch(list(WEBSTORE.root()).flatMap(list), { store: true });
}
/* Chrome's extensions again: the copies made from them before are replaced */
async function importAgain() {
  for (const x of extApi().getAllExtensions()) if (path.dirname(x.path) === extRoot()) try { extApi().removeExtension(x.id); } catch (err) {}
  const imported = await importChromeExtensions(), up = new Set(extApi().getAllExtensions().map(x => x.path));
  for (const p of settings.data.extensions) if (!up.has(p)) try { await loadExtensionDir(p); } catch (err) {}
  return { imported };
}

/* at the start, before the first website opens
     ask        a question in the window of a page: menus.js
     changed    one was added or removed */
async function loadAll(from) {
  ({ ask, logError } = from);
  for (const id of settings.data.extGone || []) { await Promise.all(saved(id).map(d => EXT.rmDir(d).catch(() => {}))); gone(id); }
  if ((settings.data.extPatchLevel || 0) < 5) { await splitStorage(); repatchAll(); settings.data.extPatchLevel = 5; settings.save(); }
  if (!settings.data.extImported) {
    try { console.log('[3zT] extensions imported:', (await importChromeExtensions()).join(', ')); } catch (e) { console.warn('extension import failed', e.message); }
    settings.data.extImported = true; settings.save();
  }
  if (!PROFILE.separate) try { mergeBuiltInExtensions(); } catch (e) { console.warn('merge failed', e.message); }
  if (!PROFILE.separate) try { retireTikTokView(); } catch (e) { console.warn('TikTok View retire failed', e.message); }
  // all at the same time, not one after another
  const loaded = await Promise.all([
    ...settings.data.extensions.slice().map(p => loadExtensionDir(p).catch(e => console.warn('extension failed', p, e.message))),
    WEBSTORE.start({ ask, shim, remove: askRemove }).catch(e => console.warn('web store failed', e.message))
  ]);
  if (extApi().getAllExtensions().length) {
    const queue = () => extApi().loadExtension(path.join(app.getPath('userData'), 'no-such-extension')).catch(() => {}), web = loaded.at(-1);
    reading = Promise.race([Promise.all([queue(), web && web.started]).then(queue), new Promise(done => setTimeout(done, 2000))]).then(() => { reading = null; });
  }
  extApi().on('extension-loaded', (e, x) => gone(x.id));
  for (const ev of ['extension-loaded', 'extension-unloaded']) extApi().on(ev, from.changed);
}

module.exports = { STORE_URL: EXT.STORE + '/', extApi, extInfo, listExtensions, pinnedExtensions, importAgain, addExtensionFolder, askRemove, removeExtension, loadAll, whenRead };
