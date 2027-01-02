// The download manager's names and leftovers, with stand-ins for Chromium's download and aria2 (no browser needed).
//   node tests/downloads.mjs
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { ok, report } from './lib/report.mjs';

const require = createRequire(import.meta.url), load = Module._load, dir = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-downloads-'));
Module._load = (name, ...a) => (name === 'electron' ? { app: { getPath: () => dir, on() {} } } : load(name, ...a));
const { DownloadManager } = require('../src/downloads.js');

const list = () => fs.readdirSync(dir), at = n => path.join(dir, n), has = n => fs.existsSync(at(n)), put = (n, text = 'x') => fs.writeFileSync(at(n), text);
let atOnce = null;   // what happens while aria2 is asked to forget a finished download
const jobs = new Map(), aria = { running: () => true, available: () => true, start: async () => true, shutdown: async () => {},
  call: async (m, gid) => { if (m === 'tellStatus') return jobs.get(gid) || { status: 'active', totalLength: '9', completedLength: '3' }; if (m === 'removeDownloadResult' && atOnce) { atOnce(); atOnce = null; } return gid; } };
const dl = new DownloadManager({ app: { getPath: () => dir }, settings: { data: { dlDir: dir, dlAsk: false }, save() {} }, notify() {}, aria });
const item = name => { let p = ''; const on = {}; return { on: (k, f) => { on[k] = f; }, once: (k, f) => { on[k] = f; }, getURL: () => 'http://site.test/' + name, getURLChain: () => ['http://site.test/' + name], getFilename: () => name, getContentDisposition: () => '',
  getMimeType: () => '', getTotalBytes: () => 9, getReceivedBytes: () => 0, getState: () => 'progressing', isPaused: () => false, canResume: () => true, getETag: () => '', getLastModifiedTime: () => '', getStartTime: () => 1, setSavePath: v => { p = v; }, getSavePath: () => p, cancel() {}, pause() {}, resume() {} }; };
const start = name => { const i = item(name), rec = dl.handle(i); return { i, rec, name: path.basename(i.getSavePath()) }; };
/* a download aria2 has: Chromium's own one is gone */
const big = name => { const s = start(name), r = Object.assign(s.rec, { engine: 'aria2', path: s.i.getSavePath(), part: s.i.getSavePath() + '.part' }); dl.live.delete(r.id); dl.ariaLive.set(r.id, { gid: r.id, rec: r }); fs.writeFileSync(r.part, r.id); fs.writeFileSync(r.part + '.aria2', 'what is left'); return r; };
const stops = r => { dl.ariaLive.delete(r.id); Object.assign(r, { state: 'interrupted', canResume: true }); return r; };

