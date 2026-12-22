// The pixels of a PNG picture (8 bits, RGB or RGBA, as the DevTools protocol makes them): { width, height, at(x, y) -> [r,g,b] }
import zlib from 'node:zlib';
/* how light a colour is, 0 to 1 */
export const lum = c => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
export function pixels(buf) {
  let width, height, step; const data = [];
  for (let i = 8; i < buf.length;) {
    const n = buf.readUInt32BE(i), type = buf.toString('latin1', i + 4, i + 8), d = buf.subarray(i + 8, i + 8 + n); i += 12 + n;
    if (type === 'IHDR') { width = d.readUInt32BE(0); height = d.readUInt32BE(4); step = d[9] === 6 ? 4 : 3; if (d[8] !== 8 || ![2, 6].includes(d[9]) || d[12]) throw new Error('another kind of PNG'); }
    if (type === 'IDAT') data.push(d);
  }
  const raw = zlib.inflateSync(Buffer.concat(data)), row = width * step, out = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) for (let x = 0, f = raw[y * (row + 1)]; x < row; x++) {
    const o = y * row + x, a = x >= step ? out[o - step] : 0, b = y ? out[o - row] : 0, c = y && x >= step ? out[o - row - step] : 0, p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    out[o] = raw[y * (row + 1) + 1 + x] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
  }
  return { width, height, at: (x, y) => { const o = Math.min(height - 1, Math.max(0, Math.round(y))) * row + Math.min(width - 1, Math.max(0, Math.round(x))) * step; return [out[o], out[o + 1], out[o + 2]]; } };
}
