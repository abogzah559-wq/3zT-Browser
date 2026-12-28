// The update by itself, without Electron and without Windows: downloads that break, a folder that another program holds, and
// what a start does with an update that waits. (The installed browser: update-test.mjs, on Windows.)
//   node tests/updater.mjs
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ok, report } from './lib/report.mjs';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src'), V = '9.9.9', sleep = ms => new Promise(r => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-updater-')), json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const sha = d => crypto.createHash('sha256').update(d).digest('hex'), keys = crypto.generateKeyPairSync('ed25519');
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

/* an installed copy, version 0.1.0: the real start and update code, and a main.js that says which version it is */
let n = 0;
function install() {
  const at = path.join(tmp, String(++n)), exe = path.join(at, '3zT.exe'), res = path.join(at, 'resources'), src = path.join(res, 'app', 'src'), up = path.join(at, 'profile', 'update');
  fs.mkdirSync(src, { recursive: true }); fs.mkdirSync(up, { recursive: true });
  fs.writeFileSync(path.join(at, 'unins000.exe'), ''); fs.writeFileSync(path.join(res, 'app', 'package.json'), '{"version":"0.1.0"}');
  for (const f of ['boot', 'startlog', 'profile', 'installing', 'updater']) fs.copyFileSync(path.join(SRC, f + '.js'), path.join(src, f + '.js'));
  fs.writeFileSync(path.join(src, 'main.js'), `console.log('OPENS 0.1.0'); require('./updater').settled();`);
  return { at, exe, res, up, version: (d = 'app') => (json(path.join(res, d, 'package.json')) || {}).version, folders: () => fs.readdirSync(res).sort().join() };
}
/* version V as a light update that waits */
function waiting(c, main = `console.log('OPENS ${V}'); require('./updater').settled();`, more = {}) {
  const files = { 'package.json': JSON.stringify({ version: V }), 'src/main.js': main }; for (const f of ['boot', 'startlog', 'profile', 'installing', 'updater']) files[`src/${f}.js`] = fs.readFileSync(path.join(SRC, f + '.js'), 'utf8');
  const file = path.join(c.up, `3zT-app-${V}.json`), text = JSON.stringify({ version: V, files: Object.fromEntries(Object.entries(files).map(([k, t]) => [k, Buffer.from(t).toString('base64')])) });
  fs.writeFileSync(file, text); fs.writeFileSync(path.join(c.up, 'pending.json'), JSON.stringify({ version: V, file, kind: 'app', sha: sha(text), body: '', ...more })); return file;
}
/* as much of Electron and Windows as the start needs; `before` runs first. Says what was printed, and what was asked of the disk */
const RUN = path.join(tmp, 'run.js'); fs.writeFileSync(RUN, `
const Module = require('module'), fs = require('fs'), path = require('path'), { EventEmitter } = require('events'), load = Module._load, C = JSON.parse(process.argv[2]);
for (const [k, value] of Object.entries({ platform: 'win32', execPath: C.exe })) Object.defineProperty(process, k, { value });
process.getCreationTime = () => 0;
const app = Object.assign(new EventEmitter(), { isPackaged: true, getPath: () => path.join(C.at, 'profile'), setPath() {}, setName() {}, getVersion: () => JSON.parse(fs.readFileSync(path.join(C.res, 'app', 'package.json'), 'utf8')).version, getAppPath: () => path.join(C.res, 'app'),
  requestSingleInstanceLock: () => true, relaunch: () => console.log('AGAIN'), exit: c => process.exit(c) });
const version = app.getVersion(); app.getVersion = () => version;   // (Electron reads it once)
Module._load = (name, ...a) => (name === 'electron' ? { app, net: {} } : load(name, ...a));
let looks = 0; for (const k of ['readFileSync', 'readdirSync', 'statSync', 'existsSync', 'accessSync', 'writeFileSync']) { const was = fs[k]; fs[k] = (f, ...a) => { if (String(f).startsWith(path.join(C.at, 'profile'))) looks++; return was(f, ...a); }; }
if (process.env.BEFORE) eval(process.env.BEFORE);
setImmediate(() => console.log('LOOKS ' + looks));
if (C.quit) require(path.join(C.res, 'app', 'src', 'updater.js'))[process.env.QUIT](); else require(path.join(C.res, 'app', 'src', 'boot.js'));
`);
const run = (c, before = '', more = {}) => { const t = Date.now(), r = spawnSync(process.execPath, [RUN, JSON.stringify({ ...c, ...more })], { env: { ...process.env, BEFORE: before, QUIT: 'install', TZT_PROFILE: '' }, timeout: 60000 }); return { out: r.stdout.toString(), err: r.stderr.toString().slice(0, 300), ms: Date.now() - t }; };
const refuse = (from, times) => `{ let n = ${times}; const was = fs.renameSync; fs.renameSync = (a, b) => { if (/${from}$/.test(a) && n-- > 0) throw Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' }); return was(a, b); }; }`;

