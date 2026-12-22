// The TikTok layout while the window changes size: nothing may jump or flicker (local page built like TikTok's feed).
//   node tests/social-layout.mjs <3zT.exe or Electron> [source folder]
//   SITE=https://www.tiktok.com/…  the same on a real page (what TikTok shows a visitor), only reported
// The window goes from 2560 to 560 wide and back in steps of 40, with the buttons shown and hidden, at three display
// scales. Counted at each step: how often the parts were placed or left (tzt-placed), marked again (data-tzt-part),
// or moved (--tzt-*). Allowed: one set of changes a step, none while nothing happens.
import http from 'node:http';
import { sleep, poll, launch, connect, freshProfile } from './lib/browser.mjs';
import { ok, report } from './lib/report.mjs';
import { TT_PAGE } from './lib/tiktok-page.mjs';

const [exe, app] = process.argv.slice(2), STEP = +process.env.STEP || 40, SITE = process.env.SITE || 'http://tt.localhost:8804/';
// a picture drawn on a canvas stands in for the video, so the page needs no file
const PAGE = TT_PAGE.replace('src="/clip.mp4"', '') + `<script>const c = document.createElement('canvas'); c.width = 360; c.height = 640; const x = c.getContext('2d'); setInterval(() => { x.fillStyle = 'hsl(' + Date.now() % 360 + ' 50% 50%)'; x.fillRect(0, 0, 360, 640); }, 100); v.srcObject = c.captureStream(10); v.play();
document.querySelector('[data-e2e="anchoring-player-column"]').style.width = '100%';</script>`;
const srv = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html; charset=utf-8'); r.end(PAGE); }).listen(8804, '127.0.0.1');
const WATCH = `(() => { const n = window.__n = { placed: 0, marks: 0, moves: 0, batches: 0, log: [] }, de = document.documentElement; let on = de.classList.contains('tzt-placed'), st = '';
  const vars = () => [...de.style].filter(k => k.startsWith('--tzt-')).map(k => k + de.style.getPropertyValue(k)).join(); st = vars();
  new MutationObserver(list => { let hit = false; for (const m of list) if (m.attributeName === 'data-tzt-part') { n.marks++; hit = true; }
    const now = de.classList.contains('tzt-placed'), v = vars(); if (now !== on) { on = now; n.placed++; hit = true; } if (v !== st) { st = v; n.moves++; hit = true; } if (hit) n.batches++; })
    .observe(document, { subtree: true, attributes: true, attributeFilter: ['data-tzt-part', 'class', 'style'] }); return 1; })()`;
const take = c => c.ev('(() => { const r = JSON.stringify(window.__n); Object.assign(window.__n, { placed: 0, marks: 0, moves: 0, batches: 0 }); return r; })()').then(JSON.parse);

for (const scale of (process.env.SCALES || '1,1.25,1.5').split(',')) {
  freshProfile({ 'settings.json': { memorySaverMin: 0 } });
  const br = launch({ exe, app, port: 9446, env: { TZT_E2E: '1' }, args: [`--force-device-scale-factor=${scale}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : []), SITE] });
  const c = await connect(await br.find(new URL(SITE).host)); ok(`scale ${scale}: the parts are placed to begin with`, await poll(() => c.ev(`document.documentElement.classList.contains('tzt-placed')`), 15000, 200));
  // (the page's own size, set through the protocol: the script sees the same resize events as from the window)
  const width = w => c.send('Emulation.setDeviceMetricsOverride', { width: w, height: 760, deviceScaleFactor: 0, mobile: false });
  await width(1456); await sleep(1500); await c.ev(WATCH);
  for (const shown of [false, true]) {
    if (shown) { await take(c); await c.ev(`document.getElementById('tzt-toggle') && document.getElementById('tzt-toggle').click(), 1`); await sleep(700); const n = await take(c); ok(`scale ${scale}: the eye button changes the layout once`, n.batches === 1, JSON.stringify(n)); }
    const steps = []; for (let w = 2560; w >= 560; w -= STEP) steps.push(w); const all = [...steps, ...[...steps].reverse()];
    await width(all[0]); await sleep(800); await take(c);
    let worst = { batches: 0 }, flips = 0, more = 0;
    for (const w of all) { await width(w); await sleep(450); const n = await take(c); flips += n.placed; if (n.batches > 1) more++; if (n.batches > worst.batches) worst = { w, ...n }; }
    ok(`scale ${scale}, buttons ${shown ? 'shown' : 'hidden'}: at most one set of changes a step`, !more, `${more} of ${all.length} steps had more; most: ${JSON.stringify(worst)}`);
    ok(`scale ${scale}, buttons ${shown ? 'shown' : 'hidden'}: placed and left at most once each way`, flips <= 2, `${flips} times`);
    await sleep(1000); await take(c); await sleep(10000); const rest = await take(c);
    ok(`scale ${scale}, buttons ${shown ? 'shown' : 'hidden'}: nothing changes while nothing happens`, rest.batches === 0, JSON.stringify(rest));
  }
  c.close(); await br.stop();
}
srv.close();
const code = report('tiktok layout'); process.exit(process.env.SITE ? 0 : code);
