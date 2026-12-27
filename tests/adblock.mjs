// The ad blocker (src/adblock.js) decides exactly like a plain, slow reading of the same lists, kept here as the
// reference: every host of the lists and as many others, with every kind of request (200,000 addresses or more).
//
//   node tests/adblock.mjs [folder with easylist.txt and easyprivacy.txt]        (default: downloads them)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { ok, report } from './lib/report.mjs';

const require = createRequire(import.meta.url), { AdBlocker } = require('../src/adblock.js'), { site } = require('../src/domains.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-lists-')), texts = [];
for (const l of ['easylist', 'easyprivacy']) {
  texts.push(process.argv[2] ? fs.readFileSync(path.join(process.argv[2], l + '.txt'), 'utf8') : await (await fetch(`https://easylist.to/easylist/${l}.txt`)).text());
  fs.writeFileSync(path.join(dir, l + '.txt'), texts.at(-1));
}

/* ---------- the reference ---------- */
const KINDS = { script: ['script'], image: ['image'], stylesheet: ['stylesheet'], object: ['object'], xmlhttprequest: ['xhr'], xhr: ['xhr'], subdocument: ['subFrame'], frame: ['subFrame'],
  ping: ['ping'], beacon: ['ping'], media: ['media'], font: ['font'], websocket: ['webSocket'], other: ['other', 'cspReport'] }, ALL = [...new Set(Object.values(KINDS).flat())];
