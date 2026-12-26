// What is refused and what opens, in the real browser with small lists of its own: links and pop-ups, exceptions, the
// switch "Off for this site", addresses that are cleaned, and what a private window keeps to itself.
//   node tests/blocking.mjs <3zT.exe | electron> [app folder]
//
// Every website is this computer (tests/lib/https.mjs): nothing is asked of the internet.
import fs from 'node:fs';
import path from 'node:path';
import { sleep, poll, freshProfile, launch, connect } from './lib/browser.mjs';
import { serve } from './lib/https.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, ...app] = process.argv.slice(2), LISTS = {
  easylist: '||adserver.test^\n||popads.test^$popup\n@@||adserver.test/need/*.js$script,domain=news.test\n',
  easyprivacy: '||counter.test^\n'
};
const button = (id, does) => `<button id=${id} onclick="${does}">${id}</button>`, link = (id, href) => `<a id=${id} target=_blank href="${href}">${id}</a>`;
const PAGES = {
  'news.test/': '<style>a,button{display:block;width:300px;height:40px;margin:6px}</style>'
    + link('listed', 'https://adserver.test/pricing') + link('shop', 'https://news.test/go') + link('pop', 'https://popads.test/x')
    + button('opens', `window.open('https://adserver.test/ad')`) + button('sends', `window.open('/go')`) + button('fills', `window.open().location = 'https://popads.test/later'`)
    + button('deeper', `window.open().open('https://adserver.test/deep')`),
  'any/need': '<script src="https://adserver.test/need/player.js"></script><script src="https://adserver.test/other.js"></script>need',
  'any/ad': '<script src="https://adserver.test/a.js"></script>ad',
  'any/script': `<script>if (!location.search) location.replace('?utm_source=x')</script>script`,
  'www.youtube.com/watch': `<div id=movie_player></div><script>movie_player.getPlayerResponse = () => ({ playabilityStatus: { status: 'ERROR', errorCode: 'PLAYABILITY_ERROR_CODE_VIDEO_BLOCK_BY_MRM' } })</script>`
};
// a part of the page that a script adds, made in every way there is: with an address, with its text, written into, looked into before its page is there, and one where no script may run
const INSIDE = '<style>a,button{display:block;width:300px;height:40px;margin:0}</style>' + link('leads', 'https://far.test/there') + button('opens', `window.open('https://far.test/ad')`);
const FRAMES = { address: `f.src = '/inside'`, text: `f.srcdoc = T`, written: '', early: `f.src = '/inside'`, still: `f.sandbox = 'allow-same-origin allow-popups'; f.srcdoc = T` };
PAGES['mail.test/inside'] = INSIDE;
for (const [k, how] of Object.entries(FRAMES)) PAGES['mail.test/' + k] = `<body style="margin:0"><script>const T = ${JSON.stringify(INSIDE)}, f = document.createElement('iframe'); ${how}; f.style = 'border:0;width:400px;height:200px'; document.body.append(f);
  ${k === 'early' ? 'f.contentWindow.mine = 1' : k === 'written' ? 'f.contentDocument.write(T); f.contentDocument.close()' : ''}</script>`;
