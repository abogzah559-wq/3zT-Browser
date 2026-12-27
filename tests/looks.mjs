// The window buttons, the clock and the date of the new tab page, the list of the AI button, and the downloader's page: where
// they are and what they do, in Arabic and English, in windows of three sizes and at three display scales. The clock and the date are
// judged from pictures of the page, each alone in it, not from what the page's own code says.
//   node tests/looks.mjs <3zT.exe | electron> [app folder]      LOOKS_ONLY buttons,clock,ai,downloader
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, poll, freshProfile, launch, connect, shot, OUT } from './lib/browser.mjs';
import { pixels } from './lib/png.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, ...app] = process.argv.slice(2), ONLY = (process.env.LOOKS_ONLY || 'buttons,clock,ai,downloader').split(','), WIN = process.platform === 'win32';
const SIZES = [[800, 600], [1366, 768], [1920, 1080]], SCALES = [1, 1.25, 1.5], LANGS = ['ar', 'en'];
const srv = http.createServer((q, r) => { if (q.url.startsWith('/src/')) return ownPage(q, r); r.setHeader('Content-Type', 'text/html'); r.end('<title>page</title><p>a page</p>'); });
await new Promise(done => srv.listen(0, '127.0.0.1', done)); const PAGE = `http://127.0.0.1:${srv.address().port}/`;
const dir = freshProfile({ 'settings.json': { lang: 'ar', restoreTabs: true, bounds: { x: 30, y: 30, width: 900, height: 600 } } });
const start = () => launch({ exe, app: app[0], profile: dir, port: 9451, args: JSON.parse(process.env.E2E_ARGS || '[]') });
let b = start(); await b.firstPage(); await sleep(5000);

/* many small checks under one name: one line in the report, with the first ones that failed */
const tally = {}, check = (what, good, detail) => { const t = tally[what] = tally[what] || { n: 0, bad: [], worst: 0 }; t.n++; if (!good) t.bad.push(detail); },
  // ... of a distance that may be `most` pixels off
  within = (what, off, most, detail) => { check(what, Math.abs(off) <= most, detail); tally[what].worst = Math.max(tally[what].worst, Math.abs(off)); };
const tell = () => { for (const [what, t] of Object.entries(tally)) { ok(what, !t.bad.length, `${t.n - t.bad.length} of ${t.n}${t.worst ? `, ${t.worst.toFixed(1)} px off at most` : ''}${t.bad.length ? ': ' + t.bad.slice(0, 4).join(' | ') : ''}`); delete tally[what]; } };
const size = (c, [width, height], deviceScaleFactor) => c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
const bar = async code => { const tb = await b.toolbar(); try { return await tb.ev(code, true); } finally { tb.close(); } };
const newTab = async () => { await bar(`ui.send('tab', 'new'), 1`); await sleep(500); };
// (of several such pages, the one on screen)
const front = async what => poll(async () => { for (const t of (await b.targets()).filter(t => t.type === 'page' && t.url.includes(what))) { const c = await connect(t); if (await c.ev(`document.visibilityState`) === 'visible') return c; c.close(); } }, 15000);
const set = (k, v) => bar(`ui.send('set', ${JSON.stringify(k)}, ${JSON.stringify(v)}), 1`);

/* ---------- the window buttons ---------- */
const RECTS = `(() => { const r = id => { const e = document.getElementById(id); if (!e || getComputedStyle(e).opacity === '0') return null; const x = e.getBoundingClientRect(); return [x.left, x.top, x.right, x.bottom]; };
  const strip = document.getElementById('strip') || document.querySelector('.top');
  return JSON.stringify({ all: r('winctl'), min: r('wMin'), max: r('wMax'), close: r('wClose'), row: ['tabs', 'bar', 'wt'].map(r).filter(Boolean), strip: strip.getBoundingClientRect().height, w: innerWidth,
    drag: getComputedStyle(strip).getPropertyValue('-webkit-app-region') || getComputedStyle(strip).getPropertyValue('app-region'), hole: getComputedStyle(document.getElementById('winctl')).getPropertyValue('-webkit-app-region') || getComputedStyle(document.getElementById('winctl')).getPropertyValue('app-region'),
    seen: ['wMin', 'wMax', 'wClose'].every(id => { const x = document.getElementById(id).getBoundingClientRect(); return document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2).closest('button')?.id === id; }) }); })()`;
