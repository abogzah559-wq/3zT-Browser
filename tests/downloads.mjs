// The download manager's names and leftovers, with stand-ins for Chromium's download and aria2 (no browser needed).
//   node tests/downloads.mjs
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { ok, report } from './lib/report.mjs';

const require = createRequire(import.meta.url), load = Module._load, dir = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-downloads-'));
Module._load = (name, ...a) => (name === 'electron' ? { app: { getPath: () => dir, on() {} } } : load(name, ...a));
const { DownloadManager } = require('../src/downloads.js');

const at = n => path.join(dir, n), has = n => fs.existsSync(at(n)), put = (n, text = 'x') => fs.writeFileSync(at(n), text);
let atOnce = null;   // what happens while aria2 is asked to forget a finished download
const jobs = new Map(), aria = { running: () => true, available: () => true, start: async () => true, shutdown: async () => {},
  call: async (m, gid) => { if (m === 'tellStatus') return jobs.get(gid) || { status: 'active', totalLength: '9', completedLength: '3' }; if (m === 'removeDownloadResult' && atOnce) { atOnce(); atOnce = null; } return gid; } };
const dl = new DownloadManager({ app: { getPath: () => dir }, settings: { data: { dlDir: dir, dlAsk: false }, save() {} }, notify() {}, aria });
const item = name => { let p = ''; const on = {}; return { on: (k, f) => { on[k] = f; }, once: (k, f) => { on[k] = f; }, getURL: () => 'http://site.test/' + name, getURLChain: () => ['http://site.test/' + name], getFilename: () => name, getContentDisposition: () => '',
  getMimeType: () => '', getTotalBytes: () => 9, getReceivedBytes: () => 0, getState: () => 'progressing', isPaused: () => false, canResume: () => true, getETag: () => '', getLastModifiedTime: () => '', getStartTime: () => 1, setSavePath: v => { p = v; }, getSavePath: () => p, cancel() {}, pause() {}, resume() {} }; };
const start = name => { const i = item(name), rec = dl.handle(i); return { i, rec, name: path.basename(i.getSavePath()) }; };
/* a download aria2 has: Chromium's own one is gone */
const big = name => { const s = start(name), r = Object.assign(s.rec, { engine: 'aria2', path: s.i.getSavePath(), part: s.i.getSavePath() + '.part' }); dl.live.delete(r.id); dl.ariaLive.set(r.id, { gid: r.id, rec: r }); fs.writeFileSync(r.part, r.id); fs.writeFileSync(r.part + '.aria2', ''); return r; };
const stops = r => { dl.ariaLive.delete(r.id); Object.assign(r, { state: 'interrupted', canResume: true }); return r; };

const one = start('film.zip'), two = start('film.zip'), dots = start('a.tar.gz'), dots2 = start('a.tar.gz'), bare = start('README'), bare2 = start('README');
ok('the same name twice: each has a file of its own', one.name === 'film.zip' && two.name === 'film (1).zip' && dots2.name === 'a.tar (1).gz' && bare2.name === 'README (1)', [one, two, dots, dots2, bare, bare2].map(x => x.name).join(', '));
const g = big('game.zip'); ok('and while aria2 has only a part of it on the disk', start('game.zip').name === 'game (1).zip');
const h = start('map.zip').rec; Object.assign(h, { handing: true, part: at('other.zip.part') });
ok('a part that aria2 is about to begin is taken too', dl.free(at('other.zip.part')) === at('other.zip (1).part'));

