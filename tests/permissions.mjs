// What a website may use, without the browser: every name Electron asks about or checks, the question in the bar, the
// devices picked for a site, private windows, and writing to files a site was given.
//   node tests/permissions.mjs
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { sleep } from './lib/browser.mjs';
import { ok, report } from './lib/report.mjs';

const require = createRequire(import.meta.url), load = Module._load, normal = {};
Module._load = (name, ...a) => (name === 'electron' ? { session: { defaultSession: normal }, webContents: { fromFrame: f => f.wc, getAllWebContents: () => small } } : load(name, ...a));
const { Permissions } = require('../src/permissions.js'), A = 'https://a.example', B = 'https://b.example', small = [];   // (small: windows of websites)

/* a browser with nothing in it but one window: its tabs, and what its bar was told */
function browser(perms = {}) {
  const said = [], tabs = [], w = { tabs, activeId: 0, active: () => tabs.find(t => t.id === w.activeId), pushState() {}, win: { isDestroyed: () => false }, ui: { webContents: { isDestroyed: () => false, send: (what, x) => said.push([what, x]) } } };
  const P = new Permissions({ settings: { data: { perms }, save() {} }, onChange() {}, tabs: () => tabs, tabOf: wc => wc.tab, partOf: t => (t && t.part) || null, partOfSession: s => s.part, listens: () => false, pastes: wc => !!wc.downloader });
  const doors = (ses = normal) => { const d = {}; for (const k of ['PermissionRequest', 'PermissionCheck', 'DevicePermission']) ses[`set${k}Handler`] = f => { d[k] = f; }; ses.on = (k, f) => { d[k] = f; }; P.guard(ses); return d; };
  const tab = (url, part) => { const wc = { isDestroyed: () => false, getURL: () => url }, t = wc.tab = { id: tabs.length + 1, url, part, win: w, wc, view: { webContents: wc } }; wc.mainFrame = { url, origin: new URL(url).origin, wc }; tabs.push(t); if (!w.activeId) w.activeId = t.id; return t; };
  // what the bar asks now, and the answer to it
  const asked = () => { const up = w.permUp; return up ? up.q.kinds ? up.q.kinds.join() : up.q.kind : ''; }, say = async (choice, pick) => { P.finish(w.permUp, choice, pick); await sleep(300); };
  return { P, w, said, doors, tab, asked, say };
}

/* ---------- every name (Electron 45) ---------- */
{
  const free = 'display-capture fullscreen clipboard-sanitized-write pointerLock keyboardLock speaker-selection storage-access top-level-storage-access screen-wake-lock background-sync background-fetch payment-handler sensors local-network local-network-access loopback-network';
  const question = 'geolocation geolocation-approximate notifications clipboard-read midi midiSysex window-management idle-detection local-fonts';
  const never = 'ar automatic-fullscreen captured-surface-control deprecated-sync-clipboard-read hand-tracking mediaKeySystem nfc openExternal periodic-background-sync persistent-storage smart-card system-wake-lock vr web-app-installation web-printing unknown a-name-of-next-year';
  const wrong = [], one = async (name, check, request) => {
    const b = browser(), d = b.doors(), t = b.tab(A + '/'), got = d.PermissionCheck(t.wc, name, A, {}); let answer = 'asks'; d.PermissionRequest(t.wc, name, v => { answer = v; }, { requestingUrl: A + '/' }); await sleep(0);
    if (got !== check || answer !== request) wrong.push(`${name}: ${got}, ${answer}`);
  };
  for (const n of free.split(' ')) await one(n, true, true); for (const n of question.split(' ')) await one(n, false, 'asks'); for (const n of never.split(' ')) await one(n, false, false);
  ok('every name: given to all, asked about, or refused; one nobody knows is refused', !wrong.length, wrong.join('; '));
  const b = browser(), d = b.doors(); ok('the browser\'s own pages and those of extensions are as they were', d.PermissionCheck(null, 'mediaKeySystem', 'chrome-extension://x/', {}) === true && d.PermissionCheck(null, 'geolocation', 'chrome-extension://x/', {}) === false);
  const wc = { downloader: 1, isDestroyed: () => false, getURL: () => 'file:///media.html' }, told = {}; for (const n of ['clipboard-read', 'geolocation']) d.PermissionRequest(wc, n, v => { told[n] = v; }, {}); ok('"Paste" in the downloader reads the clipboard, and it gets nothing else', told['clipboard-read'] === true && told.geolocation === false);
}

