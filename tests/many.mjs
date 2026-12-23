// A browser that ends by itself soon after it was started: many starts, this version and another one in turns, three at
// a time. Each one is asked for its address bar after five seconds and closed after sixteen.
//   node tests/many.mjs <minutes> <3zT.exe> <other 3zT.exe>
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { connect, sleep, OUT } from './lib/browser.mjs';

const [minutes, ...exes] = process.argv.slice(2), until = Date.now() + minutes * 60000, count = [0, 0], bad = [], slow = [], WIN = process.platform === 'win32', EXTRA = JSON.parse(process.env.E2E_ARGS || '[]');
const root = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), '3zt-many-')), NAMES = ['now', 'before'];
let turn = 0;
async function one(port) {
  const side = turn++ % exes.length, n = ++count[side], profile = path.join(root, `p${port}-${side}-${n}`); fs.mkdirSync(profile, { recursive: true });
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ lang: 'en' }));
  const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1); let out = '', ended = null, closing = false;
  const child = spawn(exes[side], [...EXTRA, `--remote-debugging-port=${port}`], { env: { ...process.env, TZT_PROFILE: profile, TZT_E2E: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', d => { out += `[${at()}] ${d}`; }); child.stderr.on('data', d => { out += `[${at()}] ${d}`; });
  child.on('exit', (code, signal) => { ended = { code: code === null ? signal : '0x' + (code >>> 0).toString(16), at: at() }; });
  const note = why => { bad.push({ side: NAMES[side], n, port, why, ended, out: out.slice(-1500) }); console.log(`!! ${NAMES[side]} ${n}: ${why} ${JSON.stringify(ended)}`); };
  const bar = async () => { try { return (await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(5000) })).json()).find(x => x.type === 'page' && x.url.includes('ui/toolbar.html')); } catch (e) { return null; } };
  const ask = async () => {
    const t = await bar(); if (!t) return 'no bar';
    const c = await connect(t).catch(e => null); if (!c) return 'no connection';
    const from = Date.now(), v = await c.val('!!document.getElementById("addr")', 10000); c.close(); if (Date.now() - from > 1000) slow.push([NAMES[side], n, Date.now() - from]); return v === true ? '' : JSON.stringify(v);
  };
  let told = false; const tell = why => { if (why && !told) { told = true; note(why); } };
  try {
    let t = null; for (let i = 0; i < 120 && !ended && !(t = await bar()); i++) await sleep(250);
    await sleep(4000); tell(ended ? 'ended by itself' : await ask());
    while (!ended && Date.now() - t0 < 16000) await sleep(200);
    tell(ended ? 'ended by itself' : await ask());
  } catch (e) { tell(String(e.message || e)); }
  closing = true; if (!ended) { try { if (WIN) execFileSync('taskkill', ['/PID', String(child.pid)], { stdio: 'ignore', timeout: 20000 }); else child.kill('SIGTERM'); } catch (e) {} }
  for (let i = 0; i < 100 && !ended; i++) await sleep(100);
  if (!ended) { tell('did not close'); try { if (WIN) execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', timeout: 20000 }); else child.kill('SIGKILL'); } catch (e) {} await sleep(1500); }
  else if (ended.code !== '0x0' && !told) tell('closed with an error');
  await sleep(300); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) {}
}
await Promise.all([9461, 9462, 9463].map(async (port, i) => { await sleep(i * 1500); while (Date.now() < until) await one(port); }));
fs.writeFileSync(path.join(OUT, 'many.json'), JSON.stringify({ count, bad, slow }, null, 1));
console.log(`starts: now ${count[0]}, before ${count[1]}; bad: ${bad.length} ${JSON.stringify(bad.map(b => [b.side, b.n, b.why, b.ended]))}; slow answers: ${JSON.stringify(slow)}`);
process.exit(0);
