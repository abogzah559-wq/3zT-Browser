'use strict';
/*
 * Built-in ad & tracker blocker (network level).
 * Uses the same public lists as uBlock / AdBlock (EasyList + EasyPrivacy): the domain rules
 * ("||ads.example.com^") are downloaded on the user's machine, cached, and refreshed every few days.
 * A small built-in list works from the first second, before any download.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream');
const { site } = require('./domains');
const { hostname } = require('./urls');

const LISTS = [
  { name: 'easylist', url: 'https://easylist.to/easylist/easylist.txt' },
  { name: 'easyprivacy', url: 'https://easylist.to/easylist/easyprivacy.txt' }
];
const REFRESH_MS = 4 * 24 * 3600 * 1000;
const READ = 6;   // raised when add() reads the lists in another way: the files hold only what it reads, so they are downloaded again too

/* well-known ad / tracking hosts, used until the full lists are downloaded */
const SEED = `doubleclick.net googlesyndication.com googleadservices.com adservice.google.com
google-analytics.com googletagmanager.com googletagservices.com analytics.google.com
adnxs.com adsrvr.org rubiconproject.com pubmatic.com openx.net criteo.com criteo.net casalemedia.com
taboola.com outbrain.com revcontent.com mgid.com zemanta.com teads.tv smartadserver.com
amazon-adsystem.com media.net adform.net yieldmo.com sharethrough.com triplelift.com indexww.com 3lift.com
scorecardresearch.com quantserve.com quantcount.com hotjar.com mouseflow.com fullstory.com
ads-twitter.com ads.linkedin.com
analytics.tiktok.com ads.tiktok.com analytics.yahoo.com ads.yahoo.com advertising.com
moatads.com doubleverify.com adsafeprotected.com serving-sys.com flashtalking.com
popads.net popcash.net propellerads.com exoclick.com juicyads.com trafficjunky.net adcash.com
onclickads.net hilltopads.net clickadu.com adsterra.com a-ads.com
bat.bing.com clarity.ms adroll.com bidswitch.net contextweb.com sovrn.com lijit.com
mc.yandex.ru an.yandex.ru adfox.ru`.split(/\s+/);

/* Facebook's tracking, by its address: the rest of that host is "Continue with Facebook" and its comments */
const FACEBOOK = 'connect.facebook.net', FB_TRACKING = /^[^?]*\/(signals\/|fbevents\.js)/;

/* EasyList resource-type options -> Electron's webRequest resourceType */
const TYPES = {
  script: ['script'], image: ['image'], stylesheet: ['stylesheet'], object: ['object'],
  xmlhttprequest: ['xhr'], xhr: ['xhr'], subdocument: ['subFrame'], frame: ['subFrame'], ping: ['ping'], beacon: ['ping'],
  media: ['media'], font: ['font'], websocket: ['webSocket'], other: ['other', 'cspReport']
};
const ALL_TYPES = [...new Set(Object.values(TYPES).flat())];

/* Host names are kept as numbers (53 bits, worked out from the end of the name, so the domains above a host are met
   on the way), in sorted tables that are read from the disk as they are: nothing to parse when the browser starts,
   and a tenth of the memory of the names themselves. */
