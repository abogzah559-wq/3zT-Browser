'use strict';
// Electron with nothing of ours goes through the same moment: a page takes the whole screen, another one is shown in its place, and it comes back
const { app, BaseWindow, WebContentsView } = require('electron'), http = require('http');
app.setPath('userData', process.env.TZT_PROFILE);
const sleep = ms => new Promise(r => setTimeout(r, ms)), ROUNDS = +process.env.ROUNDS || 20, WAITS = [0, 0, 0, 30, 100, 400];
const timed = f => { const t = Date.now(); f(); return Date.now() - t; };
app.whenReady().then(async () => {
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end('<title>film</title>film'); }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${srv.address().port}/`;
  const win = new BaseWindow({ width: 1024, height: 720 }), film = new WebContentsView(), other = new WebContentsView(); let front = film;
  const lay = () => { const b = win.getContentBounds(); front.setBounds({ x: 0, y: 0, width: b.width, height: b.height }); };
  win.contentView.addChildView(film); lay(); await film.webContents.loadURL(url); await other.webContents.loadURL(url + 'other');
  const whole = () => film.webContents.executeJavaScript('!!document.fullscreenElement'), when = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return Date.now() - t; await sleep(20); } return -1; };
  let into = 0; film.webContents.on('enter-html-full-screen', () => { into = timed(() => win.setFullScreen(true)); lay(); });
  for (let i = 0; i < ROUNDS; i++) for (const wait of WAITS) {
    film.webContents.executeJavaScript('document.documentElement.requestFullscreen()', true).catch(() => {}); const on = await when(async () => win.isFullScreen() && await whole(), 6000); await sleep(wait);
    film.webContents.executeJavaScript('document.fullscreenElement && document.exitFullscreen()').catch(() => {});
    const out = timed(() => win.setFullScreen(false)), laid = timed(lay), swap = timed(() => { win.contentView.removeChildView(film); front = other; win.contentView.addChildView(other); lay(); });
    const hidden = await when(async () => !(await whole()), 2500);
    win.contentView.removeChildView(other); front = film; win.contentView.addChildView(film); lay(); const shown = await when(async () => !(await whole()), 3000);
    console.log('BLANK ' + JSON.stringify({ wait, on, into, out, laid, swap, hidden, shown })); await sleep(300);
  }
  app.exit(0);
});
