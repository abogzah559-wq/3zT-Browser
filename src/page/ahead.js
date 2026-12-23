/* ================= loading ahead: the page of the link under the mouse, on the same website =================
   Asked for when the mouse has rested on the link for a moment, or presses it, and opened from memory when it is
   clicked. One at a time: another link takes the place of the one before. Chromium does the loading ("speculation
   rules"), so a page that may not be stored is good for it too, and nothing in it runs before it is opened. */
(function ({ webFrame, ipcRenderer }, { wait }, first) {
  const WORLD = 1203;   // (with a policy of its own: many websites allow no script element but theirs)
  webFrame.setIsolatedWorldInfo(WORLD, { name: 'ahead', securityOrigin: location.origin, csp: "script-src 'unsafe-inline'" });
  // asking for these does something, or they are files: never without a click
  const DOES = /(^|[^a-z])((log|sign)[-_]?(in|out|off|on|up)|delete|remove|unsubscribe|subscribe|cart|basket|checkout|buy|order|pay|vote|like|follow|report|flag|hide|fave|favou?rite|save|add|edit|confirm|cancel|accept|approve|reject|activate|verify|join|leave|download|export|print|share|action|do|cmd|op|auth|token|csrf|nonce)([^a-z]|$)/i;
  const FILE = /\.(zip|exe|msi|rar|7z|gz|dmg|apk|pdf|docx?|xlsx?|pptx?|mp3|mp4|mkv|iso|csv|xml|json|jpe?g|png|gif|webp|svg)$/i;
  const here = () => location.href.split('#')[0];
  function good(a) {
    let u, words; try { u = new URL(a.href); words = decodeURIComponent(u.pathname + u.search); } catch (e) { return ''; }
    if (u.origin !== location.origin || DOES.test(words) || FILE.test(u.pathname)) return '';
    if ((a.target && a.target !== '_self') || a.hasAttribute('download') || a.hasAttribute('onclick') || a.getAttribute('role') === 'button' || a.dataset.method || a.dataset.confirm) return '';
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