const one = start('film.zip'), two = start('film.zip'), dots = start('a.tar.gz'), dots2 = start('a.tar.gz'), bare = start('README'), bare2 = start('README');
ok('the same name twice: each has a file of its own', one.name === 'film.zip' && two.name === 'film (1).zip' && dots2.name === 'a.tar (1).gz' && bare2.name === 'README (1)', [one, two, dots, dots2, bare, bare2].map(x => x.name).join(', '));
const g = big('game.zip'); ok('and while aria2 has only a part of it on the disk', start('game.zip').name === 'game (1).zip');
const soon = { id: 'x', part: at('other.zip.part') }; dl.beginning.add(soon);
ok('a part that aria2 is about to begin is taken too', dl.free(at('other.zip.part')) === at('other.zip (1).part')); dl.beginning.delete(soon);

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
const rests = big('rests.zip'); rests.paused = true; dl.ariaLive.delete(rests.id); dl.clear();
ok('a paused big download whose engine has ended stays in the list, with its part', !!dl.get(rests.id) && has('rests.zip.part'));
/* the same file for two entries of the list: a cancelled download and the next one of that name */
const again = async (name, what) => {
  const first = big(name), had = first.part; await dl.ariaAction(first, 'cancel'); const second = big(name); if (second.part !== had) return 'not the same part';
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
const cut = stops(big('cut.zip')), late = dl.ariaAction(cut, 'resume', ses); await dl.ariaAction(cut, 'cancel', ses); await late;
ok('told to go on and cancelled at once: aria2 does not go on with it', cut.state === 'cancelled' && !dl.ariaLive.has(cut.id) && !has('cut.zip.part') && !dl.beginning.size);
const alone = big('alone.zip'); Object.defineProperty(alone, 'partition', { value: 'p4' }); dl.forgetPartition('p4'); const goesOn = has('alone.zip.part'); jobs.set(alone.id, { status: 'error', totalLength: '9', completedLength: '3' }); dl.ariaWatch(); await new Promise(r => setTimeout(r, 1500));
ok('a private window\'s download that breaks off after the window was closed leaves nothing', goesOn && !has('alone.zip.part'));
const waits = big('waits.zip'); waits.paused = true; Object.defineProperty(waits, 'partition', { value: 'p5' }); dl.forgetPartition('p5'); await new Promise(r => setTimeout(r, 400));
ok('nor does one that is paused when the window closes', !has('waits.zip.part') && !dl.ariaLive.has(waits.id));

/* aria2 is being given a download that is cancelled and left the list meanwhile, and the same file is asked for again */
{ let let1, first = true, beganAt = []; const call = aria.call; aria.call = async (m, a, o) => { if (m === 'addUri') { beganAt.push(o.out); if (first) { first = false; await new Promise(r => { let1 = r; }); return 'g1'; } put(o.out, o.out); return 'g2'; } return call(m, a); };
  const s = { getUserAgent: () => '', cookies: ses.cookies }, a = start('hand.zip'), state = { a: 'progressing' }; a.i.getState = () => state.a; a.rec.path = a.i.getSavePath();
  const one1 = dl.handOff(a.i, a.rec, { ses: s }); await new Promise(r => setTimeout(r, 50)); state.a = 'cancelled'; dl.live.delete(a.rec.id); dl.remove(a.rec.id);
  const b = start('hand.zip'); b.rec.path = b.i.getSavePath(); await dl.handOff(b.i, b.rec, { ses: s }); let1(); await one1;
  ok('a download cancelled while aria2 was being given it does not take the next one\'s part', b.rec.engine === 'aria2' && beganAt[0] !== beganAt[1] && has(path.basename(b.rec.part)) && !dl.beginning.size, beganAt.join(', ')); aria.call = call; dl.ariaLive.delete(b.rec.id); }

/* a stopped download whose name another one's file has now */
{ const asks = [], s = { downloadURL: u => asks.push('again'), createInterruptedDownload: () => asks.push('inside it') }, stop = start('report.pdf').rec; Object.assign(stop, { state: 'interrupted', path: at('report.pdf') }); dl.live.delete(stop.id);
  put('report.pdf', 'half'); dl.resumeLater(stop, s); dl.addFile({ name: 'report.pdf', path: at('report.pdf'), url: '' }); if (!dl.get(stop.id)) dl.store.data.unshift(stop); dl.resumeLater(stop, s);
  ok('going on with a stopped download never writes into another one\'s finished file', asks.join() === 'inside it,again', asks.join());
  /* finished once, its file deleted by hand, downloaded again and broken off half way */
  asks.length = 0; dl.addFile({ name: 'again.pdf', path: at('again.pdf'), url: '' }); const half = start('again.pdf').rec; Object.assign(half, { state: 'interrupted', path: at('again.pdf') }); dl.live.delete(half.id); put('again.pdf', 'half'); dl.resumeLater(half, s);
  ok('an older entry of that name does not make it start from the beginning', asks.join() === 'inside it', asks.join()); }
/* aria2 says that a download broke off, just after it was cancelled */
{ const call = aria.call, r = big('late.zip'); let answer; aria.call = async (m, a) => { if (m === 'tellStatus' && a === r.id) return new Promise(y => { answer = () => y({ status: 'error', totalLength: '9', completedLength: '3' }); }); return call(m, a); };
  dl.ariaWatch(); while (!answer) await new Promise(y => setTimeout(y, 50)); await dl.ariaAction(r, 'cancel'); answer(); await new Promise(y => setTimeout(y, 100)); aria.call = call;
  ok('a cancelled download stays cancelled when aria2\'s answer comes late', r.state === 'cancelled' && !has('late.zip.part'), r.state); }
/* the browser closes */
{ const mine = big('mine.zip'), shut = big('shut.zip'), whole = big('whole.zip'); for (const r of [shut, whole]) Object.defineProperty(r, 'partition', { value: 'p6' }); Object.assign(whole, { total: 9, received: 9 }); await dl.stopAll();
  ok('closing the browser: a private window\'s unfinished download leaves nothing, the others stay to go on', has('mine.zip.part') && has('whole.zip.part') && !has('shut.zip.part')); for (const r of [mine, shut, whole]) dl.ariaLive.delete(r.id);
  const last = big('last.zip'); last.paused = true; Object.defineProperty(last, 'partition', { value: 'p7' }); dl.forgetPartition('p7'); await dl.stopAll();   // (its window was the last one: the browser closes at once)
  ok('nor does one that was paused in the last window', !has('last.zip.part') && !has('last.zip.part.aria2') && !dl.dropping.size); }
const kept = stops(big('kept.zip')); kept.state = 'completed'; dl.clear();
ok('a finished download\'s neighbour of that name is not touched', has('kept.zip.part'));

/* a file of that name appeared meanwhile, and another download of it starts at the very end */
const last = big('end.zip'); put('end.zip', 'mine'); let third; jobs.set(last.id, { status: 'complete', totalLength: '9', completedLength: '9' }); atOnce = () => { third = start('end.zip'); };
dl.ariaWatch(); for (let i = 0; i < 60 && !third; i++) await new Promise(r => setTimeout(r, 100));
ok('three of a name at the last moment: three files', last.state === 'completed' && last.name === 'end (1).zip' && fs.readFileSync(last.path, 'utf8') === last.id && fs.readFileSync(at('end.zip'), 'utf8') === 'mine' && third.name === 'end (2).zip', `${last.name}, ${third && third.name}`);

/* the disk was full: aria2's notes then speak of parts that are not in the file */
{ const call = aria.call, left = []; aria.call = async (m, a, o) => { if (m !== 'addUri') return call(m, a); left.push(has(path.basename(o.out))); return 'g' + left.length; };
  const breaks = async (name, code, text) => { const r = big(name); put(name + '.part.aria2', 'notes'); jobs.set(r.id, { status: 'error', totalLength: '9', completedLength: '3', errorCode: code, errorMessage: text }); dl.ariaWatch(); for (let i = 0; i < 40 && r.state !== 'interrupted'; i++) await new Promise(y => setTimeout(y, 50)); return r; };
  const gone = r => !has(r.name + '.part') && !has(r.name + '.part.aria2'), first = await breaks('first.zip', '9', 'Write disk cache flush failure index=1'); ok('what a full disk left unfinished is taken away at once', gone(first) && dl.get(first.id).state === 'interrupted');
  { const later = big('first.zip'); later.path = first.path; later.part = first.path + '.part'; put('first.zip.part', 'the later one'); put('first.zip.part.aria2', 'notes'); Object.assign(first, { part: later.part }); aria.call = async (m, a, o) => { if (m !== 'addUri') return call(m, a); later.beside = o.out; return 'g0'; };
    await dl.ariaAction(first, 'resume', ses); ok('going on with it leaves a later one of the same name alone', fs.readFileSync(later.part, 'utf8') === 'the later one' && later.beside !== path.basename(later.part), later.beside); for (const r of [first, later]) dl.ariaLive.delete(r.id); }
  aria.call = async (m, a, o) => { if (m !== 'addUri') return call(m, a); left.push(path.basename(o.out) + ' ' + has(path.basename(o.out))); return 'g' + left.length; };
  const full = await breaks('full.zip', '9', 'Write disk cache flush failure index=12'), net = await breaks('net.zip', '6', 'Network problem has occurred.'), was = stops(big('was.zip')); was.error = 'Write disk cache flush failure index=3'; put('was.zip.part.aria2', 'notes');
  for (const r of [full, net, was]) await dl.ariaAction(r, 'resume', ses); aria.call = call;
  const del = fs.unlinkSync; fs.unlinkSync = f => { if (/held\.zip\.part$/.test(f)) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return del(f); }; const kept = await breaks('held.zip', '9', 'Write disk cache flush failure index=1'); fs.unlinkSync = del;
  await dl.ariaAction(kept, 'remove'); ok('a part another program held in that moment goes with its entry', gone(kept)); dl.ariaLive.delete(kept.id);
  ok('stopped by a full disk: it begins again, where a network that broke off is gone on from', left.toSorted().join() === 'full.zip.part false,net.zip.part true,was.zip.part false' && !full.torn && !was.torn, left.join()); for (const r of [full, net, was]) dl.ariaLive.delete(r.id); }
/* aria2 is about to end because everything is paused, and one of them is told to go on in that moment */
{ const call = aria.call, end = aria.shutdown, timer = globalThis.setTimeout; let ended = 0; aria.shutdown = async () => { ended++; }; for (const r of dl.list()) r.paused = true;
  const r = big('sleepy.zip'); globalThis.setTimeout = (f, ms, ...a) => timer(f, ms === 45000 ? 60 : ms, ...a);
  aria.call = async (m, ...a) => { if (m === 'unpause') await new Promise(y => timer(y, 150)); return call(m, ...a); };
  await dl.ariaAction(r, 'pause'); for (const x of dl.ariaLive.values()) x.rec.paused = true; dl.ariaRest(); await dl.ariaAction(r, 'resume', ses);
  ok('told to go on just as aria2 is about to end: it stays, and goes on', !ended && !r.paused && dl.ariaLive.has(r.id), `ended ${ended} times`);
  await dl.ariaAction(r, 'pause'); aria.call = async (m, ...a) => { if (m === 'unpause') throw new Error('no answer'); return call(m, ...a); }; await dl.ariaAction(r, 'resume', ses); await new Promise(y => timer(y, 200));
  ok('and ends all the same when it did not go on', ended === 1 && r.paused, `ended ${ended} times`); globalThis.setTimeout = timer; Object.assign(aria, { call, shutdown: end }); }
/* ---------- downloads of Chromium's own: stopped, gone on with, begun again ---------- */
/* a stand-in that can be told what happens to it; `did`: what was asked of it */
const chromium = (name, o = {}) => {
  const on = {}, i = { state: 'progressing', path: '', received: 0, total: 9, etag: '"1"', changed: '', type: '', chain: ['http://site.test/' + name], did: [], ...o };
  const say = (k, ...a) => { for (const f of on[k] || []) f({}, ...a); }, end = s => { i.state = s; say('done', s); };
  return Object.assign(i, { say, end, on: (k, f) => { (on[k] ||= []).push(f); }, once: (k, f) => { (on[k] ||= []).push(f); }, getURL: () => i.chain.at(-1), getURLChain: () => i.chain, getFilename: () => i.name ?? name, getContentDisposition: () => i.says || '', getMimeType: () => i.type,
    getTotalBytes: () => i.total, getReceivedBytes: () => i.received, getState: () => i.state, isPaused: () => i.did.at(-1) === 'pause', canResume: () => i.state === 'interrupted' && !i.never, getETag: () => i.etag, getLastModifiedTime: () => i.changed, getStartTime: () => i.began || 1,
    setSavePath: v => { i.path = v; }, getSavePath: () => i.path, setSaveDialogOptions() {}, pause() { i.did.push('pause'); }, resume() { i.did.push('resume'); }, cancel() { i.did.push('cancel'); end('cancelled'); },
    comes(n) { i.state = 'progressing'; i.received = n; fs.writeFileSync(i.beside || i.path, '#'.repeat(n)); say('updated', 'progressing'); }, breaks() { i.state = 'interrupted'; say('updated', 'interrupted'); } });
};
const told = []; dl.notify = (rec, ev) => told.push(rec.id + ' ' + ev);
const handle = (i, o = {}) => dl.handle(i, o);
/* the session: what it is asked for. `site(address)` gives what is there now, as Electron does a moment later */
let there = null, status = 200; const wants = [], web = { ...ses, getUserAgent: () => '', fetch: async (u, o) => { wants.push(`${u} ${o.headers.Range}`); return { status, body: { cancel() {} } }; }, downloadURL: u => { wants.push(u); if (there) handle(there(u), { ses: web }); }, createInterruptedDownload: o => { wants.push(o); const i = chromium('', { state: 'interrupted', path: o.path, received: o.offset, total: o.length, etag: o.eTag, chain: o.urlChain }); web.last = i; handle(i, { ses: web }); } };
/* as it is after the browser was closed */
const later = r => { dl.live.delete(r.id); dl.ariaLive.delete(r.id); r.state = 'interrupted'; return r; }, asksOf = async f => { wants.length = 0; web.last = null; await f(); await new Promise(y => setTimeout(y, 20)); return wants.map(w => w.path ? `${path.basename(w.path)} from ${w.offset}` : w).join(', '); };
{ const i = chromium('stops.zip'), r = handle(i); i.comes(4); told.length = 0; i.breaks();
  ok('a small download that breaks off says so at once, and can be gone on with', r.state === 'interrupted' && r.canResume && told.includes(r.id + ' done'), `${r.state}, ${told.join(', ')}`);
  i.comes(5); ok('and is running again when it goes on by itself', r.state === 'progressing' && r.received === 5); i.breaks();
  const asked = await asksOf(() => dl.action(r.id, 'retry', web)); ok('tried again from the start: the stopped one goes', asked === 'http://site.test/stops.zip' && i.state === 'cancelled' && !dl.get(r.id), `${asked}, ${i.state}`);
  const j = chromium('stands.zip'), k = handle(j); j.comes(4); j.breaks(); dl.clear(); ok('clearing the list takes a stopped one with it', j.state === 'cancelled' && !dl.get(k.id)); }
{ const i = chromium('nowhere.zip'), r = handle(i); i.path = ''; i.never = true; i.end('interrupted'); const stays = dl.get(r.id); const j = chromium('closed.zip'), k = handle(j); j.path = ''; j.end('cancelled');
  ok('a download the site refused stays in the list; one whose save window was closed does not', stays && stays.state === 'interrupted' && !dl.get(k.id)); }
{ const half = (name, more) => { const i = chromium(name), r = handle(i); i.comes(4); return Object.assign(later(r), more); }, r = half('goes-on.zip', {});
  let how = await asksOf(() => dl.action(r.id, 'resume', web)); ok('gone on with after a restart: from its place, in the same entry', how === 'goes-on.zip from 4' && web.last.did.join() === 'resume' && r.state === 'progressing' && dl.live.has(r.id), `${how}: ${web.last && web.last.did}`);
  const stick = half('stick.zip'), part = at('stick.zip.part'); fs.renameSync(at('stick.zip'), part); Object.assign(stick, { part, born: fs.statSync(part).birthtimeMs - 60000 });
  how = await asksOf(() => dl.action(stick.id, 'resume', web)); ok('  its name given back, Windows may say it was made when the first file of that name was', how === 'stick.zip from 4' && !fs.existsSync(part), how);
  const was = half('older.zip'); delete was.inOrder; was.received = 3; how = await asksOf(() => dl.action(was.id, 'resume', web)); ok('one begun by a version that wrote a file in several places at once starts again, and its half goes', how === 'http://site.test/older.zip' && !has('older.zip'), how);
  const full = half('longer.zip'); put('longer.zip', '#'.repeat(12)); how = await asksOf(() => dl.action(full.id, 'resume', web)); ok('a file that is longer than it should be is not gone on with, nor taken away', how === 'http://site.test/longer.zip' && has('longer.zip'), how);
  const off = half('called-off.zip'); web.createInterruptedDownload = (f => o => { dl.action(off.id, 'cancel', web); f(o); })(web.createInterruptedDownload); await asksOf(() => dl.action(off.id, 'resume', web)); ok('told to go on and cancelled at once: it stays cancelled', off.state === 'cancelled' && web.last.state === 'cancelled' && dl.list().filter(x => x.name === 'called-off.zip').length === 1); }
{ const text = "the person's own", list1 = (name, more) => { put(name, text); const r = { id: 'v1 ' + name, added: 1, url: 'http://site.test/' + name, urlChain: ['http://site.test/' + name], name, path: at(name), mime: '', total: 99, received: 3, state: 'interrupted', paused: false, startTime: Date.now() / 1000 + 10, ...more }; dl.store.data.unshift(r); return r; };   // (the file was there before the download)
  const [a, b, c] = ['replace.pdf', 'replace2.pdf', 'replace3.pdf'].map(n => list1(n)); dl.action(a.id, 'remove', web); await asksOf(() => dl.action(b.id, 'retry', web)); dl.keep(r => r !== c);
  const left = [a, b, c].filter(r => has(r.name) && fs.readFileSync(r.path, 'utf8') === text); ok('one of 0.25.1 that was to replace a file and broke off: that file stays, whatever is done with the entry', left.length === 3 && ![a, b, c].some(r => dl.get(r.id)), left.map(r => r.name).join());
  const i = chromium('swapped.zip'), r = handle(i); i.comes(4); later(r); const own = Math.abs(r.born - fs.statSync(at('swapped.zip')).birthtimeMs) < 1; r.born -= 60000; const how1 = await asksOf(() => dl.action(r.id, 'resume', web)); ok('its half was replaced by another file of that name: that one is neither gone on with nor taken away', own && how1 === 'http://site.test/swapped.zip' && has('swapped.zip'), how1); }
{ const i = chromium('no-name', { name: 'no-name.zip' }), r = handle(i, { nameHint: 'تقرير.zip' }); i.comes(4); i.breaks(); there = () => chromium('no-name', { name: 'no-name.zip' }); await asksOf(() => dl.action(r.id, 'retry', web)); there = null;
  ok('tried again it has the name the page gave it', dl.list()[0].name === 'تقرير.zip' && r.name === 'تقرير.zip' && !dl.names.size, `${r.name}, then ${dl.list()[0].name}`); }
{ const i = chromium('endless.zip', { total: 0 }), r = handle(i); i.comes(4); later(r); const how = await asksOf(() => dl.action(r.id, 'retry', web)); ok('one of unknown length after the browser ended suddenly: tried again, and its half goes', how === 'http://site.test/endless.zip' && !has('endless.zip'), how); }
/* the browser closes: Chromium takes its unfinished files away */
{ const quits = (name, o, h) => { const i = chromium(name, o), r = handle(i, h); i.comes(4); return { i, r }; }, a = quits('later.zip'), b = quits('stopped.zip'), form = quits('form.zip', {}, { posted: true, referrer: 'http://site.test/form' }), bare = quits('bare.zip', { etag: '' }), long = quits('long.zip', { total: 0 }), own = quits('own.zip', {}, { partition: 'p8' }); b.i.breaks();
  const lost = dl.loses ? dl.loses().map(r => r.name).sort().join() : 'none'; ok('what closing the browser would lose: a form, an unknown length, a server that says nothing about the file, a private window', lost === 'bare.zip,form.zip,long.zip,own.zip', lost);
  if (dl.keepHalves) dl.keepHalves(); for (const { r } of [a, b, form, bare, long, own]) if (has(r.name)) fs.unlinkSync(at(r.name));   // (as Electron does)
  let how = await asksOf(() => { for (const { r } of [a, b]) dl.action(r.id, 'resume', web); }); ok('closing the browser keeps what can go on later, and it goes on from there', how === 'later.zip from 4, stopped.zip from 4' && a.r.state === 'progressing' && !has('later.zip.part'), how);
  ok('nothing stays of what cannot', ![form, bare, long, own].some(x => has(x.r.name) || has(x.r.name + '.part')) && ![form, bare, long].some(x => x.r.received), [form, bare, long].map(x => x.r.received).join());
  ok('one from a form remembers its page', form.r.posted && form.r.page === 'http://site.test/form'); }
/* the save window: a file that is there is to be replaced. Chromium writes beside it until it is done (as seen in Electron 45) */
{ const over = (name, o = {}) => { put(name, 'the old one'); const i = chromium(name, { began: Date.now() / 1000 + 5, beside: at(name + '.beside'), ...o }), r = handle(i); i.path = at(name); i.comes(o.has || 4); return { i, r }; }, old = n => has(n) && fs.readFileSync(at(n), 'utf8') === 'the old one';
  const shut = over('letter.doc'), lost = dl.loses().includes(shut.r); dl.keepHalves(); const kept = has('letter.doc.part'), how = await asksOf(() => dl.action(shut.r.id, 'resume', web));
  const cut = over('sheet.xls'), says = cut.r.canResume; later(cut.r); const how2 = await asksOf(() => dl.action(cut.r.id, 'resume', web)), gone = over('gone.xls'); later(gone.r); dl.action(gone.r.id, 'remove', web);
  ok('a file that is being replaced is not taken for what came: closing says so, going on starts over, and it stays as it was', lost && !kept && !says && how === 'http://site.test/letter.doc' && how2 === 'http://site.test/sheet.xls' && ['letter.doc', 'sheet.xls', 'gone.xls'].every(old), [lost, kept, says, how, how2, ...['letter.doc', 'sheet.xls', 'gone.xls'].map(old)].join());
  // the big ones, that aria2 gets when some of it is there
  const call = aria.call, MB = 1 << 20, begins = []; aria.call = async (m, a, o) => { if (m !== 'addUri') return call(m, a); begins.push(has(o.out) ? fs.statSync(at(o.out)).size : 0); const gid = 'over' + begins.length; put(o.out, 'the new one'); jobs.set(gid, { status: 'complete', totalLength: String(12 * MB), completedLength: String(12 * MB) }); return gid; };
  const gives = async x => { await dl.handOff(x.i, x.r, { ses: web }); for (let i = 0; i < 260 && x.r.state === 'progressing'; i++) await new Promise(y => setTimeout(y, 50)); return `${x.r.state} ${x.r.name} ${fs.readFileSync(x.r.path, 'utf8').slice(0, 11)}`; }, a = over('film.mkv', { has: 3 * MB, total: 12 * MB }), first = await gives(a);
  const b = chromium('fresh.mkv', { total: 12 * MB, began: Date.now() / 1000 }), r = handle(b); b.comes(3 * MB); b.cancel = () => { b.state = 'cancelled'; fs.rmSync(at('fresh.mkv'), { force: true }); }; const second = await gives({ i: b, r });
  ok('given to aria2: nothing of the old one gets into the new one, which takes its place', first === 'completed film.mkv the new one' && second === 'completed fresh.mkv the new one' && begins.join() === `0,${3 * MB}` && !list().some(f => /\(1\)\.mkv|mkv\.part/.test(f)), `${first}, ${second}, begun with ${begins.join()}`);
  // the old one is open in another program
  const move = fs.renameSync, now = Date.now; let skip = 0; fs.renameSync = (x, y) => { if (y === at('open.mkv')) { skip += 70000; throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); } return move(x, y); }; const c = over('open.mkv', { has: 3 * MB, total: 12 * MB }); Date.now = () => now() + skip; const third = await gives(c); Date.now = now; fs.renameSync = move;
  ok('or gets a place beside it, when that is in use', third === 'completed open (1).mkv the new one' && old('open.mkv'), third); aria.call = call; }
