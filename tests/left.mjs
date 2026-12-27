// For one run: a page opened and closed again and again on a very busy computer. How long until its own script answers?
//   3zt: our new tab page; blank: Electron with nothing of ours, and a page of one line
import { spawn } from 'node:child_process'; import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { OUT, sleep, poll, freshProfile, launch, connect } from './lib/browser.mjs'; import { sidesOf, probe } from './lib/sides.mjs';
const blank = !!process.env.BLANK, [side] = sidesOf([process.env.OLD ? 'base' : '.']), N = +process.env.N || 300;
const profile = freshProfile({ 'settings.json': { restoreTabs: false, lang: 'en' } }), page = path.join(profile, 'one.html'); fs.writeFileSync(page, '<!doctype html><title>one</title><script>S = 1</script>one');
const b = blank ? launch({ ...side.blank, env: { TZT_PROBE: 9601 }, args: [...side.blank.args, 'about:blank'], port: 9478, log: 'look.log' }) : launch({ ...side.plain, port: 9478, log: 'look.log' }); await sleep(8000);
const bar = blank ? null : await connect(await b.find('ui/toolbar.html')), S = k => bar.ev(`JSON.stringify(S.${k})`).then(JSON.parse);
let busy = []; const work = () => { busy = Array.from({ length: 2 * os.cpus().length }, () => spawn(process.execPath, ['-e', 'for (;;);'], { stdio: 'ignore' })); }; work();
const known = new Set((await b.targets()).map(t => t.id)), times = []; let bad = 0; await sleep(1000); const start = Date.now();
let n = 0; for (; n < N && Date.now() - start < 720000; n++) {   // (12 minutes: a machine as busy as this one is given up by GitHub after some more)
  const began = Date.now(); let id; if (blank) id = await probe('open&url=' + encodeURIComponent(pathToFileURL(page).href)); else await bar.ev(`ui.send('tab', 'new'), 1`);
  const t = await poll(async () => (await b.targets()).find(t => t.url.includes(blank ? 'one.html' : 'newtab.html') && !known.has(t.id)), 60000, 30); if (!t) { console.log('BAD no page', n); bad++; continue; } known.add(t.id);
  // (asked over and over by calls that are not waited for: one that is lost does not cost half a minute)
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; ws.onerror = r; }); let k = 0, ok = false; ws.onmessage = m => { try { if (JSON.parse(m.data).result.result.value === 'yes') ok = true; } catch (e) {} };
  while (!ok && Date.now() - began < 120000) { ws.send(JSON.stringify({ id: ++k, method: 'Runtime.evaluate', params: { expression: `typeof S === 'undefined' ? 'no' : 'yes'` } })); for (let i = 0; i < 10 && !ok; i++) await sleep(25); }
  const ms = Date.now() - began; times.push(ms); if (ms > 4000) { bad++; console.log(`BAD tab ${n}, ${Math.round((began - start) / 1000)} s after the start: ${ok ? '' : 'never, '}${ms} ms`); if (!blank) console.log(fs.readFileSync(path.join(OUT, 'look.log'), 'utf8').split('\n').filter(l => /\[stuck\]/.test(l)).slice(-Math.ceil(ms / 3000)).filter((l, i, a) => i < 2 || i > a.length - 2).map(l => 'LOG ' + l.slice(0, 1100)).join('\n')); }
  ws.close(); if (blank) await probe('close&id=' + id); else { const a = await S('activeId'); await bar.ev(`ui.send('tab', 'close', ${a}), 1`); } await sleep(100);
}
for (const p of busy) p.kill(); times.sort((x, y) => x - y); console.log(`RESULT ${blank ? 'Electron alone' : process.env.OLD ? 'before' : 'now'}: ${bad} of ${n} took more than 4 s; half ${times[times.length >> 1]} ms, 95 of 100 ${times[Math.floor(times.length * .95)]} ms, longest ${times.at(-1)} ms`); await b.quit(); process.exit(0);