/* ---------- a start ---------- */
{
  const c = install(), r = run(c); ok('a start with nothing waiting: opens, after two looks in the update folder', /OPENS 0\.1\.0/.test(r.out) && !/AGAIN/.test(r.out) && +/LOOKS (\d+)/.exec(r.out)?.[1] <= 2, r.out + r.err);
}
{
  const c = install(), file = waiting(c); let r = run(c);
  ok('a light update still waits (Windows was shut down): the start puts it in and begins again', /AGAIN/.test(r.out) && !/OPENS/.test(r.out) && c.version() === V && c.version('app.old') === '0.1.0', `${r.out}${r.err} ${c.folders()}`);
  ok('it says what is new, once', json(path.join(c.up, 'updated.json'))?.to === V && !fs.existsSync(file) && !fs.existsSync(path.join(c.up, 'pending.json')), fs.readdirSync(c.up).join());
  r = run(c); ok('and the new version opens', r.out.includes('OPENS ' + V) && c.folders() === 'app', `${r.out}${r.err} ${c.folders()}`);
}
{
  const c = install(); waiting(c, `throw new Error('broken on purpose')`); let said = ''; for (let i = 0; i < 5 && !/OPENS/.test(said); i++) said += run(c).out;
  ok('one that cannot start: the version before it is back', /OPENS 0\.1\.0/.test(said) && c.version() === '0.1.0' && json(path.join(c.up, 'failed.json'))?.version === V, `${said} ${c.folders()}`);
}
{
  const c = install(); waiting(c, undefined, { sha: '0'.repeat(64) }); const r = run(c); ok('one that was changed while it waited is dropped, and the browser opens', /OPENS 0\.1\.0/.test(r.out) && c.version() === '0.1.0' && !fs.existsSync(path.join(c.up, 'pending.json')), r.out + r.err);
}
{
  const c = install(); waiting(c, undefined, { kind: undefined }); const r = run(c); ok('a whole setup is not run while somebody waits for the browser to open', /OPENS 0\.1\.0/.test(r.out) && !fs.existsSync(path.join(c.up, 'installing.lock')) && fs.existsSync(path.join(c.up, 'pending.json')), r.out + r.err);
}
{
  const c = install(), lock = path.join(c.up, 'installing.lock');
  fs.writeFileSync(lock, String(Date.now() - 60000)); let r = run(c); ok('a setup at work: the browser waits for it', !/OPENS/.test(r.out) && fs.existsSync(path.join(c.up, 'relaunch.flag')), r.out + r.err);
  fs.writeFileSync(lock, String(Date.now() + 3600e3)); r = run(c); ok('the mark of a setup from before the clock was set back: it opens', /OPENS/.test(r.out) && !fs.existsSync(lock), r.out + r.err);
}

