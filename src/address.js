'use strict';
/*
 * Is what was typed an address, or words to search for? The only place that decides it (the bar, the new tab page, a
 * link another program gives). An ending has to exist (Public Suffix List): "node.js" and "3.14" are words. The names
 * a home or a company gives its own computers count too, and so does everything with a port or a "/" behind it.
 */
const { pathToFileURL } = require('url');

const SCHEME = /^(https?|file|chrome-extension|about|view-source):(?=\S)/i, DRIVE = /^"?([a-z]:[\\/][^"]*|\\\\[^\\"]+\\[^"]+)"?$/i;
const NEAR = /(^|\.)(local|localhost|localdomain|lan|home|internal|intranet|corp|test)$/i;
const LINE = /^([^\s/?#:@[\]]+|\[[\da-f:.]+\])(:\d{2,5})?([/?#]\S*)?$/i;   // name or [IPv6], port, the rest

/* the address, or null: these are words */
function addressOf(text) {
  const t = String(text || '').trim(), drive = DRIVE.exec(t);
  if (SCHEME.test(t)) return t;
  if (drive) return pathToFileURL(drive[1], { windows: true }).href;
  const [, name, port, rest = ''] = LINE.exec(t) || []; if (!name || !URL.canParse('http://' + t)) return null;
  const number = /^(\d{1,3}(\.\d{1,3}){3}|\[.*)$/.test(name), dots = /^[\p{L}\p{N}_-]+(\.[\p{L}\p{N}\p{M}_-]+)+\.?$/u.test(name);
  if (number || NEAR.test(name) && (dots || /^localhost$/i.test(name)) || port && /^[a-z][\w-]*$/i.test(name)) return 'http://' + t;
  if (!dots || !/\p{L}/u.test(name)) return null;
  return port || rest[0] === '/' || require('./vendor/tldts').parse(name).isIcann ? 'https://' + t : null;
}
const search = words => 'https://www.google.com/search?q=' + encodeURIComponent(words);   // (always Google)
module.exports = { addressOf, search };
