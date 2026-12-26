// Starting and closing browsers for the tests, and a small DevTools protocol client.
//
// The tests can run on a computer somebody uses, so everything here stays away from that person's browsers:
//   - 3zT only starts on a separate profile: TZT_PROFILE must name a folder inside a temporary folder
//   - that folder is the only one that is ever deleted
//   - Chrome and Brave start with a temporary --user-data-dir
//   - only what was started here is closed, by process id (with its children), never by name
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WIN = process.platform === 'win32';
export const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'out');
fs.mkdirSync(OUT, { recursive: true });

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function poll(fn, ms = 30000, every = 500) {
  const end = Date.now() + ms; let v;
  while (Date.now() < end) { try { v = await fn(); if (v) return v; } catch (e) {} await sleep(every); }
  return v;
}
export const median = a => { const s = a.filter(x => x > 0).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/* ---------- the profile ---------- */
// the real path, also of a folder that does not exist yet (links in the part that does are followed)
function real(p) {
  const rest = [];
  for (p = path.resolve(p); !fs.existsSync(p) && path.dirname(p) !== p; p = path.dirname(p)) rest.unshift(path.basename(p));
  return path.join(fs.realpathSync.native(p), ...rest);
}
const inside = (root, p) => { const rel = path.relative(real(root), real(p)); return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel); };

/* TZT_PROFILE (or `dir`) if it is safe to use, otherwise the test stops here */
export function profileDir(dir = process.env.TZT_PROFILE) {
  if (dir && path.isAbsolute(dir) && [os.tmpdir(), process.env.RUNNER_TEMP].some(t => t && inside(t, dir))) return path.normalize(dir);
  console.error(`TZT_PROFILE must be the full path of a folder inside a temporary folder (${os.tmpdir()}); got "${dir || ''}". Nothing was started.`);
  process.exit(2);
}
/* an empty profile, with these JSON files in it: { 'settings.json': {…} } */
export function freshProfile(files = {}, dir) {
  const p = profileDir(dir);
  fs.rmSync(p, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  fs.mkdirSync(p, { recursive: true });
  for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(p, name), JSON.stringify(data));
  return p;
}

/* ---------- processes ---------- */
// (a question Windows never answers is asked again, once: it must not stop a whole test)
const powershell = (cmd, tries = 2) => { try { return execFileSync('powershell', ['-NoProfile', '-Command', cmd], { maxBuffer: 1 << 26, timeout: 60000 }).toString(); } catch (e) { if (tries > 1 && e.code === 'ETIMEDOUT') return powershell(cmd, 1); throw e; } };
/* every process: { pid, ppid, name, path, cmd, born } (born: when it started, in ms; only on Windows, where the number of an ended process is soon used again) */
export function processes() {
  if (WIN) {
    const out = powershell(`Get-CimInstance Win32_Process | ForEach-Object { '{0}|{1}|{2}|{3}|{4}|{5}' -f $_.ProcessId, $_.ParentProcessId, $_.Name, $_.ExecutablePath, ([DateTime]$_.CreationDate).ToUniversalTime().Ticks, $_.CommandLine }`);
    return out.split(/\r?\n/).map(l => /^(\d+)\|(\d+)\|([^|]*)\|([^|]*)\|(\d*)\|(.*)$/.exec(l)).filter(Boolean).map(m => ({ pid: +m[1], ppid: +m[2], name: m[3], path: m[4], born: +m[5] / 1e4 - 62135596800000, cmd: m[6] }));
  }
  const list = [];
  for (const d of fs.readdirSync('/proc').filter(n => /^\d+$/.test(n))) {
    try {
      const st = /^\d+ \((.*)\) \S (\d+)/s.exec(fs.readFileSync(`/proc/${d}/stat`, 'utf8'));
      let exe = ''; try { exe = fs.readlinkSync(`/proc/${d}/exe`); } catch (e) {}
      list.push({ pid: +d, ppid: +st[2], name: st[1], path: exe, cmd: fs.readFileSync(`/proc/${d}/cmdline`, 'utf8').replace(/\0/g, ' ') });
    } catch (e) {}
  }
  return list;
}
/* a process started here and everything it started; `mark` also finds what names our temporary folder
   (Chrome may start itself again without the test as its parent). `since`: when it was started */
