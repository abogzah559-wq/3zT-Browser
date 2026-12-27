// for one run: which session writes the settings file of the folder, and when
const { app, session, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path');
const d = process.env.P, say = process.env.DO || '', f = path.join(d, 'Preferences'); if (!process.env.KEEP) fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); app.setPath('userData', d);
if (process.env.OFF) app.commandLine.appendSwitch('disable-features', process.env.OFF);
let was = ''; const t0 = Date.now(), out = [], look = () => { try { const x = fs.statSync(f), s = x.ino + ' ' + x.mtimeMs; if (s !== was) { was = s; out.push(Date.now() - t0 + ' ms ' + fs.readFileSync(f, 'utf8').slice(0, 400)); } } catch (e) {} };
look(); setInterval(look, 5);
app.whenReady().then(() => {
  if (say.includes('d')) session.defaultSession.setSpellCheckerEnabled(false);
  if (say.includes('b')) session.fromPartition('bar');
  if (say.includes('w')) new BrowserWindow({ show: false, webPreferences: { partition: 'bar', spellcheck: false } }).loadURL('data:text/html,x').catch(() => {});
  setTimeout(() => { look(); fs.writeFileSync(process.env.OUT, out.map(x => '   ' + x).join('\n')); process.exit(0); }, 13000);
});
