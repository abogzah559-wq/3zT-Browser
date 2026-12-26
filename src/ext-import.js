'use strict';
/*
 * Brings the user's Chrome extensions into 3zT Browser.
 *  - copies each compatible extension from Chrome's profile into our own folder
 *  - patches the copy so it runs in Electron (API shim for missing Chrome APIs)
 *  - carries over what the extension saved (two LevelDB folders)
 *  - skips ones that can't work here, ones replaced by a built-in feature, and ones the user declined
 */
const crypto = require('crypto');
const fs = require('fs');
const LEGACY = require('./legacy');
const path = require('path');

/* known extensions that are not brought over */
const KNOWN = new Set([
  'hpdpcjakhclhljfdkpjolonjlopbdhfk', 'kjhigpfcihnpjchpfnboofeecckigbmb',   // declined: Framegen, Video Quality Enhancer
  'nmmhkkegccagdldgiimedpiccmgmieda', 'ghbmnnjooekpmoecnnnilnnbdlolhkhi',   // Chrome's own: Web Store Payments, Google Docs Offline
  'ahmpjcflkgiildlgicmcieglgoilbfdp', 'mnjggcdmjocbbbhaepdhchncahnbgone', 'kalhfjomailhflienkfajocjodgjipie',   // built in: Free Download Manager, SponsorBlock, Clean YouTube
  'bgnkhhnnamicmpeenaelnjfhikgbkllg', 'gighmmpiobklfepjocnamgkkbiglidom', 'jpkfgepcmmchgfbjblnodjhldacghenp', 'cjpalhdlnbpafiamejdnhcphjbkeiagm',   // the ad blocker is built in: AdGuard, AdBlock, Pie Adblock, uBlock Origin
  'mpbjkejclgfgadiemmefgebjfooflfhl'   // needs offscreen documents: Buster
]);

/* anything else: these Chrome-only APIs are missing in Electron */
const unsupported = m => !!(m.app || m.theme) || [].concat(m.permissions || [], m.optional_permissions || []).some(p => p === 'nativeMessaging' || p === 'offscreen');

function chromeExtDirs(profileDir) {
  const base = path.join(profileDir, 'Extensions');
  const out = [];
  let ids = [];
  try { ids = fs.readdirSync(base); } catch (e) { return out; }
  for (const id of ids) {
    if (!/^[a-p]{32}$/.test(id)) continue;
    let vers = [];
    try { vers = fs.readdirSync(path.join(base, id)).filter(v => fs.existsSync(path.join(base, id, v, 'manifest.json'))); } catch (e) {}
    if (!vers.length) continue;
    vers.sort((a, b) => cmpVer(b, a));
    out.push({ id, dir: path.join(base, id, vers[0]), version: vers[0] });
  }
  return out;
}
function cmpVer(a, b) {
  const [pa, pb] = [a, b].map(v => String(v).split(/[._]/).map(Number));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}
/* (with comments, as Chrome allows them in it) */
function readManifest(dir) {
  return JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8').replace(/^\uFEFF/, '').replace(/("(?:\\.|[^"\\])*")|\/\/.*|\/\*[\s\S]*?\*\//g, (all, text) => text || ''));
}
/* its name as people see it; '' if it has none */
function nameOf(dir) {
  let m; try { m = readManifest(dir); } catch (e) { return ''; }
  const key = (/^__MSG_(\w+)__$/.exec(m.name || '') || [])[1]; if (!key) return m.name || '';
  for (const loc of ['ar', m.default_locale || 'en', 'en', 'en_US']) {
    try {
      const msgs = JSON.parse(fs.readFileSync(path.join(dir, '_locales', loc, 'messages.json'), 'utf8').replace(/^\uFEFF/, ''));
      const k = Object.keys(msgs).find(x => x.toLowerCase() === key.toLowerCase());
      if (k) return msgs[k].message;
    } catch (e) {}
  }
  return '';
}

