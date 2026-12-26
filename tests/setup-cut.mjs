// The computer goes off while a full update is being put in (Windows, GitHub Actions only).
//   node tests/setup-cut.mjs <older setup.exe> <newer setup.exe>      (older: with another Chromium)
//
// The older version is installed, and the newer setup runs the way the browser starts it when it closes. When the first
// file is new, when half of them are and shortly before the last it is killed, with everything it started. Then: does 3zT
// open, what does Windows find to do at the next sign-in, and is 3zT whole after that. At the end: what a setup that finished, and an
// uninstall after one that did not, leave for the next sign-in.
import { spawn, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { sleep, poll } from './lib/browser.mjs';
import { ok, report, results } from './lib/report.mjs';
import { DIR, EXE, UPDATE, version, updateFile, appLog, start, ev, opened, setup, uninstall, stopAll } from './lib/installed.mjs';

const [older, newer] = process.argv.slice(2), ONCE = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce', sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
/* every file of the installed browser, with what is in it (its own list for uninstalling grows with each setup) */
const files = () => (fs.existsSync(DIR) ? Object.fromEntries(fs.readdirSync(DIR, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && !/^unins\d/.test(f.name)).map(f => path.join(f.parentPath, f.name)).map(f => [path.relative(DIR, f), sha(f)])) : {});
/* what Windows runs at the next sign-in, of ours: [name, command] */
const waiting = () => { try { return execFileSync('reg', ['query', ONCE], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split(/\r?\n/).map(l => / {4}(.+?) {4}REG_\w+ {4}(.*)/.exec(l)).filter(m => m && /3zT/.test(m[1] + m[2])).map(m => [m[1], m[2]]); } catch (e) { return []; } };
/* the sign-in: Windows takes each entry away and then runs it */
async function signIn() {
  const list = waiting(); for (const [name, command] of list) { execFileSync('reg', ['delete', ONCE, '/v', name, '/f'], { stdio: 'ignore' }); try { execFileSync(command, { shell: true, stdio: 'ignore', timeout: 5 * 60000 }); } catch (e) { console.log('ended with', e.status, command); } }
  await sleep(2000); return list.map(([, c]) => c).join(' | ') || 'nothing waits for the sign-in';
}
/* the update as src/updater.js leaves it when the browser closes. Settles when the setup begins to copy (it empties the mark) */
async function begin(v) {
  const file = path.join(UPDATE, `3zT-Setup-${v}.exe`), lock = updateFile('installing.lock'); fs.mkdirSync(UPDATE, { recursive: true }); fs.copyFileSync(newer, file);
  fs.writeFileSync(updateFile('pending.json'), JSON.stringify({ version: v, file, sha: sha(file), body: '', at: Date.now() })); fs.writeFileSync(lock, String(Date.now()));
  const child = spawn(file, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', '/NOCANCEL'], { stdio: 'ignore' });
  const began = await poll(() => { try { return fs.readFileSync(lock, 'utf8') === ''; } catch (e) { return false; } }, 60000, 20); return { child, began };
}
/* how many of these files are other ones than `at` says (time and size: looking at what is in them takes too long) */
const stamp = f => { try { const s = fs.statSync(path.join(DIR, f)); return s.size + ' ' + s.mtimeMs; } catch (e) { return ''; } }, moved = at => Object.keys(at).filter(f => { const s = stamp(f); return s && s !== at[f]; }).length;
const cut = child => { try { execFileSync('taskkill', ['/T', '/F', '/PID', String(child.pid)], { stdio: 'ignore' }); } catch (e) {} };
/* does it open, and show a page? */
const site = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>it works</title>'); }); await new Promise(r => site.listen(0, '127.0.0.1', r)); const PAGE = `127.0.0.1:${site.address().port}/works`;
async function opens(port) {
  fs.rmSync(updateFile('installing.lock'), { force: true });   // (three minutes later)
  start(port); const bar = await opened(port, 45000); let page = null;
  if (bar) { await ev(port, 'ui/toolbar.html', `ui.send('tab', 'go', { text: 'http://${PAGE}', newTab: true }), 1`); page = await poll(() => ev(port, PAGE, 'document.title'), 20000, 300); }
  const chromium = bar && await fetch(`http://127.0.0.1:${port}/json/version`).then(r => r.json()).then(v => v.Browser, () => ''); await stopAll();
  return [page === 'it works', bar ? `${chromium}, 3zT ${version()}, page: ${page}` : 'no window; ' + appLog(4)];
}
const same = (a, b) => { const all = [...new Set([...Object.keys(a), ...Object.keys(b)])]; return all.filter(f => a[f] !== b[f]); };

async function run() {
  setup(newer); const want = files(), NEW = version(); ok('a setup that finished leaves nothing for the sign-in', !!NEW && !waiting().length, `${NEW}; ${JSON.stringify(waiting())}`);
  await uninstall(); setup(older); const had = files(), OLD = version(), change = same(had, want).filter(f => want[f] && !f.startsWith('resources\\app\\')); ok('the two have different files outside the app folder', OLD !== NEW && change.length > 5, `${OLD}, ${NEW}: ${change.length} files`);
  for (const [i, n] of [1, Math.ceil(change.length / 2), change.length - 2].entries()) {
    const name = `cut at ${n} of ${change.length} files`; if (i) { await uninstall(); fs.rmSync(UPDATE, { recursive: true, force: true }); setup(older); }
    const at = Object.fromEntries(change.map(f => [f, stamp(f)])), { child, began } = await begin(NEW); await poll(() => moved(at) >= n || child.exitCode !== null, 120000, 5); const done = child.exitCode !== null; cut(child); await sleep(1500);
    const is = files(), put = change.filter(f => is[f] === want[f]), odd = change.filter(f => is[f] !== want[f] && is[f] !== had[f]);
    console.log(`${name}: ${done ? 'it had finished' : `${put.length} of ${change.length} files are new${odd.length ? `, neither old nor new: ${odd.slice(0, 8).join(', ')}` : ''}; the app folder is ${version()}`}; for the sign-in: ${JSON.stringify(waiting())}`);
    ok(`${name}: the setup was at work`, began, `began ${began}`); if (done) { ok(`${name}: it had finished, and nothing waits`, !waiting().length); continue; }
    const [now, how] = await opens(9350); console.log(`${name}: before the next sign-in 3zT ${now ? 'opens' : 'DOES NOT OPEN'}: ${how}`);
    const ran = await signIn(), whole = files(), left = Object.keys(want).filter(f => whole[f] !== want[f]);   // (what only the older version had may stay)
    ok(`${name}: after the next sign-in every file is the new version's`, !left.length && version() === NEW, `${ran}; ${left.length} are not: ${left.slice(0, 8).join(', ')}`);
    const [then, what] = await opens(9351); ok(`${name}: and 3zT opens`, then, what); ok(`${name}: nothing waits any more`, !waiting().length, JSON.stringify(waiting()));
  }
  /* uninstalled before that sign-in */
  fs.rmSync(UPDATE, { recursive: true, force: true }); await uninstall(); setup(older); const at = Object.fromEntries(change.map(f => [f, stamp(f)])), { child } = await begin(NEW); await poll(() => moved(at) > 0, 60000, 5); cut(child); await sleep(1500);
  fs.rmSync(updateFile('installing.lock'), { force: true }); await uninstall(); const ran = await signIn(); await sleep(3000);
  ok('uninstalled after it was cut: the sign-in does not bring it back', !fs.existsSync(EXE) && !waiting().length, ran);
}
const finish = async () => { await stopAll(); process.exit(report('setup-cut', results.every(r => r.pass) ? '' : '--- app log ---\n' + appLog(25))); };
setTimeout(() => { ok('finished in time', false, '25 minutes'); finish(); }, 25 * 60000).unref();
try { await run(); } catch (e) { ok('no crash in the test', false, e && e.stack || e); }
await finish();
