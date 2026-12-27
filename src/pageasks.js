'use strict';
/*
 * What a page wants of the person before it goes on:
 *   to be left while something on it is not saved (`beforeunload`): closed, reloaded, another address, back. Only a page
 *     somebody has touched asks, as in Chrome, and pressing × once more closes it
 *   a name and a password, for its server or a proxy. They are handed to Chromium and kept nowhere here
 * Both are questions of that page: they stand over it, in the bar, and wait while another tab is in front (permissions.js).
 */
const { app } = require('electron');
const { T } = require('./settings');
const { hostOf } = require('./urls');

const WAIT = 500;      // a page that does not answer holds nothing up for longer, as in Chromium
const TWICE = 500;     // (a double click is one press)
const lately = t => Date.now() - t < 2000;
/* put to each frame of a page: its own handlers say whether it would ask. They can show no message meanwhile, as in Chromium */
const WOULD = `(e => { if (!navigator.userActivation.hasBeenActive) return false; const say = { alert, confirm, prompt }; for (const k in say) window[k] = () => null;
  try { e.initEvent('beforeunload', false, true); dispatchEvent(e); return e.defaultPrevented || !!e.returnValue; } finally { for (const k in say) window[k] = say[k]; } })(document.createEvent('BeforeUnloadEvent'))`;

/* perms()   at(web contents): where it is and is going, and what is held (requests.js)   own(url): a page of ours
   tabOf(web contents): the tab it is asked about in   quitting() */
