// Everything the engine of the big downloads has to do, with the real aria2 and a server of its own: going on after a
// pause, a crash and a restart, what a site asks for, awkward servers and names, a full disk, a proxy.
//   node tests/engine.mjs <aria2c>      SMALL_DISK=<folder on a disk with 20 to 60 MB free>: the full disk is tried there
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { ok, report } from './lib/report.mjs';

const require = createRequire(import.meta.url), load = Module._load, top = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-engine-')), dir = path.join(top, 'تنزيلات جديدة'); fs.mkdirSync(dir);
Module._load = (name, ...a) => (name === 'electron' ? { app: { getPath: () => dir, on() {} } } : load(name, ...a));
const { DownloadManager } = require('../src/downloads.js'), { Aria2 } = require('../src/aria2.js');
const sleep = ms => new Promise(r => setTimeout(r, ms)), until = async (f, ms = 40000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await sleep(50); } };

/* the server: what is behind each address is written beside it */
const MB = 1 << 20, FILE = crypto.randomBytes(24 * MB), BIG = 13 * FILE.length;   // (the big one is the same piece thirteen times, 312 MB: nothing smaller is given out as a big one is)
const same = f => { try { const all = fs.readFileSync(f); for (let i = 0; i < all.length; i += FILE.length) if (!all.subarray(i, i + FILE.length).equals(FILE)) return false; return all.length > 0; } catch (e) { return false; } };
let open = 0, most = 0, sent = 0, refused = 0, through = 0, rate = 0, still = null, sign = 1, asked = 0, down = false, over = false, heads = 0; const seen = [];
const site = http.createServer(async (q, r) => {
  const kind = q.url.split(/[/?]/)[1]; seen.push({ kind, cookie: q.headers.cookie, referer: q.headers.referer, range: q.headers.range });
  if (kind === 'moved') { r.writeHead(302, { Location: '/moved2' }); return r.end(); } if (kind === 'moved2') { r.writeHead(307, { Location: '/plain' }); return r.end(); }
  if (kind === 'asks' && !(q.headers.cookie === 'user=one' && q.headers.referer === 'http://page.test/')) { r.writeHead(403); return r.end(); }
  if (kind === 'get') { r.writeHead(302, { Location: '/signed?' + sign }); return r.end(); }
  if (kind === 'signed' && q.url !== '/signed?' + sign) { r.writeHead(403); return r.end(); }
  if (kind === 'few' && open >= 4) { refused++; r.writeHead(503); return r.end(); }
  if (kind === 'strict' && open >= 3) { refused++; r.writeHead(403); return r.end(); }
  if (down && (kind === 'down' || kind === 'counts')) return r.destroy();
  if (q.method === 'HEAD') { heads++; if (kind === 'nosize') { r.writeHead(405); return r.end(); } r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': kind === 'older' && over ? 2040 : BIG, 'Accept-Ranges': 'bytes', ETag: '"one"' }); return r.end(); }
  open++; most = Math.max(most, open); let gone = false, wake = null; r.on('close', () => { open--; gone = true; if (wake) wake(); });
  const size = ['counts', 'older', 'nosize'].includes(kind) ? BIG : FILE.length, m = kind !== 'whole' && /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || ''), from = m ? +m[1] : 0, to = m && m[2] ? +m[2] : size - 1;
  // (Google Drive counts what is asked for, not what is sent. After that, whoever asks for much gets a page that says so: measured on a real file)
  if (kind === 'older' && over || kind === 'counts' && (asked += to - from + 1) > 8 * size && to - from > 64 * MB) { refused++; r.writeHead(200, { 'Content-Type': 'text/html', 'Content-Length': 2040 }); return r.end('<title>Google Drive - Quota exceeded</title>'.padEnd(2040)); }
  r.writeHead(m ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Length': to - from + 1, ...(kind === 'whole' ? {} : { 'Accept-Ranges': 'bytes', ETag: '"one"' }), ...(m ? { 'Content-Range': `bytes ${from}-${to}/${size}` } : {}) });
  for (let i = from, n = 0; i <= to && !gone;) {
    if (still) { r.flushHeaders(); await still; }
    const at = i % FILE.length, part = FILE.subarray(at, Math.min(at + 64 * 1024, at + to + 1 - i)); i += part.length; n += part.length;
    if (kind === 'cuts' && n > 3 * MB) return r.destroy();
    await new Promise(y => { wake = y; if (r.write(part)) y(); else r.once('drain', y); }); sent += part.length;
    if (rate) await sleep(part.length / rate * 1000 * Math.max(1, open));
  }
  r.end();
}).listen(0, '127.0.0.1'); await new Promise(r => site.once('listening', r)); const PORT = site.address().port, SITE = `http://127.0.0.1:${PORT}/`;
/* a proxy: the only way to only.test */
const proxy = http.createServer((q, r) => { through++; const u = new URL(q.url); http.request({ method: q.method, port: PORT, host: '127.0.0.1', path: u.pathname, headers: q.headers }, a => { r.writeHead(a.statusCode, a.headers); a.on('error', () => r.destroy()); a.pipe(r); }).on('error', () => r.destroy()).end(); }).listen(0, '127.0.0.1');
await new Promise(r => proxy.once('listening', r));

let way = 'DIRECT', watch = null; const pids = [], again = [];
const ses = { cookies: { get: async () => [{ name: 'user', value: 'one' }] }, getUserAgent: () => 'test', resolveProxy: async () => way, downloadURL(u) { again.push(u); } };
const manager = () => {
  const aria = new Aria2({ exe: path.resolve(process.argv[2]) }), start = aria.start; aria.start = async () => { await start.call(aria); if (aria.proc && !pids.includes(aria.proc.pid)) pids.push(aria.proc.pid); };
  return new DownloadManager({ app: { getPath: () => dir }, settings: { data: { dlDir: dir, dlAsk: false }, save() {} }, notify: rec => watch && watch(rec), aria });
};
let dl = manager();
/* a download Chromium has begun, given to aria2; `kept`: Chromium went on with it. `had`: what Chromium has of it already */
const give = async (kind, name = kind + '.bin', url = SITE + kind, { chain = [url], had = 0, page = 'http://page.test/', total = FILE.length } = {}) => {
  const on = {}; let state = 'progressing', paused = false, save = path.resolve(dir, name), kept = false;
  const i = { on: (k, f) => { on[k] = f; }, once: (k, f) => { on[k] = f; }, getURL: () => chain.at(-1), getURLChain: () => chain, getFilename: () => path.basename(name), getContentDisposition: () => '', getMimeType: () => '', getTotalBytes: () => total, getReceivedBytes: () => had, getState: () => state, isPaused: () => paused,
    canResume: () => true, getETag: () => '', getLastModifiedTime: () => '', getStartTime: () => 1, setSavePath: v => { save = v; }, getSavePath: () => save, cancel() { state = 'cancelled'; fs.rmSync(save, { force: true }); }, pause() { paused = true; }, resume() { paused = false; kept = true; } };
  const rec = dl.handle(i); rec.path = save = path.resolve(dir, name); rec.total = total; if (had) fs.writeFileSync(save, FILE.subarray(0, had)); await dl.handOff(i, rec, { ses, referrer: page }); return Object.assign(() => kept, { rec, id: rec.id });
};
const ends = (d, ms) => until(() => { const r = dl.get(d.id); return r && r.state !== 'progressing' && r; }, ms), whole = async (d, ms) => { const r = await ends(d, ms); return !!r && r.engine === 'aria2' && r.state === 'completed' && r.total === fs.statSync(r.path).size && same(r.path) && !fs.existsSync(r.part) && !fs.existsSync(r.part + '.aria2'); };
const say = d => { const r = dl.get(d.id) || {}; return `${r.engine || 'chromium'}, ${r.state}${r.error ? ', ' + r.error : ''}`; };
const written = d => { try { return fs.statSync(dl.get(d.id).part + '.aria2').mtimeMs; } catch (e) { return 0; } };   // (when aria2 last wrote down where it is: at once, then every five seconds, later when the disk stands still for a moment)
/* gone on with after it was cut: what came a second time (what the server had sent when the engine stopped says nothing: some
   of it was still on the way, more the longer the engine stood still) */
const goOn = async d => {
  const r = dl.get(d.id), was = r && r.state, had = r ? r.received : 0, from = sent; dl.action(d.id, 'resume', ses); await until(() => dl.get(d.id).state === 'progressing', 5000);
  const fine = await whole(d), twice = (sent - from - ((r && r.total || FILE.length) - had)) / MB; return { was, fine, twice, how: `${was} at ${(had / MB).toFixed(1)} MB, ${say(d)}, ${twice.toFixed(1)} MB came twice` };
};
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return false; } };

