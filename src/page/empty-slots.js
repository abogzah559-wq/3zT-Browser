/* Empty ad slots. When the blocker stops an ad's picture or frame, the page would keep the box it made for it
   (a grey frame, sometimes with the ad's title under it). Such boxes are folded away, as uBlock Origin does:
   - a picture or frame the blocker stopped (main.js sends its address) is hidden, with the wrappers that held
     nothing else;
   - in the top page, a frame without an address that a script from another site wrote next to itself (how ad
     networks place their slots), whose inside still shows no picture or video a few seconds later.
   A user style marks them (attribute data-zt-fold), so the page's own !important styles cannot show them again.
   recent: stopped addresses whose element may not be in the page yet (preload-newtab.js adds to it) */
(function ({ ipcRenderer, webFrame }, cfg, recent) {
  let css = false;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'NOSCRIPT', 'TEMPLATE', 'META']);
  const area = e => { const r = e.getBoundingClientRect(); return r.width * r.height; };
  const big = () => innerWidth * innerHeight * 0.5;
  // nothing else to see in p besides `keep`
  const onlyHolds = (p, keep) => {
    if (!p || p === document.body || p === document.documentElement || /^(MAIN|ARTICLE|BODY|HTML)$/.test(p.tagName) || area(p) > big()) return false;
    for (const n of p.childNodes) if (n.nodeType === 3 && n.textContent.trim()) return false;
    for (const c of p.children) {
      if (c === keep || SKIP.has(c.tagName) || c.hasAttribute('data-zt-fold')) continue;
      if (area(c) < 4 && !c.textContent.trim()) continue;
      return false;
    }
    return true;
  };
  const fold = el => {
    if (!el || el.hasAttribute('data-zt-fold') || area(el) > big()) return;
    if (!css) { css = true; try { webFrame.insertCSS('[data-zt-fold]{display:none!important}', { cssOrigin: 'user' }); } catch (e) {} }
    el.setAttribute('data-zt-fold', '');
    for (let p = el.parentElement, i = 0; i < 3 && onlyHolds(p, el); el = p, p = p.parentElement, i++) p.setAttribute('data-zt-fold', '');
  };
  const abs = u => { try { return new URL(u, location.href).href; } catch (e) { return ''; } };
  const sweepBlocked = () => {
    if (!recent.length || !document.body) return;
    const set = new Set(recent);
    for (const el of document.querySelectorAll('img[src], iframe[src], embed[src]')) if (!el.hasAttribute('data-zt-fold') && set.has(abs(el.getAttribute('src')))) fold(el);
  };
  let FOLD_T = 0;
  const more = () => {
    if (recent.length > 200) recent.shift();
    if (document.readyState === 'loading') return;
    clearTimeout(FOLD_T); FOLD_T = setTimeout(sweepBlocked, 50);
  };
  ipcRenderer.on('ad:blocked', more); if (recent.length) more();
  // the top page: empty slots made by a script from another site
  const siteOf = h => String(h || '').toLowerCase().split('.').slice(-2).join('.');
  const mySite = siteOf(location.hostname);
  const seen = new WeakMap();
  const madeByOtherSite = f => {
    for (let p = f.parentElement, i = 0; p && i < 2; p = p.parentElement, i++)
      for (const s of p.querySelectorAll(':scope > script[src]')) { try { if (siteOf(new URL(s.src).hostname) !== mySite) return true; } catch (e) {} }
    return false;
  };
  const shows = doc => {
    let n = 0; const links = doc.querySelector('a[href]');
    for (const m of doc.querySelectorAll('img, video, canvas, iframe, svg, picture, embed, object, input, textarea, select, button')) {
      // (something to fill in or press is a chat or a form: an ad has links)
      const r = m.getBoundingClientRect(), field = /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(m.tagName);
      if (field ? r.width < 40 || r.height < 20 || (m.tagName === 'BUTTON' && links) : r.width < 60 || r.height < 40) continue;
      if (m.tagName === 'IMG' && !(m.complete && m.naturalWidth > 0)) continue;
      return true;
    }
    for (const el of doc.body.querySelectorAll('*')) {
      if (++n > 400) return true;   // a real page, not an ad slot
      const r = el.getBoundingClientRect(); if (r.width < 60 || r.height < 40) continue;
      const bg = (doc.defaultView || window).getComputedStyle(el).backgroundImage; if (bg && bg !== 'none' && /url\(/.test(bg)) return true;
    }
    return false;
  };
  const filledIn = f => { const src = (f.getAttribute('src') || '').trim(); return !src || /^(about:blank|javascript:)/i.test(src); };   // (by a script: it has no address)
  const emptySlot = f => {
    if (!filledIn(f)) return false;
    const r = f.getBoundingClientRect(); if (r.width < 80 || r.height < 40) return false;
    if (!madeByOtherSite(f)) return false;
    const doc = f.contentDocument;
    if (!doc || !doc.body || doc.designMode === 'on' || doc.body.isContentEditable) return false;
    return !shows(doc);
  };
  /* the boxes a site keeps for Google's and Taboola's ads: their scripts are stopped, so the box stays empty and
     only leaves a blank space (often with a dark or grey background) where the ad was meant to be */
  const SLOT = '.ad-slot, [id^="div-gpt-ad"], ins.adsbygoogle, [id^="google_ads_iframe_"], [data-google-query-id], [id^="taboola-"], .trc_related_container';
  const holdsSomething = el => {
    if ((el.innerText || '').trim().length > 40) return true;
    for (const m of el.querySelectorAll('img, video, canvas, iframe, embed, object, picture')) {
      const r = m.getBoundingClientRect(); if (r.width < 30 || r.height < 20) continue;
      if (m.tagName === 'IMG' && !(m.complete && m.naturalWidth > 0)) continue;
      if (m.tagName === 'IFRAME' && !emptySlotFrame(m)) return true;
      if (m.tagName !== 'IFRAME') return true;
    }
    return false;
  };
  const emptySlotFrame = f => {
    if (/^https?:\/\/([\w-]+\.)*(googlesyndication\.com|doubleclick\.net|googleadservices\.com)\//i.test(f.src)) return true;   // an ad frame (stopped by the blocker)
    const doc = f.contentDocument; return filledIn(f) && (!doc || !doc.body || !shows(doc));
  };
  const scanSlots = () => {
    if (!document.body) return;
    const now = Date.now();
    for (const f of document.getElementsByTagName('iframe')) {
      if (f.hasAttribute('data-zt-fold')) continue;
      if (!seen.has(f)) { seen.set(f, now); continue; }
      if (now - seen.get(f) >= 2000 && emptySlot(f)) fold(f);
    }
    for (const el of document.querySelectorAll(SLOT)) {
      if (el.hasAttribute('data-zt-fold') || el.closest('[data-zt-fold]')) continue;
      if (!seen.has(el)) { seen.set(el, now); continue; }
      if (now - seen.get(el) >= 2000 && !holdsSomething(el)) fold(el);
    }
  };
  /* --- empty ad slots: looked for while the page settles, then when it changes. A hidden tab
     is only looked at twice (once loaded, or left), so that they are gone by the time it is shown --- */
  if (cfg.collapse) {
    let n = 0, t = 0, iv = 0;
    const tick = () => { sweepBlocked(); scanSlots(); };
    const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => { tick(); setTimeout(tick, 2200); }, 500); });
    const go = () => {
      clearInterval(iv); mo.disconnect();
      if (document.hidden) { if (document.readyState === 'complete') for (const ms of [500, 3500]) setTimeout(tick, ms); return; }
      tick(); if (n < 30) iv = setInterval(() => { tick(); if (++n >= 30) clearInterval(iv); }, 1000);   // the first 30 seconds
      if (document.readyState !== 'loading') mo.observe(document.documentElement, { childList: true, subtree: true });
    };
    go(); for (const ev of ['visibilitychange', 'DOMContentLoaded']) document.addEventListener(ev, go);
    addEventListener('load', () => { if (document.hidden) go(); }, { once: true });
  }
})
