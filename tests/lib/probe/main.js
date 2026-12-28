'use strict';
/*
 * Runs 3zT from source with counters around it, for measurements:
 *   electron tests/lib/probe <3zT source folder> [switches] [address]
 * 3zT itself carries no measuring code: everything is wrapped here, before its main.js is loaded.
 * http://127.0.0.1:TZT_PROBE/?do=read | reset | heap&file=… | windows | state | size&w=…&h=… answers with JSON.
 */
const { app, ipcMain, webContents, BaseWindow } = require('electron');
const fs = require('fs');
const http = require('http');
const path = require('path');
const v8 = require('v8');
const { monitorEventLoopDelay } = require('perf_hooks');

const target = path.resolve(process.argv.find((a, i) => i > 1 && !a.startsWith('--') && fs.existsSync(path.join(a, 'package.json'))));
const pkg = JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf8'));
app.setAppPath(target); app.setVersion(pkg.version);

const now = () => performance.now();
const T0 = performance.timeOrigin;
const loop = monitorEventLoopDelay({ resolution: 10 }); loop.enable();
let c;
const reset = () => { c = { at: Date.now(), ipc: {}, frames: {}, requests: {}, sent: {}, scripts: 0, writes: [], navigations: [], second: c ? c.second : [] }; loop.reset(); };
reset();
const add = (o, k, ms, n = 0) => { const x = o[k] || (o[k] = { n: 0, ms: 0, bytes: 0 }); x.n++; x.ms += ms; x.bytes += n; };

/* messages from pages: how many, how long the main process took, which ones made the page wait */
const on = ipcMain.on.bind(ipcMain);
ipcMain.on = (channel, fn) => on(channel, (e, ...args) => {
  const sync = !!Object.getOwnPropertyDescriptor(e, 'returnValue'), t = now();
  try { return fn(e, ...args); } finally {
    add(c.ipc, (sync ? 'sync ' : '') + channel, now() - t);
    if (sync) try { const f = e.senderFrame; add(c.frames, (f.parent ? 'frame ' : 'page ') + f.url.slice(0, 120) + ' #' + f.frameToken, now() - t); } catch (err) {}
  }
});
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, fn) => handle(channel, (e, ...args) => { const t = now(); try { return fn(e, ...args); } finally { add(c.ipc, 'invoke ' + channel, now() - t); } });

/* what 3zT does for every network request */
app.on('session-created', ses => {
  const wr = ses.webRequest;
  for (const m of ['onBeforeRequest', 'onBeforeSendHeaders', 'onSendHeaders', 'onHeadersReceived', 'onResponseStarted', 'onBeforeRedirect', 'onCompleted', 'onErrorOccurred']) {
    const orig = wr[m].bind(wr);
    wr[m] = (...a) => {
      const fn = a.pop();
      return orig(...a, fn && ((d, cb) => { const t = now(); try { return fn(d, cb); } finally { add(c.requests, `${m} ${/^(mainFrame|subFrame)$/.test(d.resourceType) ? 'navigation' : 'other'}`, now() - t); } }));
    };
  }
});

/* messages to 3zT's own pages (the toolbar above all) */
app.on('web-contents-created', (e, wc) => {
  const send = wc.send.bind(wc);
  wc.send = (channel, ...args) => {
    const where = /\/ui\/toolbar\.html/.test(wc.getURL()) ? 'toolbar ' : 'other ';
    let bytes = 0; try { bytes = v8.serialize(args).length; } catch (err) {}
    const t = now(); try { return send(channel, ...args); } finally { add(c.sent, where + channel, now() - t, bytes); }
  };
  const run = wc.executeJavaScript.bind(wc);
  wc.executeJavaScript = (code, ...a) => { if (/^https?:/.test(wc.getURL())) c.scripts += code.length; return run(code, ...a); };
  wc.on('did-start-navigation', d => { if (d.isMainFrame && !d.isSameDocument) c.navigations.push({ t: Date.now(), url: d.url.slice(0, 160) }); });
});

