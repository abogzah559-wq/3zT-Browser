/* ================= loading ahead: the page of the link under the mouse, on the same website =================
   Asked for when the mouse has rested on the link for a moment, or presses it, and opened from memory when it is
   clicked. One at a time: another link takes the place of the one before. Chromium does the loading ("speculation
   rules"), so a page that may not be stored is good for it too, and nothing in it runs before it is opened. */
(function ({ webFrame, ipcRenderer }, { wait }, first) {
  const WORLD = 1203;   // (with a policy of its own: many websites allow no script element but theirs)
  webFrame.setIsolatedWorldInfo(WORLD, { name: 'ahead', securityOrigin: location.origin, csp: "script-src 'unsafe-inline'" });
  /* Asking for some addresses does something: never without a click. What gives them away: a word anywhere in them, also
     inside another ("logoutUser"), or a word that says nothing in the name of an article ("how-to-buy-a-used-car") but
     does in a short one ("mark-read/9") */
  const DOES = /(log|sign)[-_ ]?(in|out|off|on|up)|delet|remov|subscri|add[-_ ]?to|cart|basket|token|csrf|nonce/i;
  const SHORT = /^((buy|order|pay|vote|like|unlike|flag|hide|save|add|edit|new|create|update|set|reset|clear|del|undo|mark|join|leave|print|share|send|reply|actions?|do|cmd|op|auth|oauth|sso|session|switch|toggle|on|off|start|stop|run|close|dismiss|block|mute|pin|rate|lang|language|locale|currency|theme|out|go|goto|away|exit|link|url|redir|r|click|track)$|(up|down)vote|checkout|purchas|favou?rit|bookmark|(un)?follow|report$|confirm|cancel|accept|approv|reject|(de)?activat|enabl|disabl|verif|download|export|(un)?install|upload|reboot|restart|shutdown|redirect)/;
  const ARABIC = /خروج|دخول|تسجيل|حذف|إزالة|ازالة|إلغاء|الغاء|إضافة|اضافة|سلة|شراء|متابعة|إعجاب|اعجاب|تصويت|تأكيد|تاكيد|إبلاغ|تحميل|تنزيل|اللغة/;
  const FILE = /\.(zip|exe|msi|rar|7z|gz|dmg|apk|pdf|docx?|xlsx?|pptx?|mp3|mp4|mkv|iso|csv|xml|json|jpe?g|png|gif|webp|svg)$/i;
  const does = text => DOES.test(text) || text.split(/[/?&=;]/).some(part => {
    const words = part.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^\p{L}]+/u).filter(Boolean); return words.length < 5 && (words.some(w => SHORT.test(w)) || ARABIC.test(part)); });
  // the same page in another language: many websites keep the one that was asked for last
  const TONGUE = /^\/(ar|en|fr|de|es|it|pt|ru|tr|fa|ur|hi|zh|ja|ko|nl|sv|pl|id|ms|he|el|uk|cs|ro|hu|da|fi|no|vi|th|bn)([-_][a-z]{2,4})?(?=\/|$)/i, tongue = path => (path.match(TONGUE) || [''])[0].toLowerCase();
  const here = () => location.href.split('#')[0];
  function good(a) {
    let u, words; try { u = new URL(a.href); words = decodeURIComponent(u.pathname + u.search); } catch (e) { return ''; }
    if (u.origin !== location.origin || FILE.test(u.pathname) || does(words) || tongue(u.pathname) !== tongue(location.pathname)) return '';
    if ((a.target && a.target !== '_self') || a.hasAttribute('download') || a.hasAttribute('onclick') || a.hasAttribute('hreflang') || a.relList.contains('nofollow') || a.getAttribute('role') === 'button' || a.dataset.method || a.dataset.confirm) return '';
    const says = (a.textContent.trim() || a.title || a.getAttribute('aria-label') || '').slice(0, 60); if (says.length < 30 && does(says)) return '';
    u.hash = ''; return u.href === here() ? '' : u.href;
  }
  let now = '', timer = 0, off = false, owns = 0;
  const put = url => {
    if (off || url === now) return;
    now = url; const rules = url ? JSON.stringify({ prefetch: [{ source: 'list', urls: [url], eagerness: 'immediate' }] }) : '';
    webFrame.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `{ if (self.rule) self.rule.remove(); const s = self.rule = document.createElement('script'); s.type = 'speculationrules'; s.textContent = ${JSON.stringify(rules)}; if (s.textContent) document.head.append(s); }` }]).catch(() => {});
  };
  const link = e => (e.target && e.target.closest ? e.target.closest('a[href]') : null);
  const rest = a => { clearTimeout(timer); const url = a && good(a); if (url) timer = setTimeout(put, wait, url); };
  addEventListener('pointerover', e => { if (e.isTrusted) rest(link(e)); }, { capture: true, passive: true });
  addEventListener('pointerdown', e => { if (!e.isTrusted || e.button) return; const a = link(e), url = a && good(a); if (url) { clearTimeout(timer); put(url); } }, { capture: true, passive: true });
  // a website that answers clicks on its links itself (most apps) never uses what was loaded: counted, and not done there any more
  addEventListener('click', e => {
    const a = link(e); if (!e.isTrusted || !a || !good(a) || e.ctrlKey || e.shiftKey || e.metaKey) return;
    setTimeout(() => { const own = e.defaultPrevented; ipcRenderer.send('ahead:click', own); if (own && ++owns > 1) { put(''); off = true; } });
  }, true);
  rest(first);
})