/* the entry of an older version, and a newer download of the same file that has a part with that name */
{ const was = chromium('twice.zip'), r = handle(was); was.comes(4); later(r); fs.unlinkSync(at('twice.zip')); const newer = stops(big('twice.zip')); r.part = newer.part; delete r.inOrder; const how = await asksOf(() => dl.action(r.id, 'resume', web));
  ok('going on with the entry of an older version leaves the part of a newer one alone', how === 'http://site.test/twice.zip' && has('twice.zip.part') && !has('twice.zip'), how); }
const gave = [];   // what the engine said of files a website does not give
/* the network is gone: it is tried again by itself, later and later, and not for ever (a second is a thousandth here) */
{ const call = aria.call, later = globalThis.setTimeout, waits = []; let n = 0, came = '0'; aria.call = async (m, a) => { if (m !== 'addUri') return call(m, a); const gid = 'gone' + ++n; jobs.set(gid, { status: 'error', totalLength: '9', completedLength: came, errorCode: '6', errorMessage: 'Network problem has occurred.' }); return gid; };
  const stands = r => until(() => r.state === 'interrupted', 15000), until = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms && !f();) await new Promise(y => later(y, 20)); return f(); };
  globalThis.setTimeout = (f, ms, ...a) => { if (ms >= 1000 && ms < 1e5 && Number.isInteger(Math.log2(ms / 1000))) { waits.push(ms / 1000); ms /= 1000; } return later(f, ms, ...a); };
  const r = big('nothing.zip'); Object.assign(r, { received: 0, total: 9 }); jobs.set(r.id, { status: 'error', totalLength: '9', completedLength: '0', errorCode: '6', errorMessage: 'Network problem has occurred.' }); dl.ariaWatch(); const ended = await stands(r), first = waits.splice(0).join(), tried = n;
  ok('the network is gone: tried again for two minutes, and then the list says it stopped', ended && tried === 7 && first === '1,2,4,8,16,32,64', `${r.state} after ${tried}: ${first}`);
  came = '5'; n = 0; await dl.ariaAction(r, 'resume', ses); const again = await stands(r), second = waits.splice(0).join(); ok('"Resume" begins that anew, and what has come before does not count as more of it', again && n === 8 && second === '1,2,4,8,16,32,64' && r.received === 5, `${r.state} after ${n}: ${second}`);
  // what comes is a page that says why there is no file (Google Drive: 200, 2,040 bytes)
  const page = (name, done) => { const r = big(name); Object.assign(r, { received: 7, total: 9e8 }); aria.call = async (m, a, o) => { if (m !== 'addUri') return call(m, a); n++; const gid = 'page' + n; jobs.set(gid, { status: done, totalLength: '2040', completedLength: done === 'complete' ? '2040' : '0', errorCode: '1', errorMessage: 'Download aborted.' }); if (done === 'complete') put(o.out, '<title>Quota exceeded</title>'); return gid; }; jobs.set(r.id, { status: 'error', totalLength: '2040', completedLength: '0', errorCode: '8', errorMessage: 'Invalid range header' }); dl.ariaWatch(); return r; };
  const not = page('quota.zip', 'error'); await stands(not); ok('a page in place of the file does not change how big the file is', not.state === 'interrupted' && not.total === 9e8 && not.received === 7, `${not.state}, ${not.received} of ${not.total}`);
  const from = n, whole = page('instead.zip', 'complete'); await stands(whole); gave.push(not.error, whole.error); ok('and is not given out as the file when it comes whole', whole.state === 'interrupted' && !has('instead.zip') && !has('instead.zip.part') && whole.total === 9e8 && n === from + 1, `${whole.state} ${whole.total} after ${n - from}`);
  // an older version took the size of that page for the file's (Resume, while Google gave only that): all of it comes, and it is the file
  const wrong = stops(big('wrong.zip')); Object.assign(wrong, { total: 2040, received: 6e7 }); aria.call = async (m, a, o) => { if (m !== 'addUri') return call(m, a); put(o.out, 'all of it'); jobs.set('right', { status: 'complete', totalLength: String(3e8), completedLength: String(3e8) }); return 'right'; };
  await dl.ariaAction(wrong, 'resume', ses); await until(() => wrong.state !== 'progressing', 15000); ok('a size an older version noted wrongly does not cost the file', wrong.state === 'completed' && wrong.total === 3e8 && has('wrong.zip'), `${wrong.state} ${wrong.total}`);
  // while it waits for its next turn (a real wait here)
  globalThis.setTimeout = later; n = 0; let back = false; aria.call = async (m, a) => { if (m !== 'addUri') return call(m, a); const gid = 'back' + ++n; jobs.set(gid, back ? { status: 'active', totalLength: '9', completedLength: '4' } : { status: 'error', totalLength: '9', completedLength: '3', errorCode: '6', errorMessage: 'Network problem has occurred.' }); return gid; };
  const falls = name => { const x = big(name); Object.assign(x, { total: 9, received: 3, got: 3, tries: 4 }); jobs.set(x.id, { status: 'error', totalLength: '9', completedLength: '3', errorCode: '6', errorMessage: 'Network problem has occurred.' }); return x; }, waits2 = x => until(() => !dl.ariaLive.has(x.id) && [...dl.beginning].some(y => y.id === x.id), 5000);
  const secret = falls('secret.zip'); Object.defineProperty(secret, 'partition', { value: 'p9' }); dl.ariaWatch(); await waits2(secret); const asked = dl.loses().includes(secret); dl.forgetPartition('p9'); await until(() => !has('secret.zip.part'), 2000);
  ok('a private window\'s download that waits for the network: asked about before closing, and nothing of it stays', asked && !has('secret.zip.part') && !has('secret.zip.part.aria2') && !dl.get(secret.id), `${asked}`);
  const hurry = falls('hurry.zip'); dl.ariaWatch(); await waits2(hurry); await dl.ariaAction(hurry, 'pause', ses); const held = hurry.paused; back = true; const at0 = Date.now(); await dl.ariaAction(hurry, 'resume', ses); await until(() => dl.ariaLive.has(hurry.id), 20000); const took = Date.now() - at0;
  ok('"Resume" while it waits: now', held && took < 3000 && hurry.state === 'progressing' && !hurry.paused, `${took} ms`); const ended2 = falls('ended.zip'); dl.ariaWatch(); await waits2(ended2); await dl.ariaAction(ended2, 'cancel', ses); ok('"Cancel" while it waits: its files go at once', ended2.state === 'cancelled' && !has('ended.zip.part'));
  const taken = falls('taken.zip'); Object.defineProperty(taken, 'partition', { value: 'p8' }); dl.ariaWatch(); await waits2(taken); await dl.ariaAction(taken, 'pause', ses); await dl.ariaAction(taken, 'remove', ses); await new Promise(y => later(y, 50)); ok('one that was removed while it waited is not asked about', !dl.loses().includes(taken) && ![...dl.beginning].some(x => x.id === taken.id));
  aria.call = call; for (const x of [r, not, whole, wrong, hurry, ended2]) dl.ariaLive.delete(x.id); }
