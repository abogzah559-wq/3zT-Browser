// what the main process holds, by the part of Chromium that holds it (a diagnosis, not a test)
import { connect } from './browser.mjs';
export async function parts(port) {
  const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(), c = await connect(v), ev = [];
  const got = d => { if (d.method === 'Tracing.dataCollected') ev.push(...d.params.value); if (d.method === 'Tracing.tracingComplete') done(); }; let done; const end = new Promise(y => { done = y; });
  c.listeners ? c.listeners.add(got) : c.on(got);
  await c.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordAsMuchAsPossible', includedCategories: ['disabled-by-default-memory-infra'], excludedCategories: ['*'], memoryDumpConfig: { triggers: [] } } });
  const r = await c.send('Tracing.requestMemoryDump', { deterministic: false, levelOfDetail: 'detailed' });
  await c.send('Tracing.end'); await Promise.race([end, new Promise(y => setTimeout(y, 60000))]); c.close();
  const names = {}; for (const e of ev) if (e.name === 'process_name') names[e.pid] = e.args.name;
  const out = {};
  for (const e of ev) if (e.ph === 'v' && /^(Browser|electron|3zT)?$/i.test(names[e.pid] || '') && e.args.dumps) {
    const d = e.args.dumps, a = d.allocators || {}; const o = out[e.pid] ||= { totals: {}, all: {} };
    if (d.process_totals) o.totals = Object.fromEntries(Object.entries(d.process_totals).map(([k, x]) => [k, typeof x === 'string' ? Math.round(parseInt(x, 16) / 1024) : x]));
    for (const [k, x] of Object.entries(a)) { if (k.split('/').length > 5 || k.startsWith('global/')) continue; const s = x.attrs && (x.attrs.size || x.attrs.effective_size); if (s) o.all[k] = Math.round(parseInt(s.value, 16) / 1024); }
  }
  return { ok: r.success, names, out };
}
if (process.argv[2] === 'try') { const r = await parts(process.argv[3]); console.log(r.ok, JSON.stringify(r.names)); for (const [p, o] of Object.entries(r.out)) { console.log(p, JSON.stringify(o.totals)); console.log(Object.entries(o.all).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k, v]) => `${v} ${k}`).join('\n')); } process.exit(0); }
