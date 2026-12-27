// What Chromium itself says it keeps in memory (its memory-infra report), process by process: { pid: { name, size: { malloc: MB, … } } }
import { connect, sleep } from './browser.mjs';

const MB = v => Math.round(v / 104857.6) / 10;
export async function keeps(port = 9444) {
  const c = await connect(await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()), events = []; let end; const done = new Promise(r => { end = r; });
  c.on(m => { if (m.method === 'Tracing.dataCollected') events.push(...m.params.value); if (m.method === 'Tracing.tracingComplete') end(); });
  await c.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['disabled-by-default-memory-infra'], excludedCategories: ['*'], memoryDumpConfig: {} } });
  await c.send('Tracing.requestMemoryDump', { levelOfDetail: 'detailed' }, 60000); await c.send('Tracing.end'); await Promise.race([done, sleep(30000)]); c.close();
  const out = {}, size = a => (a && a.attrs && a.attrs.size && parseInt(a.attrs.size.value, 16)) || 0;
  for (const e of events) if (e.name === 'process_name') (out[e.pid] ||= { size: {} }).name = e.args.name;
  for (const e of events) {
    const all = e.ph === 'v' && e.args.dumps && e.args.dumps.allocators; if (!all) continue; const p = (out[e.pid] ||= { size: {} });
    // (what has a size of its own, down to the third step of its name)
    for (const [k, a] of Object.entries(all)) { const n = k.split('/'), s = size(a); if (s < 104857 || n[0] === 'global' || /^(shared_memory|tracing)$/.test(n[0])) continue; if (n.length <= 3) p.size[k] = MB(s); }
  }
  return out;
}
