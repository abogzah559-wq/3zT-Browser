'use strict';
/* what 3zT's own pages have in common (downloads, history, passwords, settings, tasks, the downloader) */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let lang = 'ar';
const L = (ar, en) => (lang === 'en' ? en : ar);
// in Arabic one and two stand without the number, and three to ten have a word of their own
const count = (n, one, two, few, many) => (+n === 1 ? one : +n === 2 ? two : `${n} ${n >= 3 && n < 11 ? few : many}`);
function setLang(l) { lang = l || 'ar'; document.documentElement.lang = lang; document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl'; }
const fileUrl = p => 'file:///' + String(p).replace(/\\/g, '/').split('/').map((s, i) => (i === 0 && /^[A-Za-z]:$/.test(s) ? s : encodeURIComponent(s))).join('/');
// seconds as 1:02:03.4
const fmt = s => { s = Math.round(Math.max(0, +s || 0) * 10) / 10; const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + x.toFixed(1).padStart(4, '0'); };
// a question before something that cannot be taken back (ui/ask.js)
const sure = async (title, ok) => (await ask({ title, ok, cancel: L('إلغاء', 'Cancel'), risky: true })).ok;
// (what is pressed like a button and is none, with the keyboard)
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button]')) { e.preventDefault(); e.target.click(); } });
/* `draw` in the browser's language, now and when it changes */
function speak(draw) { for (const on of [f => tzt.getLang().then(f), tzt.onLang]) on(l => { setLang(l); draw(); }); }
