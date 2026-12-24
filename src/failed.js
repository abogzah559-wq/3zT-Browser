'use strict';
/* A page that did not open says why, in 3zT's look, with a button to try again. It is drawn in Chromium's own empty error
   page, so the address, "Back" and "Reload" stay those of the page that was wanted. */
const fs = require('fs');
const path = require('path');
const { settings, T } = require('./settings');

// what happened (Chromium's net error) and what to do about it
function why(code) {
  if (code === -106) return [T('ما فيه إنترنت', 'No internet connection'), T('تأكد من الواي فاي أو السلك. إذا رجع الإنترنت تفتح الصفحة لحالها.', 'Check the Wi-Fi or the cable. The page opens by itself when the connection is back.')];
  if (code === -105 || code === -137 || code === -300) return [T('ما لقينا هذا الموقع', 'This site could not be found'), T('تأكد إن العنوان مكتوب صح.', 'Check the address for a typing mistake.')];
  if (code === -7 || code === -118) return [T('الموقع تأخر وما رد', 'The site took too long to answer'), T('يمكن عليه ضغط أو الإنترنت بطيء. جرّب بعد شوي.', 'It may be busy, or the connection slow. Try again in a moment.')];
  if ((code <= -200 && code > -300) || code === -107 || code === -113) return [T('الاتصال بهذا الموقع غير آمن', 'The connection to this site is not secure'), T('أوقف 3zT الاتصال عشان ما يطّلع أحد على اللي ترسله له.', '3zT stopped the connection so that nobody can see what you send to it.')];
  if (code === -20) return [T('هذي الصفحة محجوبة', 'This page is blocked'), T('حجبها مانع الإعلانات أو إضافة.', 'The ad blocker or an extension blocked it.')];
  if (code === -310) return [T('الموقع يحوّلك بدون نهاية', 'The site sends you around in circles'), T('جرّب تمسح الكوكيز حقته.', 'Clearing its cookies may help.')];
  if (code === -6) return [T('الملف مو موجود', 'The file is not there'), T('يمكن انحذف أو انتقل.', 'It may have been moved or deleted.')];
  return [T('الموقع ما رد', 'The site did not answer'), T('يمكن متوقف الحين. جرّب بعد شوي.', 'It may be down. Try again in a moment.')];
}

let css = '';
function draw(p) {
  if (location.href !== 'chrome-error://chromewebdata/') return;   // (another page is there by now)
  const add = (to, tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; to.appendChild(e); return e; };
  Object.assign(document.documentElement, { lang: p.lang, dir: p.lang === 'ar' ? 'rtl' : 'ltr' }); document.title = p.title;
  document.head.replaceChildren(); document.body.replaceChildren(); document.body.removeAttribute('style'); add(document.head, 'style', p.css);
  const box = add(document.body, 'main'), again = () => location.replace(p.url);
  add(box, 'h1', p.why[0]); add(box, 'p', p.why[1]); add(box, 'p', p.url, 'url').dir = 'ltr';
  const b = add(box, 'button', p.again, 'main'); add(box, 'small', p.desc).dir = 'ltr';
  if (p.offline) addEventListener('online', again);
  if (!/^file:/i.test(p.url)) b.onclick = again; else return new Promise(done => { b.onclick = () => done(true); });   // (this page may not open a file: the browser does)
}
module.exports = (wc, code, desc, url) => {
  css = css || ['tokens', 'failed'].map(n => fs.readFileSync(path.join(__dirname, 'ui', n + '.css'), 'utf8')).join('\n');
  const p = { why: why(code), url, desc, css, lang: settings.data.lang === 'en' ? 'en' : 'ar', title: T('تعذّر فتح الصفحة', 'Could not open page'), again: T('جرّب مرة ثانية', 'Try again'), offline: code === -106 };
  wc.executeJavaScript(`(${draw})(${JSON.stringify(p)})`).then(go => { if (go && !wc.isDestroyed()) return wc.loadURL(url); }).catch(() => {});
};
