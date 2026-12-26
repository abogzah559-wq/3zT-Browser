'use strict';
/*
 * What a website's document needs from the browser, in one answer. The script beside every page (preload-newtab.js) asks
 * `page:boot` once, before anything of the page runs, and waits for it: nothing here reads the disk while a page waits.
 * The answer has the code as well (src/page/), so a page only gets what it uses:
 *   all     for the page itself: passkeys, fingerprinting protection, what it reads about the browser. Frames of the same
 *           site in it take theirs from it (preload-newtab.js), and ask nothing
 *   own     for this page and not for frames in it: its site's own parts
 *   beside  for the preload script's side (it sees the page's elements, not its scripts): YouTube's features, the store's
 *   css     style sheets
 * What a page needs later or perhaps never (passwords, translation, empty ad slots, reader view, cookie popups) is asked
 * for then (`page:part`), and nothing waits for it.
 *   host: what it needs of the browser (main.js)
 */
const { app, ipcMain, session, powerMonitor } = require('electron');
const crypto = require('crypto');
const Kept = require('./kept');
const fs = require('fs');
const path = require('path');
const { settings } = require('./settings');
const { site: siteOf } = require('./domains');
const { hostname } = require('./urls');
const FEAT = require('./features');
const DARK = require('./darkmode');
const EXT = require('./extensions');
const { STORE } = require('./ext-import');