/* an address that has ended: the first one leads to a new one */
{ const call = aria.call, given = []; aria.call = async (m, a, o) => { if (m !== 'addUri') return call(m, a); given.push(a[0] + ' ' + o.out); return 'n' + given.length; }; const S = 'http://site.test/', chain = n => [S + 'get', S + 'signed?' + n];
  const ends = async (name, error = 'The response status is not successful. status=403', more) => { const r = big(name); Object.assign(r, more, { urlChain: chain(1), url: chain(1)[1], ariaUrl: chain(1)[1], total: 9, received: 3, etag: '"1"' }); dl.ariaLive.get(r.id).ses = web; jobs.set(r.id, { status: 'error', totalLength: '9', completedLength: '0', errorCode: '22', errorMessage: error }); dl.ariaWatch(); await new Promise(y => setTimeout(y, 900)); return r; };
  there = null; wants.length = 0; const plain = await ends('broken.zip', 'Network problem has occurred.', { got: 3, tries: 6 }); ok('a big one that broke off before it had read what is there still says how much that is', plain.received === 3 && plain.state === 'interrupted', `${plain.received}`);
  there = () => chromium('x', { chain: chain(2) }); let r = await ends('signed.zip'); ok('an address that is refused: the first one is asked, and the same part goes on from the new one', wants.join() === S + 'get' && given.join() === S + 'signed?2 signed.zip.part' && r.state === 'progressing' && has('signed.zip.part') && r.url === chain(2)[1], `${wants.join()}: ${given.join()}, ${r.state}`);
  there = () => chromium('x', { chain: [S + 'get'], total: 0, etag: '' }); given.length = 0; r = await ends('ended.zip'); ok('when that one is refused too it stays, stopped, with what is there', !given.length && r.state === 'interrupted' && r.received === 3 && has('ended.zip.part') && !!dl.get(r.id), r.state);
  there = () => chromium('x', { chain: chain(3), total: 8 }); r = await ends('changed.zip'); ok('another file is there by now: it is not mixed with that, and only starting over is offered', !given.length && r.state === 'interrupted' && r.canResume === false && has('changed.zip.part'));
  there = () => chromium('x', { chain: chain(3), total: 8, type: 'text/html' }); r = await ends('sign-in.zip'); ok('a page to sign in is there: what came stays, to go on later', !given.length && r.state === 'interrupted' && r.canResume && has('sign-in.zip.part'));
  there = null; for (const x of [...dl.ariaLive.keys()]) dl.ariaLive.delete(x); r = await ends('again.zip', 'Network problem has occurred.'); status = 410; let how = await asksOf(() => dl.action(r.id, 'retry', web)); ok('tried again: when the address it led to has ended, the first one', how === `${S}signed?1 bytes=0-, ${S}get`, how);
  r = await ends('again.zip', 'Network problem has occurred.'); status = 206; how = await asksOf(() => dl.action(r.id, 'retry', web)); ok('and that one while it is good', how === `${S}signed?1 bytes=0-, ${S}signed?1`, how);
  const i = chromium('small.zip', { chain: chain(4) }), s1 = handle(i); i.comes(4); later(s1); status = 403; there = () => chromium('x', { chain: chain(5) }); wants.length = 0; dl.action(s1.id, 'resume', web); await new Promise(y => setTimeout(y, 50)); there = null;
  ok('a small one after a restart: the same', wants.length === 3 && wants[0] === S + 'signed?4 bytes=4-' && wants[1] === S + 'get' && wants[2].urlChain && wants[2].urlChain[1] === S + 'signed?5' && wants[2].offset === 4, JSON.stringify(wants));
  later(s1); status = 206; wants.length = 0; dl.action(s1.id, 'resume', web); await new Promise(y => setTimeout(y, 50)); ok('and its address is still good: that one goes on, the first is left alone', wants.length === 2 && wants[1].offset === 4 && wants[1].urlChain[1] === S + 'signed?5', JSON.stringify(wants)); aria.call = call; }
