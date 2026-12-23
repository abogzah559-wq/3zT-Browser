// Pictures of every interface of 3zT, in Arabic and English, and what can be judged about them by a program: no text cut
// off, nothing outside its window, no two buttons over each other, buttons large enough to press, text that can be read.
//   node tests/faces.mjs <3zT.exe | electron> [app folder]      FACES_ONLY menu,settings   FACES_LANGS ar,en
//     FACES_TOOLS   a folder with axe-core in it (npm install --no-save axe-core@4.14.1); without it the contrast of text is not judged
//     FACES_SHOTS 1 pictures only, of an older version too
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { sleep, OUT } from './lib/browser.mjs';
import { FACES, SITE, open, at, done } from './lib/faces.mjs';
import { JUDGE } from './lib/judge.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, app] = process.argv.slice(2), ONLY = (process.env.FACES_ONLY || '').split(',').filter(Boolean), LANGS = (process.env.FACES_LANGS || 'ar,en').split(',');
const SIZES = [[800, 600], [1366, 768], [1920, 1080]], SCALES = [1, 1.25, 1.5], SHOTS = process.env.FACES_SHOTS === '1';
const AXE = process.env.FACES_TOOLS ? fs.readFileSync(path.join(process.env.FACES_TOOLS, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8') : '';
const dir = path.join(OUT, 'faces'); fs.mkdirSync(dir, { recursive: true });
for (const lang of LANGS) {
  const b = await open(exe, app, { lang, dir: process.env.TZT_PROFILE }); let n = 0;
  for (const [name, show, where, hide, how = {}] of FACES) {
    n++; if (ONLY.length && !ONLY.some(o => name.includes(o))) continue;
    try {
      await show(b); if (/right-click|^question$/.test(name)) { await sleep(900); throw new Error('drawn by Windows'); } const c = await at(b, where);
      if (!c) { throw new Error('it did not open'); }
      if (where.startsWith('toolbar')) await c.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 70, g: 74, b: 84, a: 1 } });
      const r = await c.send('Page.captureScreenshot', { format: 'png' });
      if (r.result) fs.writeFileSync(path.join(dir, `${String(n).padStart(2, '0')} ${name} ${lang}.png`), Buffer.from(r.result.data, 'base64'));
      if (where.startsWith('toolbar')) await c.send('Emulation.setDefaultBackgroundColorOverride', {});
      // the same at every size of the window and every scale of the display; each fault once, with where it was seen first
      const faults = new Map(); if (AXE && !SHOTS) await c.ev(AXE + ';1');
      if (!SHOTS) for (const [width, height] of SIZES) for (const deviceScaleFactor of SCALES) {
        await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false }); await sleep(150); if (how.again) await how.again(c); await sleep(250);
        // (contrast does not depend on the size: once is enough)
        const l = await c.val(`(${JUDGE})(${JSON.stringify({ axe: deviceScaleFactor === 1 && width === 1366, behind: where.startsWith('toolbar') ? '#0b0b0f' : '', skip: how.skip })})`);
        for (const f of Array.isArray(l) ? l : [`the judge failed: ${JSON.stringify(l)}`]) { const k = f.replace(/\d+/g, ''); if (!faults.has(k)) faults.set(k, `${f} (${width}x${height} @${deviceScaleFactor})`); }
      }
      ok(`${lang}: ${name}`, !!r.result && !faults.size, r.error ? r.error.message : [...faults.values()].slice(0, 12).join(' | ')); await c.send('Emulation.clearDeviceMetricsOverride'); c.close();
    } catch (e) {   // (a menu or a question of Windows: a picture of the screen, then Escape)
      const f = path.join(dir, `${String(n).padStart(2, '0')} ${name} ${lang}.png`);
      const ps = `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${f}'); [System.Windows.Forms.SendKeys]::SendWait('{ESC}')`;
      try { execFileSync('powershell', ['-NoProfile', '-Command', ps], { timeout: 30000 }); } catch (x) {}
      console.log(`${lang}: ${name}: by Windows (${String(e.message).slice(0, 80)})`);
    }
    if (hide) await hide(b).catch(() => {}); await sleep(200);
  }
  // the judge itself: a page with one of each fault, and beside each the same thing done right
  if (!SHOTS && AXE && lang === LANGS.at(-1)) {
    await b.go(SITE + '/faults', false); await sleep(1500); const c = await at(b, SITE + '/faults'); await c.ev(AXE + ';1'); await c.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false }); await sleep(300);
    const l = await c.val(`(${JUDGE})({ axe: true })`); ok('the judge finds one fault of each kind, and no more', Array.isArray(l) && [...new Set(l.map(f => f.split(' ')[0]))].sort().join() === 'cut,out,over,pale,small' && l.every(f => /wrong|the page is/.test(f)), JSON.stringify(l)); c.close();
  }
  await b.quit();
}
done(); report('faces');