const meet = (a, c) => a[0] < c[2] && c[0] < a[2] && a[1] < c[3] && c[1] < a[3];
async function buttons() {
  const media = async () => connect(await b.find('newtab/media.html', 40));
  await b.go(PAGE); await sleep(1500); await b.go('3zt://downloads'); const dp = await connect(await b.find('downloads.html')); await sleep(800); await dp.ev('tzt.mediaWindow(), 1'); dp.close();
  const normal = (await b.find('ui/toolbar.html')).id;
  const priv = await poll(async () => { await bar(`ui.send('tab', 'incognito'), 1`); await sleep(2500); return (await b.targets()).filter(t => t.url.includes('ui/toolbar.html')).length > 1; }, 9000, 100);
  ok('a normal, a private and the downloader window are open', priv && !!(await b.find('newtab/media.html', 20)));
  // the page's own start() with a downloader that says no: what was asked for is still there for "Retry"
  const page = await media(), src = await page.ev('start.toString()');
  const asked = await page.ev(`(async () => { const tzt = { mediaStart: async () => ({ id: 'early', error: 'ENOSPC' }) }, load = async () => {}; ${src}; await start('https://example.com/v', 'audio'); const k = meta.get('early'); meta.delete('early'); note = ''; noteBad = false; draw(); return k ? k.o.mode : 'forgotten'; })()`, true);
  ok('a download that fails at its start: "Retry" asks for the same again', asked === 'audio', String(asked)); page.close();
  const windows = [...(await b.targets()).filter(t => t.type === 'page' && t.url.includes('ui/toolbar.html')).map(t => [t.id === normal ? 'normal' : 'private', t]).sort(), ['downloader', await b.find('newtab/media.html')]];
  for (const lang of LANGS) for (const side of ['auto', 'left', 'right']) for (const y of [0, -4, 17, 54]) {
    await set('lang', lang); await set('winSide', side); await set('winY', y); await sleep(450);
    const want = side === 'auto' ? (lang === 'en' ? 'right' : 'left') : side;
    for (const [name, t] of windows) { const c = await connect(t);
      // (a window that is covered shows no pictures, and its opening movement, 3 px, stands still: measured where it comes to rest)
      if (name === 'downloader') await c.ev(`document.getAnimations().forEach(a => a.effect.getTiming().iterations !== Infinity && a.finish()), 1`);
      for (const wh of y ? SIZES.slice(0, 1) : SIZES) for (const s of y ? [1] : SCALES) {
        await size(c, wh, s); await sleep(y || s > 1 ? 40 : 330);
        const r = JSON.parse(await c.ev(RECTS)), at = `${name} ${lang} ${side} ${y} ${wh[0]}×${s}: ${JSON.stringify(r)}`;
        const outer = want === 'left' ? r.close[0] < r.max[0] && r.max[0] < r.min[0] && r.all[0] >= 0 && r.close[0] < 24 : r.close[2] > r.max[2] && r.max[2] > r.min[2] && r.all[2] <= r.w && r.w - r.close[2] < 24;
        check('the buttons are on the side of the language, or on the one chosen, with the close button outside', outer, at);
        check('they stay inside the bar, over nothing else in it', r.all[1] >= 0 && r.all[3] <= r.strip && r.seen && !r.row.some(x => meet(x, r.all)), at);
        check('the bar still moves the window, except under the buttons', r.drag === 'drag' && r.hole === 'no-drag', at);
      }
      await c.send('Emulation.clearDeviceMetricsOverride'); c.close(); }
  }
  tell(); await set('winY', 0); await set('winSide', 'auto'); await set('lang', 'ar');
  // the setting's own page: a slider, and what it does to the bar while it is held
  await b.go('3zt://settings'); const sp = await connect(await b.find('settings.html')); await poll(() => sp.ev(`!!document.querySelector('[data-range=winY]')`));
  const top = () => bar(`document.getElementById('winctl').getBoundingClientRect().top`), before = await top();
  await sp.ev(`(e => { e.focus(); for (const v of [5, 12, 20]) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } })(document.querySelector('[data-range=winY]')), 1`); await sleep(900);
  ok('the slider in the settings moves the buttons at once', Math.abs(await top() - before - 20) < 1, `${before} → ${await top()}`);
  await sp.ev(`document.querySelector('[data-set=winSide][data-v=right]').click(), 1`); await sleep(600);
  ok('the side in the settings moves them at once', await bar(`document.getElementById('winctl').dataset.side`) === 'right');
  await sp.ev(`document.querySelector('[data-set=winY]').click(), document.querySelector('[data-set=winSide][data-v=auto]').click(), 1`); await sleep(700); await shot(sp, 'looks-settings');
  // the note under the mouse says what cannot be read there: the names of the settings' groups only where the window has no room for them
  const over = async wide => { await size(sp, [wide, 600], 1); await sleep(300); const [x, y] = JSON.parse(await sp.ev(`(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]))(document.querySelector('[data-nav=perf]').getBoundingClientRect())`));
    await sp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 400, y: 580 }); await sp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(900); return sp.ev(`(document.querySelector('.tip') || {}).textContent || ''`); };
  const said = [await over(1100), await over(700)]; ok('a name that can be read has no note under the mouse, an icon has one', said[0] === '' && said[1].length > 3, JSON.stringify(said));
  // where it is the only name of a button, that has the name all the same (a screen reader)
  const tb = await b.toolbar(), named = () => tb.ev(`JSON.stringify([$('menuBtn').title, $('menuBtn').getAttribute('aria-label')])`), [mx, my] = JSON.parse(await tb.ev(`(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]))($('menuBtn').getBoundingClientRect())`)), to = async (x, y) => { await tb.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(150); return named(); };
  const names = [await to(mx, my), await to(mx - 300, my)]; ok('a button keeps its name while the mouse is on it', /^\["","[^"]+"\]$/.test(names[0]) && /^\["[^"]+",null\]$/.test(names[1]), names.join(' ')); tb.close();
  await sp.send('Emulation.clearDeviceMetricsOverride'); sp.close();
  ok('and back to where they were', await top() === before && await bar(`document.getElementById('winctl').dataset.side`) === 'left');
  // what they do, in the browser's window and the downloader's (this needs a real desktop: Windows)
  const real = async code => { const c = await media(); try { return await c.ev(code, true); } finally { c.close(); } };
  const own = async code => { const c = await connect((await b.targets()).find(t => t.id === windows[0][1].id)); try { return await c.ev(code, true); } finally { c.close(); } };   // (not `bar`: that is the window used last)
  if (WIN) for (const [name, ev] of [['the browser', own], ['the downloader', real]]) {
    const title = () => ev(`document.getElementById('wMax').title`), w = () => ev('outerWidth'), a = [await title(), await w()];
    await ev(`document.getElementById('wMax').click(), 1`); await sleep(1500); const m = [await title(), await w()];
    await ev(`document.getElementById('wMax').click(), 1`); await sleep(1500); const r = [await title(), await w()];
    ok(`${name}: maximize and restore`, a[0] === 'تكبير' && m[0] === 'استعادة' && m[1] > a[1] && r[0] === 'تكبير' && r[1] === a[1], JSON.stringify([a, m, r]));
    await ev(`document.getElementById('wMin').click(), 1`); await sleep(1500);
    ok(`${name}: minimize`, await ev('outerWidth') < 300 || await ev(`document.visibilityState`) === 'hidden', String(await ev('outerWidth + " " + document.visibilityState')));
    b.open(''); await sleep(2500);
  }
  await real(`document.getElementById('wClose').click(), 1`);
  ok('the downloader: close', await poll(async () => !(await b.targets()).some(t => t.url.includes('newtab/media.html')), 10000));
  const two = windows[1][1].id; await (async () => { const c = await connect((await b.targets()).find(t => t.id === two)); await c.ev(`document.getElementById('wClose').click(), 1`); c.close(); })();
  ok('a browser window: close', await poll(async () => !(await b.targets()).some(t => t.id === two), 10000));
  if (WIN) { b.open(''); await sleep(2500); }   // the one left may still be minimised: the other parts look at its pages
}