/* Google Drive counts what is asked for: how big a file is is asked there without the file. Refused, with it; "Resume" asks that way again */
{ const call = aria.call, asks = [], how = []; aria.call = async (m, a, o) => { if (m !== 'addUri') return call(m, a); asks.push(o['use-head']); jobs.set('h' + asks.length, { status: 'active', totalLength: String(3e8), completedLength: '9', downloadSpeed: '1' }); return 'h' + asks.length; };
  for (const errorCode of ['3', '4', '22', '24', '29']) { asks.length = 0; const r = big(`sized${errorCode}.zip`); Object.assign(r, { ariaUrl: 'https://drive.usercontent.google.com/download?id=1', total: 3e8 }); jobs.set(r.id, { status: 'error', totalLength: '0', completedLength: '0', errorCode, errorMessage: 'refused' });
    dl.ariaWatch(); for (let i = 0; i < 40 && !asks.length; i++) await new Promise(y => setTimeout(y, 50)); const now = r.state; dl.ariaLive.delete(r.id); r.state = 'interrupted'; await dl.ariaAction(r, 'resume', ses); how.push(`${now} ${asks}`); dl.ariaLive.delete(r.id); }
  const r = stops(big('elsewhere.zip')); Object.assign(r, { ariaUrl: 'https://site.test/a.zip', total: 3e8 }); await dl.ariaAction(r, 'resume', ses); dl.ariaLive.delete(r.id);
  ok('how big a file on Google Drive is is asked for alone, and with the file when that is refused', how.length === 5 && how.every(x => x === 'progressing false,true') && !asks.at(-1), `${how.join(' | ')} | ${asks.at(-1)}`); aria.call = call; }
