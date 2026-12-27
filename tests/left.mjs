// For one run: the setup's question "3zT is open", and an OK pressed at once or when the question can be read
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
import { OUT, sleep, poll } from './lib/browser.mjs'; import { TEMP, start, opened, setup, stopAll } from './lib/installed.mjs';
const copy = TEMP + '/3zT-Browser-Setup.exe', end = Date.now() + 14 * 60000, got = {}; fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(copy, Buffer.from(await (await fetch('https://github.com/abogzah559-wq/3zT-Browser/releases/latest/download/3zT-Browser-Setup.exe')).arrayBuffer()));
setup(copy); start(9340); if (!await opened(9340)) throw new Error('the browser did not open');
const press = name => JSON.parse(execFileSync('python', [fileURLToPath(new URL('lib/press.py', import.meta.url)), '3zt-browser-setup', name]).toString());
const text = () => press('?').seen.some(w => w.parts.some(p => /3zT is open/.test(p)));
for (let n = 0; Date.now() < end; n++) {
  const how = ['at once', 'when it can be read'][n % 2], log = `${OUT}/hand-${n}.log`, said = () => { try { return fs.readFileSync(log, 'utf8'); } catch (e) { return ''; } }, asked = () => said().split('3zT is still running').length - 1;
  const hand = spawn(copy, ['/SP-', '/LANG=en', '/LOG=' + log], { stdio: 'ignore' }); await poll(() => press('Next').pressed, 20000, 300); await poll(() => press('Install').pressed, 20000, 300);
  await poll(() => asked(), 20000, 10); const t = Date.now(); let read = 0; if (how !== 'at once') { await poll(text, 10000, 50); read = Date.now() - t; }
  const p = press('OK'), after = Date.now() - t; await poll(() => asked() === 2, 15000, 100); const good = asked() === 2;
  // (lost: is it the press alone? The same press once more)
  let second = ''; if (!good) { press('OK'); await poll(() => asked() === 2, 15000, 100); second = asked() === 2 ? 'the next one arrived' : 'the next one was lost too'; }
  (got[how] ||= []).push(good); console.log(`RESULT ${n} ${how}: ${good ? 'arrived' : 'LOST'} ${after} ms after the question's line${read ? `, readable after ${read} ms` : ''}; ${JSON.stringify(p.seen).slice(0, 260)} ${second}`);
  try { execFileSync('taskkill', ['/T', '/F', '/PID', String(hand.pid)], { stdio: 'ignore' }); } catch (e) {} await sleep(700);
}
for (const k in got) console.log(`RESULT ${k}: ${got[k].filter(x => !x).length} of ${got[k].length} lost`); await stopAll(); process.exit(0);
