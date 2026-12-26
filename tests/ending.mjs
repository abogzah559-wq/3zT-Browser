// Nothing of the person's is lost at the edges: files that cannot be read when the browser starts, Windows shut down
// with the browser open, and "Restart".
//   node tests/ending.mjs <3zT source folder with Electron>      ONLY=files,shutdown,restart
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { launch, sleep, poll, connect, freshProfile, profileDir, endProcess } from './lib/browser.mjs';
import { sidesOf, probe } from './lib/sides.mjs';
import { ok, report } from './lib/report.mjs';

const ONLY = (process.env.ONLY || 'files,shutdown,restart').split(','), [side] = sidesOf([process.argv[2]]), dir = path.join(profileDir(), 'ending');
const srv = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end(`<title>Page ${q.url}</title>${q.url}`); }); await new Promise(done => srv.listen(0, '127.0.0.1', done));
const SITE = `http://127.0.0.1:${srv.address().port}`, read = n => { try { return JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (e) { return null; } }, text = n => { try { return fs.readFileSync(path.join(dir, n), 'utf8'); } catch (e) { return ''; } };
const FLAGS = { bookmarksImported: true, favImported: true, ntpImported: true, extImported: true, mergedExt: true };
const FILES = {
  'settings.json': { lang: 'en', memorySaverMin: 0, adAllow: ['a.com', 'b.com'], perms: { 'https://meet.example': { camera: 'allow' } }, ...FLAGS },
  'session.json': { windows: [{ tabs: Array.from({ length: 12 }, (_, i) => ({ url: `${SITE}/${i}`, title: 'Tab ' + i })), active: 0 }] },
  'bookmarks.json': { children: Array.from({ length: 200 }, (_, i) => ({ title: 'B' + i, url: 'https://b.test/' + i })) }
};
const is = () => { const s = read('settings.json') || {}, t = read('session.json') || {}, b = read('bookmarks.json') || {}; return `${s.lang}, ${(s.adAllow || []).join('+')}, ${Object.keys(s.perms || {}).length} permission, ${(t.windows || []).map(w => w.tabs.length)} tabs, ${(b.children || []).length} bookmarks`; };
const WHOLE = 'en, a.com+b.com, 1 permission, 12 tabs, 200 bookmarks';
const start = (env = {}) => launch({ ...side.probe, port: 9477, profile: dir, env: { ...side.probe.env, ...env }, log: 'ending.log' });
/* the note at the bottom, if one comes */
const note = b => poll(async () => { const t = (await b.targets()).find(t => t.type === 'page' && t.url === 'about:blank'); if (!t) return null; const c = await connect(t), v = await c.ev(`(n => n && document.visibilityState === 'visible' ? n.innerText : '')(document.getElementById('note'))`); c.close(); return v || null; }, 12000, 200);

/* ---------- files that cannot be read ---------- */
if (ONLY.includes('files')) {
  freshProfile(FILES, dir); let b = start({ TZT_HELD: Object.keys(FILES).join() }); let bar = await b.toolbar(); const said = await note(b);
  ok('settings, tabs and bookmarks held by another program: it is said', /التبويبات/.test(said) && /الإعدادات/.test(said) && /المفضلة/.test(said) && /ما ضاع شي/.test(said), String(said));
  await bar.ev(`ui.send('tab', 'go', { text: '${SITE}/new', newTab: true }), ui.send('set', 'adblock', false), 1`); await sleep(1500); await bar.ev(`ui.send('tab', 'bookmark'), 1`); await sleep(2500);
  ok('  the browser works', await bar.ev('S.tabs.length') === 2 && await bar.ev('S.adblock') === false, String(await bar.ev('S.tabs.length')));
  await b.quit(); ok('  and nothing of them was lost', is() === WHOLE && !fs.readdirSync(dir).some(f => f.includes('.bad')), is());
  b = start(); bar = await b.toolbar(); await sleep(3000);
  ok('  the next start has everything again', await bar.ev('S.tabs.length') === 12 && await bar.ev('S.lang') === 'en' && !(await note(b)), String(await bar.ev('S.tabs.length')));
  await b.quit(); ok('  as it was', is() === WHOLE, is());
}
if (ONLY.includes('files')) {
  freshProfile(FILES, dir); const zeros = Buffer.alloc(text('bookmarks.json').length); fs.writeFileSync(path.join(dir, 'bookmarks.json'), zeros);
  let b = start(); const said = await note(b); await b.toolbar(); await sleep(500);
  ok('bookmarks that are not whole any more: it is said', /bookmarks/.test(said) && /\.bad/.test(said) && !/settings|tabs/.test(said), String(said));
  const bar = await b.toolbar(); await bar.ev(`ui.send('tab', 'go', { text: '${SITE}/star', newTab: true }), 1`); await sleep(1500); await bar.ev(`ui.send('tab', 'bookmark'), 1`); await b.quit();
  ok('  the old file is kept beside the new one', text('bookmarks.json.bad') === zeros.toString() && read('bookmarks.json').children.length === 1, fs.readdirSync(dir).filter(f => /bookm/.test(f)).join(', '));
  b = start(); ok('  it is said once', !(await note(b))); await b.quit();
}

/* ---------- Windows shuts down with the browser open ---------- */
if (ONLY.includes('shutdown')) {
  freshProfile({ ...FILES, 'session.json': { windows: [] } }, dir); let b = start(), bar = await b.toolbar(); await b.firstPage(); await sleep(4000);
  const go = async at => { await bar.ev(`ui.send('tab', 'go', { text: '${SITE}/${at}', newTab: true }), 1`); await poll(() => bar.ev(`S.tabs.some(t => t.title === 'Page /${at}')`), 8000, 50); };
  await go('one'); await sleep(2500);
  // asked, and somebody says no: it goes on, and what comes later is saved as always
  await probe('shutdown&what=query-session-end'); await go('two'); await sleep(2500);
  const later = (read('session.json') || { windows: [] }).windows.flatMap(w => w.tabs.map(t => t.url)); ok('a shutdown that was called off: what is opened later is saved', later.includes(SITE + '/two'), later.join(' '));
  // in the moment something was opened and changed, it ends
  await go('three'); await bar.ev(`ui.send('tab', 'bookmark'), ui.send('set', 'winY', 7), 1`); const lit = await poll(() => bar.ev('S.bookmarked'), 3000, 10);
  probe('shutdown&what=session-end&end=1').catch(() => {}); await poll(() => { try { process.kill(b.pid, 0); return false; } catch (e) { return true; } }, 15000, 100);
  const tabs = read('session.json').windows.flatMap(w => w.tabs.map(t => t.url)), line = text('history.ndjson');
  ok('Windows shuts down: the last tab, bookmark, setting and visit are there', lit && tabs.includes(SITE + '/three') && read('bookmarks.json').children.length === 201 && read('settings.json').winY === 7 && line.includes('/three'), `${tabs.length} tabs, ${read('bookmarks.json').children.length} bookmarks, winY ${read('settings.json').winY}, visit ${line.includes('/three')}`);
  await b.stop();
}

/* ---------- "Restart" ---------- */
if (ONLY.includes('restart')) {
  freshProfile(FILES, dir); const b = start(), bar = await b.toolbar(), log = path.join(profileDir(), 'closing.txt'); fs.rmSync(log, { force: true }); await b.firstPage(); await sleep(3000);
  // (a small window of a website that asks before it is left: it is asked about once, and does not hold the restart up after a yes)
  await bar.ev(`ui.send('tab', 'go', { text: '${SITE}/opens', newTab: true }), 1`); const page = await connect(await b.find('/opens')); await page.ev(`open('/asks', 'small', 'width=400,height=300'), 1`, true); page.close();
  const small = await connect(await b.find('/asks')); await small.ev(`document.body.append(document.createElement('input')), document.querySelector('input').focus(), addEventListener('beforeunload', e => e.preventDefault()), 1`, true); for (const type of ['mousePressed', 'mouseReleased']) await small.send('Input.dispatchMouseEvent', { type, x: 60, y: 20, button: 'left', clickCount: 1 }); small.close();
  await probe('closing&file=' + encodeURIComponent(log)); const main = async () => ((await probe('read').catch(() => null)) || { processes: [] }).processes.filter(p => p.type === 'Browser').map(p => p.pid)[0], was = await main();
  await bar.ev(`ui.send('misc', 'relaunch'), 1`); const asks = await poll(() => bar.ev(`(b => b ? (b.click(), 1) : 0)(document.querySelector('dialog.ask button'))`), 5000, 100); const now = await poll(async () => { const p = await main(); return p && p !== was ? p : 0; }, 40000, 500);
  const again = now && await b.toolbar(), n = again && await poll(async () => (await again.ev('S.tabs.length')) >= 12 && 12, 20000, 300);
  ok('Restart: unsaved text in a small window is asked about', asks === 1); ok('Restart: it closes the way it always does, and is back with its tabs', !!now && n === 12 && /before-quit will-quit quit/.test(fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : ''), `${now ? 'back' : 'not back'}, ${n} tabs, ${fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : 'closed without a word'}`);
  if (now) endProcess(now); await sleep(1000); await b.stop();
}
srv.close(); process.exit(report('ending'));
