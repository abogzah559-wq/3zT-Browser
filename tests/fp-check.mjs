// What a website can read about the browser (the things bot checks compare with a real Chrome), for 3zT and for
// Google Chrome on the same machine, so a difference that gives 3zT away can be found.
//   node tests/fp-check.mjs <label> <browser.exe>
import { sleep, launch, connect, freshProfile } from './lib/browser.mjs';

const [label, exe] = process.argv.slice(2);
const is3zt = /^3zt$/i.test(label);
const FP = `(async () => {
  const o = {};
  const t = (k, f) => { try { o[k] = f(); } catch (e) { o[k] = 'ERR ' + e.message; } };
  t('ua', () => navigator.userAgent);
  t('brands', () => JSON.stringify(navigator.userAgentData && navigator.userAgentData.brands));
  try { o.high = JSON.stringify(await navigator.userAgentData.getHighEntropyValues(['platformVersion', 'architecture', 'bitness', 'model', 'fullVersionList', 'uaFullVersion', 'wow64', 'formFactors'])); } catch (e) { o.high = 'ERR ' + e.message; }
  t('webdriver', () => navigator.webdriver);
  t('languages', () => navigator.languages.join(','));
  t('plugins', () => [...navigator.plugins].map(p => p.name).join('|'));
  t('mimeTypes', () => navigator.mimeTypes.length);
  t('pdfViewerEnabled', () => navigator.pdfViewerEnabled);
  t('hardwareConcurrency', () => navigator.hardwareConcurrency);
  t('deviceMemory', () => navigator.deviceMemory);
  t('vendor', () => navigator.vendor);
  t('platform', () => navigator.platform);
  t('doNotTrack', () => navigator.doNotTrack);
  t('globalPrivacyControl', () => navigator.globalPrivacyControl);
  t('chromeKeys', () => typeof window.chrome + ' ' + (window.chrome ? Object.keys(window.chrome).sort().join(',') : ''));
  t('chromeApp', () => window.chrome && window.chrome.app ? Object.keys(window.chrome.app).join(',') : 'none');
  t('chromeRuntime', () => window.chrome && window.chrome.runtime ? Object.keys(window.chrome.runtime).length : 'none');
  t('csi', () => window.chrome && typeof window.chrome.csi);
  t('loadTimes', () => window.chrome && typeof window.chrome.loadTimes);
  t('process', () => typeof window.process + ' ' + typeof window.require + ' ' + typeof window.module);
  t('notification', () => typeof Notification !== 'undefined' ? Notification.permission : 'none');
  try { o.permNotif = (await navigator.permissions.query({ name: 'notifications' })).state; } catch (e) { o.permNotif = 'ERR ' + e.message; }
  t('fnToString', () => Function.prototype.toString.toString() + ' / ' + HTMLCanvasElement.prototype.toDataURL.toString());
  t('screen', () => [screen.width, screen.height, screen.availWidth, screen.availHeight, screen.colorDepth, devicePixelRatio, outerWidth, outerHeight, innerWidth, innerHeight].join(','));
  t('webgl', () => { const g = document.createElement('canvas').getContext('webgl'); const d = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(d.UNMASKED_VENDOR_WEBGL) + ' | ' + g.getParameter(d.UNMASKED_RENDERER_WEBGL); });
  t('connection', () => navigator.connection ? navigator.connection.effectiveType + ' ' + navigator.connection.rtt : 'none');
  t('speech', () => typeof speechSynthesis);
  t('mediaDevices', () => typeof navigator.mediaDevices);
  t('getBattery', () => typeof navigator.getBattery);
  t('bluetooth', () => typeof navigator.bluetooth + ' ' + typeof navigator.usb + ' ' + typeof navigator.hid + ' ' + typeof navigator.serial);
  t('share', () => typeof navigator.share + ' ' + typeof navigator.contacts);
  t('intl', () => Intl.DateTimeFormat().resolvedOptions().timeZone + ' ' + Intl.DateTimeFormat().resolvedOptions().locale);
  t('windowKeys', () => Object.getOwnPropertyNames(window).filter(k => !/^on/.test(k)).length);
  t('extraGlobals', () => Object.getOwnPropertyNames(window).filter(k => /^(__|tzt|electron|process|require|Buffer|global)/i.test(k)).join(','));
  t('docKeys', () => Object.keys(document).join(','));
  t('stackLen', () => { let d = 0; const f = () => { d++; f(); }; try { f(); } catch (e) {} return d; });
  return o;
})()`;
async function main() {
  if (is3zt) freshProfile();
  const br = launch({ exe, port: 9420, other: !is3zt, args: is3zt ? [] : ['--window-size=1366,860', 'about:blank'] });
  try {
    const page = await br.firstPage();
    await sleep(8000);
    const c = await connect(page);
    await c.send('Page.enable');
    const heads = [];
    await c.send('Network.enable');
    c.on(d => { if (d.method === 'Network.requestWillBeSentExtraInfo' && heads.length < 1) heads.push(d.params.headers); });
    await c.send('Page.navigate', { url: 'https://www.example.com/' });
    await sleep(5000);
    console.log('FPJSON ' + JSON.stringify({ label, fp: await c.ev(FP), headers: heads[0] || null }));
    c.close();
  } finally { await br.stop(); }
}
main().catch(e => { console.log('::error::' + e.stack); process.exit(1); });
