import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const exe = path.resolve(process.argv[2]), P = path.resolve('prof-small'), OUT = path.resolve('out.txt'), extra = JSON.parse(process.env.E2E_ARGS || '[]');
const go = (name, env) => { fs.rmSync(OUT, { force: true }); const r = spawnSync(exe, [...extra, path.resolve('tests/small')], { env: { ...process.env, P, OUT, ...env }, timeout: 60000 }); console.log(`== ${name}\n${fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : 'none ' + r.status + String(r.stderr).slice(-300)}`); };
go('new profile, default', { DO: 'd' }); for (let i = 0; i < 2; i++) { go('again, default', { DO: 'd', KEEP: 1 }); go('again, the other', { DO: 'b', KEEP: 1 }); go('again, the other with a window', { DO: 'bw', KEEP: 1 }); }
go('new, the other', { DO: 'b' });
for (const OFF of ['WinUseBrowserSpellChecker', 'WinDelaySpellcheckServiceInit', 'WinUseBrowserSpellChecker,WinDelaySpellcheckServiceInit']) { go('new, default, without ' + OFF, { DO: 'd', OFF }); for (let i = 0; i < 2; i++) go('again, the other, without ' + OFF, { DO: 'bw', KEEP: 1, OFF }); go('new, the other, without ' + OFF, { DO: 'bw', OFF }); }
