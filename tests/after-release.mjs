// After a release: older copies really get it (Windows, GitHub Actions only).
//   node tests/after-release.mjs <older setup.exe> <published version>
// Nothing is redirected: the older release looks at GitHub itself, checks the real signature and installs what it finds.
import fs from 'node:fs';
import { sleep, poll } from './lib/browser.mjs';
import { ok, report, results } from './lib/report.mjs';
import { PROFILE, updateFile, version, appLog, setup, start, ev, opened, close, stopAll, main, pending } from './lib/installed.mjs';

const [oldSetup, V] = process.argv.slice(2);
try {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  setup(oldSetup);
  const name = `${version()} to ${V}`;
  // it looks 3 s after it starts, then every few hours: opened again until GitHub shows it the new release
  let pend = null;
  for (let i = 0; i < 8 && !pend; i++) {
    if (i) await close();
    start(9351, { TZT_UPDATE_DELAY: '3000', ZEUS_UPDATE_DELAY: '3000' });
    const up = !!await opened(9351, 90000); if (!i) ok(`${name}: the older release opens`, up);
    pend = await pending(V, 60000);
  }
  ok(`${name}: found on GitHub, signature accepted`, !!pend, pend ? pend.kind || 'full setup' : appLog());
  await sleep(2000); await close();
  await poll(() => !fs.existsSync(updateFile('installing.lock')) && version() === V, 180000);
  ok(`${name}: installed`, version() === V, version());
  await sleep(3000); if (!main()) start(9352);
  const note = await poll(() => ev(9352, 'ui/toolbar.html', 'typeof updateInfo !== "undefined" && updateInfo ? updateInfo.to : ""'), 90000, 300);
  ok(`${name}: opens and shows the "updated" note`, note === V, String(note));
} catch (e) { ok('no crash in the test', false, e && e.stack || e); }
await stopAll();
process.exit(report('after the release', results.every(r => r.pass) ? '' : appLog(25)));
