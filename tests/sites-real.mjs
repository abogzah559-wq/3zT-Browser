// Real-site check of the browser itself (diagnostic, Windows test machine): the quality TikTok plays at with and
// without "highest quality", and picture in picture on a real YouTube page (previous / next buttons).
//
//   node tests/sites-real.mjs <exe-or-electron> [app-dir]
//
// Every result is printed as a GitHub annotation. Sites can refuse a test machine (sign-in walls, bot checks):
// that is reported as such, never as a pass.
import { sleep, poll, launch, connect, shot, freshProfile } from './lib/browser.mjs';
import { annotate } from './lib/report.mjs';

const [exe, appDir] = process.argv.slice(2);
const TT = process.env.TT_URL || 'https://www.tiktok.com/@scout2015/video/6718335390845095173';
const YT = process.env.YT_URL || 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
const note = (kind, title, msg) => annotate(kind, title, String(msg).replace(/\r?\n/g, ' | ').slice(0, 1500));

freshProfile();
const br = launch({ exe, app: appDir, port: 9335, env: { TZT_E2E: '1' }, log: 'sites-real-app.log' });
const find = (match, tries) => br.find(match, tries), toolbar = () => br.toolbar(), go = text => br.go(text);
const VIDS = `JSON.stringify([...document.querySelectorAll('video')].filter(v => v.readyState > 0 && v.videoHeight > 0).map(v => ({ w: v.videoWidth, h: v.videoHeight, src: (v.currentSrc || '').replace(/\\?.*/, '').slice(-90) })))`;

async function tiktok(label) {
  await go(TT);
  const t = await find(u => /tiktok\.com/.test(u), 40);
  if (!t) return note('warning', `TikTok ${label}`, 'the page did not open');
  const c = await connect(t);
  const vids = await poll(async () => { const v = JSON.parse((await c.ev(VIDS)) || '[]'); return v.length ? v : null; }, 40000);
  await shot(c, 'tiktok-' + label);
  // what the page was given and what its player fetched: which field the player really uses
  const diag = await c.ev(`(() => { try {
    const out = {};
    const el = document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__');
    if (el) {
      const d = JSON.parse(el.textContent);
      const find = (o, depth) => { if (!o || typeof o !== 'object' || depth > 12) return null; if (o.video && o.video.bitrateInfo) return o.video; for (const k in o) { const r = find(o[k], depth + 1); if (r) return r; } return null; };
      const v = find(d, 0);
      if (v) out.video = { keys: Object.keys(v).join(','), playAddr: String(v.playAddr || '').slice(0, 140), struct: v.PlayAddrStruct ? Object.keys(v.PlayAddrStruct).join(',') : null,
        gears: (v.bitrateInfo || []).map(b => (b.GearName || '') + ' ' + (b.CodecType || '') + ' ' + ((b.PlayAddr || {}).Width || '') + 'x' + ((b.PlayAddr || {}).Height || '')).join(' ; '),
        definition: v.definition, size: v.width + 'x' + v.height };
      else out.video = 'no video in the page data';
    } else out.video = 'no __UNIVERSAL_DATA_FOR_REHYDRATION__';
    out.fetched = performance.getEntriesByType('resource').map(e => e.name).filter(n => /video\\/tos|mime_type=video|\\.mp4|bytevc|\\/video\\//.test(n)).slice(0, 8).map(n => n.slice(0, 220));
    out.workers = performance.getEntriesByType('resource').filter(e => e.initiatorType === 'other' && /\\.js/.test(e.name)).length;
    out.parse = JSON.parse.toString();
    return JSON.stringify(out);
  } catch (e) { return 'diag error ' + e.message; } })()`);
  note('notice', `TikTok ${label} details`, diag);
  const page = await c.ev('location.href + " | " + document.title');
  if (!vids) note('warning', `TikTok ${label}`, 'no video played on this machine: ' + page);
  else note('notice', `TikTok ${label}`, vids.map(v => `${v.w}x${v.h} ${v.src}`).join(' ; '));
  await c.ev('window.close()').catch(() => {});
  c.close();
  return vids ? Math.max(...vids.map(v => Math.min(v.w, v.h))) : 0;
}

async function youtubePip() {
  await go(YT);
  const t = await find(u => /youtube\.com\/watch/.test(u), 40);
  if (!t) return note('warning', 'YouTube picture in picture', 'the page did not open');
  const c = await connect(t);
  const playing = await poll(() => c.ev(`(() => { const v = document.querySelector('#movie_player video'); return !!v && v.readyState > 2 && !document.querySelector('#movie_player.ad-showing'); })()`), 45000);
  if (!playing) { await shot(c, 'youtube'); c.close(); return note('warning', 'YouTube picture in picture', 'the video did not play on this machine: ' + await c.ev('document.title')); }
  for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x: 30, y: 30, button: 'left', clickCount: 1 });
  for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, modifiers: 1, key: 'p', code: 'KeyP', windowsVirtualKeyCode: 80, nativeVirtualKeyCode: 80 });
  const pt = await find(u => u.includes('ui/pip.html'), 20);
  if (!pt) { c.close(); return note('error', 'YouTube picture in picture', 'Alt+P did not open the window'); }
  const pc = await connect(pt);
  await sleep(1500);
  const s = await pc.ev('pip.state()');
  const size = await c.ev(`(() => { const v = document.querySelector('video[data-zpip]'); if (!v) return 'no marked video'; const r = v.getBoundingClientRect(); return innerWidth + 'x' + innerHeight + ' video ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' quality ' + (document.getElementById('movie_player').getPlaybackQuality ? document.getElementById('movie_player').getPlaybackQuality() : '?'); })()`);
  const v0 = await c.ev('new URL(location.href).searchParams.get("v")');
  await pc.ev(`document.getElementById('next').click(), 1`);
  const v1 = await poll(async () => { const v = await c.ev('new URL(location.href).searchParams.get("v")'); return v && v !== v0 ? v : null; }, 20000);
  const still = await c.ev(`!!document.querySelector('video[data-zpip]') && document.querySelector('video[data-zpip]').matches(':popover-open')`);
  note(s && s.tracks && v1 && still ? 'notice' : 'error', 'YouTube picture in picture', `state ${JSON.stringify(s)} · ${size} · next: ${v0} -> ${v1 || 'no change'} · still in the window after next: ${still}`);
  await pc.ev(`document.getElementById('back').click(), 1`).catch(() => {});
  pc.close(); c.close();
}

async function main() {
  if (!(await find(u => u.includes('ui/toolbar.html'), 120))) { note('error', 'sites', 'the app did not start'); return; }
  await sleep(4000);
  try {
    const hi = await tiktok('highest quality on');
    { const tb = await toolbar(); await tb.ev(`ui.send('set', 'hqVideo', false), 1`); tb.close(); }
    const lo = await tiktok('highest quality off');
    { const tb = await toolbar(); await tb.ev(`ui.send('set', 'hqVideo', true), 1`); tb.close(); }
    if (hi && lo) note(hi >= lo ? 'notice' : 'error', 'TikTok quality', `on ${hi}p, off ${lo}p`);
  } catch (e) { note('warning', 'TikTok', String(e && e.stack || e)); }
  try { await youtubePip(); } catch (e) { note('warning', 'YouTube picture in picture', String(e && e.stack || e)); }
}
setTimeout(async () => { note('warning', 'sites', 'stopped after 8 minutes'); await br.stop(); process.exit(0); }, 8 * 60 * 1000).unref();
main().catch(e => note('warning', 'sites', String(e && e.stack || e))).finally(async () => { await br.stop(); process.exit(0); });
