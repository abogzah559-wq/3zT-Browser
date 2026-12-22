// Every published release still understands what this version publishes.
//   node tests/contract.mjs <this version's setup.exe> <its 3zT-app.json> <folder> [tags…]
//
// <folder>/<tag> holds the source of a release as it was installed (resources/app). Its own update check runs here in
// Node, against this version's files under the addresses GitHub gives them, signed with a key made for the run.
// (Releases before 0.14.0 do not say how the check went: what counts is the verified file it leaves.)
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { ok, report } from './lib/report.mjs';
import { FILES, filesAt, latest as latestJson } from '../scripts/latest-json.mjs';

const [setupFile, appFile, folder, ...tags] = process.argv.slice(2), appJson = JSON.parse(fs.readFileSync(appFile, 'utf8')), V = appJson.version;
const PUBLIC_KEY = /const PUBLIC_KEY = '([^']+)'/, key = s => (PUBLIC_KEY.exec(s) || [])[1];
const NOW = key(fs.readFileSync(new URL('../src/updater.js', import.meta.url), 'utf8'));
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519'), PUB = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const REPO = 'abogzah559-wq/3zT-Browser', sha = d => crypto.createHash('sha256').update(d).digest('hex');

/* what the release job publishes for this version (.github/workflows/build.yml, scripts/latest-json.mjs) */
const files = new Map();
for (const [name, file] of [['3zT-Browser-Setup.exe', setupFile], ['3zT-app.json', appFile]]) {
  const d = fs.readFileSync(file); files.set(name, d);
  files.set(name + '.sig', Buffer.from(crypto.sign(null, Buffer.from(`${name}\n${V}\n${sha(d)}`), privateKey).toString('base64')));
  if (name.endsWith('.exe')) files.set(name + '.sha256', Buffer.from(sha(d) + '\n'));
}
const base = filesAt(REPO, V), latest = Buffer.from(latestJson(REPO, V, 'x', n => files.get(n)));
ok('every file of the release was made', FILES.every(n => files.has(n)) && files.size === FILES.length);
/* the same Electron and program file: the app folder is enough (from 0.12.5 on) */
const light = pkg => `${pkg.devDependencies.electron}+exe${pkg.exeGen || 1}` === appJson.electron && pkg.version.split('.').reduce((n, x) => n * 1000 + +x, 0) >= 12005;
async function get(url) {
  url = String(url.url || url);
  if (url === `https://github.com/${REPO}/releases/latest/download/latest.json` || url === `https://api.github.com/repos/${REPO}/releases/latest`) return new Response(latest);
  const d = url.startsWith(base) && files.get(url.slice(base.length)); return d ? new Response(d) : new Response('', { status: 404 });
}

const load = createRequire(import.meta.url), Module = load('node:module');
async function check(tag) {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-contract-')), data = path.join(src, 'profile'), was = path.join(folder, tag);
  fs.cpSync(was, src, { recursive: true });
  const file = path.join(src, 'src', 'updater.js'), text = fs.readFileSync(file, 'utf8'), k = key(text);
  if (k) fs.writeFileSync(file, text.replace(PUBLIC_KEY, `const PUBLIC_KEY = '${PUB}'`));
  const pkg = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8')), v = pkg.version, logs = [];
  // as much of Electron as an update check uses, for a copy put in place by the setup
  const exe = path.join(src, '3zT.exe'); fs.writeFileSync(path.join(src, 'unins000.exe'), '');
  fs.mkdirSync(path.join(src, 'resources')); fs.writeFileSync(path.join(src, 'resources', 'exegen.txt'), String(pkg.exeGen || 1));
  const app = { getPath: () => data, getVersion: () => v, isPackaged: true, getAppPath: () => src, on() {}, once() {} };
  const real = Module._load, ver = { ...process.versions, electron: pkg.devDependencies.electron }, kept = { execPath: process.execPath, platform: process.platform, versions: process.versions };
  const set = o => { for (const [n, value] of Object.entries(o)) Object.defineProperty(process, n, { value, configurable: true }); };
  Module._load = (id, ...a) => (id === 'electron' ? { app, net: { fetch: get } } : real.call(Module, id, ...a));
  set({ execPath: exe, platform: 'win32', versions: ver });
  let r; try { const u = load(file); u.start && u.start({ log: (...a) => logs.push(a.join(' ')) }); r = await u.check(); } catch (e) { r = { state: 'error', error: e.stack }; }
  set(kept); Module._load = real;
  const pend = (() => { try { return JSON.parse(fs.readFileSync(path.join(data, 'update', 'pending.json'), 'utf8')); } catch (e) { return null; } })();
  const got = pend && fs.readFileSync(pend.file), same = !!got && (got.equals(files.get('3zT-Browser-Setup.exe')) || got.equals(files.get('3zT-app.json')));
  ok(`${tag}: its update check accepts v${V}`, (!r || r.state === 'ready') && pend && pend.version === V && same && (pend.kind === 'app') === light(pkg), `${light(pkg) ? 'light update' : 'full setup'} expected: ${r ? r.state + ' ' + (r.error || '') : ''} ${pend ? pend.kind || 'setup' : ''} ${logs.join('; ')}`.trim());
  ok(`${tag}: it holds the same public key`, k === NOW || (!k && tag === 'v0.9.0'), k ? '' : 'no signatures yet in this release');
  fs.rmSync(src, { recursive: true, force: true });
}
// (this version, once it is published, and a newer one have nothing to update to)
const num = v => v.replace(/^v/, '').split('.').reduce((n, x) => n * 1000 + +x, 0), older = tags.length ? tags : fs.readdirSync(folder).filter(t => num(t) < num(V));
for (const t of older) await check(t);
ok('there are older releases', older.length > 0, older.length + '');
process.exit(report('update contract'));
