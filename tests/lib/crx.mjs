// Extension packages (CRX3), made and signed here the way the store's are.
//   maker(): a key of its own: { key, sign(data), id }      pack(maker, files): a package      zip([[name, text, stored], …])
import crypto from 'node:crypto';
import zlib from 'node:zlib';

export const le = (n, size) => { const b = Buffer.alloc(size); b.writeUIntLE(n, 0, size); return b; };
export function zip(files, { damage, flags = 0 } = {}) {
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
const field = (k, b) => Buffer.concat([varint(k * 8 + 2), varint(b.length), b]);

export const hash = k => crypto.createHash('sha256').update(k).digest().subarray(0, 16), name = h => h.toString('hex').replace(/./g, c => String.fromCharCode(97 + parseInt(c, 16)));
/* kind: 'rsa', or 'ec' (the other one a package may be signed with) */
export function maker(kind = 'rsa') {
  const { publicKey: key, privateKey } = crypto.generateKeyPairSync(kind, { modulusLength: 2048, namedCurve: 'P-256', publicKeyEncoding: { type: 'spki', format: 'der' } });
  return { key, kind, id: name(hash(key)), sign: data => crypto.sign('sha256', data, privateKey) };
}
/* version 3: signed by all of `makers`, with the id of one of them */
export function crx3(makers, id, body) {
  const signed = field(1, id), text = Buffer.concat([Buffer.from('CRX3 SignedData\0'), le(signed.length, 4), signed, body]);
  const head = Buffer.concat([...makers.map(m => field(m.kind === 'ec' ? 3 : 2, Buffer.concat([field(1, m.key), field(2, m.sign(text))]))), field(10000, signed)]);
  return Buffer.concat([Buffer.from('Cr24'), le(3, 4), le(head.length, 4), head, body]);
}
/* files: { name: text or object } */
export const pack = (m, files) => crx3([m], hash(m.key), zip(Object.entries(files).map(([n, t]) => [n, typeof t === 'string' ? t : JSON.stringify(t)])));
