/* what starts once the page has loaded: the reader view's button and cookie popups */
(function ({ ipcRenderer, webFrame }, cfg) {
  /* ================= reader view: does this page look like an article? (after it has loaded, when the page is idle) =================
     Mozilla's isProbablyReaderable: a few element counts, no copy of the page. The article itself is only taken out
     when you press the button (reader:extract). */
  if (cfg.reader) {
    let able = null, timer = 0;
    const probe = async () => {
      try {
        if (!able) {
          const code = await ipcRenderer.invoke('reader:code', 'probe'); if (!code) return;
          const m = { exports: {} }; new Function('module', code)(m); able = m.exports;
        }
        ipcRenderer.send('reader:able', able(document, { minContentLength: 140, minScore: 20 }));
      } catch (e) {}
    };
    const later = () => (window.requestIdleCallback ? requestIdleCallback(probe, { timeout: 3000 }) : setTimeout(probe, 800));
    if (document.readyState === 'complete') later(); else window.addEventListener('load', later, { once: true });
    // a site that goes on to another page of its own inside this one: looked at again once that has had time to come
    if (window.navigation) navigation.addEventListener('navigatesuccess', () => { clearTimeout(timer); timer = setTimeout(later, 2000); });
    ipcRenderer.on('reader:extract', async (e, nonce) => {
      let out = null;
      try {
        const code = await ipcRenderer.invoke('reader:code', 'full');
        const m = { exports: {} }; new Function('module', code)(m);
        const doc = document.cloneNode(true);
        // pictures that load only when scrolled to: their real address
        for (const img of doc.querySelectorAll('img')) {
          const real = img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-original') || img.getAttribute('data-url');
          if (real && (!img.getAttribute('src') || /^data:|blank|placeholder|spacer/i.test(img.getAttribute('src')))) img.setAttribute('src', real);
          const ss = img.getAttribute('data-srcset'); if (ss && !img.getAttribute('srcset')) img.setAttribute('srcset', ss);
        }
        const a = new m.exports(doc, { charThreshold: 300, keepClasses: false }).parse();
        if (a && a.content) out = { title: a.title, byline: a.byline, siteName: a.siteName, lang: a.lang || document.documentElement.lang || '', dir: a.dir || document.documentElement.dir || '', publishedTime: a.publishedTime, content: a.content };
      } catch (x) {}
      ipcRenderer.send('reader:article', nonce, out);
    });
  }

  /* ================= cookie popups: answered "reject" by DuckDuckGo's Autoconsent (see main.js, AC) =================
     Runs here, beside the page (not in it); the few checks that must read the page's own variables (a CMP's API)
     are its small built-in functions, run in the page. Starts after the first paint: the page never waits for it. */
  if (cfg.cookies) {
    const go = async () => {
      let r = null; try { r = await ipcRenderer.invoke('ac:get'); } catch (e) {}
      if (!r || !r.code) return;
      try {
        const m = { exports: {} }; new Function('module', 'exports', r.code)(m, m.exports);
        const AutoConsent = m.exports.default, snippets = m.exports.evalSnippets || {};
        if (typeof AutoConsent !== 'function') return;
        let ac = null;
        const send = async msg => {
          if (!msg || !ac) return;
          if (msg.type === 'eval') {
            let result = false;
            const f = snippets[msg.snippetId];
            if (typeof f === 'function') try { result = !!(await webFrame.executeJavaScript('(' + f.toString() + ')()')); } catch (e) {}
            ac.receiveMessageCallback({ type: 'evalResp', id: msg.id, result });
          } else if (msg.type === 'autoconsentDone' || (msg.type === 'optOutResult' && msg.result)) ipcRenderer.send('ac:done', msg.cmp);
        };
        ac = new AutoConsent(send, { enabled: true, autoAction: 'optOut', enablePrehide: false, enableCosmeticRules: true, enableGeneratedRules: true, detectRetries: 20, isMainWorld: false, logs: { lifecycle: false, rulesteps: false, detectionsteps: false, evals: false, errors: false, messages: false, waits: false } },
          { autoconsent: Array.isArray(r.own) ? r.own : [], compact: r.rules });
      } catch (e) {}
    };
    /* Most pages have no consent popup: the library is only loaded when the page shows signs of one (a consent
       manager's elements or frame). Checked when the page is ready, when it has loaded, and once more a little later
       (popups are often added late). */
    const SIGNS = '[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],[id*="gdpr" i],[class*="gdpr" i],[id*="cmp" i],[class*="cmp-" i],'
      + '[id^="onetrust"],[id*="didomi"],[id*="usercentrics"],[id^="sp_message"],[id*="truste"],[class*="truste"],[id^="qc-cmp"],[id*="cybot" i],[class*="privacy-banner" i],'
      + 'iframe[src*="consent"],iframe[src*="privacy-mgmt"],iframe[src*="cmp"]';
    let started = false;
    const look = () => { if (started || !document.documentElement) return; try { if (document.querySelector(SIGNS)) { started = true; go(); } } catch (e) {} };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', look, { once: true }); else look();
    const loaded = () => { look(); setTimeout(look, 2500); };
    if (document.readyState === 'complete') loaded(); else window.addEventListener('load', loaded, { once: true });
  }
})