let d = await give('plain', 'ملف التنزيل (١) – جديد.bin'); ok('an Arabic name in an Arabic folder', await whole(d) && path.basename(dl.get(d.id).path) === 'ملف التنزيل (١) – جديد.bin', say(d));
d = await give('asks'); ok('the cookies and the page it came from go with it', await whole(d), say(d));
d = await give('moved'); ok('a link that leads to another and that one to a third', await whole(d), say(d));
d = await give('whole'); ok('a server that gives only the whole file', await whole(d), say(d));
d = await give('cuts'); ok('a server that breaks off again and again', await whole(d, 90000), say(d));
rate = 12 * MB; d = await give('few'); ok('a server that takes four connections and refuses the rest', await whole(d, 90000) && refused > 0, `${say(d)}, ${refused} refused`);
rate = 0; refused = 0; way = `PROXY 127.0.0.1:${proxy.address().port}`; d = await give('counts', 'counts.bin', 'http://drive.usercontent.google.com/counts', { total: BIG }); ok('a big one from a server that counts what is asked for (Google Drive): no part of it is asked for twice', await whole(d) && asked < 1.05 * BIG, `${say(d)}, ${(asked / BIG).toFixed(1)} times the file was asked for, ${refused} refused`);
asked = 0; rate = 30 * MB; d = await give('counts', 'cut.bin', 'http://drive.usercontent.google.com/counts', { total: BIG }); for (const part of [.2, .6]) { await until(() => dl.get(d.id).received > part * BIG, 60000); down = true; site.closeAllConnections(); await sleep(14000); down = false; } rate = 0;
// (sixteen connections ask for two parts of 4 MB each ahead: that much can be asked for again every time)
ok('and the network gone twice on the way: only what was on its way is', await whole(d, 60000) && asked < BIG + 2 * 16 * 2 * 4 * MB && !refused, `${say(d)}, ${(asked / BIG).toFixed(2)} times the file was asked for, ${refused} refused`);
heads = 0; d = await give('nosize', 'nosize.bin', 'http://drive.usercontent.google.com/nosize', { total: BIG }); ok('such a server does not say how big it is alone: the engine brings the file all the same', await whole(d) && heads === 1, `${say(d)}, asked alone ${heads} times`); way = 'DIRECT';
rate = 12 * MB; refused = 0; for (let i = 0; i < 6 && !(i && dl.get(d.id).engine === 'aria2'); i++) d = await give('strict', `strict${i}.bin`);   // (refused before it has any of it, the engine gives it back and Chromium goes on: that is not what this is about)
ok('a server that takes three connections and forbids the rest', await whole(d, 90000) && refused > 0, `${say(d)}, ${refused} refused`);
d = await give('down'); await until(() => dl.get(d.id).received > 6 * MB); down = true; site.closeAllConnections(); await sleep(14000); { const r = dl.get(d.id), was = r.state, from = sent, had = r.received; down = false; const fine = await whole(d, 60000), twice = (sent - from - FILE.length + had) / MB; ok('the network is gone for a quarter of a minute: it goes on by itself, from there', fine && was === 'progressing' && twice < 9, `${was}, ${say(d)}, ${twice.toFixed(1)} MB came twice`); }

