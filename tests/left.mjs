// For one run: what the main process holds after four times thirty tabs, second by second, and what the clean-up gives back.
// The JavaScript in use says whether V8 has cleaned up by itself already
import path from 'node:path';
import { usage, launch, sleep, poll, profileDir } from './lib/browser.mjs'; import { makeProfile } from './lib/profiles.mjs'; import { startSite } from './lib/site.mjs'; import { sidesOf, probe } from './lib/sides.mjs';
const lin = process.platform === 'linux' ? ['--no-sandbox'] : []; const dir = path.join(profileDir(), 'litter'), [side] = sidesOf(['.']), site = await startSite(), N = +process.env.N || 5; await makeProfile('clean', { dir, settings: { memorySaverMin: 0, lang: 'en' } });
const br = launch({ ...side.probe, args: [...side.probe.args, '--js-flags=--expose-gc'], port: 9456, profile: dir }), bar = await br.toolbar(); await probe('idle&s=-1000000'); await sleep(20000);
const live = (await probe('listeners')).heap, mains = (await probe('read')).processes.filter(p => p.type === 'Browser').map(p => p.pid), now = async () => { const p = usage(mains).priv, r = await probe('read'), m = v => (v / 1048576).toFixed(1); return `${p}/${m(r.heap)}/${m(r.room)}/${m(r.young)}`; };
console.log(`RESULT live ${live}; private/JavaScript at first ${await now()}`);
for (let n = 0; n < N; n++) {
  for (let r = 0; r < 4; r++) { for (let i = 0; i < 30; i++) { await bar.ev(`ui.send('tab', 'go', { text: '${site.url}/${i % 10 === 4 ? 'news' : 'p' + i % 10}?${r}${i}', newTab: true }), 1`); await sleep(+process.env.STEP || 800); } await bar.ev(`S.tabs.slice(1).forEach(t => ui.send('tab', 'close', t.id)), 1`); await poll(() => bar.ev('S.tabs.length === 1'), 8000, 100); }
  const a = []; for (let i = 0; i < 7; i++) { a.push(await now()); await sleep(5000); }
  if (n % 3 === 2) { for (let i = 0; i < 6; i++) { await sleep(5000); a.push(await now()); } console.log(`RESULT ${n} left alone: ${a.join(' ')}`); continue; }
  await probe('idle&s=20'); await sleep(30000); console.log(`RESULT ${n}: ${a.join(' ')} -> clean-up ${await now()}`); await probe('idle&s=-1000000');
}
await br.quit(); site.stop(); process.exit(0);
