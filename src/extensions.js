'use strict';
/*
 * Browser extensions: the ones brought over from Chrome, folders added by hand, and installs from the Chrome Web
 * Store. All of them are adapted to Electron (ext-import.js) as copies in the profile folder.
 */
const { app, session, dialog, nativeImage, webContents } = require('electron');
const fs = require('fs');
const path = require('path');
const Kept = require('./kept');
const { settings, T } = require('./settings');
const { profiles, readExtStorage } = require('./chrome-import');
const EXT = require('./ext-import');
const FEAT = require('./features');
const PROFILE = require('./profile');

let windowOf = () => undefined, logError = console.warn;   // (from main.js, see loadAll)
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
let shimText = null;
const shim = () => (shimText === null ? (shimText = fs.readFileSync(path.join(__dirname, 'ext-shim.js'), 'utf8')) : shimText);
const extRoot = () => path.join(app.getPath('userData'), 'extensions');
function manifestName(dir) {
  try { const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8').replace(/^\uFEFF/, '')); return (m.name || '').toLowerCase(); } catch (e) { return ''; }
}
/* bring the user's Chrome extensions in (compatible ones, patched for Electron, with their settings) */
function importChromeExtensions() {
  const own = settings.data.extensions.filter(p => !p.startsWith(extRoot()));   // folders added by hand
  const r = EXT.importFromChrome(profiles(app), app.getPath('userData'), shim());
  // a folder added by hand (for example a modified build) wins over the copy imported from Chrome
  const ownNames = new Set(own.map(manifestName).filter(Boolean));
  const keep = r.imported.filter(x => !ownNames.has(manifestName(x.path)));
  settings.data.extensions = [...own, ...keep.map(x => x.path)];
  settings.save();
  return { imported: keep, skipped: r.skipped };
}
/* the user picked a folder: copy it into our extensions folder and patch the copy (the original folder is not changed) */
async function addExtensionFolder(dir) {
  const d = folderOf(dir);
  const slug = (path.basename(d === dir ? dir : path.dirname(d)) + '-' + Date.now().toString(36)).replace(/[^\w.-]+/g, '_');
  const dst = path.join(extRoot(), 'manual', slug);
  fs.mkdirSync(dst, { recursive: true });
  fs.cpSync(d, dst, { recursive: true, filter: s => !/[\\/]_metadata$/.test(s) });
  EXT.patch(dst, shim());
  return dst;
}

/* Chrome Web Store: the "Add to Chrome" button works on chromewebstore.google.com */
const storeRoot = () => path.join(app.getPath('userData'), 'webstore');
const STORE_URL = 'https://chromewebstore.google.com/';
async function setupWebStore() {
  const CWS = require('./vendor/chrome-web-store');
  // patch every store download for Electron before it is loaded (keeps its update address so it can update)
  globalThis.__tztCwsUnpacked = dir => { try { return EXT.patch(dir, shim(), { keepUpdateUrl: true }); } catch (e) { console.warn('patch failed', e.message); } };
  return CWS.installChromeWebStore({
    session: session.defaultSession, extensionsPath: storeRoot(), loadExtensions: true, autoUpdate: true,
    beforeInstall: async d => {
      if (process.env.TZT_E2E === '1') return { action: 'allow' };   // automated tests only
      let parent;
      try { parent = windowOf(webContents.fromFrame(d.frame)); } catch (e) {}
      const perms = [...new Set([...(d.manifest.permissions || []), ...(d.manifest.host_permissions || [])])].filter(x => typeof x === 'string');
      const r = await dialog.showMessageBox(parent, {
        type: 'question', title: '3zT', icon: d.icon && !d.icon.isEmpty() ? d.icon.resize({ width: 48 }) : undefined,
        buttons: [T('إضافة الإضافة', 'Add extension'), T('إلغاء', 'Cancel')], defaultId: 0, cancelId: 1, noLink: true,
        message: T(`إضافة "${d.localizedName}"؟`, `Add "${d.localizedName}"?`),
        detail: perms.length ? T('تقدر الإضافة: ', 'It can: ') + perms.slice(0, 8).join('، ') + (perms.length > 8 ? ' …' : '') : ''
      });
      return { action: r.response === 0 ? 'allow' : 'deny' };
    }
  });
}
function isStoreExt(ext) { return !!ext && typeof ext.path === 'string' && ext.path.startsWith(storeRoot() + path.sep); }
function removeExtension(id) {
  const ext = extApi().getExtension(id); if (!ext) return false;
  extApi().removeExtension(id);
  settings.data.extensions = settings.data.extensions.filter(p => p !== ext.path);
  settings.data.pinnedExt = (settings.data.pinnedExt || []).filter(x => x !== id);
  settings.save();
  if (ext.path.startsWith(extRoot())) { try { fs.rmSync(ext.path, { recursive: true, force: true }); } catch (err) {} }
  if (isStoreExt(ext)) { try { fs.rmSync(path.join(storeRoot(), id), { recursive: true, force: true }); } catch (err) {} }
  // like Chrome: removing an extension also removes what it saved
  session.defaultSession.clearStorageData({ origin: `chrome-extension://${id}` }).catch(() => {});
  setTimeout(() => { for (const k of ['Local Extension Settings', 'Sync Extension Settings', 'Managed Extension Settings']) { try { fs.rmSync(path.join(app.getPath('userData'), k, id), { recursive: true, force: true }); } catch (err) {} } }, 1500);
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
  const isTTV = dir => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')).name === '3zT TikTok View'; } catch (e) { return false; } };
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

/* the copies already on disk, when the patcher improved (also refreshes the shim)
   (level 4: what is missing in `chrome` is filled in for `browser` too, 3: the files it adds were renamed;
   Chrome Web Store installs are included, they keep their update address) */
function repatchAll() {
  const repatch = (base, opts) => {
    let names = []; try { names = fs.readdirSync(base); } catch (e) {}
    for (const n of names) { const d = path.join(base, n); if (fs.existsSync(path.join(d, 'manifest.json'))) { try { EXT.patch(d, shim(), opts); } catch (e) { logError('extension patch ' + n, e); } } }
  };
  try {
    for (const sub of ['', 'manual']) repatch(path.join(extRoot(), sub));
    let ids = []; try { ids = fs.readdirSync(storeRoot()); } catch (e) {}
    for (const id of ids) repatch(path.join(storeRoot(), id), { keepUpdateUrl: true });
  } catch (e) { logError('extension patch', e); }
}
/* Chrome's extensions again: the copies made from them before are replaced */
async function importAgain() {
  for (const x of extApi().getAllExtensions()) if (x.path.startsWith(extRoot()) && !x.path.includes(path.sep + 'manual' + path.sep)) { try { extApi().removeExtension(x.id); } catch (err) {} }
  const r = importChromeExtensions();
  for (const p of settings.data.extensions) { try { await loadExtensionDir(p); } catch (err) {} }
  return { imported: r.imported.map(x => x.name) };
}

/* at the start, before the first website opens
     windowOf   the window a page is in
     changed    one was added or removed */
async function loadAll(from) {
  ({ windowOf, logError } = from);
  if ((settings.data.extPatchLevel || 0) < 4) { repatchAll(); settings.data.extPatchLevel = 4; settings.save(); }
  if (!settings.data.extImported) {
    try { const r = importChromeExtensions(); console.log('[3zT] extensions imported:', r.imported.map(x => x.name).join(', ')); } catch (e) { console.warn('extension import failed', e.message); }
    settings.data.extImported = true; settings.save();
  }
  if (!PROFILE.separate) try { mergeBuiltInExtensions(); } catch (e) { console.warn('merge failed', e.message); }
  if (!PROFILE.separate) try { retireTikTokView(); } catch (e) { console.warn('TikTok View retire failed', e.message); }
  // all at the same time, not one after another
  const loaded = await Promise.all([
    ...settings.data.extensions.slice().map(p => loadExtensionDir(p).catch(e => console.warn('extension failed', p, e.message))),
    setupWebStore().catch(e => console.warn('web store failed', e.message))
  ]);
  if (extApi().getAllExtensions().length) {
    const queue = () => extApi().loadExtension(path.join(app.getPath('userData'), 'no-such-extension')).catch(() => {}), web = loaded.at(-1);
    reading = Promise.race([Promise.all([queue(), web && web.started]).then(queue), new Promise(done => setTimeout(done, 2000))]).then(() => { reading = null; });
  }
  for (const ev of ['extension-loaded', 'extension-unloaded']) extApi().on(ev, from.changed);
}

module.exports = { STORE_URL, extApi, extInfo, listExtensions, pinnedExtensions, importAgain, addExtensionFolder, loadExtensionDir, removeExtension, loadAll, whenRead };
