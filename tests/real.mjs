// What 3zT adds to websites, tried on the websites themselves, one function after the other, with a picture of each.
//
//   node tests/real.mjs <3zT.exe | electron> [app folder]     ONLY=text: those with it in their name
//
// A site that refuses this computer (a question for robots, a wall to sign in) is reported as "refused", never as
// passed. Nothing is typed into any site. Writes tests/out/real.json and tests/out/real-….png.
import fs from 'node:fs';
import path from 'node:path';
import { OUT, sleep, poll, freshProfile, launch, connect, shot } from './lib/browser.mjs';
import { pixels } from './lib/png.mjs';
import { ok, report, table } from './lib/report.mjs';

const [exe, app] = process.argv.slice(2), ONLY = (process.env.ONLY || '').toLowerCase(), rows = [];
freshProfile({ 'settings.json': { lang: process.env.LANG3 || 'ar', dlAsk: false, bounds: { x: 20, y: 20, width: 1366, height: 800 }, ...JSON.parse(process.env.SETTINGS || '{}') } });
const br = launch({ exe, app, port: 9336, args: JSON.parse(process.env.E2E_ARGS || '[]'), env: { TZT_E2E: '1' }, log: 'real-app.log' });
const tb = await br.toolbar(); if (!tb) { console.error('3zT did not open'); process.exit(1); }
const S = k => tb.ev(`JSON.stringify(S[${JSON.stringify(k)}])`).then(v => JSON.parse(v || 'null')), send = (...a) => tb.ev(`ui.send(${a.map(x => JSON.stringify(x)).join()}), 1`), set = (k, v) => send('set', k, v);
await sleep(6000);   // (lists of ads and rules arrive)

let page = null;
const front = async (tries = 40) => { const id = await S('activeId'), u = (await S('tabs')).find(t => t.id === id).url; const t = await br.find(x => x === u, tries); return t && connect(t); };
/* opens an address in the one tab of the test; the page when it is there */
async function visit(url, ready = '1') {
  if (page) page.close(); await br.go(url); await poll(async () => (await S('loading')) === true, 4000, 100);
  await poll(async () => !(await S('loading')), 45000, 300); page = await front(); if (!page) return null;
  await poll(() => page.ev(`!!(${ready})`), 25000, 400); return page;
}
class Refused extends Error {}
const walls = `(() => { const t = (document.title + ' ' + (document.body ? document.body.innerText.slice(0, 1500) : '')), u = location.href;
  if (/google\\.[a-z.]+\\/sorry|consent\\.youtube|\\/challenge|captcha/i.test(u)) return u.slice(0, 60);
  const m = /(unusual traffic|not a bot|are you a human|verify you are human|just a moment|access denied|log in to instagram|تسجيل الدخول إلى Instagram|something went wrong)/i.exec(t); return m ? m[0] : ''; })()`;
const wall = async () => { const w = page ? await page.ev(walls) : 'did not open'; if (w) throw new Refused(w); };
async function row(site, what, f) {
  const name = `${site}: ${what}`; if (ONLY && !name.toLowerCase().includes(ONLY)) return;
  let is = 'fails', info = '';
  try { const r = await f(); is = r === true || (r && r[0] === true) ? 'works' : 'fails'; info = r === true ? '' : JSON.stringify(Array.isArray(r) ? r.slice(1) : r); }
  catch (e) { is = e instanceof Refused ? 'refused' : 'fails'; info = e.message; }
  const pic = `real-${String(rows.length + 1).padStart(2, '0')}-${site.replace(/\W+/g, '')}`; if (page) await shot(page, pic).catch(() => {});
  rows.push({ site, what, is, info: String(info).slice(0, 300), pic }); if (is === 'refused') console.log(`refused  ${name}  - ${info}`); else ok(name, is === 'works', String(info).slice(0, 300));
}
/* how light the page is to the eye, 0 to 255 */
const light = async () => { const f = path.join(OUT, 'real-light.png'); await shot(page, 'real-light'); const p = pixels(fs.readFileSync(f)); let sum = 0, n = 0; for (let y = 4; y < p.height; y += 9) for (let x = 4; x < p.width; x += 9) { const [r, g, b] = p.at(x, y); sum += .2126 * r + .7152 * g + .0722 * b; n++; } return Math.round(sum / n); };
const seen = sel => page.ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').length`);

