// Dark mode on the websites of tests/site-list.mjs, each one opened behind another tab and shown 12 seconds later: what
// 3zT decided about it (native: dark by itself, forced: darkened), how light the page is in a picture, and the bar's colour.
//   node tests/dark-sites.mjs <browser> [app] [part] [parts]    -> tests/out/dark-sites-<part>.json and pictures
// Fails when the bar is light over a dark page, or often has no colour at all. A page that stayed light although it is not a sign-in or a check for
// robots is listed; look at its picture: a white picture or map can fill the first screen.
import fs from 'node:fs';
import path from 'node:path';
import { OUT, sleep, launch, connect, profileDir } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { pixels, lum } from './lib/png.mjs';
import { ok, report } from './lib/report.mjs';
import { GLOBAL, ARABIC } from './site-list.mjs';

const [exe, app = '', part = '1', parts = '1'] = process.argv.slice(2), dir = profileDir(), SHOTS = path.join(OUT, 'dark-sites');
const list = process.env.SITE_URLS ? process.env.SITE_URLS.split(',') : [...GLOBAL, ...ARABIC], mine = list.filter((_, i) => i % +parts === part - 1);
fs.mkdirSync(SHOTS, { recursive: true });
await makeProfile('clean', { dir, settings: { memorySaverMin: 0 } });
const b = launch({ exe, app, profile: dir, port: 9412, args: JSON.parse(process.env.E2E_ARGS || '[]') });
await b.firstPage(); await sleep(8000);
const tb = await b.toolbar(), first = await tb.ev('S.activeId'), rows = [];
const known = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'dark-sites.json'), 'utf8')); } catch (e) { return {}; } };

async function look(url) {
  const r = { url }; rows.push(r);
  await tb.ev(`ui.send('tab', 'go', ${JSON.stringify({ text: url, newTab: true })}), 1`); await sleep(300);
  const id = await tb.ev('S.activeId'); if (id === first) return;
  await tb.ev(`ui.send('tab', 'activate', ${first}), 1`); await sleep(12000);
  await tb.ev(`ui.send('tab', 'activate', ${id}), 1`); await sleep(4000);
  const at = await tb.ev('S.url'); r.host = new URL(at).host;
  const t = (await b.targets()).find(t => t.type === 'page' && t.url === at); if (!t) return;
  const c = await connect(t), pic = await c.send('Page.captureScreenshot', { format: 'png' });
  Object.assign(r, JSON.parse(await c.ev(`JSON.stringify({ title: document.title.slice(0, 80), text: document.body ? document.body.innerText.length : 0,
    robots: /just a moment|verify you are human|attention required|are you a robot|unusual traffic|press (&|and) hold|access denied|403 forbidden|captcha/i.test(document.title + ' ' + (document.body ? document.body.innerText.slice(0, 3000) : '')) })`)));
  c.close();
  if (pic.result) {
    const p = pixels(Buffer.from(pic.result.data, 'base64')), grid = [];
    for (let y = 1; y < 12; y++) for (let x = 1; x < 16; x++) grid.push(lum(p.at(p.width * x / 16, p.height * y / 12)));
    r.page = +[...grid].sort((x, y) => x - y)[grid.length >> 1].toFixed(2);   // (the middle one: pictures and text do not count)
    r.edge = +lum(p.at(p.width / 2, 6)).toFixed(2);
    fs.writeFileSync(path.join(SHOTS, r.host + '.png'), Buffer.from(pic.result.data, 'base64'));
  }
  const tint = await tb.ev(`document.body.classList.contains('tinted') ? getComputedStyle(document.documentElement).getPropertyValue('--tint') : ''`), n = (tint.match(/\d+/g) || []).map(Number);
  r.bar = n.length ? +lum(n).toFixed(2) : null;
  await tb.ev(`ui.send('tab', 'close', ${id}), 1`); await sleep(400);
}
for (const url of mine) { try { await look(url); } catch (e) { rows.at(-1).error = e.message; } console.log(JSON.stringify(rows.at(-1))); }
tb.close(); await b.quit();
for (const r of rows) r.state = known()[r.host] || '';
fs.writeFileSync(path.join(OUT, `dark-sites-${part}.json`), JSON.stringify(rows, null, 1));
const seen = rows.filter(r => r.page !== undefined), wrong = seen.filter(r => r.page <= 0.4 && r.bar > 0.6), bright = seen.filter(r => r.page > 0.6), 
  // (a light top gets no colour on purpose, see striptint.js; a page with no text did not really open)
  read = seen.filter(r => !r.robots && r.text && r.edge <= 0.6), none = read.filter(r => r.bar === null);
console.log(`${mine.length} websites, ${seen.length} seen: ${seen.filter(r => r.state === 'native').length} dark by themselves, ${seen.filter(r => r.state === 'forced').length} darkened\nstill light: ${bright.map(r => `${r.host} ${r.state} ${r.page}${r.robots ? ' (check for robots)' : ''}`).join(', ') || 'none'}`);
ok('most websites could be opened', seen.length > mine.length * 0.7, `${seen.length} of ${mine.length}`);
ok('no light bar over a dark page', !wrong.length, wrong.map(r => `${r.host} page ${r.page}, bar ${r.bar}`).join('; '));
ok('the bar took a colour from nearly every page', none.length <= read.length * 0.1, `${none.length} of ${read.length} without: ${none.map(r => r.host).join(', ')}`);
process.exit(report('dark websites'));
