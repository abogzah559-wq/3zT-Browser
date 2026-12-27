// The worker of an extension after the release before: does it answer? Asked by a page, by the tools, and by the tools again.
//   node tests/worker-after-update.mjs <exe> <app> <before> [times]
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const R = path.resolve('.'), L = f => import(pathToFileURL(path.join(R, 'tests/lib', f)).href);
const { sleep, poll, profileDir, freshProfile, launch, connect } = await L('browser.mjs'), { maker } = await L('crx.mjs');
const [exe, app, before, times = 10] = process.argv.slice(2), dir = path.join(profileDir(), 'stuck'), m = maker(), own = path.join(dir, 'webstore', m.id, '1.0_0');
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>page</title>hello'); }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const site = `http://127.0.0.1:${srv.address().port}/page`;
const rule = (id, more) => ({ id, priority: 1, action: { type: 'block' }, condition: { ...more } }), many = k => JSON.stringify(Array.from({ length: 3000 }, (_, i) => rule(i + 1, { urlFilter: `||${k}${i}.test^`, resourceTypes: ['script'] })));
const PLAIN = !!process.env.PLAIN, files = { 'lists/a.json': many('a'), 'lists/b.json': many('b'), 'bg.js': `self.first = ${PLAIN ? '1' : 'chrome.declarativeNetRequest.getDynamicRules()'}; self.born = Date.now(); chrome.runtime.onMessage.addListener((q, s, a) => { a('awake ' + self.born); });`,
  'c.js': `const ask = () => { document.documentElement.dataset.said = 'asked'; chrome.runtime.sendMessage('hi', a => { document.documentElement.dataset.said = a || String(chrome.runtime.lastError && chrome.runtime.lastError.message); }); }; ask(); addEventListener('again', ask);`,
  'manifest.json': JSON.stringify({ manifest_version: 3, name: 'Rules', version: '1.0', key: m.key.toString('base64'), permissions: PLAIN ? [] : ['declarativeNetRequest'], host_permissions: ['<all_urls>'], background: { service_worker: 'bg.js' }, content_scripts: [{ matches: ['<all_urls>'], js: ['c.js'] }], ...(PLAIN ? {} : { declarative_net_request: { rule_resources: [{ id: 'a', enabled: true, path: 'lists/a.json' }, { id: 'b', enabled: false, path: 'lists/b.json' }] } }) }) };
const open = a => launch({ exe, app: a, port: 9453, log: 'stuck.log', args: [...JSON.parse(process.env.E2E_ARGS || '[]'), '--no-proxy-server'], profile: dir });
const quick = (w, e, ms = 3000) => w.val(e, ms).then(v => (v && v.evalError ? 'NO: ' + v.evalError : v));
let bad = 0;
for (let i = 0; i < times; i++) {
  fs.rmSync(dir, { recursive: true, force: true }); await freshProfile({ 'settings.json': { dlAsk: false, lang: 'en' } }, dir); fs.mkdirSync(path.join(own, 'lists'), { recursive: true }); for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(own, n), t);
  let b = open(before); await (await b.toolbar()).close(); const old = await connect(await poll(async () => (await b.targets()).find(t => t.type === 'service_worker' && t.url.includes(m.id)), 20000, 200)); await quick(old, 'self.born'); await b.quit(); await sleep(+process.env.GAP || 0);
  b = open(app); const bar = await b.toolbar(), t0 = Date.now(), seen = []; const list = async () => (await b.targets()).filter(t => t.type === 'service_worker' && t.url.includes(m.id));
  const t = await poll(async () => (await list())[0], 20000, 50); let w = t && await connect(t).catch(e => null); const first = w ? await quick(w, '!!self.first') : 'no connection', at = Date.now() - t0;
  await bar.ev(`ui.send('tab','go',{ text: '${site}', newTab: true }), 1`); const p = await connect(await b.find(u => u.startsWith(site), 20)); const said = await poll(async () => { const s = await p.ev('document.documentElement.dataset.said'); return s && s !== 'asked' && s; }, 6000, 100) || await p.ev('document.documentElement.dataset.said');
  const l2 = await list(); let again = '-'; if (first !== true || !/^awake/.test(said)) { bad++; const w2 = l2[0] && await connect(l2[0]).catch(() => null); again = w2 ? await quick(w2, '!!self.first') : 'none'; await p.ev(`dispatchEvent(new Event('again')), 1`); await sleep(3000); again += ' | page again: ' + await p.ev('document.documentElement.dataset.said'); await sleep(35000); await p.ev(`dispatchEvent(new Event('again')), 1`); await sleep(3000); again += ' | after 35 s: ' + await p.ev('document.documentElement.dataset.said'); }
  console.log(i, 'tools:', first, `(${at} ms)`, 'page:', said, t && t.id === (l2[0] || {}).id ? 'same target' : `target ${t && t.id.slice(0, 6)} -> ${l2.map(x => x.id.slice(0, 6))}`, again === '-' ? '' : 'AGAIN ' + again);
  await b.quit();
}
console.log('stuck', bad, 'of', times); srv.close(); process.exit(0);
