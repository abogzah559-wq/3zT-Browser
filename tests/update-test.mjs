// The installed browser updates itself (Windows, GitHub Actions only).
//   node tests/update-test.mjs <3zT-app.json> <newer setup.exe> <newer version>
//
//   full      the setup of a newer version: found and downloaded while browsing, installed after the browser is
//             closed; opened again meanwhile, the browser waits for it and opens by itself
//   held      another program is using the app folder: the version there stays and opens, the update goes in later
//   light     the app folder alone (same Electron): swapped when the browser closes
//   ended     Windows was shut down with the browser open and a light update waiting: the next start puts it in
//   open      the setup over an open browser: a silent one changes nothing, one run by hand asks for it to be closed
//   broken    a light update that cannot start: after two tries the version before it is back, with its data, and
//             the broken one is not downloaded again
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { OUT, sleep, poll } from './lib/browser.mjs';
import { ok, report, results } from './lib/report.mjs';
import { PROFILE, UPDATE, DIR, TEMP, json, version, updateFile, appLog, running, main, start, ev, opened, close, setup, stopAll, bundle, release, pending } from './lib/installed.mjs';

const [appJson, nextSetup, nextVer] = process.argv.slice(2);
const bump = n => nextVer.replace(/\d+$/, x => +x + n);
const note = port => poll(() => ev(port, 'ui/toolbar.html', 'typeof updateInfo !== "undefined" && updateInfo ? JSON.stringify(updateInfo) : ""'), 90000, 300);

/* a program whose current folder is the browser's app folder, like an open terminal: Windows does not let it be moved */
const hold = () => spawn(process.execPath, ['-e', 'setTimeout(() => {}, 300000)'], { cwd: DIR + '/resources/app', stdio: 'ignore' });
const lock = () => fs.existsSync(updateFile('installing.lock'));

async function full() {
  const was = version();
  ok('full: an older version is installed', !!was && was !== nextVer, was);
  fs.rmSync(UPDATE, { recursive: true, force: true });
  const rel = await release(nextVer, { setup: nextSetup });
  start(9334, rel.env);
  ok('full: the browser starts', !!await opened(9334));
  const pend = await pending(nextVer);
  ok('full: found, downloaded and verified while browsing', !!pend, pend ? `${pend.version}, ${rel.served['3zT-Browser-Setup.exe']} download` : 'no pending.json');
  await ev(9334, 'ui/toolbar.html', `ui.send('tab','go',{text:'3zt://settings',newTab:true}), 1`);
  const chk = await poll(() => ev(9334, 'newtab/settings.html', `tzt.act('checkUpdate').then(r => JSON.stringify(r))`), 30000, 1000);
  ok('full: "Check for updates" in Settings finds it', /"state":"ready"/.test(chk || '') && chk.includes(nextVer), chk || 'no answer');
  ok('full: nothing was shown while browsing', (await ev(9334, 'ui/toolbar.html', 'document.getElementById("toast").hidden')) !== false);
  let user = hold();
  ok('full: the browser closes', !!await close());
  await poll(() => !lock(), 180000);
  ok('held: the version whose folder is in use stays, whole', version() === was && !version('app.old') && !!json(updateFile('pending.json')), `app ${version()}, app.old ${version('app.old')}`);
  user.kill();
  start(9334, rel.env);
  ok('held: it opens', !!await opened(9334), appLog(4));
  await sleep(5000); user = hold();
  ok('held: it closes again', !!await close());

  // opened again right away, while the setup is still running; the folder is in use for a moment when it wants to move it
  const lockSeen = lock();
  start(9335);
  const staged = await poll(() => fs.existsSync(DIR + '/resources/app.setup/src/boot.js'), 120000, 100);
  await sleep(3000); user.kill();
  ok('full: the new code goes in beside the old one first', !!staged);
  const lockGone = await poll(() => !lock(), 180000);
  // (a fast machine can finish the setup before the browser is closed for good: then the lock is never seen)
  ok('full: the silent setup ran and finished', !!lockGone && (lockSeen || version() === nextVer), `lock seen: ${lockSeen}`);
  await poll(() => version() === nextVer, 30000);
  ok('full: the new version is installed', version() === nextVer, version());
  await updated(9335, 'full', nextVer);
  ok('full: no folder of the update is left', ['app.old', 'app.next', 'app.setup'].every(n => !fs.existsSync(`${DIR}/resources/${n}`)));
  ok('full: update files cleaned up', !fs.existsSync(updateFile('pending.json')) && !fs.readdirSync(UPDATE).some(n => n.endsWith('.exe')), fs.readdirSync(UPDATE).join(', '));
  await close(); rel.close();
}