module.exports = host => {
/* the files of src/page/, kept in memory; the comment at their top stays here */
const files = new Map(), at = name => path.join(__dirname, 'page', name), bare = text => text.replace(/^\/\*[\s\S]*?\*\/\s*/, '').trimEnd();
function file(name) {
  if (!files.has(name)) files.set(name, bare(fs.readFileSync(at(name), 'utf8')));
  return files.get(name);
}
const call = (name, ...values) => `(${file(name + '.js')}\n)(${values.map(v => JSON.stringify(v)).join()})`, code = (...a) => `try{${call(...a)}}catch(e){}\n`;

const senderHost = e => hostname(e.senderFrame && e.senderFrame.url);
const topFrame = e => { try { return e.senderFrame.parent === null; } catch (x) { return false; } };
const isYT = h => /(^|\.)youtube\.com$/i.test(h), isYTAny = h => /(^|\.)youtube(-nocookie)?\.com$/i.test(h), isTwitch = h => /(^|\.)twitch\.tv$/i.test(h);
// TikTok or Instagram (and, in the tests only, a local stand-in for TikTok)
const socialSite = h => (/(^|\.)tiktok\.com$/i.test(h) || (process.env.TZT_E2E && h === 'tt.localhost') ? 'tiktok' : /(^|\.)instagram\.com$/i.test(h) ? 'instagram' : '');
/* the window a page is in; of a popup window, the private window it belongs to, if it does */
const winOf = wc => { const t = host.tabOfWc(wc); return t ? t.win : host.wins.find(w => w.private && w.partition && session.fromPartition(w.partition) === wc.session); };
const darkOf = (win, h) => (host.darkPages ? DARK.stateOf(h, win && win.darkSites) || 'new' : 'off');
/* is the ad blocker off on this site? (what is chosen in a private window stays in it) */
const allowed = (h, win) => { const s = siteOf(h); return (win && win.adSites && win.adSites.get(s)) ?? settings.data.adAllow.includes(s); };
const noAds = (site, key, win) => settings.data.adblock !== false && settings.data[key] !== false && !allowed(site, win);

/* fingerprinting protection: a number per site (and per run of the browser) that decides the tiny changes made to
   what a page reads back from drawings and sound (page/fingerprint.js). Same site: the same changes all along,
   so nothing flickers; another site: other changes, so the two can't match their readings. 0 = off. */
const FP_KEY = crypto.randomBytes(16);
function fpSeed(h, win) {
  if (!h || !noAds(h, 'fpProtect', win)) return 0;
  return crypto.createHmac('sha256', FP_KEY).update(siteOf(h)).digest().readUInt32LE(0) || 1;
}
/* the permissions this frame's site was refused for good (page/chrome.js) */
function refused(e, tab) {
  try {
    const at = host.originOf(e.senderFrame.url), perms = host.perms();
    return at && tab && perms ? Object.entries(perms.site(at, tab.win.private ? tab.win.partition : null)).filter(([, v]) => v === 'block').map(([k]) => k) : [];
  } catch (x) { return []; }
}
/* YouTube's features beside the page (page/youtube.js) */
function ytCfg() {
  const d = settings.data, on = d.ytClean || {}, clean = {};
  for (const [id, attrs] of Object.entries(FEAT.YT_CLEAN)) for (const a of attrs) clean[a] = !!on[id];
  return { lang: d.lang, clean, sponsor: d.sponsorBlock !== false ? d.sbCats || [] : [], dislikes: d.ytDislikes !== false };
}

/* a page in a tab: what its site gets of its own. Adds to the answer, returns the code for the page itself */
function siteParts(h, out, win) {
  const d = settings.data, social = socialSite(h);
  let late = '';
  out.ahead = !isYT(h) && !social && (ownLinks.get(siteOf(h)) || 0) < 3 && (host.fast || !powerMonitor.isOnBatteryPower());
  out.fold = noAds(h, '', win);
  out.after = d.reader !== false || (d.cookiePopups !== false && !allowed(h, win));
  if (isYT(h) || (process.env.TZT_E2E && h === 'yt.localhost')) late += code('youtube-idle');   // (the tests' stand-in for YouTube)
  if (isTwitch(h) && noAds('twitch.tv', 'twitchAds', win)) {
    out.own.push(FEAT.code('twitch'));   // (before Twitch's own player)
    out.css += '#directory-rectangle{display:none!important}';   // the video ad tile among the live channels of its browse pages
  }
  if (social) {
    const hq = d.hqVideo !== false, ads = noAds(social + '.com', '', win);
    if (hq || ads) late += code('social-data', social, hq, ads);
    // the layout: its script gets the current names of TikTok's parts (kept up to date from GitHub, sociallayout.js)
    if (d.socialView !== false) {
      out.css += FEAT.code('socialCss');
      out.view = FEAT.code('socialView').trim().replace(/;?$/, '') + '(' + JSON.stringify({ ...host.socialRules(), en: d.lang === 'en' }) + ');';
    }
  }
  if (isYT(h)) {
    const event = 'zt-yt-' + crypto.randomBytes(8).toString('hex');
    out.css += FEAT.YT_CLEAN_CSS;
    out.beside = { code: file('youtube.js'), cfg: { ...ytCfg(), event } };
    late += code('youtube-player', event, d.ytMaxQuality !== false);
  }
  return late;
}
function boot(e, named) {
  const tab = host.tabOfWc(e.sender), top = topFrame(e);
  const h = senderHost(e) || (top && !tab ? String(named || '') : '');   // (Electron does not know the address yet in a window opened by a page of the same site)
  if (!h) return {};
  const out = { all: [], own: [], css: '' }, win = winOf(e.sender);
  // frames follow the page you are on: its site decides the protection's changes, and whether it is shown as it was made
  const page = top ? h : hostname(e.senderFrame.top && e.senderFrame.top.url);
  let own = top ? code('click') : '';
  // YouTube's ads, also in a player another site shows: AdGuard's rules (main.js, YTR), and in YouTube's own pages our part
  if (tab && (top ? isYT(h) : isYTAny(h)) && noAds('youtube.com', 'ytAds', win)) {
    const rules = host.ytRules(h);
    if (rules) { out.all.push(rules); if (process.env.TZT_E2E) console.log('[3zT] yt rules injected', h); }
    if (top) { own += code('youtube-ads', !!rules); out.css += file(rules ? 'youtube-ads-feed.css' : 'youtube-ads.css'); }
  }
  const seed = fpSeed(page, win), ua = host.signInHost.test(h) ? host.firefoxUA : '', mode = host.pkMode(), parts = [call('chrome', refused(e, tab))];
  if (seed) parts.unshift(call('fingerprint', seed));
  if (mode !== 'nofix' || ua) parts.push(call('passkeys', mode, ua));
  out.all.push(`try{(${file('kit.js')}\n)([${parts}])}catch(e){}\n`);
  if (tab && top) own += siteParts(h, out, win);
  if (top && 'https://' + h === STORE && e.sender.session === session.defaultSession) out.beside = { code: file('webstore.js'), cfg: { app: app.getName(), chrome: process.versions.chrome } };
  if (own) out.own.unshift(own);
  if (!top) out.dark = !host.darkPages ? '' : DARK.chosen(page, win && win.darkSites) ? 'light' : 'new';
  else { out.dark = darkOf(win, h); if (tab) tab.dark = { state: out.dark, sure: false }; }
  return out;
}
ipcMain.on('page:boot', (e, named) => {
  let out = {}; try { out = boot(e, named); } catch (x) { console.warn('[3zT] page:', x.message); }
  EXT.whenRead(() => { try { e.returnValue = out; } catch (x) {} });   // (the first page of a start; it may be gone by then)
});

/* websites that answer clicks on their links themselves: nothing is loaded ahead there (page/ahead.js). Site -> how many
   clicks more it answered than it left to the browser */
const ownLinks = new Kept(500);
ipcMain.on('ahead:click', (e, own) => {
  const k = siteOf(senderHost(e)); if (!k) return;
  ownLinks.set(k, Math.max(0, (ownLinks.get(k) || 0) + (own ? 1 : -1)));
});

/* the look of 3zT's own things inside a page: what ui/tokens.css says */
let tokens = '';
const look = () => tokens || (tokens = /:root\{([^}]*)\}/.exec(fs.readFileSync(path.join(__dirname, 'ui', 'tokens.css'), 'utf8'))[1].replace(/\/\*[^*]*\*\/|\n */g, ''));

