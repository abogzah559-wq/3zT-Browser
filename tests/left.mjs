// For one run: a big file that is there at once, as the first download after the start. What stands in the folder, every few milliseconds, and whether the finished file stays
import os from 'node:os'; import http from 'node:http'; import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { spawn } from 'node:child_process';
import { launch, sleep, poll, connect, freshProfile, profileDir } from './lib/browser.mjs'; import { sidesOf } from './lib/sides.mjs';
const WIN = process.platform === 'win32', side = sidesOf(WIN ? ['.', 'base'] : ['.', '.']).find(s => s.name === (process.env.OLD ? 'before' : 'now')), end = Date.now() + (+process.env.MIN || 20) * 60000, DATA = crypto.randomBytes(12 << 20), D = process.env.CROSS ? path.join(os.homedir(), '3zt-got') : path.join(path.dirname(profileDir()), 'got');
const asked = new Set(), seenPages = [], srv = http.createServer((q, r) => { if (!q.url.endsWith('.bin')) { seenPages.push(q.url); r.setHeader('content-type', 'text/html'); return r.end('<title>p</title>p'); } const [, a, b] = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '') || [], from = +(a || 0), to = b ? +b : DATA.length - 1; r.writeHead(a ? 206 : 200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment', 'accept-ranges': 'bytes', etag: '"one"', 'content-length': to - from + 1, ...(a ? { 'content-range': `bytes ${from}-${to}/${DATA.length}` } : {}) }); if (asked.has(q.url)) return r.end(DATA.subarray(from, to + 1));
  asked.add(q.url); let i = from; const step = () => { if (r.destroyed || r.writableEnded) return; r.write(DATA.subarray(i, i + (1 << 18))); i += 1 << 18; if (i > to) r.end(); else setTimeout(step, 100); }; step(); });   // (the first to ask is Chromium: it gets it slowly)
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const S = 'http://127.0.0.1:' + srv.address().port;
if (process.env.HALF) {   // can a file be read while the Shell moves it to another disk?
  const A = path.join(path.dirname(profileDir()), 'half'), B = path.join(os.homedir(), '3zt-half'); for (let k = 0; k < 12; k++) {
    for (const d of [A, B]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d); } const from = path.join(A, 'big.bin'), to = path.join(B, 'big.bin'), piece = crypto.randomBytes(8 << 20), f = fs.openSync(from, 'w'), parts = k % 3 === 0 ? 4 : 100; for (let i = 0; i < parts; i++) fs.writeSync(f, piece); fs.closeSync(f); const size = parts * piece.length, tail = piece.subarray(-65536);
    const how = k % 2 ? `[IO.File]::Move('${from}','${to}')` : `$s=New-Object -ComObject Shell.Application; $s.NameSpace('${B}').MoveHere('${from}', 1556); while(Test-Path '${from}'){Start-Sleep -Milliseconds 20}`, p = spawn('powershell', ['-NoProfile', '-Command', how], { stdio: 'ignore' }), t0 = Date.now(), says = []; let was = '', over = false; p.on('exit', () => { over = true; });
    while (Date.now() - t0 < 60000) { let now; try { const s = fs.statSync(to).size, h = fs.openSync(to, 'r'), b = Buffer.alloc(65536), n = fs.readSync(h, b, 0, 65536, Math.max(0, s - 65536)); fs.closeSync(h); now = `opened, ${s === size ? 'full size' : 'part size'}, its end ${b.subarray(0, n).equals(tail) ? 'right' : 'WRONG'}`; } catch (e) { now = e.code; } if (now !== was) { was = now; says.push(`${Date.now() - t0} ${now}`); } if (over && !fs.existsSync(from)) break; await sleep(1); }
    console.log(`RESULT half ${k} ${k % 2 ? 'File.Move' : 'the Shell'} ${size >> 20} MB: ${says.join(' | ')}`.slice(0, 700));
  } process.exit(0);
}
/* Windows makes the move wait in its middle, for OPLOCK ms: whoever has the file asked to be told first (an oplock), as programs that look for viruses and
   those that keep files in the cloud do. Only Chromium's own file in the folder it begins in */