const copyDir = (src, dst, but) => fs.promises.cp(src, dst, { recursive: true, filter: s => path.basename(s) !== but });
const rmDir = p => fs.promises.rm(p, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
/* a folder that is whole takes the place of another one. (Windows does not let it be renamed while an antivirus looks at it: copied then) */
async function moveDir(from, to) {
  await rmDir(to);
  try { await fs.promises.rename(from, to); } catch (e) { await copyDir(from, to); await rmDir(from); }
}

/* a copy that was patched before: points its manifest back at the extension's own worker, so the patch below does it anew.
   Returns the files that patch had made for it (3zT's names from before 0.22.0 too) */
const within = name => path.posix.normalize('/' + String(name).replace(/\\/g, '/')).slice(1);   // (a name in its manifest never leads out of its folder)
const ADDED = [LEGACY.EXT_BG, LEGACY.EXT_SHIM, LEGACY.EXT_STORE, 'tzt_shim.js', 'tzt_store.js'];
function unpatch(dir, m) {
  const bg = within(m.background && m.background.service_worker || '');
  if (path.posix.basename(bg) !== LEGACY.EXT_BG && !/^tzt_bg(_\w+)?\.js$/.test(path.posix.basename(bg))) return [];
  const own = [...fs.readFileSync(path.join(dir, bg), 'utf8').matchAll(/['"]\.?\/?([^'"]+)['"]/g)].map(x => x[1]).filter(n => !ADDED.includes(n)).at(-1);
  if (own) m.background.service_worker = own; else delete m.background;
  return [bg, LEGACY.EXT_SHIM, LEGACY.EXT_STORE].filter(f => fs.existsSync(path.join(dir, f)));
}

const STORE = 'https://chromewebstore.google.com', RULES = '.tzt.json', ownRules = p => (String(p).endsWith(RULES) ? p.slice(0, -RULES.length) : p);
/* make a copied extension run in Electron. store: 3zT keeps it up to date (it came from the Chrome Web Store); key: its maker's */
function patch(dir, shimSource, { store, key } = {}) {
  const put = (name, text) => fs.writeFileSync(path.join(dir, name), text), m = readManifest(dir), old = unpatch(dir, m);
  let bg = ''; store ||= old.includes(LEGACY.EXT_STORE); if (key) m.key = key;
  // one that wants to know where pages go: ext-nav.js, which has to be in every page for it
  if (m.content_scripts) m.content_scripts = m.content_scripts.filter(cs => String(cs.js) !== 'tzt_shim.js' || cs.css);
  if ((m.permissions || []).includes('webNavigation')) {
    shimSource += '\n' + fs.readFileSync(path.join(__dirname, 'ext-nav.js'), 'utf8'); if (!m.permissions.includes('scripting')) m.permissions.push('scripting');
    m.content_scripts = [{ matches: ['<all_urls>'], js: ['tzt_shim.js'], run_at: 'document_start', all_frames: true, match_about_blank: true }, ...m.content_scripts || []];
  }
  // its lists of rules for requests: Electron asks no extension's rules while a program looks at requests itself, as 3zT's
  // blocker always does. Chromium read them all the same, and kept them (24 MB for the lists of uBlock Origin Lite). It gets
  // an empty one for each: the extension can still turn them on and off, and finds its own where they were (ext-shim.js)
  for (const r of m.declarative_net_request?.rule_resources || []) { r.path = within(ownRules(r.path)) + RULES; put(r.path, '[]'); }
  put('tzt_shim.js', shimSource);
  // background: load the shim first. In the folder of the extension's own worker, which looks for its other files beside itself
  if (m.background && m.background.service_worker) {
    const own = '/' + within(m.background.service_worker), files = [...(store ? ['/tzt_store.js'] : []), '/tzt_shim.js', own].map(f => JSON.stringify(f));
    // (Chromium knows a worker by its address. After it was ended from outside it goes on with the script it had: other contents, another name)
    bg = path.posix.join(path.posix.dirname(own), `tzt_bg_${crypto.createHash('sha256').update(files + m.version + shimSource).digest('hex').slice(0, 8)}.js`).slice(1);
    if (store) put('tzt_store.js', 'self.__tztStore = true;\n');
    put(bg, m.background.type === 'module' ? files.map(f => `import ${f};\n`).join('') : `importScripts(${files.join(', ')});\n`);
    m.background = Object.assign({}, m.background, { service_worker: bg });
    delete m.background.scripts;              // MV3 + leftover MV2 "scripts" confuses Electron
  }
  // content scripts (the part that runs inside websites): shim first too, so they read the
  // same storage the popup writes to. MAIN-world scripts have no chrome.* APIs: leave them.
  for (const cs of m.content_scripts || []) {
    cs.exclude_matches = [...new Set([...(cs.exclude_matches || []), STORE + '/*'])];   // (no extension in the store's own page, as in Chrome)
    if (cs.world === 'MAIN' || !Array.isArray(cs.js) || !cs.js.length) continue;
    if (cs.js[0] !== 'tzt_shim.js') cs.js = ['tzt_shim.js', ...cs.js.filter(j => j !== 'tzt_shim.js' && j !== LEGACY.EXT_SHIM)];
  }
  // extension pages (popup, options...): shim before their own scripts
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) { walk(f); continue; }
      if (!/\.html?$/i.test(e.name)) continue;
      let s = fs.readFileSync(f, 'utf8');
      if (s.includes(LEGACY.EXT_SHIM)) { s = s.split(LEGACY.EXT_SHIM).join('tzt_shim.js'); fs.writeFileSync(f, s); continue; }
      if (s.includes('tzt_shim.js')) continue;
      const top = [/<head(\s[^>]*)?>/i, /<html(\s[^>]*)?>/i, /<!doctype[^>]*>/i].map(r => r.exec(s)).find(Boolean), at = top ? top.index + top[0].length : 0;
      s = s.slice(0, at) + '<script src="/tzt_shim.js"></script>' + s.slice(at);
      fs.writeFileSync(f, s);
    }
  })(dir);
  if (!store) delete m.update_url;  // copies from Chrome never self-update; store installs keep it (3zT updates them)
  put('manifest.new', JSON.stringify(m, null, 1)); fs.renameSync(path.join(dir, 'manifest.new'), path.join(dir, 'manifest.json'));   // (whole: with it the copy is complete)
  for (const f of old) if (f !== bg) fs.rmSync(path.join(dir, f), { force: true });   // nothing refers to them any more
  return m;
}

