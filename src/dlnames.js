'use strict';
const path = require('path');

/* the file's name the way Chrome picks it. Electron's item.getFilename() gives up ("download") as soon as the
   name is not plain English (filename*=UTF-8''... or Arabic letters), so the header is read here. */
const MIME_EXT = { 'application/pdf': '.pdf', 'application/zip': '.zip', 'application/x-rar-compressed': '.rar', 'application/vnd.rar': '.rar',
  'application/x-7z-compressed': '.7z', 'video/mp4': '.mp4', 'video/webm': '.webm', 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a',
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp', 'text/plain': '.txt', 'application/json': '.json',
  'application/vnd.android.package-archive': '.apk', 'application/x-msdownload': '.exe', 'application/x-msi': '.msi' };
const text = (charset, bytes) => new TextDecoder(charset).decode(Buffer.from(bytes, 'latin1'));
function nameFromDisposition(cd) {
  if (!cd) return '';
  // filename*=charset'lang'percent-encoded (RFC 5987) wins over filename=
  const star = /filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i.exec(cd);
  if (star) {
    const raw = star[2].trim().replace(/^"|"$/g, '');
    try {
      if (/^utf-?8$/i.test(star[1]) || !star[1]) return decodeURIComponent(raw);
      return text(star[1], unescape(raw));
    } catch (e) {}
  }
  const m = /(?:^|;)\s*filename\s*=\s*("((?:[^"\\]|\\.)*)"|[^;]+)/i.exec(cd);
  if (!m) return '';
  let n = (m[2] != null ? m[2].replace(/\\(.)/g, '$1') : m[1]).trim();
  if (/%[0-9a-f]{2}/i.test(n)) { try { n = decodeURIComponent(n); } catch (e) {} }   // some servers percent-encode it
  // =?UTF-8?B?…?= and =?UTF-8?Q?…?= (RFC 2047)
  n = n.replace(/=\?([\w-]+)\?([bq])\?([^?]*)\?=(?:\s+(?==\?))?/gi, (all, set, how, s) => { try { return text(set, /b/i.test(how) ? atob(s) : unescape(s.replace(/_/g, ' ').replace(/=/g, '%'))); } catch (e) { return all; } });
  // UTF-8 bytes that arrived as Latin-1 letters
  if (/[\u00c0-\u00ff][\u0080-\u00bf]/.test(n)) { const u = Buffer.from(n, 'latin1').toString('utf8'); if (!u.includes('\ufffd')) n = u; }
  return n;
}
function nameFromUrl(u) {
  try { const seg = new URL(u).pathname.split('/').filter(Boolean).pop() || ''; return decodeURIComponent(seg); } catch (e) { return ''; }
}
function safeName(n) {
  // no path characters, and no invisible direction marks (they can disguise "invoice‮fdp.exe" as a PDF)
  n = String(n || '').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\u061c\ufeff]/g, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^[\s.]+|[\s.]+$/g, '');
  if (n.length > 200) { const [ext] = /\.\w{1,12}$/.exec(n) || ['']; n = n.slice(0, 200 - ext.length).trimEnd() + ext; }
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) n = '_' + n;   // names Windows reserves
  return n;
}
function pickName(item, hint) {
  let n = '';
  try { n = nameFromDisposition(item.getContentDisposition()); } catch (e) {}
  const given = item.getFilename();
  if (!n && hint) n = hint;                 // the page's <a download="name">
  if (!n && given && given !== 'download') n = given;
  if (!n) n = nameFromUrl(item.getURL()) || nameFromUrl((item.getURLChain() || []).slice(-1)[0]) || 'download';
  n = safeName(n) || 'download';
  const ext = MIME_EXT[String(item.getMimeType() || '').split(';')[0].toLowerCase()];
  if (ext && !path.extname(n)) n += ext;
  return n;
}

module.exports = { pickName };