export function tree(pid, mark, since = 0) {
  const all = processes(), keep = new Set([pid]), born = new Map(all.map(p => [p.pid, p.born]));
  if (mark) for (const p of all) if (p.cmd.includes(mark) && p.pid !== process.pid) keep.add(p.pid);
  for (let n = -1; n !== keep.size;) { n = keep.size; for (const p of all) if (keep.has(p.ppid) && (!p.born || p.born >= (born.get(p.ppid) || since - 1000))) keep.add(p.pid); }
  return all.filter(p => keep.has(p.pid) && (!p.born || p.born >= since - 1000));
}
/* what these processes use now: how many, memory in MB, CPU time so far in ms and private bytes by process id */
export function usage(pids) {
  let rows;
  if (WIN) {
    rows = powershell(`Get-Process -Id ${pids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { '{0} {1} {2} {3}' -f $_.Id, $_.WorkingSet64, $_.PrivateMemorySize64, [math]::Round($_.TotalProcessorTime.TotalMilliseconds) }; exit 0`)   // (one that has just ended is no error)
      .trim().split(/\r?\n/).filter(Boolean).map(l => l.split(' ').map(Number));
  } else {
    rows = pids.map(p => { try {
      const kb = k => +(new RegExp(`^${k}:\\s+(\\d+)`, 'm').exec(fs.readFileSync(`/proc/${p}/smaps_rollup`, 'utf8')) || [])[1] * 1024;
      const t = fs.readFileSync(`/proc/${p}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ');
      return [p, kb('Rss'), kb('Private_Clean') + kb('Private_Dirty'), (+t[11] + +t[12]) * 10];
    } catch (e) { return null; } }).filter(Boolean);
  }
  const mb = k => Math.round(rows.reduce((a, r) => a + r[k], 0) / 1048576);
  return { n: rows.length, ws: mb(1), priv: mb(2), cpuMs: new Map(rows.map(r => [r[0], r[3]])), privOf: new Map(rows.map(r => [r[0], r[2]])) };
}
/* CPU time used between two usage() readings, by processes alive at both */
export const cpuBetween = (a, b) => [...b.cpuMs].reduce((sum, [pid, ms]) => sum + (a.cpuMs.has(pid) ? Math.max(0, ms - a.cpuMs.get(pid)) : 0), 0);
function end(pid) {
  try { if (WIN) execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', timeout: 30000 }); else process.kill(pid, 'SIGKILL'); } catch (e) {}
}
export { end as endProcess };

/* ---------- DevTools protocol ---------- */
export async function connect(t) {
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; setTimeout(() => rej(new Error('connect timeout')), 10000); });
  let id = 0; const wait = new Map(), listeners = new Set();
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } else listeners.forEach(f => f(d)); };
  // every call gives up after a while, so a stuck page can never hang the whole test
  const send = (method, params = {}, ms = 30000) => new Promise(r => {
    const i = ++id; wait.set(i, r);
    const fail = why => { if (wait.delete(i)) r({ error: { message: why + ' ' + method } }); };
    try { ws.send(JSON.stringify({ id: i, method, params })); } catch (e) { fail('closed'); }
    setTimeout(() => fail('timeout'), ms);
  });
  const run = (expression, userGesture, ms) => send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture }, ms);
  const page = {
    send, close: () => ws.close(), on: f => listeners.add(f), off: f => listeners.delete(f),
    // the value, or undefined when the script failed
    ev: async (expr, userGesture = false) => { const r = await run(expr, userGesture); return r.result && r.result.result ? r.result.result.value : undefined; },
    // the value, or { evalError } saying why there is none
    val: async (expr, ms) => {
      const r = await run(expr, false, ms), x = r.result && r.result.exceptionDetails;
      if (x) return { evalError: ((x.exception && x.exception.description) || x.text || '').slice(0, 300) };
      return r.result ? r.result.result && r.result.result.value : { evalError: r.error ? r.error.message : 'no answer' };
    }
  };
  // Chromium lists a page under the address it is going to while the empty one before it is still there: what is asked then is lost
  if (t.url && t.url !== 'about:blank') await poll(async () => (await page.ev('location.href')) !== 'about:blank', 5000, 20);
  return page;
}
export async function shot(c, name) {
  try { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64')); } catch (e) {}
}

/* ---------- a running browser ---------- */
class Browser {
  constructor(child, o) {
    Object.assign(this, { child, pid: child.pid, started: Date.now(), ended: '' }, o);
    // (how it ended, for a test that finds it gone: on Windows 0xc0000005 and the like is a crash)
    if (child.on) child.on('exit', (code, signal) => { this.ended = `the browser ended after ${((Date.now() - this.started) / 1000).toFixed(1)} s: ${code === null ? signal : '0x' + (code >>> 0).toString(16)}`; });
  }
  async targets() { return (await fetch(`http://127.0.0.1:${this.port}/json`)).json(); }
  async find(match, tries = 60) {
    const hit = typeof match === 'function' ? match : u => u.includes(match);
    for (let i = 0; i < tries; i++) { try { const t = (await this.targets()).find(x => x.type === 'page' && hit(x.url)); if (t) return t; } catch (e) {} await sleep(500); }
    return null;
  }
  // the tab it opens with
  firstPage(tries = 160) { return this.find(u => (this.is3zt ? u.includes('newtab.html') : !/^(devtools|chrome-extension):/.test(u)), tries); }
  async toolbar() { return connect(await this.find('ui/toolbar.html')); }
  async go(text, newTab = true) { const tb = await this.toolbar(); await tb.ev(`ui.send('tab','go',${JSON.stringify({ text, newTab })}),1`); tb.close(); }
  // the way Windows opens a link: the program again, with the address
  open(url) { return spawn(this.exe, [...[].concat(this.app || []), ...this.args.filter(a => a.startsWith('--') && !a.startsWith('--remote')), url], { env: this.env, stdio: 'ignore' }); }
  // Chromium's own events for `ms`: [{ name, ts, … }]
  async trace(ms, categories) {
    const c = await connect(await (await fetch(`http://127.0.0.1:${this.port}/json/version`)).json()), events = []; let end;
    const done = new Promise(r => { end = r; });
    c.on(m => { if (m.method === 'Tracing.dataCollected') events.push(...m.params.value); if (m.method === 'Tracing.tracingComplete') end(); });
    await c.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: categories, excludedCategories: ['*'] } });
    await sleep(ms); await c.send('Tracing.end'); await Promise.race([done, sleep(30000)]); c.close(); return events;
  }
  tree() { return tree(this.pid, this.mark, this.started); }
  usage() { return usage(this.tree().map(p => p.pid)); }
  // the way a person closes it: its windows are asked to close, and it ends by itself (false: it had to be ended)
  async quit(ms = 15000) {
    if (WIN) try { execFileSync('taskkill', ['/PID', String(this.pid)], { stdio: 'ignore', timeout: 30000 }); } catch (e) {} else try { process.kill(this.pid, 'SIGTERM'); } catch (e) {}
    const gone = await poll(() => { try { process.kill(this.pid, 0); return false; } catch (e) { return true; } }, ms, 100);
    if (!gone) { await this.stop(); return false; }
    await poll(() => new Promise(done => { const s = net.createServer().once('error', () => done(false)).listen(this.port, '127.0.0.1', () => s.close(() => done(true))); }), 15000, 200);   // (Windows keeps its port a moment longer; the next one could not be talked to)
    return this.stopped = true;
  }
  async stop() {
    if (this.stopped) return; this.stopped = true;
    if (WIN) end(this.pid); else { try { process.kill(this.pid, 'SIGTERM'); } catch (e) {} await sleep(1500); }
    if (!WIN || this.mark) for (const p of this.tree()) end(p.pid);   // (on Windows its children were closed with it)
    await sleep(WIN ? 3000 : 500);
  }
}

/* start a browser.
     exe      3zT.exe, or Electron with `app` (the source folder)
     other    Chrome / Brave: true for a new temporary profile, or the folder of a temporary profile to use again
     profile  3zT's profile folder (default: TZT_PROFILE)
     log      file in tests/out for what it prints */
export function launch(o) {
  const { exe, args, env, log } = o = command(o);
  const child = spawn(exe, args.all, { env, stdio: ['ignore', log ? 'pipe' : 'ignore', log ? 'pipe' : 'ignore'] });
  if (log) { const f = fs.createWriteStream(path.join(OUT, log), { flags: 'a' }); child.stdout.pipe(f); child.stderr.pipe(f); }
  child.on('error', err => console.error('could not start', exe, err.message));
  return new Browser(child, { ...o, args: args.own });
}
/* the same, timed from outside until its first window is on screen: the browser has `.windowMs` (Windows only) */
export function launchTimed({ cold = false, ...o }) {
  o = command(o); const started = Date.now();
  const r = JSON.parse(execFileSync('python', [path.join(OUT, '..', 'lib', 'windows.py'), 'start', ...(cold ? ['--cold'] : []), o.exe, ...o.args.all], { env: o.env }).toString());
  return new Browser({ pid: r.pid }, { ...o, args: o.args.own, windowMs: r.ms, started });
}
function command({ exe, app, port, args = [], env = {}, other = false, profile, log }) {
  let mark;
  const e = { ...process.env, ...env };
  if (other) {
    mark = other === true ? fs.mkdtempSync(path.join(os.tmpdir(), '3zt-other-')) : profileDir(other);
    // (Chrome would start itself again without administrator rights on test machines, and the first copy would end)
    args = ['--no-first-run', '--no-default-browser-check', '--disable-sync', '--do-not-de-elevate', `--user-data-dir=${mark}`, ...args];
  } else e.TZT_PROFILE = profileDir(profile);
  if (port) args = [`--remote-debugging-port=${port}`, ...args];
  return { exe, app, port, env: e, mark, log, is3zt: !other, args: { own: args, all: [...(app && !other ? [].concat(app) : []), ...args] } };
}
