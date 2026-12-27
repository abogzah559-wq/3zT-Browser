// For one run: the five websites of resources.mjs one after the other, exactly in the order of L5 (MID says which version comes in the middle),
// and everything that is asked of stackoverflow.com, from the browser's own network log
import path from 'node:path'; import fs from 'node:fs'; import { launch, sleep, freshProfile, profileDir, cpuBetween, connect, OUT } from './lib/browser.mjs'; import { sidesOf } from './lib/sides.mjs';
const chrome = path.join(process.env.ProgramFiles || '', 'Google/Chrome/Application/chrome.exe'), of = Object.fromEntries([...sidesOf(['.', 'base']), { name: 'chrome', plain: { exe: chrome, other: true } }].map(s => [s.name, s])); fs.mkdirSync(OUT, { recursive: true });
const MID = process.env.MID || 'before', order = [MID === 'before' ? 'now' : 'before', MID, ...(fs.existsSync(chrome) ? ['chrome'] : [])], end = Date.now() + (+process.env.MIN || 45) * 60000, got = {}, line = [];
const SITES = ['https://en.wikipedia.org/wiki/Web_browser', 'https://github.com/electron/electron', 'https://stackoverflow.com/questions', 'https://www.bbc.com/news', 'https://developer.mozilla.org/en-US/'];
/* the requests to one host: [time in ms, address, status] */
function asked(file, host) {
  const text = fs.readFileSync(file, 'utf8'), head = /^\{"constants":.*$/m.exec(text), types = JSON.parse(head[0].replace(/,\s*$/, '') + '}').constants.logEventTypes, name = Object.fromEntries(Object.entries(types).map(([k, v]) => [v, k])), by = new Map(), all = [];
  for (const l of text.split('\n')) {
    if (!l.startsWith('{"') || l.startsWith('{"constants"')) continue; let e; try { e = JSON.parse(l.replace(/,\s*$|\]\}?\s*$|\],.*$/g, '')); } catch (x) { continue; }
    const k = name[e.type], p = e.params || {}, id = e.source && e.source.id;
    if (k === 'URL_REQUEST_START_JOB' && p.url && new URL(p.url).hostname === host) { const r = { t: +e.time, url: new URL(p.url).pathname + (new URL(p.url).search ? '?' : ''), kind: p.initiator || 'browser', status: 0 }; by.set(id, r); all.push(r); }
    else if (k === 'HTTP_TRANSACTION_READ_RESPONSE_HEADERS' && by.has(id) && p.headers) by.get(id).status = +(/ (\d{3})/.exec(Array.isArray(p.headers) ? p.headers[0] : p.headers) || [])[1] || 0;
  }
  return all;
}
for (let n = 0; Date.now() < end; n++) for (const name of n % 2 ? [...order].reverse() : order) {
  const s = of[name], log = path.join(OUT, `net-${name}.json`); fs.rmSync(log, { force: true });
  if (s.plain.other) profileDir(); else freshProfile({ 'settings.json': { restoreTabs: false, dlAsk: false, memorySaverMin: 0 } });
  const br = launch({ ...s.plain, port: 9444, args: [`--log-net-log=${log}`] }), first = await br.firstPage(), bar = s.plain.other ? null : await br.toolbar(); await sleep(4000);
  const cdp = async (m, p) => { const c = await connect(await (await fetch('http://127.0.0.1:9444/json/version')).json()); await c.send(m, p); c.close(); };
  const go = async (u, tab) => { if (bar) return bar.ev(`ui.send('tab', 'go', { text: '${u}', newTab: ${tab} }), 1`); if (tab) return cdp('Target.createTarget', { url: u }); const c = await connect(first); await c.send('Page.navigate', { url: u }); c.close(); };
  await go(SITES[0], false); await sleep(6000); for (const u of SITES.slice(1)) { await go(u, true); await sleep(1500); } await sleep(13000);
  const a = br.usage(), t = Date.now(); await sleep(8000); const cpu = Math.round(1000 * cpuBetween(a, br.usage()) / (Date.now() - t)) / 10; if (bar) bar.close(); await br.stop(); await sleep(500);
  let l = []; try { l = asked(log, 'stackoverflow.com'); } catch (e) { console.log('no network log: ' + e.message); }
  const logo = l.filter(r => /SE-logo75/.test(r.url)), rest = l.filter(r => !/SE-logo75/.test(r.url)), kind = logo.length > 50 ? 'flood' : rest.some(r => /challenge|cdn-cgi/.test(r.url)) && !rest.some(r => r.url.startsWith('/questions') && r.status === 200) ? 'check' : 'quiet';
  (got[name] ||= []).push({ cpu, kind, rest: rest.length }); line.push(`${name}:${kind}`);
  console.log(`RESULT ${new Date().toISOString().slice(11, 19)} ${name} ${cpu} % ${kind}: logo ${logo.length} (first ${logo.slice(0, 4).map(r => r.status + ' at ' + (r.t - (l[0] || {}).t) + ' ms').join(', ')}); others ${rest.length}: ${rest.slice(0, 14).map(r => `${r.status || '-'} ${r.url.slice(0, 44)}${r.kind === 'browser' ? ' (browser)' : ''}`).join(' | ')}`.slice(0, 1100));
}
console.log('RESULT order: ' + line.join(' '));
for (const k in got) console.log(`RESULT ${k}: ${got[k].filter(x => x.kind === 'flood').length} of ${got[k].length} flood, ${got[k].filter(x => x.kind === 'check').length} check; busy ${got[k].filter(x => x.cpu > 8).length}; other requests ${got[k].map(x => x.rest).sort((x, y) => x - y)}`); process.exit(0);
