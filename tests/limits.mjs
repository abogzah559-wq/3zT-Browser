// Lists that live as long as the browser have an end, and what is cleared is gone (no browser needed).
//   node tests/limits.mjs
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { ok, report } from './lib/report.mjs';

const require = createRequire(import.meta.url), load = Module._load, dir = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-limits-'));
Module._load = (name, ...a) => (name === 'electron' ? { app: { getPath: () => dir, getAppMetrics: () => [], getVersion: () => '0' }, ipcMain: { handle: (name, f) => { asked[name] = f; } }, powerMonitor: { getSystemIdleTime: () => (looks++, away) }} : load(name, ...a));
const asked = {}, sleep = ms => new Promise(r => setTimeout(r, ms)); let looks = 0, away = 100, questions = 0, answer;
const Kept = require('../src/kept.js');

const k = new Kept(200); for (let i = 0; i < 100000; i++) k.set('k' + i, i);
ok('a list with a limit keeps the newest, and no more', k.size === 200 && k.get('k99999') === 99999 && !k.has('k99799'), `${k.size} left of 100000`);

k.set('again', 1); for (let i = 0; i < 199; i++) k.set('other' + i, i); k.set('again', 2); k.set('more', 1);
ok('and what is put in again counts as new', k.get('again') === 2 && k.size === 200, k.has('again') ? 'still there' : 'gone');

/* the rules for cookie popups: a file that cannot be read once is not the end of it */
{ const { readFile } = fs.promises, { warn } = console, AC = require('../src/autoconsent.js'); let tries = 0; const want = () => AC.forPage('https://site.test/').then(r => (r ? r.rules : 'none'));
  console.warn = () => {}; fs.promises.readFile = async f => { if (!tries++) throw new Error('busy'); return f.endsWith('.js') ? 'module.exports = { filterCompactRules: () => ["one"] }' : f.endsWith('.br') ? brotliCompressSync('[]') : '[]'; };
  const got = [await want(), await want()]; fs.promises.readFile = readFile; console.warn = warn;
  ok('cookie popups: the next page has its rules after a file could not be read', String(got) === 'none,one', got.join(', ')); }

/* what a server says about a video is kept for a while; that it is in trouble is not */
const { sbSegments, rydVotes } = require('../src/features.js'), web = { fetch: async () => { questions++; return answer; } }, ask = async (f, status, ok = false) => { questions = 0; answer = { ok, status, json: async () => ({ dislikes: 5, likes: 7 }) }; const v = await f(); await f(); return [questions, JSON.stringify(v)].join(' '); };
const said = []; for (const f of [n => () => sbSegments('abcdefghij' + n, ['sponsor'], web), n => () => rydVotes('abcdefghij' + n, web)]) said.push(await ask(f(1), 503), await ask(f(1), 429), await ask(f(1), 404), await ask(f(2), 200, true));
ok('a server in trouble is asked again the next time, one with an answer is not', said.join() === '2 [],2 [],1 [],1 [],2 null,2 null,1 null,1 {"dislikes":5,"likes":7}', said.join());

/* a page that waits for somebody to come back: looked for while it waits, and no longer */
require('../src/presence.js')({ internalPage: () => true }); let came = 0; const page = { url: 'new', isDestroyed: () => false, getURL() { return this.url; } }, waits = () => asked['user:back']({ sender: page }).then(() => { came++; });
waits(); await sleep(450); const seen = looks; away = 0; await sleep(250); looks = 0; await sleep(300); ok('somebody comes back: the page is told, and nobody is looked for any more', seen >= 3 && came === 1 && !looks, `${seen} looks`);
away = 100; waits(); await sleep(250); page.url = 'https://site.test/'; await sleep(250); looks = 0; await sleep(350); ok('the page goes on to a website with nobody there: the same', !looks, `${looks} looks`);

/* sleeping tabs: what is kept of a tab's pages, in memory and for the session file */
const opened = [], { trail, fromTrail, forget, wake } = require('../src/tabsleep.js')({ tabs: () => opened, destroy() {}, fast: true, isNewtab: u => u === 'new', newtab: 'new' });
const pages = (n, index) => ({ entries: Array.from({ length: n }, (_, i) => ({ url: 'https://site.test/' + i, title: 'Page ' + i, pageState: 'typed text' })), index });
// a stand-in for a tab's own list of pages
const view = p => ({ webContents: { isDestroyed: () => false, navigationHistory: { length: () => p.entries.length, getAllEntries: () => p.entries, getEntryAtIndex: i => p.entries[i], getActiveIndex: () => p.index, removeEntryAtIndex: i => { p.entries.splice(i, 1); if (i < p.index) p.index--; return true; } } } });
const tab = (o, isPrivate) => { const t = { win: { private: !!isPrivate, pushState() {} }, ...o }; opened.push(t); return t; };

const long = tab({ view: view(pages(50, 25)) }), t = trail(long);
ok('ten pages each way go into the session file', t.list.length === 21 && t.list[t.at].url === 'https://site.test/25', `${t.list.length} of 50`);
ok('only their address and title', !JSON.stringify(t).includes('typed'));
const far = pages(3, 1); far.entries[0].url += '?' + 'x'.repeat(5000); const cut = trail(tab({ view: view(far) }));
ok('an address too long for the file is left out, never cut', cut.list.length === 2 && cut.list[cut.at].url === 'https://site.test/1');
const back = tab({}); fromTrail(back, t); ok('and come back from it', back.pages.entries.length === 21 && back.pages.entries[back.pages.index].url === 'https://site.test/25');

const live = pages(6, 3), awake = tab({ view: view(live) }), asleep = tab({ pages: pages(6, 3), trail: null }), secret = pages(6, 3); tab({ view: view(secret) }, true); trail(awake);
forget('https://site.test/1');
const has = (p, i) => p.entries.some(x => x.url === 'https://site.test/' + i);
ok('a page deleted from the history is gone from open and sleeping tabs', !has(live, 1) && !has(asleep.pages, 1) && live.entries.length === 5 && asleep.pages.entries.length === 5 && !JSON.stringify([trail(awake), trail(asleep)]).includes('test/1"'));
ok('they stay on the page they were on', live.entries[live.index].url === 'https://site.test/3' && asleep.pages.entries[asleep.pages.index].url === 'https://site.test/3');
forget('https://site.test/3'); ok('also when that one is deleted', has(live, 3) && has(asleep.pages, 3));
forget(); ok('the history cleared: only the page they are on is left', live.entries.length === 1 && has(live, 3) && asleep.pages.entries.length === 1 && has(asleep.pages, 3) && !trail(awake) && !trail(asleep));
ok('private windows have nothing to do with it', secret.entries.length === 6);

const woken = tab({ url: 'https://site.test/2', title: 'Page crashed, reload it', pages: pages(4, 2) }); let restored = 0;
wake(woken, { navigationHistory: { restore: async () => { restored++; } } }, () => { throw new Error('opened anew'); });
ok('a tab that had crashed wakes with the title of its page', restored === 1 && woken.title === 'Page 2', woken.title);

fs.rmSync(dir, { recursive: true, force: true }); process.exit(report('limits'));
