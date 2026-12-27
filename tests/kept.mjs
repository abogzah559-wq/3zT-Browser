// for one run: is what an extension turned on still on at the next start, and who writes the file it is in
import fs from 'node:fs'; import path from 'node:path';
import { sleep, poll, freshProfile, launch, connect } from './lib/browser.mjs';
import { maker } from './lib/crx.mjs';
const [exe, app, times = '10', wait = '1500'] = process.argv.slice(2), m = maker(), dir = path.resolve(process.env.PROF || 'prof-dnr'), own = path.join(dir, 'webstore', m.id, '1.0_0');
const list = JSON.stringify([{ id: 1, priority: 1, action: { type: 'block' }, condition: { urlFilter: 'blockme' } }]);
const make = async () => { fs.rmSync(dir, { recursive: true, force: true }); await freshProfile({ 'settings.json': { dlAsk: false, lang: 'en' } }, dir); fs.mkdirSync(path.join(own, 'lists'), { recursive: true }); for (const [n, t] of Object.entries({ 'lists/a.json': list, 'lists/b.json': list, 'bg.js': 'self.first = 1;', 'manifest.json': JSON.stringify({ manifest_version: 3, name: 'Rules', version: '1.0', key: m.key.toString('base64'), permissions: ['declarativeNetRequest'], host_permissions: ['<all_urls>'], background: { service_worker: 'bg.js' }, declarative_net_request: { rule_resources: [{ id: 'a', enabled: true, path: 'lists/a.json' }, { id: 'b', enabled: false, path: 'lists/b.json' }] } }) })) fs.writeFileSync(path.join(own, n), t); };
const open = () => launch({ exe, app, port: 9457, log: 'dnr.log', args: [...JSON.parse(process.env.E2E_ARGS || '[]'), '--no-proxy-server'], profile: dir });
const worker = async b => { const there = async () => (await b.targets()).find(t => t.type === 'service_worker' && t.url.includes(m.id)); await poll(there, 20000, 200); await sleep(2500); const w = await connect(await poll(there, 20000, 200)); await poll(() => w.ev('!!self.first'), 20000, 100); return w; };
const js = (w, t) => w.ev(`(async () => JSON.stringify(await (async d => { ${t} })(chrome.declarativeNetRequest)))()`, true).then(t => JSON.parse(t));
const file = () => { try { return fs.readFileSync(path.join(dir, 'Preferences'), 'utf8').replaceAll(m.id, 'ID'); } catch (e) { return e.code; } };
let on = 'a', bad = 0;
const FRESH = process.env.FRESH === '1'; await make();
let b = open(); await (await b.toolbar()).close(); let w = await worker(b);
for (let i = 0; i < +times; i++) {
  if (FRESH && i) { w.close(); await b.quit(); await sleep(1000); await make(); on = 'a'; b = open(); await (await b.toolbar()).close(); w = await worker(b); }
  const writes = [], look = setInterval(() => { const x = file(); if (x !== writes.at(-1)) writes.push(x); }, 20); on = on === 'a' ? 'b' : 'a'; const off = on === 'a' ? 'b' : 'a';
  await js(w, `await d.updateEnabledRulesets({ enableRulesetIds: ['${on}'], disableRulesetIds: ['${off}'] }); return 1`); await sleep(+wait); w.close();
  const t = Date.now(), nice = await b.quit(); const took = Date.now() - t; await sleep(1000); clearInterval(look);
  b = open(); await (await b.toolbar()).close(); w = await worker(b); const now = await js(w, 'return d.getEnabledRulesets()'), good = now.join() === on; if (!good) bad++;
  let later = ''; if (!good) { await sleep(5000); later = ' later ' + (await js(w, 'return d.getEnabledRulesets()')).join(); }
  console.log(good ? 'good' : 'LOST', `wanted ${on} got ${now}${later} | quit ${nice} ${took} ms ${good && i ? '' : ' | file ' + writes.join('\n      then ')}`);
}
w.close(); await b.quit(); console.log(`lost ${bad} of ${times}`); process.exit(0);
