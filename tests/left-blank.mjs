// For one run: a window without a frame in an empty Electron: Alt+Space, then a letter, again and again
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { sleep, poll } from './lib/browser.mjs'; import { system } from './lib/screen.mjs'; import { sidesOf } from './lib/sides.mjs';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alt-')); fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"alt","main":"main.js"}');
fs.writeFileSync(path.join(dir, 'main.js'), `const { app, BaseWindow, WebContentsView } = require('electron'), http = require('http'); let w; if (+process.env.WORK) setInterval(() => { const end = performance.now() + 1; while (performance.now() < end); }, +process.env.WORK);
app.whenReady().then(() => http.createServer((q, r) => { if (q.url === '/new') { if (w) w.destroy(); w = new BaseWindow({ width: 1200, height: 760, frame: false }); const v = new WebContentsView(); w.contentView.addChildView(v); v.setBounds({ x: 0, y: 0, width: 1000, height: 700 }); v.webContents.loadURL('data:text/html,<title>page</title><p>a page</p>').then(() => { w.focus(); v.webContents.focus(); }); }
  r.end(JSON.stringify({ min: w.isMinimized(), max: w.isMaximized(), focused: w.isFocused() })); }).listen(9611, '127.0.0.1')); app.on('window-all-closed', () => {});`);
const [side] = sidesOf(['.']), p = spawn(side.blank.exe, [dir], { stdio: 'ignore' }), ask = async u => (await fetch('http://127.0.0.1:9611' + u)).json(), wait = (f, ms = 6000) => poll(f, ms, 60); await poll(() => ask('/new'), 20000, 200); await sleep(1500);
let lost = 0, all = 0; for (let n = 0; n < (+process.env.N || 40) * 2; n++) for (const [k, what] of [['n', 'min'], ['x', 'max']]) {
  await ask('/new'); await wait(async () => (await ask('/')).focused); await sleep(300); system('keys', 'alt+space'); const there = system('menu'), items = system('items'); await sleep(200); system('keys', k); all++; if (await wait(async () => (await ask('/'))[what])) continue;
  lost++; const now = system('items'); system('keys', k); const again = await wait(async () => (await ask('/'))[what], 3000); console.log(`RESULT lost ${n} ${k}: menu ${there}, now ${now === 'no menu' ? now : 'still open'}; pressed again it ${again ? 'works' : 'does not work either'}; ${system('front')}`);
}
console.log(`RESULT Electron alone, 1 ms of work every ${process.env.WORK || 'never'} ms: ${lost} of ${all} lost`); p.kill();