// (on the way the middle one counts: what the server has sent and what has arrived are not the same while the disk is busy. Three times the server stands still, and then they are)
rate = 4 * MB; most = 0; const far = () => Math.abs(dl.get(d.id).received - (sent - before)) / FILE.length * 100, off = [], stands = []; watch = r => { if (!still && r.id === d.id && r.state === 'progressing' && r.received > 2 * MB) off.push(far()); };
let before = sent; d = await give('plain', 'pauses.bin'); for (const at of [4, 9, 14]) { await until(() => dl.get(d.id).received > at * MB); let on; still = new Promise(y => { on = y; }); await sleep(2000); stands.push(far()); still = null; on(); }
watch = null; ok('how far it is, to 2%', off.length > 2 && off.toSorted((x, y) => x - y)[off.length >> 1] <= 2 && Math.max(...stands) <= 2, `on the way ${off.map(v => v.toFixed(1)).join(' ')}, standing still ${stands.map(v => v.toFixed(1)).join(' ')}`); ok('sixteen connections at once', most >= 16, `${most}`);
dl.action(d.id, 'pause', ses); await sleep(1200); const at1 = sent; await sleep(1500); const stood = sent - at1; dl.action(d.id, 'resume', ses); ok('paused, nothing comes; then it goes on to the end', stood === 0 && await whole(d), `${stood} bytes while it was paused, ${say(d)}`);