/* ---------- the browser closes ---------- */
for (const [what, from, times, want] of [['the new folder is held for a moment', 'app\\.(new|next)', 2, V], ['the folder in use is held for a moment', 'app', 2, V], ['the folder in use stays held', 'app', 1e9, '0.1.0'], ['the new folder stays held', 'app\\.(new|next)', 1e9, '0.1.0']]) {
  const c = install(); waiting(c); const missing = `{ const was = Atomics.wait; Atomics.wait = (...a) => { if (!fs.existsSync(path.join(C.res, 'app'))) console.log('NO APP'); return was(...a); }; }`;
  const r = run(c, refuse('resources.' + from, times) + missing, { quit: true });
  ok(`the browser closes, ${what}: ${want === V ? 'the update goes in' : 'the version there stays'}`, c.version() === want && !/NO APP/.test(r.out), `${c.folders()} ${r.out}${r.err} ${r.ms} ms`);
  const s = run(c); ok('  and it opens', s.out.includes('OPENS ' + want), s.out + s.err);
}

/* ---------- the download ---------- */
{
  const c = install(), setup = crypto.randomBytes(3e6), file = path.join(c.up, `3zT-Setup-${V}.exe`), base = 'http://test/', name = '3zT-Browser-Setup.exe'; let answer = 'whole';
  process.env.TZT_UPDATE_URL = base + 'latest.json'; process.env.TZT_UPDATE_PUBKEY = keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const sign = (n, d) => crypto.sign(null, Buffer.from(`${n}\n${V}\n${sha(d)}`), keys.privateKey).toString('base64'), app = '3zT-app.json', light = Buffer.from(JSON.stringify({ version: V, electron: 'undefined+exe1', files: {} }));
  const files = { [name]: setup, [name + '.sig']: sign(name, setup) };   // (what the release has)
  const body = () => { let i = 0; return new ReadableStream({ pull(q) { if (answer === 'breaks' && i > 1e6) q.error(new Error('net::ERR_CONNECTION_RESET')); else if (i >= setup.length) q.close(); else { q.enqueue(new Uint8Array(setup.subarray(i, i += 65536))); } } }); };
  const net = { fetch: async u => { const n = u.slice(base.length); return n === 'latest.json' ? Response.json({ tag_name: 'v' + V, assets: Object.keys(files).map(n => ({ name: n, digest: 'sha256:' + sha(setup), browser_download_url: base + n })) }) : new Response(n === name ? body() : files[n]); } };
  const require = createRequire(import.meta.url), Module = require('node:module'), load = Module._load, real = { platform: process.platform, execPath: process.execPath };
  Module._load = (id, ...a) => (id === 'electron' ? { app: { getPath: () => path.join(c.at, 'profile'), getVersion: () => '0.1.0', isPackaged: true }, net } : load(id, ...a));
  for (const [k, value] of [['platform', 'win32'], ['execPath', c.exe]]) Object.defineProperty(process, k, { value, configurable: true });
  const UPD = require(path.join(SRC, 'updater.js')), ask = () => Promise.race([UPD.check(), sleep(8000).then(() => 'no answer in 8 seconds')]), open = new Set(), make = fs.createWriteStream;
  fs.createWriteStream = (...a) => { const s = make(...a); open.add(s); s.on('close', () => open.delete(s)); s.on('error', () => {}); return s; };

  answer = 'breaks'; let r = await ask(); await sleep(200); ok('the connection breaks: said, and no file is left open', r.state === 'error' && !open.size, `${JSON.stringify(r)}, ${open.size} open`);
  answer = 'whole'; const write = fs.write; let full = true; fs.write = (fd, ...a) => (full ? process.nextTick(a.at(-1), Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' })) : write(fd, ...a));
  r = await ask(); ok('the disk is full: said', r.state === 'error' && /ENOSPC/.test(r.error), JSON.stringify(r));
  full = false; r = await ask(); fs.write = write; ok('there is room again: the next look downloads it', r.state === 'ready' && json(path.join(c.up, 'pending.json'))?.version === V && fs.readFileSync(file).equals(setup), JSON.stringify(r));

  const pend = () => json(path.join(c.up, 'pending.json')), none = () => { fs.rmSync(path.join(c.up, 'pending.json'), { force: true }); fs.rmSync(file, { force: true }); }, setupSig = files[name + '.sig'];
  none(); files[name + '.sig'] = sign(name, light); r = await ask(); ok('a setup with the signature of another file is not taken', r.error === 'bad signature' && !pend() && !fs.existsSync(file), JSON.stringify(r));
  delete files[name + '.sig']; r = await ask(); ok('nor one without', r.error === 'not signed' && !pend(), JSON.stringify(r)); files[name + '.sig'] = setupSig;
  fs.writeFileSync(path.join(c.up, '3zT-Setup-0.1.1.exe'), 'old'); Object.assign(files, { [app]: light, [app + '.sig']: sign(app, light) });
  r = await ask(); ok('the same Electron: the light update waits, alone', r.state === 'ready' && pend()?.kind === 'app' && pend().sha === sha(light) && !fs.readdirSync(c.up).some(f => f.endsWith('.exe')), `${JSON.stringify(r)} ${fs.readdirSync(c.up)}`);
  none(); files[app + '.sig'] = sign(name, light); r = await ask(); ok('a light one signed as something else is not taken: the setup is', r.state === 'ready' && pend()?.version === V && !pend().kind && !fs.existsSync(path.join(c.up, `3zT-app-${V}.json`)), `${JSON.stringify(r)} ${fs.readdirSync(c.up)}`);

  /* what is new, as "Details" lists it: the text of the release is made here by the release job's own lines (.github/workflows/build.yml) */
  const ROOT = path.join(SRC, '..'), text = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r/g, ''), now = JSON.parse(text('package.json')).version;
  const lines = text('.github/workflows/build.yml').split('\n'), from = lines.findIndex(l => /^ *changes=/.test(l)), to = lines.findIndex(l => l.includes('<!-- 3zt-ar'));
  const released = spawnSync('bash', ['-c', lines.slice(from, to + 1).join('\n') + '\nprintf %s "$notes"'], { cwd: ROOT, encoding: 'utf8' }), list = (f, which = l => l.startsWith('- ')) => text(f).split(/^## /m).find(x => x.startsWith(now + '\n')).split('\n').slice(1).filter(which);
  const room = +/u\.notes\.slice\(0, (\d+)\)/.exec(text('src/ui/toolbar.js'))[1], whole = f => list(f, l => l && !l.startsWith('#')).map(l => l.replace(/^- /, '').replace(/\*\*/g, '')).join(' '), words = t => t.trim().split(/\s+/).join(' ');   // room: how many lines the list has
  const shown = lang => { fs.writeFileSync(path.join(c.up, 'updated.json'), JSON.stringify({ from: '0.0.9', to: '0.1.0', body: released.stdout.slice(0, 20000) })); return UPD.takeUpdated(lang).notes; };   // (20000: what is kept of it)
  for (const [lang, f] of [['en', 'CHANGELOG.md'], ['ar', 'installer/notes-ar.md']]) { const all = list(f), got = shown(lang), cut = got.find((x, i) => !(all[i] || '').replace(/\*\*/g, '').startsWith('- ' + x.slice(0, 40)) || !/[.!?؟)]$/.test(x));
    ok(`the notes of a release (${lang}): one line for each thing that is new, none cut in two, and the list has room for all`, from > 0 && all.length > 0 && got.length === all.length && all.length <= room && !cut && words(got.join(' ')) === words(whole(f)), `${got.length} of ${all.length}, room for ${room} ${cut || ''} ${released.stderr}`); }
  for (const [k, value] of Object.entries(real)) Object.defineProperty(process, k, { value, configurable: true });
}
process.exit(report('updater'));
