// For one run: two tests again and again
import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const E = process.platform === 'win32' ? 'electron-bin/electron.exe' : 'node_modules/electron/dist/electron', sum = {};
for (let n = 0; n < (+process.env.N || 8); n++) for (const [name, args, env] of [['newtab', ['tests/newtab.mjs', E, '.'], {}], ['windows', ['tests/windows.mjs', '.'], { ONLY: 'tabs' }]]) {
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, ...env, TZT_PROFILE: path.join(os.tmpdir(), `p-${name}-${n}`), GITHUB_ACTIONS: '' }, timeout: 400000 }), bad = (r.stdout || '').split('\n').filter(l => /^FAIL/.test(l));
  (sum[name] ||= []).push(bad.length); console.log(`${name} ${n}: ${(/\d+\/\d+ passed/.exec(r.stdout) || ['did not end'])[0]}`); for (const l of bad) console.log('  ' + l.slice(0, 700));
}
console.log(`RESULT ${JSON.stringify(sum)}`);