rate = 2.5 * MB; d = await give('plain', 'killed.bin'); const put = Date.now(); await until(() => written(d) > put + 2000, 15000); await sleep(1500); process.kill(pids.at(-1), 'SIGKILL'); await ends(d);
let r = await goOn(d); ok('the engine is killed: the download says it stopped, and goes on from there', r.was === 'interrupted' && r.fine && r.twice < 9, r.how);
// (0.25.2 had parts of 1 MB there too)
way = `PROXY 127.0.0.1:${proxy.address().port}`; { const now = dl.ariaOptions; dl.ariaOptions = (...a) => { const o = now.apply(dl, a); delete o['piece-length']; return o; }; rate = 30 * MB; d = await give('older', 'older.bin', 'http://drive.usercontent.google.com/older', { total: BIG }); const put2 = Date.now(); await until(() => written(d) > put2 + 2000, 15000); await sleep(500); process.kill(pids.at(-1), 'SIGKILL'); await ends(d); dl.ariaOptions = now; rate = 0; }
r = await goOn(d); ok('left half way by an older version, with parts of another size: it goes on from there', r.was === 'interrupted' && r.fine && r.twice < 100, r.how);
// Google gives only its page by then; the list of 0.25.2 has the size of that page for the file's; and the day after all of it comes
{ rate = 30 * MB; d = await give('older', 'refused.bin', 'http://drive.usercontent.google.com/older', { total: BIG }); const t = Date.now(), x = dl.get(d.id); await until(() => written(d) > t + 2000, 15000); await sleep(500); over = true; site.closeAllConnections();
  const last = () => { x.tries = 6; x.got = BIG; return ends(d, 40000); }; await last(); dl.action(d.id, 'resume', ses); const e = await last(), had = x.received;   // (its last try, and that of "Resume")
  ok('only a page that says "Quota exceeded" comes: what is there stays, and the list knows why', !!e && e.state === 'interrupted' && x.error === 'not the file' && x.total === BIG && had > 20 * MB && fs.existsSync(x.part), `${x.state}, ${x.error}, ${(had / MB).toFixed(1)} of ${(x.total / MB).toFixed(1)} MB`);
  over = false; rate = 0; x.total = 2040; r = await goOn(d); ok('the day after it goes on from there, whatever size the list had', r.fine && dl.get(d.id).total === BIG && r.twice - (BIG - 2040) / MB < 100, `${dl.get(d.id).state}, ${dl.get(d.id).total / MB} MB`); }
way = 'DIRECT'; rate = 2.5 * MB;

// (three times: the disk of a test machine stands still for a second or two now and then, and the engine waits for it)
const took = [], went = []; let left = false; rate = 6 * MB;
for (const n of [1, 2, 3]) {
  d = await give('plain', `closed${n}.bin`); await until(() => dl.get(d.id).received > 8 * MB); const from = Date.now(); await dl.stopAll(); took.push(Date.now() - from); left ||= pids.some(alive); dl.store.save(); await sleep(300);
  dl = manager(); went.push(await goOn(d));
}
ok('the browser closes: the engine is gone within a second', took.toSorted((x, y) => x - y)[1] < 1000 && Math.max(...took) < 4200 && !left, `${took.join(', ')} ms`);
ok('and opened again it goes on from there', went.every(w => w.fine && w.twice < 3), went.map(w => w.how).join('; '));

