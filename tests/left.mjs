// For one run: new tabs opened one after the other on a busy computer, while the engine is told every EVERY ms that memory is short.
// Has each of them the look that was chosen? (EVERY=0: it is not told)
import { spawn } from 'node:child_process'; import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { OUT, sleep, poll, freshProfile, launch, connect } from './lib/browser.mjs'; import { sidesOf } from './lib/sides.mjs';
const [side] = sidesOf([process.argv[3]]), every = +process.env.EVERY || 0, N = +process.env.N || 300;
freshProfile({ 'settings.json': { restoreTabs: false, lang: 'en' } }); const b = launch({ ...side.plain, port: 9478, log: 'look.log' }); const bar = await connect(await b.find('ui/toolbar.html')); await sleep(4000);
const S = k => bar.ev(`JSON.stringify(S.${k})`).then(JSON.parse), c = await connect(await b.find('newtab.html')); await c.ev(`S.clock = 123, S.mine = [{ title: 'my own', url: 'http://a.example/mine' }], apply(), S.clock`);
const busy = Array.from({ length: 2 * os.cpus().length }, () => spawn(process.execPath, ['-e', 'for (;;);'], { stdio: 'ignore' })); for (const p of busy) try { os.setPriority(p.pid, 19); } catch (e) {}
const known = new Set((await b.targets()).map(t => t.id)); let bad = 0, n = 0, last = 0, told = 0; const what = []; await sleep(1000); const sig = await connect(await b.find('ui/toolbar.html'));
let on = true; const loop = (async () => { while (on && every) { await sig.send('Memory.simulatePressureNotification', { level: 'moderate' }).catch(() => {}); told++; last = Date.now(); await sleep(every); } })();
for (; n < N; n++) { const began = Date.now(); await bar.ev(`ui.send('tab', 'new'), 1`); const t = await poll(async () => (await b.targets()).find(t => t.url.includes('newtab.html') && !known.has(t.id)), 10000, 30); if (!t) { bad++; what.push([n, 'no page']); continue; } known.add(t.id); const p = await connect(t);
  const seen = Date.now(), r = await poll(() => p.ev(`document.readyState === 'complete' && S.clock + '/' + S.mine.length`).catch(() => null), 8000, 30);
  if (r !== '123/1') { bad++; what.push([n, r, 'ms to the page ' + (seen - began) + ', to the answer ' + (Date.now() - began), 'told ' + (began - last) + ' ms before it was wanted', await p.ev(`JSON.stringify([document.readyState, (localStorage.getItem('ntp') || 'NOTHING').slice(0, 80), localStorage.length, !!(window.tzt && tzt.first)])`).catch(e => e.message)]); console.log(JSON.stringify(what.at(-1))); }
  p.close(); const id = await S('activeId'); await bar.ev(`ui.send('tab', 'close', ${id}), 1`); await sleep(100); }
on = false; await loop; for (const p of busy) p.kill(); console.log(`told every ${every} ms, ${told} times: ${bad} of ${n} had not the look`); fs.writeFileSync(path.join(OUT, 'left-look.json'), JSON.stringify({ every, told, bad, n, what }, null, 1)); c.close(); await b.quit(); process.exit(0);
