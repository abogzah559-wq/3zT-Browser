'use strict';
/*
 * Cookie popups: DuckDuckGo's Autoconsent (src/vendor/autoconsent, fetched at build time) answers them with
 * "reject" / "necessary only" the way a person would, so the page carries on as if you had clicked it (no hidden
 * popup leaving the page locked). A page is sent the library and only the rules that can apply to it.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { promisify } = require('util');
const unpack = promisify(require('zlib').brotliDecompress);
const Kept = require('./kept');

const DIR = path.join(__dirname, 'vendor', 'autoconsent');
let code = '', rules = null, own = [], lib = null;
const cache = new Kept(100);   // page (without its query) -> its rules

/* once, for the first page that shows signs of a popup */
let loading = null;
async function load() {
  const read = f => fs.promises.readFile(f, 'utf8');
  const [c, r, o] = await Promise.all([read(path.join(DIR, 'autoconsent.cjs.js')), fs.promises.readFile(path.join(DIR, 'compact-rules.json.br')).then(unpack),
    read(path.join(__dirname, 'consent-rules.json'))]);   // (the last: 3zT's own rules, for popups the shared list does not know yet)
  // only its rule filter is used here, in a bare JavaScript context: no Node, no require, no process, no files
  const m = { exports: {} }, quiet = Object.fromEntries(['log', 'warn', 'error', 'debug', 'info'].map(k => [k, () => {}]));
  vm.runInNewContext(c, { module: m, exports: m.exports, URL, console: quiet }, { timeout: 2000 });
  if (typeof m.exports.filterCompactRules !== 'function') throw new Error('Autoconsent: unexpected library');
  await new Promise(setImmediate);
  rules = JSON.parse(r); own = JSON.parse(o); code = c; lib = m.exports;
}

async function forPage(url) {
  await (loading ||= load().catch(e => { loading = null; console.warn('[3zT] autoconsent', e.message); }));   // (the next page tries again)
  if (!lib) return null;
  let key; try { const x = new URL(url); key = x.hostname + x.pathname; } catch (e) { return null; }   // rules can depend on the path
  let of = cache.get(key);
  if (!of) {
    try { of = lib.filterCompactRules(rules, { url, mainFrame: true }); } catch (e) { return null; }
    cache.set(key, of);
  }
  return { code, rules: of, own: own.filter(r => { try { return new RegExp(r.runContext.urlPattern).test(url); } catch (e) { return false; } }) };
}

/* no page is open: 2 MB that the next one with a popup reads again */
const rest = () => { if (lib) { loading = rules = lib = null; own = []; code = ''; cache.clear(); } };
module.exports = { forPage, rest };
