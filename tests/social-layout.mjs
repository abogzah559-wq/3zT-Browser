// The TikTok layout while the window changes size: nothing may jump or flicker (local page built like TikTok's feed).
//   node tests/social-layout.mjs <3zT.exe or Electron> [source folder]
//   SITE=https://www.tiktok.com/…  the same on a real page (what TikTok shows a visitor), only reported, with pictures
// The window goes from 2560 to 560 wide and back in steps of 40, with the buttons shown and hidden, at three display
// scales. Counted at each step: how often the parts were placed or left (tzt-placed), marked again (data-tzt-part),
// or moved (--tzt-*). Allowed: one set of changes a step, none while nothing happens. Then again on a page that does
// what TikTok's does: its layout follows the window later and slides there, its parts are made anew at every size, a
// class changes all the time, and in a narrower window its parts sit in a box that catches what is fixed (a transform).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { OUT, sleep, poll, launch, connect, freshProfile } from './lib/browser.mjs';
import { ok, report } from './lib/report.mjs';
import { TT_PAGE } from './lib/tiktok-page.mjs';

const [exe, app] = process.argv.slice(2), STEP = +process.env.STEP || 40, SITE = process.env.SITE || 'http://tt.localhost:8804/';
// a picture drawn on a canvas stands in for the video, so the page needs no file
// (and in its own place the caption is narrow, so it is higher there than in ours)
const PAGE = TT_PAGE.replace('src="/clip.mp4"', '').replace('a caption', 'a caption that takes several lines in the narrow place TikTok has for it') + `<style>[data-e2e="anchoring-description-layer"]{max-width:150px}[data-e2e="anchoring-player-column"], video, canvas{height:100vh!important}</style><script>const c = document.createElement('canvas'); c.width = 360; c.height = 640; const x = c.getContext('2d'); setInterval(() => { x.fillStyle = 'hsl(' + Date.now() % 360 + ' 50% 50%)'; x.fillRect(0, 0, 360, 640); }, 100); v.srcObject = c.captureStream(10); v.play();
document.querySelector('[data-e2e="anchoring-player-column"]').style.width = '100%';</script>`;
const RESTLESS = `<style>[data-e2e="anchoring-player-column"]{transition:width .12s}[data-e2e="anchoring-description-layer"]{transition:all .2s}</style><script>{
  const col = document.querySelector('[data-e2e="anchoring-player-column"]'), host = document.querySelector('[data-e2e="anchoring-chrome-host"]'), parts = host.innerHTML; let t = 0;
  const fit = () => { col.style.width = innerWidth - (innerWidth > 1400 ? 240 : 72) + 'px'; host.innerHTML = parts; host.style.transform = innerWidth < 1100 ? 'translateX(0)' : ''; };
  addEventListener('resize', () => { clearTimeout(t); t = setTimeout(fit, 100); }); fit(); setInterval(() => col.classList.toggle('playing'), 200); }</script>`;
// a side menu: only icons in a small window, and with its own button in a large one
const MENU = `<div id="menu" style="position:fixed;left:0;top:0;height:100%;background:#222;z-index:9"><div class="css-1-DivToggleTrigger" style="width:20px;height:20px;background:#fff"></div></div><script>{
  const m = document.getElementById('menu'); let small = false; const fit = () => { m.style.width = innerWidth > 1300 && !small ? '240px' : '72px'; }; addEventListener('resize', fit); fit(); m.firstChild.onclick = () => { small = !small; fit(); }; }</script>`;
const srv = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html; charset=utf-8'); r.end(PAGE + (q.url.includes('restless') ? RESTLESS : q.url.includes('menu') ? MENU : '')); }).listen(8804, '127.0.0.1');
const WATCH = `(() => { const n = window.__n = { placed: 0, marks: 0, moves: 0, batches: 0, log: [] }, de = document.documentElement; let on = de.classList.contains('tzt-placed'), st = ''; addEventListener('resize', () => { window.__t0 = performance.now(); }, true);
  const vars = () => [...de.style].filter(k => k.startsWith('--tzt-')).map(k => k + de.style.getPropertyValue(k)).join(); st = vars();
  new MutationObserver(list => { let hit = false; for (const m of list) if (m.attributeName === 'data-tzt-part') { n.marks++; hit = true; }
    const now = de.classList.contains('tzt-placed'), v = vars(); if (now !== on) { on = now; n.placed++; hit = true; } if (v !== st) { n.log.push([Math.round(performance.now() - (window.__t0 || 0)), st, v]); st = v; n.moves++; hit = true; } if (hit) n.batches++; })
    .observe(document, { subtree: true, attributes: true, attributeFilter: ['data-tzt-part', 'class', 'style'] }); return 1; })()`;
