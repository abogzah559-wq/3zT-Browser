'use strict';
/*
 * Silent updates (Windows, installed copies only).
 *  - while you browse: checks GitHub for a newer release (shortly after start, then every few hours),
 *    downloads the setup in the background and checks its SHA-256 against GitHub's
 *  - when the browser closes: runs the setup silently (no windows, no questions)
 *  - light updates: when only 3zT's own code changed (same Electron), the release also carries
 *    3zT-app.json, the resources/app folder alone (a few MB). It is swapped in when the browser
 *    closes, in about a second, instead of reinstalling all of Chromium. If the new version never
 *    shows a window, the one before it comes back (boot.js).
 *  - next start: the bar shows a short green "Updated" note with a "Details" button (release notes)
 * Portable copies and development runs never update themselves.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { app, net } = require('electron');
const PROFILE = require('./profile');

const REPO = 'abogzah559-wq/3zT-Browser';
const API = process.env.TZT_UPDATE_URL || `https://api.github.com/repos/${REPO}/releases/latest`;
// a small file each release carries, same fields as the API's answer. Served as a plain download, so it has no
// GitHub API rate limit (60 requests an hour per address). Releases without it: the API.
const LATEST = process.env.TZT_UPDATE_URL ? '' : `https://github.com/${REPO}/releases/latest/download/latest.json`;
const ASSET = '3zT-Browser-Setup.exe';
const APP_ASSET = '3zT-app.json';
// the project's update-signing public key (Ed25519). Releases carry 3zT-Browser-Setup.exe.sig, made in CI with
// the private key that only GitHub Actions holds (secret UPDATE_SIGNING_KEY). No valid signature, no update.
const PUBLIC_KEY = 'MCowBQYDK2VwAyEAVz6B4sGbgoTfKFrZZ/1Yr08tgxYQc879WRlYKxCY+s4=';
// automated tests point the browser at a fake release (TZT_UPDATE_URL); only then may they bring their own key
const KEY = crypto.createPublicKey({ key: Buffer.from(process.env.TZT_UPDATE_URL && process.env.TZT_UPDATE_PUBKEY || PUBLIC_KEY, 'base64'), format: 'der', type: 'spki' });
// what is signed: the file name, the version and the file's SHA-256
const signedText = (ver, sha, name = ASSET) => `${name}\n${ver}\n${sha}`;
const FIRST_CHECK_MS = +(process.env.TZT_UPDATE_DELAY || 60 * 1000);
const EVERY_MS = 4 * 3600 * 1000;

const dir = () => path.join(app.getPath('userData'), 'update');
const pendingFile = () => path.join(dir(), 'pending.json');
const lockFile = () => path.join(dir(), 'installing.lock');
const trialFile = () => path.join(dir(), 'trial.json');     // a light update that has not shown a window yet (boot.js)
const failedFile = () => path.join(dir(), 'failed.json');   // the version boot.js went back from
const resources = () => path.join(path.dirname(process.execPath), 'resources');

// a copy on a separate profile leaves the installed one alone, unless a test serves it an update
const OFF = PROFILE.separate && !process.env.TZT_UPDATE_URL;

/* only a copy installed by our setup updates itself (the uninstaller sits next to the exe) */
function installed() {
  if (process.platform !== 'win32' || !app.isPackaged || OFF) return false;
  return fs.existsSync(path.join(path.dirname(process.execPath), 'unins000.exe'));
}

function newer(a, b) {   // is version a newer than b?
  const p = v => String(v).replace(/^v/, '').split(/[.-]/).map(x => parseInt(x, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
}
function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } }
function sha256File(f) {
  return new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', d => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });
}

/* release notes: the English list under "## What's new in <version>" and the Arabic one in a hidden
   "<!-- 3zt-ar … -->" block of the same text; releases before 0.15.1 use "### English" / "### العربية" parts. */
