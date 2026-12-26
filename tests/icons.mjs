// src/icons.js alone: which icons are kept, where, and how often the icon service is asked.   node tests/icons.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import { sleep, poll } from './lib/browser.mjs';
import { ok, report } from './lib/report.mjs';

const require = createRequire(import.meta.url), dir = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-icons-')), load = Module._load, asked = [], pic = n => 'data:image/png;base64,' + Buffer.from('icon ' + n).toString('base64');
let online = true;
const fetch = async u => { asked.push(new URL(u).searchParams.get('domain_url')); if (!online) throw new Error('offline'); return new Response(Buffer.from('icon asked'), { headers: { 'content-type': 'image/png' } }); };
Module._load = (name, ...a) => (name === 'electron' ? { app: { getPath: () => dir }, net: { fetch }, nativeImage: {} } : load(name, ...a));
const file = n => path.join(dir, n), read = n => JSON.parse(fs.readFileSync(file(n), 'utf8')), write = (n, v) => fs.writeFileSync(file(n), JSON.stringify(v));
/* the module as a browser that starts has it */
function start() {
  for (const m of ['icons', 'store', 'bookmarks']) delete require.cache[require.resolve(`../src/${m}.js`)];
  const { makeStore } = require('../src/store.js'), { Bookmarks } = require('../src/bookmarks.js'), s = { told: 0 };
  s.marks = new Bookmarks(makeStore('bookmarks.json', { children: [] }), () => s.icons.soon()); s.icons = require('../src/icons.js')(s.marks, () => { s.told++; });
  s.end = () => { for (const x of [s.marks.store, ...s.icons.stores]) x.end(); }; s.first = (own = []) => JSON.parse(s.icons.first(own))[1]; return s;
}
const mark = n => ({ title: n, url: `https://${n}.test/` }), get = async () => new Response(Buffer.from('icon visited'), { headers: { 'content-type': 'image/png' } });

write('bookmarks.json', { children: [mark('a'), mark('b'), { title: 'folder', children: [mark('inside')] }] });
write('favicons.json', { 'h:a.test': pic('a'), 'h:inside.test': pic('inside'), 'h:old.test': pic('old'), 'u:https://old.test/x': pic('old') });
let s = start();
ok('the first time, before the large file was read: the icons of the shortcuts are there', s.first()['https://a.test/'] === pic('a') && !s.first()['https://inside.test/'], Object.keys(s.first()).join());
await poll(() => s.told, 9000, 50);
ok('the one nobody has is asked for once, and the page is told', asked.join() === 'https://b.test/' && s.told === 1 && s.first()['https://b.test/'], `${asked.join()} ${s.told}`);
s.end(); fs.writeFileSync(file('favicons.json'), '{}'); s = start();
ok('the next start has them all from the small file', Object.keys(s.first()).length === 2, Object.keys(read('shortcuts.json')).join());
await sleep(5600); ok('and asks nobody', asked.length === 1, asked.join());

const kept = await s.icons.visited('https://a.test/page', 'https://a.test/i.png', get); await sleep(5600);
ok('a site that changed its icon: the shortcut has the new one', s.first()['https://a.test/'] === kept && kept && s.icons.of('https://a.test/other') === kept);
await s.icons.visited('https://inside.test/', 'https://a.test/i.png', get); for (let i = 0; i < 1700; i++) await s.icons.visited(`https://s${i}.test/`, pic(i), get);
ok('of 1700 websites the last ones are kept, and those of bookmarks', s.icons.of('https://inside.test/') && s.icons.of('https://a.test/') && s.icons.of('https://s1699.test/') && !s.icons.of('https://s0.test/'));
await s.icons.forget(['https://s1699.test/']);
ok('taken out of the history: gone, but for bookmarks and what is still in it', s.icons.of('https://inside.test/') && s.icons.of('https://s1699.test/') && !s.icons.of('https://s1698.test/'));
await s.icons.forget([]); s.end();
ok('the history cleared: of the websites only bookmarks are in the files', Object.keys(read('favicons.json')).every(k => /[/:](a|b|inside)\.test/.test(k)) && s.icons.of('https://a.test/'), Object.keys(read('favicons.json')).join());

online = false; s = start(); s.marks.toggle('c', 'https://c.test/'); await sleep(5600); const n = asked.length; online = true; s.marks.toggle('d', 'https://d.test/'); await poll(() => s.told, 9000, 50);
ok('no connection: asked again with the next bookmark', n === 2 && asked.slice(2).sort().join() === 'https://c.test/,https://d.test/' && s.first()['https://c.test/'], asked.join());
s.marks.toggle('c', 'https://c.test/'); s.first(['https://own.test/']); await poll(() => asked.includes('https://own.test/'), 9000, 50); await sleep(100); s.end();
ok('a shortcut that is gone takes its icon with it; one of the page itself has its own', Object.keys(read('shortcuts.json')).sort().join() === 'https://a.test/,https://b.test/,https://d.test/,https://own.test/', Object.keys(read('shortcuts.json')).join());
fs.rmSync(dir, { recursive: true, force: true });
process.exit(report('icons'));