const asked = [], count = u => asked.filter(x => x.url === u).length;
const srv = await serve((q, r) => {
  const { host } = q.headers, u = new URL(q.url, 'https://' + host), at = u.pathname; asked.push({ url: host + q.url, host, cookie: q.headers.cookie || '' });
  const send = (type, body) => { r.setHeader('Content-Type', type + '; charset=utf-8'); r.end(body); }, to = url => { r.writeHead(302, { Location: url }); r.end(); };
  if (at === '/set') { r.setHeader('Set-Cookie', 'who=me; Secure; SameSite=None; Max-Age=3600'); return send('text/html', 'set'); }
  if (at === '/go') return to('https://adserver.test/r');
  if (host === 'adserver.test' && at === '/r') return to('https://shop.test/offer');
  if (at === '/server' && !u.search) return to('/server?utm_source=x');
  if (at.endsWith('.js')) return send('text/javascript', `(window.ran ||= []).push('${at.split('/').pop()}')`);
  if (host.startsWith('sponsor.')) return send('application/json', '[]');
  if (host.startsWith('returnyoutube')) return send('application/json', '{"likes":5,"dislikes":3}');
  if (host.startsWith('translate.')) return send('application/json', '[["نص","en"]]');
  if (host.startsWith('suggest')) return send('application/json', '["q",["one"]]');
  if (/^(easylist\.to|rules|.*\.(adtidy\.org|jsdelivr\.net|clearurls\.xyz))/.test(host)) { r.writeHead(404); return r.end(); }
  send('text/html', `<!doctype html><title>${host}</title>` + (PAGES[host + at] || PAGES['any' + at] || host));
});
const NAMES = ['suggestqueries.google.com', 'sponsor.ajay.app', 'returnyoutubedislikeapi.com', 'translate.googleapis.com'];
const profile = freshProfile({ 'settings.json': { lang: 'en', restoreTabs: false, dlAsk: false, bookmarksImported: true, favImported: true, ntpImported: true, extImported: true } });
fs.mkdirSync(path.join(profile, 'adblock')); for (const [n, t] of Object.entries(LISTS)) fs.writeFileSync(path.join(profile, 'adblock', n + '.txt'), t);
const b = launch({ exe, app, port: 9371, log: 'blocking.log', args: ['--no-proxy-server', '--ignore-certificate-errors', `--host-resolver-rules=MAP * 127.0.0.1:${srv.address().port}, EXCLUDE 127.0.0.1`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])] });
const bars = async () => (await b.targets()).filter(t => t.url.includes('ui/toolbar.html')), web = async () => (await b.targets()).filter(t => t.type === 'page' && t.url.startsWith('https:'));
const at = u => u.replace('https://', '');
/* a page in a new tab of this window */
async function visit(bar, url) {
  const had = (await web()).map(t => t.id); await bar.ev(`ui.send('tab','go',${JSON.stringify({ text: 'https://' + url, newTab: true })}),1`);
  const t = await poll(async () => (await web()).find(x => !had.includes(x.id)), 20000, 200), c = await connect(t); await poll(() => c.ev(`document.readyState === 'complete'`), 15000, 100); await sleep(700); return c;
}
/* a real click, and what it leaves open. `inside`: in the first frame of the page */
async function click(c, id, inside) {
  const had = (await web()).map(t => t.id), box = JSON.parse(await c.ev(`(r => JSON.stringify({ x: r.x + 20, y: r.y + 20 }))(document${inside ? `.querySelector('iframe').contentDocument` : ''}.getElementById('${id}').getBoundingClientRect())`));
  await c.send('Page.bringToFront'); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x + 3, y: box.y }); await sleep(200); for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, ...box, button: 'left', clickCount: 1 });
  await sleep(2500); return (await web()).filter(t => !had.includes(t.id)).map(t => at(t.url)).join() || '-';
}
const state = (bar, k) => bar.ev(`S.${k}`), ran = c => c.ev('(window.ran || []).join()');
/* the switch in the panel, pressed; the page is loaded again */
const press = async bar => { await bar.ev(`ui.send('tab','adSite'),1`); await sleep(2500); };
const holds = dir => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath || e.path, e.name));
try {
  await b.firstPage(); const bar = await b.toolbar(); await sleep(2000);
  const news = await visit(bar, 'news.test/'), front = await state(bar, 'activeId'), show = async () => { await bar.ev(`ui.send('tab','activate',${front}),1`); await poll(async () => await state(bar, 'activeId') === front, 5000, 100); };
  const l = [await click(news, 'listed'), await click(news, 'shop')];
  ok('a link you click opens, also to a website the lists name, and by way of one', l.join(' ') === 'adserver.test/pricing shop.test/offer', l.join(', '));
  const p = [await click(news, 'pop'), await click(news, 'opens'), await click(news, 'sends'), await click(news, 'fills'), await click(news, 'deeper')];
  ok('a host of pop-ups does not open, and what a script opens is held to all of the lists', p.join() === '-,-,-,-,-', p.join(', '));
  await show(); await press(bar); const on = await state(bar, 'adSiteOff'), off = [await click(news, 'pop'), await click(news, 'opens'), await click(news, 'sends'), await click(news, 'fills')];
  ok('"Off for this site" is for what its pages open as well', off.join() === 'popads.test/x,adserver.test/ad,shop.test/offer,popads.test/later', `${off.join(', ')}; off ${on}`);
  await show(); await press(bar);

  const f = {}; for (const k of Object.keys(FRAMES)) { const c = await visit(bar, 'mail.test/' + k); f[k] = [await click(c, 'leads', true)]; await bar.ev(`ui.send('tab','activate',S.tabs.find(t => t.url.endsWith('mail.test/${k}')).id),1`); await sleep(400); f[k].push(await click(c, 'opens', true)); c.close(); }
  ok('a link in a part of the page that a script has added opens, however it was made; what a script opens there does not', Object.values(f).every(x => x.join() === 'far.test/there,-'), JSON.stringify(f));

  const need = [await ran(await visit(bar, 'news.test/need')), await ran(await visit(bar, 'other.test/need'))];
  ok('what the lists let through for one website runs there, and nowhere else', need.join(' | ') === 'player.js | ', need.join(' | '));

  // a site of its own below "gov.uk", with www. in front
  const gov = await visit(bar, 'www.gov.uk/ad'), g = [await ran(gov), await state(bar, 'adSiteOff')]; await press(bar); g.push(await ran(gov), await state(bar, 'adSiteOff')); await press(bar); g.push(await ran(gov), await state(bar, 'adSiteOff'));
  ok('the switch works on a site whose name needs its www.', g.join() === ',false,a.js,true,,false', g.join(' · '));

  const dark = []; for (let i = 0; i < 2; i++) { await bar.ev(`ui.send('tab','darkSite'),1`); await sleep(1200); dark.push(await state(bar, 'asMade')); }
  ok('and "as it was made" shows there that it is on', dark.join() === 'true,false', dark.join(' · '));

  const loops = [];
  for (const how of ['server', 'script']) { const c = await visit(bar, `loop.test/${how}?utm_source=x`); await sleep(2500); loops.push(`${how}: ${at(await c.ev('location.href') || '-')}, asked ${count(`loop.test/${how}`) + count(`loop.test/${how}?utm_source=x`)} times`); }
  ok('a website that puts the parts back that are cleaned off its address opens', loops.every(x => /: loop\.test\/\w+\?utm_source=x, asked [23] times$/.test(x)), loops.join(' · '));

  // a private window: nothing of it stays, nothing of the others goes with it
  for (const n of NAMES) await visit(bar, n + '/set');
  await bar.ev(`ui.send('tab','incognito'),1`); const first = (await bars())[0].id; let own; await poll(async () => { for (const t of await bars()) { const c = await connect(t); if (await c.ev('S.private')) { own = c; return true; } c.close(); } }, 15000);
  const shut = await visit(own, 'secret.test/ad'), s = [await ran(shut)]; await press(own); s.push(await ran(shut), await state(own, 'adSiteOff'));
  const same = await visit(bar, 'secret.test/ad'); s.push(await ran(same), await state(bar, 'adSiteOff'));
  ok('the switch in a private window is for that window', s.join() === ',a.js,true,,false', s.join(' · '));
  const n = asked.length; await own.ev(`ui.invoke('suggest', 'hidden words', 'en')`); await own.ev(`ui.send('tab','translate'),1`); await visit(own, 'www.youtube.com/watch?v=PRIVATEvid1'); await poll(() => NAMES.every(x => asked.slice(n).some(a => a.host === x)), 15000);
  const to = NAMES.map(x => asked.slice(n).filter(a => a.host === x)); await bar.ev(`ui.invoke('suggest', 'open words', 'en')`); const mine = asked.at(-1);
  ok('what a private window asks for goes out without the cookies of the others', to.every(a => a.length && a.every(x => !x.cookie)) && mine.cookie === 'who=me', `${NAMES.map((x, i) => `${x}: ${to[i].map(a => a.cookie || 'none').join() || 'not asked'}`).join(' · ')}; outside it: ${mine.cookie || 'none'}`);
  await sleep(5000); await b.quit(); const files = holds(profile), has = w => files.filter(f => fs.readFileSync(f).includes(w)).map(f => path.relative(profile, f)), log = files.some(f => f.endsWith('3zt.log') && fs.readFileSync(f, 'utf8').includes('youtube 151'));
  ok('nothing on the disk says where a private window was', log && !has('PRIVATEvid1').length && !has('hidden words').length, `YouTube's error is noted ${log}; it is in: ${[...has('PRIVATEvid1'), ...has('hidden words')].join(', ') || 'no file'}`);
} catch (e) { ok('the test ran to its end', false, e.stack); } finally { await b.stop(); srv.close(); }
process.exit(report('blocking'));