/* awkward moments of the big ones */
{ const call = aria.call, done = async (r, ms = 6000) => { for (let i = 0; i < ms / 50 && r.state === 'progressing'; i++) await new Promise(y => setTimeout(y, 50)); return r.state; };
  let r = big('scanned.zip'), tries = 0; const move = fs.renameSync; fs.renameSync = (a, b) => { if (/scanned/.test(a) && ++tries < 3) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return move(a, b); }; jobs.set(r.id, { status: 'complete', totalLength: '9', completedLength: '9' }); dl.ariaWatch();
  ok('a finished file another program reads for a moment gets its name a little later', await done(r) === 'completed' && tries === 3 && has('scanned.zip'), `${r.state} after ${tries}`); fs.renameSync = move;
  r = big('forgotten.zip'); aria.call = async (m, a) => { if (m === 'tellStatus' && a === r.id) throw new Error(`GID ${a} is not found`); return call(m, a); }; dl.ariaWatch(); ok('an engine that does not know a download any more: it stops, and can go on', await done(r, 3000) === 'interrupted' && has('forgotten.zip.part'), r.state);
  const did = []; aria.call = async (m, a) => { if (m === 'addUri') { await new Promise(y => setTimeout(y, 100)); return 'gp'; } if (m === 'forcePause') { did.push(a); return a; } return call(m, a); }; r = stops(big('at-once.zip')); const goes = dl.ariaAction(r, 'resume', ses); await dl.ariaAction(r, 'pause', ses); await goes; ok('paused while it is just going on again: it is paused', did.join() === 'gp' && r.paused, did.join()); dl.ariaLive.delete(r.id); aria.call = call; }
