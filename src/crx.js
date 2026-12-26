'use strict';
/*
 * Chrome extension packages (.crx): which extension it is, that its maker signed it, and its files put into a folder. A
 * package is a short header with the maker's public key, whose hash is the extension's id, and then a zip (webstore.js).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { promisify } = require('util');
const inflate = promisify(zlib.inflateRaw), verify = promisify(crypto.verify);   // (both beside the main thread)

const idOf = hash => hash.subarray(0, 16).toString('hex').replace(/./g, c => String.fromCharCode(97 + parseInt(c, 16)));
const idOfKey = key => idOf(crypto.createHash('sha256').update(key).digest());

/* the fields of a protocol buffers message: [number, bytes] */
function* fields(b) {
  let i = 0;
  const varint = () => { let v = 0, x = 128; for (let m = 1; x & 128; m *= 128) { x = b[i++]; if (x === undefined) throw new Error('Invalid CRX header'); v += (x & 127) * m; } return v; };
  while (i < b.length) {
    const tag = varint(), kind = tag % 8;
    if (kind === 0) { varint(); continue; }
    const n = kind === 2 ? varint() : kind === 1 ? 8 : 4;
    yield [Math.floor(tag / 8), b.subarray(i, i += n)];
  }
}

/* a package that is whole and its maker's, looked at as Chrome does: { extensionId, publicKey, contents (the zip) }.
   `sha`: the SHA-256 it has to have, if that is known */
async function parseCrx(b, sha) {
  if (b.toString('latin1', 0, 4) !== 'Cr24' || b.readUInt32LE(4) !== 3) throw new Error('Invalid CRX format');
  if (sha && Buffer.from(await crypto.webcrypto.subtle.digest('SHA-256', b)).toString('hex') !== sha) throw new Error('Invalid CRX: not the file it should be');
  const n = b.readUInt32LE(8), contents = b.subarray(12 + n), head = [...fields(b.subarray(12, 12 + n))], one = (list, k) => (list.find(([f]) => f === k) || [])[1];
  const signed = one(head, 10000), id = signed && one([...fields(signed)], 1);
  if (!id) throw new Error('Invalid CRX signed data');
  // signed by its maker and by the store (RSA or ECDSA): the maker's key is the one that gives the id
  const extensionId = idOf(id), proofs = head.filter(([f]) => f === 2 || f === 3).map(([, p]) => [...fields(p)]);
  const [key, signature] = proofs.map(p => [one(p, 1), one(p, 2)]).find(([k]) => k && idOfKey(k) === extensionId) || [];
  if (!signature) throw new Error('Invalid CRX key');
  const size = Buffer.alloc(4); size.writeUInt32LE(signed.length);
  if (!await verify('sha256', Buffer.concat([Buffer.from('CRX3 SignedData\0'), size, signed, contents]), { key, format: 'der', type: 'spki' }, signature)) throw new Error('Invalid CRX signature');
  return { extensionId, publicKey: key, contents };
}

/* every file of a zip into `dir`; nothing may land outside it */
async function unzip(b, dir) {
  const bad = why => { throw new Error('Invalid CRX contents: ' + why); };
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])); if (end < 0) bad('no list of files');
  const jobs = [];
  for (let i = b.readUInt32LE(end + 16), left = b.readUInt16LE(end + 10); left; left--) {
    if (b.readUInt32LE(i) !== 0x02014b50) bad('list of files');
    const flags = b.readUInt16LE(i + 8), method = b.readUInt16LE(i + 10), crc = b.readUInt32LE(i + 16), packed = b.readUInt32LE(i + 20), size = b.readUInt32LE(i + 24), at = b.readUInt32LE(i + 42);
    const n = b.readUInt16LE(i + 28), name = b.toString('utf8', i + 46, i + 46 + n), file = path.resolve(dir, name);
    i += 46 + n + b.readUInt16LE(i + 30) + b.readUInt16LE(i + 32);
    if (!file.startsWith(path.resolve(dir) + path.sep) || /[:\0]/.test(name)) bad('name ' + name);
    if (/[\\/]$/.test(name)) continue;
    if (flags & 1 || ![0, 8].includes(method)) bad('packed in an unknown way: ' + name);
    const from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(from, from + packed);
    jobs.push(async () => {
      const data = method ? (size ? await inflate(raw, { maxOutputLength: size }) : raw.subarray(0, 0)) : raw;
      if (data.length !== size || zlib.crc32(data) !== crc) bad('damaged: ' + name);
      await fs.promises.mkdir(path.dirname(file), { recursive: true }); await fs.promises.writeFile(file, data);
    });
  }
  // eight at a time: some extensions have thousands of files, and each one is an open handle. After a fault nothing more is written
  let fault = null;
  await Promise.all(Array.from({ length: 8 }, async () => { for (let j; (j = jobs.shift());) try { await j(); } catch (e) { fault ||= e; jobs.length = 0; } }));
  if (fault) throw fault;
}

module.exports = { parseCrx, unzip, idOfKey };
