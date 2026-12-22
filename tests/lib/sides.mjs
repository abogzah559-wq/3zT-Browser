// The two versions a measurement compares, and the turns they take.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LIB = path.dirname(fileURLToPath(import.meta.url)), first = (...a) => a.find(f => fs.existsSync(f));

/* each side: `plain` (3zT as built, or from source), `probe` (from source, with counters around it) and `blank`
   (Electron alone), ready for launch(). A folder is a copy of the source with Electron in electron-bin/. */
export const sidesOf = folders => folders.map((f, i) => {
  const dir = path.resolve(f), electron = first(path.join(dir, 'electron-bin/electron.exe'), path.join(dir, 'node_modules/electron/dist/electron'));
  const built = first(path.join(dir, 'dist/3zT/3zT.exe')), args = process.platform === 'linux' ? ['--no-sandbox'] : [];
  return {
    name: i ? 'before' : 'now', dir,
    plain: built ? { exe: built, args } : { exe: electron, app: dir, args },
    probe: { exe: electron, app: [path.join(LIB, 'probe'), dir], args, env: { TZT_PROBE: 9601, TZT_PROBE_PAGES: '1' } },
    blank: { exe: electron, app: path.join(LIB, 'blank'), args }
  };
});
/* a b, b a, a b … */
export const turns = (sides, n) => Array.from({ length: n }, (_, i) => (i % 2 ? [...sides].reverse() : sides)).flat();
/* ask the counters (tests/lib/probe/main.js) */
export const probe = async (q, ms = 60000) => (await fetch(`http://127.0.0.1:9601/?do=${q}`, { signal: AbortSignal.timeout(ms) })).json();
