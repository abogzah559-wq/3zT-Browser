'use strict';
/* what 3zT's own pages have in common (downloads, history, passwords, settings, tasks, the downloader) */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let lang = 'ar';
const L = (ar, en) => (lang === 'en' ? en : ar);
// in Arabic one and two stand without the number, and three to ten have a word of their own
const count = (n, one, two, few, many) => (+n === 1 ? one : +n === 2 ? two : `${n} ${n >= 3 && n < 11 ? few : many}`);
function setLang(l) { lang = l || 'ar'; document.documentElement.lang = lang; document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl'; }
// a question before something that cannot be taken back (ui/ask.js)
const sure = async (title, ok) => (await ask({ title, ok, cancel: L('إلغاء', 'Cancel'), risky: true })).ok;
/* `draw` in the browser's language, now and when it changes */
function speak(draw) { for (const on of [f => tzt.getLang().then(f), tzt.onLang]) on(l => { setLang(l); draw(); }); }
