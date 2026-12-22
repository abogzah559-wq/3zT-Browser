// The pictures of the README: the English interface on a made-up profile, taken from the screen.   node tests/screens.mjs <3zT.exe> [app]
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { launch, connect, sleep, poll, OUT } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';

const [, , EXE, APP] = process.argv, BOX = { x: 160, y: 40, width: 1440, height: 900 };
const VIDEO = 'https://video.blender.org/videos/watch/6402b77c-b61f-4a06-96ca-c8420a2becf4';   // Big Buck Bunny, CC BY (Blender Foundation)
await makeProfile('clean', { settings: { lang: 'en', bounds: BOX, onboarded: true } });
const b = launch({ exe: path.resolve(EXE), app: APP, port: 9481, args: APP ? ['--no-sandbox'] : [] });
const shot = (name, r = [BOX.x, BOX.y + 1, BOX.x + BOX.width, BOX.y + BOX.height]) => { execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', `from PIL import ImageGrab; ImageGrab.grab(bbox=(${r})).save(r'${path.join(OUT, name + '.png')}')`]); console.log(name, r.join()); };
const page = async match => connect(await b.find(match, 40));
const step = async (name, f) => { try { await f(); } catch (e) { console.log(name, e.message); } };

await b.firstPage(); await sleep(8000);
const bar = await b.toolbar();
await step('new-tab', async () => {
  const c = await page('newtab.html');
  await c.ev(`Object.assign(S, { theme: 'aurora', src: 'off', h24: true }), save(), apply(), 1`); await sleep(4000); shot('new-tab');
});
await step('websites', async () => {
  for (const u of ['https://github.com/electron/electron', 'https://nodejs.org/en', 'https://www.gutenberg.org/ebooks/84']) { await b.go(u, true); await sleep(7000); }
  shot('website');
  await bar.ev(`openDrop('menu', document.getElementById('menuBtn')), 1`); await sleep(1500); shot('menu');
  await bar.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 1`); await sleep(500);
});
await step('settings', async () => { await b.go('3zt://settings', true); await sleep(2500); shot('settings'); });
await step('downloader', async () => {
  await b.go('3zt://downloads', true); const dp = await page('downloads.html'); await sleep(1000); await dp.ev('tzt.mediaWindow(), 1');
  const m = await page('newtab/media.html'); await sleep(1500);
  await m.ev(`(() => { const i = document.querySelector('#url, input[type=url], input[type=text], input:not([type])'); i.value = '${VIDEO}'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
  await poll(() => m.ev(`/bunny/i.test(document.body.innerText)`), 300000, 1000); await sleep(4000);
  await m.ev(`(async v => { v.muted = true; await v.play().catch(() => 0); v.currentTime = 75; await new Promise(r => { v.onseeked = r; setTimeout(r, 20000); }); v.pause(); })(document.getElementById('pvv')), 1`, true); await sleep(6000);
  const edge = process.platform === 'win32' ? 8 : 0;   // (the invisible border of a window on Windows)
  shot('downloader', JSON.parse(await m.ev(`JSON.stringify([screenX + ${edge}, screenY + 1, screenX + outerWidth - ${edge}, screenY + outerHeight - ${edge}])`)));
  await m.ev(`document.querySelectorAll('details').forEach(d => { d.open = true; }), 1`); console.log((await m.ev('document.body.innerText')).slice(0, 1200));
});
await b.stop(); process.exit(0);
