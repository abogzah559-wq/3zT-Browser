// The downloader's engine with tools of our own in place of the real ones: how a link is tried (YouTube first without
// the account), and how the tools stay current: looked for once a day and after a failure, only used with the published
// checksum, never while in the way of what is running. No website and no browser is needed, but Linux: the tools
// are scripts.   node tests/media-tools.mjs
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { ok, report } from './lib/report.mjs';

const { MediaEngine } = createRequire(import.meta.url)('../src/media/engine.js');
const root = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-tools-')), says = path.join(root, 'says.jsonl'), sleep = ms => new Promise(r => setTimeout(r, ms));
/* a yt-dlp that writes down how it was called and fails or works as told by the link: need=account (only with it),
   need=2 (only the second version or a newer one), broken (never), slow, long (reading
   the page takes long), two (a post with two videos), song (only sound), mp3 (it comes, then it takes a while to be made).
   What it saves holds the link's file=…, for `shell` */
const tool = v => `#!${process.execPath}
const fs = require('fs'), path = require('path'), a = process.argv.slice(2), at = n => a[a.indexOf(n) + 1], url = a.includes('--') ? a.at(-1) : JSON.parse(fs.readFileSync(at('--load-info-json'))).asked;
const cookies = a.includes('--cookies') ? fs.readFileSync(at('--cookies'), 'utf8') : '', q = new URL(url).searchParams;
fs.appendFileSync(${JSON.stringify(says)}, JSON.stringify({ v: ${v}, url, cookies: /SAPISID/.test(cookies), whose: cookies.split('\\n').slice(1).map(l => l.split('\\t')[0]).join(''), read: a.includes('-J'), waits: at('--retry-sleep'), alone: a.includes('--ignore-config'), info: a.includes('--load-info-json'), part: a.includes('--download-sections') }) + '\\n');
const no = t => { console.error('ERROR: [test] ' + t); process.exit(1); };
if (q.get('need') === 'account' && !cookies) no('Private video. Sign in if you have been granted access');
if (+q.get('need') > ${v} || q.has('broken') || q.has('only') && !a.includes('-J')) no('Unable to download API page');
if (q.has('mp3') && !a.includes('-J')) { console.log('3ZTP 10 10'); for (const t of a.filter(x => /^postprocess:/.test(x))) console.log(t.slice(12)); }
const names = !q.has('two') ? ['clip'] : at('-I') === '1' ? ['first'] : ['first', 'second'];
if (a.includes('-J')) { const [one, ...more] = names.map(title => ({ title, duration: 5, formats: [{ height: 720, vcodec: q.has('song') ? 'none' : 'avc1', acodec: 'mp4a', url: 'https://x/', protocol: 'https' }] })); setTimeout(() => { console.log(JSON.stringify({ ...(q.has('two') ? { _type: 'playlist', title: 'post', entries: [one, ...more] } : one), asked: url })); process.exit(0); }, q.has('long') ? 3000 : 0); }
else setTimeout(() => { for (const n of names) { const f = path.join(at('-P'), n + '.mp4'); fs.writeFileSync(f, 'video ' + (q.get('file') || ${v})); console.log('3ZTF ' + f); } }, q.has('slow') ? 2500 : q.has('mp3') ? 300 : 0);
`;
/* an FFmpeg that says of a file what is written in it, and is never done with cutting a "film" */
const shell = `#!${process.execPath}
const fs = require('fs'), a = process.argv, about = fs.readFileSync(a.includes('-i') ? a[a.indexOf('-i') + 1] : a.at(-1), 'utf8').split(' ')[1], video = 'Stream #0:0: Video: h264', sound = 'Stream #0:1: Audio: aac';
if (a.includes('-progress')) fs.writeFileSync(a.at(-1), 'a part');
if (about === 'late' && !a.includes('-i')) return setTimeout(() => console.log('0.0'), 700);
if (about === 'stuck' || about === 'film') return setTimeout(() => {}, 9e4);
if (about !== 'silent') console.error((({ nolength: ['Duration: N/A, start', video, sound], page: ['clip.mp4: Invalid data found when processing input'], nothing: ['Duration: 00:00:00.00, start', video], sound: ['Duration: 00:00:05.00, start', sound] })[about] || ['Duration: 00:00:05.00, start', video, sound]).join('\\n ')); process.exit(1);
`;
/* a gallery-dl: two photos, the second one much later if the link says "slow" */
const photos = `#!${process.execPath}
const fs = require('fs'), a = process.argv.slice(2), put = n => { const f = a[a.indexOf('-D') + 1] + '/' + n; fs.writeFileSync(f, 'photo'); console.log(f); };
fs.appendFileSync(${JSON.stringify(says)}, JSON.stringify({ photos: true, alone: a.includes('--config-ignore') }) + '\\n');
put('1.jpg'); setTimeout(() => put('2.jpg'), /slow/.test(a.at(-1)) ? 9000 : 0);
`;
const packed = path.join(root, 'packed'); fs.mkdirSync(path.join(packed, 'ffmpeg'), { recursive: true });
const put = (f, t) => fs.writeFileSync(path.join(packed, f), t, { mode: 0o755 });
put('yt-dlp', tool(1)); put('gallery-dl', photos); put('ffmpeg/ffmpeg', shell); put('ffmpeg/ffprobe', shell);

