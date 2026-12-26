// TikTok and Instagram layout (3zT): the playing video as large as the page allows; on TikTok its action buttons,
// caption and the eye button in the bottom-right corner just above the video bar (hidden until the eye button is
// pressed); the up/down arrows fixed at the screen's left edge. Runs in an isolated world of TikTok / Instagram pages,
// with the rules from src/sociallayout.js passed in as RULES.
//
// Built to survive TikTok's redesigns:
// - the CSS (social-view.css) never uses TikTok's names: this script finds the parts and marks them with its own
//   attribute (data-tzt-part), and the CSS only styles those marks;
// - each part is looked for by several names, newest first (the list is kept up to date from GitHub), then by
//   what it contains (TikTok's own test ids such as like-icon, which rarely change); the playing video is found by
//   its position on screen;
// - nothing is moved unless the playing video and its parts were found and would land where they are put; in a small
//   window, or when one of them ends up elsewhere, the page is TikTok's own: never a broken layout.
// One layout for each state of the page, written once, when the page has stood still for a moment (see look). Works only
// on scroll, resize and changes to the page's elements, never while a video just plays.
(RULES => {
  'use strict';

  const SITE = location.hostname.endsWith('instagram.com') ? 'ig' : 'tt';
  const root = document.documentElement;
  root.classList.add(`tzt-${SITE}`);

  // (a name the browser cannot read is skipped)
  const qa = (sel, scope = document) => { try { return scope.querySelectorAll(sel); } catch (e) { return []; } };
  const first = (list, scope = document) => {
    for (const sel of list || []) { const el = qa(sel, scope)[0]; if (el) return el; }
    return null;
  };
  const all = (list, scope = document) => {
    const out = new Set();
    for (const sel of list || []) for (const el of qa(sel, scope)) out.add(el);
    return [...out];
  };
  const NAV_LABEL = (() => { try { return new RegExp(RULES.instagram.navLabel, 'i'); } catch (e) { return /ريلز|reel/i; } })();
  // the smallest box holding all of `els` (their nearest shared parent)
  const shared = (els) => {
    let box = els[0] && els[0].parentElement;
    while (box && !els.every((e) => box.contains(e))) box = box.parentElement;
    return box;
  };

  // ---------------------------------------------------------------- TikTok
  // where TikTok's parts are: names newest first (src/social-layout.json, kept up to date from GitHub by
  // src/sociallayout.js), then what the parts contain. TikTok's 2026 design ("anchoring") draws one set of
  // buttons and one caption over whichever video is playing; the older one had a set inside every video.
  const TT = RULES.tiktok;

  // the video playing in the middle of the screen, and where its picture really is (without the black bars)
  function ttVideo() {
    const mid = window.innerHeight / 2;
    let best = null, bestScore = Infinity;
    for (const v of document.querySelectorAll('video')) {
      const r = v.getBoundingClientRect();
      if (r.width < 200 || r.height < 150 || r.bottom < 0 || r.top > window.innerHeight) continue;
      // a playing video wins over a paused one at the same distance from the middle
      const score = Math.abs(r.top + r.height / 2 - mid) + (v.paused ? window.innerHeight : 0);
      if (score < bestScore) { bestScore = score; best = v; }
    }
    if (!best) return null;
    const r = best.getBoundingClientRect();
    let { left, top, width, height } = r;
    const vw = best.videoWidth, vh = best.videoHeight;
    const fit = getComputedStyle(best).objectFit;
    if (vw && vh && (fit === 'contain' || fit === 'scale-down' || fit === '')) {
      const s = Math.min(width / vw, height / vh);
      const w = vw * s, h = vh * s;
      left += (width - w) / 2; top += (height - h) / 2; width = w; height = h;
    }
    return { el: best, left, top, width, height, right: left + width, bottom: top + height };
  }

  // the visible one of several candidates: the one nearest to the video
  function nearest(els, v) {
    let best = null, bestD = Infinity;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const d = Math.abs(r.top + r.height / 2 - (v.top + v.height / 2)) + Math.max(0, v.left - r.right, r.left - v.right);
      if (d < bestD) { bestD = d; best = el; }
    }
    return best;
  }

  function findActions(v) {
    let el = nearest(all(TT.actions), v);
    if (el) return el;
    // by content: the column holding like / comment / share, without the video in it
    const icons = (TT.actionIcons || []).map((s) => nearest([...qa(s)], v)).filter(Boolean);
    if (icons.length < 2) return null;
    el = shared(icons);
    return el && !el.querySelector('video') && el.getBoundingClientRect().width < 160 ? el : null;
  }
  function findCaption(v, actions) {
    let el = nearest(all(TT.caption), v);
    if (el) return el;
    const inner = nearest(all(TT.captionInside).filter((e) => !actions || !actions.contains(e)), v);   // (the author's picture can be among the buttons)
    // climb while the box stays a caption (no video, no buttons column, not most of the screen)
    for (el = inner; el && el.parentElement; el = el.parentElement) {
      const p = el.parentElement;
      if (p.querySelector('video') || first(TT.actionIcons, p) || p.getBoundingClientRect().height > window.innerHeight / 3) break;
    }
    return inner ? el : null;
  }
  function findNav() {
    const el = first(TT.nav);
    if (el) return el;
    const b = (TT.navButtons || []).map((s) => qa(s)[0]).filter(Boolean);
    return b.length >= 2 ? shared(b) : null;
  }

  // the outermost box that is only this part (a wrapper of the same size around it): moving the inner one
  // alone would leave the wrapper behind, and a wrapper with a transform would carry it off
  function outermost(el) {
    if (!el) return el;
    const r = el.getBoundingClientRect();
    for (let p = el.parentElement; p && p !== document.body && p.children.length === 1; p = p.parentElement) {
      const q = p.getBoundingClientRect();
      if (Math.abs(q.left - r.left) > 8 || Math.abs(q.top - r.top) > 8 || Math.abs(q.width - r.width) > 8 || Math.abs(q.height - r.height) > 8) break;
      el = p;
    }
    return el;
  }

  // our own marks on TikTok's parts (moved to the new element when TikTok swaps it)
  const marked = {};
  function mark(part, el) {
    if (marked[part] === el && (!el || el.getAttribute('data-tzt-part') === part)) return;
    if (marked[part] && marked[part].getAttribute('data-tzt-part') === part) marked[part].removeAttribute('data-tzt-part');
    marked[part] = el;
    if (el) el.setAttribute('data-tzt-part', part);
  }
  // the box a part would be placed in: how far its edges are inside the window's. 0 for most. A box that holds what is
  // fixed in it but stands still (CSS containment: TikTok's page of one video) has a place of its own; one with a
  // transform goes its own ways: null (this counts for a second). Tried with a box of our own
  const tried = new WeakMap(), HERE = { left: 0, top: 0, right: 0, bottom: 0 };
  const near = (r, l, t, w, h) => Math.abs(r.left - l) + Math.abs(r.top - t) + Math.abs(r.right - w) + Math.abs(r.bottom - h) < 40;   // (scroll bars)
  function inside(el) {
    const box = el.parentElement, size = root.clientWidth + 'x' + window.innerHeight; let was = tried.get(box);
    if (!was || was.size !== size || (!was.yes && performance.now() - was.at > 1000)) {
      const t = document.createElement('i'); t.style.cssText = 'position:fixed;inset:0;visibility:hidden;pointer-events:none';
      box.append(t); const r = t.getBoundingClientRect(); t.remove();
      was = { size, at: performance.now(), yes: near(r, 0, 0, root.clientWidth, window.innerHeight), holder: null, cut: [] };
      if (!was.yes) for (let p = box; p && p !== root; p = p.parentElement) {
        const s = getComputedStyle(p), q = p.getBoundingClientRect();
        if (s.transform !== 'none') { was.holder = null; break; }
        if (!was.holder && /layout|paint|strict|content/.test(s.contain) && near(r, q.left, q.top, q.right, q.bottom)) was.holder = p;
        if (was.holder && (s.overflow !== 'visible' || /paint|strict|content/.test(s.contain))) was.cut.push(p);   // (what is outside of these does not show)
      }
      tried.set(box, was);
    }
    if (was.yes) return HERE;
    const r = was.holder && was.holder.getBoundingClientRect();
    return r && { left: r.left, top: r.top, right: root.clientWidth - r.right, bottom: window.innerHeight - r.bottom, cut: was.cut };
  }
  const shows = (at, x, y) => (at.cut || []).every((p) => { const r = p.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });

  // ------------------------------------------------------------- Instagram
  // Instagram's class names are random, so its parts are found by structure and tagged:
  //   data-tzt-ig="item"    one reel (video area + buttons column)
  //   data-tzt-ig="media"   the video area
  //   data-tzt-ig="actions" like / comment / share / more column
  //   data-tzt-ig="info"    account name + caption column
  //   data-tzt-nav          the previous/next arrows
  function tag(el, value) {
    if (el && el.getAttribute('data-tzt-ig') !== value) el.setAttribute('data-tzt-ig', value);
  }

  function updateInstagram() {
    for (const video of document.querySelectorAll('main video')) {
      let branch = video;
      let parent = video.parentElement;
      for (let depth = 0; parent && depth < 16; depth++) {
        let actions = null;
        for (const child of parent.children) {
          if (child === branch || child.querySelector('video')) continue;
          const w = child.getBoundingClientRect().width;
          if (w > 0 && w < 110 && child.querySelectorAll('[role="button"]').length >= 3) actions = child;
        }
        if (actions) {
          tag(parent, 'item');
          tag(branch, 'media');
          tag(actions, 'actions');
          for (const child of branch.children) {
            if (!child.querySelector('video') && child.querySelector('a[href^="/"]')) tag(child, 'info');
          }
          break;
        }
        branch = parent;
        parent = parent.parentElement;
      }
    }

    // previous / next arrows: the two buttons labelled for reels, and their shared container
    const navButtons = [...document.querySelectorAll('[role="button"][aria-label], button[aria-label]')]
      .filter((b) => NAV_LABEL.test(b.getAttribute('aria-label')) && !b.closest('[data-tzt-ig="item"]'));
    if (navButtons.length >= 2) {
      let box = navButtons[0].parentElement;
      while (box && !box.contains(navButtons[1])) box = box.parentElement;
      const r = box && box.getBoundingClientRect();
      // only a small arrows box — never a large page section
      if (r && r.width < 140 && r.height < 220 && !box.hasAttribute('data-tzt-nav')) {
        box.setAttribute('data-tzt-nav', '');
      }
    }
  }

  // ------------------------------------------------- show / hide button
  const ICON_SHOW = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const ICON_HIDE = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.6 10.6 0 0 1 12 19c-6.4 0-10-7-10-7a18.4 18.4 0 0 1 5.1-5.9M9.9 5.2A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a18.5 18.5 0 0 1-2.2 3.2M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="M2 2l20 20"/></svg>';

  let toggle = null;
  function ensureToggle() {
    if (toggle && toggle.isConnected) return;
    toggle = document.createElement('button');
    toggle.id = 'tzt-toggle';
    toggle.type = 'button';
    toggle.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation(); // don't pause the video underneath
      root.classList.toggle('tzt-show-actions');
      paintToggle();
      const p = plan();
      if (p) write(p); else schedule();   // all of it in one step
    });
    paintToggle();
    root.appendChild(toggle); // outside the site's own app tree
  }
  function paintToggle() {
    const shown = root.classList.contains('tzt-show-actions');
    toggle.innerHTML = shown ? ICON_HIDE : ICON_SHOW;
    const label = RULES.en ? (shown ? 'Hide the buttons' : 'Show the buttons') : shown ? 'إخفاء الأزرار' : 'إظهار الأزرار';
    toggle.title = label;
    toggle.setAttribute('aria-label', label);
  }

  // ------------------------------------------------------ placement
  const TOGGLE_SIZE = 40, EDGE = 12, NAV_LEFT = 28;   // the up/down arrows: fixed at the screen's left edge (social-view.css)
  const LEAST = [900, 430];   // a smaller window keeps TikTok's own layout, until it is 40 px larger than this again

  const px = (n) => (n == null ? '' : `${Math.round(n)}px`), shown = () => root.classList.contains('tzt-show-actions');
  let small = false, failed = [];
  const roomy = () => !(small = root.clientWidth < LEAST[0] + small * 40 || window.innerHeight < LEAST[1] + small * 40);

  // TikTok's side menu is collapsed to its icons once, when it is wide (with TikTok's own button), so the video gets
  // the room. Opened again by hand, it is left open.
  let sidebarDone = false;
  document.addEventListener('click', (e) => { if (e.isTrusted && SITE === 'tt' && all(TT.sidebarToggle).some((b) => b.contains(e.target))) sidebarDone = true; }, true);
  function collapseSidebar() {
    const tg = !sidebarDone && first(TT.sidebarToggle);
    if (!tg) return;
    let menu = tg.parentElement;
    for (let i = 0; menu && i < 8 && menu.getBoundingClientRect().height < window.innerHeight / 2; i++) menu = menu.parentElement;
    if (menu && menu.getBoundingClientRect().width > 150) { sidebarDone = true; tg.click(); }   // (in a small window it is narrow by itself)
  }

  // where everything goes, or null: the site's own layout stays. No part is moved here.
  function planTikTok() {
    if (!roomy()) return null;
    collapseSidebar();
    const v = ttVideo();
    const actions = v && outermost(findActions(v));
    const caption = v && outermost(findCaption(v, actions));
    const nav = v && outermost(findNav());
    // nothing of ours without the video and at least one part: TikTok keeps its own layout
    if (!v || (!actions && !caption)) return null;
    // the state of the page this layout belongs to: the video, the window's size (to 8 px) and the eye
    const parts = { actions, caption, nav: nav && !nav.querySelector('video') ? nav : null }, at = [v.el, root.clientWidth >> 3, window.innerHeight >> 3, shown()];
    const box = {}; for (const k in parts) if (parts[k] && !(box[k] = inside(parts[k]))) return null;
    if (at.every((x, i) => x === failed[i])) return null;

    const W = root.clientWidth, H = window.innerHeight;
    // the corner the parts sit in: bottom-right, just above TikTok's video bar (progress bar and play controls).
    // That bar is the same on every video, wide or tall, so the parts never move from one video to the next.
    // Without the bar (an older design): the bottom-right corner of the video itself.
    let edgeRight, floor, wide = Math.max(260, Math.min(440, W * 0.32));
    const ctl = first(TT.controls);
    const c = ctl && ctl.getBoundingClientRect();
    if (c && c.width > 200 && c.height && c.top > H / 2) { edgeRight = c.right; floor = c.top; }
    else { edgeRight = v.right; floor = Math.min(v.bottom, H); wide = Math.min(wide, v.width - 2 * EDGE); }
    // distances from the window's right and bottom edges: right while the window changes size, too
    const right = W - edgeRight + EDGE, capUp = H - floor + 6;
    const up = capUp + (shown() && caption ? caption.getBoundingClientRect().height + 6 : 0);
    const a = box.actions || HERE, d = box.caption || HERE, n = box.nav || HERE;
    if (!shows(a, edgeRight - EDGE, floor - 6) || !shows(d, edgeRight - EDGE, floor - 6)) return null;
    if (!shows(n, NAV_LEFT, H / 2)) parts.nav = null;   // (the arrows stay where TikTok has them)
    return { parts, at, right, vars: {
      'cap-right': right - d.right, 'cap-bottom': capUp - d.bottom, 'cap-width': wide,
      'toggle-right': right, 'toggle-bottom': up, 'act-right': right - a.right, 'act-bottom': up + TOGGLE_SIZE + 8 - a.bottom,
      'nav-left': n === HERE ? null : NAV_LEFT - n.left, 'nav-top': n === HERE ? null : H / 2 - n.top,
    } };
  }
  // a part that is not where it was put all the same: TikTok's own layout for this state of the page
  const off = (el, side, want) => el && el.getClientRects().length && Math.abs(el.getBoundingClientRect()[side] - want) > 24;
  const astray = ({ parts, right }) => off(parts.nav, 'left', NAV_LEFT) || [parts.actions, parts.caption].some((el) => off(el, 'right', root.clientWidth - right));

  function planInstagram() {
    const mid = window.innerHeight / 2;
    let el = null, bestDist = Infinity;
    for (const x of document.querySelectorAll('[data-tzt-ig="media"]')) {
      const r = x.getBoundingClientRect();
      if (r.height === 0 || r.bottom < 0 || r.top > window.innerHeight) continue;
      const dist = Math.abs(r.top + r.height / 2 - mid);
      if (dist < bestDist) { bestDist = dist; el = x; }
    }
    if (!el) return null;
    const r = el.getBoundingClientRect();
    // toggle: right edge of the video — bottom corner while everything is hidden,
    // just above the caption once it is shown
    const visibleBottom = Math.min(r.bottom, window.innerHeight);
    let top = visibleBottom - (EDGE + 8) - TOGGLE_SIZE; // clear of the progress bar
    if (shown()) {
      // above the caption's first line, measured where the caption really is: the block's last element can be an
      // empty one (its height alone left the eye over the caption's last line); the last one showing something is it
      const info = el.querySelector('[data-tzt-ig="info"]');
      const kids = info ? [...info.children].reverse() : [];
      for (const k of kids) {
        const ir = k.getBoundingClientRect();
        if (!(ir.height > 0 && ir.height < r.height * 0.6)) continue;
        // only when it sits at the bottom, where the eye is (on a wide video it shows at the top: the eye stays)
        if (ir.bottom > top) top = Math.min(ir.top, visibleBottom) - 6 - TOGGLE_SIZE;
        break;
      }
    }
    return { vars: {
      'toggle-right': root.clientWidth - r.right + EDGE, 'toggle-bottom': window.innerHeight - top - TOGGLE_SIZE,
      'toggle-gap': r.bottom - top + 8,   // the buttons column, above the eye (from the video's bottom)
    } };
  }
  const plan = () => { try { return SITE === 'tt' ? planTikTok() : planInstagram(); } catch (e) { return null; } };   // (never leave the site half moved)

  let on = false;
  const remark = (p) => { for (const k in p && p.parts) mark(k, p.parts[k]); };
  function write(p) {
    for (const k of ['actions', 'caption', 'nav']) mark(k, (p && p.parts && p.parts[k]) || null);
    for (const [k, n] of Object.entries(p ? p.vars : {})) if (root.style.getPropertyValue('--tzt-' + k) !== px(n)) root.style.setProperty('--tzt-' + k, px(n));
    if (p) ensureToggle();
    if (on !== !!p) { root.classList.toggle('tzt-placed', on = !!p); if (p && shown()) return write(plan() || p); }   // (in this place the caption has another height)
    changes.takeRecords();   // what is written here is nothing new
  }

  // TikTok: waits until the page has stood still (longer without a video: the next one is on its way), then writes the
  // layout. Instagram: the eye goes with the video at every frame.
  const STILL = SITE === 'tt' ? [150, 400] : [0, 0]; let pending = false, seen = '', since = 0, written = '';
  function look() {
    pending = false;
    let p = plan();
    const now = JSON.stringify(p && Object.values(p.vars).map(Math.round)), t = performance.now();
    if (now !== seen) { seen = now; since = t; }
    if (on) remark(p);
    if (written && t - since < STILL[p ? 0 : 1]) { pending = true; setTimeout(look, 50); return; }
    if (on && p && p.parts && t - since > 400 && astray(p)) { failed = p.at; p = null; }
    write(p);
    if (p && now !== written) { written = now; setTimeout(schedule, 450); }   // (once more, to see where the parts landed)
  }
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(look);
  }

  // ------------------------------------------------------------ wiring
  window.addEventListener('scroll', schedule, { capture: true, passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  // (the parts moved here have transitions of their own: those say nothing about the page)
  document.addEventListener('transitionend', (e) => { if (!e.target.closest('[data-tzt-part], [data-tzt-ig], #tzt-toggle')) schedule(); }, { capture: true, passive: true });
  // a new video's size is known only once it has loaded
  document.addEventListener('loadedmetadata', schedule, { capture: true, passive: true });
  document.addEventListener('playing', schedule, { capture: true, passive: true });

  let debounce = 0;
  // (text changing, the play time, is not a layout change; neither is a class of the page's root, where ours are)
  const real = (muts) => muts.some((m) => (m.type === 'attributes' ? m.target !== root : [...m.addedNodes, ...m.removedNodes].some((n) => n.nodeType === 1)));
  const changes = new MutationObserver((muts) => {
    if (!real(muts)) return;
    if (on && ['actions', 'caption', 'nav'].some((k) => marked[k] && !marked[k].isConnected)) remark(plan());   // (parts made anew, before they are drawn)
    if (SITE === 'tt') return schedule();
    clearTimeout(debounce);
    debounce = setTimeout(() => { updateInstagram(); schedule(); }, 120);
  });
  changes.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

  if (SITE === 'ig') updateInstagram();
  schedule();
})
