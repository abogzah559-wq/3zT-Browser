// For one run: a big file that is there at once, as the first download after the start. What stands in the folder, every few milliseconds, and whether the finished file stays
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { spawn } from 'node:child_process';
import { launch, sleep, poll, connect, freshProfile, profileDir } from './lib/browser.mjs'; import { sidesOf } from './lib/sides.mjs';
const WIN = process.platform === 'win32', side = sidesOf(WIN ? ['.', 'base'] : ['.', '.']).find(s => s.name === (process.env.OLD ? 'before' : 'now')), end = Date.now() + (+process.env.MIN || 20) * 60000, DATA = crypto.randomBytes(12 << 20), D = path.join(path.dirname(profileDir()), 'got');
const asked = new Set(), srv = http.createServer((q, r) => { if (!q.url.endsWith('.bin')) { r.setHeader('content-type', 'text/html'); return r.end('<title>p</title>p'); } const [, a, b] = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '') || [], from = +(a || 0), to = b ? +b : DATA.length - 1; r.writeHead(a ? 206 : 200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment', 'accept-ranges': 'bytes', etag: '"one"', 'content-length': to - from + 1, ...(a ? { 'content-range': `bytes ${from}-${to}/${DATA.length}` } : {}) }); if (asked.has(q.url)) return r.end(DATA.subarray(from, to + 1));
  asked.add(q.url); let i = from; const step = () => { if (r.destroyed || r.writableEnded) return; r.write(DATA.subarray(i, i + (1 << 18))); i += 1 << 18; if (i > to) r.end(); else setTimeout(step, 100); }; step(); });   // (the first to ask is Chromium: it gets it slowly)
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const S = 'http://127.0.0.1:' + srv.address().port;
const busy = []; if (process.env.LOAD) for (let i = 0; i < +process.env.LOAD; i++) busy.push(spawn(process.execPath, ['-e', i % 2 ? "for(;;){Math.sqrt(Math.random())}" : `const fs=require('fs'),b=Buffer.alloc(8<<20,1);let n=0;for(;;){const f=${JSON.stringify(path.join(path.dirname(profileDir()), 'noise' + i))}+(n++%20)+'.exe';b[0]=n;b[n%1000]=n;fs.writeFileSync(f,b)}`], { stdio: 'ignore' }));
let n = 0, lost = 0, wrong = 0, never = 0; const late = [], took = [];
for (; Date.now() < end; n++) {
  fs.rmSync(D, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); fs.mkdirSync(D, { recursive: true });
  const P = freshProfile({ 'settings.json': { lang: 'en', dlAsk: false, dlDir: D } }), b = (asked.clear(), launch({ ...side.plain, port: 9453 + n % 7 })); await b.firstPage(); await sleep(2500); await b.go(S + '/page', false); await sleep(800);
  const list = () => { try { return JSON.parse(fs.readFileSync(path.join(P, 'downloads.json'), 'utf8')); } catch (e) { return []; } }, turns = [];
  for (let k = 0; k < 2; k++) {   // (the first of this process, and a second one)
    const name = `f${k}.bin`, line = []; let seen = ''; const t0 = Date.now(), look = setInterval(() => { let now = ''; try { now = fs.readdirSync(D).filter(x => x.startsWith('f' + k)).map(x => { try { return x.replace(/^f\d/, 'f') + ':' + fs.statSync(path.join(D, x)).size; } catch (e) { return x + ':' + e.code; } }).join(' '); } catch (e) { now = e.code; } if (now !== seen) { seen = now; line.push(`${Date.now() - t0} [${now}]`); } }, 4);
    const c = await connect(await b.find(S)); await c.ev(`location.href = '/${name}', 1`); c.close(); const d = await poll(() => list().find(x => x.url.endsWith('/' + name) && /^(completed|interrupted|cancelled)$/.test(x.state)), 30000, 30); await sleep(3000); clearInterval(look);
    const there = d && fs.existsSync(d.path), whole = there && fs.readFileSync(d.path).equals(DATA), first = line.map(l => /^(\d+) \[(?:.* )?f\.bin:(\d+)/.exec(l)).find(Boolean); if (!d) never++; else if (!there) lost++; else if (!whole) wrong++;
    if (first && !k) late.push(+first[1]); if (d && !k) took.push(d.end - d.added);
    const text = `RESULT ${there ? '' : 'LOST '}${new Date().toISOString().slice(11, 19)} start ${n}.${k}: ${d ? `${d.state} ${d.engine || 'chromium'} after ${d.end - d.added} ms (the entry ${d.added - t0} ms after the click), born ${d.born ? 'yes' : d.born}` : 'never ended'}; whole ${whole}; ${line.join(' ')}`;
    if (n < 2 || !whole || !d.born && 'born' in d || /interrupted/.test(d.state)) console.log(text.slice(0, 900));
  }
  await b.stop(); await sleep(300);
}
for (const p of busy) p.kill('SIGKILL'); const q = (a, f) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(f * a.length))];
console.log(`RESULT total ${process.env.OLD ? 'before' : 'now'} load ${process.env.LOAD || 0}: ${n} starts, ${n * 2} downloads, ${lost} LOST, ${wrong} not whole, ${never} never ended; the name is first there after median ${q(late, .5)}, 90 % ${q(late, .9)}, longest ${late.slice(-4)} ms; ended after median ${q(took, .5)}, longest ${took.slice(-3)}`); srv.close(); process.exit(0);
