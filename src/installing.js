'use strict';
/*
 * An update being installed right now (its setup runs after the browser has closed, see updater.js). A copy opened
 * meanwhile asks the setup to open 3zT again, with the same arguments, when it is done. Loaded before anything else,
 * with the little that boot.js and updater.js both need.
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
  if (Math.abs(Date.now() - at) > 3 * 60 * 1000) { try { fs.unlinkSync(lock); } catch (e) {} return false; }   // stale
  try { fs.writeFileSync(path.join(dir, 'relaunch.flag'), process.argv.slice(1).map(quoteArg).join(' ')); } catch (e) { return false; }
  return true;
}

const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
/* a folder can be held for a moment, for example by an antivirus */
function move(from, to, tries = 40) {
  for (let i = 1; ; i++) try { return fs.renameSync(from, to); } catch (e) { if (i > tries) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); }
}

module.exports = { waitIfInstalling, readJson, move };