module.exports = ({ perms, at, own, tabOf, quitting }) => {
  const asking = new Map();   // web contents id -> the tab its question is in
  const hearing = new Set();   // pages that were asked just now and have not answered
  const would = wc => new Promise(tell => {
    hearing.add(wc); const done = yes => { hearing.delete(wc); tell(yes); }, all = wc.isDestroyed() || wc.isCrashed() ? [] : wc.mainFrame.framesInSubtree.map(f => f.executeJavaScript(WOULD).catch(() => false));
    for (const x of all) x.then(yes => { if (yes) done(true); });
    Promise.all(all).then(() => done(false)); setTimeout(done, WAIT, false);
  });
  /* the question. show: somebody just did something with this page, so it comes to the front */
  function question(tab, wc, show) {
    const { q: { since = Date.now() } } = standing(wc.id) || { q: {} };   // (asked anew: × once more still is a yes)
    perms().cancel(tab); asking.set(wc.id, tab);
    if (show) { const { win } = tab.win; if (tab.win.activeId !== tab.id) tab.win.activate(tab.id); if (win.isMinimized()) win.restore(); if (tab.view && tab.view.webContents === wc && !win.isFocused()) win.focus(); }
    return perms().ask(tab, { leave: wc.id, since, show, over: { site: true, title: T('تطلع من هذي الصفحة؟', 'Leave this page?'),
      detail: T('اللي سويته فيها يمكن ما انحفظ.', 'What you did on it may not be saved.'), ok: T('اطلع', 'Leave'), cancel: T('خلني فيها', 'Stay') } }).then(a => a.choice);
  }
  const standing = id => ((asking.get(id) || {}).permQueue || []).find(x => x.q.leave === id);
  const can = t => !!t.view && !own(t.url);
  const agreed = new Set();   // pages that may go, while others of the same window are still asked about
  const lines = new WeakMap();   // window -> { end: of its last question ("Close other tabs": one after the other), id: whose stands }
  const queued = new Set();   // pages whose turn is still to come
  const lineOf = w => lines.get(w) || lines.set(w, { end: Promise.resolve() }).get(w);
  /* may these pages go? Those that ask are shown one after the other, until somebody wants to stay */
  async function leave(tabs) {
    const open = [];
    for (const t of tabs.filter(can)) {
      const wc = t.view.webContents, on = tabOf(wc);
      // (somebody is at another page now: the question that stands for the one before holds nothing up)
      if (on) { const { id } = lineOf(on.win), y = id && standing(id); if (y && !tabs.some(t => t.view && t.view.webContents.id === id)) perms().finish(y, 'other'); }
      if (queued.has(wc)) return false;   // (its turn comes, now if it was that one's)
      const x = standing(wc.id), up = x && on && on.win.permUp === x;
      if (up && Date.now() - x.q.since < TWICE) return false;
      if (up) agreed.add(wc);   // (pressed again while its question stands: that is a yes)
      if (x) perms().finish(x, 'again');
      if (on && !agreed.has(wc)) open.push([wc, would(wc)]);
    }
    for (const [wc, asks] of open) if (await asks) {
      const on = tabOf(wc), line = on && lineOf(on.win); queued.add(wc);
      const a = await (on ? line.end = line.end.catch(() => {}).then(() => { queued.delete(wc); if (!tabOf(wc)) return 'allow'; line.id = wc.id; return question(tabOf(wc), wc, true); }) : 'allow'); queued.delete(wc);
      if (a === 'allow') agreed.add(wc); else { if (a !== 'again') agreed.clear(); return false; }
    }
    agreed.clear(); return true;
  }

  /* a page goes somewhere else. When it asks, it stays until there is an answer, and then what was wanted is done again */
  function watch(wc) {
    const h = wc.navigationHistory, id = wc.id; let wants = null, itself = null, wish = null, sent = 0, sure = 0, begun = false;
    for (const [o, names] of [[wc, ['loadURL', 'reload', 'reloadIgnoringCache']], [h, ['goBack', 'goForward', 'goToIndex']]]) {
      for (const name of names) { const run = o[name].bind(o); o[name] = (...a) => { wants = { go: () => run(...a), t: Date.now() }; return run(...a); }; }
    }
    const ask = async (show, go, stay) => {
      // (the page itself, again and again while its question stands: nothing new is asked, and its last wish counts)
      if (!show && standing(id)) { if (stay) stay(); else if (wish && !wish.stay) wish.go = go; return; }
      const mine = wish = { go, stay }, yes = await question(tabOf(wc), wc, show) === 'allow'; if (wish === mine) wish = null;
      if (yes) { sure = Date.now(); if (!wc.isDestroyed()) mine.go(); } else if (stay && !wc.isDestroyed()) stay();
    };
    wc.on('will-prevent-unload', e => {
      const tab = tabOf(wc), w = wants; wants = null;
      if (!tab || quitting() || lately(sure)) return e.preventDefault();
      // the page itself (a link, a form, a script): it may begin, and is held where its address is known, below
      if (!w || !lately(w.t)) { e.preventDefault(); itself = { t: Date.now(), history: begun }; return; }
      const { want } = tab;
      ask(true, () => { tab.want = want; Promise.resolve(w.go()).catch(() => {}); });
    });
    // (back and forward are begun before the page is asked, everything else of its own after)
    wc.on('did-start-loading', () => { begun = true; }); wc.on('did-stop-loading', () => { begun = false; });
    wc.ipc.on('form:sent', () => { sent = Date.now(); });
    wc.on('will-frame-navigate', d => {
      const x = itself; itself = null; if (!x || !lately(x.t) || d.defaultPrevented) return;
      // (a form that is sent waits with all it carries)
      const { frame, url } = d;
      if (lately(sent) && /^https?:/.test(url)) { sent = 0; if (d.isMainFrame) at(wc).hold = go => (lately(x.t) ? ask(false, () => go(true), () => { wc.stop(); go(false); }) : go(true)); return; }
      d.preventDefault(); const now = h.getActiveIndex(), to = x.history ? [now, now - 1, now + 1].find(i => (h.getEntryAtIndex(i) || {}).url === url) : undefined;
      ask(false, () => { if (to !== undefined) h.goToIndex(to); else frame.executeJavaScript(`location.assign(${JSON.stringify(url)})`, true).catch(() => {}); });
    });
    wc.on('did-start-navigation', d => { begun = false; if (d.isMainFrame && !d.isSameDocument) { wants = null; sure = 0; } });
    wc.once('destroyed', () => { const x = standing(id); asking.delete(id); if (x) perms().finish(x, 'ignore'); });
  }

  /* ---------- a name and a password ----------
     For the page of a tab, or its proxy: not for what a page takes from other websites. Every tab that waits for the
     same is asked when somebody looks at it, and one answer is enough for all; after a no the rest of the page does not
     ask again for a while */
  const asked = new Map();   // what is asked for -> tab -> { answer, no }
  app.on('login', async (e, wc, d, { isProxy, host, port, realm }, done) => {
    const tab = wc && tabOf(wc), site = hostOf(d.url), page = tab ? at(wc) : {};
    if (!tab || !isProxy && site !== page.next && site !== hostOf(page.url)) return;
    e.preventDefault();
    const key = [isProxy, host, port, realm, tab.win.partition].join(' '), all = asked.get(key) || asked.set(key, new Map()).get(key); let x = all.get(tab);
    if (!x || x.no && d.isRequestForNavigation) {
      const where = isProxy || port !== (d.url.startsWith('https') ? 443 : 80) ? host + ':' + port : host;
      const detail = [!d.firstAuthAttempt && T('الاسم أو كلمة السر غلط.', 'The name or the password is wrong.'), isProxy ? T('إنترنتك يمر من هذا الخادم (بروكسي)، ويبي اسم وكلمة سر.', 'Your connection goes through this server (a proxy), and it wants a name and a password.')
        : /^http:/.test(d.url) && T('الاتصال بهذا الموقع مو مشفّر، ممكن غيرك في الشبكة يشوف كلمة السر.', 'The connection to this site is not encrypted: others on the network could see the password.')].filter(Boolean).join(' ');
      x = { answer: perms().ask(tab, { key, over: { title: T(`سجّل دخولك في ${where}`, `Sign in to ${where}`), detail, ok: T('دخول', 'Sign in'), cancel: T('إلغاء', 'Cancel'), fields: [[T('الاسم', 'Name'), 'text'], [T('كلمة السر', 'Password'), 'password']] } })
        .then(({ choice, pick }) => (choice === 'allow' && pick ? JSON.parse(pick) : null)) };
      all.set(tab, x);
      x.answer.then(a => {
        x.no = !a; if (a) for (const t of all.keys()) for (const i of (t.permQueue || []).filter(i => i.q.key === key)) perms().finish(i, 'allow', JSON.stringify(a));
        setTimeout(() => { if (all.get(tab) === x) all.delete(tab); if (!all.size) asked.delete(key); }, a ? 0 : 30000);
      });
    }
    done(...(await x.answer || []));
  });

  return { can, would, leave, watch, hears: t => !!t.view && hearing.has(t.view.webContents) };
};
