// The saved passwords by themselves, without the browser and with made-up ones: a file that is held by another program or
// damaged, what of it can be read by anyone, and an import. (Windows' encryption is stood in for by turning the bytes over.)
//   node tests/passwords.mjs
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { ok, report } from './lib/report.mjs';

const require = createRequire(import.meta.url), dir = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-passwords-')), load = Module._load;
Module._load = (name, ...a) => (name === 'electron' ? { app: { getPath: () => dir } } : load(name, ...a));
const { PasswordStore } = require('../src/passwords.js'), file = path.join(dir, 'passwords.json');
const vault = (key = 'ours') => {
  const turn = b => Buffer.from(b).map(x => x ^ 0x5a), can = () => { if (!key) throw new Error('no encryption'); };
  return { isEncryptionAvailable: () => !!key, encryptString: s => { can(); return turn(key + s); }, decryptString: b => { can(); const s = turn(b).toString(); if (!s.startsWith(key)) throw new Error('not ours'); return s.slice(key.length); } };
};
const open = key => PasswordStore.open(file, vault(key)), onDisk = f => JSON.parse(fs.readFileSync(f || file, 'utf8')).entries.length;
const kept = (s, site, name = 'me') => { const e = s.find(`https://${site}.example`, name); return e ? s.reveal(e.id) : undefined; };
/* 50 made-up accounts in the file and nothing else in the folder */
async function fill() {
  for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f));
  const s = await open(); for (let i = 0; i < 50; i++) s.upsert(`https://site${i}.example`, 'me', 'secret' + i); await s.disk.flush();
}
/* another program holds the file: the first `times` tries to read it fail */
function held(times) {
  const sync = fs.readFileSync, later = fs.promises.readFile; let n = times;
  const busy = f => { if (f === file && n-- > 0) throw Object.assign(new Error('EBUSY: resource busy or locked, open'), { code: 'EBUSY' }); };
  fs.readFileSync = (f, ...a) => { busy(f); return sync(f, ...a); }; fs.promises.readFile = async (f, ...a) => { busy(f); return later(f, ...a); };
  return () => { fs.readFileSync = sync; fs.promises.readFile = later; };
}

/* ---------- the file ---------- */
await fill(); let free = held(2), s = await open(); free(); s.upsert('https://new.example', 'me', 'one more'); await s.disk.flush();
ok('the file is held by another program for a moment: every password is there, and after one more is saved too', onDisk() === 51, `${onDisk()} of 51`);
await fill(); free = held(Infinity); s = await open().catch(() => null); if (s) { s.upsert('https://new.example', 'me', 'one more'); await s.disk.flush(); } free();
ok('it is held for longer: there is no store, and nothing is written over it', onDisk() === 50, `${onDisk()} of 50`);
ok('and once it is free it is read as always', (await open()).list().length === 50);
await fill(); const whole = fs.readFileSync(file, 'utf8');
for (const [what, text] of [['its end is missing', whole.slice(0, -2)], ['something else is in it', 'null']]) {
  fs.writeFileSync(file, text); s = await open(); s.upsert('https://new.example', 'me', 'one more'); const n = s.list().length; await s.disk.flush();
  const beside = fs.readdirSync(dir).filter(f => f.includes('.broken')).map(f => fs.readFileSync(path.join(dir, f), 'utf8'));
  ok(`the file is damaged (${what}): it is kept beside the new one`, n === 1 && onDisk() === 1 && beside.includes(text) && beside.includes(whole.slice(0, -2)), `${n} in the list, ${beside.length} beside it`);
}
for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f)); s = await open(); ok('no file yet: an empty list, and nothing beside it', !s.list().length && !fs.readdirSync(dir).length);

/* ---------- what can be read in it ---------- */
const CSV = 'name,url,username,password,note\nbank,https://bank.example/login,me,made-up-1,"PIN 4821, code AB12"\n', notes = () => s.data.entries.map(e => s.dec(e.note || '')).join();
s.importCSV(CSV); await s.disk.flush(); let text = fs.readFileSync(file, 'utf8');
ok('neither the password nor the note that came with it can be read in the file', !/4821|made-up-1/.test(text) && kept(s, 'bank') === 'made-up-1' && notes() === 'PIN 4821, code AB12', notes());
const older = JSON.parse(text); older.entries[0].note = 'PIN 4821, code AB12'; older.entries.push({ ...older.entries[0], id: 'old', origin: 'https://old.example', password: 'b64:' + Buffer.from('made-up-2').toString('base64'), note: '' });
fs.writeFileSync(file, JSON.stringify(older)); s = await open(); await s.disk.flush(); text = fs.readFileSync(file, 'utf8');
ok('what an older version kept readable is encrypted when it is read, and not lost', !/4821|b64:/.test(text) && notes() === 'PIN 4821, code AB12,' && kept(s, 'old') === 'made-up-2', notes());
s = await open(''); ok('no encryption: nothing is saved, and it says so', s.encrypted === false && !s.upsert('https://new.example', 'me', 'x') && s.importCSV(CSV.replace('bank.', 'other.')).added === 0 && s.data.entries.length === 2);
s = await open('of another computer'); ok('of another Windows account: the accounts are there, the passwords cannot be read', s.list().length === 2 && kept(s, 'bank') === '');
s.importCSV(CSV); ok('and one that cannot be read is replaced by an import', kept(s, 'bank') === 'made-up-1');

/* ---------- an import ---------- */
await fill(); s = await open(); s.upsert('https://site0.example', 'me', 'changed last week');
const again = 'name,url,username,password\n' + ['site0', 'site1', 'fresh'].map((h, i) => `,https://${h}.example,me,secret${i}`).join('\n') + '\n,https://fresh.example/2,me,the last one counts\n,not an address,me,x\n';
let r = s.importCSV(again);
ok('a password that is another one than in the file is counted and stays', kept(s, 'site0') === 'changed last week' && r.other === 1 && r.updated === 0, `${kept(s, 'site0')}, ${JSON.stringify(r)}`);
ok('the others: a new one is added, the same one is left alone, what is no website is counted', r.added === 1 && kept(s, 'fresh') === 'the last one counts' && r.skipped === 1 && s.list().length === 51, JSON.stringify(r));
s.importCSV(again, true); ok('it is replaced when that is wanted', kept(s, 'site0') === 'secret0' && kept(s, 'fresh') === 'the last one counts' && s.list().length === 51);
r = s.importCSV('url,username,password\nhttps://c1.example,me,ab"cd\nhttps://c2.example,me,"with ""quotes"", and more"\nhttps://c3.example,me,x3\n');
ok('a quote in the middle of a cell is a letter like any other', r.added === 3 && kept(s, 'c1') === 'ab"cd' && kept(s, 'c2') === 'with "quotes", and more', `${r.added} added, ${kept(s, 'c1')}`);

/* ---------- what is put in websites ---------- */
const parts = new URL('../src/page/', import.meta.url), html = fs.readdirSync(parts).filter(f => /\.(inner|outer)HTML\s*\+?=[^=]|insertAdjacentHTML\(/.test(fs.readFileSync(new URL(f, parts), 'utf8')));
ok('nothing 3zT shows in a website is made of HTML text: many sites allow none', !html.length, html.join());

s.disk.end(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(report('passwords'));
