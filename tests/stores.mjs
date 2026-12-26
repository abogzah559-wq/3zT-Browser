// The files in the profile folder by themselves, without the browser: settings, tabs, bookmarks and the like, when another
// program holds one, when one is not whole any more, and at the moment the browser closes.
//   node tests/stores.mjs
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { ok, report } from './lib/report.mjs';

const require = createRequire(import.meta.url), dir = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-stores-')), load = Module._load;
Module._load = (name, ...a) => (name === 'electron' ? { app: { getPath: () => dir } } : load(name, ...a));
const { makeStore } = require('../src/store.js'), { Bookmarks } = require('../src/bookmarks.js');
const at = name => path.join(dir, name), text = name => { try { return fs.readFileSync(at(name), 'utf8'); } catch (e) { return ''; } }, left = () => fs.readdirSync(dir).sort().join(', ');
const fresh = files => { for (const f of fs.readdirSync(dir)) fs.rmSync(at(f), { recursive: true }); for (const [n, d] of Object.entries(files)) fs.writeFileSync(at(n), typeof d === 'object' && !Buffer.isBuffer(d) ? JSON.stringify(d) : d); };
/* another program holds `name`: the next `times` reads of it (or whatever `what` is) say no. Returns how many did, and the end of it */
function held(name, times, what = 'readFile') {
  const no = () => Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' }), was = [fs[what + 'Sync'], fs.promises[what]]; let n = 0;
  const hit = f => String(f) === at(name) && n < times && ++n;
  fs[what + 'Sync'] = (f, ...a) => { if (hit(f)) throw no(); return was[0](f, ...a); };
  fs.promises[what] = async (f, ...a) => { if (hit(f)) throw no(); return was[1](f, ...a); };
  return () => { [fs[what + 'Sync'], fs.promises[what]] = was; return n; };
}
console.error = () => {};   // (they say so when a file is held)

const LATER = [false, true], how = later => (later ? 'read while the browser goes on' : 'read at once');
for (const later of LATER) {
  const was = { lang: 'en', list: [1, 2, 3] }, get = async () => { const s = makeStore('a.json', { lang: 'ar', list: [] }, { later }); await s.ready; return s; };
  fresh({ 'a.json': was }); let free = held('a.json', 3), s = await get(); free();
  ok(`${how(later)}, held for a moment: it is asked for again`, s.data.lang === 'en' && !s.lost, JSON.stringify(s.data));
  s.data.lang = 'ar'; s.save(); s.end(); ok(`${how(later)}, held for a moment: it is written as always`, JSON.parse(text('a.json')).lang === 'ar');

  fresh({ 'a.json': was }); free = held('a.json', Infinity); s = await get(); free();
  s.data.list.push(9); s.save(); await s.flush(); s.data = { lang: 'ar', list: [] }; s.end();
  ok(`${how(later)}, held: what was in it is still there`, text('a.json') === JSON.stringify(was) && s.lost === 'held' && left() === 'a.json', `${left()}: ${text('a.json')}`);

  for (const [name, broken] of [['only zeros', Buffer.alloc(700)], ['half', '{"lang":"en","li'], ['empty', ''], ['something else', '[1,2]']]) {
    fresh({ 'a.json': broken }); s = await get(); s.data.list.push(9); s.save(); s.end();
    ok(`${how(later)}, ${name}: it is kept beside the new one`, s.lost === 'bad' && text('a.json.bad') === broken.toString() && text('a.json') === '{"lang":"ar","list":[9]}', left());
  }
  fresh({ 'a.json': 'second', 'a.json.bad': 'first' }); await get(); fs.writeFileSync(at('a.json'), 'third'); await get();
  ok(`${how(later)}: the ones kept before stay`, text('a.json.bad') === 'first' && text('a.json.bad2') === 'second' && text('a.json.bad3') === 'third', left());
  fresh({ 'a.json': 'broken' }); free = held('a.json', Infinity, 'rename'); s = await get(); s.data.list.push(9); s.save(); s.end(); free();
  ok(`${how(later)}, one that cannot be put aside is not written over either`, text('a.json') === 'broken', left());
  fresh({}); let reads = held('a.json', 0), asked = 0; const one = fs.promises.readFile, sync = fs.readFileSync;
  fs.promises.readFile = (...a) => { asked++; return one(...a); }; fs.readFileSync = (f, ...a) => { if (f === at('a.json')) asked++; return sync(f, ...a); };
  s = await get(); reads(); fs.promises.readFile = one; fs.readFileSync = sync;
  ok(`${how(later)}, the first start: no file is nothing lost, and one look is enough`, !s.lost && s.data.lang === 'ar' && asked === 1, `${asked} looks`);
}

