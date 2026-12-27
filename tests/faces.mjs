// Pictures of every interface of 3zT, in Arabic and English, and what can be judged about them by a program: no text cut
// off, nothing outside its window, no two buttons over each other, buttons large enough to press, text that can be read.
//   node tests/faces.mjs <3zT.exe | electron> [app folder]      FACES_ONLY menu,settings   FACES_LANGS ar,en
//     FACES_TOOLS   a folder with axe-core in it (npm install --no-save axe-core@4.14.1); without it the contrast of text is not judged
//     FACES_SHOTS 1 pictures only, of an older version too
import fs from 'node:fs';
import path from 'node:path';
import { sleep, OUT } from './lib/browser.mjs';
import { FACES, SITE, open, at, done } from './lib/faces.mjs';
import { JUDGE, PRESSED, STILL, UNSEEN } from './lib/judge.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, app] = process.argv.slice(2), ONLY = (process.env.FACES_ONLY || '').split(',').filter(Boolean), LANGS = (process.env.FACES_LANGS || 'ar,en').split(',');
const SIZES = [[560, 400], [800, 600], [1366, 768], [1920, 1080]], SCALES = [1, 1.25, 1.5], SHOTS = process.env.FACES_SHOTS === '1';
const AXE = process.env.FACES_TOOLS ? fs.readFileSync(path.join(process.env.FACES_TOOLS, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8') : '';
/* every button of a page held down with the mouse on it, all at once */
async function pressed(c, behind) {
  for (const d of ['DOM', 'CSS']) await c.send(d + '.enable');
  // (what a page draws anew in between, like the rows of the task manager, are other buttons: then all of it once more)
  const all = `document.querySelectorAll('button,select')`; let s, l, same = false;
  for (let i = 0; i < 10 && !same; i++) {
    await c.val(`window.these = new Set(${all}), (${STILL})()`);
    const { root } = (await c.send('DOM.getDocument', { depth: 0 })).result, ids = (await c.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'button,select' })).result.nodeIds, hold = forcedPseudoClasses => Promise.all(ids.map(nodeId => c.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses })));
    await hold(['hover']); await sleep(350); s = await c.val(`(${STILL})()`); await hold(['hover', 'active']); await sleep(350); l = await c.val(`(${PRESSED})(${JSON.stringify(behind)})`);
    same = await c.val(`[...${all}].every(e => these.has(e))`); await hold([]); if (!same) await sleep(400);   // (they go back to how they were)
  }
  for (const d of ['CSS', 'DOM']) await c.send(d + '.disable'); if (!same) return ['its buttons never stay as they are for one look'];
  return Array.isArray(l) && Array.isArray(s) ? [...l, ...s] : null;
}
const unseen = async c => { await c.send('Emulation.setFocusEmulationEnabled', { enabled: true }); const l = await c.val(`(${UNSEEN})()`); await c.send('Emulation.setFocusEmulationEnabled', { enabled: false }); return Array.isArray(l) ? l : ['no answer about the keyboard']; };
const dir = path.join(OUT, 'faces'); fs.mkdirSync(dir, { recursive: true });
for (const lang of LANGS) {
  const b = await open(exe, app, { lang, dir: process.env.TZT_PROFILE }); let n = 0;
  for (const [name, show, where, hide, how = {}] of FACES) {
    n++; if (ONLY.length && !ONLY.some(o => name.includes(o))) continue;
    try {
      await show(b); const c = await at(b, where);
      if (!c) { ok(`${lang}: ${name}`, false, 'it did not open'); continue; }
      if (where.startsWith('toolbar')) await c.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 70, g: 74, b: 84, a: 1 } });
      const r = await c.send('Page.captureScreenshot', { format: 'png' });
      if (r.result) fs.writeFileSync(path.join(dir, `${String(n).padStart(3, '0')} ${name.replace(/[<>:"/\\|?*]+/g, '')} ${lang}.png`), Buffer.from(r.result.data, 'base64'));
      if (where.startsWith('toolbar')) await c.send('Emulation.setDefaultBackgroundColorOverride', {});
      // the same at every size of the window and every scale of the display; each fault once, with where it was seen first
      const faults = new Map(); if (AXE && !SHOTS) await c.ev(AXE + ';1');
      if (!SHOTS) for (const [width, height] of SIZES) for (const deviceScaleFactor of width < 800 ? [1] : SCALES) {   // (the smallest a window can be, and three usual ones)
        await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false }); await sleep(150); if (how.again) await how.again(c); await sleep(250);
        // (contrast does not depend on the size: once is enough)
        const l = await c.val(`(${JUDGE})(${JSON.stringify({ axe: deviceScaleFactor === 1 && width === 1366, behind: where.startsWith('toolbar') ? '#0b0b0f' : '', skip: how.skip })})`);
        for (const f of Array.isArray(l) ? l : [`the judge failed: ${JSON.stringify(l)}`]) { const k = f.replace(/\d+/g, ''); if (!faults.has(k)) faults.set(k, `${f} (${width}x${height} @${deviceScaleFactor})`); }
      }
      if (!SHOTS) for (const f of [].concat(await pressed(c, where.startsWith('toolbar') ? '#0b0b0f' : '#fff') || 'no answer about pressed buttons', await unseen(c))) faults.set(f, f);
      ok(`${lang}: ${name}`, !!r.result && !faults.size, r.error ? r.error.message : [...faults.values()].slice(0, 12).join(' | ')); await c.send('Emulation.clearDeviceMetricsOverride'); c.close();
    } catch (e) { ok(`${lang}: ${name}`, false, String(e.message).slice(0, 200)); }
    if (hide) await hide(b).catch(() => {}); await sleep(200);
  }
  // the judge itself: a page with one of each fault, and beside each the same thing done right
  if (!SHOTS && AXE && lang === LANGS.at(-1)) {
    await b.go(SITE + '/faults', false); await sleep(1500); const c = await at(b, SITE + '/faults'); await c.ev(AXE + ';1'); await c.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false }); await sleep(300);
    const l = await c.val(`(${JUDGE})({ axe: true })`); ok('the judge finds one fault of each kind, and no more', Array.isArray(l) && [...new Set(l.map(f => f.split(' ')[0]))].sort().join() === 'aside,covered,cut,edge,nameless,out,over,pale,small,theirs' && l.every(f => /wrong|the page is/.test(f)), JSON.stringify(l));
    const h = await pressed(c, '#111'); ok('and the one button that cannot be read while it is held down, and the one that stays as it is under the mouse', h.length === 2 && h[0].includes('wrong-held') && h[1].includes('wrong-still'), JSON.stringify(h));
    const u = await unseen(c); ok('and the one the keyboard comes to unseen', u.length === 1 && u[0].includes('wrong-unseen'), JSON.stringify(u)); c.close();
  }
  await b.quit();
}
done(); process.exit(report('faces'));
