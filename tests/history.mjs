// The history file by itself, without the browser: what is in it after changes, deletions, and files that are held by
// another program for a moment.
//   node tests/history.mjs
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { ok, report } from './lib/report.mjs';

let shown = true; const waits = [];   // (has the browser shown a window?)
const require = createRequire(import.meta.url), dir = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-history-')), load = Module._load;
Module._load = (name, ...a) => (name === 'electron' ? { app: { getPath: () => dir, once: (n, f) => (shown ? f() : waits.push(f)) } } : load(name, ...a));
const { History } = require('../src/history.js'), file = path.join(dir, 'history.ndjson'), old = path.join(dir, 'history.json');
const sleep = ms => new Promise(r => setTimeout(r, ms)), urls = async () => { const was = shown; shown = false; const h = new History(); waits.pop(); shown = was; await h.ready; return h.list.map(x => `${x.url.slice(8)} ${x.title}`).join(', '); };
const lines = () => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).length, fresh = () => { for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f)); };
// (urls: a look only. A copy that is shown would write the file anew, later, under the next check)
/* a file another program holds: `name` of fs.promises says no for it, `times` times */
const held = (name, f, times = Infinity) => { const was = fs.promises[name]; let n = times; fs.promises[name] = async (x, ...a) => { if (x === f && n-- > 0) throw Object.assign(new Error('EBUSY ' + name), { code: 'EBUSY' }); return was(x, ...a); }; return () => { fs.promises[name] = was; }; };
const log = console.error; console.error = () => {};   // (they say so when a file is held)

let h = new History(); await h.ready; h.add('https://w/a', 'A'); h.add('https://w/b', 'B'); h.retitle('https://w/b', 'B2'); h.end();
ok('visits and a later title', await urls() === 'w/a A, w/b B2', await urls());

fresh(); h = new History(); await h.ready; for (const x of ['a', 'b', 'c']) h.add('https://w/' + x, '');
for (const x of ['b', 'a', 'c']) h.retitle('https://w/' + x, x.toUpperCase()); await h.flush(); h.retitle('https://w/a', 'A2'); h.end();
ok('pages opened together: each has its own title', await urls() === 'w/a A2, w/b B, w/c C', await urls());
fresh(); h = new History(); await h.ready; const now = Date.now; h.add('https://w/a', 'A'); h.add('https://w/b', 'B'); await h.flush(); const two = lines();
Date.now = () => now() + 61000; for (let i = 0; i < 5; i++) { h.retitle('https://w/a', `(${i}) A`); await h.flush(); } Date.now = now; h.end(); ok('one that blinks for hours behind another page writes nothing', lines() === two && await urls() === 'w/a A, w/b B', `${lines()} lines`);

fresh(); h = new History(); await h.ready; h.add('https://w/a', 'A');
for (let i = 0; i < 80; i++) { h.retitle('https://w/a', i % 2 ? 'A' : '(1) A'); await sleep(50); }
await h.flush(); const n = lines(); h.end(); ok('a title that blinks for 4 seconds: a line now and then', n <= 4 && await urls() === 'w/a A', `${n} lines`);

fresh(); h = new History(); await h.ready; h.add('https://w/a', 'A'); await h.flush();
for (let i = 0; i < 12100; i++) h.add('https://w/' + (i % 2), String(i)); await h.flush(); await sleep(50); await h.writing;
ok('a long time without closing: the file is made short again', lines() === 8000 && h.list.length === 8000, `${lines()} lines`); h.end();

fresh(); fs.writeFileSync(old, JSON.stringify([{ url: 'https://w/o1', title: 'O1', t: 1 }, { url: 'https://w/o2', title: 'O2', t: 2 }]));
let free = held('rename', old); h = new History(); await h.ready; await h.moved; ok('the old file cannot be moved away: what is in it is there', h.list.length === 2 && fs.existsSync(old));
const free2 = held('rm', old); await h.clear(); free(); free2(); h.end(); ok('cleared then: it does not come back', await urls() === '' && !fs.existsSync(old), await urls());

fresh(); fs.writeFileSync(file, Array.from({ length: 500 }, (_, i) => JSON.stringify({ url: 'https://w/' + i, title: '', t: i })).join('\n') + '\n');
free = held('readFile', file); h = new History(); await h.ready; h.add('https://w/new', 'N'); await h.remove('https://w/7'); h.end(); free();
ok('a file that cannot be read is never written over', lines() === 501, `${lines()} lines`);
free = held('readFile', file, 7); h = new History(); await h.ready; await h.remove('https://w/7'); h.end(); free(); ok('one that can be read later: only what was deleted is gone', lines() === 500 && !/w\/7"/.test(fs.readFileSync(file, 'utf8')), `${lines()} lines`);

fresh(); h = new History(); await h.ready; h.add('https://w/a', 'A'); await h.flush(); free = held('rename', file + '.tmp', 1); await h.keep(h.list); h.add('https://w/b', 'B'); await sleep(5600); free(); await h.writing; h.end();
ok('a visit while the file is tried again is in it once', await urls() === 'w/a A, w/b B', await urls());
const three = JSON.stringify([1, 2, 3].map(t => ({ url: 'https://w/o' + t, title: '', t })));
fresh(); fs.writeFileSync(old, three); shown = false; h = new History(); await h.ready; h.add('https://w/a', 'A'); await h.flush(); await sleep(50);
ok('no window yet (a version that may not start): the file of the version before is as it was', h.list.length === 4 && fs.readFileSync(old, 'utf8') === three && lines() === 1);
shown = true; for (const f of waits.splice(0)) f(); await h.moved; ok('with the first window it is taken over', lines() === 4 && !fs.existsSync(old) && fs.existsSync(old + '.bak')); h.end();
shown = false; h = new History(); await h.ready; shown = true; for (const f of waits.splice(0)) f(); await h.moved; await sleep(50); h.end(); ok('what was put aside stays for this version', fs.existsSync(old + '.bak') && lines() === 4);
for (const when of ['after the first try', 'during the first try', '']) {
  const all = !when; fresh(); fs.writeFileSync(old, three); free = held('writeFile', file + '.tmp'); const sync = fs.writeFileSync; fs.writeFileSync = (f, ...a) => { if (f === file + '.end') throw new Error('ENOSPC'); return sync(f, ...a); };
  h = new History(); await h.ready; if (when !== 'during the first try') await h.moved; if (all) await h.clear(); else await h.remove('https://w/o2'); await h.moved; h.end(); free(); fs.writeFileSync = sync; const is = await urls();
  ok(`the disk is full, and ${all ? 'the history is cleared: nothing comes back' : `one page is deleted ${when}: the others are there`}`, all ? is === '' && !fs.existsSync(old) : /o1 .*o3 /.test(is), is);
}
for (const busy of [false, true]) {
  fresh(); fs.writeFileSync(old, three); h = new History(); await h.ready; await h.moved; if (busy) { h.add('https://w/a', 'A'); h.flush(); } h.clear(); await Promise.resolve(); await Promise.resolve(); h.end(); await sleep(100);
  ok(`cleared${busy ? ' while a visit was written' : ''}, and the browser closes in the same moment: nothing comes back`, await urls() === '', await urls());
}
console.error = log; fs.rmSync(dir, { recursive: true, force: true }); process.exit(report('history'));