const first = new AdBlocker(dir), seedHosts = /const SEED = `([^`]*)`/.exec(fs.readFileSync(new URL('../src/adblock.js', import.meta.url), 'utf8'))[1].split(/\s+/).filter(x => x && !x.includes('/'));
const ref = { block: new Set(seedHosts), block3p: new Set(), typed: new Map(), allow: new Set(), allowTyped: new Map(), popup: new Set(), except: [] };
for (const line of texts.join('\n').split('\n').map(l => l.trim())) {
  const m = /^(@@)?\|\|([a-z0-9][a-z0-9.-]*\.[a-z]{2,})\^(?:\$(.*))?$/i.exec(line); if (!m || line.includes('#')) continue;
  const host = m[2].toLowerCase(), o = (m[3] || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean), third = o.some(x => x === 'third-party' || x === '3p');
  const plain = x => ['third-party', '3p', 'important', 'match-case'].includes(x), kind = x => KINDS[x.replace(/^~/, '')];
  if (!m[1] && o.includes('popup')) { if (o.every(x => x === 'popup' || (plain(x) && x !== 'match-case'))) ref.popup.add(host); continue; }
  if (o.some(x => !plain(x) && !kind(x))) continue;
  const yes = o.filter(x => kind(x) && x[0] !== '~').flatMap(kind), no = o.filter(x => kind(x) && x[0] === '~').flatMap(kind);
  const types = yes.length ? new Set(yes) : no.length ? new Set(ALL.filter(t => !no.includes(t))) : null, more = (map, v) => map.set(host, [...(map.get(host) || []), v]);
  if (m[1]) { if (!third) { if (types) more(ref.allowTyped, types); else ref.allow.add(host); } } else if (types) more(ref.typed, { types, third }); else (third ? ref.block3p : ref.block).add(host);
}
// the exceptions for some sites, or for some addresses of a host: "@@||host/path*^|$domain=a.com|~b.a.com,script"
for (const line of texts.join('\n').split('\n').map(l => l.trim())) {
  const m = /^@@\|\|([a-z0-9][a-z0-9.-]*\.[a-z]{2,})([/^:?*][^$\s]*)?(?:\$(.*))?$/i.exec(line); if (!m || line.includes('#')) continue;
  const o = (m[3] || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean), of = o.find(x => /^(domain|from)=/.test(x)), sites = of ? of.replace(/^\w+=/, '').split('|') : [], third = o.some(x => x === 'third-party' || x === '3p');
  const rest = o.filter(x => x !== of && !['third-party', '3p', 'important', 'match-case'].includes(x)); if (rest.some(x => !KINDS[x.replace(/^~/, '')]) || (!of && !third && m[2] === '^')) continue;
  const yes = rest.filter(x => x[0] !== '~').flatMap(x => KINDS[x]), no = rest.filter(x => x[0] === '~').flatMap(x => KINDS[x.slice(1)]);
  ref.except.push({ host: m[1].toLowerCase(), path: m[2] || '', types: yes.length ? yes : no.length ? ALL.filter(t => !no.includes(t)) : [...ALL, 'mainFrame'], only: sites.filter(x => x[0] !== '~'), not: sites.filter(x => x[0] === '~').map(x => x.slice(1)) });
}
/* does a path follow a list's pattern? Read letter by letter */
function follows(p, at) {
  if (!p) return true; const [c, ...rest] = p, more = p.slice(1);
  if (c === '*') return follows(more, at) || (!!at && follows(p, at.slice(1)));
  if (c === '^') return at ? /[^\w.%-]/.test(at[0]) && follows(more, at.slice(1)) : follows(more, at);
  if (c === '|' && !rest.length) return !at;
  return !!at && at[0].toLowerCase() === c.toLowerCase() && follows(more, at.slice(1));
}
const byHost = ref.except.reduce((m, x) => m.set(x.host, [...(m.get(x.host) || []), x]), new Map());
const excepted = (url, h, p, type) => up(h).some(x => (byHost.get(x) || []).some(r => r.types.includes(type) && !up(p).some(n => r.not.includes(n)) && (!r.only.length || up(p).some(n => r.only.includes(n))) && follows(r.path, url.slice(url.indexOf('/', 8)))));
const up = h => h.split('.').map((_, i, a) => a.slice(i).join('.')), has = (set, h) => up(h).some(x => set.has(x));
const expected = (url, page, type) => blocked(url, page, type) && !excepted(url, new URL(url).hostname, new URL(page).hostname, type);
function blocked(url, page, type) {
  const h = new URL(url).hostname, p = new URL(page).hostname, third = site(p) !== site(h);
  if (has(ref.allow, h) || up(h).some(x => (ref.allowTyped.get(x) || []).some(s => s.has(type)))) return false;
  if (has(ref.block, h)) return third; if (has(ref.block3p, h)) return third;
  if (third && (AdBlocker.isRotatingAd(url, type) || h === 'connect.facebook.net' && /^\/(.*\/)?(signals\/|fbevents\.js)/.test(new URL(url).pathname))) return true;
  return third && up(h).some(x => (ref.typed.get(x) || []).some(r => r.types.has(type)));
}
const expectedPage = (url, opener, clicked) => { const h = new URL(url).hostname; return !has(ref.allow, h) && site(new URL(opener).hostname) !== site(h) && (has(ref.popup, h) || (!clicked && (has(ref.block, h) || has(ref.block3p, h)))); };

/* ---------- both on the same addresses ---------- */
let r = 7; const rnd = n => (r = (r * 48271) % 2147483647) % n, word = () => Array.from({ length: 3 + rnd(9) }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[rnd(36)]).join('');
const hosts = [...ref.block, ...ref.block3p, ...ref.popup, ...ref.typed.keys(), ...ref.allow, ...ref.allowTyped.keys()], types = [...ALL, 'mainFrame'], tests = [];
for (const h of hosts) {
  const near = [h, `${word()}.${h}`, `${word()}${h}`, h.split('.').slice(1).join('.') || h, `${h}.${word()}.com`, h.replace(/.$/, c => (c === 'm' ? 'n' : 'm'))][rnd(6)], page = rnd(8) ? `https://${word()}.com/` : `https://www.${h}/`;
  tests.push([`https://${h}/${word()}.js`, page, types[rnd(types.length)]], [`https://${near}/${rnd(3) ? word() : 'Ab3dEf7h1j/12345'}`, page, types[rnd(types.length)]]);
}
// every exception: an address it means and one it does not, on its sites, on one it leaves out and on another
const more = ref.except.flatMap(x => { const path = x.path.replaceAll('*', 'x1').replace(/\|$/, '').replaceAll('^', '/'), at = path[0] === '/' ? path : '/' + path;
  return [...x.only.slice(0, 3), ...x.only.slice(-1), ...x.not.slice(0, 1), 'site.example'].flatMap(on => [[`https://${x.host}${at}`, `https://www.${on}/`, x.types[0]], [`https://${x.host}/z${at}`, `https://${on}/`, x.types[0]], [`https://cdn.${x.host}${at}`, `https://${on}/`, types[rnd(types.length)]]]); });