d = await give('plain', 'dropped.bin'); await until(() => dl.get(d.id).received > 2 * MB); const part = dl.get(d.id).part; dl.action(d.id, 'cancel', ses); await until(() => !fs.existsSync(part) && !fs.existsSync(part + '.aria2')); ok('cancelled: nothing of it stays', dl.get(d.id).state === 'cancelled' && !fs.existsSync(part) && !fs.existsSync(part + '.aria2') && !fs.existsSync(dl.get(d.id).path)); rate = 0;

way = `PROXY 127.0.0.1:${proxy.address().port}; DIRECT`; d = await give('plain', 'by-proxy.bin', 'http://only.test/plain'); ok('through the proxy the pages go through', await whole(d) && through > 1, `${say(d)}, ${through} requests`);
way = 'SOCKS5 127.0.0.1:9'; before = seen.length; d = await give('plain', 'socks.bin'); ok('a proxy it has no way through: Chromium keeps the download', d() && dl.get(d.id).engine !== 'aria2' && seen.length === before); way = 'DIRECT';
rate = 6 * MB; d = await give('plain', 'begun-before.bin'); await until(() => dl.get(d.id).received > 4 * MB); await dl.stopAll(); dl.store.save(); await sleep(300); dl = manager(); way = 'SOCKS5 127.0.0.1:9'; const half = dl.get(d.id).part;
dl.action(d.id, 'resume', ses); await until(() => dl.get(d.id).error, 5000); r = dl.get(d.id); ok('begun without that proxy and gone on with behind it: it says so, and what is there stays', r.state === 'interrupted' && r.error === 'proxy' && fs.existsSync(half), say(d));
way = 'DIRECT'; dl.action(d.id, 'resume', ses); await until(() => dl.get(d.id).state === 'progressing', 5000); await until(() => dl.get(d.id).received > 8 * MB); await dl.stopAll(); dl.store.save(); await sleep(300); dl = manager(); way = 'SOCKS5 127.0.0.1:9'; again.length = 0; dl.action(d.id, 'resume', ses); dl.action(d.id, 'cancel', ses); await sleep(800); ok('cancelled while the way is looked up: it stays cancelled', dl.get(d.id).state === 'cancelled' && !again.length && !fs.existsSync(half), say(d)); way = 'DIRECT'; rate = 0;

/* an address that ends while the file is on its way: the first one leads to a new one (`first`: what Chromium finds there) */
way = 'DIRECT'; rate = 6 * MB; const plainAgain = ses.downloadURL; let from = 0;
ses.downloadURL = u => { again.push(u); dl.handle({ getURL: () => SITE + 'signed?' + sign, getURLChain: () => [u, SITE + 'signed?' + sign], getTotalBytes: () => FILE.length, getETag: () => '', getLastModifiedTime: () => '', getState: () => 'progressing', cancel() {} }, { ses }); };
again.length = 0; d = await give('signed', 'signed.bin', SITE + 'get', { chain: [SITE + 'get', SITE + 'signed?1'] }); await until(() => dl.get(d.id).received > 8 * MB); await dl.stopAll(); dl.store.save(); await sleep(300); dl = manager(); sign = 2; r = await goOn(d);
ok('its address has ended: it goes on from its place, with the one the first address leads to now', r.fine && r.twice < 3 && again.join() === SITE + 'get', `${r.how}, asked ${again.length}`); ses.downloadURL = plainAgain;
from = sent; d = await give('plain', 'begun.bin', SITE + 'plain', { had: 9 * MB + 12345 }); ok('what Chromium has already does not come a second time', await whole(d) && sent - from < 16.5 * MB, `${say(d)}, ${((sent - from) / MB).toFixed(1)} MB came of ${FILE.length / MB}`);
/* Windows moves Chromium's file to its place in its own time (up to a second was measured after a start), over whatever has the name by then. And
   what is asked of it meanwhile, like taking its file away, comes after that. The end of a big download must not come in between.
   `copies`: it goes to another disk. The name is there for that long, and nobody can open the file (as seen in Windows). `had`: what Chromium has of it.
   `over`: it is to replace the file that is there, and Chromium writes beside that. `held`: another program does not let Chromium delete its file */