/* the tab it began in stays awake while it comes */
{ const SLEEP = require('../src/tabsleep.js')({ tabs: () => [], destroy() {}, fast: true, isNewtab: () => false }), t = {}, i = chromium('tab.zip'), j = chromium('tab2.zip'), n = []; i.path = at('tab.zip'); if (SLEEP.starts) { for (const x of [i, j]) SLEEP.starts(t, x); n.push(t.dlBusy); i.breaks(); i.breaks(); n.push(t.dlBusy); i.comes(5); n.push(t.dlBusy); j.end('completed'); i.breaks(); i.end('cancelled'); n.push(t.dlBusy); }
  ok('a tab stays awake while its downloads come, not for one that has stopped', n.join() === '2,1,2,0', n.join()); }
/* the video downloader's folder is on a drive that was taken out (here: a path that cannot be made) */
{ const said = {}, load2 = Module._load, { settings } = require('../src/settings.js'); let made = null; put('a-file'); put('film.mp4');
  Module._load = (name, ...a) => (name === 'electron' ? { app: { getPath: () => dir, getVersion: () => '1', isPackaged: false }, ipcMain: { handle: (k, f) => { said[k] = f; }, on() {} } } : name === './media/engine' ? { MediaEngine: class { constructor(o) { made = o; } trimExisting() { throw new Error('no'); } } } : load2(name, ...a)); delete require.cache[require.resolve('../src/downloaderwin.js')];
  require('../src/downloaderwin.js')({ dl: () => ({ get: () => ({ state: 'completed', path: at('film.mp4') }) }), isDownloads: () => true, wins: [] }).setup(); await said['media:trimFile']({ senderFrame: { url: '' }, sender: {} }, '1', {}); Module._load = load2;
  settings.data.mediaDir = at('videos'); const own = made.outDir(); settings.data.mediaDir = path.join(at('a-file'), 'videos'); const gone = made.outDir(); settings.data.mediaDir = '';
  ok('a folder for videos that is not there any more: they go to Downloads', own === at('videos') && gone === at('3zT') && made.outDir() === at('3zT'), `${own}, ${gone}`); }