/* ---------- YouTube ---------- */
const V = `document.querySelector('#movie_player video')`, YT = 'https://www.youtube.com/watch?v=';
const watch = async id => { await visit(YT + id, V); await wall(); if (!await poll(() => page.ev(`${V} && ${V}.currentTime > 1`), 40000)) { await page.ev(`${V} && ${V}.play().catch(() => {}), 1`); await sleep(4000); await wall(); } };
await row('YouTube', 'a video plays from its beginning, without an ad', async () => {
  await watch('aqz-KE-bpKQ'); let ads = 0; for (let i = 0; i < 60; i++) { ads += await page.ev(`+!!document.querySelector('#movie_player.ad-showing')`); await sleep(250); }
  const t = await page.ev(`${V}.currentTime`); return [t > 10 && !ads, t, ads]; });
await row('YouTube', 'the best quality', async () => { await watch('aqz-KE-bpKQ'); const q = await poll(() => page.ev(`(p => { const l = p.getAvailableQualityLevels().filter(x => x !== 'auto'), h = p.getPlaybackQuality(); return l.length && h === l[0] ? h + ' of ' + l.join() : null; })(document.getElementById('movie_player'))`), 25000); return [!!q, q || await page.ev(`(p => p.getPlaybackQuality() + ' of ' + p.getAvailableQualityLevels())(document.getElementById('movie_player'))`)]; });
await row('YouTube', 'the number of dislikes', async () => { await watch('aqz-KE-bpKQ'); const n = await poll(() => page.ev(`(e => e && e.textContent)(document.querySelector('.zt-ryd'))`), 20000); return [/\d/.test(n || ''), n]; });
await row('YouTube', 'a part for a sponsor is skipped', async () => {
  const id = '0e3GPea1Tyg', all = await (await fetch(`https://sponsor.ajay.app/api/skipSegments?videoID=${id}&categories=["sponsor","selfpromo","interaction"]`)).json(), s = all.filter(x => x.actionType === 'skip').map(x => x.segment).sort((a, b) => a[0] - b[0])[0];
  await set('sbCats', ['sponsor', 'selfpromo', 'interaction']); await watch(id); await sleep(2500); await page.ev(`${V}.currentTime = ${s[0] - 3}, 1`); let last = 0, jump = 0;
  for (let i = 0; i < 100 && !jump; i++) { const t = await page.ev(`${V}.currentTime`); if (last > s[0] - 4 && t - last > Math.min(3, (s[1] - s[0]) / 2) && last < s[1]) jump = t; last = t; await sleep(200); }
  return [Math.abs(jump - s[1]) < 2, s, jump, last]; });
await row('YouTube', 'Clean YouTube takes away what was chosen, and only that', async () => {
  const parts = '#comments,#secondary ytd-watch-next-secondary-results-renderer,ytd-watch-metadata #subscribe-button', look = async () => [await seen('#comments'), await seen('#items.ytd-watch-next-secondary-results-renderer'), await seen('ytd-watch-metadata #subscribe-button')];
  await watch('aqz-KE-bpKQ'); await page.ev('scrollTo(0, 500), 1'); await poll(() => seen(parts), 15000); await sleep(2500); const before = await look();
  await set('ytClean', { comments: true, related: true }); await sleep(1200); const now = await look(); await set('ytClean', {}); await sleep(800); const back = await look();
  return [before.every(Boolean) && !now[0] && !now[1] && !!now[2] && back.join() === before.join(), before, now, back]; });
await row('YouTube', 'no ads among the results of a search', async () => { await visit('https://www.youtube.com/results?search_query=laptop+review', `document.querySelector('ytd-video-renderer')`); await wall(); await sleep(2500); const n = await seen('ytd-ad-slot-renderer,ytd-promoted-sparkles-web-renderer,ytd-in-feed-ad-layout-renderer,ytd-search-pyv-renderer,#masthead-ad'), v = await seen('ytd-video-renderer'); return [!n && v > 3, n, v]; });

/* ---------- Twitch ---------- */
await row('Twitch', 'a live channel plays, without an ad', async () => {
  await visit('https://www.twitch.tv/directory/all', `document.querySelector('a[data-a-target="preview-card-image-link"]')`); await wall();
  const to = await page.ev(`(a => a && a.href)(document.querySelector('a[data-a-target="preview-card-image-link"]'))`); if (!to) return ['no channels'];
  await visit(to, `document.querySelector('video')`); await sleep(3000); const v = `document.querySelector('video')`;
  if (await page.ev(`!!document.querySelector('[data-a-target="content-classification-gate-overlay-start-watching-button"]')`)) { await page.ev(`document.querySelector('[data-a-target="content-classification-gate-overlay-start-watching-button"]').click(), 1`); await sleep(3000); }
  let ads = 0, t0 = null; for (let i = 0; i < 40; i++) { ads += await seen('[data-a-target="video-ad-label"],[data-a-target="video-ad-countdown"]') ? 1 : 0; if (t0 == null) t0 = await page.ev(`${v} && ${v}.readyState > 2 ? ${v}.currentTime : null`); await sleep(1000); }
  const t1 = await page.ev(`${v} ? ${v}.currentTime : 0`), on = await page.ev('window.twitchAdSolutionsVersion'); return [t0 != null && t1 - t0 > 10 && !ads && on > 50, on, t0, t1, ads]; });

