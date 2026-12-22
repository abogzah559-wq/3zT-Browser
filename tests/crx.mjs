// Chrome extension packages (src/crx.js): packages made here, good and damaged ones, and none may write outside its folder.
//   node tests/crx.mjs [package.crx …]     (packages given are only read and put into a folder)
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { ok, report } from './lib/report.mjs';

const { parseCrx, unzip } = createRequire(import.meta.url)('../src/crx.js');
const root = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-crx-')), le = (n, size) => { const b = Buffer.alloc(size); b.writeUIntLE(n, 0, size); return b; };
function zip(files, { damage, flags = 0 } = {}) {
  const parts = [], list = []; let at = 0;
  for (const [name, text, stored] of files) {
    const n = Buffer.from(name), d = Buffer.from(text), z = stored ? Buffer.from(d) : zlib.deflateRawSync(d), crc = zlib.crc32(d); if (damage) z[z.length >> 1] ^= 1;
    const same = Buffer.concat([le(20, 2), le(flags, 2), le(stored ? 0 : 8, 2), le(0, 4), le(crc, 4), le(z.length, 4), le(d.length, 4), le(n.length, 2)]);
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), same, le(3, 2), n, Buffer.from('xyz'), z]);   // (an extra field of 3 bytes)
    list.push(Buffer.concat([Buffer.from('PK\x01\x02'), le(20, 2), same, le(0, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(at, 4), n])); parts.push(local); at += local.length;
  }
  const dir = Buffer.concat(list);
  return Buffer.concat([...parts, dir, Buffer.from('PK\x05\x06'), le(0, 4), le(files.length, 2), le(files.length, 2), le(dir.length, 4), le(at, 4), le(0, 2)]);
}
const varint = n => { const b = []; while (n > 127) { b.push((n % 128) | 128); n = Math.floor(n / 128); } return Buffer.from([...b, n]); };
const field = (k, b) => Buffer.concat([varint(k * 8 + 2), varint(b.length), b]), key = () => crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'der' } }).publicKey;
const hash = k => crypto.createHash('sha256').update(k).digest().subarray(0, 16), name = h => h.toString('hex').replace(/./g, c => String.fromCharCode(97 + parseInt(c, 16)));
const crx3 = (keys, id, body) => { const head = Buffer.concat([...keys.map(k => field(2, Buffer.concat([field(1, k), field(2, Buffer.alloc(256, 7))]))), field(10000, field(1, id))]); return Buffer.concat([Buffer.from('Cr24'), le(3, 4), le(head.length, 4), head, body]); };
const crx2 = (k, body) => Buffer.concat([Buffer.from('Cr24'), le(2, 4), le(k.length, 4), le(128, 4), k, Buffer.alloc(128, 9), body]);
const fails = async f => { try { await f(); return ''; } catch (e) { return e.message || 'failed'; } };
let n = 0; const out = async b => { const d = path.join(root, String(n++)); fs.mkdirSync(d); await unzip(b, d); return d; };

const maker = key(), store = key(), files = [['manifest.json', '{"version":"1"}'], ['img/', '', true], ['js/صفحة.js', 'let x = 1;\n'.repeat(5000)], ['empty.txt', ''], ['a/b/c.bin', 'plain', true]];
const three = parseCrx(crx3([store, maker], hash(maker), zip(files))), two = parseCrx(crx2(maker, zip(files)));
ok('version 3: the id and the maker\'s key, not the store\'s', three.extensionId === name(hash(maker)) && three.publicKey.equals(maker), three.extensionId);
ok('version 2: the id and the key', two.extensionId === three.extensionId && two.publicKey.equals(maker));
for (const [v, p] of [[3, three], [2, two]]) { const d = await out(p.contents); ok(`version ${v}: every file is there, as it was`, files.every(([f, t]) => f.endsWith('/') || fs.readFileSync(path.join(d, f), 'utf8') === t)); }
ok('a package whose key does not give its id is refused', /key/.test(await fails(() => parseCrx(crx3([store], hash(maker), zip(files))))));
ok('something else is refused', /format/.test(await fails(() => parseCrx(Buffer.from('<html>not a package</html>')))) && !!(await fails(() => parseCrx(crx3([maker], hash(maker), zip(files)).subarray(0, 60)))));
for (const f of ['../out.txt', 'a/../../out.txt', '/out.txt', 'C:\\out.txt', '..\\out.txt', 'manifest.json:hidden', '..']) {
  if (process.platform !== 'win32' && f === '..\\out.txt') continue;   // (an ordinary file name there)
  ok(`a file named ${f} is refused`, /name/.test(await fails(() => out(zip([[f, 'x']]))))); }
ok('nothing was written outside', fs.readdirSync(root).every(x => /^\d+$/.test(x)) && !fs.existsSync(path.join(os.tmpdir(), 'out.txt')));
for (const [what, opts, stored] of [['damaged', { damage: true }, true], ['encrypted', { flags: 1 }]]) ok(`a ${what} file is refused`, !!(await fails(() => out(zip([['f.txt', 'some text here', stored]], opts)))));
ok('a zip that says a file is smaller than it is is refused', !!(await fails(() => { const z = zip([['f.txt', 'x'.repeat(9999)]]), i = z.lastIndexOf('PK\x01\x02'); z.writeUInt32LE(10, i + 24); return out(z); })));
for (const f of process.argv.slice(2)) { const p = parseCrx(fs.readFileSync(f)), d = await out(p.contents); ok(`${path.basename(f)} opens`, fs.existsSync(path.join(d, 'manifest.json')), `${p.extensionId} in ${d}`); }
if (!process.argv[2]) fs.rmSync(root, { recursive: true });
process.exit(report('extension packages'));