/* the parts a page asks for later, with what they need to know */
const PARTS = {
  passwords: () => ({ look: look(), en: settings.data.lang === 'en' }), translate: () => ({}), ahead: () => ({ wait: host.fast ? 65 : 100 }),
  'empty-slots': (h, e) => ({ collapse: topFrame(e) && noAds(h, '', winOf(e.sender)) }),
  'after-load': (h, e) => ({ reader: settings.data.reader !== false, cookies: settings.data.cookiePopups !== false && !allowed(h, winOf(e.sender)) })
};
ipcMain.handle('page:part', (e, name) => {
  const h = senderHost(e); if (!h || !Object.hasOwn(PARTS, name)) return null;
  return { code: file(name + '.js'), cfg: PARTS[name](h, e) };
});

// the page has found out whether it is dark (darkmode.js), and is on screen
ipcMain.on('dark:is', (e, state, learn) => {
  const t = host.tabOfWc(e.sender), h = senderHost(e); if (!t || !h || !topFrame(e) || !['native', 'forced', 'reader', 'light', 'off'].includes(state)) return;
  if (learn) DARK.learn(h, state, t.win.darkSites);
  t.dark = { state, sure: true };
  if (t.id === t.win.activeId) t.win.applyTint();
});
// (asked with the page's own cookies: a private window's stay in it, and it sends none of the others)
ipcMain.handle('ryd:get', (e, id) => (isYT(senderHost(e)) && settings.data.ytDislikes !== false ? FEAT.rydVotes(id, e.sender.session) : null));
ipcMain.handle('sb:get', (e, id) => (isYT(senderHost(e)) && settings.data.sponsorBlock !== false ? FEAT.sbSegments(id, settings.data.sbCats, e.sender.session) : []));

return {
  senderHost, isYTAny, darkOf, allowed, winOf,
  /* what every page needs is read while nothing waits */
  warm() { for (const n of ['click.js', 'kit.js', 'fingerprint.js', 'chrome.js', 'passkeys.js', 'empty-slots.js', 'after-load.js', 'ahead.js']) fs.readFile(at(n), 'utf8', (e, text) => { if (!e && !files.has(n)) files.set(n, bare(text)); }); },
  /* tell open YouTube tabs about changed switches */
  push(tabs) { for (const t of tabs) if (t.view && !t.view.webContents.isDestroyed() && isYT(hostname(t.url))) t.view.webContents.send('site:update', ytCfg()); }
};
};
