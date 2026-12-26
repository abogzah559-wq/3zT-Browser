'use strict';
/*
 * An update being installed right now (its setup runs after the browser has closed, see updater.js). A copy opened
 * meanwhile asks the setup to open 3zT again, with the same arguments, when it is done. Loaded before anything else.
 */
const fs = require('fs');
const path = require('path');

/* one command-line argument the way Windows reads it back (CommandLineToArgvW):
   backslashes are only special right before a quote, so they are doubled there */
function quoteArg(a) {
  a = String(a);
  if (a && !/[\s"]/.test(a)) return a;
  let out = '"', bs = 0;
  for (const ch of a) {
    if (ch === '\\') { bs++; continue; }
    if (ch === '"') { out += '\\'.repeat(bs * 2 + 1) + '"'; bs = 0; continue; }
    out += '\\'.repeat(bs) + ch; bs = 0;
  }
  return out + '\\'.repeat(bs * 2) + '"';
}

/* true: this copy has to close at once. `dir`: the profile's update folder */
function waitIfInstalling(dir) {
  if (process.platform !== 'win32') return false;
  const lock = path.join(dir, 'installing.lock');
  let at = 0; try { at = +fs.readFileSync(lock, 'utf8') || fs.statSync(lock).mtimeMs; } catch (e) { return false; }
  if (Math.abs(Date.now() - at) > 3 * 60 * 1000) { try { fs.unlinkSync(lock); } catch (e) {} return false; }   // stale (or from a clock that was wrong)
  try { fs.writeFileSync(path.join(dir, 'relaunch.flag'), process.argv.slice(1).map(quoteArg).join(' ')); } catch (e) { return false; }
  return true;
}

module.exports = { waitIfInstalling };
