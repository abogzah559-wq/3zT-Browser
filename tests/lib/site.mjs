// A small website on this computer for measurements: the same pages every time, no network needed.
//   /p0 … /p9    ten ordinary pages (text, pictures, a table, a long list, a form, cards, script-built content…)
//   /news        a news-like page: 60 pictures, 6 scripts, 10 frames on other hosts, requests an ad blocker stops
//   /tab/N /link small pages; every page reports when it is ready (?away=100: the answer takes 100 ms, as from a real website)
//   /big.bin?mb=N a file to download
//   /video.mp4   twenty seconds of 640x360 H.264 with sound (tests/lib/video.mp4): see playVideo()
// hits: what was asked for and when; ready: when a page's DOMContentLoaded reached the server
import fs from 'node:fs';
import http from 'node:http';
import zlib from 'node:zlib';
import { connect, sleep } from './browser.mjs';

const LOREM = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. نص عربي قصير للتجربة في وسط الكلام. ';
const para = (n, k = 4) => Array.from({ length: n }, () => `<p>${LOREM.repeat(k)}</p>`).join('');
const CSS = `body{font:16px/1.6 system-ui;margin:0 auto;max-width:1100px;padding:20px;color:#222;background:#fff}img{border-radius:6px}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}.card{border:1px solid #ddd;border-radius:10px;padding:12px;box-shadow:0 1px 3px #0002}table{border-collapse:collapse}td{border:1px solid #ccc;padding:4px 8px}`;
const pics = (n, w = 200) => Array.from({ length: n }, (_, i) => `<img src="/pic${i % 12}.png?${i}" width=${w} height=${w * 0.6}>`).join('');
const BODY = [
  () => '<h1>Article</h1>' + para(30),
  () => '<h1>Pictures</h1>' + pics(40) + para(4),
  () => '<h1>Table</h1><table>' + Array.from({ length: 300 }, (_, r) => '<tr>' + Array.from({ length: 8 }, (_, c) => `<td>${r}.${c} cell`).join('') + '</tr>').join('') + '</table>',
  () => '<h1>Long list</h1><ul>' + Array.from({ length: 2500 }, (_, i) => `<li><a href="/p${i % 10}?${i}">Entry ${i}</a> <small>note</small></li>`).join('') + '</ul>',
  () => '<h1>Form</h1><form>' + Array.from({ length: 60 }, (_, i) => `<label>Field ${i} <input name=f${i} placeholder="${i}"></label><br>`).join('') + '</form>' + para(5),
  () => '<h1>Cards</h1><div class=cards>' + Array.from({ length: 80 }, (_, i) => `<div class=card><img src="/pic${i % 12}.png?c${i}" width=200 height=120><h3>Card ${i}</h3><p>${LOREM}</p></div>`).join('') + '</div>',
  () => '<h1>Built by a script</h1><div id=r></div><script>for(let i=0;i<1500;i++){const d=document.createElement("div");d.className="card";d.textContent="Row "+i;r.appendChild(d)}</script>',
  () => '<h1>Code</h1><pre>' + Array.from({ length: 600 }, (_, i) => `const value${i} = compute(${i}); // ${LOREM.slice(0, 40)}`).join('\n') + '</pre>',
  () => '<h1>Mixed</h1>' + pics(12, 320) + para(12) + '<svg width=600 height=300>' + Array.from({ length: 200 }, (_, i) => `<circle cx=${(i * 37) % 600} cy=${(i * 53) % 300} r=6 fill="hsl(${i} 60% 60%)"/>`).join('') + '</svg>',
  () => '<h1>Comments</h1>' + Array.from({ length: 150 }, (_, i) => `<div class=card style="margin-left:${(i % 5) * 20}px"><b>User ${i}</b><p>${LOREM}</p></div>`).join('')
];
const READY = '<script>addEventListener("DOMContentLoaded",()=>navigator.sendBeacon("/ready?"+encodeURIComponent(location.pathname+location.search)));</script>';
const page = (title, body) => `<!doctype html><html lang=en><title>${title}</title><link rel=stylesheet href="/style.css">${READY}<body>${body}`;
// nothing answers at these addresses: the ad blocker stops them before they leave
const ADS = ['https://securepubads.g.doubleclick.net/tag/js/gpt.js', 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', 'https://cdn.taboola.com/libtrc/x/loader.js', 'https://widgets.outbrain.com/outbrain.js', 'https://static.criteo.net/js/ld/ld.js', 'https://c.amazon-adsystem.com/aax2/apstag.js'];
const news = port => page('News', '<h1>News</h1>' + ADS.map(u => `<script async src="${u}"></script>`).join('') + Array.from({ length: 6 }, (_, i) => `<script src="/s${i}.js"></script>`).join('')
  + Array.from({ length: 60 }, (_, i) => `<div class=card><img src="/pic${i % 12}.png?n${i}" width=300 height=180><h3>Headline ${i}</h3><p>${LOREM}</p></div>`).join('')
  + Array.from({ length: 10 }, (_, i) => `<iframe src="http://frame${i}.localhost:${port}/frame" width=300 height=120></iframe>`).join(''));

function png(seed) {   // 300x180, a gradient with noise: about 60 KB
  const w = 300, h = 180, raw = Buffer.alloc(h * (1 + w * 3)); let s = seed * 7919 + 1;
  for (let y = 0, o = 0; y < h; y++) { o++; for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { s = (s * 1103515245 + 12345) & 0x7fffffff; raw[o++] = (x + y * (c + 1) + seed * 20 + (s >> 26)) & 255; } }
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([l, b, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export async function startSite() {
  const pictures = Array.from({ length: 12 }, (_, i) => png(i)), site = { hits: [], ready: [] };
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), t = Date.now(), html = s => { r.setHeader('Content-Type', 'text/html; charset=utf-8'); r.end(s); };
    if (u.pathname === '/ready') { site.ready.push({ url: decodeURIComponent(u.search.slice(1)), t }); return r.end(); }
    site.hits.push({ url: q.url, t, dest: q.headers['sec-fetch-dest'] || '', purpose: q.headers['sec-purpose'] || '' });
    const m = /^\/(p|pic|s|tab\/)(\d+)/.exec(u.pathname);
    r.setHeader('Cache-Control', 'max-age=3600');
    if (m && m[1] === 'pic') { r.setHeader('Content-Type', 'image/png'); return r.end(pictures[m[2] % 12]); }
    if (m && m[1] === 's') { r.setHeader('Content-Type', 'text/javascript'); return r.end(`window.s${m[2]}=(()=>{let a=0;for(let i=0;i<2e5;i++)a+=i%7;return a})();` + '/* padding */'.repeat(3000)); }
    if (u.pathname === '/style.css') { r.setHeader('Content-Type', 'text/css'); return r.end(CSS); }
    if (u.pathname === '/favicon.ico') { r.setHeader('Content-Type', 'image/png'); return r.end(pictures[0]); }
    if (m && m[1] === 'p') return html(page('Page ' + m[2], BODY[m[2] % 10]()));
    if (u.pathname === '/big.bin') { const n = 1048576 * u.searchParams.get('mb'); r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment', 'Content-Length': n }); return r.end(Buffer.alloc(n)); }
    if (u.pathname === '/video.mp4') {
      const f = fs.readFileSync(new URL('./video.mp4', import.meta.url)), g = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || ''), from = g ? +g[1] : 0, to = g && g[2] ? Math.min(+g[2], f.length - 1) : f.length - 1;
      r.writeHead(g ? 206 : 200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': to - from + 1, ...(g ? { 'Content-Range': `bytes ${from}-${to}/${f.length}` } : {}) }); return r.end(f.subarray(from, to + 1));
    }
    if (u.pathname === '/news') return html(news(srv.address().port));
    if (u.pathname === '/frame') return html(`<!doctype html><title>frame</title><body>${LOREM}<img src="/pic1.png">`);
    setTimeout(html, +u.searchParams.get('away'), page(u.pathname.slice(1) || 'home', `<h1>${u.pathname}</h1>` + para(3)));
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  site.url = 'http://127.0.0.1:' + srv.address().port;
  site.reset = () => { site.hits.length = 0; site.ready.length = 0; };
  site.stop = () => { srv.close(); srv.closeAllConnections(); };
  return site;
}

/* plays /video.mp4 in the tab that has it open, again and again without sound. Gives { drawn(): the pictures so far, close() };
   an error when there is no such tab or the video stands still (nothing else would tell: the numbers only get smaller) */
export async function playVideo(br, url) {
  const t = await br.find(u => u === url, 20); if (!t) throw new Error('the tab with the video is not there');
  const c = await connect(t), drawn = async () => (await c.ev(`(v => v ? v.getVideoPlaybackQuality().totalVideoFrames : 0)(document.querySelector('video'))`)) || 0;
  await c.ev(`(v => { v.muted = v.loop = true; v.play(); })(document.querySelector('video'))`);
  for (let i = 0; i < 40; i++) { const a = await drawn(); await sleep(500); if (a && await drawn() > a + 5) return { drawn, close: () => c.close() }; }
  c.close(); throw new Error('the video does not play');
}
/* does it go on by itself? (By its time: Chromium may leave out the pictures of a tab nobody sees) */
export async function stillPlays(br, url) {
  const t = await br.find(u => u === url, 4); if (!t) return false;
  const c = await connect(t), at = () => c.ev(`(v => v && !v.paused ? v.currentTime : null)(document.querySelector('video'))`), a = await at(); await sleep(1500); const b = await at(); c.close();
  return typeof a === 'number' && typeof b === 'number' && a !== b;
}
