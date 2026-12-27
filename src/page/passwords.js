/* ================= passwords ================= */
(function ({ ipcRenderer }, { look, en }) {
  const isPw = el => el instanceof HTMLInputElement && el.type === 'password';
  const isUserish = el => el instanceof HTMLInputElement && /^(text|email|tel|)$/i.test(el.type || 'text');
  const visible = el => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const follows = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  function pwFieldAfter(user) {
    const scope = user.form || document;
    return [...scope.querySelectorAll('input[type=password]')].find(p => visible(p) && follows(user, p)) || null;
  }
  function userFieldBefore(pw) {
    const scope = pw.form || document;
    let best = null;
    for (const i of scope.querySelectorAll('input')) if (isUserish(i) && visible(i) && follows(i, pw)) best = i;
    return best;
  }
  const looksLikeLogin = el => /user|mail|login|account|identifier|phone|اسم|بريد/i.test([el.autocomplete, el.name, el.id, el.placeholder, el.getAttribute('aria-label')].join(' '));
  function setVal(el, v) {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    el.focus();
    set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /* the account picker under the field, over everything of the page. Its inside is out of the page's reach (closed shadow
     DOM), and it is built in ways that every site's rules allow (no HTML from text, no <style>).
     A press counts once the list has been in plain sight for a moment: `since` */
  let host = null, going = 0, filling = false;
  function hideMenu() { if (host) { host.remove(); host = null; } }
  function showMenu(field, list) {
    clearTimeout(going); hideMenu();
    const mine = host = document.createElement('div'); host.popover = 'manual';
    host.style.cssText = 'all:initial;position:absolute;inset:0 auto auto 0;margin:0;padding:0;border:0;overflow:visible';
    const shadow = host.attachShadow({ mode: 'closed' }), sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      .m{${look}position:fixed;box-sizing:border-box;min-width:240px;max-width:360px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--press) transparent;background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:var(--r3);
        box-shadow:var(--s3);padding:6px;font:var(--f2)/1.5 var(--face)}
      .h{padding:4px 10px 6px;font-size:var(--f1);color:var(--dim)}
      .i{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:var(--r2);cursor:pointer}
      .i:hover{background:var(--hover)}.i:active{background:var(--press)}
      .k{width:28px;height:28px;border-radius:var(--round);background:var(--soft);display:grid;place-items:center;font-size:var(--f1);flex:none}
      .t{min-width:0}[dir=rtl] .t{text-align:right}.u{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.d{font-size:var(--f1);color:var(--dim)}`);
    shadow.adoptedStyleSheets = [sheet];
    const add = (to, cls, text) => { const e = to.appendChild(document.createElement('div')); e.className = cls; e.textContent = text || ''; return e; };
    const rtl = getComputedStyle(field).direction === 'rtl', box = add(shadow, 'm'), from = Date.now(); let since = 0, was = ''; box.dir = en ? 'ltr' : 'rtl';
    /* under its field, and where that goes (a form that slides in, a line that comes over it): all of it in the page, and it does not take a press while it moves */
    const place = () => {
      if (host !== mine) return; setTimeout(place, Date.now() - from < 1000 ? 16 : 300);
      const r = field.getBoundingClientRect(), wide = document.documentElement.clientWidth, at = [r.left, r.right, r.top, r.bottom, wide, innerHeight].join(); if (at === was) return; was = at;
      const below = innerHeight - r.bottom - 12, up = below < 150 && r.top - 12 > below;   // (no room under the field: over it)
      Object.assign(box.style, { maxHeight: Math.min(340, up ? r.top - 12 : below) + 'px', top: up ? 'auto' : Math.round(r.bottom + 4) + 'px', bottom: up ? Math.round(innerHeight - r.top + 4) + 'px' : 'auto' });
      box.style[rtl ? 'right' : 'left'] = Math.max(0, Math.min(Math.round(rtl ? wide - r.right : r.left), wide - box.offsetWidth - 4)) + 'px'; if (since) since = performance.now();
    };
    add(box, 'h', '3zT · ' + (en ? 'Saved passwords' : 'كلمات السر المحفوظة'));
    box.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); });   // (the box you are in keeps the keyboard)
    for (const a of list) {
      const row = add(box, 'i'); add(row, 'k', '🔑'); const two = add(row, 't'); two.dir = 'ltr';
      add(two, 'u', a.username || (en ? '(no username)' : '(بدون اسم مستخدم)')); add(two, 'd', a.host + ' · ••••••••');
      row.addEventListener('mousedown', async ev => {
        if (!ev.isTrusted || !since || performance.now() - since < 300) return;
        const c = await ipcRenderer.invoke('pw:get', a.id);
        hideMenu(); if (!c) return;
        const pw = isPw(field) ? field : pwFieldAfter(field), user = isPw(field) ? userFieldBefore(field) : field;
        filling = true;
        if (user && c.username) setVal(user, c.username);
        if (pw) setVal(pw, c.password);
        filling = false;
      });
    }
    new IntersectionObserver(l => { since = l.at(-1).isVisible ? since || performance.now() : 0; }, { threshold: 1, trackVisibility: true, delay: 100 }).observe(box);
    (field.closest('dialog') || document.documentElement).appendChild(host); host.showPopover(); place();   // (beside an open dialog nothing can be pressed)
  }
  const into = async el => {
    if (filling || !(el instanceof HTMLInputElement) || !visible(el)) return;
    if (!isPw(el) && !(isUserish(el) && (pwFieldAfter(el) || looksLikeLogin(el)))) return;
    const list = await ipcRenderer.invoke('pw:query').catch(() => []);
    if (list.length && document.activeElement === el) showMenu(el, list);
  };
  document.addEventListener('focusin', e => into(e.target), true);
  document.addEventListener('mousedown', e => { if (!host && e.target === document.activeElement) into(e.target); }, true);   // (it was put away: pressing its box brings it back)
  into(document.activeElement);   // (the box you were in when this came)
  document.addEventListener('focusout', () => { clearTimeout(going); going = setTimeout(hideMenu, 150); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hideMenu(); }, true);
  addEventListener('scroll', hideMenu, true);

  /* offer to save: remember the user name across steps (sites that ask for the e-mail first), for 5 minutes: later it may be another one's turn */
  let last = [0, ''];   // when, who
  try { last = JSON.parse(sessionStorage.getItem('__3zt_u')) || last; } catch (e) {}
  document.addEventListener('change', e => {
    const el = e.target;
    if (isUserish(el) && (looksLikeLogin(el) || pwFieldAfter(el)) && el.value) { last = [Date.now(), el.value]; try { sessionStorage.setItem('__3zt_u', JSON.stringify(last)); } catch (x) {} }
  }, true);
  let offered = '';
  function offer(form) {
    const pws = [...(form || document).querySelectorAll('input[type=password]')].filter(p => p.value);
    if (!pws.length || !navigator.userActivation.isActive) return;   // (only what you did yourself just now)
    const pw = pws[pws.length - 1];               // on sign-up / change forms, the new password is the last one
    const user = userFieldBefore(pws[0]);
    const username = (user && user.value) || (Date.now() - last[0] < 300000 ? last[1] : '');
    const key = username + '\u0000' + pw.value;
    if (key === offered) return; offered = key;
    ipcRenderer.send('pw:offer', { username, password: pw.value, change: pws.length > 1 });
  }
  document.addEventListener('submit', e => offer(e.target), true);
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button, input[type=submit], [role=button]');
    if (b) offer(b.form || b.closest('form'));
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && isPw(e.target)) offer(e.target.form); }, true);
})