/* ---------- the clock and the date ---------- */
async function clock() {
  await newTab(); const c = await front('newtab.html'); await sleep(1500);
  const fonts = JSON.parse(await c.ev(`JSON.stringify(Object.keys(FONTS).filter(k => k !== 'sys'))`));
  // an uploaded font with measurements that make no sense: Tajawal's letters, raised, in a very tall line
  await c.ev(`(async () => { const f = ${JSON.stringify(process.env.LOOKS_FONT ? fs.readFileSync(process.env.LOOKS_FONT).toString('base64') : '')}; if (f) await put('font', new Blob([Uint8Array.from(atob(f), x => x.charCodeAt(0))])); })()`);
  /* the ink of one element, alone on a black page: [left, top, right, bottom] in the page's pixels */
  const ink = async (id, scale) => {
    await c.ev(`(s => { s.id = 'alone'; s.textContent = '*{transition:none!important}body{background:#000!important}body *{visibility:hidden!important}#${id}{visibility:visible!important;color:#fff!important;opacity:1!important;filter:none!important;text-shadow:none!important}'; document.head.append(s); })(document.createElement('style')), new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const r = await c.send('Page.captureScreenshot', { format: 'png' }), p = pixels(Buffer.from(r.result.data, 'base64')); await c.ev(`document.getElementById('alone').remove(), 1`);
    // (a pixel at the edge that is only half covered is half as bright: it counts as half a pixel)
    const rows = new Array(p.height).fill(0), cols = new Array(p.width).fill(0);
    for (let j = 0; j < p.height; j++) for (let i = 0; i < p.width; i++) { const v = p.at(i, j)[0]; if (v > rows[j]) rows[j] = v; if (v > cols[i]) cols[i] = v; }
    const edges = a => { const from = a.findIndex(v => v > 40), to = a.findLastIndex(v => v > 40); return [from + 1 - a[from] / 255, to + a[to] / 255]; }, [t, y] = edges(rows), [l, x] = edges(cols);
    return [l, t, x, y].map(v => v / scale);
  };
  // it does not become a minute later between two looks: narrow, wide and long times in turn
  const TIMES = [[10, 8], [23, 58], [11, 11], [4, 30], [0, 0]]; await c.ev(`{ const D = Date; window.at = Date.now(); Date = class extends D { constructor(...a) { a.length ? super(...a) : super(window.at); } }; } 1`);
  let k = 0;
  const look = async (o, wh, s, name) => {
    await size(c, wh, s);
    await c.ev(`window.at = +new Date(2026, 11, 22, ...${JSON.stringify(TIMES[(o.n || 0) % TIMES.length])}); Object.assign(S, ${JSON.stringify({ theme: 'black', src: 'off', ...o, n: undefined })}), apply(), tick(), 1`);
    // the fonts it asks for are here and used (a style sheet of Google Fonts first, then the font itself)
    await c.ev(`(async () => { await Promise.all([...document.querySelectorAll('link[href^=https]')].filter(l => !l.sheet).map(l => new Promise(r => { l.onload = l.onerror = r; setTimeout(r, 15000); })));
      const font = id => { const e = $(id), x = getComputedStyle(e); return [x.fontWeight + ' ' + x.fontSize + ' ' + x.fontFamily, e.textContent]; }, all = ['clock', 'date'],
        f = FONTS[S.clockFont], first = f.g ? f.css.split(',')[0].replace(/"/g, '') : (f.css || '').includes('Tajawal') && 'Tajawal', came = () => !first || [...document.fonts].some(x => x.status === 'loaded' && x.family.replace(/["']/g, '') === first);
      for (let calm = 0, i = 0; calm < 3 && i < 200; i++) { await Promise.all(all.map(id => document.fonts.load(...font(id)).catch(() => 0))); await new Promise(r => setTimeout(r, 50)); calm = document.fonts.status === 'loaded' && came() ? calm + 1 : 0; } })()`);
    const here = await c.ev(`(f => !f.g || [...document.fonts].some(x => x.status === 'loaded' && x.family.replace(/["']/g, '') === f.css.split(',')[0].replace(/"/g, '')))(FONTS['${o.clockFont}'])`);
    check('the font itself was there', here, o.clockFont);
    const a = await ink('clock', s), d = await ink('date', s), [w, h] = wh, x = o.shiftX || 0, em = +(await c.ev(`parseFloat(getComputedStyle($('clock')).fontSize)`)), q = JSON.parse(await c.ev(`(r => JSON.stringify([r.top, r.bottom]))($('q').getBoundingClientRect())`));
    const at = `${name} ${wh}×${s} ${o.lang} ${o.clock}/${o.dateSize}: clock ${a.map(v => v.toFixed(1))} date ${d.map(v => v.toFixed(1))} box ${q}`;
    within('the ink of the clock is in the middle', (a[0] + a[2]) / 2 - w / 2 - x, 1.5, at);
    within('the ink of the date is in the middle', (d[0] + d[2]) / 2 - w / 2 - x, 1.5, at);
    check('they do not touch', d[1] > a[3], at);
    within('the space between them is its part of the clock\'s size', d[1] - a[3] - em * .25, 2, `${at} (${(d[1] - a[3]).toFixed(1)} for ${(em * .25).toFixed(1)})`);
    within('so is the one above the search box', q[0] - d[3] - em * .19, 2, `${at} (${(q[0] - d[3]).toFixed(1)} for ${(em * .19).toFixed(1)})`);
    check('nothing is cut off by the window', a[0] > 1 && d[0] > 1 && a[2] < w - 1 && d[2] < w - 1 && a[1] > 0 && q[1] < h, at);
    within('the three together are in the middle, up and down', (a[1] + q[1]) / 2 - h / 2 - (o.shiftY || 0), 1.5, at);
    return { a, d, q };
  };
  for (const f of fonts) {
    if (f === 'mine' && !process.env.LOOKS_FONT) continue;
    for (const [i, [cs, ds]] of [[180, 24], [60, 14], [320, 60]].entries()) for (const lang of LANGS) {
      const n = k++; await look({ clockFont: f, dateFont: f, clock: cs, dateSize: ds, lang, n, h24: n % 4 > 1, shiftX: 0, shiftY: 0 }, SIZES[(i + n) % 3], SCALES[n % 3], f);
    }
  }
  tell();
  const one = { clockFont: 'def', dateFont: 'thmanyah', clock: 180, dateSize: 24, lang: 'ar', shiftX: 0, shiftY: 0 }, z = await look(one, SIZES[1], 1, 'offsets'), m = await look({ ...one, shiftX: 37, shiftY: -41 }, SIZES[1], 1, 'offsets');
  ok('the two offsets move all three by exactly that much', [[0, 37], [1, -41], [2, 37], [3, -41]].every(([i, by]) => Math.abs(m.a[i] - z.a[i] - by) < 1.1 && Math.abs(m.d[i] - z.d[i] - by) < 1.1) && m.q[0] - z.q[0] === -41, JSON.stringify([z, m]));
  await look(one, SIZES[1], 1, 'default'); await shot(c, 'looks-clock'); tell();
  // with a part switched off, what is left is in the middle, and does not move when the next minute comes
  const mid = {}, moves = []; for (const [name, off] of Object.entries({ 'no clock': { clockOn: false }, 'no search box': { searchOn: false }, 'the clock alone': { searchOn: false, dateOn: false }, 'no date': { dateOn: false }, 'the date alone': { clockOn: false, searchOn: false } })) {
    await size(c, SIZES[1], 1); await c.ev(`Object.assign(S, ${JSON.stringify({ ...one, clockOn: true, dateOn: true, searchOn: true, ...off })}), apply(), 1`); await sleep(150); const on = { clockOn: true, dateOn: true, searchOn: true, ...off };
    const box = async id => (id === 'search' ? JSON.parse(await c.ev(`(r => JSON.stringify([r.left, r.top, r.right, r.bottom]))($('q').getBoundingClientRect())`)) : ink(id, 1)), ids = [on.clockOn && 'clock', on.dateOn && 'date', on.searchOn && 'search'].filter(Boolean);
    mid[name] = (((await box(ids[0]))[1] + (await box(ids.at(-1)))[3]) / 2 - SIZES[1][1] / 2).toFixed(1);
    const by = await c.ev(`(() => { const at = () => ['clock', 'date', 'q'].map(id => $(id).getBoundingClientRect().top), a = at(); place(); return Math.max(...at().map((y, i) => Math.abs(y - a[i]))); })()`); if (by > .01) moves.push(`${name}: ${by}`); }
  ok('and stays where it is', !moves.length, moves.join());
  ok('with a part switched off, the rest is in the middle', Object.values(mid).every(v => Math.abs(v) <= 1.5), JSON.stringify(mid)); await c.ev(`Object.assign(S, { clockOn: true, dateOn: true, searchOn: true }), apply(), 1`);
  await c.ev(`S.shiftY = 25, save(), $('gear').click(), 1`); ok('the vertical offset has its slider', await c.ev(`$('shiftY').type === 'range' && !$('panel').hidden`)); await shot(c, 'looks-panel');
  // a button of the panel: at rest, under the mouse, pressed
  const [x, y] = JSON.parse(await c.ev(`(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]))($('themes').children[2].getBoundingClientRect())`)), colour = () => c.ev(`getComputedStyle($('themes').children[2]).backgroundColor`), mouse = async (type, more = {}) => { await c.send('Input.dispatchMouseEvent', { type, x, y, ...more }); await sleep(120); return colour(); };
  const states = [await colour(), await mouse('mouseMoved'), await mouse('mousePressed', { button: 'left', clickCount: 1 })]; ok('a button shows that the mouse is on it, and that it is pressed', new Set(states).size === 3, states.join(' '));
  await c.ev(`localStorage.removeItem('ntp'), 1`); c.close();
}

/* ---------- the AI button's list ---------- */
async function ai() {
  const page = async () => { await newTab(); const c = await front('newtab.html'); await c.send('Page.bringToFront'); await poll(() => c.ev(`typeof showAiMenu === 'function'`)); await sleep(700);
    // where it goes is only written down; the page stays
    await c.send('Page.enable'); await c.send('Fetch.enable', { patterns: [{ urlPattern: 'https://*', resourceType: 'Document', requestStage: 'Request' }] }); c.went = [];
    c.on(m => { if (m.method === 'Fetch.requestPaused') { c.went.push(m.params.request.url); c.send('Fetch.failRequest', { requestId: m.params.requestId, errorReason: 'Aborted' }); } }); return c; };
  const KEYS = { ArrowDown: 40, ArrowUp: 38, Enter: 13, Escape: 27 }, press = async (c, key) => { for (const type of ['keyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: KEYS[key], ...(key === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) }); await sleep(120); };
  const click = async (c, sel) => { const [x, y] = JSON.parse(await c.ev(`(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]))(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect())`)); for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(150); };
  let c = await page(); const st = () => c.ev(`JSON.stringify([!$('aiMenu').hidden, S.aiDest, $('ai').textContent, document.activeElement.id || document.activeElement.textContent.trim().slice(0, 20)])`).then(JSON.parse);
  ok('the button says where it goes; the old option is gone from the panel', (await st())[2] === '✦ Gemini' && !(await c.ev(`!!document.getElementById('aiDest')`)));
  await click(c, '#aiMore'); let s = await st(); ok('the arrow opens the list on the one in use', s[0] && /Gemini/.test(s[3]) && await c.ev(`[...$('aiMenu').children].map(b => b.lastChild.textContent).join()`) === 'ChatGPT,Gemini,Google AI,Grok', String(s));
  await shot(c, 'looks-ai-ar');
  await press(c, 'ArrowUp'); await press(c, 'Enter'); s = await st(); ok('the arrow keys and Enter choose', !s[0] && s[1] === 'chatgpt' && s[2] === '✦ ChatGPT', String(s));
  await press(c, 'ArrowDown'); ok('the arrow keys open it', (await st())[0]); await press(c, 'Escape'); s = await st(); ok('Escape closes it', !s[0] && s[3] === 'aiMore', String(s));
  await click(c, '#aiMore'); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 30, y: 300, button: 'left', clickCount: 1 }); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 30, y: 300, button: 'left', clickCount: 1 }); await sleep(150);
  ok('a click elsewhere closes it', !(await st())[0]);
  for (const lang of LANGS) { await c.ev(`$('lang').value = '${lang}', $('lang').onchange({ target: $('lang') }), 1`); await sleep(500); await click(c, '#aiMore');
    const r = JSON.parse(await c.ev(`(f => JSON.stringify([f('aiMenu'), f('search'), f('aiBox'), f('q'), innerHeight, $('q').placeholder]))(id => { const r = $(id).getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; })`)), side = lang === 'ar' ? 0 : 1;
    ok(`${lang}: the button and its list are at the end of the box`, Math.abs(r[0][side] - r[1][side]) < 2 && Math.abs(r[2][side] - r[1][side]) < 12, JSON.stringify(r));
    // (under the box; over it only where the window ends too soon)
    const [[, , top, end], [, , over, under], , , room] = r; ok('  and all of the list is in the window', top >= 0 && end <= room && (room - under >= end - top + 16 ? top >= under : end <= over), `${top} to ${end}, the box ${over} to ${under}, the window ${room}`);
    if (lang === 'en') await shot(c, 'looks-ai-en'); await press(c, 'Escape'); }
  const text = 'كم عمر الشمس? a&b', q = encodeURIComponent(text), WANT = { chatgpt: ['https://chatgpt.com/', 'https://chatgpt.com/?q=' + q], gemini: ['https://gemini.google.com/app', 'https://gemini.google.com/app'], google: ['https://www.google.com/ai', 'https://www.google.com/search?udm=50&q=' + q], grok: ['https://grok.com/', 'https://grok.com/?q=' + q] };
  for (const [dest, [empty, full]] of Object.entries(WANT)) {
    await c.ev(`S.aiDest = '${dest}', save(), apply(), 1`); c.went.length = 0;
    await c.ev(`$('q').value = '', 1`); await click(c, '#ai'); await sleep(400); await c.ev(`$('q').value = ${JSON.stringify(text)}, 1`); await click(c, '#ai'); await sleep(500);
    await c.ev(`setAI(true), 1`); await sleep(200); await press(c, 'Escape'); await press(c, 'Enter'); await sleep(500); await c.ev(`setAI(false), 1`);
    ok(`${dest}: the addresses without and with text, by the button and by Enter`, JSON.stringify(c.went) === JSON.stringify([empty, full, full]), JSON.stringify(c.went));
    if (dest === 'gemini') { const note = await poll(() => bar(`noteWin && noteWin.document.body.textContent`), 2000, 20), type = 'keyDown'; await c.ev(`$('q').value = '', $('q').focus(), 1`); await c.send('Input.dispatchKeyEvent', { type, key: 'v', code: 'KeyV', modifiers: 2, windowsVirtualKeyCode: 86, commands: ['paste'] }); await sleep(300);
      ok('Gemini takes no text in its address: it is copied, and a note says so', /Ctrl\+V/.test(note) && await c.ev(`$('q').value`) === text, `${note} / ${await c.ev(`$('q').value`)}`); }
  }
  await c.ev(`S.aiDest = 'google', save(), 1`); c.close(); await b.quit(); b = start(); await b.firstPage(); await sleep(4000);   // (closed as a person closes it)
  c = await page(); ok('the choice is still there after a restart', (await st())[2] === '✦ Google AI', String(await st())); c.close();
}

/* ---------- the downloader's page: this source's own, with a browser behind it that answers what the test says (F) ---------- */
const STAND = `<script>window.F = { jobs: [], info: {}, asked: [], on: {} }; window.tzt = new Proxy({}, { get: (o, k) => k === 'mediaList' ? async () => ({ jobs: structuredClone(F.jobs), tools: {}, folder: '' }) : k === 'mediaInfo' ? async u => F.info[u] || { error: 'no-info' }
  : k === 'getLang' ? async () => 'ar' : k === 'mediaTake' ? async () => null : /^on/.test(k) ? f => { F.on[k] = f; } : async (...a) => { F.asked.push(k + ' ' + JSON.stringify(a)); return { id: 'new' }; } });</script>`;
function ownPage(q, r) {
  const f = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', path.normalize(q.url.split(/[?#]/)[0])), type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' }[path.extname(f)];
  if (!type || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.setHeader('Content-Type', type + (type.startsWith('text') ? '; charset=utf-8' : '')); r.end(type === 'text/html' ? fs.readFileSync(f, 'utf8').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, STAND) : fs.readFileSync(f));
}
async function downloader() {
  await b.go(PAGE + 'src/newtab/media.html'); const c = await connect(await b.find(u => u.startsWith(PAGE + 'src/'), 40)); await poll(() => c.ev(`typeof speak === 'function' && !!F.on.onLang`), 15000); await size(c, [620, 820], 1);
  const V = 'https://www.youtube.com/watch?v=x', S = 'https://soundcloud.com/a/b', P = 'https://www.tiktok.com/@a/photo/7333434838539111712', now = `[mode, !document.getElementById('cut').hidden].join()`;
  await c.ev(`F.info = { '${V}': { title: 'a film', duration: 60, heights: [720], infoId: 'i' }, '${S}': { title: 'a song', duration: 60, sound: true, infoId: 's' } }, 1`);
  const link = async u => { await c.ev(`F.on.onMediaUrl('${u}'), 1`); await sleep(200); return c.ev(now); }, seen = [];
  for (const u of [V, P, V, S, V]) seen.push(await link(u)); ok('photos and sound switch the kind of download by themselves, and the next video switches it back', seen.join(' ') === 'video,true images,false video,true audio,true video,true', seen.join(' '));
  await c.ev(`document.getElementById('m-audio').click(), 1`); const mine = []; for (const u of [P, S, V]) mine.push(await link(u)); ok('... to the kind you chose yourself', mine.join(' ') === 'images,false audio,true audio,true', mine.join(' '));
  const times = await c.ev(`[59.94, 59.97, 3599.96, 0, 65.25].map(fmt).join()`); ok('a time never says 60 seconds', times === '0:59.9,1:00.0,1:00:00.0,0:00.0,1:05.3', times);
  // a long film started first, then three short ones, and a post whose photos wait to be picked: a new list comes several times a second while something runs
  const press = async (sel, held) => { const [x, y] = JSON.parse(await c.ev(`(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]))(document.querySelector('${sel}').getBoundingClientRect())`)); for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) { await c.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); if (type === 'mousePressed') await sleep(held); } };
  await c.ev(`F.jobs = ['s3', 's2', 's1', 'film', 'post'].map(id => ({ id, kind: id === 'post' ? 'images' : 'video', url: 'https://x.test/' + id, title: id, stage: '', state: id === 'film' ? 'running' : 'done', pct: id === 'film' ? 1 : 100, items: id === 'post' ? Array.from({ length: 60 }, (_, i) => ({ i, name: i + '.jpg', type: 'image', file: '/none/' + i + '.jpg' })) : undefined })),
    window.tick = setInterval(() => { F.jobs.find(j => j.id === 'film').pct += 0.5; F.on.onMedia(); }, 60), 1`); await sleep(300);
  const names = () => c.ev(`[...document.querySelectorAll('.job .nm')].map(x => x.textContent).join()`), shown = await names(); ok('what still runs, or has photos to pick from, stays in the list however many came after it', shown === 's3,s2,s1,film,post', shown);
  await c.ev(`window.all = F.jobs, F.jobs = F.jobs.filter(j => !/^s/.test(j.id)), 1`); await sleep(200);
  const film = `document.querySelector('[data-j=film]')`, bar1 = await c.ev(`${film}.querySelector('.st').textContent + getComputedStyle(${film}.querySelector('.pb i')).getPropertyValue('--p')`); await c.ev(`F.asked.length = 0, ${film}.scrollIntoView(), 1`); for (let i = 0; i < 12; i++) { await press('[data-m=cancel]', 100); await sleep(30); }
  const got = await c.ev(`F.asked.filter(x => /mediaCancel/.test(x)).length`), bar2 = await c.ev(`${film}.querySelector('.st').textContent + getComputedStyle(${film}.querySelector('.pb i')).getPropertyValue('--p')`); ok('while something downloads every press on its button arrives, and its row goes on', got === 12 && bar1 !== bar2, `${got} of 12, ${bar1} → ${bar2}`);
  await c.ev(`document.querySelector('.gal').scrollIntoView(), document.querySelector('.gal').scrollTop = 300, 1`); await sleep(300); const picked = () => c.ev(`[document.querySelector('.gal').scrollTop, document.querySelectorAll('.tile.on').length, document.querySelector('.galbar .pri').textContent.replace(/\\D/g, '')].join()`), p1 = await picked();
  const at = await c.ev(`(g => [...document.querySelectorAll('.tile')].find(t => t.getBoundingClientRect().top > g.top + 5).dataset.i)(document.querySelector('.gal').getBoundingClientRect())`); await press(`.tile[data-i="${at}"]`, 60); await sleep(200); const p2 = await picked();
  await press('[data-m=none]', 60); const p3 = await picked(); ok('the photos of a post stay where you scrolled them, also when you pick one', p1 === '300,60,60' && p2 === '300,59,59' && p3 === '300,0,0', [p1, p2, p3].join(' | '));
  await c.ev(`clearInterval(tick), F.jobs = all, F.on.onMedia(), 1`); await sleep(200); await c.ev(`F.jobs = all.filter(j => j.id !== 's2'), F.on.onMedia(), 1`); await sleep(200); const left = await names(); await c.ev(`F.jobs = [{ ...F.jobs[0], id: 'new', title: 'new' }, ...F.jobs], F.on.onMedia(), 1`); await sleep(200); const more = await names(); await c.ev(`F.jobs = [], F.on.onMedia(), 1`); await sleep(200);
  ok('rows come and go in their order', left === 's3,s1,film,post' && more === 'new,s3,s1,film,post' && await names() === '' && await c.ev(`getComputedStyle(document.getElementById('mjobs')).display`) === 'none', [left, more].join(' | '));
  // what is said when it fails: the right reason, and all of it can be read
  const TOLD = { 'ERROR: [youtube] x: Requested format is not available. Use --list-formats for a list of available formats': /Update download tools/, 'ERROR: [TikTok] 7404040404040404040: Unable to extract webpage video data': /^Could not download this/,
    'ERROR: [generic] x: Unable to download webpage: HTTP Error 404: Not Found (caused by <HTTPError 404: Not Found>)': /removed/, 'ERROR: [youtube] x: Video unavailable. This video has been removed by the uploader': /removed/, "ENOSPC: no space left on device, copyfile 'C:\\a.mp4' -> 'D:\\a.mp4.part'": /room on the disk/,
    'ERROR: unable to write data: [Errno 28] No space left on device': /room on the disk/, "ENOENT: no such file or directory, mkdir 'E:\\private video films'": /save folder/, 'ERROR: [youtube] x: Private video. Sign in if you have been granted access to this video': /signed in/ };
  await c.ev(`F.on.onLang('en'), 1`); const wrong = []; for (const [e, want] of Object.entries(TOLD)) { const said = await c.ev(`explain(${JSON.stringify(e)})`); if (!want.test(said)) wrong.push(`${e.slice(0, 60)}: ${said}`); }
  ok('an error is explained by its own reason', !wrong.length, wrong.join(' | '));
  await c.ev(`F.on.onMediaUrl('https://www.tiktok.com/foryou'), 1`); await sleep(200); const feed = await c.ev(`[document.getElementById('perrT').textContent, document.getElementById('perrD').hidden].join()`); ok('the front page of TikTok: what to do is said at once', /^This is TikTok's feed.*,true$/.test(feed), feed);
  const cutOff = []; for (const lang of LANGS) { await c.ev(`F.on.onLang('${lang}'), F.jobs = ["Sign in to confirm you're not a bot", 'Private video', 'Requested format', 'x'].map((error, i) => ({ id: 'e' + i, kind: 'video', url: 'https://x.test/', title: 'film', state: 'error', error, pct: 0 })), F.on.onMedia(), 1`); await sleep(300);
    cutOff.push(...JSON.parse(await c.ev(`JSON.stringify([...document.querySelectorAll('.job .st')].filter(e => e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight + 1).map(e => e.textContent))`))); await shot(c, 'looks-downloader-' + lang); }
  ok('all of it can be read in the row', !cutOff.length, cutOff.join(' | '));
  c.close();
  // the "Paste" button, in the window itself
  await b.go('3zt://downloads'); const dp = await connect(await b.find('downloads.html', 40)); await sleep(800); await dp.ev('tzt.mediaWindow(), 1'); dp.close();
  const w = await connect(await b.find(u => u.startsWith('file:') && u.includes('newtab/media.html'), 40)); await poll(() => w.ev(`typeof preview === 'function'`), 15000); await w.send('Page.bringToFront'); await sleep(500);
  await w.ev(`navigator.clipboard.writeText('not-a-link ' + 7 * 6)`, true); const [x, y] = JSON.parse(await w.ev(`(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]))(document.getElementById('mpaste').getBoundingClientRect())`));
  for (const type of ['mousePressed', 'mouseReleased']) await w.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); const box = await poll(() => w.ev(`document.getElementById('murl').value`), 5000, 100); ok('"Paste" puts in what was copied', box === 'not-a-link 42', String(box)); await w.ev('window.close(), 1'); w.close();
}

for (const [name, run] of Object.entries({ buttons, clock, ai, downloader })) if (ONLY.includes(name)) await run();
await b.stop(); srv.close();
process.exit(report('looks'));