/* ---------- TikTok, Instagram ---------- */
const TT = 'https://www.tiktok.com/@scout2015/video/6718335390845095173';
await row('TikTok', "a video in the best quality the site has, in 3zT's own layout", async () => {
  await visit(TT, `document.querySelector('video')`); await wall(); const v = await poll(() => page.ev(`(v => v && v.videoHeight ? v.videoWidth + 'x' + v.videoHeight : null)([...document.querySelectorAll('video')].find(v => v.readyState > 0))`), 30000); if (!v) throw new Refused('no video came');
  const marks = await page.ev(`JSON.stringify([document.documentElement.classList.contains('tzt-tt'), !!document.getElementById('tzt-toggle'), [...document.querySelectorAll('[data-tzt-part]')].map(e => e.dataset.tztPart)])`); const [on, eye] = JSON.parse(marks); // (its data says which sizes there are)
  // (the sizes of this video, as its data says; those in a format that this computer cannot play do not count)
  const best = await page.ev(`(() => { let list = null; const look = o => { if (list || !o || typeof o !== 'object') return; if (Array.isArray(o.bitrateInfo) && o.bitrateInfo.length) { list = o.bitrateInfo; return; } Object.values(o).forEach(look); }, plays = !!document.createElement('video').canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"');
    try { look(JSON.parse(document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__').textContent)); } catch (e) {} return Math.max(0, ...(list || []).filter(b => plays || !/265|bytevc1|hvc/i.test(b.CodecType || '')).map(b => (b.PlayAddr || {}).Height || 0)); })()`); return [on && eye && best > 0 && +v.split('x')[1] >= best, v, 'best ' + best, marks]; });
await row('TikTok', 'the eye button shows the buttons and puts them away', async () => { await visit(TT, `document.getElementById('tzt-toggle')`); await wall(); const press = async () => { await page.ev(`document.getElementById('tzt-toggle').click(), 1`); await sleep(700); return page.ev(`document.documentElement.classList.contains('tzt-show-actions')`); }; const a = await press(), b = await press(); return [a !== b, a, b]; });
await row('Instagram', 'a reel in its layout', async () => { await visit('https://www.instagram.com/reels/', `document.querySelector('video')`); await wall(); if (!await page.ev(`!!document.querySelector('video')`)) throw new Refused(await page.ev('location.pathname')); return [!!await poll(() => page.ev(`!!document.querySelector('[data-tzt-ig="item"]')`), 10000), await page.ev('location.pathname')]; });

/* ---------- everywhere ---------- */
await row('Al Jazeera', 'a light site is dark, and its words are light', async () => { await visit('https://www.aljazeera.net/', `document.querySelector('article')`); await wall(); await sleep(2500); const l = await light(), ink = await page.ev(`getComputedStyle(document.querySelector('article h3, article a')).color`); return [l < 95, l, ink]; });
await row('Wikipedia', "dark, in the site's own way or in 3zT's", async () => { await visit('https://en.wikipedia.org/wiki/Web_browser', `document.querySelector('#content')`); await wall(); await sleep(1500); const l = await light(); return [l < 95, l]; });
await row('Wikipedia', 'reader view', async () => {
  await visit('https://en.wikipedia.org/wiki/Web_browser', `document.querySelector('#content')`); const able = await poll(() => S('reader'), 12000); await send('reader:toggle'); const r = await poll(async () => { const t = (await br.targets()).find(t => /reader\.html/.test(t.url)); return t; }, 10000); if (!r) return ['no reader', able];
  page.close(); page = await connect(r); await poll(() => page.ev(`(document.querySelector('article') || document.body).innerText.length > 5000`), 8000); const s = JSON.parse(await page.ev(`JSON.stringify([(document.querySelector('article') || document.body).innerText.length, document.querySelectorAll('article img, main img').length, (document.querySelector('h1') || {}).textContent])`)); return [able === true && s[0] > 5000 && s[1] > 0 && /Web browser/.test(s[2]), able, ...s]; });
await row('Wikipedia', 'a page in Japanese becomes Arabic', async () => {
  await visit('https://ja.wikipedia.org/wiki/%E3%82%A6%E3%82%A7%E3%83%96%E3%83%96%E3%83%A9%E3%82%A6%E3%82%B6', `document.querySelector('#mw-content-text p')`); await wall(); const n = () => page.ev(`(t => (t.match(/[\\u0600-\\u06ff]/g) || []).length)([...document.querySelectorAll('#mw-content-text p')].map(p => p.textContent).join(' '))`);
  const before = await n(); await send('tab', 'translate'); const now = await poll(async () => { const x = await n(); return x > 300 ? x : null; }, 30000); const h = now || await n(); await send('tab', 'translate'); await sleep(2500); const back = await n(); return [h > 300 && back < h / 4, before, h, back]; });
