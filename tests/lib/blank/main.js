'use strict';
// Electron with nothing of ours: one window, a WebContentsView per page. What 3zT adds is measured against it.
// The addresses to open come on the command line; the profile is TZT_PROFILE, as for 3zT, and the extensions in it are
// loaded: they are the user's, not ours. With TZT_PROBE it can be driven
// like 3zT: http://127.0.0.1:TZT_PROBE/?do=ids | open&url=… | activate&id=… | close&id=… | size&w=…&h=… | windows
const fs = require('fs'), path = require('path'), { app, BaseWindow, WebContentsView, webContents, session } = require('electron');
app.setPath('userData', process.env.TZT_PROFILE);
const tabs = new Map(); let win, last = 0, front = 0;
const show = id => { front = id; for (const [k, v] of tabs) v.setVisible(k === id); };   // one page on screen, like the active tab
const open = url => {
  const v = new WebContentsView(), id = ++last; tabs.set(id, v); win.contentView.addChildView(v); show(id);
  const lay = () => { const b = win.getContentBounds(); v.setBounds({ x: 0, y: 0, width: b.width, height: b.height }); }; lay(); win.on('resize', lay);
  v.webContents.once('destroyed', () => { win.off('resize', lay); tabs.delete(id); });
  v.webContents.setWindowOpenHandler(d => { open(d.url); return { action: 'deny' }; });
  v.webContents.loadURL(url).catch(() => {}); return id;
};
app.whenReady().then(async () => {
  const kept = path.join(process.env.TZT_PROFILE, 'webstore');
  for (const id of fs.existsSync(kept) ? fs.readdirSync(kept) : []) for (const v of fs.readdirSync(path.join(kept, id))) await session.defaultSession.extensions.loadExtension(path.join(kept, id, v)).then(() => session.defaultSession.serviceWorkers.startWorkerForScope(`chrome-extension://${id}`)).catch(e => console.log(e.message));
  win = new BaseWindow({ width: 1366, height: 768 });
  const urls = process.argv.filter(a => /^(https?|about):/.test(a));
  for (const u of urls.length ? urls : ['about:blank']) open(u);
});
app.on('window-all-closed', () => app.quit());
const DO = {
  ids: () => [...tabs.keys()], open: q => open(q.get('url')), activate: q => { show(+q.get('id')); return {}; },
  close: q => { const v = tabs.get(+q.get('id')); if (v) { win.contentView.removeChildView(v); v.webContents.close(); } if (front === +q.get('id')) show([...tabs.keys()].filter(x => x !== front).at(-1)); return {}; },
  size: q => { win.setSize(+q.get('w'), +q.get('h')); return win.getBounds(); },
  flush: q => (q.get('how') === 'kill' ? { killed: app.getAppMetrics().filter(p => /Audio|VideoCapture/.test(p.serviceName)).map(p => { process.kill(p.pid); return p.serviceName; }) } : {}),
  windows: () => ({ contents: webContents.getAllWebContents().map(w => ({ type: w.getType(), pid: w.getOSProcessId(), url: w.getURL().slice(0, 160) })) })
};
if (process.env.TZT_PROBE) require('http').createServer((q, r) => {
  const p = new URL(q.url, 'http://x').searchParams; r.setHeader('Connection', 'close');
  try { r.end(JSON.stringify(DO[p.get('do')](p) ?? {})); } catch (e) { r.statusCode = 500; r.end(JSON.stringify({ error: e.stack })); }
}).listen(+process.env.TZT_PROBE, '127.0.0.1');
