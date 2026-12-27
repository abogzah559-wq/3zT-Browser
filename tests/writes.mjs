import fs from 'node:fs'; import path from 'node:path'; import { sleep, launch } from './lib/browser.mjs';
const [exe, app] = process.argv.slice(2), dir = process.env.PROF, f = path.join(dir, 'Preferences'); let was = '', wrote = [];
const t0 = Date.now(), look = () => { try { const x = fs.statSync(f), s = x.ino + ' ' + x.mtimeMs; if (s !== was) { was = s; wrote.push((Date.now() - t0) + ' ms  ' + fs.readFileSync(f, 'utf8').replace(/[a-p]{32}/g, 'ID')); } } catch (e) {} };
look(); setInterval(look, 4);
const b = launch({ exe, app, port: 9457, log: 'w.log', args: [...JSON.parse(process.env.E2E_ARGS || '[]'), '--no-proxy-server'], profile: dir });
await sleep(+process.env.MS || 16000); wrote.push((Date.now() - t0) + ' quit'); await b.quit(); await sleep(300); console.log(wrote.map((x, i) => x + (x.split('ms  ')[1] === (wrote[i - 1] || '').split('ms  ')[1] ? '' : '')).join('\n')); process.exit(0);