/* the browser closes */
{
  fresh({}); const s = makeStore('a.json', {}); const seen = [], write = fs.writeFileSync; fs.writeFileSync = (f, d, o) => { seen.push(!!(o && o.flush)); return write(f, d, o); };
  s.data = { a: 1 }; s.end(); fs.writeFileSync = write;
  ok('what is written at the end is on the disk when it takes its place', seen.length === 1 && seen[0], JSON.stringify(seen));
  const free = held('a.json.end', 2, 'rename'); s.data = { a: 2 }; s.end(); free();
  ok('a file that is held at the end is tried again on the spot', text('a.json') === '{"a":2}' && left() === 'a.json', `${text('a.json')} ${left()}`);
}

/* a settings file that could not be read is not a first start */
{
  fresh({ 'settings.json': 'broken' }); const { settings } = require('../src/settings.js'), flags = ['bookmarksImported', 'favImported', 'ntpImported', 'extImported', 'mergedExt'];
  ok('settings that could not be read: nothing is brought over from Chrome again', flags.every(k => settings.data[k] === true), JSON.stringify(settings.data).slice(0, 200));
}

/* Chrome's bookmarks, more than once */
{
  const chrome = () => [{ title: 'Work', children: [{ title: 'Mail', url: 'https://mail/' }, { title: 'Docs', url: 'https://docs/' }, { title: 'Old', children: [{ title: 'O', url: 'https://old/' }] }] }, { title: 'Empty', children: [] }, { title: 'Two', children: [{ title: 'A', url: 'https://a/' }] }, { title: 'Two', children: [{ title: 'B', url: 'https://b/' }, { title: 'Mail', url: 'https://mail/' }] }, { title: 'News', url: 'https://news/' }];
  const mine = () => { fresh({}); const s = makeStore('bookmarks.json', { children: [] }); return [s, new Bookmarks(s, () => {})]; }, now = s => JSON.stringify(s.data.children);
  let [s, BM] = mine(); const first = BM.add(chrome());
  ok('bookmarks brought over the first time are as in Chrome', now(s) === JSON.stringify(chrome()) && first === 7, `${first}: ${now(s)}`);
  const again = BM.add(chrome()); ok('brought over again: nothing comes twice', again === 0 && now(s) === JSON.stringify(chrome()), `${again}: ${now(s)}`);
  const more = chrome(); more[0].children[2].children.push({ title: 'New', url: 'https://new/' }); more.push({ title: 'Fresh', children: [{ title: 'F', url: 'https://fresh/' }, { title: 'Mail', url: 'https://mail/' }] });
  const n = BM.add(more), want = chrome(); want[0].children[2].children.push({ title: 'New', url: 'https://new/' }); want.push({ title: 'Fresh', children: [{ title: 'F', url: 'https://fresh/' }] });
  ok('what is new in Chrome comes, into the folder it is in there', n === 2 && now(s) === JSON.stringify(want), `${n}: ${now(s)}`);
  [s, BM] = mine(); BM.toggle('Mail', 'https://mail/'); s.data.children.push({ title: 'My name for it', children: [{ title: 'Docs', url: 'https://docs/' }, { title: 'O', url: 'https://old/' }] }); BM.add(chrome().slice(0, 1));
  ok('a folder that has another name here does not come back empty', s.data.children.map(c => c.title).join() === 'Mail,My name for it', now(s));
  [s, BM] = mine(); BM.toggle('Mail', 'https://mail/'); const f = BM.folder('Tabs', [{ title: 'A', url: 'https://a/' }]); for (let i = 0; i < 60; i++) BM.folder('x', []); const kept = BM.gone.size; BM.restore(f);
  ok('what can be taken back is not kept without an end', kept <= 50, `${kept}`);
  [s, BM] = mine(); BM.add(chrome()); const before = now(s), id = BM.removeFolder?.([0, 2], 'Old'), less = now(s), wrong = [BM.removeFolder?.([0, 0], 'Mail'), BM.removeFolder?.([7, 1], 'Old'), BM.removeFolder?.([1], 'Old')];
  ok('a folder goes with all that is in it, and only the one that was meant', id > 0 && !/old/i.test(less) && /docs/.test(less) && wrong.every(x => x === null) && now(s) === less, `${id}, ${wrong.join()}: ${less}`);
  BM.toggle('A', 'https://old/'); BM.restore(id); ok('  and comes back whole into its place, whatever came meanwhile', JSON.stringify(s.data.children.slice(0, -1)) === before, now(s));
}
fs.rmSync(dir, { recursive: true, force: true }); process.exit(report('stores'));
