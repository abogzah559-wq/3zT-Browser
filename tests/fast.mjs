// fast.mjs <port> <cycles>: tabs opened and closed again and again; what grows in the main process
import path from 'node:path'; import fs from 'node:fs';
import { sleep, launch } from './lib/browser.mjs'; import { makeProfile } from './lib/profiles.mjs'; import { startSite } from './lib/site.mjs'; import { sidesOf } from './lib/sides.mjs'; import { parts } from './lib/growth.mjs';
const port = +process.argv[2], N = +process.argv[3] || 60, KIND = process.env.PROFILE || 'heavy', site = await startSite(), [side] = sidesOf(['.']), dir = process.env.TZT_PROFILE + '/fast' + port;
await makeProfile(KIND, { dir, active: site.url + '/p0', settings: { dlAsk: false } });
const br = launch({ ...side.plain, port, profile: dir }), bar = await br.toolbar(); await sleep(15000);
const ids = async () => JSON.parse(await bar.ev('JSON.stringify(S.tabs.map(t => t.id))') || '[]'), start = await ids(), seen = [];
const look = async n => { await sleep(26000); const r = await parts(port), o = Object.values(r.out).sort((a, b) => Object.keys(b.all).length - Object.keys(a.all).length)[0]; seen.push({ n, kb: Math.round(o.totals.private_footprint_bytes), all: o.all }); console.log('GROWTH 3zT ' + KIND + (process.env.NOEXT || ''), n, Math.round(o.totals.private_footprint_bytes / 1024) + ' MB', 'malloc', Math.round((o.all['malloc/allocated_objects'] || 0) / 1024 * 10) / 10, 'v8', Math.round(o.all.v8 / 1024 * 10) / 10, 'sqlite', o.all.sqlite); fs.writeFileSync(`tests/out/fast-${KIND}${process.env.NOEXT || ''}.json`, JSON.stringify(seen)); };
await look(0);
for (let c = 1; c <= N; c++) { for (let i = 0; i < 10; i++) { await bar.ev(`ui.send('tab','go',${JSON.stringify({ text: `${site.url}/${i % 5 === 4 ? 'news' : 'p' + i}?${c}-${i}`, newTab: true })}),1`); await sleep(350); } await sleep(1200); for (const x of (await ids()).filter(x => !start.includes(x))) await bar.ev(`ui.send('tab','close',${x}),1`); await sleep(300); if (c % 10 === 0) await look(c * 10); }
const a = seen[1].all, b = seen.at(-1).all, mb = k => (k / 1024).toFixed(2);
console.log(Object.keys(b).map(k => [k, b[k] - (a[k] || 0)]).filter(x => Math.abs(x[1]) > 60).sort((x, y) => y[1] - x[1]).slice(0, 40).map(([k, d]) => `${mb(d)} MB  ${mb(a[k] || 0)} -> ${mb(b[k])}  ${k}`).join('\n'));
bar.close(); process.exitCode = 0; br.kill?.(); await br.stop?.(); process.exit(0);
