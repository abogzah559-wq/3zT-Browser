// Chrome extension packages (src/crx.js): packages made here, good and damaged ones, and none may write outside its folder.
//   node tests/crx.mjs [package.crx …]     (packages given are only read and put into a folder)
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { le, zip, maker, hash, crx3 } from './lib/crx.mjs';
import { ok, report } from './lib/report.mjs';

const { parseCrx, unzip } = createRequire(import.meta.url)('../src/crx.js');
const root = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-crx-'));
const crx2 = (k, body) => Buffer.concat([Buffer.from('Cr24'), le(2, 4), le(k.length, 4), le(128, 4), k, Buffer.alloc(128, 9), body]);
const fails = async f => { try { await f(); return ''; } catch (e) { return e.message || 'failed'; } };
let n = 0; const out = async b => { const d = path.join(root, String(n++)); fs.mkdirSync(d); await unzip(b, d); return d; };

const mine = maker(), ec = maker('ec'), store = maker(), files = [['manifest.json', '{"version":"1"}'], ['img/', '', true], ['js/صفحة.js', 'let x = 1;\n'.repeat(5000)], ['empty.txt', ''], ['a/b/c.bin', 'plain', true]];
const good = crx3([store, mine], hash(mine.key), zip(files)), sha = crypto.createHash('sha256').update(good).digest('hex');
const three = await parseCrx(good, sha), four = await parseCrx(crx3([store, ec], hash(ec.key), zip(files)));
ok('the id and the maker\'s key, not the store\'s', three.extensionId === mine.id && three.publicKey.equals(mine.key), three.extensionId);
ok('the same with the other kind of key', four.extensionId === ec.id && four.publicKey.equals(ec.key));
{ const d = await out(three.contents); ok('every file is there, as it was', files.every(([f, t]) => f.endsWith('/') || fs.readFileSync(path.join(d, f), 'utf8') === t)); }
ok('version 2 is refused, as in Chrome', /format/.test(await fails(() => parseCrx(crx2(mine.key, zip(files))))));
{ const other = Buffer.from(good); other[other.length - 9] ^= 1; ok('a package that is not as its maker signed it is refused', /signature/.test(await fails(() => parseCrx(other)))); }
ok('a package that somebody else signed is refused', /signature/.test(await fails(() => parseCrx(crx3([{ ...mine, sign: store.sign }], hash(mine.key), zip(files))))) && /signature/.test(await fails(() => parseCrx(crx3([{ ...mine, sign: () => Buffer.alloc(256, 7) }], hash(mine.key), zip(files))))));
ok('a package that is not the one that was announced is refused', /not the file/.test(await fails(() => parseCrx(good, '0'.repeat(64)))));
ok('a package whose key does not give its id is refused', /key/.test(await fails(() => parseCrx(crx3([store], hash(mine.key), zip(files))))));
ok('something else is refused', /format/.test(await fails(() => parseCrx(Buffer.from('<html>not a package</html>')))) && !!(await fails(() => parseCrx(good.subarray(0, 60)))));
for (const f of ['../out.txt', 'a/../../out.txt', '/out.txt', 'C:\\out.txt', '..\\out.txt', 'manifest.json:hidden', '..']) {
  if (process.platform !== 'win32' && f === '..\\out.txt') continue;   // (an ordinary file name there)
  ok(`a file named ${f} is refused`, /name/.test(await fails(() => out(zip([[f, 'x']]))))); }
ok('nothing was written outside', fs.readdirSync(root).every(x => /^\d+$/.test(x)) && !fs.existsSync(path.join(os.tmpdir(), 'out.txt')));
for (const [what, opts, stored] of [['damaged', { damage: true }, true], ['encrypted', { flags: 1 }]]) ok(`a ${what} file is refused`, !!(await fails(() => out(zip([['f.txt', 'some text here', stored]], opts)))));
ok('a zip that says a file is smaller than it is is refused', !!(await fails(() => { const z = zip([['f.txt', 'x'.repeat(9999)]]), i = z.lastIndexOf('PK\x01\x02'); z.writeUInt32LE(10, i + 24); return out(z); })));
for (const f of process.argv.slice(2)) { const p = await parseCrx(fs.readFileSync(f)), d = await out(p.contents); ok(`${path.basename(f)} opens`, fs.existsSync(path.join(d, 'manifest.json')), `${p.extensionId} in ${d}`); }
if (!process.argv[2]) fs.rmSync(root, { recursive: true });
process.exit(report('extension packages'));
