// Site check: open many widely used websites in one browser session and record what each page looks like to a
// visitor. Run once with 3zT and once with Google Chrome (new profiles, same machine), then compare the two with
// tests/site-report.mjs: a problem only 3zT has is one 3zT has to fix.
//
//   node tests/site-check.mjs <label> <browser.exe> [part] [parts]
//     label   3zT or Chrome (3zT starts with a new profile in TZT_PROFILE)
//     part    1-based slice of the site list to check, out of `parts` slices (default: all)
//
// For every page: the main document's HTTP status, load time, uncaught script errors, failed requests (and
// requests stopped by the ad blocker, separately), bot checks and "browser not supported" pages, page width
// wider than the window, the amount of text, broken images, ad frames and ad slots still showing, and a small
// screenshot. Writes tests/out/sites-<label>-<part>.json and screenshots in tests/out/sites/, and one line per
// site to the log (SITEJSON), so the report can also be made from the log alone.
// SITE_URLS (comma-separated) checks only those addresses.
import fs from 'node:fs';
import path from 'node:path';
import { OUT, sleep, launch, connect, freshProfile } from './lib/browser.mjs';
import { GLOBAL, ARABIC } from './site-list.mjs';

const [label, exe, partArg, partsArg] = process.argv.slice(2);
const part = +partArg || 1, parts = +partsArg || 1;
const SHOTS = path.join(OUT, 'sites');
fs.mkdirSync(SHOTS, { recursive: true });
const is3zt = /^3zt/i.test(label);
const LIST = process.env.SITE_URLS ? process.env.SITE_URLS.split(',').map(url => ({ url, group: 'chosen' })) : [...GLOBAL.map(url => ({ url, group: 'global' })), ...ARABIC.map(url => ({ url, group: 'arabic' }))];
const per = Math.ceil(LIST.length / parts);
const SITES = LIST.slice((part - 1) * per, part * per);

// what a visitor would notice on the page (run in the page)
const LOOK = `(() => {
  const body = document.body, txt = body ? body.innerText || '' : '';
  const vis = el => { const r = el.getBoundingClientRect(); if (r.width < 30 || r.height < 20 || r.bottom < 0 || r.top > innerHeight * 3) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
  const AD = /doubleclick\\.net|googlesyndication|googleadservices|adnxs\\.com|taboola|outbrain|criteo|amazon-adsystem|adform\\.net|pubmatic|rubiconproject|openx\\.net|smartadserver|teads\\.tv|33across|sharethrough|mgid\\.com|revcontent|adsterra|propellerads|popads|ezoic|media\\.net|moatads|adsafeprotected|infolinks|casalemedia|sovrn|gumgum|seedtag|triplelift|yieldmo|adtelligent/i;
  const frames = [...document.querySelectorAll('iframe')];
  const adFrames = frames.filter(f => vis(f) && AD.test(f.src || '')).map(f => (f.src || '').slice(0, 80));
  const adEls = [...document.querySelectorAll('ins.adsbygoogle, [id^="google_ads_iframe"], [id*="div-gpt-ad"], [data-google-query-id], [id^="taboola-"], .trc_related_container, .OUTBRAIN, [data-ad-slot], [class*="ad-slot"], [class*="adslot"], [id^="ad-slot"], [class^="ad-container"], [class*=" ad-container"]')].filter(vis);
  const head = (document.title + ' ' + txt.slice(0, 4000));
  const challenge = (/just a moment|verify you are human|checking (if the site connection is secure|your browser)|attention required|are you a robot|unusual traffic|press (&|and) hold|enable javascript and cookies to continue|access to this page has been denied|request unsuccessful\\. incapsula/i.exec(head) || [])[0] || '';
  const denied = (/access denied|403 forbidden|you don.t have permission to access|not available in your (country|region)|غير متاح في (بلدك|منطقتك)/i.exec(head) || [])[0] || '';
  const oldBrowser = (/browser (is )?not supported|unsupported browser|update your browser|upgrade your browser|switch to a supported browser|this browser (may not be|isn.t) secure|المتصفح غير مدعوم|حدّث متصفحك|حدث متصفحك/i.exec(head) || [])[0] || '';
  const imgs = [...document.images].filter(i => i.src && !i.src.startsWith('data:') && i.loading !== 'lazy' && vis(i));
  return {
    title: document.title.slice(0, 120), url: location.href.slice(0, 200), text: txt.length,
    wide: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
    imgs: imgs.length, broken: imgs.filter(i => i.complete && i.naturalWidth === 0).length,
    videos: document.querySelectorAll('video').length, frames: frames.length,
    adFrames, adEls: adEls.length, adElsSample: adEls.slice(0, 3).map(e => (e.id || e.className || e.tagName).toString().slice(0, 60)),
    challenge, denied, oldBrowser, lang: document.documentElement.lang || '', dir: document.documentElement.dir || getComputedStyle(document.documentElement).direction
  };
})()`;

