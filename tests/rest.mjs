// The new tab page rests when nobody is at the computer, goes on at the first touch, and looks as it did before.
//   node tests/rest.mjs <now> [<before>]            folders with the source and Electron, as for tests/lightness.mjs
import fs from 'node:fs';
import path from 'node:path';
import { launch, connect, sleep, poll, profileDir } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { pixels } from './lib/png.mjs';
import { sidesOf, probe } from './lib/sides.mjs';
import { ok, report } from './lib/report.mjs';

const sides = sidesOf(process.argv.slice(2)), dir = s => path.join(profileDir(), 'rest-' + s.name);
const open = async s => {
  await makeProfile('clean', { dir: dir(s), settings: { memorySaverMin: 0, lang: 'en' } });
  const br = launch({ ...s.probe, port: 9458, profile: dir(s) }); await br.toolbar();
  const t = await poll(async () => (await br.targets()).find(x => /newtab\.html/.test(x.url)), 15000, 200), c = await connect(t);
  await poll(() => c.ev(`document.readyState === 'complete' && bgv.readyState >= 3`), 15000, 200); return { br, c };
};
const THEMES = ['anime', 'space', 'galaxy', 'matrix', 'fireflies', 'aurora', 'sunset', 'ocean', 'black', 'custom'];
const theme = (c, t) => c.ev(`S.theme = '${t}', apply(), 1`);
/* is anything on the page moving? the video's clock, the canvas and the background's own animation, one second apart */
const now = c => c.ev(`JSON.stringify([bgv.getAttribute('src') ? bgv.currentTime : stood, cv.toDataURL().length + cv.toDataURL().slice(-400), document.getAnimations().filter(a => a.playState === 'running').map(a => Math.round(a.currentTime))])`);
const moves = async c => { const a = await now(c); await sleep(1000); return a !== await now(c); };

const { br, c } = await open(sides[0]);
await probe('idle&s=0'); const first = {}; for (const t of THEMES.slice(0, 8)) { await theme(c, t); await sleep(300); first[t] = await moves(c); }
ok('someone is there: every moving background moves', Object.values(first).every(Boolean), JSON.stringify(first));
await theme(c, 'anime'); await probe('idle&s=57'); await c.ev('present(), 1'); await sleep(5000);
const still = {}; for (const t of THEMES.slice(0, 8)) { await theme(c, t); await sleep(300); still[t] = await moves(c); }
ok('nobody for a minute: every one of them stands still', !Object.values(still).some(Boolean), JSON.stringify(still));
await probe('idle&s=0'); await theme(c, 'anime'); await poll(() => c.ev('!bgv.paused && bgv.currentTime > .5'), 8000, 30); await probe('idle&s=57'); await c.ev('present(), 1'); await poll(() => c.ev('bgv.paused'), 8000, 50);
const shot = async () => pixels(Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')), differ = (a, b, by) => { let n = 0; for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) if (a.at(x, y).some((v, i) => Math.abs(v - b.at(x, y)[i]) > by)) n++; return 100 * n / (a.width * a.height); };
await c.ev(`Date.prototype.getHours = () => 10, Date.prototype.getMinutes = () => 24, tick(), 1`); await sleep(300);   // (its clock: a minute can pass between the two pictures)
const standing = await shot(), stood = +await c.ev('bgv.currentTime'); await poll(() => c.ev(`!bgv.getAttribute('src')`), 15000, 100); await sleep(300);
const part = differ(standing, await shot(), 8); ok('the video is let go a while later, and its picture stays', await c.ev(`!bgv.getAttribute('src') && shot.width > 0`) && part <= 1, `${part.toFixed(2)} % of the points differ`);
await c.ev(`new Promise(r => { window.__at = 0; const w = () => { if (bgv.getAttribute('src') && bgv.readyState > 2 && bgv.currentTime > ${stood} + .01) __at = performance.timeOrigin + performance.now(); else setTimeout(w, 5); }; w(); r(1); })`);
const touched = Date.now(); await probe('idle&s=0'); const at = await poll(() => c.ev('__at'), 5000, 20);
ok('it goes on with the first touch, in this program or another', at && at - touched <= 300, `${Math.round(at - touched)} ms`);
await sleep(300); const after = +await c.ev('bgv.currentTime'); ok('from where it stood', after > stood && after - stood < 1.5, `${stood} → ${after} s`); ok('and the picture is gone', await c.ev('shot.width === 0 && !shot.offsetWidth'));
await probe('idle&s=57'); await c.ev('present(), 1'); await poll(() => c.ev('bgv.paused'), 8000, 100); await probe('idle&s=100');
await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 300, y: 300 }); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 320, y: 330 });
ok('a touch on the page itself does the same', await poll(() => c.ev('!bgv.paused'), 1000, 20));
if (process.platform === 'win32') for (const how of ['minimise', 'cover']) {
  await probe('idle&s=0'); await poll(() => c.ev('!bgv.paused && !document.hidden'), 8000, 100);
  const r = await probe(how), rested = await poll(() => c.ev('document.hidden && bgv.paused'), 10000, 100), still = {};
  for (const t of THEMES.slice(0, 8)) { await theme(c, t); await sleep(300); still[t] = await moves(c); }
  ok(how === 'cover' ? 'another window over all of it: the page rests' : 'the window is minimised: the page rests', !!rested && !Object.values(still).some(Boolean), JSON.stringify({ ...r, still }));
  await theme(c, 'anime'); const t0 = Date.now(); await probe(how + '&on=0'); ok('and goes on when it is seen again', await poll(() => c.ev('!document.hidden && !bgv.paused && bgv.readyState > 2'), 5000, 20), `${Date.now() - t0} ms`);
}
const settings = await c.ev(`JSON.stringify(S)`);