/* names as sites give them */
{ const named = says => { const i = chromium('x', { says, name: 'download' }), r = handle(i); i.cancel(); return r.name; }, long = 'ملف '.repeat(80), b64 = Buffer.from('تقرير السنة').toString('base64');
  ok('a name that is too long keeps its ending', named(`attachment; filename*=UTF-8''${encodeURIComponent(long)}.pdf`).endsWith('.pdf') && named(`attachment; filename="${'a'.repeat(300)}.docx"`).length === 200);
  ok('a name in the letters of old Windows', named("attachment; filename*=windows-1256''%E3%E1%DD.pdf") === 'ملف.pdf', named("attachment; filename*=windows-1256''%E3%E1%DD.pdf"));
  ok('a name written the way of e-mails', named(`attachment; filename="=?UTF-8?B?${b64}?=.pdf"`) === 'تقرير السنة.pdf' && named('attachment; filename="=?utf-8?Q?=D9=85=D9=84=D9=81_1?= =?utf-8?Q?=2Epdf?="') === 'ملف 1.pdf', named(`attachment; filename="=?UTF-8?B?${b64}?=.pdf"`)); }
{ const mine = stops(big('normal.zip')), hers = Object.defineProperty(stops(big('hers.zip')), 'partition', { value: 'p9' }); dl.clear(r => r.partition === 'p9'); ok('clearing the list of one window leaves the others\' alone', !!dl.get(mine.id) && !dl.get(hers.id)); }
/* what a row says, in the bar and on the page */
{ const rows = pick => { try { return vm.runInNewContext(`const L = (ar, en) => ${pick}; ${fs.readFileSync(new URL('../src/ui/dlrow.js', import.meta.url), 'utf8')}; ({ dlWhy, dlNext })`); } catch (e) { return {}; } }, row = rows('en'); const next = r => row.dlNext && row.dlNext(r), stopped = { state: 'interrupted', received: 5 };
  ok('a website that cannot give a part of a file is not one that refuses it', !!row.dlWhy && /stopped/.test(row.dlWhy({ ...stopped, error: 'Invalid range header. Request: 4194304-8388607/327155712, Response: 0-327155711/327155712' })));
  ok('a full disk is called that', !!row.dlWhy && /room/.test(row.dlWhy({ ...stopped, torn: true })) && /stopped/.test(row.dlWhy(stopped)));
  ok('a website that does not give the file any more: the list says so', gave.length === 2 && [...gave, 'The response status is not successful. status=403', 'Reached max-file-not-found count=2', 'Authorization failed.', 'Invalid range header. Request: 4194304-8388607/327155712, Response: 0-2039/2040', 'File /x/a.zip.part exists, but a control file(*.aria2) does not exist.'].every(error => /website/.test(row.dlWhy({ ...stopped, error })) && /الموقع/.test(rows('ar').dlWhy({ ...stopped, error }))), gave.join(' | '));
  ok('what is offered: going on, starting over, or the page a form came from', [stopped, { ...stopped, received: 0 }, { ...stopped, canResume: false }, { state: 'cancelled' }, { ...stopped, posted: true, page: 'http://site.test/' }, { ...stopped, posted: true }].map(next).join() === 'resume,retry,retry,retry,page,'); }
clearInterval(dl.ariaTimer); fs.rmSync(dir, { recursive: true, force: true }); process.exit(report('downloads'));