async function visit(c, url, idx) {
  const rec = { url, status: 0, loadMs: 0, errors: [], failed: [], blocked: 0, requests: 0 };
  let mainFrame = null;
  const t0 = Date.now();
  let loaded = false;
  const f = d => {
    const p = d.params || {};
    if (d.method === 'Page.frameNavigated' && !p.frame.parentId) mainFrame = p.frame.id;
    if (d.method === 'Network.requestWillBeSent') rec.requests++;
    if (d.method === 'Network.responseReceived' && p.type === 'Document' && !rec.status && (!mainFrame || p.frameId === mainFrame)) rec.status = p.response.status;
    if (d.method === 'Network.loadingFailed') {
      if (/BLOCKED_BY_CLIENT/.test(p.errorText)) rec.blocked++;
      else if (!p.canceled && rec.failed.length < 15) rec.failed.push(p.type + ' ' + p.errorText);
    }
    if (d.method === 'Runtime.exceptionThrown' && rec.errors.length < 10) {
      const x = p.exceptionDetails; rec.errors.push(((x.exception && x.exception.description) || x.text || '').split('\n')[0].slice(0, 160));
    }
    if (d.method === 'Page.loadEventFired' && !loaded) { loaded = true; rec.loadMs = Date.now() - t0; }
  };
  c.on(f);
  const nav = await c.send('Page.navigate', { url });
  if (nav.result && nav.result.errorText) rec.navError = nav.result.errorText;
  for (let i = 0; i < 50 && !loaded; i++) await sleep(500);   // up to 25 s
  if (!loaded) rec.loadMs = -1;
  await sleep(3500);   // late content: ads, consent boxes, players
  rec.look = await c.val(LOOK) || null;
  try {
    const s = await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 45 }, 15000);
    if (s.result) fs.writeFileSync(path.join(SHOTS, `${String(idx).padStart(3, '0')}-${label}.jpg`), Buffer.from(s.result.data, 'base64'));
  } catch (e) {}
  c.off(f);
  return rec;
}

let br;
async function main() {
  if (!exe || !fs.existsSync(exe)) { console.log(`::error title=site check::no browser at ${exe}`); process.exit(1); }
  if (is3zt) freshProfile();
  br = launch({ exe, port: 9410, other: !is3zt, args: is3zt ? [] : ['--window-size=1366,860', 'about:blank'], log: is3zt ? `sites-${label}-${part}.log` : undefined });
  const page = await br.firstPage();
  if (!page) throw new Error(label + ' did not open');
  const startMs = Date.now() - br.started;
  // the ad blocker's full lists and the YouTube rules are downloaded a few seconds after start
  await sleep(25000);
  const c = await connect(page);
  await c.send('Page.enable'); await c.send('Network.enable'); await c.send('Runtime.enable');
  const result = { label, part, parts, startMs, sites: [] };
  for (let i = 0; i < SITES.length; i++) {
    const s = SITES[i], idx = (part - 1) * per + i + 1;
    let r;
    try { r = await visit(c, s.url, idx); } catch (e) { r = { url: s.url, crash: String(e && e.message || e) }; }
    r.group = s.group; r.idx = idx;
    result.sites.push(r);
    console.log('SITEJSON ' + JSON.stringify(r));
    console.log(`${idx} ${s.url} -> ${r.status} ${r.loadMs}ms err ${r.errors ? r.errors.length : '?'} blocked ${r.blocked} ${r.look ? (r.look.challenge || r.look.denied || r.look.oldBrowser || '') : 'no look'}`);
    fs.writeFileSync(path.join(OUT, `sites-${label}-${part}.json`), JSON.stringify(result, null, 1));
  }
  fs.writeFileSync(path.join(OUT, `sites-${label}-${part}.json`), JSON.stringify(result, null, 1));
  console.log('SITEMETA ' + JSON.stringify({ label, part, startMs }));
  c.close(); await br.stop();
}
main().catch(async e => { console.log('::error title=site check::' + (e && e.stack || e)); if (br) await br.stop(); process.exit(1); });