// what a version changed on purpose, by the one before it: in that one comparison these pieces have to be
// where they were, and the page with them close to what it was. All the rest is compared more strictly then
const RESTYLED = { '0.24.0': '#clock,#date,#search,#gear' };
if (sides[1]) {
  const changed = RESTYLED[JSON.parse(fs.readFileSync(path.join(sides[1].dir, 'package.json'), 'utf8')).version]; if (changed) console.log('changed on purpose:', changed); const boxes = [];
  const shots = async c => {
    const out = {}; await c.ev(`Date.prototype.getHours = () => 10, Date.prototype.getMinutes = () => 24, Date.prototype.toLocaleDateString = () => 'Wednesday, 23 December', 1`);
    const shoot = async () => pixels(Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
    for (const t of THEMES) {
      await c.ev(`Object.assign(S, ${settings}, { theme: '${t}', speed: 0 }), Math.random = () => .37, apply(), 1`); await sleep(700);
      await c.ev(`cancelAnimationFrame(raf), bgv.pause(), tick(), document.getAnimations().forEach(a => { a.pause(); a.currentTime = 4000; }),
        ${/anime/.test(t) ? `new Promise(r => { bgv.onseeked = () => r(1); bgv.currentTime = 2; })` : 1}`, true);
      if (changed && t === THEMES[0]) { await sleep(400); out.whole = await shoot(); }
      if (changed && t === THEMES[0]) boxes.push(JSON.parse(await c.ev(`JSON.stringify([...document.querySelectorAll('${changed}')].map(e => { const r = e.getBoundingClientRect(), seen = e.checkVisibility({ visibilityProperty: true, opacityProperty: true }); e.style.visibility = 'hidden'; return [e.id, seen, r.left, r.top, r.right, r.bottom]; }))`)));
      if (['space', 'galaxy', 'matrix', 'fireflies'].includes(t)) await c.ev(`init(), ctx.clearRect(0, 0, W, H), frame(), cancelAnimationFrame(raf), 1`);
      await sleep(400); out[t] = await shoot();
    }
    return out;
  };
  await probe('idle&s=0'); const mine = await shots(c); await br.quit();
  const old = await open(sides[1]), theirs = await shots(old.c); await old.br.quit();
  if (changed) ok('what was changed on purpose is there, and where it was', boxes.every(b => b.length === changed.split(',').length && b.every(x => x[1])) && boxes[0].every((x, i) => x[0] === boxes[1][i][0] && x.slice(2).every((v, k) => Math.abs(v - boxes[1][i][k + 2]) < 2.5)), JSON.stringify(boxes));
  if (changed) { const part = differ(mine.whole, theirs.whole, 8); ok('and the page with it is close to what it was', part <= 3, `${part.toFixed(2)} % of the points differ`); }
  for (const t of THEMES) {
    const a = mine[t], b = theirs[t]; const same = a.width === b.width && a.height === b.height, part = same ? differ(a, b, 8) : 100; ok(`${t}: the page looks as it did before`, same && part <= (changed ? .1 : 1), same ? `${part.toFixed(2)} % of the points differ` : `${a.width}×${a.height}, ${b.width}×${b.height}`);
  }
} else await br.quit();
process.exit(report('rest'));