const slowly = async (name, ms, { copies = 0, had = 65536, over = false, held = false } = {}) => {
  const on = {}, start = Date.now() / 1000; let state = 'progressing', paused = false, save = '', to = '', there = false; const away = () => { if (!held) fs.rmSync(to, { force: true }); }, url = SITE + 'plain';
  const i = { on: (k, f) => { on[k] = f; }, once: (k, f) => { on[k] = f; }, getURL: () => url, getURLChain: () => [url], getFilename: () => name, getContentDisposition: () => '', getMimeType: () => '', getTotalBytes: () => FILE.length, getReceivedBytes: () => had, getState: () => state, isPaused: () => paused,
    canResume: () => true, getETag: () => '"one"', getLastModifiedTime: () => '', getStartTime: () => start, setSavePath: v => { save = v; }, setSaveDialogOptions() { save = path.join(dir, name); }, getSavePath: () => save, cancel() { state = 'cancelled'; if (there) setTimeout(away, 20); }, pause() { paused = true; }, resume() { paused = false; } };
  const rec = dl.handle(i, { ses, referrer: '', ask: over }), tell = () => { if (state === 'progressing') on.updated({}, state); }; tell(); setTimeout(tell, 100);
  to = save; for (let n = 0; fs.existsSync(to);) to = save.replace('.bin', ` (${++n}).bin`);   // (it looks for a name before the move, not after it)
  setTimeout(() => { fs.writeFileSync(to, FILE.subarray(0, had)); if (copies) { shut = to; tell(); } setTimeout(() => { shut = ''; there = true; if (state === 'cancelled') away(); else tell(); }, copies); }, ms); return { rec, id: rec.id, breaks() { rec.noAria = true; on.updated({}, state = 'interrupted'); } };
};
let shut = ''; for (const k of ['openSync', 'open']) { const f = fs[k]; fs[k] = (p, ...a) => { if (!shut || p !== shut) return f(p, ...a); const e = Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); if (k === 'open') return void a.at(-1)(e); throw e; }; }
{ const was = rate; rate = 0;   // (aria2 has all of it at once)
for (const ms of [0, 700, 1500, 4000]) { d = await slowly(`slowly${ms}.bin`, ms); const end = Date.now() + ms + 2500, fine = await whole(d); await sleep(Math.max(1000, end - Date.now())); const l = fs.readdirSync(dir).filter(f => f.startsWith(`slowly${ms}`)); ok(`Windows takes ${ms} ms to put Chromium's file in its place: the finished one stays`, fine && same(d.rec.path) && l.join() === `slowly${ms}.bin`, `${say(d)}; there: ${l}`); }
rate = 6 * MB; from = sent; d = await slowly('copied.bin', 100, { copies: 1500, had: 9 * MB + 12345 }); { const fine = await whole(d); await sleep(1000); ok('it copies it to another disk: aria2 waits for that, and what is there does not come a second time', fine && same(d.rec.path) && path.basename(d.rec.path) === 'copied.bin' && sent - from < 16.5 * MB, `${say(d)}, ${path.basename(d.rec.path)}, ${((sent - from) / MB).toFixed(1)} MB came of ${FILE.length / MB}`); }
rate = 0; const all = n => fs.readdirSync(dir).filter(f => f.startsWith(n)).join();
{ const a = await slowly('broke.bin', 0); a.breaks(); await sleep(1800); d = await slowly('broke.bin', 3000, { over: true }); const fine = await whole(d); await sleep(4000); ok('it is to replace one that broke off, whose name is not free: the finished one stays, beside it', !!d.rec.over && fine && same(d.rec.path) && all('broke') === 'broke (1).bin,broke.bin', `${say(d)}, over ${d.rec.over}; there: ${all('broke')}`); }
d = await slowly('held.bin', 100, { held: true }); { const fine = await whole(d); await sleep(500); ok("another program does not let Chromium's piece go: the finished one gets a name beside it, and the piece goes then", fine && same(d.rec.path) && all('held') === 'held (1).bin', `${say(d)}; there: ${all('held')}`); }
d = await slowly('mine.bin', 100, { held: true }); { const own = path.join(dir, 'mine.bin'), has = await until(() => d.rec.engine === 'aria2', 15000); fs.writeFileSync(own, 'mine'); const fine = await whole(d); await sleep(500); ok('somebody has written a file of their own over that piece: it stays', !!has && fine && same(d.rec.path) && all('mine') === 'mine (1).bin,mine.bin' && fs.readFileSync(own, 'utf8') === 'mine', `${say(d)}; there: ${all('mine')}`); }
d = await slowly('shut.bin', 100, { copies: 1500, had: 9 * MB }); { await until(() => shut, 5000); const now = !!shut; dl.keepHalves(); await sleep(2000); ok('the browser closes while it is copied to another disk: what is not all there is not kept to go on with', now && !d.rec.part && !d.rec.received && !all('shut'), `${now}, ${d.rec.part}, ${d.rec.received}; there: ${all('shut')}`); }
rate = was; }
const told = async page => { seen.length = 0; const x = await give('plain', 'page.bin', SITE + 'plain', { page }); await ends(x); return [...new Set(seen.map(s => s.referer))].join(); };
{ const l = [await told('https://page.test/a?b=1#c'), await told('http://page.test/a?b=1#c'), await told(SITE + 'list?b=1#c')]; ok('the page it came from is told as Chrome tells it', l.join(' ') === ` http://page.test/ ${SITE}list?b=1`, l.join(' ')); }
/* the browser closes just while the engine is being given a file */
let on; still = new Promise(y => { on = y; }); { const g = give('plain', 'just-now.bin'); await until(() => fs.existsSync(path.join(dir, 'just-now.bin.part')), 5000); const was = fs.existsSync(path.join(dir, 'just-now.bin.part')); await dl.stopAll(); const left = fs.readdirSync(dir).filter(f => /^just-now\.bin\.part/.test(f)); await g;   // (then the browser is gone: nobody tidies up later)
  ok('the browser closes just while the engine is being given a file: nothing of it stays', was && !left.length, `${was}: ${left}`); } still = null; on(); rate = 0;