// (a real page) how long after the window's change its own video and bar still move
const LATE = `(() => { let t0 = 0, last = ''; window.__late = []; addEventListener('resize', () => { t0 = performance.now(); __late.push(0); });
  const f = () => { const s = [...document.querySelectorAll('[data-e2e="anchoring-playback-chrome"], video')].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.width, r.bottom].map(Math.round); }).join(); if (s !== last) { last = s; if (__late.length) __late[__late.length - 1] = Math.round(performance.now() - t0); } requestAnimationFrame(f); }; f(); return 1; })()`;
const take = c => c.ev('(() => { const r = JSON.stringify(window.__n); Object.assign(window.__n, { placed: 0, marks: 0, moves: 0, batches: 0, log: [] }); return r; })()').then(JSON.parse);

for (const scale of (process.env.SCALES || '1,1.25,1.5').split(',')) for (const restless of process.env.SITE ? [false] : [false, true]) {
  const name = `scale ${scale}${restless ? ', a page that does not sit still' : ''}`, url = SITE + (restless ? '?restless' : '');
  freshProfile({ 'settings.json': { memorySaverMin: 0 } });
  const br = launch({ exe, app, port: 9446, env: { TZT_E2E: '1' }, args: [`--force-device-scale-factor=${scale}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : []), url] });
  const c = await connect(await br.find(new URL(SITE).host));
  // (the page's own size, set through the protocol: the script sees the same resize events as from the window)
  const width = w => c.send('Emulation.setDeviceMetricsOverride', { width: w, height: 760, deviceScaleFactor: 0, mobile: false });
  await width(1456); ok(`${name}: the parts are placed to begin with`, await poll(() => c.ev(`document.documentElement.classList.contains('tzt-placed')`), 15000, 200));
  await sleep(1500); await c.ev(WATCH); if (process.env.SITE) await c.ev(LATE);
  for (const shown of [false, true]) {
    if (shown) { await take(c); await c.ev(`document.getElementById('tzt-toggle') && document.getElementById('tzt-toggle').click(), 1`); await sleep(700); const n = await take(c); ok(`${name}: the eye button changes the layout once`, n.batches === 1, JSON.stringify(n)); }
    const steps = []; for (let w = 2560; w >= 560; w -= STEP) steps.push(w); const all = [...steps, ...[...steps].reverse()];
    await width(all[0]); await sleep(800); await take(c);
    let worst = { batches: 0 }, flips = 0, more = 0;
    for (const w of all) { await width(w); await sleep(450); const n = await take(c); flips += n.placed; if (restless ? n.moves > 1 || n.placed > 1 : n.batches > 1) more++; if (n.batches > worst.batches) worst = { w, ...n }; }
    ok(`${name}, buttons ${shown ? 'shown' : 'hidden'}: at most one set of changes a step`, !more, `${more} of ${all.length} steps had more; most: ${JSON.stringify(worst)}`);
    ok(`${name}, buttons ${shown ? 'shown' : 'hidden'}: placed and left at most once each way`, flips <= 2, `${flips} times`);
    await sleep(1000); await take(c); await sleep(10000); const rest = await take(c);
    ok(`${name}, buttons ${shown ? 'shown' : 'hidden'}: nothing changes while nothing happens`, rest.batches === 0, JSON.stringify(rest));
  }
  // a low window (a laptop with large text): the layout is there down to 430, and comes back at 470
  { const height = h => c.send('Emulation.setDeviceMetricsOverride', { width: 1456, height: h, deviceScaleFactor: 0, mobile: false }), seen = []; let more = 0, flips = 0;
    await height(760); await sleep(900); await take(c);
    for (const h of [680, 600, 540, 500, 470, 440, 410, 380, 410, 440, 480, 540, 600, 680, 760]) {
      await height(h); await sleep(900); const n = await take(c); flips += n.placed; if (n.placed > 1 || n.moves > 1) more++; console.log('LOW', h, n.placed, n.moves, JSON.stringify(n.log));
      seen.push([h, await c.ev(`(() => { const r = [...document.querySelectorAll('[data-tzt-part="actions"], [data-tzt-part="caption"]')].map(e => Math.round(e.getBoundingClientRect().top)); return document.documentElement.classList.contains('tzt-placed') ? r.join('/') : 'own'; })()`)]);
    }
    const own = seen.filter(x => x[1] === 'own').map(x => x[0]);
    ok(`${name}: a low window keeps the layout down to 430 high`, !more && flips === 2 && own.join() === '410,380,410,440', `${flips} times, ${more} with more than one change; top of the buttons/caption: ${seen.map(x => x.join(':')).join(' ')}`); await height(760); await sleep(900); }
  if (process.env.SITE) for (let k = 0; k < 4; k++) for (const h of [500, 440, 410, 380, 410, 440, 480, 540, 760]) { await c.send('Emulation.setDeviceMetricsOverride', { width: 1456, height: h, deviceScaleFactor: 0, mobile: false }); await sleep(900); const n = await take(c); console.log('LOW again', k, h, n.placed, n.moves, JSON.stringify(n.log)); }
  if (process.env.SITE) {
    console.log('ms after each change of the window in which the page still moved:', await c.ev('JSON.stringify(__late)')); fs.mkdirSync(OUT, { recursive: true });
    // which of the names 3zT looks for are on the page, and what is in the head of its side menu
    const names = JSON.parse(fs.readFileSync(new URL('../src/social-layout.json', import.meta.url), 'utf8')).tiktok;
    for (const [k, list] of Object.entries(names)) console.log(`${k}: ` + (await c.ev(`JSON.stringify(${JSON.stringify(list)}.map(s => document.querySelectorAll(s).length + ' × ' + s))`)));
    console.log('side menu:', await c.ev(`JSON.stringify([...document.querySelectorAll('button, [role="button"], [class*="oggle"], [class*="ollapse"]')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.left < 260 && r.top < 90; }).map(e => { const r = e.getBoundingClientRect(); return [e.tagName, e.className, e.getAttribute('data-e2e'), e.getAttribute('aria-label'), Math.round(r.left), Math.round(r.top), Math.round(r.width)].join(' '); }))`));
    for (const w of [2000, 1456, 960, 860]) { await width(w); await sleep(1500); fs.writeFileSync(path.join(OUT, `layout-${new URL(SITE).host}-${w}.png`), Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); }
  }
  c.close(); await br.stop();
}
if (!process.env.SITE) {   // the side menu gives its room to the video, whenever it opens by itself; opened by hand it stays
  freshProfile({ 'settings.json': { memorySaverMin: 0 } });
  const br = launch({ exe, app, port: 9446, env: { TZT_E2E: '1' }, args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), SITE + '?menu'] }), c = await connect(await br.find(new URL(SITE).host));
  const width = w => c.send('Emulation.setDeviceMetricsOverride', { width: w, height: 760, deviceScaleFactor: 0, mobile: false }), menu = () => c.ev('document.getElementById("menu").offsetWidth');
  await width(1000); await sleep(2000); const small = await menu(); await width(1600); await sleep(1500); const large = await menu();
  for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x: 10, y: 10, button: 'left', clickCount: 1 });
  await sleep(1000); const opened = await menu(); await width(1700); await sleep(1500); const kept = await menu();
  ok('a window made larger: the side menu that opens is closed, once', small === 72 && large === 72, `${small}, ${large}`); ok('opened by hand it stays open', opened === 240 && kept === 240, `${opened}, ${kept}`);
  c.close(); await br.stop();
}
srv.close();
const code = report('tiktok layout'); process.exit(process.env.SITE ? 0 : code);