const mix = (a, b) => {
  const x = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909), y = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(x ^ (x >>> 13), 3266489909);
  return 4294967296 * (2097151 & y) + (x >>> 0);
};
/* a host and every domain above it; `whole`: only the host itself */
function keysOf(host, whole) {
  const out = []; let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = host.length - 1; i >= 0; i--) {
    const c = host.charCodeAt(i);
    if (c === 46 && !whole) out.push(mix(a, b));
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  out.push(mix(a, b)); return out;
}
const keyOf = host => keysOf(host, true)[0];
const table = keys => Float64Array.from(keys).sort().filter((k, i, all) => k !== all[i - 1]);
const inTable = (t, keys) => keys.some(k => {
  let lo = 0, hi = t.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (t[m] === k) return true; if (t[m] < k) lo = m + 1; else hi = m - 1; }
  return false;
});
/* is `f` true for a rule of this host, or of a domain above it? (map: host -> its rules) */
function some(map, host, f) {
  for (let h = host, i; h; h = i < 0 ? '' : h.slice(i + 1)) { const l = map.get(h); if (l && l.some(f)) return true; i = h.indexOf('.'); }
  return false;
}
/* a list's way to write a path: * is anything, ^ the end of a word of the address, | at the end its end */
const pathRule = p => new RegExp('^' + p.replace(/[.+?${}()|[\]\\]/g, '\\$&').replace(/\\\|$/, '$').replace(/\*/g, '.*').replace(/\^/g, '(?:[^\\w.%-]|$)'), 'i');
const TABLES = ['block', 'block3p', 'allow', 'popup'], MAPS = ['typed', 'allowTyped', 'except'];
// "||host^" or an exception (@@) for a host or for a path on it, and its options
const HOST_RULE = /^(?:(@@)|(?=\|\|[a-z0-9.-]+\^(?:[\s$]|$)))\|\|([a-z0-9][a-z0-9.-]*\.[a-z]{2,})([/^:?*][^$\s]*)?(?:\$(.*))?$/i, HOST_RULES = new RegExp(`^[ \\t]*${HOST_RULE.source.slice(1, -1)}[ \\t]*$`, 'gim');
const exists = f => fs.promises.stat(f).catch(() => null), pack = require('util').promisify(zlib.gzip);

class AdBlocker {
  constructor(dir) {
    this.dir = dir;
    this.at = { url: '', host: '', site: '' };   // the page asked about last
    this.block = table(SEED.map(keyOf));   // block everywhere, every type
    this.block3p = table([]);         // block only when loaded by another site, every type
    this.typed = new Map();           // host -> [{ types, tp: only for another site }] rules limited to some resource types
    this.allow = table([]);           // exceptions from the lists (every type)
    this.allowTyped = new Map();      // host -> [{ types }]
    this.except = new Map();          // host -> [{ path, types (none: all), on: '|a.com|~b.com|' }] exceptions for some sites or addresses
    this.popup = table([]);           // hosts whose pages are ads when they open as a new tab ("||host^$popup")
    this.count();
    this.full = false;                // the lists are in use, not only the built-in names
  }
  file(name) { return path.join(this.dir, name); }
  /* a list's text on the disk, packed (a third of the size); as it is when a version before 0.25.2 kept it. null: not here */
  async text(l) { for (const end of ['.txt.gz', '.txt']) { const f = this.file(l.name + end), st = await exists(f); if (st) return { f, st, packed: end !== '.txt' }; } return null; }
  count() { this.ruleCount = this.block.length + this.block3p.length + this.typed.size; }

