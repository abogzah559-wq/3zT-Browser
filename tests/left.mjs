// For one run: one test again and again, and what the page saw of the press
import { spawnSync } from 'node:child_process'; import os from 'node:os'; import path from 'node:path';
const sum = [], where = process.env.OLD ? 'base' : '.';
for (let n = 0; n < (+process.env.N || 20); n++) {
  const r = spawnSync(process.execPath, ['tests/windows.mjs', where], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, ONLY: 'tabs', TZT_PROFILE: path.join(os.tmpdir(), `p-${n}`), GITHUB_ACTIONS: '' }, timeout: 200000 }), out = (r.stdout || '').split('\n');
  const line = out.find(l => /closed right away/.test(l)) || 'NOTHING ' + String(r.stderr).slice(-200); sum.push(/^PASS/.test(line) ? 0 : 1); console.log(`${n} ${line.slice(0, 5)} ${(out.find(l => /^SEEN/.test(l)) || '').slice(0, 400)}`);
}
console.log(`RESULT ${where} ${sum.join('')}`);