/* where the newest ones are published */
const web = { yt: tool(1), sum: '', down: false, asked: 0, taken: 0 }, sha = t => crypto.createHash('sha256').update(t).digest('hex');
const srv = http.createServer((q, r) => {
  if (web.down) { r.writeHead(503); return r.end(); }
  if (web.hang) return void (web.held = [...web.held || [], r]);
  if (q.url === '/sums') { web.asked++; return r.end(`${'0'.repeat(64)}  yt-dlp\n${web.sum || sha(web.yt)}  yt-dlp.exe\n`); }
  if (q.url === '/yt') { web.taken++; if (web.flow) { const go = setInterval(() => r.write(Buffer.alloc(65536)), 20); web.closed = false; return r.on('close', () => { clearInterval(go); web.closed = true; }); } if (web.stall) { r.setHeader('Content-Length', web.yt.length); return r.write(web.yt.slice(0, 50)); } return r.end(web.yt); }
  if (q.url === '/api') return setTimeout(() => r.end(JSON.stringify({ assets: [{ name: 'gallery-dl.exe', browser_download_url: `${at}/g` }, { name: 'SHA256SUMS', browser_download_url: `${at}/gsum` }] })), web.slowPhotos || 0);
  if (q.url === '/gsum') return r.end(`${sha(photos)} gallery-dl.exe\n`);
  r.writeHead(404); r.end();
});
await new Promise(done => srv.listen(0, '127.0.0.1', done)); const at = `http://127.0.0.1:${srv.address().port}`;
const from = { ytdlp: { name: 'yt-dlp.exe', url: at + '/yt', sums: at + '/sums' }, gallerydl: { name: 'gallery-dl.exe', api: at + '/api' } };
let n = 0; const engine = (dir = path.join(root, 'p' + n++), more) => new MediaEngine({ ...more, dir, packedDir: packed, outDir: () => path.join(root, 'out'), fetch, toolsFrom: from });
const account = [{ name: 'SAPISID', value: 'x', domain: '.youtube.com', path: '/', secure: true }], calls = () => { const t = fs.existsSync(says) ? fs.readFileSync(says, 'utf8').trim() : ''; fs.rmSync(says, { force: true }); return t ? t.split('\n').map(l => JSON.parse(l)) : []; };
const how = l => l.map(c => (c.read ? 'read' : c.info ? 'known' : 'get') + (c.part ? '-part' : '') + (c.cookies ? '+account' : '') + (c.v > 1 ? ' v' + c.v : '')).join(', ');
const get = async (m, url, o = {}) => { const j = await m.startVideo({ url, mode: 'video', q: 'best', cookies: account, ...o }); for (;;) { const s = m.get(j.id); if (!s || s.state !== 'running') return s; await sleep(30); } };
const YT = 'https://www.youtube.com/watch?v=x', look = async m => { while (m.tools.looking) await m.tools.looking.all; };