/* files written while everything waits */
for (const m of ['writeFileSync', 'appendFileSync', 'renameSync', 'copyFileSync']) {
  const orig = fs[m];
  fs[m] = (f, data, ...rest) => { const t = now(); try { return orig(f, data, ...rest); } finally { if (typeof f === 'string') c.writes.push({ m, file: path.basename(f), bytes: m.endsWith('FileSync') && data && data.length || 0, ms: now() - t, t: Date.now() }); } };
}

/* files of the profile another program holds (TZT_HELD=name,name): they cannot be read */
if (process.env.TZT_HELD) {
  const of = process.env.TZT_HELD.split(','), no = f => typeof f === 'string' && of.includes(path.basename(f)) && path.resolve(path.dirname(f)) === path.resolve(process.env.TZT_PROFILE);
  const busy = f => Object.assign(new Error('EBUSY: resource busy or locked, open ' + f), { code: 'EBUSY' }), sync = fs.readFileSync, one = fs.promises.readFile;
  fs.readFileSync = (f, ...a) => { if (no(f)) throw busy(f); return sync(f, ...a); }; fs.promises.readFile = async (f, ...a) => { if (no(f)) throw busy(f); return one(f, ...a); };
}

/* timers and observers of the page scripts: counted inside the preload, asked for when read */
const PRELOAD = `(() => { const n = {}; globalThis.__probe = n; const hit = k => { const key = (document.hidden ? 'hidden ' : 'visible ') + k; n[key] = (n[key] || 0) + 1; };
  const where = () => { const l = (new Error().stack || '').split('\\n')[3] || ''; return (/:(\\d+):\\d+\\)?$/.exec(l) || [])[1] || '?'; };
  for (const k of ['setInterval', 'setTimeout', 'requestAnimationFrame']) { const o = globalThis[k].bind(globalThis); globalThis[k] = (f, ...a) => { const w = where(); return typeof f === 'function' ? o((...x) => { hit(k + ' line ' + w); return f(...x); }, ...a) : o(f, ...a); }; }
  const MO = globalThis.MutationObserver; globalThis.MutationObserver = class extends MO { constructor(f) { const w = where(); super((...x) => { hit('MutationObserver line ' + w); return f(...x); }); } };
  const wf = require('electron').webFrame; for (const k of ['executeJavaScript', 'executeJavaScriptInIsolatedWorld']) { const o = wf[k].bind(wf); wf[k] = (...a) => { n.scriptBytes = (n.scriptBytes || 0) + (typeof a[0] === 'string' ? a[0].length : a[1].reduce((x, y) => x + y.code.length, 0)); return o(...a); }; }
  const t0 = n.t0 = performance.now(); queueMicrotask(() => { n.runMs = performance.now() - t0; });
  require('electron').ipcRenderer.on('probe:read', (e, id) => { require('electron').ipcRenderer.send('probe:answer', id, { url: location.href.slice(0, 160), hidden: document.hidden, n: { ...n } }); if (id < 0) for (const k in n) delete n[k]; });
})();`;
// (the page script is loaded by path: pages get a copy with the counters in front, made in the profile folder)
const electron = require('electron');
let preloadBytes = 0;
if (process.env.TZT_PROBE_PAGES) {
  const Module = require('module'), load = Module._load;
  function View(o = {}) {
    const p = o.webPreferences && o.webPreferences.preload;
    if (p && p.endsWith('preload-newtab.js')) {
      const copy = path.join(process.env.TZT_PROFILE, 'probe-preload.js');
      fs.mkdirSync(path.dirname(copy), { recursive: true });
      preloadBytes = fs.statSync(p).size;
      fs.writeFileSync(copy, PRELOAD.replace(/\n/g, ' ') + (process.env.TZT_PROBE_FIRST || '') + fs.readFileSync(p, 'utf8') + '\n;__probe.endMs = performance.now() - __probe.t0;');
      o = { ...o, webPreferences: { ...o.webPreferences, preload: copy } };
    }
    return new electron.WebContentsView(o);
  }
  View.prototype = electron.WebContentsView.prototype;
  const ours = new Proxy(electron, { get: (t, k) => (k === 'WebContentsView' ? View : t[k]) });
  Module._load = (name, ...a) => (name === 'electron' ? ours : load(name, ...a));
}
// FEATURES_ON, FEATURES_OFF: names of Chromium's features, besides those 3zT turns on and off itself
const add2 = app.commandLine.appendSwitch.bind(app.commandLine), MORE = { 'enable-features': process.env.FEATURES_ON, 'disable-features': process.env.FEATURES_OFF };
app.commandLine.appendSwitch = (k, v) => add2(k, ...(MORE[k] ? [`${v},${MORE[k]}`] : v === undefined ? [] : [v]));
if (process.env.TZT_PROBE_CLEAR) {   // (the flush "clear")
  const f = path.join(process.env.TZT_PROFILE, 'probe-clear.js'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, "const { ipcRenderer, webFrame } = require('electron'); ipcRenderer.on('probe:clear', () => webFrame.clearCache()); ipcRenderer.on('probe:blink', () => ipcRenderer.send('probe:blink', process.getBlinkMemoryInfo()));");
  app.on('session-created', s => s.registerPreloadScript({ type: 'frame', filePath: f }));
}
let answers = null;
on('probe:answer', (e, id, a) => { if (answers) answers.push(a); });
async function pages(clear) {
  answers = [];
  for (const wc of webContents.getAllWebContents()) for (const f of wc.mainFrame ? wc.mainFrame.framesInSubtree : []) try { f.send('probe:read', clear ? -1 : 1); } catch (e) {}
  await new Promise(r => setTimeout(r, 500));
  const a = answers; answers = null; return a;
}

