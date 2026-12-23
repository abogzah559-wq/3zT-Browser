'use strict';
/* what 3zT's own pages have in common (downloads, history, passwords, settings, tasks, the downloader) */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let lang = 'ar';
const L = (ar, en) => (lang === 'en' ? en : ar);
function setLang(l) { lang = l || 'ar'; document.documentElement.lang = lang; document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl'; }
/* `draw` in the browser's language, now and when it changes */
function speak(draw) { for (const on of [f => tzt.getLang().then(f), tzt.onLang]) on(l => { setLang(l); draw(); }); }
