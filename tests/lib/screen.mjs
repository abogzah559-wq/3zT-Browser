// Pictures of the whole screen and what changed on them, and the real mouse (screen.py).
import fs from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import { pixels } from './png.mjs';

export const system = (...a) => execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['tests/lib/screen.py', ...a.map(String)], { encoding: 'utf8' }).trim();
/* a pull, while the test goes on looking */
export const pull = (...a) => new Promise((done, fail) => execFile(process.platform === 'win32' ? 'python' : 'python3', ['tests/lib/screen.py', 'pull', ...a.map(String)], e => (e ? fail(e) : done())));
export const picture = file => { system('shot', file); return pixels(fs.readFileSync(file)); };

export const light = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
export const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
/* the part of the screen that changed, in a place: what opened (single dots, like the place to type that blinks, are not it) */
export function opened(a, b, { l = 0, t = 0, r = a.width, b: e = a.height } = {}) {
  const xs = new Int32Array(a.width), ys = new Int32Array(a.height);
  for (let y = Math.max(0, t); y < Math.min(e, a.height); y++) for (let x = Math.max(0, l); x < Math.min(r, a.width); x++) if (far(a.at(x, y), b.at(x, y)) > 6) { xs[x]++; ys[y]++; }
  const most = 12, L = xs.findIndex(n => n > most), R = xs.findLastIndex(n => n > most), T = ys.findIndex(n => n > most), B = ys.findLastIndex(n => n > most);
  return L < 0 || T < 0 ? null : { l: L, t: T, r: R, b: B, w: R - L + 1, h: B - T + 1 };
}