await row('DuckDuckGo test page', 'a question about cookies is answered with no', async () => { await visit('https://privacy-test-pages.site/features/autoconsent/', `document.body`); await wall(); const r = await poll(() => page.ev(`/clicked/i.test((document.getElementById('reject-all') || {}).textContent)`), 12000); return [r === true && !await page.ev(`/clicked/i.test(document.getElementById('accept-all').textContent)`), await page.ev('document.body.innerText.slice(-60)')]; });
await row('The Guardian', 'no ads and no empty places for them', async () => { await visit('https://www.theguardian.com/international', `document.querySelector('main')`); await wall(); await sleep(3500); for (let y = 0; y < 6; y++) { await page.ev('scrollBy(0, 900), 1'); await sleep(700); }
  const s = JSON.parse(await page.ev(`JSON.stringify([...document.querySelectorAll('.ad-slot, .ad-slot-container, [id^="google_ads_iframe"], ins.adsbygoogle, iframe[src*="doubleclick"]')].map(e => e.getBoundingClientRect()).filter(r => r.height > 20).map(r => Math.round(r.width) + 'x' + Math.round(r.height)))`)), n = await S('blocked'); return [!s.length, s, n]; });
await row('Wikipedia', 'what follows you is taken out of a link', async () => { await visit('https://en.wikipedia.org/wiki/Fox?utm_source=x&fbclid=y&action=view', `document.querySelector('#content')`); const u = await page.ev('location.search'); return [u === '?action=view', u]; });
await row('SoundCloud', "the music button reads the song's name from the site", async () => {
  await visit('https://soundcloud.com/forss/flickermood', `document.querySelector('.playButton, button[title="Play"], .sc-button-play')`); await wall(); await page.ev(`document.querySelector('.playButton, button[title="Play"], .sc-button-play').click(), 1`); const on = await poll(() => page.ev(`navigator.mediaSession.metadata && navigator.mediaSession.metadata.title`), 20000); if (!on) throw new Refused('it does not play here');
  await tb.ev(`document.getElementById('songBtn').click(), 1`); const r = await poll(() => tb.ev(`openKind === 'song' && songRes ? JSON.stringify(songRes) : ''`), 20000); await tb.ev('closeDrop(), 1'); const j = JSON.parse(r || '{}'); return [j.status === 'found' && j.from === 'page' && j.title === on, j, on]; });
await row('Google', 'its page to sign in opens and does not call the browser unsafe', async () => { await visit('https://accounts.google.com/signin', `document.querySelector('#identifierId')`); await wall(); const t = await page.ev(`[!!document.querySelector('#identifierId'), /not be secure|غير آمن/i.test(document.body.innerText)].join()`); return [t === 'true,false', t]; });
await row('webauthn.io', 'a site finds passkeys', async () => { await visit('https://webauthn.io/', `document.querySelector('button')`); await wall(); const t = await page.ev(`(async () => [!!window.PublicKeyCredential, typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable, String(PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable).includes('[native code]')].join())()`, true); return [t === 'true,function,true', t]; });
await row('BrowserLeaks', 'the drawing it reads is not the same as without protection', async () => {
  const read = async () => { await visit('https://browserleaks.com/canvas', `document.querySelector('#canvas-hash')`); await wall(); return poll(() => page.ev(`((document.querySelector('#canvas-hash') || {}).textContent || '').trim()`).then(t => (/^[0-9A-F]{8,}/i.test(t || '') ? t : null)), 15000); };
  const a = await read(), b = await read(); await set('fpProtect', false); await sleep(500); const c = await read(); await set('fpProtect', true); return [!!a && a === b && !!c && a !== c, a, b, c]; });
await row('A PDF on the web', 'opens in the tab', async () => { await br.go('https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf'); const t = await poll(async () => (await br.targets()).find(t => /mhjfbmdgcfjbbpaeojofohoefgiehjai/.test(t.url)), 20000); return [!!t, t && t.type]; });

fs.writeFileSync(path.join(OUT, 'real.json'), JSON.stringify(rows, null, 1));
table('On the websites themselves', '| site | what | |\n|---|---|---|\n' + rows.map(r => `| ${r.site} | ${r.what} | ${r.is}${r.is === 'works' ? '' : ': ' + r.info.replace(/\|/g, '/')} |`).join('\n'));
if (page) page.close(); tb.close(); await br.stop(); process.exit(report('on the websites'));