app.on('second-instance', () => c.second.push(Date.now()));

/* what the system is asked for: written down, not done. The windows to choose a file answer with ?do=choose&open=…&save=… */
const asked = [], choose = {};
electron.dialog.showOpenDialog = async (...a) => { asked.push('open'); return { canceled: !choose.open, filePaths: choose.open ? [choose.open] : [] }; };
electron.dialog.showSaveDialog = async (...a) => { asked.push('save'); return { canceled: !choose.save, filePath: choose.save || '' }; };
// (a page's own message: closed at once, with its box to end the rest ticked, if it has one)
electron.dialog.showMessageBox = async (...x) => { const o = x.at(-1); asked.push(`message ${o.message} ${o.checkboxLabel || ''}`.trim()); return { response: 0, checkboxChecked: !!o.checkboxLabel }; };
app.on('web-contents-created', (e, wc) => { wc.print = () => { asked.push('print ' + wc.getURL()); }; });
electron.shell.openExternal = async url => { asked.push('external ' + url); };

let cover;
const ms = v => Math.max(0, v / 1e6 - 10);   // (the timer itself runs every 10 ms)
const DO = {
  read: async () => ({ ...c, started: T0, preloadBytes, for: Date.now() - c.at, loop: { p50: ms(loop.percentile(50)), p99: ms(loop.percentile(99)), max: ms(loop.max) }, heap: v8.getHeapStatistics().used_heap_size, room: v8.getHeapStatistics().total_physical_size, processes: app.getAppMetrics().map(p => ({ pid: p.pid, type: p.type, name: p.name || p.serviceName || '', privateKB: p.memory.privateBytes, workingSetKB: p.memory.workingSetSize })), pages: await pages() }),
  reset: async () => { reset(); await pages(true); return {}; },
  // everything that is listened to for as long as the browser runs, and what is open
  listeners: () => {
    const { nativeTheme, powerMonitor, screen, session } = electron, count = o => o.eventNames().reduce((a, e) => a + o.listenerCount(e), 0);
    global.gc && global.gc();
    return { app: count(app), ipcMain: count(ipcMain), nativeTheme: count(nativeTheme), powerMonitor: count(powerMonitor), screen: count(screen), session: count(session.defaultSession), process: count(process),
      contents: webContents.getAllWebContents().length, windows: BaseWindow.getAllWindows().length, heap: Math.round(v8.getHeapStatistics().used_heap_size / 104857.6) / 10 };
  },
  // the same, with what Node waits for and what it holds (tests/left.mjs)
  alive: () => ({ ...DO.listeners(), waiting: process.getActiveResourcesInfo().reduce((o, k) => (o[k] = (o[k] || 0) + 1, o), {}), memory: process.memoryUsage() }),
  // how long nobody has touched the computer, as the browser is told: s seconds ago, and counting (below 0: somebody is there)
  idle: q => { const from = Date.now() - 1000 * q.get('s'); electron.powerMonitor.getSystemIdleTime = () => Math.max(0, Math.floor((Date.now() - from) / 1000)); return {}; },
  // where the mouse is, as the browser is told
  cursor: q => { const p = { x: +q.get('x'), y: +q.get('y') }; electron.screen.getCursorScreenPoint = () => p; return { ...p, area: electron.screen.getDisplayNearestPoint(p).workArea, all: electron.screen.getDisplayNearestPoint(p).bounds }; },
  // one way to give memory back, by itself (tests/left.mjs)
  flush: async q => {
    const { session } = electron, ses = [session.defaultSession, session.fromPartition('tzt-ui')], all = webContents.getAllWebContents(), cdp = async (wc, m, p) => { try { wc.debugger.attach('1.3'); try { await wc.debugger.sendCommand(m, p); } finally { wc.debugger.detach(); } return 'done'; } catch (e) { return e.message; } };
    const how = q.get('how');
    if (how === 'critical' || how === 'moderate') return { how, r: await cdp(all[0], 'Memory.simulatePressureNotification', { level: how }) };
    if (how === 'connections') for (const s of ses) await s.closeAllConnections();
    if (how === 'names') for (const s of ses) await s.clearHostResolverCache();
    if (how === 'code') for (const s of ses) await s.clearCodeCaches({});
    if (how === 'auth') for (const s of ses) await s.clearAuthCache();
    if (how === 'pages') for (const wc of all) for (const f of wc.mainFrame.framesInSubtree) f.executeJavaScript('0');
    if (how === 'js') for (const wc of all) await cdp(wc, 'HeapProfiler.collectGarbage');
    if (how === 'clear') for (const wc of all) wc.send('probe:clear');
    if (how === 'kill') return { how, killed: app.getAppMetrics().filter(p => /Audio|VideoCapture/.test(p.serviceName)).map(p => { process.kill(p.pid); return p.serviceName; }) };
    return { how };
  },
  // a setting of its own for every session that is kept in memory
  language: q => { const { session } = electron, all = new Set(webContents.getAllWebContents().map(w => w.session)); all.delete(session.defaultSession); for (const s of all) s.setSpellCheckerLanguages([q.get('is')]); return { sessions: all.size }; },
  // the bar's DOM memory, as Chromium counts it (with TZT_PROBE_CLEAR)
  blink: () => new Promise(done => { ipcMain.once('probe:blink', (e, b) => done(b)); webContents.getAllWebContents().find(w => /ui\/toolbar\.html/.test(w.getURL())).send('probe:blink'); }),
  heap: q => { global.gc && global.gc(); return { file: v8.writeHeapSnapshot(q.get('file')) }; },
  // how long the browser stood still for each change of the whole screen since the last time it was asked
  'whole-times': () => { if (!BaseWindow.prototype.timed) { BaseWindow.prototype.timed = []; const was = BaseWindow.prototype.setFullScreen; BaseWindow.prototype.setFullScreen = function (on) { const t = Date.now(); was.call(this, on); BaseWindow.prototype.timed.push([on ? 'into' : 'out', Date.now() - t]); }; } return BaseWindow.prototype.timed.splice(0); },
  windows: () => ({ windows: BaseWindow.getAllWindows().map(w => ({ visible: w.isVisible(), bounds: w.getBounds(), title: w.getTitle() })), contents: webContents.getAllWebContents().map(w => ({ type: w.getType(), pid: w.getOSProcessId(), url: w.getURL().slice(0, 160) })) }),
  // what Windows tells every window when it shuts down (what=query-session-end | session-end). end=1: and it ends the browser there
  shutdown: q => { for (const w of BaseWindow.getAllWindows()) w.emit(q.get('what'), { preventDefault() {} }); if (q.get('end')) process.kill(process.pid, 'SIGKILL'); return {}; },
  // what the browser goes through when it closes is written into this file
  closing: q => { for (const k of ['before-quit', 'will-quit', 'quit']) app.on(k, () => fs.appendFileSync(q.get('file'), k + ' ')); return {}; },
  // one window, by its number in `state`: what=close | minimize | maximize | unmaximize | restore | focus | full | whole
  win: q => { const w = BaseWindow.fromId(+q.get('id')), what = q.get('what'); if (what === 'full' || what === 'whole') w.setFullScreen(what === 'full'); else w[what](); return {}; },
  choose: q => { choose.open = q.get('open') || ''; choose.save = q.get('save') || ''; return {}; },
  // every window and page as it is now, and what the system was asked for
  state: () => ({ asked, windows: BaseWindow.getAllWindows().filter(w => w.isVisible() || w.isMinimized()).map(w => ({ id: w.id, bounds: w.getBounds(), normal: w.getNormalBounds(), views: w.contentView.children.map(v => v.getBounds()), full: w.isFullScreen(), max: w.isMaximized(), min: w.isMinimized(), focused: w.isFocused(), top: w.getContentBounds().y - w.getBounds().y, menu: w.isMenuBarVisible(), small: !!w.webContents, url: w.webContents ? w.webContents.getURL() : '' })),
    pages: webContents.getAllWebContents().map(w => ({ id: w.id, url: w.getURL(), zoom: Math.round(100 * w.getZoomFactor()), tools: w.isDevToolsOpened(), focused: w.isFocused(), loading: w.isLoading() })) }),
  // the browser's window put away, or another one over all of it (on=0: gone again)
  minimise: q => { const w = BaseWindow.getAllWindows().find(x => x.isVisible() || x.isMinimized()); if (q.get('on') === '0') { w.restore(); w.focus(); } else w.minimize(); return {}; },
  cover: q => {
    if (q.get('on') === '0') { cover.destroy(); return {}; }
    const w = BaseWindow.getAllWindows().find(x => x.isVisible()), { workArea } = electron.screen.getDisplayMatching(w.getBounds());
    cover = new BaseWindow({ ...workArea, frame: false, backgroundColor: '#336699', show: false }); cover.setBounds(workArea); cover.show(); return { cover: cover.getBounds(), browser: w.getBounds() };
  },
  size: q => { const w = BaseWindow.getAllWindows().find(x => x.isVisible()); w.setSize(+q.get('w'), +q.get('h')); return w.getBounds(); }
};
if (process.env.TZT_PROBE) http.createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').searchParams;
  r.setHeader('Connection', 'close');   // (a test that stands still for seconds would write into a connection that is no longer there)
  try { r.end(JSON.stringify(await DO[p.get('do')](p))); } catch (e) { r.statusCode = 500; r.end(JSON.stringify({ error: e.stack })); }
}).listen(+process.env.TZT_PROBE, '127.0.0.1').on('error', () => {});

require(path.join(target, pkg.main));
