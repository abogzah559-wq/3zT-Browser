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
const { makeStore } = require('../src/store.js');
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

fs.rmSync(dir, { recursive: true, force: true }); process.exit(report('stores'));
