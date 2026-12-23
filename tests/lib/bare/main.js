// Electron alone: opens and closes the same pages; EXT=folder,folder loads extensions
const { app, BaseWindow, WebContentsView, session } = require('electron'); const http = require('http');
app.whenReady().then(async () => {
  for (const e of (process.env.EXT || '').split(',').filter(Boolean)) await session.defaultSession.extensions.loadExtension(e).then(x => console.log('ext', x.name), x => console.log(x.message));
  const w = new BaseWindow({ width: 1300, height: 800 }); let views = [];
  const open = u => { const v = new WebContentsView({ webPreferences: { sandbox: true } }); v.setBounds({ x: 0, y: 90, width: 1300, height: 700 }); w.contentView.addChildView(v); if (views.length) w.contentView.removeChildView(views.at(-1)); views.push(v); v.webContents.loadURL(u).catch(() => {}); };
  open('about:blank');
  http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); if (u.pathname === '/open') open(u.searchParams.get('u')); if (u.pathname === '/close') { for (const v of views.splice(1)) { try { w.contentView.removeChildView(v); } catch (e) {} v.webContents.close(); } w.contentView.addChildView(views[0]); } if (u.pathname === '/gc') { require('v8').setFlagsFromString('--expose-gc'); require('vm').runInNewContext('gc')(); } r.end('ok'); }).listen(+process.env.CTL, '127.0.0.1');
});
