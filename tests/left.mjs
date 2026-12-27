// For one run: (MODE=sleep) the slow press in the task manager again and again, and what was under the mouse; (MODE=pages) a page
// of this computer opened thousands of times, and what is said when it does not open
import http from 'node:http'; import { launch, sleep, poll, connect, freshProfile } from './lib/browser.mjs'; import { sidesOf } from './lib/sides.mjs';
const [side] = sidesOf([process.env.OLD ? 'base' : '.']), end = Date.now() + (+process.env.MIN || 11) * 60000, FLAGS = { bookmarksImported: true, favImported: true, ntpImported: true };
if (process.env.MODE === 'sleep') {
  const profile = freshProfile({ 'settings.json': { lang: 'ar', memorySaverMin: 0, ...FLAGS } }), b = launch({ ...side.probe, port: 9481, profile, env: { ...side.probe.env, TZT_E2E: '1' } }); await b.firstPage(); await sleep(3000); const bar = await b.toolbar();
  const mouse = (c, type, x, y) => c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }), S = async f => JSON.parse(await bar.ev(`JSON.stringify(${f})`)); let all = 0, lost = 0;
  while (Date.now() < end) {
    all++; await b.go('data:text/html,<title>quiet</title>quiet'); await sleep(1500); await b.go('3zt://tasks'); const c = await connect(await b.find('tasks.html')); await sleep(1500);
    const button = `document.querySelector('#rows [data-sleep]')`; await poll(() => c.ev(`!!${button}`), 10000);
    await c.ev(`window.told = []; for (const t of ['mousedown', 'mouseup', 'click']) addEventListener(t, e => told.push(t + ' ' + (e.target.dataset.sleep ? 'button ' + e.target.dataset.sleep : e.target.tagName + '.' + e.target.className) + ' ' + Math.round(performance.now())), true); new MutationObserver(() => told.push('drawn ' + Math.round(performance.now()) + ' ' + [...document.querySelectorAll('#rows tr')].map(r => (r.querySelector('[data-sleep]') || { dataset: {} }).dataset.sleep || '-').join())).observe(document.getElementById('rows'), { childList: true }); 1`);
    const before = await S(`S.tabs.map(t => [t.id, t.url.slice(0, 20), t.discarded, t.id === S.activeId])`), [x, y] = await c.ev(`(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]))((e => { e.scrollIntoView({ block: 'center' }); told.push('asked ' + Math.round(performance.now())); return e.getBoundingClientRect(); })(${button}))`).then(JSON.parse);
    await c.ev(`document.querySelectorAll('#sleep .zz').length`); await mouse(c, 'mouseMoved', x, y); await mouse(c, 'mousePressed', x, y); await sleep(2200); await mouse(c, 'mouseReleased', x, y);
    const n = await poll(() => bar.ev(`S.tabs.filter(t => t.discarded).length`), 4000, 100); if (!(n > 0)) { lost++; console.log(`RESULT lost ${all}: ${JSON.stringify(before)}; ${await c.ev('told.join("; ")')}; at ${x},${y}; now ${await bar.ev(`JSON.stringify(S.tabs.map(t => [t.id, t.discarded]))`)}`); }
    c.close(); await bar.ev(`S.tabs.slice(1).forEach(t => ui.send('tab', 'close', t.id)), 1`); await sleep(800); await b.go('about:blank'); await sleep(300);
  }
  console.log(`RESULT the slow press: ${lost} of ${all} lost`); process.exit(0);
}
const srv = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<!doctype html><title>there</title><p id="bar">a page</p>'); }); srv.keepAliveTimeout = 200; await new Promise(d => srv.listen(0, '127.0.0.1', d));
if (process.env.BLANK) {   // an Electron with nothing of ours: one window, the same pages
  const { spawn } = await import('node:child_process'), fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-')); fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"pages","main":"main.js"}');
  fs.writeFileSync(path.join(dir, 'main.js'), `const { app, BrowserWindow } = require('electron'); app.commandLine.appendSwitch('no-proxy-server'); app.commandLine.appendSwitch('host-resolver-rules', 'MAP *.test 127.0.0.1:${srv.address().port}');
    app.whenReady().then(async () => { const w = new BrowserWindow({ width: 1200, height: 760 }); let all = 0, bad = 0; while (Date.now() < ${end}) { all++; try { await w.loadURL('http://a' + all + '.p' + all + '.test/'); } catch (e) { bad++; console.log('RESULT ' + new Date().toISOString() + ' ' + all + ': ' + e.code); } } console.log('RESULT an empty Electron: ' + bad + ' of ' + all + ' did not open'); app.exit(0); });`);
  const p = spawn(side.blank.exe, [...side.blank.args, dir], { stdio: 'inherit' }); await new Promise(d => p.on('exit', d)); process.exit(0);
}
const b = launch({ ...side.probe, port: 9481, profile: freshProfile({ 'settings.json': { lang: 'en', memorySaverMin: 0, ...FLAGS } }), env: { ...side.probe.env, TZT_E2E: '1' }, args: [...side.probe.args, '--no-proxy-server', `--host-resolver-rules=MAP *.test 127.0.0.1:${srv.address().port}`] }); await b.firstPage(); await sleep(3000);
let all = 0, bad = 0; const bar = await b.toolbar(), go = u => bar.ev(`ui.send('tab', 'go', { text: '${u}' }), 1`); await go('http://a0.first.test/'); await sleep(1500); const c = await connect(await b.find('a0.first.test')); let open = c;
while (Date.now() < end) {
  all++; const host = `a${all}.p${all}.test`; await go(`http://${host}/`); const st = await poll(async () => { const v = await open.ev(`location.host === '${host}' && document.readyState === 'complete' ? 'there' : location.protocol === 'chrome-error:' && document.body && document.body.innerText.includes('${host}') ? 'NOT ' + document.body.innerText.replace(/\\s+/g, ' ').slice(0, 300) : ''`).catch(() => ''); return v || null; }, 15000, 15);
  if (st !== 'there') { bad++; console.log(`RESULT ${new Date().toISOString()} ${all}: ${st}`); if (!st) { open = await connect(await b.find(host)).catch(() => open); } }
}
console.log(`RESULT pages: ${bad} of ${all} did not open`); process.exit(0);