/* a user who has an aria2 of their own, with settings of its own */
{ const home = path.join(top, 'home'), was = [process.env.HOME, process.env.USERPROFILE]; fs.mkdirSync(path.join(home, '.aria2'), { recursive: true }); fs.writeFileSync(path.join(home, '.aria2', 'aria2.conf'), 'rpc-secure=true\nmax-overall-download-limit=1K\n'); process.env.HOME = process.env.USERPROFILE = home; delete process.env.XDG_CONFIG_HOME;
  dl = manager(); d = await give('plain', 'own-conf.bin'); ok('the settings of an aria2 the user has too do not count', await whole(d), say(d)); for (const [i, k] of ['HOME', 'USERPROFILE'].entries()) if (was[i] == null) delete process.env[k]; else process.env[k] = was[i]; }

if (process.env.SMALL_DISK) {
  const small = path.resolve(process.env.SMALL_DISK), fill = path.join(small, 'fill'); for (const f of ['fill', 'full.bin', 'full.bin.part', 'full.bin.part.aria2']) fs.rmSync(path.join(small, f), { force: true });   // (of a test before)
  const room = fs.statfsSync(small), left = room.bavail * room.bsize; fs.writeFileSync(fill, Buffer.alloc(Math.max(0, left - 10 * MB)));
  rate = 6 * MB; d = await give('plain', path.join(small, 'full.bin')); r = await ends(d); const how = r && `${r.state}, ${r.error}`, said = !!r && (r.state === 'interrupted' && !!r.error || d()); fs.rmSync(fill);
  if (r && r.state === 'interrupted') dl.action(d.id, 'resume', ses); await until(() => dl.get(d.id).state === 'progressing', 5000); ok('the disk is full: it says so; with room again it goes on', said && await whole(d), `${how}; then ${say(d)}`);
}
await dl.stopAll(); await sleep(300); ok('no engine stays behind', pids.length > 1 && !pids.some(alive), `${pids.length} were started`);
site.close(); proxy.close(); fs.rmSync(top, { recursive: true, force: true }); process.exit(report('engine'));
