// for one run: does the browser end when its windows are asked to close while the small video window is open?
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { website, html, start, poll, sleep, connect, probe } from './lib/drive.mjs';
import { sidesOf } from './lib/sides.mjs';
const [side] = sidesOf([process.argv[2]]), WIN = process.platform === 'win32', N = +process.env.N || 12;
const w = await website({ '/player': (q, r) => html(r, `<title>player</title><video src="/clip.mp4" autoplay muted loop controls width=640></video>`), '/clip.mp4': (q, r) => { r.writeHead(200, { 'Content-Type': 'video/mp4' }); r.end(fs.readFileSync('src/newtab/media/anime.mp4')); } });
const close = pid => (WIN ? (o => o)(execFileSync('taskkill', ['/PID', String(pid)]).toString().trim()) : execFileSync('/tmp/3zt/r3/wmclose.sh').toString().trim());
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return false; } };
for (let i = 0; i < N; i++) {
  const b = await start(side, 'end' + i); await b.go(w.base + '/player'); const p = await b.page('/player'); await poll(() => p.ev(`document.querySelector('video').currentTime > 0.3`), 10000, 50);
  await p.send('Page.bringToFront'); await sleep(500); for (const type of ['rawKeyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, modifiers: 1, key: 'p', code: 'KeyP', windowsVirtualKeyCode: 80, nativeVirtualKeyCode: 80 });
  const small = await poll(async () => (await b.targets()).some(t => /ui\/pip\.html/.test(t.url)), 8000, 20); p.close(); const wait = [0, 40, 80, 150, 300, 600][i % 6]; await sleep(wait);
  const said = process.env.CROSS ? await b.win('close').catch(() => 1) : close(b.pid), t = Date.now(), gone = await poll(() => !alive(b.pid), 9000, 50);
  console.log(`${i} small ${!!small} wait ${wait}: ${gone ? 'ended after ' + (Date.now() - t) : 'STAYS'}`);
  if (!gone) {
    console.log(said); console.log(JSON.stringify((await probe('windows').catch(e => e.message)))); console.log(JSON.stringify((await b.targets()).map(t => t.type + ' ' + t.url.slice(0, 70)))); console.log(await b.bar.ev(`document.querySelector('dialog.ask')?.innerText || 'no question'`).catch(e => e.message));
    try { console.log(close(b.pid)); } catch (e) { console.log(e.message); } console.log('second time:', await poll(() => !alive(b.pid), 9000, 50) ? 'ended' : 'STAYS'); if (alive(b.pid)) { console.log(JSON.stringify((await b.targets().catch(() => [])).map(t => t.type + ' ' + t.url.slice(0, 70)))); await b.stop(); }
  }
  await b.stop().catch(() => {}); await sleep(500);
}
w.close(); process.exit(0);