function notesFor(body, lang) {
  const text = String(body || '').replace(/\r/g, '');
  const part = name => { const m = text.match(new RegExp('^###\\s*' + name + '\\s*\\n([\\s\\S]*?)(?=^###\\s|^##\\s|<!--|$(?![\\s\\S]))', 'm')); return m ? m[1].trim() : ''; };
  const lines = s => s.split('\n').map(l => l.replace(/^\s*[-*]\s+/, '').replace(/\*\*/g, '').trim()).filter(l => l && !/^<!--|-->$|^#{1,4}\s/.test(l));
  const hidden = (/<!--\s*3zt-ar\s*\n([\s\S]*?)-->/.exec(text) || [])[1] || '';
  const news = (/^##\s*What's new[^\n]*\n([\s\S]*?)(?=^##\s|^###\s*(?:Page speed|Resource use|Memory)|<!--|$(?![\s\S]))/m.exec(text) || [])[1] || '';
  const ar = lines(part('العربية') || hidden), en = lines(part('English') || news);
  return lang === 'en' ? (en.length ? en : ar) : (ar.length ? ar : en);
}

let busy = false, timer = null, log = () => {};

/* returns { state: 'latest' | 'ready' | 'error', version } (the settings page shows it) */
async function check() {
  if (busy) return { state: 'busy' }; busy = true;
  try {
    let rel = null;
    if (LATEST) {
      try { const l = await net.fetch(LATEST, { cache: 'no-store' }); if (l.ok) { const j = await l.json(); if (j && j.tag_name && Array.isArray(j.assets)) rel = j; } } catch (e) {}
    }
    if (!rel) {
      const r = await net.fetch(API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': '3zT-updater' } });
      if (!r.ok) { log('update check', r.status); return { state: 'error', error: 'HTTP ' + r.status }; }
      rel = await r.json();
    }
    const ver = String(rel.tag_name || '').replace(/^v/, '');
    if (!ver || !newer(ver, app.getVersion())) return { state: 'latest', version: app.getVersion() };
    if (readJson(failedFile())?.version === ver) { log('update: this version did not start here, skipped', ver); return { state: 'latest', version: app.getVersion() }; }
    const asset = (rel.assets || []).find(a => a.name === ASSET);
    if (!asset) return { state: 'error', error: 'the release has no setup file' };
    // already downloaded and verified?
    const pend = readJson(pendingFile());
    if (pend && pend.version === ver && fs.existsSync(pend.file)) return { state: 'ready', version: ver };
    if (await checkLight(rel, ver)) return { state: 'ready', version: ver };
    // the expected checksum: GitHub's own digest of the file, or the .sha256 file next to it
    let want = String(asset.digest || '').replace(/^sha256:/, '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(want)) {
      const sh = (rel.assets || []).find(a => a.name === ASSET + '.sha256');
      if (sh) { const t = await (await net.fetch(sh.browser_download_url)).text(); want = (t.match(/[0-9a-f]{64}/i) || [''])[0].toLowerCase(); }
    }
    if (!/^[0-9a-f]{64}$/.test(want)) { log('update: no checksum, skipped'); return { state: 'error', error: 'no checksum' }; }
    // the signature must match this version and checksum before anything is downloaded
    const sigAsset = (rel.assets || []).find(a => a.name === ASSET + '.sig');
    if (!sigAsset) { log('update: not signed, skipped'); return { state: 'error', error: 'not signed' }; }
    let sigOk = false;
    try {
      const sig = Buffer.from((await (await net.fetch(sigAsset.browser_download_url)).text()).trim(), 'base64');
      sigOk = sig.length === 64 && crypto.verify(null, Buffer.from(signedText(ver, want)), KEY, sig);
    } catch (e) {}
    if (!sigOk) { log('update: bad signature, skipped'); return { state: 'error', error: 'bad signature' }; }
    fs.mkdirSync(dir(), { recursive: true });
    const file = path.join(dir(), `3zT-Setup-${ver}.exe`), part = file + '.part';
    const d = await net.fetch(asset.browser_download_url);
    if (!d.ok || !d.body) { log('update download', d.status); return { state: 'error', error: 'HTTP ' + d.status }; }
    const out = fs.createWriteStream(part);
    const reader = d.body.getReader();
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      if (!out.write(Buffer.from(value))) await new Promise(r2 => out.once('drain', r2));
    }
    await new Promise((r2, j) => out.end(e => (e ? j(e) : r2())));
    const got = await sha256File(part);
    if (got !== want) { try { fs.unlinkSync(part); } catch (e) {} log('update: checksum mismatch'); return { state: 'error', error: 'checksum' }; }
    // keep only this setup
    for (const n of fs.readdirSync(dir())) if (/^3zT-Setup-.*\.exe$/.test(n) && n !== path.basename(file)) { try { fs.unlinkSync(path.join(dir(), n)); } catch (e) {} }
    fs.renameSync(part, file);
    fs.writeFileSync(pendingFile(), JSON.stringify({ version: ver, file, sha: want, body: String(rel.body || '').slice(0, 20000), at: Date.now() }));
    log('update ready', ver);
    return { state: 'ready', version: ver };
  } catch (e) { log('update failed', e && e.message); return { state: 'error', error: String(e && e.message) }; }
  finally { busy = false; }
}

/* the program file this copy runs: Electron version + the exe generation the setup wrote (new icon -> new generation) */
function exeId() {
  let gen = '1';
  try { gen = fs.readFileSync(path.join(resources(), 'exegen.txt'), 'utf8').trim() || '1'; } catch (e) {}
  return `${process.versions.electron}+exe${gen}`;
}

/* light update: the app folder alone, signed like the setup, for the same Electron only */
async function checkLight(rel, ver) {
  try {
    const a = (rel.assets || []).find(x => x.name === APP_ASSET);
    const sa = (rel.assets || []).find(x => x.name === APP_ASSET + '.sig');
    if (!a || !sa) return false;
    const r = await net.fetch(a.browser_download_url);
    if (!r.ok) return false;
    const buf = Buffer.from(await r.arrayBuffer());
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    const sig = Buffer.from((await (await net.fetch(sa.browser_download_url)).text()).trim(), 'base64');
    if (!(sig.length === 64 && crypto.verify(null, Buffer.from(signedText(ver, sha, APP_ASSET)), KEY, sig))) { log('update: light bundle bad signature'); return false; }
    const b = JSON.parse(buf.toString('utf8'));
    if (b.version !== ver || b.electron !== exeId() || !b.files) return false;   // new Chromium or new program icon: full setup
    fs.mkdirSync(dir(), { recursive: true });
    const file = path.join(dir(), `3zT-app-${ver}.json`);
    fs.writeFileSync(file, buf);
    for (const n of fs.readdirSync(dir())) if (/^3zT-(Setup|app)-.*\.(exe|json)$/.test(n) && n !== path.basename(file)) { try { fs.unlinkSync(path.join(dir(), n)); } catch (e) {} }
    fs.writeFileSync(pendingFile(), JSON.stringify({ version: ver, file, kind: 'app', sha, body: String(rel.body || '').slice(0, 20000), at: Date.now() }));
    log('update ready (light)', ver);
    return true;
  } catch (e) { log('update: light bundle failed', e && e.message); return false; }
}

/* swap resources/app for the new one; the old folder comes back if anything fails, and stays until the new one has
   shown a window */
function applyLight(pend) {
  const res = resources();
  const cur = path.join(res, 'app'), next = path.join(res, 'app.next'), old = path.join(res, 'app.old');
  const b = JSON.parse(fs.readFileSync(pend.file, 'utf8'));
  fs.rmSync(next, { recursive: true, force: true });
  fs.rmSync(old, { recursive: true, force: true });
  for (const [rel, data] of Object.entries(b.files)) {
    const out = path.join(next, rel);
    if (!out.startsWith(next + path.sep)) throw new Error('bad path ' + rel);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, Buffer.from(data, 'base64'));
  }
  if (readJson(path.join(next, 'package.json'))?.version !== pend.version) throw new Error('bundle version');
  fs.writeFileSync(trialFile(), JSON.stringify({ from: app.getVersion(), to: pend.version }));
  fs.renameSync(cur, old);
  try { fs.renameSync(next, cur); } catch (e) { fs.renameSync(old, cur); fs.unlinkSync(trialFile()); throw e; }
}

/* the first window is open: the version before this one is no longer needed */
function settled() {
  fs.unlink(trialFile(), e => { if (!e) fs.rm(path.join(resources(), 'app.old'), { recursive: true, force: true }, () => {}); });
}

/* called when the browser is closing for good: install the waiting update silently */
function installOnQuit() {
  if (!installed()) return false;
  const pend = readJson(pendingFile());
  if (!pend || !pend.file || !fs.existsSync(pend.file) || !newer(pend.version, app.getVersion())) return false;
  // the files on disk may already be newer than the running copy (replaced while it ran): never go back
  const onDisk = readJson(path.join(app.getAppPath(), 'package.json'))?.version;
  if (onDisk && !newer(pend.version, onDisk)) { try { fs.unlinkSync(pendingFile()); } catch (e) {} return false; }
  // the file is checked again right before it is used: it waited on disk since it was verified
  try {
    const got = crypto.createHash('sha256').update(fs.readFileSync(pend.file)).digest('hex');
    if (!pend.sha || got !== pend.sha) { log('update: waiting file changed, dropped'); try { fs.unlinkSync(pendingFile()); fs.unlinkSync(pend.file); } catch (e) {} return false; }
  } catch (e) { log('update: waiting file unreadable', e && e.message); return false; }
  if (pend.kind === 'app') {
    try {
      applyLight(pend);
      fs.writeFileSync(path.join(dir(), 'updated.json'), JSON.stringify({ from: app.getVersion(), to: pend.version, body: pend.body || '' }));
      try { fs.unlinkSync(pendingFile()); fs.unlinkSync(pend.file); } catch (e) {}
    } catch (e) { log('light update failed', e && e.message); try { fs.unlinkSync(pendingFile()); } catch (x) {} }
    return false;   // nothing left running: the next start is the new version
  }
  try {
    // the setup removes this lock when it has finished copying (installer/3zT.iss)
    fs.writeFileSync(lockFile(), String(Date.now()));
    // remember what to show on the next start
    fs.writeFileSync(path.join(dir(), 'updated.json'), JSON.stringify({ from: app.getVersion(), to: pend.version, body: pend.body || '' }));
    // the setup itself, silent; it waits for / closes what is left of this browser before replacing files
    const child = spawn(pend.file, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', '/NOCANCEL', '/CLOSEAPPLICATIONS'],
      { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => { try { fs.unlinkSync(lockFile()); } catch (x) {} });
    child.unref();
    return true;
  } catch (e) { log('install on quit failed', e && e.message); try { fs.unlinkSync(lockFile()); } catch (x) {} return false; }
}

/* called first thing on start: an update is being installed right now -> ask the setup to open
   3zT again (with the same arguments) when it is done, and close this copy at once */
function waitIfInstalling() {
  if (process.platform !== 'win32') return false;
  let at = 0; try { at = +fs.readFileSync(lockFile(), 'utf8') || fs.statSync(lockFile()).mtimeMs; } catch (e) { return false; }
  if (Date.now() - at > 3 * 60 * 1000) { try { fs.unlinkSync(lockFile()); } catch (e) {} return false; }   // stale
  const q = quoteArg;
  try { fs.writeFileSync(path.join(dir(), 'relaunch.flag'), process.argv.slice(1).map(q).join(' ')); } catch (e) { return false; }
  return true;
}

/* one command-line argument the way Windows reads it back (CommandLineToArgvW):
   backslashes are only special right before a quote, so they are doubled there */
function quoteArg(a) {
  a = String(a);
  if (a && !/[\s"]/.test(a)) return a;
  let out = '"', bs = 0;
  for (const ch of a) {
    if (ch === '\\') { bs++; continue; }
    if (ch === '"') { out += '\\'.repeat(bs * 2 + 1) + '"'; bs = 0; continue; }
    out += '\\'.repeat(bs) + ch; bs = 0;
  }
  return out + '\\'.repeat(bs * 2) + '"';
}

/* leftovers of an update that is already installed (or older than this version) */
function cleanup() {
  try {
    const pend = readJson(pendingFile());
    if (pend && !newer(pend.version, app.getVersion())) { try { fs.unlinkSync(pendingFile()); } catch (e) {} }
    const keep = pend && newer(pend.version, app.getVersion()) ? path.basename(pend.file || '') : '';
    for (const n of fs.readdirSync(dir())) if (/^3zT-(Setup-.*\.exe(\.part)?|app-.*\.json)$/.test(n) && n !== keep) { try { fs.unlinkSync(path.join(dir(), n)); } catch (e) {} }
    // a light update that was interrupted half way
    for (const d of fs.existsSync(trialFile()) ? ['app.next'] : ['app.next', 'app.old']) fs.rmSync(path.join(resources(), d), { recursive: true, force: true });
  } catch (e) {}
}

/* after an update: what to show once (then forgotten) */
function takeUpdated(lang) {
  const f = path.join(dir(), 'updated.json');
  const u = readJson(f); if (!u) return null;
  try { fs.unlinkSync(f); } catch (e) {}
  if (u.to !== app.getVersion()) return null;   // the install did not happen
  return { from: u.from, to: u.to, notes: notesFor(u.body, lang) };
}

function start(opts = {}) {
  log = opts.log || log;
  if (OFF) return false;
  cleanup();
  if (!installed() && !process.env.TZT_UPDATE_URL) return false;
  clearTimeout(timer);
  timer = setTimeout(function tick() { check(); timer = setTimeout(tick, EVERY_MS); }, FIRST_CHECK_MS);
  return true;
}

module.exports = { quoteArg, start, check, installOnQuit, settled, waitIfInstalling, takeUpdated, installed, newer, notesFor, signedText };