/* copy what the extension saved (two LevelDB folders) so it keeps the user's choices */
const SAVED = ['Local Extension Settings', 'Sync Extension Settings'];
async function copySettings(profileDir, userData, id) {
  if (SAVED.some(kind => fs.existsSync(path.join(userData, kind, id)))) return;   // already has its own settings here
  for (const kind of SAVED) {
    const src = path.join(profileDir, kind, id), dst = path.join(userData, kind, id);
    if (fs.existsSync(src)) await copyDir(src, dst, 'LOCK').catch(() => rmDir(dst));
  }
}

/* Import from the given Chrome profiles into <userData>/extensions: [{ id, name, path }]. A copy that is there already is
   replaced by one that is whole, or stays */
async function importFromChrome(profileDirs, userData, shimSource) {
  const imported = [], seen = new Set();
  for (const prof of profileDirs) for (const { id, dir } of chromeExtDirs(prof)) {
    if (seen.has(id) || KNOWN.has(id)) continue; seen.add(id);
    const dst = path.join(userData, 'extensions', id), fresh = dst + '.new';
    try {
      if (unsupported(readManifest(dir))) continue;
      await rmDir(fresh); await copyDir(dir, fresh, '_metadata'); patch(fresh, shimSource); await moveDir(fresh, dst);
      await copySettings(prof, userData, id); imported.push({ id, name: nameOf(dst), path: dst });
    } catch (e) { console.warn('[3zT] not brought over', id, e.message); await rmDir(fresh); }
  }
  return imported;
}

module.exports = { importFromChrome, patch, readManifest, nameOf, cmpVer, copyDir, moveDir, rmDir, SAVED, STORE };