/* the green note after an update */
async function updated(port, name, v) {
  const text = await note(port), info = JSON.parse(text || 'null');
  ok(`${name}: opens on the new version, with the green "updated" note`, !!info && info.to === v, text || 'no note');
  const green = String(await ev(port, 'ui/toolbar.html', 'document.getElementById("toast").classList.contains("ok") + " | " + document.getElementById("toast").innerText'));
  ok(`${name}: the note is green with a Details button`, /^true/.test(green) && /التفاصيل|Details/.test(green), green);
  const list = String(await ev(port, 'ui/toolbar.html', `openDrop('notes', document.getElementById('menuBtn')), document.getElementById('drop').innerText`));
  ok(`${name}: Details lists what changed`, !!info && info.notes && info.notes.length > 0 && list.includes(v), list.slice(0, 300));
  ok(`${name}: the note goes away by itself`, await poll(() => ev(port, 'ui/toolbar.html', 'document.getElementById("toast").hidden'), 15000) === true);
}

/* a light update to version v; the browser is closed at the end */
async function lightTo(v, files, name) {
  const rel = await release(v, { setup: nextSetup, app: bundle(appJson, v, files) });
  start(9336, rel.env);
  await opened(9336);
  const pend = await pending(v, 90000);
  ok(`${name}: found as a light update`, !!pend && pend.kind === 'app' && !rel.served['3zT-Browser-Setup.exe'], pend ? `${pend.version} ${pend.kind}` : 'no pending.json; ' + appLog());
  ok(`${name}: the browser closes`, !!await close());
  return rel;
}
async function light() {
  const v = bump(1), was = version(), rel = await lightTo(v, {}, 'light');
  ok('light: the app folder is the new one', version() === v && version('app.old') === was, `app ${version()}, app.old ${version('app.old')}`);
  start(9337);
  await updated(9337, 'light', v);
  const left = () => fs.readdirSync(DIR + '/resources').filter(n => /^app\./.test(n));
  ok('light: the old folder goes once the window is open', await poll(() => !left().length && !fs.existsSync(updateFile('trial.json')), 15000), left().join(', '));
  await close(); rel.close();
}

/* the browser ends without closing, as it does when Windows shuts down */
async function ended() {
  const v = bump(4), was = version(), rel = await release(v, { setup: nextSetup, app: bundle(appJson, v) });
  start(9336, rel.env); await opened(9336);
  const pend = await pending(v, 90000); await stopAll();
  ok('ended: the light update still waits, and nothing was touched', pend?.kind === 'app' && version() === was && !!json(updateFile('pending.json')), `app ${version()}`);
  start(9337); await updated(9337, 'ended', v);
  ok('ended: the next start put it in, once', version() === v && !fs.existsSync(updateFile('pending.json')), version());
  await close(); start(9337); ok('ended: and it goes on opening', !!await opened(9337) && version() === v, version());
  await close(); rel.close();
}

async function broken(name, v, main) {
  const good = version(), marks = { children: [{ title: 'kept ' + name, url: 'https://example.com/' + v }] };
  fs.writeFileSync(PROFILE + '/bookmarks.json', JSON.stringify(marks));
  const rel = await lightTo(v, { 'src/main.js': main }, name);
  ok(`${name}: the broken version is in place`, version() === v, version());
  // opened by hand each time it ends; a version that fails with an error is started again by the browser itself
  let tries = 0, up = null;
  for (; tries < 4 && !up; tries++) {
    if (!running().length) start(9338, rel.env);
    up = await poll(async () => await ev(9338, 'ui/toolbar.html', '!!document.getElementById("addr")') || (running().length ? null : 'ended'), 45000, 500);
    if (up === 'ended') { await sleep(1500); up = running().length ? await opened(9338, 45000) : null; }
  }
  ok(`${name}: the version before it is back and opens`, !!up && version() === good, `${version()}, opened by hand ${tries} time(s)`);
  ok(`${name}: the failed version is remembered`, (json(updateFile('failed.json')) || {}).version === v, JSON.stringify(json(updateFile('failed.json'))));
  await sleep(12000);   // (the browser looks for updates 3 s after it starts)
  const asked = rel.served['latest.json'] || 0;
  ok(`${name}: it is not downloaded again`, asked >= 2 && rel.served['3zT-app.json'] === 1 && !fs.existsSync(updateFile('pending.json')), `asked ${asked} times, downloaded ${rel.served['3zT-app.json']} time(s)`);
  await close();
  ok(`${name}: the data is as it was`, JSON.stringify(json(PROFILE + '/bookmarks.json')) === JSON.stringify(marks));
  rel.close();
}