let holder = null; const holds = []; const CS = `using System; using System.IO; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Threading;
public class O {
  [DllImport("kernel32", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr CreateFileW(string n, uint a, uint s, IntPtr q, uint c, uint f, IntPtr t);
  [DllImport("kernel32", SetLastError=true)] static extern bool DeviceIoControl(IntPtr h, uint c, IntPtr i, int il, IntPtr o, int ol, IntPtr r, IntPtr ov);
  [DllImport("kernel32")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport("kernel32", CharSet=CharSet.Unicode)] static extern IntPtr CreateEventW(IntPtr a, bool m, bool i, string n);
  static void Say(string s) { Console.Out.WriteLine(s); Console.Out.Flush(); }
  public static void Run(string d, int ms) { var seen = new HashSet<string>(); Say("ready"); int tries = 0;
    for (;;) { if (!Directory.Exists(d)) { Thread.Sleep(1); continue; } bool any = false;
      foreach (var f in Directory.GetFiles(d)) { if (seen.Contains(f)) continue; any = true; tries++;
        IntPtr h = CreateFileW(f, 0x80000000, 7, IntPtr.Zero, 3, 0x40000000, IntPtr.Zero); if (h == new IntPtr(-1)) continue;
        IntPtr ov = Marshal.AllocHGlobal(64); for (int k = 0; k < 64; k++) Marshal.WriteByte(ov, k, 0); IntPtr ev = CreateEventW(IntPtr.Zero, true, false, null); Marshal.WriteIntPtr(ov, IntPtr.Size * 2 + 8, ev);
        bool ok = DeviceIoControl(h, 0x00090008, IntPtr.Zero, 0, IntPtr.Zero, 0, IntPtr.Zero, ov); int e = Marshal.GetLastWin32Error();
        if (!ok && e == 997) { seen.Add(f); Say("has it after " + tries + " tries"); tries = 0; uint w = WaitForSingleObject(ev, 5000); Say(w == 0 ? "Windows asks for it" : "nobody asked"); if (w == 0) Thread.Sleep(ms); CloseHandle(h); Say("lets go"); } else CloseHandle(h); }
      if (!any) Thread.Sleep(1); } } }`;
const hold = P => { if (!process.env.OPLOCK || !WIN) return; const cs = path.join(path.dirname(profileDir()), 'o.cs'); fs.writeFileSync(cs, CS);
  holder = spawn('powershell', ['-NoProfile', '-Command', `Add-Type -Path '${cs}'; [O]::Run('${path.join(P, 'Downloads')}', ${process.env.OPLOCK})`], { stdio: ['ignore', 'pipe', 'inherit'] }); holder.stdout.setEncoding('utf8'); holder.stdout.on('data', x => { for (const l of x.trim().split(/\r?\n/)) holds.push([Date.now(), l]); }); };
