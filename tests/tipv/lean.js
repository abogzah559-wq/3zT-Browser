'use strict';
/* The small note under the mouse, for whatever has a `title`: the same words after the same wait as Windows' own, which
   has Windows' colours (white over a dark interface). An element has no title while it is under the mouse; where that is its
   only name, it is in aria-label.
   A page that is too low for it says how it makes room: tipRoom(height), 0 when it is over (toolbar.js) */
(() => {
  const WAIT = 500, tip = Object.assign(document.createElement('div'), { className: 'tip', popover: 'manual' });
  let on = null, words = '', named = false, timer = 0, mouse = [0, 0];
  // (words that can be read there already are not said twice)
  const read = e => e.innerText.trim() === words && ![e, ...e.querySelectorAll('*')].some(x => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== 'visible');
  const nameless = e => !e.hasAttribute('aria-label') && !e.alt && !(e.labels && e.labels.length) && !e.textContent.trim();
  const take = () => { words = on.title; on.removeAttribute('title'); named ||= nameless(on); if (named) on.setAttribute('aria-label', words); };
  const hide = () => { clearTimeout(timer); if (!tip.isConnected) return; tip.remove(); if (globalThis.tipRoom) tipRoom(0); };
  const leave = () => {
    if (!on) return; hide(); listen(removeEventListener);
    if (named) on.removeAttribute('aria-label'); named = false; if (words && !on.hasAttribute('title')) on.title = words; on = null; words = '';
  };
  // (its words may change while the mouse is on it: Windows' note would show them)
  const move = e => { mouse = [e.clientX, e.clientY]; if (!on.hasAttribute('title')) return; take(); if (tip.isConnected) tip.textContent = words; };
  // (what matters only while the mouse is on something with words is only listened to then)
  const listen = f => { f('mousemove', move, true); for (const ev of ['pointerdown', 'keydown', 'wheel', 'scroll', 'dragstart', 'blur']) f(ev, hide, { capture: true, passive: true }); };
  function show() {
    if (!on || !on.isConnected || !words || read(on)) return;
    tip.textContent = words; document.body.append(tip); tip.showPopover();
    const w = tip.offsetWidth, h = tip.offsetHeight, r = on.getBoundingClientRect(), room = globalThis.tipRoom ? tipRoom(h + 12) : innerHeight;
    // under its middle; of something large, under the mouse
    const x = r.width > 200 ? mouse[0] : r.left + r.width / 2, y = r.height > 80 ? mouse[1] + 16 : r.bottom + 6;
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px';
    tip.style.top = (y + h > room - 4 ? Math.max(4, Math.min(y, r.height > 80 ? mouse[1] : r.top) - h - 6) : y) + 'px';
  }
  addEventListener('mouseover', e => {
    let n = e.target; while (n && n !== on && !(n.hasAttribute && n.hasAttribute('title'))) n = n.parentElement;
    if (n === on) return; leave();
    if (n && n.title) { on = n; take(); listen(addEventListener); mouse = [e.clientX, e.clientY]; timer = setTimeout(show, WAIT); }
  }, true);
  document.addEventListener('mouseleave', leave);
})();