/* what is cleared leaves nothing behind, what still runs stays in the list */
const broken = stops(big('left.zip')); dl.clear();
ok('clearing the list: a big download that had stopped leaves no part behind', !has('left.zip.part') && !has('left.zip.part.aria2') && !dl.get(broken.id));
ok('and its name is free again', start('left.zip').name === 'left.zip');
ok('what is still running stays in the list, with its part', !!dl.get(g.id) && !!dl.get(one.rec.id) && has('game.zip.part'));
const old = stops(big('old.zip')), runs = big('runs.zip'); dl.store.data = dl.store.data.filter(r => r !== old && r !== runs).concat(old, runs);
for (let i = 0; i < 320; i++) dl.addFile({ name: 'f' + i, path: at('f' + i), url: '' });
ok('300 downloads are kept; what falls off the end leaves no part, unless it still runs', dl.list().length === 300 && !has('old.zip.part') && has('runs.zip.part'), `${dl.list().length} in the list`);
const secret = stops(big('secret.zip')); Object.defineProperty(secret, 'partition', { value: 'p1' }); dl.forgetPartition('p1');
ok('a private window that closes: the same', !has('secret.zip.part') && !dl.get(secret.id));
const waits = big('waits.zip'); waits.paused = true; Object.defineProperty(waits, 'partition', { value: 'p2' }); dl.forgetPartition('p2'); await new Promise(r => setTimeout(r, 400));
ok('also with a big download paused in it', !has('waits.zip.part') && !dl.ariaLive.has(waits.id));
const rests = big('rests.zip'); rests.paused = true; dl.ariaLive.delete(rests.id); dl.clear();
ok('a paused big download whose engine has ended stays in the list, with its part', !!dl.get(rests.id) && has('rests.zip.part'));
/* the same file for two entries of the list: a cancelled download and the next one of that name */
const again = async (name, what) => {
  const first = big(name); await dl.ariaAction(first, 'cancel'); const second = big(name); if (second.part !== first.part) return 'not the same part';
  await what(first, second); return fs.existsSync(second.part) && fs.readFileSync(second.part, 'utf8') === second.id && !!dl.get(second.id) && !dl.get(first.id);
};
const ses = { downloadURL() {}, cookies: { get: async () => [] } }, answers = [
  await again('c1.zip', () => dl.clear()), await again('c2.zip', a => dl.ariaAction(a, 'remove', ses)), await again('c3.zip', a => dl.ariaAction(a, 'retry', ses)),
  await again('c4.zip', (a, b) => { stops(b); dl.keep(r => r !== a); }), await again('c5.zip', a => { Object.defineProperty(a, 'partition', { value: 'p3' }); dl.forgetPartition('p3'); })];
ok('a cancelled one that leaves the list does not take the next one\'s part (cleared, removed, tried again, pushed out, private window)', answers.every(x => x === true), answers.join(', '));
const pair = [big('pair.zip'), start('other.bin').rec].map(stops); Object.assign(pair[1], { engine: 'aria2', part: pair[0].part }); dl.live.delete(pair[1].id); dl.clear();
ok('two that had stopped with one part between them (lists of older versions): it goes with them', !has('pair.zip.part'));
const goes = stops(big('goes.zip')), asked = dl.ariaAction(goes, 'resume', ses); dl.clear(); await asked;
ok('going on, and the list cleared at once: it stays, with what it had', !!dl.get(goes.id) && has('goes.zip.part') && dl.ariaLive.has(goes.id));
const kept = stops(big('kept.zip')); kept.state = 'completed'; dl.clear();
ok('a finished download\'s neighbour of that name is not touched', has('kept.zip.part'));

/* a file of that name appeared meanwhile, and another download of it starts at the very end */
const last = big('end.zip'); put('end.zip', 'mine'); let third; jobs.set(last.id, { status: 'complete', totalLength: '9', completedLength: '9' }); atOnce = () => { third = start('end.zip'); };
dl.ariaWatch(); for (let i = 0; i < 60 && !third; i++) await new Promise(r => setTimeout(r, 100));
ok('three of a name at the last moment: three files', last.state === 'completed' && last.name === 'end (1).zip' && fs.readFileSync(last.path, 'utf8') === last.id && fs.readFileSync(at('end.zip'), 'utf8') === 'mine' && third.name === 'end (2).zip', `${last.name}, ${third && third.name}`);

clearInterval(dl.ariaTimer); fs.rmSync(dir, { recursive: true, force: true }); process.exit(report('downloads'));
