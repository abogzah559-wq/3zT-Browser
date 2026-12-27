// For one run: one website of resources.mjs again and again, in both versions and in Chrome, and what it asks of the network
import path from 'node:path'; import fs from 'node:fs'; import { launch, sleep, connect, freshProfile, profileDir, cpuBetween } from './lib/browser.mjs'; import { sidesOf } from './lib/sides.mjs';
const chrome = path.join(process.env.ProgramFiles || '', 'Google/Chrome/Application/chrome.exe'), sides = [...sidesOf(['.', 'base']), { name: 'chrome', plain: { exe: chrome, other: true } }].filter(s => s.name !== 'chrome' || fs.existsSync(chrome)), end = Date.now() + (+process.env.MIN || 13) * 60000, got = {};
const URL1 = 'https://stackoverflow.com/questions';
for (let n = 0; Date.now() < end; n++) for (const s of n % 2 ? [...sides].reverse() : sides) {
  if (s.plain.other) profileDir(); else freshProfile({ 'settings.json': { restoreTabs: false, dlAsk: false, memorySaverMin: 0 } });
  const br = launch({ ...s.plain, port: 9444 }), first = await br.firstPage(); await sleep(4000);
  if (s.plain.other) { const c = await connect(first); await c.send('Page.navigate', { url: URL1 }); c.close(); } else { const bar = await br.toolbar(); await bar.ev(`ui.send('tab', 'go', { text: '${URL1}' }), 1`); bar.close(); }
  await sleep(15000); const t = await br.find('stackoverflow.com', 10); if (!t) { console.log(`RESULT ${s.name}: no page`); await br.stop(); continue; }
  const a = br.usage(), from = Date.now(); await sleep(8000); const cpu = Math.round(1000 * cpuBetween(a, br.usage()) / (Date.now() - from)) / 10, c = await connect(t), asks = {}, urls = new Map(); let bytes = 0, all = 0, bad = {};
  c.on(m => { const p = m.params; if (m.method === 'Network.requestWillBeSent') { all++; const u = new URL(p.request.url), k = `${p.request.method} ${u.host}${u.pathname.slice(0, 60)} (${p.type}, by ${(p.initiator || {}).type} ${String((((p.initiator || {}).stack || {}).callFrames || [{}])[0]?.url || '').slice(0, 80)})`; urls.set(p.requestId, k); asks[k] = (asks[k] || 0) + 1; } if (m.method === 'Network.dataReceived') bytes += p.encodedDataLength || p.dataLength || 0; if (m.method === 'Network.loadingFailed') { const k = `${p.errorText} ${p.blockedReason || ''}`; bad[k] = (bad[k] || 0) + 1; } if (m.method === 'Network.responseReceived') { const k = 'status ' + p.response.status; bad[k] = (bad[k] || 0) + 1; } });
  await c.send('Network.enable'); await sleep(8000); const said = await c.ev(`document.title + ' | ' + (document.body || {}).innerText.replace(/\\s+/g, ' ').slice(0, 120)`); c.close(); (got[s.name] ||= []).push(cpu);
  console.log(`RESULT ${new Date().toISOString().slice(11, 19)} ${s.name} ${cpu} %: ${all} requests, ${Math.round(bytes / 1024)} KB in 8 s; ${JSON.stringify(bad)}; ${said}`); if (all > 20) for (const [k, v] of Object.entries(asks).sort((x, y) => y[1] - x[1]).slice(0, 5)) console.log(`RESULT      ${v} x ${k}`);
  await br.stop();
}
for (const k in got) console.log(`RESULT ${k}: ${got[k].filter(x => x > 8).length} of ${got[k].length} high; ${got[k].sort((x, y) => x - y)}`); process.exit(0);
