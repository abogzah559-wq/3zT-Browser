// Somebody on an older release gets this one (Windows, GitHub Actions only).
//   node tests/upgrade.mjs <older setup.exe> <this version's setup.exe> <its 3zT-app.json>
//
// The older release is installed and used: history, bookmarks, a session, settings, an extension, a download that is
// still running. It then finds this version on a stand-in for the release page, with its own code. Afterwards the new
// version opens, everything is still there, the download can be continued, and nothing of removed code is left.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { sleep, poll } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { ok, report, results } from './lib/report.mjs';
import { DIR, EXE, PROFILE, TEMP, json, version, updateFile, appLog, setup, start, ev, opened, close, stopAll, main, release, pending } from './lib/installed.mjs';

const [oldSetup, newSetup, appJson] = process.argv.slice(2), NEW = json(appJson).version;
const FILES = ['history.json', 'bookmarks.json', 'session.json', 'settings.json', 'downloads.json', 'favicons.json'];
// the history file as the browser reads it: a line marked "again" is a new time or title of the visit before it, and the last 8,000 visits count
const lines = f => { try { return fs.readFileSync(path.join(PROFILE, f), 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x)).reduce((list, { again, ...x }) => { const was = again && list.slice(-20).findLast(v => v.url === x.url); if (was) Object.assign(was, { t: x.t || was.t, title: x.title || was.title }); else list.push(x); return list; }, []).slice(-8000); } catch (e) { return null; } };
const read = () => ({ ...Object.fromEntries(FILES.map(f => [f.replace('.json', ''), json(path.join(PROFILE, f))])), history: lines('history.ndjson') || json(path.join(PROFILE, 'history.json')) });
const desktop = execFileSync('powershell', ['-NoProfile', '-Command', "[Environment]::GetFolderPath('Desktop'); [Environment]::GetFolderPath('Programs')"]).toString().trim().split(/\r?\n/);
const reg = k => { try { return execFileSync('reg', ['query', k, '/s'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch (e) { return ''; } };
const files = dir => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.relative(dir, path.join(f.parentPath, f.name)).replaceAll('\\', '/')).sort();

/* pages for the session, and a file that arrives slowly until `fast` is set */
const DATA = crypto.randomBytes(12 << 20); let fast = false;
const site = http.createServer((q, r) => {
  if (!q.url.startsWith('/slow.bin')) { r.setHeader('Content-Type', 'text/html'); return r.end(`<!doctype html><title>Page ${q.url}</title><h1>${q.url}</h1>`); }
  const from = +(/bytes=(\d+)/.exec(q.headers.range || '') || [0, 0])[1], to = +(/bytes=\d+-(\d+)/.exec(q.headers.range || '') || [0, DATA.length - 1])[1];
  r.writeHead(q.headers.range ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="slow.bin"', 'Accept-Ranges': 'bytes', ETag: '"one"', 'Last-Modified': 'Thu, 01 Jan 2026 00:00:00 GMT', 'Content-Length': to - from + 1, ...(q.headers.range ? { 'Content-Range': `bytes ${from}-${to}/${DATA.length}` } : {}) });
  let i = from; const step = () => { if (r.destroyed) return; const n = fast ? 1 << 20 : 16384; r.write(DATA.subarray(i, Math.min(i + n, to + 1))); i += n; if (i > to) r.end(); else setTimeout(step, fast ? 1 : 2000); }; step();
});
await new Promise(r => site.listen(8791, '127.0.0.1', r));
const SITE = 'http://127.0.0.1:8791';

async function run() {
  /* ---------- the older release, in use ---------- */
  setup(oldSetup);
  const OLD = version(), name = `${OLD} to ${NEW}`;
  ok(`${name}: the older release is installed`, !!OLD && OLD !== NEW, OLD);
  const saved = path.join(TEMP, 'downloads'), dir = path.join(TEMP, 'heavy');
  await makeProfile('heavy', { dir, site: SITE, active: SITE + '/active', tabs: 8, settings: { dlAsk: false, dlDir: saved, memorySaverMin: 30, adAllow: ['example.org'], sbCats: ['sponsor', 'intro'], ytClean: { shorts: true }, ambient: true, bookmarksImported: true, favImported: true, ntpImported: true, extImported: true, mergedExt: true } });
  const ext = path.join(dir, 'extensions', 'marker'); fs.mkdirSync(ext, { recursive: true }); fs.mkdirSync(saved, { recursive: true });
  fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Marker', version: '1.0', content_scripts: [{ matches: ['http://127.0.0.1/*'], js: ['mark.js'] }] }));
  fs.writeFileSync(path.join(ext, 'mark.js'), 'document.documentElement.dataset.marker = "here";');
  fs.rmSync(PROFILE, { recursive: true, force: true }); fs.cpSync(dir, PROFILE, { recursive: true });
  const st = json(path.join(PROFILE, 'settings.json')); st.extensions = [path.join(PROFILE, 'extensions', 'marker')]; fs.writeFileSync(path.join(PROFILE, 'settings.json'), JSON.stringify(st));
  fs.writeFileSync(path.join(PROFILE, 'ambient-light.json'), '{"a":1}');

  const rel = await release(NEW, { setup: newSetup, app: appJson });
  start(9341, rel.env);
  ok(`${name}: the older release opens`, !!await opened(9341, 90000), appLog(4));
  const marked = await poll(() => ev(9341, SITE + '/active', 'document.documentElement.dataset.marker'), 30000);
  ok(`${name}: its extension works`, marked === 'here', String(marked));
  // two shortcuts are taken off the new tab page with their ✕: up to 0.25.0 that only hid them, the bookmarks stayed; since then it deletes them
  const page = 'newtab/newtab.html', newTab = async port => { await ev(port, 'ui/toolbar.html', `ui.send('tab', 'new'), 1`); return poll(() => ev(port, page, `typeof loadTiles === 'function' && document.querySelectorAll('#tiles .tile[href^=http]').length > 5`), 20000, 300); };
  const away = () => ev(9341, page, `(l => { const n = l.slice(0, 2).map(t => norm(t.href)); l.slice(0, 2).forEach(t => t.querySelector('.x').click()); return JSON.stringify([n, S.hidden]); })([...document.querySelectorAll('#tiles .tile[href^=http]')])`).then(r => JSON.parse(r || '[]'));
  const shown = await newTab(9341), [hidden, kept] = shown ? await away() : [];
  const hides = OLD.localeCompare('0.25.1', 'en', { numeric: true }) < 0, off = () => { const marks = JSON.stringify(json(path.join(PROFILE, 'bookmarks.json')) || hidden); return (hidden || []).filter(u => !marks.includes(u.replace(/^https?:\/\//, ''))); };
  await sleep(1500); if (!hides) await poll(() => off().length === 2, 10000); const struck = off();
  ok(`${name}: two shortcuts are ${hides ? 'hidden' : 'deleted'}`, !!hidden && hidden.length === 2 && (hides ? JSON.stringify(hidden) === JSON.stringify(kept) && !struck.length : !kept.length && struck.length === 2), JSON.stringify([shown, hidden, kept, struck]));
  await ev(9341, 'ui/toolbar.html', `ui.send('tab', 'close', S.activeId), 1`); await sleep(1000);
  await ev(9341, SITE + '/active', `location.href = '/slow.bin', 1`);   // (a download leaves the page where it is)
  const dl = await poll(() => (json(path.join(PROFILE, 'downloads.json')) || []).find(d => d.url.endsWith('/slow.bin') && d.received > 0), 40000);
  ok(`${name}: a download is running`, !!dl && dl.state === 'progressing', dl ? `${dl.received} of ${dl.total}` : 'not in the list');
  const pend = await pending(NEW);
  // (the same Electron and program file: the app folder alone)
  const was = json(path.join(DIR, 'resources', 'app', 'package.json')), light = `${was.devDependencies.electron}+exe${was.exeGen || 1}` === json(appJson).electron && was.version !== '0.12.0';
  ok(`${name}: finds this version, downloads and verifies it (${light ? 'light update' : 'full setup'})`, !!pend && (pend.kind === 'app') === light, pend ? pend.kind || 'full setup' : 'no pending.json; ' + appLog());
  await sleep(2000);
  ok(`${name}: the older release closes`, !!await close());
  const before = read();   // (what the older release left when it closed)

  /* ---------- this version ---------- */
  await poll(() => !fs.existsSync(updateFile('installing.lock')) && version() === NEW, 180000);
  ok(`${name}: installed by closing the browser`, version() === NEW, `app ${version()}`);
  await sleep(3000); fast = true;
  if (!main()) start(9342);
  ok(`${name}: opens`, !!await opened(9342, 90000), appLog(4));
  const note = await poll(() => ev(9342, 'ui/toolbar.html', 'typeof updateInfo !== "undefined" && updateInfo ? updateInfo.to : ""'), 30000, 300);
  ok(`${name}: shows the "updated" note`, note === NEW, String(note));
  const again = await poll(() => ev(9342, SITE + '/active', 'document.documentElement.dataset.marker'), 30000);
  ok(`${name}: the session is back and the extension works`, again === 'here', String(again));
  const tabs = JSON.parse(await ev(9342, 'ui/toolbar.html', 'JSON.stringify(S.tabs.map(t => t.url))') || '[]'), had = before.session.windows.flatMap(w => w.tabs.map(t => t.url));
  ok(`${name}: every tab is back`, had.length >= 8 && had.every(u => tabs.includes(u)), `${tabs.length} of ${had.length}`);
  // (nobody but the person deletes what was hidden before: it stays hidden, with the two buttons for it in the page's panel; what was deleted stays deleted)
  await newTab(9342); await sleep(1500);
  const still = JSON.parse(await ev(9342, page, `$('panel').hidden && $('gear').click(), JSON.stringify([S.hidden, [...document.querySelectorAll('#tiles .tile[href^=http]')].map(t => norm(t.href)), $('scOld').hidden])`) || '[[],[],true]');
  ok(`${name}: what was ${hides ? 'hidden stays hidden, and is not deleted' : 'deleted stays deleted'}`, JSON.stringify(still[0]) === JSON.stringify(hides ? hidden : []) && still[1].length > 5 && !hidden.some(u => still[1].includes(u)) && still[2] === !hides, JSON.stringify([still[0], still[1].length, still[2]]));
  await ev(9342, 'ui/toolbar.html', `ui.send('tab', 'close', S.activeId), 1`);
  // the download goes on (the releases without aria2 delete what they had when they close: then from the beginning,
  // as a new entry in place of the old one)
  await ev(9342, 'ui/toolbar.html', `ui.send('tab','go',{text:'3zt://downloads',newTab:true}), 1`);
  await poll(() => ev(9342, 'newtab/downloads.html', `tzt.dlAct('${dl && dl.id}', 'resume').then(() => 1)`), 15000);
  const done = await poll(() => { const d = (json(path.join(PROFILE, 'downloads.json')) || []).find(x => dl && x.url === dl.url); return d && d.state === 'completed' ? d : null; }, 60000);
  const there = !!done && fs.existsSync(done.path), whole = there && fs.readFileSync(done.path).equals(DATA); if (done && !there) await sleep(3000);
  ok(`${name}: the download continues and is complete`, whole, done ? (there ? `${fs.statSync(done.path).size} bytes` : `not there; 3 s later: ${fs.readdirSync(saved)}; ${JSON.stringify(json(path.join(PROFILE, 'downloads.json')).slice(0, 2))}`.slice(0, 900)) : JSON.stringify((json(path.join(PROFILE, 'downloads.json')) || [])[0]).slice(0, 300));
  await sleep(22000);   // (work left for after the start: the settings of removed features go 20 s in)
  await close();

  const after = read(), has = (a, b, key) => { const s = new Set(b.map(x => JSON.stringify(key(x)))); return a.filter(x => !s.has(JSON.stringify(key(x)))); };
  const lost = has(before.history, after.history, h => [h.url, h.t]);
  // (it holds 8,000 entries: the pages opened since push the oldest ones out)
  for (let n = 0; n < 20 && lost.length && lost[0].t < after.history[0].t; n++) lost.shift();
  // (the page open last is opened again: its entry stays and gets the new time)
  const newest = before.history.at(-1); if (lost.at(-1) === newest && after.history.some(h => h.url === newest.url && h.t > newest.t)) lost.pop();
  ok(`${name}: history is complete`, before.history.length >= 7900 && after.history.length === before.history.length && !lost.length, `${before.history.length} before, ${after.history.length} after, ${lost.length} lost${lost.length ? ': ' + JSON.stringify(lost.slice(0, 3)) : ''}`);
  ok(`${name}: bookmarks are the same`, JSON.stringify(before.bookmarks) === JSON.stringify(after.bookmarks) && JSON.stringify(after.bookmarks).length > 20000);
  ok(`${name}: site icons are still there`, Object.keys(before.favicons).filter(k => !(k in after.favicons)).length === 0, `${Object.keys(after.favicons).length}`);
  const gone = has(before.downloads, after.downloads, d => [d.url, d.name]);
  ok(`${name}: the download list is complete`, before.downloads.length > 200 && !gone.length, `${after.downloads.length} entries, ${gone.length} lost`);
  // (counters and the window's place change with use; what this version removed or did again is named here)
  const own = new Set(['adBlockedTotal', 'bounds', 'maximized', 'ambient', 'registeredExe', 'extPatchLevel']);
  // (what Chromium says of itself is learned again by each version of Chromium)
  const chromium = s => (s.settings.clientHints || {}).chrome; if (chromium(before) && chromium(after) && chromium(before) !== chromium(after)) own.add('clientHints');
  const changed = Object.keys(before.settings).filter(k => !own.has(k) && JSON.stringify(before.settings[k]) !== JSON.stringify(after.settings[k]));
  ok(`${name}: settings are the same`, !changed.length, changed.map(k => `${k}: ${JSON.stringify(before.settings[k])} -> ${JSON.stringify(after.settings[k])}`).join('\n'));
  ok(`${name}: nothing is left of the removed ambient light`, !('ambient' in after.settings) && !fs.existsSync(path.join(PROFILE, 'ambient-light.json')));

  /* ---------- the installation ---------- */
  const want = Object.keys(json(appJson).files).sort(), is = files(path.join(DIR, 'resources', 'app'));
  ok(`${name}: the app folder holds this version's files and nothing else`, JSON.stringify(want) === JSON.stringify(is), [...is.filter(f => !want.includes(f)).map(f => '+' + f), ...want.filter(f => !is.includes(f)).map(f => '-' + f)].slice(0, 20).join(' '));
  ok(`${name}: shortcuts and the registration as a browser`, desktop.every(d => fs.existsSync(path.join(d, '3zT.lnk'))) && reg('HKCU\\Software\\Clients\\StartMenuInternet\\3zT Browser').includes(EXE) && reg('HKCU\\Software\\RegisteredApplications').includes('3zT Browser'));
  rel.close();
}
const finish = async () => { await stopAll(); process.exit(report('upgrade', results.every(r => r.pass) ? '' : '--- app log ---\n' + appLog(25))); };
setTimeout(() => { ok('finished in time', false, '18 minutes'); finish(); }, 18 * 60000).unref();
try { await run(); } catch (e) { ok('no crash in the test', false, e && e.stack || e); }
await finish();
