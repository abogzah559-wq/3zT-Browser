// Does an extension's worker answer a page at every start? One profile, started again and again.
//   node tests/starts.mjs <exe> <app> [times]      TOOLS=1: the tools look into the worker as soon as it is there
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const L = f => import(pathToFileURL(path.join(process.env.REPO || path.resolve('.'), 'tests/lib', f)).href);
const { sleep, poll, profileDir, freshProfile, launch, connect } = await L('browser.mjs'), { maker } = await L('crx.mjs');
const [exe, app, times = 60] = process.argv.slice(2), dir = path.join(profileDir(), 'starts'), m = maker(), own = path.join(dir, 'webstore', m.id, '1.0_0'), TOOLS = process.env.TOOLS === '1', OPTS = JSON.parse(process.env.E2E_ARGS || '[]');
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>page</title>hello'); }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const site = `http://127.0.0.1:${srv.address().port}/page`;
const files = { 'bg.js': `self.born = Date.now(); chrome.runtime.onMessage.addListener((q, s, a) => { a('awake ' + self.born); });`,
  'c.js': `const ask = () => { document.documentElement.dataset.said = 'asked'; chrome.runtime.sendMessage('hi', a => { document.documentElement.dataset.said = a || String(chrome.runtime.lastError && chrome.runtime.lastError.message); }); }; ask(); addEventListener('again', ask);`,
  'manifest.json': JSON.stringify({ manifest_version: 3, name: 'Starts', version: '1.0', key: m.key.toString('base64'), host_permissions: ['<all_urls>'], background: { service_worker: 'bg.js' }, content_scripts: [{ matches: ['<all_urls>'], js: ['c.js'] }] }) };
fs.rmSync(dir, { recursive: true, force: true }); await freshProfile({ 'settings.json': { dlAsk: false, lang: 'en' } }, dir); fs.mkdirSync(own, { recursive: true }); for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(own, n), t);
let bad = 0; const took = [];
for (let i = 0; i < times; i++) {
  const b = launch({ exe, app, port: 9453, log: `starts-${i}.log`, args: [...OPTS, '--no-proxy-server'], profile: dir }), bar = await b.toolbar();
  const list = async () => (await b.targets()).filter(t => t.type === 'service_worker' && t.url.includes(m.id)); let tools = '';
  if (TOOLS) { const t = await poll(async () => (await list())[0], 5000, 10), w = t && await connect(t).catch(() => null); if (w) w.val('self.born', 60000).then(v => { tools = JSON.stringify(v); }); }
  const t0 = Date.now(); await bar.ev(`ui.send('tab','go',{ text: '${site}', newTab: true }), 1`); const p = await connect(await b.find(u => u.startsWith(site), 20));
  const said = () => p.ev('document.documentElement.dataset.said'), wait = ms => poll(async () => { const s = await said(); return s && s !== 'asked' && s; }, ms, 50); const first = await wait(6000);
  if (first && /^awake/.test(first)) took.push(Date.now() - t0);
  else { bad++; const l = (await list()).length; await p.ev(`dispatchEvent(new Event('again')), 1`); const second = await wait(5000); await sleep(40000); const late = await said(); await p.ev(`dispatchEvent(new Event('again')), 1`); console.log(`start ${i}: ${first || 'no answer'}; workers ${l}; asked again: ${second || 'no answer'}; after 40 s: ${late}; and asked again: ${await wait(5000) || 'no answer'}; workers ${(await list()).length}; tools ${tools || '-'}`); }
  await b.quit();
}
took.sort((x, y) => x - y); console.log(`RESULT no answer ${bad} of ${times}; answers after ${took[0]} / ${took[took.length >> 1]} / ${took.at(-1)} ms`); srv.close(); process.exit(0);
