// The two profiles the tests and measurements use, the same every time they are made:
//   clean   somebody who just installed 3zT
//   heavy   somebody who has used it for long: 8,000 history entries, 300 bookmarks, a session of 30 tabs, 1 MB of
//           site icons, 200 downloads, and two extensions from the Chrome Web Store (Dark Reader, uBlock Origin Lite)
// Made up data only: the sites are under example.com and never opened, except the tab that was active.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { freshProfile } from './browser.mjs';

const EXTENSIONS = ['eimadpbcbfnmbkopoojfekhnkhdbieeh', 'ddkjiahejlhfcafbddmgiahcphecmpfh'];
const DAY = 86400000, NOW = Date.UTC(2026, 0, 1);   // (a fixed date, so the files are the same every time)

function random(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const WORDS = 'news video sport market travel recipe music weather الأخبار مباراة وصفة سفر سوق طقس كتاب صور laptop review guide forum release notes'.split(' ');

/* a 32x32 PNG of coloured noise (about 3 KB, like a detailed site icon) */
function icon(rnd) {
  const raw = Buffer.alloc(32 * (1 + 32 * 3)); for (let i = 0; i < raw.length; i++) raw[i] = i % 97 ? rnd() * 256 : 0;
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([len, b, crc]); };
  const head = Buffer.from([0, 0, 0, 32, 0, 0, 0, 32, 8, 2, 0, 0, 0]);
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}

/* ---------- extensions: the store's package (CRX3), unpacked the way 3zT keeps it ---------- */
function* fields(buf) {   // the few protocol buffer fields the package header needs
  let i = 0; const varint = () => { let v = 0, s = 1; for (;;) { const b = buf[i++]; v += (b & 127) * s; if (b < 128) return v; s *= 128; } };
  while (i < buf.length) { const tag = varint(); if ((tag & 7) !== 2) { varint(); continue; } const n = varint(); yield [Math.floor(tag / 8), buf.subarray(i, i + n)]; i += n; }
}
async function extension(id, root) {
  const url = `https://clients2.google.com/service/update2/crx?response=redirect&acceptformat=crx2,crx3&prodversion=140.0.0.0&x=${encodeURIComponent(`id=${id}&uc`)}`;
  let crx = null;
  for (let i = 0; i < 3 && !crx; i++) { const r = await fetch(url).catch(() => null); if (r && r.ok) crx = Buffer.from(await r.arrayBuffer()); }
  if (!crx || crx.toString('latin1', 0, 4) !== 'Cr24') throw new Error('no package from the store for ' + id);
  const head = [...fields(crx.subarray(12, 12 + crx.readUInt32LE(8)))];
  const want = [...fields(head.find(([n]) => n === 10000)[1])][0][1].toString('hex');
  const key = head.filter(([n]) => n === 2).map(([, v]) => [...fields(v)].find(([n]) => n === 1)[1]).find(k => crypto.createHash('sha256').update(k).digest('hex').slice(0, 32) === want);
  const dir = path.join(root, 'webstore', id, 'new'), zip = path.join(fs.mkdtempSync(path.join(os.tmpdir(), '3zt-crx-')), 'x.zip');
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(zip, crx.subarray(12 + crx.readUInt32LE(8)));
  if (process.platform === 'win32') execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', zip, '-C', dir]);
  else execFileSync('python3', ['-I', '-m', 'zipfile', '-e', zip, dir]);
  fs.rmSync(path.dirname(zip), { recursive: true });
  const file = path.join(dir, 'manifest.json'), m = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...m, key: key.toString('base64') }, null, 2));
  fs.renameSync(dir, path.join(path.dirname(dir), m.version + '_0'));
}

/* make profile `kind` in `dir` (inside a temporary folder; default TZT_PROFILE).
     active    the address of the tab that was open last (default: a new tab)
     tabs      how many tabs the heavy session has
     site      the website its other tabs are on (default: addresses that do not exist)
     settings  changes to the settings */
export async function makeProfile(kind, { dir, active = '', tabs = 30, site = '', settings = {} } = {}) {
  if (kind === 'clean') return freshProfile(Object.keys(settings).length ? { 'settings.json': settings } : {}, dir);
  const rnd = random(7), pick = a => a[Math.floor(rnd() * a.length)], title = () => [pick(WORDS), pick(WORDS), pick(WORDS)].join(' ');
  const hosts = Array.from({ length: 125 }, (_, i) => `site${i}.example.com`);
  const page = () => `https://${pick(hosts)}/${pick(['', 'news/', 'watch?v=', 'p/'])}${Math.floor(rnd() * 1e6)}`;
  const icons = {}; for (const h of hosts) { const d = icon(rnd); icons['h:' + h] = d; icons[`u:https://${h}`] = d; }
  const p = freshProfile({
    'settings.json': { lang: 'ar', restoreTabs: true, bounds: { x: 60, y: 40, width: 1366, height: 768 }, ...settings },
    'history.json': Array.from({ length: 8000 }, (_, i) => ({ url: page(), title: title(), t: NOW - (8000 - i) * DAY / 100 })),
    'bookmarks.json': { children: Array.from({ length: 10 }, () => ({ title: title(), children: Array.from({ length: 29 }, () => ({ title: title(), url: page() })) }))
      .concat(Array.from({ length: 10 }, () => ({ title: title(), url: page() }))) },
    'favicons.json': icons,
    'session.json': { windows: [{ bounds: { x: 60, y: 40, width: 1366, height: 768 }, maximized: false, active: tabs - 1,
      tabs: Array.from({ length: tabs }, (_, i) => (i === tabs - 1 ? { url: active, title: '' } : { url: site ? `${site}/tab/${i}` : page(), title: title() })) }], closed: [] },
    'downloads.json': Array.from({ length: 200 }, (_, i) => { const url = page(), size = Math.floor(rnd() * 5e7), t = NOW - (200 - i) * DAY / 4; return { id: String(1000 + i), added: t, url, urlChain: [url], name: `file-${i}.zip`, mime: 'application/zip', total: size, received: size, state: 'completed', paused: false, startTime: t / 1000, path: path.join(os.tmpdir(), `file-${i}.zip`), canResume: false, etag: '', lastModified: '', speed: 0, end: t + 9000 }; })
  }, dir);
  if (!process.env.NOEXT) for (const id of EXTENSIONS) await extension(id, p);
  return p;
}