/* ---------- the ways to a video ---------- */
let m = engine(), r = await get(m, YT); ok('YouTube: a public video is taken without your account', r.state === 'done' && how(calls()) === 'get', r.error);
r = await get(m, YT + '&need=account'); let c = how(calls()); ok('YouTube: one that needs your account is taken with it', r.state === 'done' && c === 'get, get+account', c);
let i = await m.info({ url: YT + '&need=account', cookies: account, key: 1 }); c = how(calls()); ok('the preview does the same', i.title === 'clip' && c === 'read, read+account', c);
r = await get(m, YT + '&need=account', { infoId: i.infoId }); c = how(calls()); ok('the download goes on the way that worked for the preview', r.state === 'done' && c === 'known+account', c);
i = await m.info({ url: YT + '&only', cookies: account, key: 1 }); r = await get(m, YT + '&only', { infoId: i.infoId, start: 1, end: 3 }); c = how(calls());
ok('a part: every way is tried before the whole video', r.state === 'error' && c === 'read, known-part, get-part, get-part+account, get, get+account', c);
for (const u of ['https://www.tiktok.com/@a/video/1', 'https://music.youtube.com/watch?v=x', 'https://notyoutube.com/x']) { await get(m, u); c = how(calls()); ok(`other sites as before: ${new URL(u).host}`, c === 'get+account', c); }
await get(m, YT, { cookies: [] }); await get(m, YT + '&broken', { cookies: [] }); c = how(calls()); ok('without any cookies there is one way', c === 'get, get', c);
ok('no cookies are left on the disk', !fs.readdirSync(m.tmp, { recursive: true }).some(f => /cookies/.test(f)));
await look(m); ok('all of this asked for newer tools once', web.asked === 1 && web.taken === 0, `${web.asked} asked, ${web.taken} taken`); m.close();

