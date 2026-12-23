// Pictures of every interface of 3zT, in Arabic and English, and what can be judged about them by a program: no text cut
// off, nothing outside its window, no two buttons over each other, buttons large enough to press, text that can be read.
//   node tests/faces.mjs <3zT.exe | electron> [app folder]      FACES_ONLY menu,settings   FACES_LANGS ar,en   FACES_SHOTS 1: pictures only
import fs from 'node:fs';
import path from 'node:path';
import { sleep, OUT } from './lib/browser.mjs';
import { FACES, open, at, done } from './lib/faces.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, app] = process.argv.slice(2), ONLY = (process.env.FACES_ONLY || '').split(',').filter(Boolean), LANGS = (process.env.FACES_LANGS || 'ar,en').split(',');
const dir = path.join(OUT, 'faces'); fs.mkdirSync(dir, { recursive: true });
for (const lang of LANGS) {
  const b = await open(exe, app, { lang, dir: process.env.TZT_PROFILE }); let n = 0;
  for (const [name, show, where, hide] of FACES) {
    n++; if (ONLY.length && !ONLY.some(o => name.includes(o))) continue;
    try {
      await show(b); const c = await at(b, where);
      if (!c) { ok(`${lang}: ${name}`, false, 'it did not open'); continue; }
      if (where.startsWith('toolbar')) await c.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 70, g: 74, b: 84, a: 1 } });
      const r = await c.send('Page.captureScreenshot', { format: 'png' });
      if (r.result) fs.writeFileSync(path.join(dir, `${String(n).padStart(2, '0')} ${name} ${lang}.png`), Buffer.from(r.result.data, 'base64'));
      ok(`${lang}: ${name}`, !!r.result, r.error && r.error.message);
      if (where.startsWith('toolbar')) await c.send('Emulation.setDefaultBackgroundColorOverride', {}); c.close();
    } catch (e) { ok(`${lang}: ${name}`, false, String(e.message).slice(0, 200)); }
    if (hide) await hide(b).catch(() => {}); await sleep(200);
  }
  await b.quit();
}
done(); report('faces');
