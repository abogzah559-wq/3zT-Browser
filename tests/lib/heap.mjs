// What JavaScript holds, from a heap snapshot (v8.writeHeapSnapshot, HeapProfiler.takeHeapSnapshot).
import fs from 'node:fs';

/* { total, by: name -> { count, size, own size of its objects; at: some of their places }, held(at): the way to it from the root } */
export function summary(file) {
  const h = JSON.parse(fs.readFileSync(file, 'utf8')), { nodes, edges, strings } = h, f = h.snapshot.meta, N = f.node_fields.length, E = f.edge_fields.length;
  const at = k => f.node_fields.indexOf(k), [T, NAME, SIZE, EDGES] = ['type', 'name', 'self_size', 'edge_count'].map(at), types = f.node_types[0], et = f.edge_types[0], by = new Map(); let total = 0;
  const n = nodes.length / N, first = new Uint32Array(n + 1); for (let i = 0, e = 0; i < n; i++) { first[i] = e; e += nodes[i * N + EDGES]; first[i + 1] = e; }
  const label = i => { const t = types[nodes[i * N + T]], s = strings[nodes[i * N + NAME]]; return t === 'object' || t === 'closure' || t === 'native' ? `${t} ${s.slice(0, 60)}` : t === 'string' || t === 'concatenated string' || t === 'sliced string' ? 'string' : t === 'code' ? `code ${s.slice(0, 40)}` : t; };
  for (let i = 0; i < n; i++) { const k = label(i), s = nodes[i * N + SIZE]; total += s; const x = by.get(k) || { count: 0, size: 0, at: [] }; x.count++; x.size += s; if (x.at.length < 400 && s) x.at.push(i); by.set(k, x); }
  // the shortest way from the root (weak references do not hold)
  const from = new Int32Array(n).fill(-1), via = new Int32Array(n).fill(-1), q = [0]; from[0] = 0;
  for (let j = 0; j < q.length; j++) { const i = q[j]; for (let e = first[i]; e < first[i + 1]; e++) { if (et[edges[e * E]] === 'weak') continue; const to = edges[e * E + 2] / N; if (from[to] < 0) { from[to] = i; via[to] = e; q.push(to); } } }
  const held = i => { const way = []; for (let k = 0; i > 0 && from[i] >= 0 && k < 7; k++) { const e = via[i], t = et[edges[e * E]], v = edges[e * E + 1]; way.push(t === 'element' || t === 'hidden' ? `[${v}]` : strings[v]); i = from[i]; way.push(strings[nodes[i * N + NAME]].slice(0, 40)); } return way.join(' in '); };
  return { total, by, held };
}
/* what there is more of in b than in a, the largest first */
export function grown(a, b) {
  const out = []; for (const [name, y] of b.by) { const x = a.by.get(name) || { count: 0, size: 0 }; if (y.size - x.size > 2048) out.push({ name, count: y.count - x.count, size: y.size - x.size, held: b.held(y.at.at(-1) ?? 0) }); }
  return out.sort((x, y) => y.size - x.size).slice(0, 60);
}