  /* one line of a list: "||host^" rules, with their resource types and third-party option, and every exception for a host.
     Rules that block on some sites or some paths only are skipped. */
  add(out, line) {
    if (!line || line[0] === '!' || line[0] === '[' || line.includes('#')) return;
    const m = HOST_RULE.exec(line); if (!m) return;
    const host = m[2].toLowerCase();
    const opts = (m[4] || '').toLowerCase().split(',').map(o => o.trim()).filter(Boolean);
    // "||host^$popup" (maybe with third-party): that host opening as a new tab is an ad. Site-specific ones: skipped.
    if (!m[1] && opts.includes('popup')) {
      if (opts.every(o => o === 'popup' || o === 'third-party' || o === '3p' || o === 'important')) out.popup.push(keyOf(host));
      return;
    }
    let tp = false, on = '';
    const yes = [], no = [];
    for (const o of opts) {
      if (m[1] && /^(domain|from)=/.test(o)) { on = `|${o.slice(o.indexOf('=') + 1)}|`; continue; }
      if (o === 'third-party' || o === '3p') { tp = true; continue; }
      if (o === 'important' || o === 'match-case') continue;
      if (TYPES[o]) { yes.push(...TYPES[o]); continue; }
      if (o[0] === '~' && TYPES[o.slice(1)]) { no.push(...TYPES[o.slice(1)]); continue; }
      return;                                                                  // it does something else, or an option we don't understand: leave the rule out
    }
    let types = null;                                                          // null = every type
    if (yes.length) types = yes;
    else if (no.length) types = ALL_TYPES.filter(t => !no.includes(t));
    const more = (map, v) => { const l = map.get(host) || []; l.push(v); map.set(host, l); };
    if (m[1]) {
      if (on || tp || m[3] !== '^') more(out.except, { path: m[3] || '', types, on });
      else if (!types) out.allow.push(keyOf(host)); else more(out.allowTyped, { types });
    } else if (!types) (tp ? out.block3p : out.block).push(keyOf(host));
    else more(out.typed, { types, tp });
  }
  /* the lists as text -> tables, a few milliseconds at a time so the browser never waits for it. false: no list here */
  async apply() {
    const out = { block: SEED.map(keyOf), block3p: [], allow: [], popup: [], ...Object.fromEntries(MAPS.map(k => [k, new Map()])) };
    let t = performance.now(), found = false;
    const rest = async () => { if (performance.now() - t > 5) { await new Promise(setImmediate); t = performance.now(); } };
    for (const l of LISTS) try {
      const at = await this.text(l); if (!at) continue;
      let tail = '', text = fs.createReadStream(at.f); if (at.packed) text = pipeline(text, zlib.createGunzip(), () => {});
      for await (const chunk of text.setEncoding('utf8')) {
        const lines = (tail + chunk).split('\n'); tail = lines.pop(); found = true;
        for (let i = 0; i < lines.length; i++) { this.add(out, lines[i].trim()); if (!(i & 127)) await rest(); }
      }
      this.add(out, tail.trim());
    } catch (e) {}
    if (!found) return false;
    for (const k of TABLES) {
      // sorted in 16 parts, by the first bits of the keys
      const parts = Array.from({ length: 16 }, () => []), all = out[k]; let at = 0;
      for (const key of all) parts[Math.floor(key / 2 ** 49)].push(key);
      out[k] = new Float64Array(all.length);
      for (const p of parts) { await rest(); const done = table(p); out[k].set(done, at); at += done.length; }
      out[k] = out[k].slice(0, at);
    }
    Object.assign(this, out, { full: true }); this.count();
    await this.save().catch(() => {}); return true;   // (not saved: read from the text again at the next start)
  }

  /* lists.bin: the tables as they are, after a short description { stamp, sizes, typed, allowTyped, except } */
  async stamp() {
    const all = await Promise.all(LISTS.map(l => this.text(l)));
    return [READ, keyOf(SEED.join(' ')), ...all.map(x => (x ? `${x.st.size}:${Math.round(x.st.mtimeMs)}` : '-'))].join('|');
  }
  async save() {
    const head = Buffer.from(JSON.stringify({ stamp: await this.stamp(), sizes: TABLES.map(k => this[k].length), ...Object.fromEntries(MAPS.map(k => [k, [...this[k]]])) }));
    const tmp = this.file('lists.bin.tmp');
    await fs.promises.writeFile(tmp, Buffer.concat([Buffer.from(String(head.length).padEnd(8)), head, Buffer.alloc((8 - head.length % 8) % 8), ...TABLES.map(k => Buffer.from(this[k].buffer, this[k].byteOffset, this[k].byteLength))]));
    await fs.promises.rename(tmp, this.file('lists.bin'));
  }
  async open() {
    const b = await fs.promises.readFile(this.file('lists.bin')), n = +b.toString('latin1', 0, 8), d = JSON.parse(b.toString('utf8', 8, 8 + n));
    if (d.stamp !== await this.stamp()) return false;
    const all = new Float64Array(new Uint8Array(b.subarray(8 + Math.ceil(n / 8) * 8)).buffer); let at = 0;
    if (all.length !== d.sizes.reduce((x, y) => x + y)) return false;
    TABLES.forEach((k, i) => { this[k] = all.subarray(at, at += d.sizes[i]); });
    for (const k of MAPS) this[k] = new Map(d[k]);
    this.full = true; this.count(); return true;
  }
  /* the lists already on this computer. Until then the built-in names are used */
  async load() {
    await fs.promises.mkdir(this.dir, { recursive: true });
    if (await this.open().catch(() => false)) return;
    await this.apply();
    fs.promises.unlink(this.file('compiled.json')).catch(() => {});   // (their form before 0.23.0)
  }
  /* download fresh lists in the background (fetchFn = Electron net.fetch) */
  async refresh(fetchFn, force) {
    const stamp = this.file('updated.json');
    let last = {}; try { last = JSON.parse(await fs.promises.readFile(stamp, 'utf8')); } catch (e) {}
    if (!force && last.read === READ && Date.now() - last.t < REFRESH_MS && this.full) return false;
    let got = 0;
    for (const l of LISTS) try {
      const r = await fetchFn(l.url);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const t = ((await r.text()).match(HOST_RULES) || []).join('\n');   // (only what add() reads: a third of the lists is about hiding pieces of pages)
      if (t.length < 10000) throw new Error('bad list');
      const old = this.file(l.name + '.txt'), f = old + '.gz';
      await fs.promises.writeFile(f + '.tmp', await pack(t, { level: 1 })); await fs.promises.rename(f + '.tmp', f); got++;
      await fs.promises.unlink(old).catch(() => {});   // (the one that is not packed, from before)
    } catch (e) {}   // (the copy from before stays, and the next time asks again)
    if (got && await this.apply() && got === LISTS.length) await fs.promises.writeFile(stamp, JSON.stringify({ t: Date.now(), read: READ }));
    return true;
  }

