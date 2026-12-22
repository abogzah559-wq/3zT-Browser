// Reported problems, reproduced on a test machine: node tests/repro.mjs <3zT.exe>
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { OUT, sleep, launch, connect } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { annotate } from './lib/report.mjs';

const exe = process.argv[2], YT = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', lines = [];
const screen = n => { try { execFileSync('python', ['-c', `from PIL import ImageGrab; ImageGrab.grab().save(r'${path.join(OUT, n + '.png')}')`]); } catch (e) { console.log(e.message); } };
const say = (n, v) => { lines.push(`${n}: ${typeof v === 'string' ? v : JSON.stringify(v)}`); console.log(lines.at(-1)); };
// how the page is treated, and the colour the player's white slider really has on screen
const look = async (br, match, label) => {
  const t = await br.find(match, 30); if (!t) { say(label, 'page not found'); return; }
  const c = await connect(t);
  const v = await c.ev(`JSON.stringify((() => { const p = document.querySelector('.ytp-volume-slider-handle, .ytp-scrubber-button, #bar'), r = p && p.getBoundingClientRect(); document.querySelector('#movie_player')?.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 300, clientY: 300 })); return { w: innerWidth, h: innerHeight, left: !!document.getElementById('__3zt_cs'), scheme: getComputedStyle(document.documentElement).colorScheme, siteDark: document.documentElement.hasAttribute('dark'), bg: getComputedStyle(document.querySelector('ytd-app') || document.body).backgroundColor, title: document.title.slice(0, 60), handle: r && [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] }; })())`);
  const s = await c.send('Page.captureScreenshot', { format: 'png' }, 8000); if (s.result) fs.writeFileSync(path.join(OUT, label.replace(/\W+/g, '-') + '-page.png'), Buffer.from(s.result.data, 'base64'));
  say(label, v || 'no answer'); c.close(); screen(label.replace(/\W+/g, '-') + '-screen');
};
const srv = http.createServer((q, r) => {
  r.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (q.url.startsWith('/link')) return r.end(`<a href="${YT}&t=1">x</a>`);
  // white at the first picture, dark a moment later, and it says itself that it is dark (so nobody darkens the white)
  if (q.url.startsWith('/late')) return r.end('<!doctype html><meta name=color-scheme content=dark><title>late</title><body style="margin:0;background:#fff"><h1>late</h1><script>setTimeout(() => { document.body.style.background = "#101014"; document.body.style.color = "#eee"; }, 1200)</script>');
  r.end('<!doctype html><title>plain</title><h1>plain</h1>');
}).listen(8099);
const args = [];
for (const lang of ['ar', 'en']) for (const kind of ['heavy', 'clean']) {
  const tag = `${lang} ${kind}`, settings = { lang, memorySaverMin: 0 };
  // 1: started with a YouTube link, with a saved session and Dark Reader
  await makeProfile(kind, { active: 'https://en.wikipedia.org/wiki/Web_browser', tabs: 8, settings });
  let br = launch({ exe, port: 9444, args: [...args, YT], log: 'repro.log' }); await sleep(18000);
  await look(br, u => u.includes('watch?v='), `1 started with the link, ${tag}`);
  const bar = await br.toolbar(), go = (u, n = true) => bar.ev(`ui.send('tab','go',${JSON.stringify({ text: u, newTab: n })}),1`);
  await go(YT + '&t=3'); await sleep(14000); await look(br, u => u.includes('&t=3'), `1 pasted, ${tag}`);
  // 2: opened in the background, shown 10 seconds later
  await go('http://localhost:8099/link'); await sleep(3000);
  const l = await connect(await br.find('8099/link')); for (const type of ['mousePressed', 'mouseReleased']) await l.send('Input.dispatchMouseEvent', { type, x: 12, y: 15, button: 'left', clickCount: 1, modifiers: 2 }); l.close(); await sleep(10000);
  const id = await bar.ev(`(S.tabs.find(t => t.url.includes('&t=1')) || {}).id || 0`); await bar.ev(`ui.send('tab','activate',${id}),1`); await sleep(6000); await look(br, u => u.includes('&t=1'), `2 background then shown, ${tag}`);
  // 3: the bar's colour over a page that turned dark after its first picture
  await go('http://localhost:8099/late'); await sleep(6000);
  say(`3 bar colour, ${tag}`, await bar.ev(`JSON.stringify({ tint: document.documentElement.style.cssText.slice(0, 300), bar: getComputedStyle(document.querySelector('#bar, .bar, body > *')).backgroundColor })`)); screen(`3 bar ${tag}`.replace(/\W+/g, '-'));
  // 6: a tour
  for (const [n, u] of [['settings', '3zt://settings'], ['twitch', 'https://www.twitch.tv/'], ['x', 'https://x.com/'], ['github', 'https://github.com/'], ['google', 'https://www.google.com/'], ['wikipedia', 'https://ar.wikipedia.org/'], ['noon', 'https://www.noon.com/saudi-ar/'], ['amazon', 'https://www.amazon.sa/'], ['youm7', 'https://www.youm7.com/'], ['filgoal', 'https://www.filgoal.com/'], ['instagram', 'https://www.instagram.com/reels/'], ['tiktok', 'https://www.tiktok.com/foryou']]) {
    if (n === 'settings') await bar.ev(`ui.send('tab','settings'),1`); else await go(u); await sleep(n === 'settings' ? 2500 : 9000); screen(`6 ${tag} ${n}`.replace(/\W+/g, '-'));
  }
  bar.close(); await br.stop();
}
srv.close(); annotate('notice', 'reproduction', lines.join('\n')); process.exit(0);
