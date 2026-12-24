// How much 3zT uses in everyday situations (Windows, GitHub machine: no graphics card, so GPU/VRAM are not measured).
//
//   node tests/resources.mjs <3zT.exe, or Electron, or chrome.exe> [3zT source folder, with Electron]
//
// For each situation: total of all its processes - working set, private memory, process count, and CPU
// (percent of ONE core, averaged over 20 s). Also a leak check: memory after opening and closing many tabs.
// RESOURCES_AWAKE=1 keeps every tab awake (the memory saver off). Writes tests/out/resources.md and .json.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { OUT, sleep, launch, connect, freshProfile, profileDir, cpuBetween } from './lib/browser.mjs';
import { table } from './lib/report.mjs';
import { playVideo, startSite } from './lib/site.mjs';

const [exe, app] = process.argv.slice(2), other = /(chrome|brave)\.exe$/i.test(exe || '');
const SITES = ['https://en.wikipedia.org/wiki/Web_browser', 'https://github.com/electron/electron', 'https://stackoverflow.com/questions',
  'https://www.bbc.com/news', 'https://developer.mozilla.org/en-US/', 'https://www.reddit.com/r/programming/', 'https://news.ycombinator.com/',
  'https://www.cnn.com/', 'https://www.amazon.com/', 'https://www.nytimes.com/'];

let br;
async function measure(label, settle = 15000) {
  await sleep(settle);
  const a = br.usage(); const t = Date.now();
  await sleep(20000);
  const b = br.usage();
  const cpu = Math.round((cpuBetween(a, b) / (Date.now() - t)) * 1000) / 10;   // (new or ended processes are left out)
  const r = { label, processes: b.n, ws: b.ws, priv: b.priv, cpu };
  console.log(JSON.stringify(r));
  return r;
}

async function ev(t, expr) { const c = await connect(t); const v = await c.ev(expr); c.close(); return v; }
/* what the test asks of the browser: 3zT through its toolbar, another browser through its DevTools address */
let firstBar = null, firstTab = null;
const send = js => ev(firstBar, js);
const chrome = async (method, params) => { const c = await connect(await (await fetch(`http://127.0.0.1:${br.port}/json/version`)).json()); const r = await c.send(method, params); c.close(); return r.result; };
const navigate = async url => { const c = await connect(firstTab); await c.send('Page.navigate', { url }); c.close(); };
const DO = other ? {
  ready: async () => { firstTab = await br.firstPage(); await chrome('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: br.mark }); },
  go: (url, newTab) => (newTab ? chrome('Target.createTarget', { url }) : navigate(url)),
  secondWindow: () => chrome('Target.createTarget', { url: 'about:blank', newWindow: true }),
  closeOthers: async () => { for (const t of await br.targets()) if (t.type === 'page' && t.id !== firstTab.id) await chrome('Target.closeTarget', { targetId: t.id }); }
} : {
  ready: async () => { firstBar = await br.find('ui/toolbar.html'); },
  go: (url, newTab) => send(`ui.send('tab','go',${JSON.stringify({ text: url, newTab: !!newTab })}),1`),
  secondWindow: () => send(`ui.send('tab','newWindow'),1`),
  closeOthers: async () => {
    for (const x of (await br.targets()).filter(x => x.url.includes('ui/toolbar.html') && x.id !== firstBar.id)) await ev(x, `ui.send('win','close'),1`);
    await send(`(() => { for (const t of S.tabs.slice(1)) ui.send('tab','close',t.id); return 1; })()`);
  }
};

async function main() {
  const rows = [];
  // a fresh profile, tabs not restored
  if (other) profileDir();
  else freshProfile({ 'settings.json': { restoreTabs: false, dlAsk: false, ...(process.env.RESOURCES_AWAKE ? { memorySaverMin: 0 } : {}) } });
  br = launch({ exe, app, other, port: 9444, args: process.platform === 'linux' ? ['--no-sandbox'] : [] });
  await DO.ready();
  const startMs = Date.now() - br.started;
  rows.push(Object.assign(await measure('Just started (new tab page)'), { note: `toolbar ready after ${startMs} ms` }));
  await DO.go(SITES[0]);
  rows.push(await measure('1 website'));
  for (const s of SITES.slice(1, 5)) { await DO.go(s, true); await sleep(1500); }
  rows.push(await measure('5 websites'));
  for (const s of SITES.slice(5)) { await DO.go(s, true); await sleep(1500); }
  rows.push(await measure('10 websites'));
  // a video playing (in one more tab)
  const site = await startSite(); await DO.go(site.url + '/video.mp4', true);
  await sleep(4000);
  const video = await playVideo(br, site.url + '/video.mp4'), was = await video.drawn(), row = await measure('10 websites + a playing video', 5000), drawn = await video.drawn() - was; video.close();
  if (drawn < 24 * 25 * 0.8) throw new Error(`the video stood still: ${drawn} pictures in 25 s`);
  rows.push(Object.assign(row, { note: `video 640x360 H.264, ${drawn} pictures` }));
  // a second window
  await DO.secondWindow(); await sleep(2000);
  rows.push(await measure('+ a second window'));
  // a download running (100 MB from a local server, saved to the temp folder)
  const big = Buffer.alloc(1024 * 1024, 1);
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="big.bin"', 'Content-Length': 100 * big.length }); let i = 0; const w = () => { while (i < 100) { i++; if (!r.write(big)) return r.once('drain', w); } r.end(); }; w(); }).listen(8794, '127.0.0.1');
  await DO.go('http://127.0.0.1:8794/big.bin', true);
  rows.push(Object.assign(await measure('+ a 100 MB download', 1000), { note: 'local server, finishes during the measurement' }));
  srv.close(); site.stop();
  // leak check: close everything but one tab, open and close 40 tabs, compare
  // back to one tab in one window
  await DO.closeOthers();
  const before = await measure('Back to 1 tab, 1 window (before the leak check)', 20000);
  rows.push(before);
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < 10; i++) { await DO.go(`https://example.com/?n=${k * 10 + i}`, true); await sleep(700); }
    await sleep(3000);
    await DO.closeOthers();
    await sleep(2000);
  }
  const after = await measure('After opening and closing 40 tabs', 20000);
  rows.push(Object.assign(after, { note: `private memory ${after.priv - before.priv >= 0 ? '+' : ''}${after.priv - before.priv} MB vs before` }));
  await br.stop();

  let md = '| Situation | Processes | Memory (working set) | Memory (private) | CPU (% of one core) | Note |\n|---|---|---|---|---|---|\n';
  for (const r of rows) md += `| ${r.label} | ${r.processes} | ${r.ws} MB | ${r.priv} MB | ${r.cpu}% | ${r.note || ''} |\n`;
  fs.writeFileSync(path.join(OUT, 'resources.md'), md);
  fs.writeFileSync(path.join(OUT, 'resources.json'), JSON.stringify(rows, null, 1));
  table('resources', md);
}
main().catch(async e => { console.error(e); if (br) await br.stop(); process.exit(1); });