const busy = []; if (process.env.LOAD) for (let i = 0; i < +process.env.LOAD; i++) busy.push(spawn(process.execPath, ['-e', i % 2 ? "for(;;){Math.sqrt(Math.random())}" : `const fs=require('fs'),b=Buffer.alloc(8<<20,1);let n=0;for(;;){const f=${JSON.stringify(path.join(path.dirname(profileDir()), 'noise' + i))}+(n++%20)+'.exe';b[0]=n;b[n%1000]=n;fs.writeFileSync(f,b)}`], { stdio: 'ignore' }));
let n = 0, lost = 0, wrong = 0, never = 0; const late = [], took = [];
for (; Date.now() < end; n++) {
  fs.rmSync(D, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); fs.mkdirSync(D, { recursive: true });
  const P = freshProfile({ 'settings.json': { lang: 'en', dlAsk: false, dlDir: D } }), b = (asked.clear(), launch({ ...side.plain, port: 9453 + n % 7 })); hold(P); await b.firstPage(); if (process.env.OPLOCK) for (let i = 0; i < 300 && WIN && !holds.some(h => h[1] === 'ready'); i++) await sleep(100); await sleep(2500); await b.go(S + '/page', false); await sleep(800);
  const list = () => { try { return JSON.parse(fs.readFileSync(path.join(P, 'downloads.json'), 'utf8')); } catch (e) { return []; } }, turns = [];
  for (let k = 0; k < 2; k++) {   // (the first of this process, and a second one)
    const name = `f${k}.bin`, line = []; let seen = ''; const t0 = Date.now(), look = setInterval(() => { let now = ''; try { now = fs.readdirSync(D).filter(x => x.startsWith('f' + k)).map(x => { try { return x.replace(/^f\d/, 'f') + ':' + fs.statSync(path.join(D, x)).size; } catch (e) { return x + ':' + e.code; } }).join(' '); } catch (e) { now = e.code; } if (now !== seen) { seen = now; line.push(`${Date.now() - t0} [${now}]`); } }, 4);
    const c = await connect(await b.find(S)); await c.ev(`location.href = '/${name}', 1`); c.close(); const d = await poll(() => list().find(x => x.url.endsWith('/' + name) && /^(completed|interrupted|cancelled)$/.test(x.state)), 30000, 30); await sleep(3000); clearInterval(look);
    const there = d && fs.existsSync(d.path), whole = there && fs.readFileSync(d.path).equals(DATA), first = line.map(l => /^(\d+) \[(?:.* )?f\.bin:(\d+)/.exec(l)).find(Boolean); if (!d) never++; else if (!there) lost++; else if (!whole) wrong++;
    if (!d) { const p = await connect(await b.find(S)).catch(() => null), tb = await b.toolbar(); console.log('RESULT NEVER ' + JSON.stringify({ entry: list()[0] || null, page: p && await p.ev('JSON.stringify([location.href, document.title, document.readyState, document.body && document.body.innerText.slice(0, 200)])'), tabs: await tb.ev('JSON.stringify(S.tabs.map(t => [t.url, t.loading, t.title]))'), asked: [...asked], other: fs.existsSync(path.join(P, 'Downloads')) ? fs.readdirSync(path.join(P, 'Downloads')) : 'none', seenPages: seenPages.slice(-6), profile: fs.readdirSync(P).join(), settings: fs.readFileSync(path.join(P, 'settings.json'), 'utf8').slice(0, 300), inUse: await tb.ev('JSON.stringify({ lang: S.settings && S.settings.lang, dlAsk: S.settings && S.settings.dlAsk })').catch(e => e.message), log: (() => { try { return fs.readFileSync(path.join(P, '3zt.log'), 'utf8').slice(-600); } catch (e) { return e.code; } })() })); }
    if (first && !k) late.push(+first[1]); if (d && !k) took.push(d.end - d.added);
    const text = `RESULT ${there ? '' : 'LOST '}${new Date().toISOString().slice(11, 19)} start ${n}.${k}: ${d ? `${d.state} ${d.engine || 'chromium'} after ${d.end - d.added} ms (the entry ${d.added - t0} ms after the click), born ${d.born ? 'yes' : d.born}` : 'never ended'}; whole ${whole}; ${line.join(' ')}`;
    if (holds.length && n < 4) console.log('RESULT held ' + holds.splice(0).map(h => `${h[0] - t0} ${h[1]}`).join(' | ').slice(0, 500));
    if (n < 2 || !whole || !d.born && 'born' in d || /interrupted/.test(d.state)) console.log(text.slice(0, 900));
  }
  if (holder) holder.kill('SIGKILL'); await b.stop(); await sleep(300);
}
for (const p of busy) p.kill('SIGKILL'); const q = (a, f) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(f * a.length))];
console.log(`RESULT total ${process.env.OLD ? 'before' : 'now'} load ${process.env.LOAD || 0}: ${n} starts, ${n * 2} downloads, ${lost} LOST, ${wrong} not whole, ${never} never ended; the name is first there after median ${q(late, .5)}, 90 % ${q(late, .9)}, longest ${late.slice(-4)} ms; ended after median ${q(took, .5)}, longest ${took.slice(-3)}`); srv.close(); process.exit(0);
