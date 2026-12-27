// For one run: the first link of an unknown program and the history page after it, with a new profile and a new start every time (the first of each run: a fresh machine)
import http from 'node:http'; import { execFileSync } from 'node:child_process'; import { launch, sleep, poll, connect, freshProfile } from './lib/browser.mjs'; import { sidesOf } from './lib/sides.mjs';
const WIN = process.platform === 'win32', side = sidesOf(WIN ? ['.', 'base'] : ['.', '.']).find(s => s.name === (process.env.OLD ? 'before' : 'now')), end = Date.now() + (+process.env.MIN || 12) * 60000, all = [];
const srv = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html; charset=utf-8'); r.end(`<title>${q.url}</title><a id="prog" style="position:fixed;left:300px;top:300px" href="tztnothing:hello">a program</a>`); }); await new Promise(d => srv.listen(8127, '127.0.0.1', d));
const SITE = 'http://127.0.0.1:8127';
for (let n = 0; Date.now() < end; n++) {
  freshProfile({ 'settings.json': { lang: 'en' } }); const b = launch({ ...side.plain, port: 9453 + n % 7 }); await b.firstPage(); await sleep(4000); const tb = await b.toolbar(), url = () => tb.ev('S.url');
  await b.go(SITE + '/p', false); await poll(async () => (await url() || '').startsWith(SITE), 15000, 50); await sleep(600);
  const c = await connect(await b.find(SITE)), mouse = async (c, x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  const middle = async sel => JSON.parse(await tb.ev(`(e => JSON.stringify(e && (r => [r.x + r.width / 2, r.y + r.height / 2])(e.getBoundingClientRect())))(document.querySelector('${sel}'))`) || 'null');
  await mouse(c, 320, 308); const asked = await poll(() => middle('.ask .main'), 5000, 50); await sleep(400); if (asked) { await mouse(tb, ...await middle('.ask input')); await sleep(300); await mouse(tb, ...await middle('.ask .main')); } await sleep(1500); c.close();
  // from here on: how long the browser's own process, the bar and the page take to answer
  const t = Date.now(), at = () => Date.now() - t; let on = true, slow = 0; const beat = (async () => { while (on) { const s = Date.now(); await tb.ev('1').catch(() => {}); slow = Math.max(slow, Date.now() - s); await sleep(25); } })();
  await b.go('3zt://history', false); const said = at(); await poll(async () => /history/.test(await url() || ''), 30000, 20); const named = at();
  let h = null; await poll(async () => { const x = (await b.targets()).find(t => t.type === 'page' && t.url.includes('history.html')); if (x) h = await connect(x).catch(() => null); return !!h; }, 30000, 20); const there = at();
  const works = await poll(() => h.ev(`document.querySelectorAll('#list .it').length > 0 && !!document.getElementById('clear').onclick`), 30000, 20), rows = at(); on = false; await beat;
  const nav = JSON.parse(await h.ev(`(e => JSON.stringify([e.responseStart, e.responseEnd, e.domInteractive, e.loadEventEnd].map(Math.round)))(performance.getEntriesByType('navigation')[0])`) || '[]'); h.close(); all.push(rows);
  console.log(`RESULT ${new Date().toISOString().slice(11, 23)} ${n}: asked ${!!asked}; the call back ${said}, the address ${named}, the page ${there}, its rows ${rows} ms (${works}); in the page ${nav}; the bar's longest answer ${slow}`);
  tb.close(); await b.stop(); if (WIN) try { execFileSync('taskkill', ['/IM', 'OpenWith.exe', '/F'], { stdio: 'ignore' }); } catch (e) {}
}
const s = [...all].sort((x, y) => x - y), q = f => s[Math.min(s.length - 1, Math.floor(f * s.length))]; console.log(`RESULT all ${all.length}: first ${all[0]}, median ${q(.5)}, 90 % ${q(.9)}, longest ${s.slice(-4)}; over 1500 ms ${all.filter(x => x > 1500).length}`); srv.close(); process.exit(0);
