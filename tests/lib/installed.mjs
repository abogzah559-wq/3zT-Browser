// The installed browser on its real profile folder, and a stand-in for the project's release page.
// For the setup and update tests: they replace what is installed, so they only run on GitHub Actions.
import { spawn, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { OUT, sleep, poll, connect, processes, endProcess } from './browser.mjs';

if (!process.env.GITHUB_ACTIONS || process.platform !== 'win32') { console.error('This test replaces the installed 3zT: it only runs on the Windows machines of GitHub Actions.'); process.exit(2); }

export const DIR = path.join(process.env.LOCALAPPDATA, 'Programs', '3zT'), EXE = path.join(DIR, '3zT.exe');
export const PROFILE = path.join(process.env.APPDATA, '3zT Browser'), UPDATE = path.join(PROFILE, 'update');
export const TEMP = process.env.RUNNER_TEMP, LOG = path.join(OUT, 'installed.log');
export const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
export const version = (dir = 'app') => (json(path.join(DIR, 'resources', dir, 'package.json')) || {}).version || '';
export const updateFile = name => path.join(UPDATE, name);
export const appLog = (n = 15) => { try { return fs.readFileSync(LOG, 'utf8').split('\n').filter(l => /\[3zT\]/.test(l)).slice(-n).join('\n'); } catch (e) { return ''; } };

const quiet = ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'];
export function setup(file, ...more) { execFileSync(file, [...quiet, '/TASKS=desktopicon', `/LOG=${path.join(OUT, 'setup.log')}`, ...more], { timeout: 5 * 60000 }); }
export async function uninstall() {
  execFileSync(path.join(DIR, 'unins000.exe'), quiet, { timeout: 5 * 60000 });
  await poll(() => !fs.existsSync(EXE) && !fs.existsSync(path.join(DIR, 'unins000.exe')), 30000); await sleep(1000);   // (the uninstaller goes on from a copy of itself, and takes itself away last)
}

/* ---------- running ---------- */
// (the setup starts it again by itself, so it is not always started from here)
export const running = () => processes().filter(p => p.path.toLowerCase() === EXE.toLowerCase());
export const main = () => running().find(p => !/ --type=/.test(p.cmd));
export function start(port, env = {}, args = []) {
  const fd = fs.openSync(LOG, 'a');
  const c = spawn(EXE, [`--remote-debugging-port=${port}`, '--enable-logging=stderr', ...args], { env: { ...process.env, ...env }, detached: true, stdio: ['ignore', fd, fd] });
  c.unref(); fs.closeSync(fd); return c;
}
/* the value of a script in one of its pages; undefined when the page is not there */
export async function ev(port, match, expr) {
  try {
    const t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page' && x.url.includes(match)); if (!t) return undefined;
    const c = await connect(t), v = await c.ev(expr); c.close(); return v;
  } catch (e) { return undefined; }
}
export const opened = (port, ms = 60000) => poll(() => ev(port, 'ui/toolbar.html', '!!document.getElementById("addr")'), ms, 300);
/* the way a person closes it: the windows are asked to close */
export async function close(ms = 40000) {
  for (let i = 0; i < 6 && main(); i++) { try { execFileSync('taskkill', ['/PID', String(main().pid)], { stdio: 'ignore', timeout: 30000 }); } catch (e) {} await poll(() => !main(), 5000, 200); }
  return poll(() => !running().length, ms, 300);
}
export async function stopAll() { for (const p of running()) endProcess(p.pid); await sleep(1500); }

/* ---------- releases ---------- */
/* a light update with changed files: { 'src/main.js': 'text', … } */
export function bundle(from, v, files = {}) {
  const b = json(from), put = (name, text) => { b.files[name] = Buffer.from(text).toString('base64'); };
  put('package.json', Buffer.from(b.files['package.json'], 'base64').toString().replace(/"version":\s*"[^"]+"/, `"version": "${v}"`));
  for (const [name, text] of Object.entries(files)) put(name, text);
  const f = path.join(TEMP, `app-${v}.json`); fs.writeFileSync(f, JSON.stringify({ ...b, version: v })); return f;
}
/* serves version `v` like GitHub does, signed with a key made for this run (the real one is only in the release job).
     setup, app   files; app is optional
     env          what makes the browser look here; releases before 0.22.0 use other names */
export async function release(v, { setup: exe, app }) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519'), files = new Map(), served = {};
  const add = (name, file) => {
    const data = fs.readFileSync(file), sha = crypto.createHash('sha256').update(data).digest('hex');
    files.set(name, data); files.set(name + '.sig', crypto.sign(null, Buffer.from(`${name}\n${v}\n${sha}`), privateKey).toString('base64')); files.set(name + '.sha256', sha + '\n');
  };
  add('3zT-Browser-Setup.exe', exe); if (app) add('3zT-app.json', app);
  // the text has the shape the release job writes: the English list, then the Arabic one in a hidden block
  const newest = f => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8').split(/^## /m).find(s => /^\d/.test(s)) || '';
  const body = `Test release.\n\n## What's new in ${newest('CHANGELOG.md')}\n\n<!-- 3zt-ar\n${newest('installer/notes-ar.md').split('\n').slice(1).join('\n').trim()}\n-->`;
  const srv = http.createServer((q, r) => {
    const name = decodeURIComponent(q.url.split('?')[0].slice(1)); served[name] = (served[name] || 0) + 1;
    if (name === 'latest.json') return r.end(JSON.stringify({ tag_name: 'v' + v, body, assets: [...files].map(([n, d]) => ({ name: n, browser_download_url: base + n, digest: 'sha256:' + crypto.createHash('sha256').update(d).digest('hex') })) }));
    if (!files.has(name)) { r.statusCode = 404; return r.end(); }
    r.setHeader('Content-Length', Buffer.byteLength(files.get(name))); r.end(files.get(name));
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}/`, env = {};
  const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  for (const p of ['TZT', 'ZEUS']) Object.assign(env, { [p + '_UPDATE_URL']: base + 'latest.json', [p + '_UPDATE_PUBKEY']: pub, [p + '_UPDATE_DELAY']: '3000' });
  return { env, served, body, pub, close: () => srv.close() };
}
/* waits until the browser has the update ready: update/pending.json */
export const pending = (v, ms = 180000) => poll(() => { const p = json(updateFile('pending.json')); return p && p.version === v && fs.existsSync(p.file) ? p : null; }, ms);
