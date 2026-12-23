// aria2 with 3zT's settings against another download program, on networks written down below. Windows (test machines).
//   node tests/engines.mjs <net> <aria2c.exe> <other-cli.exe> [toxiproxy-server.exe]     ROUNDS (5), SIZES (MB, "1024,20")
//   net "real": public files, URLS "name=url name=url"; nobody says what they should be, so what the programs got is compared
// Each download is a program of its own, started cold; the order turns from round to round. The file's bytes are
// different everywhere, and what arrives is compared by SHA-256.
import { spawn, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [net, aria, other, toxi] = process.argv.slice(2), ROUNDS = +process.env.ROUNDS || 5, REAL = net === 'real' ? Object.fromEntries(process.env.URLS.trim().split(/\s+/).map(u => [u.slice(0, u.indexOf('=')), u.slice(u.indexOf('=') + 1)])) : null, SIZES = REAL ? Object.keys(REAL) : (process.env.SIZES || '1024,20').split(',').map(Number), MB = 1024 * 1024;
const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(HERE, 'out'), WORK = path.resolve('work'); fs.mkdirSync(OUT, { recursive: true }); fs.rmSync(WORK, { recursive: true, force: true }); fs.mkdirSync(WORK);
const sleep = ms => new Promise(r => setTimeout(r, ms)), median = l => [...l].sort((a, b) => a - b)[l.length >> 1];
const sha = f => new Promise((yes, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(f, { highWaterMark: 4 * MB }).on('data', d => h.update(d)).on('end', () => yes(h.digest('hex'))).on('error', no); });

/* the files: a stream cipher over zeros, so no two parts are alike */
const files = {};
for (const mb of REAL ? [...SIZES] : []) {
  const r = await fetch(REAL[mb], { headers: { Range: 'bytes=0-0' } }), size = +(/\/(\d+)$/.exec(r.headers.get('content-range') || '') || [])[1]; await r.arrayBuffer();
  console.log(`${mb}: ${r.status}, ${(size / MB).toFixed(1)} MB, from ${new URL(r.url).host}`); if (r.status !== 206 || !size) { console.log('no parts from there: left out'); SIZES.splice(SIZES.indexOf(mb), 1); continue; }
  files[`/file-${mb}.bin`] = { size };
}
for (const mb of REAL ? [] : SIZES) {
  const name = `file-${mb}.bin`, p = path.join(WORK, name), fd = fs.openSync(p, 'w'), c = crypto.createCipheriv('aes-128-ctr', Buffer.alloc(16, mb & 255), Buffer.alloc(16)), zero = Buffer.alloc(4 * MB);
  for (let left = mb; left > 0; left -= 4) fs.writeSync(fd, c.update(zero.subarray(0, Math.min(4, left) * MB))); fs.closeSync(fd);
  files['/' + name] = { p, size: mb * MB, sha: await sha(p) };
}

/* the networks: n1 as fast as it goes, n2 2 MB/s for each connection, n3 10 MB/s for all together, n4 150 ms before every answer,
   n5 a connection breaks after 20 MB, n6 more than 4 connections at once are refused, n7 no ranges */
let open = 0, most = 0, budget = 0; const waiting = [];
if (net === 'n3') setInterval(() => { budget = Math.min(budget + 10 * MB / 50, 2 * MB / 5); while (budget > 0 && waiting.length) waiting.shift()(); }, 20);
const server = http.createServer(async (q, r) => {
  const f = files[q.url.split('?')[0]]; if (!f) { r.statusCode = 404; return r.end(); }
  if (net === 'n6' && open >= 4) { r.statusCode = 503; return r.end(); }
  open++; most = Math.max(most, open); let gone = false; r.on('close', () => { open--; gone = true; });
  const m = net !== 'n7' && /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || ''), from = m ? +m[1] : 0, to = m && m[2] ? Math.min(+m[2], f.size - 1) : f.size - 1;
  r.writeHead(m ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Length': to - from + 1, ETag: '"v1"', 'Last-Modified': 'Mon, 01 Jan 2024 00:00:00 GMT', ...(net === 'n7' ? {} : { 'Accept-Ranges': 'bytes' }), ...(m ? { 'Content-Range': `bytes ${from}-${to}/${f.size}` } : {}) });
  if (q.method === 'HEAD') return r.end();
  r.setMaxListeners(0); const s = fs.createReadStream(f.p, { start: from, end: to, highWaterMark: net === 'n3' ? 64 * 1024 : 256 * 1024 });
  if (net !== 'n3') { s.pipe(r); r.on('close', () => s.destroy()); return; }
  for await (const d of s) { while (budget <= 0 && !gone) await new Promise(y => waiting.push(y)); if (gone) break; budget -= d.length; if (!r.write(d)) await new Promise(y => { r.once('drain', y); r.once('close', y); }); }
  r.end();
}).listen(8820, '127.0.0.1');
let port = 8820;
const TOXICS = { n2: [{ type: 'bandwidth', stream: 'downstream', attributes: { rate: 2048 } }], n4: [{ type: 'latency', stream: 'downstream', attributes: { latency: 150, jitter: 0 } }], n5: [{ type: 'limit_data', stream: 'downstream', attributes: { bytes: 20 * MB } }] };
if (TOXICS[net]) {
  spawn(toxi, [], { stdio: 'ignore' }).unref(); await sleep(1500); port = 8821;
  const post = (p, b) => fetch('http://127.0.0.1:8474' + p, { method: 'POST', body: JSON.stringify(b) }).then(async r => { if (!r.ok) throw new Error(await r.text()); });
  await post('/proxies', { name: 'x', listen: '127.0.0.1:8821', upstream: '127.0.0.1:8820', enabled: true }); for (const t of TOXICS[net]) await post('/proxies/x/toxics', t);
}

/* the two programs. aria2: src/downloads.js and src/aria2.js */
const ARIA = more => (url, dir, out) => [aria, '--no-conf=true', `--dir=${dir}`, `--out=${out}`, ...Object.entries({ split: 16, 'max-connection-per-server': 16, 'min-split-size': '1M' }).map(([k, v]) => `--${k}=${v}`), '--allow-overwrite=true', '--auto-file-renaming=false', '--max-tries=5', '--retry-wait=2',
    '--connect-timeout=15', '--timeout=30', '--max-file-not-found=2', '--continue=true', '--file-allocation=none', '--check-certificate=true', '--summary-interval=0', '--console-log-level=error', '--quiet=true', '--disable-ipv6=false', '--remote-time=true', '--auto-save-interval=5', ...Object.entries(more).map(([k, v]) => `--${k}=${v}`), url];
const ENGINES = {
  'aria2 16': ARIA({}), 'aria2 8': ARIA({ split: 8, 'max-connection-per-server': 8 }), 'aria2 4': ARIA({ split: 4, 'max-connection-per-server': 4 }), 'aria2 4M parts': ARIA({ 'min-split-size': '4M' }), 'aria2 20M parts': ARIA({ 'min-split-size': '20M' }),
  'aria2 geom': ARIA({ 'stream-piece-selector': 'geom' }), 'aria2 inorder': ARIA({ 'stream-piece-selector': 'inorder' }), 'aria2 cache 64M': ARIA({ 'disk-cache': '64M' }), 'inorder 8': ARIA({ 'stream-piece-selector': 'inorder', split: 8, 'max-connection-per-server': 8 }), 'inorder cache 64M': ARIA({ 'stream-piece-selector': 'inorder', 'disk-cache': '64M' }),
  'inorder trunc': ARIA({ 'stream-piece-selector': 'inorder', 'file-allocation': 'trunc' }), 'inorder 4M parts': ARIA({ 'stream-piece-selector': 'inorder', 'min-split-size': '4M' }), 'aria2 retry 1': ARIA({ 'retry-wait': 1 }),
  ...Object.fromEntries([8, 16].map(n => [`mdm ${n}`, (url, dir, out) => [other, '--json', 'get', '--direct', '-c', String(n), '-o', path.join(dir, out), url]]))
};
const only = (process.env.ENGINES || 'aria2 16,mdm 8,mdm 16').split(','), rows = [];
for (const mb of SIZES) for (let i = 0; i < ROUNDS; i++) for (const e of (i % 2 ? [...only].reverse() : only)) {
  const dir = path.join(WORK, 'in'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir); most = 0;
  const [exe, ...args] = ENGINES[e](REAL ? REAL[mb] : `http://127.0.0.1:${port}/file-${mb}.bin`, dir, 'got.bin'), limit = net === 'n3' ? 400 : 300;
  const res = JSON.parse(await new Promise(y => { let s = ''; const c = spawn(process.platform === 'win32' ? 'python' : 'python3', [path.join(HERE, 'lib', 'timed.py'), String(limit), exe, ...args], { stdio: ['ignore', 'pipe', 'inherit'] }); c.stdout.on('data', d => (s += d)); c.on('close', () => y(s)); }));
  const got = fs.readdirSync(dir).filter(n => !/\.(aria2|json|mdm|part)$/.test(n)), is = files[`/file-${mb}.bin`], what = got.length === 1 ? await sha(path.join(dir, got[0])) : '', good = got.length === 1 && what === (is.sha || (is.sha = fs.statSync(path.join(dir, got[0])).size === is.size ? what : 'none'));
  rows.push({ net, mb, engine: e, round: i, s: +(res.ms / 1000).toFixed(2), cpu: res.cpu, peak: res.peak, all: res.all, left: res.left, exit: res.exit, good, connections: most }); console.log(JSON.stringify(rows.at(-1)) + (good ? '' : `  WRONG: ${fs.readdirSync(dir).join()} ${res.tail}`));
}
fs.writeFileSync(path.join(OUT, `${process.env.OUT_NAME || "engines"}-${net}.json`), JSON.stringify(rows, null, 1));
console.log(`\n${net}\nMB | engine | seconds (median) | MB/s | CPU s | peak MB | connections | whole`);
for (const mb of SIZES) for (const e of only) { const l = rows.filter(r => r.mb === mb && r.engine === e), s = median(l.map(r => r.s)); console.log([mb, e, s, ((REAL ? files[`/file-${mb}.bin`].size / MB : mb) / s).toFixed(1), median(l.map(r => r.cpu)), median(l.map(r => r.peak)), Math.max(...l.map(r => r.connections)), `${l.filter(r => r.good).length}/${l.length}`].join(' | ')); }
process.exit();