/* the setup over an open browser */
async function open() {
  const was = version();
  start(9340); ok('open: the browser is open', !!await opened(9340));
  fs.writeFileSync(updateFile('installing.lock'), String(Date.now()));   // (as the browser leaves it for the setup it starts)
  let code = 0; try { setup(nextSetup); } catch (e) { code = e.status; }
  ok('open: a silent setup leaves the open browser and its files alone', code === 7 && version() === was && !fs.existsSync(DIR + '/resources/app.setup') && !lock() && !!await opened(9340, 5000), `exit code ${code}, ${version()}`);

  // a person runs it: it asks for the browser to be closed, and goes on when it is
  const log = OUT + '/by-hand.log', said = () => { try { return fs.readFileSync(log, 'utf8'); } catch (e) { return ''; } }, asked = () => said().split('3zT is still running').length - 1;
  const press = name => { const r = JSON.parse(execFileSync('python', [fileURLToPath(new URL('lib/press.py', import.meta.url)), '3zt-browser-setup', name]).toString()); if (r.pressed) console.log('pressed', name); return r; };
  let last; fs.rmSync(log, { force: true });   // (of a run before this one)
  const copy = `${TEMP}/3zT-Browser-Setup.exe`; fs.copyFileSync(nextSetup, copy);   // (the name people download)
  const hand = spawn(copy, ['/SP-', '/LANG=en', '/LOG=' + log], { stdio: 'ignore' });
  await poll(() => { if (!asked()) for (const b of ['Next', 'Install']) if ((last = press(b)).pressed) break; return asked(); }, 60000, 1500);
  ok('by hand: the setup asks for the open browser to be closed', asked() === 1, JSON.stringify(press('?')).slice(0, 600));
  // (its line in the log comes before the question itself: a press in between meets a window that has nothing on it yet, and is lost)
  const legible = await poll(() => press('?').seen.some(w => w.parts.some(p => p.startsWith('3zT is open'))), 15000, 100);
  press('OK'); await poll(() => asked() === 2, 30000);   // (after 25 looks, 200 ms apart: a slow computer takes longer over each of them)
  ok('by hand: OK while it is still open asks again, and nothing was changed', legible && asked() === 2 && version() === was && !!await opened(9340, 5000), `asked ${asked()} times${legible ? '' : ', the question could not be read'}`);
  await close(); press('OK');   // (at once: its helper programs may still be ending)
  ok('by hand: the browser closed, it goes on', await poll(() => version() === nextVer && /Installation process succeeded/.test(said()), 120000), version());
  await poll(() => press('Finish').pressed, 20000, 1000);
  if (hand.exitCode === null) await poll(() => hand.exitCode !== null, 20000);
  ok('by hand: the browser opens at the end', !!await poll(() => main(), 20000) && hand.exitCode === 0, `exit code ${hand.exitCode}, ${JSON.stringify(last).slice(0, 300)}`);
  if (hand.exitCode === null) execFileSync('taskkill', ['/T', '/F', '/PID', String(hand.pid)], { stdio: 'ignore' });   // (left open, it would keep every later setup out)
  await sleep(3000); await close();
}

const finish = async () => { await stopAll(); process.exit(report('update', results.every(r => r.pass) ? '' : '--- app log ---\n' + appLog())); };
setTimeout(() => { ok('finished in time', false, '20 minutes'); finish(); }, 20 * 60000).unref();
try {
  await full();
  await light();
  await broken('broken', bump(2), `throw new Error('broken on purpose');`);
  await broken('crashing', bump(3), 'process.crash();');
  await ended();
  await open();
} catch (e) { ok('no crash in the test', false, e && e.stack || e); }
await finish();
