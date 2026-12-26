// One and the same session, in 3zT, in Electron with nothing of ours (tests/lib/blank) and in Chrome: what each of them
// is told is the same, and so is what is read from it.
//   const app = await open3zt(side, …) | openBlank(side, …) | openChrome(exe, …)
//     ids()  open(url)  activate(id)  close(id)  size(w, h)  live(): how many pages have a process of theirs
//     memory(): [{ pid, kind, mb }], by what each process is for
import { sleep, launch, connect, processes, usage } from './browser.mjs';
import { playVideo, stillPlays } from './site.mjs';
import { probe } from './sides.mjs';
import { GLOBAL, ARABIC } from '../site-list.mjs';

export const REAL = GLOBAL.slice(0, 60).flatMap((u, i) => (ARABIC[i] ? [u, ARABIC[i]] : [u]));

/* what a process of Chromium's is for, from the way it was started */
const kindOf = cmd => {
  const type = (/--type=([\w-]+)/.exec(cmd) || [])[1], sub = (/--utility-sub-type=([\w.]+)/.exec(cmd) || [])[1];
  return !type ? 'Main' : type === 'gpu-process' ? 'GPU' : type === 'renderer' ? (/--extension-process/.test(cmd) ? 'Extension' : 'Page') : type === 'utility' ? (sub || 'utility').split('.').at(-1).replace(/Service$/, '') : type;
};
async function memory(br, names = async () => new Map()) {
  const of = await names(), all = br.tree(), u = usage(all.map(p => p.pid));
  return all.filter(p => u.privOf.has(p.pid)).map(p => ({ pid: p.pid, kind: of.get(p.pid) || (/crashpad_handler/.test(p.name) ? 'crashpad-handler' : kindOf(p.cmd)), mb: Math.round(u.privOf.get(p.pid) / 104857.6) / 10 }));
}

export async function open3zt(side, o) {
  const br = launch({ ...side.probe, env: { TZT_PROBE: 9601, ...o.env }, args: [...side.probe.args, ...(o.args || [])], port: 9444, ...o.launch }), bar = await br.toolbar();
  const tab = (cmd, id) => bar.ev(`ui.send('tab','${cmd}',${id}),1`);
  const names = async () => new Map((await probe('windows')).contents.map(c => [c.pid, /\/ui\/toolbar\.html/.test(c.url) ? 'Toolbar' : /\/newtab\/newtab\.html/.test(c.url) ? 'New tab page' : /^chrome-extension:/.test(c.url) ? 'Extension' : '']));
  return { name: '3zT', br, bar, ids: async () => JSON.parse((await bar.ev('JSON.stringify(S.tabs.map(t => t.id))')) || '[]'), open: u => bar.ev(`ui.send('tab','go',${JSON.stringify({ text: u, newTab: true })}),1`),
    activate: id => tab('activate', id), close: id => tab('close', id), size: (w, h) => probe(`size&w=${w}&h=${h}`), live: async () => (await probe('windows')).contents.length, memory: () => memory(br, names) };
}
export async function openBlank(side, o) {
  const br = launch({ ...side.blank, env: { TZT_PROBE: 9601, ...o.env }, args: [...side.blank.args, ...(o.args || []), ...(o.first || [])], port: 9444, ...o.launch });
  for (let i = 0; i < 60; i++) { try { await probe('ids', 2000); break; } catch (e) { await sleep(500); } }
  return { name: 'Electron alone', br, ids: () => probe('ids'), open: u => probe('open&url=' + encodeURIComponent(u)), activate: id => probe('activate&id=' + id), close: id => probe('close&id=' + id),
    size: (w, h) => probe(`size&w=${w}&h=${h}`), live: async () => (await probe('windows')).contents.length, memory: () => memory(br) };
}
export async function openChrome(exe, o) {
  const br = launch({ exe, args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), '--window-size=1366,768', ...(o.args || []), ...(o.first || [])], port: 9444, other: true });
  await br.firstPage(); const root = await connect(await (await fetch('http://127.0.0.1:9444/json/version')).json());
  const pages = async () => (await br.targets()).filter(t => t.type === 'page').map(t => t.id), order = [];   // (Chrome lists them as they were last used)
  const ids = async () => { const now = await pages(); for (const x of now) if (!order.includes(x)) order.push(x); return order.filter(x => now.includes(x)); };
  await ids();
  return { name: 'Chrome', br, ids, open: async u => { const r = await root.send('Target.createTarget', { url: u }); order.push(r.result.targetId); }, activate: id => root.send('Target.activateTarget', { targetId: id }), close: id => root.send('Target.closeTarget', { targetId: id }),
    size: async (w, h) => { const [t] = await ids(), b = await root.send('Browser.getWindowForTarget', { targetId: t }); await root.send('Browser.setWindowBounds', { windowId: b.result.windowId, bounds: { width: w, height: h } }); },
    live: async () => (await ids()).length, memory: () => memory(br) };
}

/* about ten minutes of use. st: { at, round, left: [], still: [], woken } goes on from round to round */
export async function round(app, site, st, { over = () => false, quick = 1 } = {}) {
  const { br, ids } = app, nap = ms => sleep(ms / quick), start = await ids();
  const video = `${site.url}/video.mp4?${st.round}`; await app.open(video); await sleep(5000);
  await playVideo(br, video).then(v => v.close(), e => st.still.push(`round ${st.round}: ${e.message}`));
  for (let i = 0; i < 30 && !over(); i++) {
    await app.open(i % 2 ? REAL[st.at++ % REAL.length] : `${site.url}/${i % 10 === 4 ? 'news' : 'p' + (i % 10)}?${st.at++}`); await nap(i % 5 === 4 ? 25000 : 6000);
    const open = (await ids()).filter(x => !start.includes(x)); if (i % 5 === 4) for (const x of open.slice(1, 4)) await app.close(x);
  }
  await app.open(`${site.url}/big.bin?mb=60`); await sleep(5000);
  // (every fourth round the ones left alone since the first are opened too: they have gone to sleep, and this wakes them)
  const wake = st.round % 4 === 3, was = await app.live(), all = (await ids()).filter(x => wake || !st.left.includes(x)); for (let i = 0; i < 40; i++) { await app.activate(all[i % all.length]); await sleep(150); }
  st.woken += Math.max(0, await app.live() - was);
  for (const [w, h] of [[900, 700], [1366, 768], [1700, 950], [1366, 768]]) { await app.size(w, h); await sleep(1500); }
  await app.activate(start[0]); await nap(60000); if (!await stillPlays(br, video)) st.still.push(`round ${st.round}: it had stopped by the end`);
  const others = (await ids()).filter(x => x !== start[0]); if (st.round++ % 4 === 0) st.left = others.slice(-8);   // (8 stay, and are left alone until they sleep)
  for (const x of others) if (!st.left.includes(x)) await app.close(x);
}
