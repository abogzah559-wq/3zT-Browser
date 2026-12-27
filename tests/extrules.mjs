// Extensions with rules for requests, in the real browser. 3zT's own blocker decides about requests, so theirs do nothing;
// the extension has to find all of them where it put them, and Chromium should not keep them for nothing.
//   node tests/extrules.mjs <3zT.exe | electron> [app folder] [the app folder of the release before]
// With a release before, the extension is used in that one first.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { sleep, poll, profileDir, freshProfile, launch, connect } from './lib/browser.mjs';
import { maker } from './lib/crx.mjs';
import { ok, report } from './lib/report.mjs';
import { why } from './lib/why.mjs'; let opened = 0; const netlog = () => path.join(profileDir(), 'net' + opened + '.json');

const [exe, app, before] = process.argv.slice(2), dir = path.join(profileDir(), 'extrules'), m = maker(), own = path.join(dir, 'webstore', m.id, '1.0_0'), seen = [];
const srv = http.createServer((q, r) => { seen.push(q.headers.host.split(':')[0] + q.url); r.setHeader('content-type', 'text/html'); r.setHeader('access-control-allow-origin', '*'); r.end(q.url === '/page' ? '<title>page</title>hello' : 'x'); });
srv.on('upgrade', (q, s) => { seen.push('ws ' + q.headers.host.split(':')[0] + q.url); s.on('error', () => {}).write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n'); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port, site = `http://one.test:${port}`;

/* the extension: two lists of 3,000 rules, one of them on; and rules it makes itself, with regular expressions and Arabic in them */
const rule = (id, more) => ({ id, priority: 1, action: { type: 'block' }, condition: { ...more } }), many = k => JSON.stringify([rule(1, { urlFilter: 'blockme' }), ...Array.from({ length: 2999 }, (_, i) => rule(i + 2, { urlFilter: `||${k}${i}.test^`, resourceTypes: ['script', 'image'] }))]);
const MADE = [rule(5, { regexFilter: '^https?://([a-z0-9-]+\\.)*ads[0-9]+\\.test/', resourceTypes: ['script'] }), { id: 7, action: { type: 'redirect', redirect: { regexSubstitution: 'https://one.test/\\1' } }, condition: { regexFilter: '^https://two\\.test/(\\d+)$', initiatorDomains: ['xn--mgbh0fb.test'], resourceTypes: ['main_frame'] } }];
const AGAIN = rule(21, { regexFilter: '^https?://again[0-9]\\.test/' });   // one its worker makes again first thing at every start
const NAMED = rule(9, { urlFilter: 'blockme-too', requestDomains: ['one.test'] });
const sorted = v => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v), J = v => JSON.stringify(sorted(v));
fs.rmSync(dir, { recursive: true, force: true }); await freshProfile({ 'settings.json': { dlAsk: false, lang: 'en' } }, dir); fs.mkdirSync(path.join(own, 'lists'), { recursive: true });
for (const [n, t] of Object.entries({ 'lists/a.json': many('a'), 'lists/b.json': many('b'), 'own.html': '<!doctype html><title>own</title>', 'bg.js': `const d = chrome.declarativeNetRequest, r = ${JSON.stringify(AGAIN)}, gone = () => d.updateDynamicRules({ removeRuleIds: [21] }); self.first = d.getDynamicRules(); self.again = gone().then(() => d.updateDynamicRules({ addRules: [r] })).then(() => 'taken', e => e.message).then(async x => { await gone(); return x; });`,
  'manifest.json': JSON.stringify({ manifest_version: 3, name: 'Rules', version: '1.0', key: m.key.toString('base64'), permissions: ['declarativeNetRequest'], host_permissions: ['<all_urls>'], background: { service_worker: 'bg.js' }, declarative_net_request: { rule_resources: [{ id: 'a', enabled: true, path: 'lists/a.json' }, { id: 'b', enabled: false, path: 'lists/b.json' }] } }) })) fs.writeFileSync(path.join(own, n), t);

const open = a => (opened++, launch({ exe, app: a, port: 9453, log: 'extrules.log', args: [...JSON.parse(process.env.E2E_ARGS || '[]'), '--no-proxy-server', '--host-resolver-rules=MAP one.test 127.0.0.1, MAP *.doubleclick.net 127.0.0.1', '--log-net-log=' + netlog()], profile: dir }));
// (Chromium loses a worker whose tools are opened while it is still starting, and nothing in the browser gets an answer from it then: at the first
// start on Windows 6 times of 6, and without the tools 0 times in 600 starts. So it has a moment to start)
const worker = async b => { const there = async () => (await b.targets()).find(t => t.type === 'service_worker' && t.url.includes(m.id)); await poll(there, 20000, 200); await sleep(2500); const w = await connect(await poll(there, 20000, 200)); await poll(() => w.ev('!!self.first'), 20000, 100); return w; };   // (its script has run)
const D = 'chrome.declarativeNetRequest', js = (w, text) => w.ev(`(async () => JSON.stringify(await (async d => { ${text} })(${D})))()`, true).then(t => (t === undefined ? t : JSON.parse(t)));
let b;
try {
  // (0.25.1 itself lost them now and then while it closed: its bar wrote an older copy of Chromium's settings over them. Then it is used once more)
  const written = () => { try { return !!JSON.parse(fs.readFileSync(path.join(dir, 'Preferences'), 'utf8')).extensions.settings[m.id].dnr_dynamic_ruleset; } catch (e) { return false; } }; let uses = 0, all = 0;
  while (before && !written() && uses++ < 5) {
    b = open(before); await (await b.toolbar()).close(); const w = await worker(b); await js(w, `await self.again; await d.updateDynamicRules({ removeRuleIds: [5, 7, 21], addRules: ${JSON.stringify([...MADE, AGAIN])} }); await d.updateEnabledRulesets({ enableRulesetIds: ['b'] });`); all = (await js(w, 'return d.getDynamicRules()')).length; w.close(); await b.quit(); await sleep(1000);
  }
  if (before) ok('used in the release before', all === 3 && written(), `${all} rules, kept after ${uses} use(s)`);
  b = open(app); let bar = await b.toolbar(), w = await worker(b); await sleep(2000);
  if (before) {
    const x = await js(w, 'return self.again'), l = await js(w, 'return d.getDynamicRules()'); ok('what it made there is still there', J(l) === J(MADE), J(l)); ok('  and one it makes again at that moment is taken', x === 'taken', x); await js(w, `await d.updateDynamicRules({ removeRuleIds: [5, 7] });`);
  }
  // (Electron turns none on by itself, also those that are on from the start as the manifest says)
  await js(w, `return d.updateEnabledRulesets({ enableRulesetIds: ['a'], disableRulesetIds: ['b'] })`); ok('it turns its lists on', J(await js(w, 'return d.getEnabledRulesets()')) === '["a"]'); await js(w, `return d.updateEnabledRulesets({ enableRulesetIds: ['b'], disableRulesetIds: ['a'] })`); ok('  and it can change that', J(await js(w, 'return d.getEnabledRulesets()')) === '["b"]');
  const lists = await js(w, `const l = chrome.runtime.getManifest().declarative_net_request.rule_resources; return [l.map(x => x.path), (await (await fetch(chrome.runtime.getURL(l[0].path))).json()).length]`); ok('  and finds its own lists where they were', J(lists) === '[["lists/a.json","lists/b.json"],3000]', J(lists));
  await js(w, `await d.updateDynamicRules({ addRules: ${JSON.stringify(MADE)} }); await d.updateSessionRules({ addRules: [${JSON.stringify(NAMED)}, { id: 11, priority: 3, action: { type: 'modifyHeaders', requestHeaders: [{ header: 'x', operation: 'set', value: 'ق' }] }, condition: { urlFilter: 'y' } }] })`);
  const now = await js(w, `return [await d.getDynamicRules(), await d.getDynamicRules({ ruleIds: [7] }), await d.getSessionRules({ ruleIds: [9] }), await new Promise(r => d.getSessionRules(r)), await new Promise(r => d.updateDynamicRules({ removeRuleIds: [5] }, () => d.getDynamicRules(r)))]`);
  const want = [MADE, [MADE[1]], [NAMED], [NAMED, { id: 11, priority: 3, action: { type: 'modifyHeaders', requestHeaders: [{ header: 'x', operation: 'set', value: 'ق' }] }, condition: { urlFilter: 'y' } }], [MADE[1]]];
  ok('the rules it makes itself are given back as it made them', J(now) === J(want), J(now).slice(0, 300)); ok('  in the order of their names, as Chromium does', JSON.stringify(now[0][0]) === J(MADE[0]), JSON.stringify(now[0][0]));
  const wrong = await js(w, `const say = async f => { try { await f(); return 'taken'; } catch (e) { return 'refused'; } }; return [await say(() => d.updateDynamicRules({ addRules: [${JSON.stringify(MADE[1])}] })), await say(() => d.updateDynamicRules({ addRules: [{ id: 1 }] })), await say(() => d.updateDynamicRules({ addRules: [${JSON.stringify({ ...MADE[0], id: 0 })}] })), (await d.getDynamicRules()).length]`); ok('  one that is there already, or is none, is refused', J(wrong) === '["refused","refused","refused",1]', J(wrong));
  // what Chromium keeps of them
  const index = path.join(own, '_metadata', 'generated_indexed_rulesets'), size = fs.existsSync(index) ? fs.readdirSync(index).map(f => fs.statSync(path.join(index, f)).size) : [0]; ok('Chromium has none of the 6,000 rules', Math.max(...size) < 5000, size.join());
  const made = JSON.parse(fs.readFileSync(path.join(dir, 'DNR Extension Rules', m.id, 'rules.json'), 'utf8')); ok('  nor a regular expression', made.length === 1 && !made.some(r => r.condition.regexFilter), J(made).slice(0, 200));
  // and requests go as before
  await bar.ev(`ui.send('tab', 'go', { text: '${site}/page', newTab: true }), 1`); const p = await connect(await b.find(u => /one\.test/.test(u), 20)); const said = []; p.on(d => { if (d.method === 'Log.entryAdded') said.push(d.params.entry.text); }); await sleep(1500); await p.send('Log.enable');
  const went = await p.ev(`(async () => { const f = u => fetch(u).then(() => 'yes', () => 'no'), ws = u => new Promise(r => { const s = new WebSocket(u); s.onopen = () => r('yes'); s.onerror = () => r('no'); });
    return [await f('/blockme'), await ws('ws://one.test:${port}/blockme-too'), await f('http://ad.doubleclick.net:${port}/x'), await ws('ws://ad.doubleclick.net:${port}/x')].join(); })()`, true);
  ok("3zT's own blocker decides about requests, those of web sockets too", went === 'yes,yes,no,no' && !seen.some(x => x.includes('doubleclick')), `${went} | ${seen.join(' ')}`); if (process.env.SHOW || !/^yes,yes/.test(went)) { await sleep(1500); console.log('WHY ' + why(netlog(), '/blockme-too').slice(0, 7000)); console.log('SAID ' + JSON.stringify(said)); console.log('OURS ' + fs.readFileSync(new URL('./out/extrules.log', import.meta.url), 'utf8').split('\n').filter(l => /\[ws\]/.test(l)).slice(-12).join(' ; ').slice(0, 3000)); } p.close(); w.close();
  // the next start
  await b.quit(); await sleep(1000); b = open(app); await (await b.toolbar()).close(); w = await worker(b); await sleep(1000); const next = await js(w, 'return [await self.first, await d.getSessionRules(), await d.getEnabledRulesets()]'); ok('at the next start the lasting ones are there, those of a session are not', J(next) === J([[MADE[1]], [], ['b']]), J(next).slice(0, 300)); w.close();
} catch (e) { ok('the test went to its end', false, e.stack); }
await b.quit(); srv.close(); process.exit(report('extension rules'));
