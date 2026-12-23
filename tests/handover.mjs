// downloads that are fast enough to end while they change hands: node dlstress.mjs <source> [turns] — every finished one must be on disk, whole, at once and later
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const { launch, connect, sleep, poll } = await import('./lib/browser.mjs'), { makeProfile } = await import('./lib/profiles.mjs');
const SRC = process.argv[2], N = +process.argv[3] || 60, DATA = crypto.randomBytes(12 << 20), dir = process.env.DIR || '/tmp/3zt/ds', saved = path.join(dir + '-files'); fs.rmSync(saved, { recursive: true, force: true }); fs.mkdirSync(saved, { recursive: true });
let hits = 0; const slow = +process.env.SLOW || 1;
const site = http.createServer((q, r) => { if (!q.url.startsWith('/file?')) { r.setHeader('Content-Type', 'text/html'); return r.end('<title>x</title>hi'); } hits++;
  const m = /bytes=(\d+)-(\d+)?/.exec(q.headers.range || ''), from = m ? +m[1] : 0, to = m && m[2] ? +m[2] : DATA.length - 1; const name = /n=([^&]+)/.exec(q.url)[1];
  r.writeHead(m ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${name}"`, 'Accept-Ranges': 'bytes', ETag: '"one"', 'Content-Length': to - from + 1, ...(m ? { 'Content-Range': `bytes ${from}-${to}/${DATA.length}` } : {}) });
  let i = from; const step = () => { if (r.destroyed) return; const n = +process.env.CHUNK || 1 << 20; r.write(DATA.subarray(i, Math.min(i + n, to + 1))); i += n; if (i > to) r.end(); else setTimeout(step, slow); }; step(); });
await new Promise(r => site.listen(8795, '127.0.0.1', r)); const U = 'http://127.0.0.1:8795';
await makeProfile('clean', { dir, settings: { lang: 'en', dlAsk: false, dlDir: saved, memorySaverMin: 0 } });
const exe = process.env.EXE || '/tmp/3zt/e458/node_modules/electron/dist/electron', br = launch({ exe, app: SRC === 'exe' ? undefined : SRC, args: process.platform === 'linux' ? ['--no-sandbox'] : [], port: 9474, profile: dir, env: { TZT_TEST: '1' } }), bar = await br.toolbar();
await bar.ev(`ui.send('tab','go',{ text: '${U}/', newTab: true }),1`); await sleep(1500);
const page = await connect((await br.targets()).find(t => t.url === U + '/')), list = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'downloads.json'), 'utf8')); } catch (e) { return []; } };
const bad = [], how = {}; const SAME = process.env.SAME;
for (let i = 0; i < N; i++) {
  const name = SAME ? 'same.bin' : `f${i}.bin`, u = `${U}/file?n=${name}&i=${i}`, urls = SAME ? [u, u + 'b'] : [u];
  for (const x of urls) { await page.ev(`(() => { const a = document.createElement('a'); a.href = ${JSON.stringify(x)}; document.body.append(a); a.click(); a.remove(); })(), 1`, true); await sleep(+process.env.GAP || 60); }
  for (const x of urls) {
    const d = await poll(() => list().find(r => r.url === x && r.state !== 'progressing'), 30000, 5); if (!d) { bad.push([i, 'never finished', JSON.stringify(list().find(r => r.url === x)).slice(0, 300)]); continue; }
    how[(d.engine || 'chromium') + (d.noAria ? ' (stayed)' : '') + ' ' + d.state] = (how[(d.engine || 'chromium') + (d.noAria ? ' (stayed)' : '') + ' ' + d.state] || 0) + 1;
    const look = () => { try { const b = fs.readFileSync(d.path); return b.equals(DATA) ? 'whole' : `different (${b.length})`; } catch (e) { return e.code; } };
    const now = look(); await sleep(1500); const later = look(); if (now !== 'whole' || later !== 'whole' || d.state !== 'completed') bad.push([i, path.basename(d.path), d.engine, d.state, d.error, 'at once: ' + now, 'later: ' + later]);
  }
}
console.log(`${N} turns, ${hits} requests`, JSON.stringify(how)); for (const b of bad.slice(0, 30)) console.log('BAD', JSON.stringify(b)); console.log(bad.length ? `${bad.length} bad` : 'every file is there', fs.readdirSync(saved).filter(f => /part|aria2|crdown/.test(f)).join(' ')); await br.quit(); process.exit(bad.length ? 1 : 0);
