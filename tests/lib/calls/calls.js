'use strict';
// which statement of the start takes how much of the main process's own memory (Windows)
const electron = require('electron'), { app } = electron, fs = require('fs'), path = require('path'), Module = require('module');
const out = path.join(process.env.TZT_PROFILE, 'calls.txt'); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, '');
const t0 = Date.now(), priv = () => { const m = app.getAppMetrics().find(p => p.type === 'Browser').memory; return (m.privateBytes ?? m.workingSetSize) / 1024; };
const LEAST = +process.env.LEAST || .7; let depth = 0;
const log = (what, a, b) => { fs.appendFileSync(out, `${String(Date.now() - t0).padStart(6)} ms ${b.toFixed(1).padStart(6)} MB ${(b - a >= 0 ? '+' : '') + (b - a).toFixed(1)} ${'  '.repeat(depth)}${what}\n`); };
const around = (what, f) => function (...a) { const m = priv(); depth++; try { return new.target ? Reflect.construct(f, a, new.target === undefined ? f : new.target) : f.apply(this, a); } finally { depth--; const n = priv(); if (Math.abs(n - m) >= LEAST) log(what + ' ' + (new Error().stack.split('\n')[2] || '').trim().replace(/.*[\\/]/, ''), m, n); } };
log('begins', 0, priv());
const load = Module._load; Module._load = function (r, ...x) { const m = priv(); depth++; try { return load.call(this, r, ...x); } finally { depth--; const n = priv(); if (n - m >= LEAST) log('require ' + r.slice(-40), m, n); } };
// functions of Electron's objects, and what they answer
const seen = new Set(), wrap = (o, name) => { if (!o || seen.has(o)) return; seen.add(o); for (const k of new Set([...Object.getOwnPropertyNames(o), ...Object.getOwnPropertyNames(Object.getPrototypeOf(o) || {})])) { if (/^(constructor|getAppMetrics|on|once|emit|off|removeListener|addListener|listenerCount|isDestroyed|eventNames)$/.test(k)) continue; let d; try { d = Object.getOwnPropertyDescriptor(o, k) || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(o), k); } catch (e) { continue; } if (d && typeof d.value === 'function' && !/^class/.test(Function.prototype.toString.call(d.value))) try { o[k] = around(name + '.' + k, d.value); } catch (e) {} } };
for (const k of ['app', 'nativeTheme', 'nativeImage', 'safeStorage', 'net', 'protocol', 'shell', 'powerMonitor', 'desktopCapturer', 'systemPreferences', 'screen', 'clipboard', 'Menu']) if (k !== 'screen' && k !== 'powerMonitor') try { wrap(electron[k], k); } catch (e) {}
for (const k of ['BaseWindow', 'BrowserWindow', 'WebContentsView', 'View', 'ImageView']) { const p = electron[k] && electron[k].prototype; if (p) for (const n of Object.getOwnPropertyNames(p)) { const d = Object.getOwnPropertyDescriptor(p, n); if (typeof d.value === 'function' && n !== 'constructor') try { p[n] = around(k + '#' + n, d.value); } catch (e) {} } }
app.on('session-created', s => { wrap(s, 'session'); try { wrap(s.webRequest, 'webRequest'); wrap(s.extensions, 'extensions'); } catch (e) {} });
app.on('web-contents-created', (e, wc) => { const m = priv(); log('web-contents-created', m, m); wrap(wc, 'wc'); });
app.on('browser-window-created', () => { const m = priv(); log('browser-window-created', m, m); });
for (const e of ['will-finish-launching', 'ready']) app.once(e, () => { const m = priv(); log('app ' + e, m, m); });
let last = priv(); const tick = () => { const m = priv(); if (Math.abs(m - last) >= LEAST) { log('(in between)', last, m); last = m; } }; const iv = setInterval(tick, 20); setTimeout(() => { clearInterval(iv); const m = priv(); log('ends', m, m); }, 20000);
// each part of ipcMain and of the timers, too
const t = path.resolve(process.argv.slice(1).filter(a => !a.startsWith('-') && fs.existsSync(path.join(a, 'package.json')))[1] || process.env.TARGET);
const pkg = require(path.join(t, 'package.json')); app.setAppPath(t); app.setName(pkg.productName || pkg.name); app.setVersion(pkg.version); require(path.join(t, pkg.main));
