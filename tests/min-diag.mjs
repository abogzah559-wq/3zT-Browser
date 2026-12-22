// what happens to a page that was opened just before its window is minimised, once the window is back
import http from 'node:http';
import fs from 'node:fs';
const { launch, connect, sleep, freshProfile, profileDir } = await import('./lib/browser.mjs');
const [exe, app] = process.argv.slice(2), dir = profileDir();
const srv = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<!doctype html><title>t</title><style>body{background:#fafafa}</style><script>window.log=[]; const n=w=>log.push(Math.round(performance.now())+" "+w+" "+document.visibilityState); n("start"); document.addEventListener("visibilitychange",()=>n("change"))</script>' + '<p>words here</p>'.repeat(30)); });
await new Promise(d => srv.listen(0, '127.0.0.1', d)); const u = `http://127.0.0.1:${srv.address().port}/`;
await freshProfile({ 'settings.json': { lang: 'en' } });
const b = launch({ exe, app, profile: dir, port: 9457, args: ['--no-proxy-server', '--enable-logging'] });
await b.firstPage(); await sleep(6000);
const win = async cmd => { const tb = await b.toolbar(); await tb.ev(`ui.send('win', '${cmd}'), 1`); tb.close(); };
const state = async (n, what) => { const c = await connect(await b.find(u + n)); console.log(what, await c.ev(`log.join(' | ') + ' NOW ' + Math.round(performance.now()) + ' ' + document.visibilityState + ' paints ' + performance.getEntriesByType('paint').length`)); c.close(); };
let k = 0;
for (const [what, before, back] of [['min at once, second start', 0, 'open'], ['min at once, restore()', 0, 'restore'], ['min after 3 s, second start', 3000, 'open'], ['min after 3 s, restore()', 3000, 'restore']]) for (let i = 0; i < 2; i++) {
  const n = `p${++k}`; fs.writeFileSync(dir + '/diag.cmd', ''); await b.go(u + n); await sleep(before); await win('min'); await sleep(4000); await state(n, `${what}: while minimised:`);
  if (back === 'open') b.open(''); else fs.writeFileSync(dir + '/diag.cmd', 'restore');
  await sleep(5000); await state(n, `${what}: back:`);
  fs.writeFileSync(dir + '/diag.cmd', 'toggle'); await sleep(2000); await state(n, `${what}: view hidden and shown:`);
  fs.writeFileSync(dir + '/diag.cmd', 'again'); await sleep(3000); await state(n, `${what}: minimised and restored again:`);
}
console.log(fs.readFileSync(dir + '/diag.log', 'utf8'));
await b.stop(); srv.close(); process.exit(0);