/* ---------- the question ---------- */
{
  const b = browser(), d = b.doors(), first = b.tab(A + '/'), second = b.tab(B + '/'), got = [], want = (t, name, x = {}) => d.PermissionRequest(t.wc, name, v => got.push(v), { requestingUrl: t.url, ...x });
  want(second, 'geolocation'); await sleep(0); const early = b.asked(); b.w.activeId = 2; b.P.show(b.w); const then = b.asked(); b.w.activeId = 1; b.P.show(b.w); const away = b.asked(); b.w.activeId = 2; b.P.show(b.w);
  ok('the question of a page in the background waits for its page, and goes and comes with it', !early && then === 'geolocation' && !away && b.asked() === 'geolocation' && !got.length); await b.say('allow'); ok('and its answer reaches it', got.join() === 'true');
  b.w.activeId = 1; got.length = 0; for (let i = 0; i < 3; i++) want(first, 'notifications'); await sleep(0); await b.say('block'); await sleep(600); ok('one answer is enough for the same question three times', got.join() === 'false,false,false' && !b.asked(), got.join());
  got.length = 0; want(first, 'media', { mediaTypes: ['video', 'audio'] }); await sleep(0); const both = b.asked(); await b.say('allow'); want(first, 'media', { mediaTypes: ['audio'] }); await sleep(0); ok('camera and microphone are one question, and are remembered', both === 'camera,microphone' && got.join() === 'true,true', `${both}, ${got}`);
  got.length = 0; want(first, 'midi'); await sleep(0); b.P.cancel(first); await sleep(0); ok('a page that goes away takes its question along', got.join() === 'false' && !b.asked()); b.P.cancel(second);
  // looking whether the fonts are allowed is two checks at once, reading them is one
  const fonts = () => d.PermissionCheck(first.wc, 'local-fonts', A, {}); fonts(); fonts(); await sleep(150); const look = b.asked(); fonts(); await sleep(150); const read = b.asked(); await b.say('allow'); ok('reading the fonts asks, looking whether it may does not', !look && read === 'local-fonts' && fonts() === true, `${look || 'nothing'}, ${read}`);
}

/* ---------- devices ---------- */
{
  const b = browser(), d = b.doors(), t = b.tab(A + '/'), usb = n => ({ vendorId: 1, productId: n, serialNumber: 's' + n, productName: 'device ' + n, deviceId: 'd' + n }), may = (kind, device, origin = A) => d.DevicePermission({ deviceType: kind, origin, device });
  let given; d['select-usb-device']({ preventDefault() {} }, { frame: t.wc.mainFrame, deviceList: [usb(1), usb(2)] }, id => { given = id; }); await sleep(0); const q = b.asked(); await b.say('allow', 'd2');
  ok('a site gets the device that was picked, and no other one', q === 'usb' && given === 'd2' && may('usb', usb(2)) && !may('usb', usb(1)) && !may('usb', usb(2), B) && !may('hid', usb(2)), `${q}, ${given}`);
  d['select-serial-port']({ preventDefault() {} }, [{ portId: 'p', portName: 'COM7', displayName: 'a printer', vendorId: '5', productId: '6', serialNumber: '7' }], t.wc, id => { given = id; }); await sleep(0); await b.say('allow', 'p');
  ok('a serial port is the same one after a restart', given === 'p' && may('serial', { name: 'COM7', vendor_id: '5', product_id: '6', serial_number: '7' }) && !may('serial', { name: 'COM8', vendor_id: '5', product_id: '6', serial_number: '8' }), given);
  b.P.set(A, 'usb', 'block'); b.P.set(A, 'usb', 'allow'); ok('taking it back forgets the device', !may('usb', usb(2)));
}

/* ---------- private windows ---------- */
{
  const b = browser({ [A]: { geolocation: 'allow' } }), one = b.doors({ part: 'p1' }), all = b.doors(), t = b.tab(A + '/', 'p1');
  const own = one.PermissionCheck(null, 'geolocation', A, {}); one.PermissionRequest(t.wc, 'notifications', () => {}, { requestingUrl: A }); await sleep(0); await b.say('allow');
  ok('a private window has its own answers, and leaves none', own === false && one.PermissionCheck(null, 'notifications', A, {}) === true && all.PermissionCheck(null, 'notifications', A, {}) === false && all.PermissionCheck(null, 'geolocation', A, {}) === true);
  b.P.forgetPartition('p1'); ok('when it closes they are gone', one.PermissionCheck(null, 'notifications', A, {}) === false);
}

/* ---------- files a site was given ---------- */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '3zt-given-')), at = n => path.join(dir, n), b = browser(), d = b.doors(); b.tab(A + '/');
  fs.mkdirSync(at('in')); for (const n of ['in/a', 'one', 'two']) fs.writeFileSync(at(n), 'mine'); fs.writeFileSync(at('empty'), '');
  const write = (n, isDirectory = false, origin = A) => d.PermissionCheck(null, 'fileSystem', origin, { fileAccessType: 'writable', filePath: at(n), isDirectory });
  ok('reading what it was given asks nothing', d.PermissionCheck(null, 'fileSystem', A, { fileAccessType: 'readable', filePath: at('one') }) === true && !b.asked());
  ok('a new and an empty file can be written, also once something is in them', write('new') && write('empty') && !b.asked() && (fs.writeFileSync(at('empty'), 'x'), write('empty')));
  const no = [write('one'), write('two')], q = b.asked(); await b.say('allow'); ok('one with something in it only after a question; two at once are one question', !no.includes(true) && q === 'files' && write('one') && write('two') && !b.asked(), q);
  const other = write('in', true); await b.say('allow'); ok('an answer is for what was asked about; one for a folder is for what is in it', !other && write('in', true) && write('in/a') && !write('one', false, B)); b.P.cancel(b.w.tabs[0]);
  small.push({ getURL: () => B + '/pay', tab: b.w.tabs[0] }); const first = write('one', false, B), here = b.asked(); await b.say('allow'); ok('a site that is only in a small window asks in the tab that opened it', !first && here === 'files' && write('one', false, B), here);
  fs.writeFileSync(at('three'), 'mine'); write('three'); await b.say('block'); ok('"Block" stays', !write('three') && !write('one') && !write('new') && !b.asked()); fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(report('permissions'));
