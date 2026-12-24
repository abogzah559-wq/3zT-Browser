// How long closing takes during a large download: 0.25.0 and this version in turn on the same machine, and how long the disk stood still meanwhile.
//   node tests/closing.mjs <aria2c> <times> <src of the older version>
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const [exe, times, older] = process.argv.slice(2), top = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-closing-')), log = path.join(top, 'disk.txt');
if (exe === 'disk') {   // (a process of its own: a small write that must reach the disk, again and again)
  const f = fs.openSync(times + '.probe', 'w'), out = fs.openSync(times, 'a'), b = Buffer.alloc(4096, 1);
  for (;;) { const at = Date.now(); fs.writeSync(f, b, 0, 4096, 0); fs.fsyncSync(f); fs.writeSync(out, `${at} ${Date.now() - at}\n`); await new Promise(r => setTimeout(r, 60)); }
}
const load = Module._load; Module._load = (name, ...a) => (name === 'electron' ? { app: { getPath: () => top, on() {} } } : load(name, ...a));
const require = createRequire(import.meta.url), sleep = ms => new Promise(r => setTimeout(r, ms)), VERSIONS = { before: path.resolve(older), now: path.resolve('src') };
const MB = 1 << 20, FILE = crypto.randomBytes(24 * MB), rate = 6 * MB; let open = 0;
const site = http.createServer(async (q, r) => {
  open++; let gone = false, wake = null; r.on('close', () => { open--; gone = true; if (wake) wake(); });
  const m = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || ''), from = m ? +m[1] : 0, to = m && m[2] ? +m[2] : FILE.length - 1;
  r.writeHead(m ? 206 : 200, { 'Content-Length': to - from + 1, 'Accept-Ranges': 'bytes', ETag: '"one"', ...(m ? { 'Content-Range': `bytes ${from}-${to}/${FILE.length}` } : {}) });
  for (let i = from; i <= to && !gone;) { const part = FILE.subarray(i, Math.min(i + 65536, to + 1)); i += part.length; await new Promise(y => { wake = y; if (r.write(part)) y(); else r.once('drain', y); }); await sleep(part.length / rate * 1000 * Math.max(1, open)); }
  r.end();
}).listen(0, '127.0.0.1'); await new Promise(r => site.once('listening', r)); const url = `http://127.0.0.1:${site.address().port}/`;
const probe = spawn(process.execPath, [process.argv[1], 'disk', log], { stdio: 'inherit' });
const ses = { cookies: { get: async () => [] }, getUserAgent: () => 'test', resolveProxy: async () => 'DIRECT', downloadURL() {} };
const all = [];
for (let n = 0; n < +times; n++) for (const v of n % 2 ? ['now', 'before'] : ['before', 'now']) {
  const { DownloadManager } = require(path.join(VERSIONS[v], 'downloads.js')), { Aria2 } = require(path.join(VERSIONS[v], 'aria2.js')), name = `${v}-${n}.bin`, save = path.join(top, name);
  const dl = new DownloadManager({ app: { getPath: () => top }, settings: { data: { dlDir: top, dlAsk: false }, save() {} }, notify() {}, aria: new Aria2({ exe: path.resolve(exe) }) });
  const i = { on() {}, once() {}, getURL: () => url, getURLChain: () => [url], getFilename: () => name, getContentDisposition: () => '', getMimeType: () => '', getTotalBytes: () => FILE.length, getReceivedBytes: () => 0, getState: () => 'progressing', isPaused: () => false, canResume: () => true, getETag: () => '', getLastModifiedTime: () => '', getStartTime: () => 1, setSavePath() {}, getSavePath: () => save, cancel() {}, pause() {}, resume() {} };
  const rec = dl.handle(i); rec.path = save; rec.total = FILE.length; await dl.handOff(i, rec, { ses, referrer: '' });
  for (const end = Date.now() + 20000; dl.get(rec.id).received < 8 * MB && Date.now() < end;) await sleep(30);
  const at = Date.now(); await dl.stopAll(); all.push({ v, n, at, ms: Date.now() - at, had: +(dl.get(rec.id).received / MB).toFixed(1), control: fs.existsSync(rec.part + '.aria2') });
  await sleep(250); for (const f of fs.readdirSync(top)) if (f.startsWith(name)) fs.rmSync(path.join(top, f), { force: true });
}
await sleep(300); probe.kill();
const disk = fs.readFileSync(log, 'utf8').trim().split('\n').map(l => l.split(' ').map(Number)), mid = a => a.toSorted((x, y) => x - y)[a.length >> 1];
for (const r of all) r.disk = Math.max(0, ...disk.filter(([at, ms]) => at + ms >= r.at && at <= r.at + r.ms).map(d => d[1]));
for (const v of ['before', 'now']) { const r = all.filter(x => x.v === v); console.log(`${v.padEnd(6)} ${r.length} closings: middle ${mid(r.map(x => x.ms))} ms, longest ${Math.max(...r.map(x => x.ms))} ms, over a second ${r.filter(x => x.ms > 1000).length}, nothing written down ${r.filter(x => !x.control).length}`); }
console.log(`the disk: ${disk.length} small writes, middle ${mid(disk.map(d => d[1]))} ms, longest ${Math.max(...disk.map(d => d[1]))} ms`);
for (const r of all.filter(x => x.ms > 700)) console.log(`slow   ${r.v} ${r.n}: ${r.ms} ms, the disk stood still for ${r.disk} ms meanwhile`);
const quick = all.filter(x => x.ms <= 700); console.log(`quick  ${quick.length}: the disk at most ${Math.max(...quick.map(x => x.disk))} ms, middle ${mid(quick.map(x => x.disk))} ms`);
fs.mkdirSync('tests/out', { recursive: true }); fs.writeFileSync('tests/out/closing.json', JSON.stringify({ all, disk })); process.exit(0);