const saved = more.filter(([u, p, t]) => blocked(u, p, t) && !expected(u, p, t)); tests.push(...more);
const wrong = b => tests.filter(([u, p, t], i) => b.shouldBlock(u, p, t) !== expected(u, p, t) || b.isAdPage(u, p, !!(i % 2)) !== expectedPage(u, p, !!(i % 2))).map(x => x.join(' '));

ok('the built-in names work before the lists are read', first.shouldBlock('https://ads.doubleclick.net/x', 'https://a.com/', 'script') && !first.shouldBlock('https://example.org/x', 'https://a.com/', 'script') && !first.full, `${first.ruleCount} names`);
let longest = 0, t = performance.now(), on = true; const watch = () => { const n = performance.now(); longest = Math.max(longest, n - t); t = n; if (on) setImmediate(watch); }; watch();
await first.load(); let reading = longest;
// (a test machine that stands still for a moment is not the browser's doing, and does not do so three times in the same place)
for (let i = 0; i < 2; i++) { const again = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-lists-')); for (const f of fs.readdirSync(dir)) if (f !== 'lists.bin') fs.cpSync(path.join(dir, f), path.join(again, f), { recursive: true }); await new Promise(y => setTimeout(y, 50)); longest = 0; t = performance.now(); await new AdBlocker(again).load(); reading = Math.min(reading, longest); fs.rmSync(again, { recursive: true }); }
longest = 0; t = performance.now();
const a = wrong(first); ok(`decides like the reference on ${tests.length} addresses`, tests.length >= 200000 && !a.length, `${a.length} different ${a.slice(0, 3).join(' | ')}`);
ok('what the lists let through where it repairs a website is let through there', saved.length > 300 && !saved.some(t => first.shouldBlock(...t)), `${saved.filter(t => !first.shouldBlock(...t)).length} of ${saved.length} addresses of ${new Set(saved.map(x => new URL(x[1]).hostname)).size} websites, with ${ref.except.length} exceptions`);
const S = 'https://shop.example/', net = (u, p = S) => first.shouldBlock(u, p, 'script');
ok('"Continue with Facebook" is not stopped, Facebook\'s tracking is', !net('https://connect.facebook.net/en_US/sdk.js') && !net('https://connect.facebook.net/ar_AR/sdk.js?hash=1') && net('https://connect.facebook.net/en_US/fbevents.js') && net('https://connect.facebook.net/signals/config/123?v=2.9'));
ok('counts every rule once', first.ruleCount === ref.block.size + ref.block3p.size + ref.typed.size, `${first.ruleCount} rules`);
t = performance.now(); longest = 0; const from = t, second = new AdBlocker(dir); await second.load(); const took = performance.now() - from; on = false;
const b = wrong(second); ok('the same after reading its saved tables', second.full && !b.length, `${b.length} different, read in ${took.toFixed(1)} ms, ${(fs.statSync(path.join(dir, 'lists.bin')).size / 1024).toFixed(0)} KB`);
ok('reading the lists never holds the browser up', reading < 40 && longest < 20, `longest piece ${reading.toFixed(1)} ms as text, ${longest.toFixed(1)} ms saved`);
fs.writeFileSync(path.join(dir, 'lists.bin'), fs.readFileSync(path.join(dir, 'lists.bin')).subarray(0, 5000));
const cut = new AdBlocker(dir); await cut.load(); ok('a damaged file is made again from the lists', cut.full && cut.ruleCount === first.ruleCount, `${cut.ruleCount} rules`);
// downloaded: only the lines it reads are kept, and it decides the same
const kept = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-lists-')), fresh = new AdBlocker(kept), text = u => texts[/easyprivacy/.test(u) ? 1 : 0]; await fresh.refresh(async u => ({ ok: true, text: async () => text(u) }), true);
const c = wrong(fresh), whole = texts.reduce((n, t) => n + t.length, 0), packed = ['easylist', 'easyprivacy'].map(l => fs.readFileSync(path.join(kept, l + '.txt.gz'))), left = packed.reduce((n, b) => n + gunzipSync(b).length, 0), disk = packed.reduce((n, b) => n + b.length, 0);
ok('downloaded lists are kept without what is not read, and decide the same', fresh.full && fresh.ruleCount === first.ruleCount && !c.length && left < whole * .8 && disk < left / 2, `${c.length} different, ${(whole / 1048576).toFixed(1)} -> ${(left / 1048576).toFixed(1)} MB, ${(disk / 1048576).toFixed(1)} on the disk`);
// (blanks around a line and Windows' line ends change nothing)
const loose = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-lists-')), other = new AdBlocker(loose); await other.refresh(async u => ({ ok: true, text: async () => text(u).replace(/^\|\|.*$/gm, l => `  ${l} \t`).replaceAll('\n', '\r\n') }), true);
ok('the same when its lines have blanks around them', other.ruleCount === first.ruleCount && ['block', 'block3p', 'allow', 'popup'].every(k => other[k].length === first[k].length && other[k].every((v, i) => v === first[k][i])), `${other.ruleCount} rules`); fs.rmSync(loose, { recursive: true, force: true });
await fresh.refresh(async () => ({ ok: true, text: async () => '<p>Sign in to use this network</p><script>if (a||b) c()</script>'.repeat(1000) }), true); ok('a page that is no list changes nothing', fresh.ruleCount === first.ruleCount && gunzipSync(fs.readFileSync(path.join(kept, 'easylist.txt.gz'))).length > 1e6);
// kept as plain text by an older version: read like that until the new ones are there, and then gone.
{ const at = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-lists-')), has = () => fs.readdirSync(at).filter(f => f.startsWith('easy')).join(' '), open = async () => { const x = new AdBlocker(at); await x.load(); return x; };
  for (const [i, l] of ['easylist', 'easyprivacy'].entries()) fs.writeFileSync(path.join(at, l + '.txt'), texts[i]);
  const x = await open(), n = [x.ruleCount]; await x.refresh(async () => { throw new Error('no connection'); }); n.push(x.ruleCount, has()); await x.refresh(async u => ({ ok: true, text: async () => text(u) })); n.push(x.ruleCount, has());
  fs.unlinkSync(path.join(at, 'lists.bin')); n.push((await open()).ruleCount);
  ok('lists an older version kept are read until new ones are there, and then gone', [0, 1, 3, 5].every(i => n[i] === first.ruleCount) && n[2] === 'easylist.txt easyprivacy.txt' && n[4] === 'easylist.txt.gz easyprivacy.txt.gz', n.join(', ')); fs.rmSync(at, { recursive: true, force: true }); }
// a list that did not arrive is asked for again the next time, not after four days
{ const at = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-lists-')), x = new AdBlocker(at), asked = []; let off = /./;
  const fetch = async u => { asked.push(u); if (off.test(u)) throw new Error('no connection'); return { ok: true, text: async () => text(u) }; }, again = async on => { off = on; asked.length = 0; await x.refresh(fetch); return asked.length; };
  await x.load(); const n = [await again(/easylist\.txt/), x.full && x.ruleCount, await again(/^$/), x.ruleCount, await again(/^$/)];
  fs.writeFileSync(path.join(at, 'updated.json'), fs.readFileSync(path.join(at, 'updated.json'), 'utf8').replace(/"t":\d+/, '"t":1')); n.push(await again(/./), await again(/^$/), await again(/^$/));
  fs.writeFileSync(path.join(at, 'updated.json'), JSON.stringify({ t: Date.now() })); const older = await again(/^$/);
  ok('a list that did not arrive is asked for again the next time', n[0] === 2 && n[1] > 0 && n[1] < n[3] && n[2] === 2 && n[3] === first.ruleCount && n[4] === 0 && n[5] === 2 && n[6] === 2 && n[7] === 0, n.join(', '));
  ok('lists kept by a version that read less of them are downloaded again', older === 2, `${older} asked for`); fs.rmSync(at, { recursive: true, force: true }); }
fs.rmSync(kept, { recursive: true, force: true });
fs.rmSync(dir, { recursive: true, force: true });
process.exit(report('ad blocker'));
