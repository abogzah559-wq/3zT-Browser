// What codeberg.org answers for gallery-dl's files (for one run)
const at = 'https://codeberg.org/', files = ['api/v1/repos/mikf/gallery-dl/releases/latest', 'mikf/gallery-dl/releases/download/v1.32.23/SHA256SUMS', 'mikf/gallery-dl/releases/download/v1.32.23/gallery-dl.exe'];
const names = { none: {}, build: { 'User-Agent': '3zt-download-build' }, browser: { 'User-Agent': '3zT' } };
for (let turn = 0; turn < 2; turn++) for (const f of files) for (const [n, headers] of Object.entries(names)) {
  const t = Date.now(); let s;
  try { const r = await fetch(at + f, { headers, signal: AbortSignal.timeout(45000) }), b = Buffer.from(await r.arrayBuffer()); s = `HTTP ${r.status}, ${b.length} bytes, ${r.headers.get('content-type')}, ${r.headers.get('server') || r.headers.get('via')}, ${r.redirected ? new URL(r.url).pathname.slice(0, 40) : 'no redirect'}${b.length < 2000 || !r.ok ? ' | ' + b.toString().replace(/\s+/g, ' ').slice(0, 220) : ''}`; } catch (e) { s = `${e.name}: ${e.message} ${e.cause ? e.cause.code || e.cause.message : ''}`; }
  console.log(`${new Date().toISOString().slice(11, 19)} ${f.split('/').pop().padEnd(14)} ${n.padEnd(8)} ${String(Date.now() - t).padStart(6)} ms  ${s}`);
  await new Promise(r => setTimeout(r, 3000));
}
