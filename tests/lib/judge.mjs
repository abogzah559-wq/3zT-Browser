// What a program can say about how an interface looks: runs in the page, returns its faults as lines of text.
//   cut       words that are cut off: of ours never; of a website or a file (a title, an address) only at the end, with "…"
//   out       something outside the window, or a page that must be moved sideways to be read
//   over      two things to press over each other
//   small     something to press that is less than 28 x 28
//   edge      words that begin on the edge of a round field
//   covered   something of a menu, a panel or a question that lies under something else
//   theirs    a field drawn by the system, not by 3zT
//   nameless  something to press that neither shows nor tells what it is
//   aside     words of an Arabic interface that hang on its left side
//   pale      text with less than 4.5 to 1 against what is behind it (axe-core)
/* eslint-disable no-undef */
async function judge(o) {
  const faults = [], open = [], say = e => (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.classList.length ? '.' + [...e.classList].join('.') : '')) + (e.textContent.trim() ? ` "${e.textContent.trim().replace(/\s+/g, ' ').slice(0, 28)}"` : '');
  const W = innerWidth, H = innerHeight, box = e => e.getBoundingClientRect(), css = e => getComputedStyle(e);
  const root = document.querySelector('dialog[open]') || document.body;   // (what is behind a question cannot be pressed or read)
  const seen = e => { const r = box(e); return r.width > 0 && r.height > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true }); };
  const all = [...root.querySelectorAll('*')].filter(e => !(e instanceof SVGElement) && seen(e) && !(o.skip && e.closest(o.skip)));
  // the part of an element that can be seen: what its ancestors leave of it; `scroll`: it can be brought into view
  const view = e => { let r = box(e), v = { l: r.left, t: r.top, r: r.right, b: r.bottom, scroll: false }; for (let p = e.parentElement; p; p = p.parentElement) { const s = css(p); if (p === document.body || p === document.documentElement || (s.overflowX === 'visible' && s.overflowY === 'visible')) continue; const q = box(p); if (/auto|scroll/.test(s.overflowX + s.overflowY)) v.scroll = true; v = { l: Math.max(v.l, q.left), t: Math.max(v.t, q.top), r: Math.min(v.r, q.right), b: Math.min(v.b, q.bottom), scroll: v.scroll }; } return v; };
  const layer = e => e.closest('dialog,#drop,#perm,#toast,#find,#strip,#pwbar,#tprev,#panel,#aiMenu,.pop') || document.body, moves = document.documentElement.scrollHeight > H + 1;

  // words
  const RANGE = document.createRange(), PEN = document.createElement('canvas').getContext('2d');
  for (const e of all) {
    const own = [...e.childNodes].filter(n => n.nodeType === 3 && n.data.trim()); if (!own.length) continue;
    const s = css(e), dots = s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none', theirs = e.closest('[dir=auto],[dir=ltr]:not(html,body),.ltr,.src,#mwhere,.cut-off,.tt,a,.host,.path,[data-sg],.tc,[data-ext],[data-dlid]');
    if (s.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1 && !/auto|scroll/.test(s.overflowX) && !(dots && theirs && (e.clientWidth > 60 || e.closest('.tab')))) faults.push(`cut ${say(e)} ${e.scrollWidth} > ${e.clientWidth}`);   // (of a title at least a word or two must be left; tabs get as narrow as there are many)
    if (dots && s.overflowX !== 'visible' && s.whiteSpace.startsWith('nowrap')) { const n = own[0], at = n.data.search(/\S/), b = box(e); RANGE.setStart(n, at); RANGE.setEnd(n, at + 1); const r = RANGE.getBoundingClientRect(); if (r.width && (r.right < b.left + 1 || r.left > b.right - 1)) faults.push(`cut the beginning of ${say(e)}`); }
    for (const n of own) { RANGE.selectNodeContents(n); const r = RANGE.getBoundingClientRect(), v = view(e); if (!r.width) continue;
      if (!v.scroll && !dots && ![e, e.parentElement].some(x => css(x).textOverflow === 'ellipsis') && (r.left < v.l - 1.5 && css(e).overflowX !== 'visible' || r.right > v.r + 1.5 && css(e).overflowX !== 'visible')) faults.push(`cut ${say(e)}`);
      if (!v.scroll && !(dots && theirs) && (r.left < -1 || r.right > W + 1)) faults.push(`out ${say(e)} ${Math.round(r.left)}..${Math.round(r.right)} of ${W}`); }
  }
  // (a box that hides what does not fit, and cannot be scrolled: no words over its lower or upper edge)
  for (const e of all) { const n = [...e.childNodes].find(n => n.nodeType === 3 && n.data.trim()); if (!n || css(e).webkitLineClamp !== 'none') continue; RANGE.selectNodeContents(n); const r = RANGE.getBoundingClientRect(); for (let p = e; p && p !== document.body; p = p.parentElement) { const s = css(p).overflowY, q = box(p); if (/auto|scroll/.test(s)) break; if (/hidden|clip/.test(s) && (r.bottom > q.bottom + 4 || r.top < q.top - 4)) { faults.push(`cut ${say(e)} by the edge of ${say(p).slice(0, 12)}`); break; } } }
  if (document.documentElement.scrollWidth > W + 1) faults.push(`out the page is ${document.documentElement.scrollWidth} wide in ${W}`);

  for (const e of all) if (/auto|scroll/.test(css(e).overflowY) && css(e).scrollbarWidth !== 'none' && e.offsetWidth - e.clientWidth > 7 && e.scrollHeight <= e.clientHeight) faults.push(`out ${say(e).slice(0, 16)} has a scroll bar and nothing to scroll`);

  // what is pressed
  const press = all.filter(e => e.matches('button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=menuitem],[role=tab],summary') && !(e.disabled && e.matches('input')));
  for (const e of press) if (e.matches('button') && css(e).overflowY === 'visible' && e.scrollHeight > e.clientHeight + 1 && e.textContent.trim()) faults.push(`cut ${say(e)} is ${e.scrollHeight} high in ${e.clientHeight}`);
  // (the words of a box to tick stand beside it, or where the words of the other rows begin)
  for (const e of all) if (e.matches('label:has(>[type=checkbox])')) { const n = [...e.childNodes].find(n => n.nodeType === 3 && n.data.trim()); if (!n) continue; RANGE.selectNodeContents(n); const t = RANGE.getBoundingClientRect(), b = box(e), c = box(e.querySelector('input')), [far, gap] = css(e).direction === 'rtl' ? [b.right - t.right, c.left - t.right] : [t.left - b.left, t.left - c.right]; if (far > 40 && gap > 40) faults.push(`aside ${say(e)} ${Math.round(gap)} from its box`); }
  for (const e of press) if (!e.disabled && ![e.textContent, e.title, e.ariaLabel, e.placeholder, ...[...(e.labels || [])].map(l => l.textContent), ...[...e.querySelectorAll('img')].map(i => i.alt)].some(t => t && t.trim()) || (e.matches('select') && ![e.title, e.ariaLabel, ...[...e.labels].map(l => l.textContent)].some(t => t && t.trim()))) faults.push(`nameless ${say(e)}`);
  const spots = press.map(e => ({ e, r: box(e), v: view(e), layer: layer(e) })).filter(x => x.v.r - x.v.l > 1 && x.v.b - x.v.t > 1);
  for (const { e, r, v } of spots) {
    if (v.l < -1 || v.r > W + 1 || (!v.scroll && !moves && (v.t < -1 || v.b > H + 1))) faults.push(`out ${say(e)} ${[r.left, r.top, r.right, r.bottom].map(Math.round)} of ${W},${H}`);
    const big = [e, ...(e.closest('label') ? [e.closest('label')] : []), ...(e.id ? document.querySelectorAll(`label[for="${CSS.escape(e.id)}"]`) : [])].map(box);
    if (!big.some(b => b.width >= 27.5 && b.height >= 27.5) && !(e.matches('a') && css(e).display === 'inline' && e.parentElement.textContent.trim() !== e.textContent.trim())) faults.push(`small ${say(e)} ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
  }
  const clock = document.getElementById('clock'), above = document.getElementById('tiles'); if (clock && above && seen(clock) && seen(above) && box(clock).top < box(above).bottom) faults.push(`over #clock and #tiles ${Math.round(box(above).bottom - box(clock).top)}`);
  // fields: what is typed ends in "…" where it does not fit, what we ask for fits; both begin inside the round edge, and nothing of the system's drawing is left
  for (const { e, r } of spots) if (e.matches('select,input[type=color],input[type=text],input[type=search],input:not([type])')) {
    const s = css(e), rtl = s.direction === 'rtl', words = !e.matches('select,[type=color]');
    if (s.appearance !== 'none' && !words) faults.push(`theirs ${say(e)}`);
    if (words && /, 0\)$|transparent/.test(getComputedStyle(e, '::selection').backgroundColor)) faults.push(`theirs ${say(e)}, what is selected in it`);
    if (words && s.textOverflow !== 'ellipsis') faults.push(`cut ${say(e)} without "…"`);
    if (!words && !e.matches('[type=color]') && parseFloat(rtl ? s.paddingLeft : s.paddingRight) < 24) faults.push(`edge ${say(e)}, its arrow`);
    if (e.placeholder && !e.value) { PEN.font = s.font; const w = PEN.measureText(e.placeholder).width, room = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); if (w > room + 1) faults.push(`cut ${say(e)} "${e.placeholder}" ${w.toFixed(0)} > ${room.toFixed(0)}`); }
    let round = e; while (round && !(parseFloat(css(round).borderTopLeftRadius) > 0 && parseFloat(css(round).borderTopWidth) > 0)) round = round.parentElement;
    if (!words || !round || parseFloat(css(round).borderTopLeftRadius) < 14 || round.matches('#drop')) continue;   // (a corner takes nothing from the words of a high box)
    const q = box(round), from = rtl ? q.right - r.right + parseFloat(s.paddingRight) : r.left - q.left + parseFloat(s.paddingLeft); if (from < 10) faults.push(`edge ${say(e)} ${from.toFixed(0)}`);
  }
  // what lies over the page can be reached: nothing of the page, and no other layer, is over it (the bar is under an open menu)
  for (const x of spots) if (x.layer !== document.body && x.layer.id !== 'strip' && !x.v.scroll) { const h = document.elementFromPoint((x.v.l + x.v.r) / 2, (x.v.t + x.v.b) / 2); if (h && layer(h) !== x.layer) faults.push(`covered ${say(x.e)} by ${say(h)}`); }
  for (const p of document.querySelectorAll('#panel:not([hidden]),#drop:not([hidden]),#aiMenu:not([hidden]),#sug:not([hidden]),dialog[open]')) if (seen(p)) { const q = box(p); if (q.top < -1 || q.bottom > H + 1) faults.push(`out ${say(p).slice(0, 12)} ${Math.round(q.top)}..${Math.round(q.bottom)} of ${H}`); if (p.scrollWidth > p.clientWidth + 1) faults.push(`out ${say(p).slice(0, 12)} what is in it is ${p.scrollWidth} wide in ${p.clientWidth}`); for (const [x, y] of [[q.left + 20, q.top + 8], [q.right - 20, q.top + 8], [q.left + 20, q.bottom - 8], [q.right - 20, q.bottom - 8]]) { const h = document.elementFromPoint(x, y); if (h && !p.contains(h)) faults.push(`covered ${say(p).slice(0, 12)} by ${say(h)}`); } }
  // (addresses and code go from left to right in every language, and a centred line has no side)
  if (document.documentElement.dir === 'rtl') for (const e of all) { const s = css(e); if (s.display === 'inline' || !/start|left/.test(s.textAlign) || (s.direction !== 'ltr' && s.textAlign !== 'left') || e.closest('[dir=ltr],.ltr,.src,article,.path,#addr,.head,.cut') || e.matches('input') || ![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue;
    RANGE.selectNodeContents(e); if (box(e).width - RANGE.getBoundingClientRect().width > 24) faults.push(`aside ${say(e)}`); }

  // (an address alone on its line begins where the other lines begin)
  if (document.documentElement.dir === 'rtl') for (const e of all) { const s = css(e); if (s.direction !== 'ltr' || s.display === 'inline' || !/start|left/.test(s.textAlign) || e.matches('input,pre,article *') || css(e.parentElement).direction === 'ltr' || ![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue;
    RANGE.selectNodeContents(e); const r = RANGE.getBoundingClientRect(); if (r.height < parseFloat(s.fontSize) * 2 && box(e).right - r.right > 24) faults.push(`aside ${say(e)}`); }

  const head = document.querySelector('.row.head'), first = head && head.nextElementSibling; if (first && seen(head)) [...head.children].forEach((e, i) => { const a = box(e), b = box(first.children[i] || e), by = document.documentElement.dir === 'rtl' ? b.right - a.right : a.left - b.left; if (Math.abs(by) > 1) faults.push(`aside ${say(e)} ${Math.round(by)} from its column`); });
  const under = document.querySelector('.big+.note'); if (under && seen(under) && css(under).textAlign !== 'center') faults.push(`aside ${say(under)}`);   // (the words of a number stand under it)
  // (a button at the end of a field stands in the room the field keeps for it)
  for (const x of spots) if (x.e.matches('input,textarea')) { const s = css(x.e); x.v = { ...x.v, l: Math.max(x.v.l, x.r.left + parseFloat(s.paddingLeft)), r: Math.min(x.v.r, x.r.right - parseFloat(s.paddingRight)) }; }
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) { const a = spots[i], b = spots[j];
    if (a.layer !== b.layer || a.e.contains(b.e) || b.e.contains(a.e)) continue;
    if (Math.min(a.v.r, b.v.r) - Math.max(a.v.l, b.v.l) > 1.5 && Math.min(a.v.b, b.v.b) - Math.max(a.v.t, b.v.t) > 1.5) faults.push(`over ${say(a.e)} and ${say(b.e)}`); }

  // text that can be read
  if (o.axe) {
    const back = document.documentElement.style.background; if (o.behind) document.documentElement.style.background = o.behind;
    const r = await axe.run(o.skip ? { include: root, exclude: o.skip } : root, { runOnly: ['color-contrast'], resultTypes: ['violations', 'incomplete'] }); document.documentElement.style.background = back;
    for (const v of r.violations) for (const n of v.nodes) { const d = n.any[0].data; faults.push(`pale ${n.target} ${d.contrastRatio} ${d.fgColor} on ${d.bgColor}`); }
    // what it leaves open: text over a picture, a sign of one letter (that one it did measure), something half behind a menu
    for (const v of r.incomplete) for (const n of v.nodes) { const d = n.any[0].data || {}; if (d.contrastRatio && d.contrastRatio < 4.5) faults.push(`pale ${n.target} ${d.contrastRatio} ${d.fgColor} on ${d.bgColor}`); else open.push(`${n.target} ${d.messageKey}`); }
  }
  if (o.open) return open;
  return [...new Set(faults)];
}
export const JUDGE = String(judge);

/* the same for buttons that are held down (faces.mjs holds them all): letters 4.5 to 1, a drawing 3 to 1 */
function pressed(behind) {
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }), faults = [];
  const dot = colours => { pen.clearRect(0, 0, 1, 1); for (const c of colours) { pen.fillStyle = c; pen.fillRect(0, 0, 1, 1); } return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const light = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  for (const e of document.querySelectorAll('button:not(:disabled)')) {
    const words = e.textContent.trim(), ink = words ? e : e.querySelector('svg'); if (!ink || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const under = []; for (let p = ink; p; p = p.parentElement) under.unshift(getComputedStyle(p).backgroundColor);
    const s = getComputedStyle(ink), dim = +(/brightness\(([\d.]+)\)/.exec(getComputedStyle(e).filter) || [0, 1])[1], [a, b] = [dot([behind, ...under]), dot([behind, ...under, s.color])].map(c => light(c.map(v => v * dim))).sort((x, y) => y - x);
    const by = (a + .05) / (b + .05), at = e.id || `${e.parentElement.id || e.parentElement.className} ${e.className}`; if (by < (words ? 4.5 : 3)) faults.push(`pale when pressed ${at} "${words.slice(0, 20)}" ${by.toFixed(2)}`);
  }
  return faults;
}
export const PRESSED = String(pressed);

/* what the keyboard comes to can be seen while it is there, also where only the mouse shows it otherwise */
async function unseen() {
  const had = document.activeElement, faults = [], kinds = new Set(), shown = (e, opacityProperty) => e.checkVisibility({ opacityProperty, visibilityProperty: true });
  for (const e of document.querySelectorAll('button,a[href],input,select,textarea,[tabindex="0"]')) {
    const kind = e.id || e.className, label = e.closest('label'); if (e.tabIndex < 0 || e.disabled || kinds.has(kind) || !shown(e, false) || shown(e, true) || (label && shown(label, true))) continue;
    kinds.add(kind); e.focus({ preventScroll: true, focusVisible: true }); await new Promise(done => setTimeout(done, 30)); for (const a of document.getAnimations()) if (a.transitionProperty) a.finish();
    if (document.activeElement === e && !shown(e, true)) faults.push(`unseen ${kind} "${(e.title || e.textContent).trim().slice(0, 28)}"`);
  }
  if (had && had.focus) had.focus({ preventScroll: true }); return faults;
}
export const UNSEEN = String(unseen);

/* called before and while everything is under the mouse: what does not change then does not say that it can be pressed
   (what is chosen already looks chosen) */
function still() {
  const sign = e => [e, ...e.querySelectorAll('*')].flatMap(x => ['', '::before', '::after'].map(part => { const s = getComputedStyle(x, part); return [s.backgroundColor, s.backgroundImage, s.color, s.borderTopColor, s.filter, s.opacity, s.outlineStyle, s.textDecorationLine, s.transform].join(); })).join();
  const l = [...document.querySelectorAll('button:not(:disabled,.on,.sel),select:not(:disabled)')].filter(e => e.checkVisibility({ visibilityProperty: true })), was = window.wasThere; if (!was) { window.wasThere = new Map(l.map(e => [e, e.matches(':hover') ? '' : sign(e)])); return []; }   // (the real mouse may be on one)
  delete window.wasThere; return [...new Set(l.filter(e => was.get(e) === sign(e)).map(e => `still under the mouse: ${e.id || `${e.parentElement.id || e.parentElement.className} ${e.className}`} "${e.textContent.trim().slice(0, 20)}"`))];
}
export const STILL = String(still);
