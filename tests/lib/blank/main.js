'use strict';
// Electron with nothing of ours: one window, a WebContentsView per page. What 3zT adds is measured against it.
// The addresses to open come on the command line; the profile is TZT_PROFILE, as for 3zT.
const { app, BaseWindow, WebContentsView } = require('electron');
app.setPath('userData', process.env.TZT_PROFILE);
app.whenReady().then(() => {
  const win = new BaseWindow({ width: 1366, height: 768 });
  const open = url => {
    for (const o of win.contentView.children) o.setVisible(false);   // one page on screen, like the active tab
    const v = new WebContentsView(); win.contentView.addChildView(v);
    v.setBounds({ x: 0, y: 0, width: win.getContentBounds().width, height: win.getContentBounds().height });
    v.webContents.setWindowOpenHandler(d => { open(d.url); return { action: 'deny' }; });
    v.webContents.loadURL(url);
  };
  const urls = process.argv.filter(a => /^(https?|about):/.test(a));
  for (const u of urls.length ? urls : ['about:blank']) open(u);
});
app.on('window-all-closed', () => app.quit());
