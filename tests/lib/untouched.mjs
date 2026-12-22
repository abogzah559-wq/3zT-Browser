// Proof that the tests leave a computer's own browsers alone (GitHub Actions only: it writes where a real profile lives).
//   node tests/lib/untouched.mjs plant    before the tests: a stand-in for somebody's profile in %APPDATA%\3zT Browser and
//                                         Chrome's, a browser registration, and running programs with the browsers' names
//   node tests/lib/untouched.mjs verify   after them: all of it is still exactly as it was
import { spawn, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { processes } from './browser.mjs';
import { ok, report } from './report.mjs';

if (!process.env.GITHUB_ACTIONS || process.platform !== 'win32') { console.error('Only on the Windows machines of GitHub Actions.'); process.exit(2); }
const { APPDATA, LOCALAPPDATA, RUNNER_TEMP, SystemRoot } = process.env;
const DIRS = [path.join(APPDATA, '3zT Browser'), path.join(LOCALAPPDATA, 'Google', 'Chrome', 'User Data')];
const KEYS = ['HKCU\\Software\\Clients\\StartMenuInternet\\3zT Browser', 'HKCU\\Software\\Classes\\3zTBrowserHTML', 'HKCU\\Software\\RegisteredApplications'];
const NAMES = ['chrome.exe', 'brave.exe', '3zT.exe'];
const STATE = path.join(RUNNER_TEMP, 'untouched.json');

const reg = args => { try { return execFileSync('reg', args, { stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch (e) { return ''; } };
// every file with its size, time and content
const listing = dir => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => {
  const p = path.join(f.parentPath, f.name), st = fs.statSync(p);
  return `${path.relative(dir, p)} ${st.size} ${st.mtimeMs} ${crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')}`;
}).sort();
const snapshot = () => ({ dirs: DIRS.map(listing), keys: KEYS.map(k => reg(['query', k, '/s'])) });

if (process.argv[2] === 'plant') {
  const put = (dir, name, data) => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof data === 'string' ? data : JSON.stringify(data)); };
  fs.rmSync(DIRS[1], { recursive: true, force: true });   // (the machine image's own unused Chrome profile)
  put(DIRS[0], 'settings.json', { lang: 'en', extensions: [], registeredExe: 'C:\\somewhere\\3zT.exe' });
  put(DIRS[0], 'passwords.json', 'stand-in, no real data'); put(DIRS[0], 'history.json', [{ url: 'https://example.com/', title: 'Example', t: 1 }]);
  put(DIRS[0], 'session.json', { windows: [{ tabs: [{ url: 'https://example.com/' }], active: 0 }] }); put(DIRS[0], 'extensions/marker/manifest.json', { name: 'marker' });
  put(DIRS[1], 'Local State', { profile: { last_used: 'Default' } });
  put(DIRS[1], 'Default/Bookmarks', { roots: { bookmark_bar: { children: [{ type: 'url', name: 'only in Chrome', url: 'https://only-in-chrome.example/' }] } } });
  for (const k of KEYS.slice(0, 2)) reg(['add', k + '\\shell\\open\\command', '/ve', '/d', '"C:\\somewhere\\3zT.exe"', '/f']);
  reg(['add', KEYS[2], '/v', '3zT Browser', '/d', 'Software\\Clients\\StartMenuInternet\\3zT Browser\\Capabilities', '/f']);
  const bin = path.join(RUNNER_TEMP, 'somebody'); fs.mkdirSync(bin, { recursive: true });
  const pids = NAMES.map(n => {
    fs.copyFileSync(path.join(SystemRoot, 'System32', 'ping.exe'), path.join(bin, n));
    const c = spawn(path.join(bin, n), ['-n', '20000', '127.0.0.1'], { detached: true, stdio: 'ignore' }); c.unref(); return c.pid;
  });
  fs.writeFileSync(STATE, JSON.stringify({ pids, ...snapshot() }));
  console.log('planted');
} else {
  const was = JSON.parse(fs.readFileSync(STATE, 'utf8')), now = snapshot(), alive = processes();
  DIRS.forEach((d, i) => ok(`${d} is as it was`, JSON.stringify(was.dirs[i]) === JSON.stringify(now.dirs[i]), `${was.dirs[i].length} files before, ${now.dirs[i].length} after`));
  // (Windows keeps its own packaged apps in the same list of programs and updates them by itself: shown, not counted)
  const lines = t => t.split(/\r?\n/).map(l => l.trim()).filter(Boolean), store = l => l.includes('\\AppModel\\Repository\\Packages\\');
  KEYS.forEach((k, i) => {
    const a = lines(was.keys[i]), b = lines(now.keys[i]), changed = [...a.filter(l => !b.includes(l)).map(l => '- ' + l), ...b.filter(l => !a.includes(l)).map(l => '+ ' + l)];
    ok(`${k} is as it was`, a.length && !changed.some(l => !store(l.slice(2))), changed.join('\n'));
  });
  NAMES.forEach((n, i) => ok(`somebody else's ${n} is still running`, alive.some(p => p.pid === was.pids[i] && p.name.toLowerCase() === n.toLowerCase())));
  process.exit(report('untouched'));
}