/* ---------- staying current ---------- */
const dir = path.join(root, 'stay'), T = path.join(dir, 'tools'), old = ms => { const f = path.join(T, 'packed.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f)), looked: Date.now() - ms })); };
const names = () => fs.readdirSync(T).filter(f => /^yt|new$/.test(f)).sort().join();
m = engine(dir); await get(m, YT); await look(m); m.close(); web.asked = 0; web.yt = tool(2); const name2 = 'yt-dlp-' + sha(web.yt).slice(0, 8);
m = engine(dir); await get(m, YT); await look(m); ok('the same day it is not looked for again', web.asked === 0 && how(calls()) === 'get, get'); m.close();
old(2 * 3600e3); web.sum = 'a'.repeat(64); m = engine(dir); r = await get(m, YT + '&need=2'); c = how(calls());
ok('a file without the published checksum is never used', r.state === 'error' && web.taken === 1 && !/v2/.test(c) && names() === 'yt-dlp', `${c} | ${names()}`); m.close();
old(2 * 3600e3); web.sum = ''; web.down = true; m = engine(dir); r = await get(m, YT + '&need=2'); ok('without a connection the error is shown, and what is there stays', r.state === 'error' && /API page/.test(r.error) && names() === 'yt-dlp', r.error); calls();
web.down = false; web.asked = 0; await get(m, YT + '&need=2'); c = how(calls()); ok('for a few minutes it is not looked for again', web.asked === 0 && c === 'get, get+account', c);
m.tools.failed -= 6 * 60e3; r = await get(m, YT + '&need=2'); c = how(calls()); ok('a failed download brings the newer tool and is tried again with it', r.state === 'done' && c === 'get, get+account, get v2', c);
ok('the newer one is used from now on', names() === ['yt-dlp', name2].join() && (await get(m, YT)).state === 'done' && how(calls()) === 'get v2', names());
web.asked = 0; r = await get(m, YT + '&broken'); c = how(calls()); ok('one that fails anyway is not tried for ever', r.state === 'error' && c === 'get v2, get+account v2' && web.asked === 0, c); m.close();
m = engine(dir); await get(m, YT); ok('after a restart too', how(calls()) === 'get v2');
old(30 * 3600e3); m.tools.known = null; web.yt = tool(3); const slow = m.startVideo({ url: YT + '&slow', mode: 'video', cookies: [] }), t0 = Date.now(); await slow; await look(m);
const at3 = Date.now() - t0; for (let i = 0; i < 500 && !fs.existsSync(says); i++) await sleep(20); r = await get(m, YT); c = how(calls()); ok('a day later it is replaced while a download runs, and that one is not disturbed', at3 < 2300 && c === 'get v2, get v3' && (await (async () => { for (;;) { const j = m.list().find(x => /slow/.test(x.url)); if (j.state !== 'running') return j.state; await sleep(50); } })()) === 'done', `${c}, ${at3} ms`); m.close();
m = engine(dir); await get(m, YT); await sleep(200); ok('the next start deletes the one before', how(calls()) === 'get v3' && names() === ['yt-dlp', 'yt-dlp-' + sha(web.yt).slice(0, 8)].join(), names());
ok('the button: the newest is here', JSON.stringify(await m.updateTools()) === '{"ytdlp":"same","gallerydl":"same"}'); m.close();
put('yt-dlp', tool(4)); m = engine(dir); web.yt = tool(4); await get(m, YT); await look(m); await sleep(200); c = how(calls()); ok('a newer setup brings its own', c === 'get v4' && names() === 'yt-dlp', `${c} | ${names()}`); m.close();
/* ---------- what is slow, silent or full ---------- */
const since = async f => { const t = Date.now(); return [await f(), Date.now() - t]; };
old(2 * 3600e3); web.yt = tool(6); web.stall = true; m = engine(dir, { quiet: 1200, wait: 300 }); let [x, ms] = await since(() => get(m, YT + '&need=6'));
ok('a download of the tool that stands still is given up, and the error is shown', x.state === 'error' && /API page/.test(x.error) && ms < 4000 && !names().includes('new'), `${ms} ms ${names()}`); web.stall = false;
m.tools.failed = 0; web.hang = true; [x, ms] = await since(() => m.info({ url: YT + '&need=6', cookies: [], key: 1 })); ok('nobody answers: the error does not wait for it', !!x.error && ms < 1500, `${ms} ms`);
for (const q of web.held || []) q.end(); web.hang = false; await look(m); m.tools.failed = 0; fs.mkdirSync(path.join(T, 'ytdlp.new')); [x, ms] = await since(() => get(m, YT + '&need=6')); fs.rmdirSync(path.join(T, 'ytdlp.new'));
ok('a tool that cannot be written: the error is shown', x.state === 'error' && ms < 3000, `${ms} ms`);
await look(m); m.tools.failed = 0; web.flow = true; fs.mkdirSync(path.join(T, 'ytdlp.new')); await get(m, YT + '&need=6'); await look(m); await sleep(300); fs.rmdirSync(path.join(T, 'ytdlp.new')); ok('... and its connection does not stay open', web.closed === true, String(web.closed)); web.flow = false;
m.tools.failed = 0; web.slowPhotos = 4000; [x, ms] = await since(() => get(m, YT + '&need=6')); ok('a video does not wait for the photo tool', x.state === 'done' && ms < 3000, `${ms} ms ${x.error}`); web.slowPhotos = 0; await look(m);
const lost = (await m.startVideo({ url: YT + '&slow', mode: 'video', cookies: [] })).id; await sleep(600); for (const d of fs.readdirSync(m.tmp)) fs.rmSync(path.join(m.tmp, d), { recursive: true, force: true });
for (let i = 0; i < 160 && m.get(lost).state === 'running'; i++) await sleep(50); ok('its temporary folder is deleted while it downloads: it ends with an error', m.get(lost).state === 'error', `${m.get(lost).state} ${m.get(lost).error || ''}`);
m.writeCookies = () => { throw new Error('ENOSPC: no space left on device'); }; const full = [await m.startVideo({ url: YT, mode: 'video', cookies: account }), await m.startImages({ url: 'https://www.instagram.com/p/x/', cookies: account })].map(j => m.get(j.id)); delete m.writeCookies;
ok('a full disk before the tool starts: an error, a video and photos', full.every(j => j.state === 'error' && /ENOSPC/.test(j.error)), full.map(j => `${j.state} ${j.error}`).join(', '));
ok('the cookies are not kept with what is finished', !JSON.stringify([...m.jobs.values()].map(j => ({ ...j, proc: 0 }))).includes('SAPISID')); m.close(); calls();
m = engine(dir); const held = m.tmp, last = (await m.startVideo({ url: YT + '&slow', mode: 'video', cookies: account })).id; for (let i = 0; i < 500 && !fs.existsSync(says); i++) await sleep(20); m.tmp = path.join(root, 'nothing'); m.close(); await sleep(700); c = how(calls());
ok('the browser closes and the temporary folder cannot be deleted: no other tool starts', c === 'get v6' && m.get(last).state === 'cancelled' && !m.procs.size, `${c}, ${m.get(last).state}`); fs.rmSync(held, { recursive: true, force: true });
const day = d => { const f = path.join(packed, 'yt-dlp'), t = Date.now() / 1000 + d * 86400; fs.utimesSync(f, t, t); };
put('yt-dlp', tool(4) + '//'); day(-3); m = engine(dir); await get(m, YT); c = how(calls()); ok('a setup made before the newest one was fetched does not bring an older one back', c === 'get v6', c); m.close();
put('yt-dlp', tool(4)); day(0); m = engine(dir); await get(m, YT); await look(m); m.close(); calls();
web.yt = tool(5); old(2 * 3600e3); m = engine(dir); i = await m.info({ url: YT + '&need=2', cookies: [], key: 7 }); ok('the preview works with what is there', i.title === 'clip' && web.asked >= 1); m.close();
/* ---------- the way into your folder ---------- */
calls(); m = engine(dir); m.o.outDir = () => path.join(packed, 'yt-dlp', 'films'); r = await get(m, YT); c = how(calls()); ok('a folder that cannot be made is said before anything is downloaded', r.state === 'error' && /mkdir/.test(r.error) && c === '', `${r.state} ${r.error} | ${c}`); m.close();
{ m = engine(dir); const out = path.join(root, 'films'), real = [fs.renameSync, fs.createReadStream], film = path.join(root, 'film.mp4'), there = () => fs.readdirSync(out).sort().join(); fs.mkdirSync(out); m.o.outDir = () => out;
  // (another disk: there a file cannot be renamed)
  fs.writeFileSync(film, Buffer.alloc(3e8, 1)); fs.renameSync = (a, b) => { if (path.dirname(a) !== path.dirname(b)) throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' }); real[0](a, b); };
  let t = Date.now(); fs.copyFileSync(film, film + '2'); const still = Date.now() - t; let last = t = Date.now(), longest = 0; const tick = setInterval(() => { const now = Date.now(); longest = Math.max(longest, now - last); last = now; }, 5);
  await sleep(50); const to = await m.moveFile(film, out, 'film.mp4'); await sleep(20); clearInterval(tick);
  ok('a film goes to another disk while the browser goes on', to === path.join(out, 'film.mp4') && fs.statSync(to).size === 3e8 && there() === 'film.mp4' && longest < still / 2, `${there()}, nothing else ran for ${longest} ms; copying takes ${still} ms`);
  fs.writeFileSync(to, 'video film'); fs.createReadStream = () => Readable.from((async function* () { yield Buffer.from('half'); await sleep(700); })());
  const id = (await m.startVideo({ url: YT, cookies: [] })).id; for (let n = 0; n < 200 && !/part/.test(there()); n++) await sleep(20); const during = there(); m.cancel(id); await sleep(900);
  ok('cancelled while it is copied: nothing of it is left there', during === 'clip.mp4.part,film.mp4' && there() === 'film.mp4' && m.get(id).state === 'cancelled', `${during} | ${there()} | ${m.get(id).state}`);
  await m.startVideo({ url: YT, cookies: [] }); m.trimExisting(to, { start: 1, end: 3 }).catch(() => {}); for (let n = 0; n < 200 && there().split(',').length < 3; n++) await sleep(20); const two = there(); m.close(); ok('the browser closes meanwhile, and while a film is cut: the same', two === 'clip.mp4.part,film (clip).mp4,film.mp4' && there() === 'film.mp4', `${two} | ${there()}`);
  [fs.renameSync, fs.createReadStream] = real; calls(); }
{ const said = []; m = engine(dir); m.o.onChange = j => j && said.push(j.stage); r = await get(m, YT + '&mp3', { mode: 'audio' }); ok('while the MP3 is made the row says that the file is being finished', r.state === 'done' && said.includes('') && said.indexOf('finishing') > said.indexOf(''), [...new Set(said)].join()); calls();
  c = []; for (const u of ['', '&song', '&two']) c.push((await m.info({ url: YT + u, cookies: [], key: 1 })).sound); ok('the preview says when there is only sound', c.join() === 'false,true,false', c.join()); calls(); m.close(); }
/* ---------- stopped at a bad moment ---------- */
{ m = engine(dir); const starts = async what => { for (let n = 0; n < 300 && ![...m.procs].some(p => p.spawnfile.includes(what)); n++) await sleep(10); }, out = () => (fs.existsSync(m.outDir()) ? fs.readdirSync(m.outDir()).length : 0), had = out();
  let id = (await m.startVideo({ url: YT + '&file=late', cookies: [], start: 1, end: 4 })).id; await starts('ffprobe'); m.cancel(id); await sleep(1200);
  ok('cancelled while its first picture is looked at: it is not saved after that', m.get(id).state === 'cancelled' && out() === had, `${m.get(id).state}, ${out() - had} new`);
  id = (await m.startImages({ url: 'https://www.instagram.com/p/slow/', cookies: account })).id; for (let n = 0; n < 300 && !m.get(id).items.length; n++) await sleep(10); const at = path.dirname(path.dirname(m.get(id).items[0].file)); m.cancel(id); await sleep(400);
  ok('photos that were cancelled do not stay on the disk', /3zt-media/.test(at) && !fs.existsSync(at), at); calls();
  m.info({ url: YT + '&long', cookies: account, key: 1 }).catch(() => {}); for (let n = 0; n < 300 && !fs.existsSync(says); n++) await sleep(10); m.close(); await sleep(700); c = how(calls());
  ok('the browser closes while a link is read: it is not read again, and no cookies are left', c === 'read v6' && !fs.existsSync(m.tmp), `${c} | ${fs.existsSync(m.tmp) ? fs.readdirSync(m.tmp, { recursive: true }) : ''}`); fs.rmSync(m.tmp, { recursive: true, force: true }); }
/* ---------- what came is looked at ---------- */
m = engine(dir); const kept = async (file, o) => { const j = await get(m, `${YT}&file=${file}`, o); return j.state === 'done' && fs.existsSync(j.file) ? 'kept' : j.error; };
ok('a video that does not say how long it is is kept', await kept('nolength') === 'kept'); ok('so is one FFmpeg says nothing about: the download is trusted then', await kept('silent') === 'kept');
{ const real = setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms === 15000 ? 700 : ms, ...a); c = await kept('stuck'); globalThis.setTimeout = real; ok('and one FFmpeg does not get through in time', c === 'kept', c); }
c = [await kept('nothing'), await kept('page'), await kept('sound'), await kept('sound', { mode: 'audio' })].join(); ok('an empty one, a page and one without a picture are not; sound is when it was asked for', c === 'empty,no-picture,no-picture,kept', c); calls();
i = await m.info({ url: YT + '&two', cookies: [], key: 1 }); r = await get(m, YT + '&two', { infoId: i.infoId }); const r2 = await get(m, YT + '&two');
ok('a post with two videos: the first is shown, and it is the one that is saved', i.title === 'first' && i.duration === 5 && [r, r2].every(j => /^first/.test(j.name)), [i.title, r.name, r2.name].join());
const post = async url => { const { id } = await m.startImages({ url, cookies: account }); for (let n = 0; n < 200 && m.get(id).state === 'running'; n++) await sleep(20); return m.get(id); };
r = await post('https://www.instagram.com/p/x/'); ok('the photos of a post are found', r.state === 'done' && r.items.length === 2, `${r.state} ${r.error} ${(r.items || []).length}`); m.close();
c = calls(); ok('what the same tools are told to do elsewhere on this computer, by a settings file, changes nothing here', c.length === 4 && c.every(x => x.alone), JSON.stringify(c.map(x => x.alone)));
c = c.filter(x => !x.read && !x.photos); ok('a lost connection is waited for, longer each time (the tool alone uses up all its tries at once)', c.length === 2 && c.every(x => x.waits === 'exp=1:20'), JSON.stringify(c.map(x => x.waits)));
/* ---------- Windows' own programs are started by their full name ---------- */
{ const cp = createRequire(import.meta.url)('node:child_process'), started = [], was = [cp.execFile, cp.execFileSync, process.platform], win = v => Object.defineProperty(process, 'platform', { value: v }), file = createRequire(import.meta.url).resolve('../src/media/engine.js'), cache = createRequire(import.meta.url).cache;
  cp.execFile = cp.execFileSync = f => started.push(f); win('win32'); delete cache[file]; const W = createRequire(import.meta.url)(file).MediaEngine; for (const wait of [false, true]) W.prototype.killTree({ pid: 1, exitCode: null }, wait); [cp.execFile, cp.execFileSync] = was; win(was[2]);
  ok('a tool is stopped with the program of Windows, by its full name', started.length === 2 && started.every(f => /System32.taskkill\.exe$/.test(f)), started.join()); }
/* ---------- which pages show the button in the address bar ---------- */
{ const { knownMediaPage } = createRequire(import.meta.url)('../src/media/detect.js'), I = 'https://www.instagram.com/', C = 'https://soundcloud.com/';
  const yes = [I + 'p/Cx1_-a/', I + 'somebody/p/Cx1/', I + 'somebody/reel/Cx1/?hl=en', I + 'stories/somebody/123/', C + 'somebody/a-song', C + 'you-and-me/a-song', C + 'searchlight/a-song', 'https://youtu.be/abcdefghijk'], no = [I, I + 'somebody/', I + 'somebody/reels/?hl=en', I + 'explore/', C + 'search/sounds?q=x', C + 'search?q=a/b', C + 'you/likes', C + 'discover/sets/x', C + 'somebody'];
  const wrong = [...yes.filter(u => !knownMediaPage(u)), ...no.filter(knownMediaPage)]; ok('a post opened from a profile counts, a search page does not', !wrong.length, wrong.join(' ')); }
/* ---------- the window behind it (downloaderwin.js, with a stand-in for Electron): whose cookies go along ---------- */
{ const need = createRequire(import.meta.url), Module = need('node:module'), load = Module._load, doors = {}, sites = ['youtube.com', 'facebook.com', 'x.com', 'reddit.com', 'tiktok.com', 'notx.com'];
  const session = { cookies: { get: async () => sites.map(s => ({ ...account[0], domain: '.' + s })) } }, on = () => {}, wc = { id: 7, on, send: on, setWindowOpenHandler: on, session };
  const electron = { app: { getPath: n => path.join(root, n), isPackaged: true, getVersion: () => '0', on }, BrowserWindow: class { webContents = wc; isDestroyed() { return false; } once() {} on() {} loadFile() {} }, screen: { getPrimaryDisplay: () => ({ workAreaSize: { height: 900 } }) }, session: { defaultSession: session }, net: {}, shell: {}, dialog: {}, ipcMain: { on, handle: (k, f) => { doors[k] = f; } } };
  process.resourcesPath = path.join(root, 'res'); fs.mkdirSync(process.resourcesPath); fs.symlinkSync(packed, path.join(process.resourcesPath, 'tools')); Module._load = (k, ...a) => (k === 'electron' ? electron : load(k, ...a));
  const W = need('../src/downloaderwin.js')({ wins: [], quitting: () => false, isDownloads: () => false }); Module._load = load; W.setup(); W.open('');
  const page = { sender: wc, senderFrame: { url: pathToFileURL(need.resolve('../src/newtab/media.html')).href } }, went = {}; calls();
  for (const u of ['https://youtu.be/x?need=account', 'https://fb.watch/x/', 'https://twitter.com/a/status/1', 'https://redd.it/x', 'https://vm.tiktok.com/x/', 'https://m.youtube.com/watch?v=x&need=account', 'https://t.co/x']) { await doors['media:info'](page, u); went[new URL(u).host] = calls().pop().whose; }
  ok('a short link goes with the account of the site it leads to, and with no other', JSON.stringify(went) === JSON.stringify({ 'youtu.be': '.youtube.com', 'fb.watch': '.facebook.com', 'twitter.com': '.x.com', 'redd.it': '.reddit.com', 'vm.tiktok.com': '.tiktok.com', 'm.youtube.com': '.youtube.com', 't.co': '' }), JSON.stringify(went)); }
// what the setup is built with (scripts/fetch_tools.mjs), every server answered for here: gallery-dl goes in with the checksum its release publishes
{ const answers = `const R = (b, status = 200) => new Response(b, { status }), S = process.env.SUMS, file = (name, to) => ({ name, size: 1, browser_download_url: 'https://site/' + to });
  globalThis.fetch = async p => p.endsWith('/yt-dlp/releases/latest') ? R(JSON.stringify({ tag_name: '1', assets: [file('yt-dlp.exe', 'yt-dlp.exe')] })) : p.endsWith('/gallery-dl/releases/latest') ? R(JSON.stringify({ tag_name: '1', assets: [file('gallery-dl.exe', 'g'), ...(S === 'none' ? [] : [file('SHA256SUMS', 's')])] }))
    : p === 'https://site/yt-dlp.exe' ? R('y') : p === 'https://site/SHA2-256SUMS' ? R('${sha('y')}  yt-dlp.exe') : p === 'https://site/g' ? R(S === 'other' ? 'x' : 'g') : p === 'https://site/s' ? R(S === 'busy' ? 'busy' : S === 'short' ? 'x  other.exe' : S === 'binary' ? '${sha('g').toUpperCase()} *./gallery-dl.exe ' : '${sha('g')}  gallery-dl.exe', S === 'busy' ? 504 : 200) : R('', 404);`;
  const build = SUMS => String(spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(answers), new URL('../scripts/fetch_tools.mjs', import.meta.url).pathname, path.join(root, 'built')], { env: { ...process.env, SUMS } }).stderr);
  const left = [], said = ['right', 'binary', 'busy', 'short', 'none', 'other'].map(s => { const e = build(s); if (fs.existsSync(path.join(root, 'built'))) left.push(s); return (/Error: (yt-dlp\/FFmpeg|gallery-dl)/.exec(e) || [])[1]; });   // (FFmpeg comes after it: that one is not there)
  ok('the setup is not built with a gallery-dl whose checksum could not be compared', said.join() === 'yt-dlp/FFmpeg,yt-dlp/FFmpeg,gallery-dl,gallery-dl,gallery-dl,gallery-dl', said.join());
  ok('nor with what was there when it stopped: none of it stays', !left.length, left.join()); }
srv.close(); fs.rmSync(root, { recursive: true, force: true });
process.exit(report('media tools'));
