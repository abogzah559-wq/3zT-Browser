// The browser is ended by force while it writes, over and over: no file of the profile is ever broken, and the history
// loses the last visit at most.
//   node tests/kill.mjs <3zT.exe, or Electron> [3zT source folder, with Electron]      ROUNDS (default 50)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { launch, sleep, profileDir } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { startSite } from './lib/site.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, app] = process.argv.slice(2), ROUNDS = +process.env.ROUNDS || 50, dir = path.join(profileDir(), 'kill');
const site = await startSite();
await makeProfile('heavy', { dir, tabs: 2, site: site.url, settings: { memorySaverMin: 0, dlAsk: false } });
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const visits = () => { const out = []; for (const l of read('history.ndjson').split('\n')) try { const x = JSON.parse(l); if (!x.again) out.push(x.url); } catch (e) {} return out; };
const force = br => { const all = br.tree().map(p => p.pid); if (process.platform === 'win32') spawnSync('taskkill', ['/f', ...all.flatMap(p => ['/pid', p])]); else for (const p of all) try { process.kill(p, 'SIGKILL'); } catch (e) {} };

let broken = [], lost = [], n = 0;
for (let i = 0; i < ROUNDS; i++) {
  const br = launch({ exe, app, port: 9455, profile: dir, args: process.platform === 'linux' ? ['--no-sandbox'] : [] }), bar = await br.toolbar();
  const asked = [], end = Date.now() + 1500 + (i * 137) % 1900;   // (another moment every time)
  while (Date.now() < end) { const u = `${site.url}/tab/${i}-${asked.length}`; asked.push(u); bar.ev(`ui.send('tab','go',{text:'${u}'}),1`).catch(() => {}); await sleep(420); }
  bar.close(); force(br); await sleep(300);
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.json'))) try { JSON.parse(read(f)); } catch (e) { broken.push(`${i}: ${f} ${e.message.slice(0, 60)}`); }
  const seen = new Set(visits()), open = asked.filter(u => site.hits.some(h => site.url + h.url === u)), gone = open.filter(u => !seen.has(u)); n += open.length;
  if (gone.length > 1 || (gone.length && gone[0] !== open.at(-1))) lost.push(`${i}: ${gone.length} of ${open.length}`);
}
ok(`${ROUNDS} forced ends: every file can still be read`, !broken.length, broken.slice(0, 5).join(', '));
ok(`${ROUNDS} forced ends, ${n} visits: the history lost the last one at most`, n > ROUNDS && !lost.length, lost.slice(0, 5).join(', '));
site.stop(); process.exit(report(`ended by force ${ROUNDS} times`));
