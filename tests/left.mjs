// For one run: extrules.mjs again and again, with the network log of the browser and what 3zT says about each web socket
import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { sidesOf } from './lib/sides.mjs';
const WIN = process.platform === 'win32', sides = sidesOf(WIN ? ['.', 'base'] : ['.', '.']), it = sides[process.env.OLD ? 1 : 0].probe.exe, app = sides[process.env.OLD ? 1 : 0].dir, end = Date.now() + (+process.env.MIN || 25) * 60000; let n = 0, bad = 0, other = 0;
while (Date.now() < end) {
  const r = spawnSync(process.execPath, ['tests/extrules.mjs', it, app, ...(WIN ? ['base'] : [])], { encoding: 'utf8', timeout: 240000 }), out = (r.stdout || '') + (r.stderr || ''), l = out.split('\n').find(x => /own blocker decides/.test(x)) || 'none'; n++;
  if (n === 1) console.log('RESULT the first: ' + l.slice(0, 260) + ' ; ' + out.trim().split('\n').at(-1));
  if (!/- yes,yes/.test(l)) { bad++; console.log(`RESULT BAD ${new Date().toISOString().slice(11, 23)} run ${n}: ${l.slice(0, 400)}`); for (const x of out.split('\n').filter(x => /^(WHY|SAID|OURS) /.test(x))) console.log('RESULT ' + x); if (l === 'none') console.log('RESULT ' + out.slice(-900)); }
  else { const f = out.split('\n').filter(x => /^FAIL/.test(x)); if (f.length && !process.env.OLD) { other++; console.log('RESULT OTHER ' + f.join(' ; ').slice(0, 600)); } }
}
console.log(`RESULT total ${process.env.OLD ? 'before' : 'now'}: ${bad} of ${n} runs without the socket, ${other} with something else`); process.exit(0);