  static site = site;   // registrable domain from the Public Suffix List (decides "third-party" and the per-site switch)
  /* a page that opens as a new tab: is it an ad? (a pop-up host, or an ad server of the lists, from another site. `clicked`:
     by a link somebody clicked. The lists stop what pages load from such a host, not somebody who goes there) */
  isAdPage(url, openerUrl, clicked) {
    const host = hostname(url); if (!host || !/^https?:/i.test(url)) return false;
    const keys = keysOf(host);
    if (inTable(this.allow, keys)) return false;
    const op = hostname(openerUrl);
    if (op && site(op) === site(host)) return false;
    return (clicked ? ['popup'] : ['popup', 'block', 'block3p']).some(k => inTable(this[k], keys));
  }
  /* Ad networks that move to a new domain every few days, so no host list keeps up with them; their
     addresses keep the same shape. Checked only for requests from another site. */
  static isRotatingAd(url, type) {
    const i = url.indexOf('/', url.indexOf('//') + 2); if (i < 0) return false;
    const p = url.slice(i);
    if (type === 'script' && /^\/[A-Za-z0-9]{10,16}\/\d{5,7}$/.test(p) && /[a-z]/.test(p) && /[A-Z0-9]/.test(p.slice(1, p.lastIndexOf('/')))) return true;   // the slot script: /<key>/<zone>
    if (/^\/tsf\/\d{4,8}\?md=/.test(p)) return true;    // its ad request
    if (/^\/tsk\/[A-Za-z0-9*_-]{40,}/.test(p)) return true;   // its pictures and click counter
    return false;
  }

  /* the page's host and site, kept from one request to the next */
  page(url) {
    if (url !== this.at.url) { const host = hostname(url); this.at = { url, host, site: host && site(host) }; }
    return this.at;
  }

  /* should this request be blocked? pageUrl = the page that is loading it, type = Electron resourceType */
  shouldBlock(url, pageUrl, type) {
    const host = hostname(url); if (!host) return false;
    const keys = keysOf(host);
    if (inTable(this.allow, keys)) return false;
    if (some(this.allowTyped, host, r => r.types.includes(type))) return false;
    const { host: page, site: pageSite } = this.page(pageUrl);
    if (page && pageSite === site(host)) return false;   // never block a site's own resources (e.g. visiting doubleclick.net itself)
    const ad = inTable(this.block, keys) || page && (inTable(this.block3p, keys) || AdBlocker.isRotatingAd(url, type) || host === FACEBOOK && FB_TRACKING.test(url))
      || some(this.typed, host, r => r.types.includes(type) && (!r.tp || page));
    return !!ad && !this.excepted(url, host, page, type);
  }
  /* what the lists let through where it is needed (most of these repair a website). Asked only for what would be blocked */
  excepted(url, host, page, type) {
    const at = url.slice(url.indexOf('/', url.indexOf('//') + 2)), names = page.split('.').map((x, i, all) => all.slice(i).join('.'));
    return some(this.except, host, ({ path: p, types, on }) => (!types || types.includes(type)) && pathRule(p).test(at)
      && !names.some(n => on.includes(`|~${n}|`)) && (!/\|[^~]/.test(on) || names.some(n => on.includes(`|${n}|`))));
  }
}

module.exports = { AdBlocker };
