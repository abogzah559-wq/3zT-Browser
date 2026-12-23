// What a program can say about how an interface looks: runs in the page, returns its faults as lines of text.
//   cut       words that are cut off: of ours never; of a website or a file (a title, an address) only at the end, with "…"
//   out       something outside the window, or a page that must be moved sideways to be read
//   over      two things to press over each other
//   small     something to press that is less than 28 x 28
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
  const RANGE = document.createRange();
  for (const e of all) {
    const own = [...e.childNodes].filter(n => n.nodeType === 3 && n.data.trim()); if (!own.length) continue;
    const s = css(e), dots = s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none', theirs = e.closest('[dir=auto],[dir=ltr]:not(html,body),.ltr,.cut-off,.tt,a,.host,.path,[data-sg],.tc,[data-ext],[data-dlid]');
    if (s.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1 && !/auto|scroll/.test(s.overflowX) && !(dots && theirs && (e.clientWidth > 60 || e.closest('.tab')))) faults.push(`cut ${say(e)} ${e.scrollWidth} > ${e.clientWidth}`);   // (of a title at least a word or two must be left; tabs get as narrow as there are many)
    if (dots && s.overflowX !== 'visible' && s.whiteSpace.startsWith('nowrap')) { const n = own[0], at = n.data.search(/\S/), b = box(e); RANGE.setStart(n, at); RANGE.setEnd(n, at + 1); const r = RANGE.getBoundingClientRect(); if (r.width && (r.right < b.left + 1 || r.left > b.right - 1)) faults.push(`cut the beginning of ${say(e)}`); }
    for (const n of own) { RANGE.selectNodeContents(n); const r = RANGE.getBoundingClientRect(), v = view(e); if (!r.width) continue;
      if (!v.scroll && !dots && ![e, e.parentElement].some(x => css(x).textOverflow === 'ellipsis') && (r.left < v.l - 1.5 && css(e).overflowX !== 'visible' || r.right > v.r + 1.5 && css(e).overflowX !== 'visible')) faults.push(`cut ${say(e)}`);
      if (!v.scroll && !(dots && theirs) && (r.left < -1 || r.right > W + 1)) faults.push(`out ${say(e)} ${Math.round(r.left)}..${Math.round(r.right)} of ${W}`); }
  }
  if (document.documentElement.scrollWidth > W + 1) faults.push(`out the page is ${document.documentElement.scrollWidth} wide in ${W}`);

  // what is pressed
  const press = all.filter(e => e.matches('button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=menuitem],[role=tab],summary') && !(e.disabled && e.matches('input')));
  const spots = press.map(e => ({ e, r: box(e), v: view(e), layer: layer(e) })).filter(x => x.v.r - x.v.l > 1 && x.v.b - x.v.t > 1);
  for (const { e, r, v } of spots) {
    if (v.l < -1 || v.r > W + 1 || (!v.scroll && !moves && (v.t < -1 || v.b > H + 1))) faults.push(`out ${say(e)} ${[r.left, r.top, r.right, r.bottom].map(Math.round)} of ${W},${H}`);
    const big = [e, ...(e.closest('label') ? [e.closest('label')] : []), ...(e.id ? document.querySelectorAll(`label[for="${CSS.escape(e.id)}"]`) : [])].map(box);
    if (!big.some(b => b.width >= 27.5 && b.height >= 27.5) && !(e.matches('a') && css(e).display === 'inline' && e.parentElement.textContent.trim() !== e.textContent.trim())) faults.push(`small ${say(e)} ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
  }
  // (a button at the end of a field stands in the room the field keeps for it)
  for (const x of spots) if (x.e.matches('input,textarea')) { const s = css(x.e); x.v = { ...x.v, l: Math.max(x.v.l, x.r.left + parseFloat(s.paddingLeft)), r: Math.min(x.v.r, x.r.right - parseFloat(s.paddingRight)) }; }
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) { const a = spots[i], b = spots[j];
    if (a.layer !== b.layer || a.e.contains(b.e) || b.e.contains(a.e)) continue;
    if (Math.min(a.v.r, b.v.r) - Math.max(a.v.l, b.v.l) > 1.5 && Math.min(a.v.b, b.v.b) - Math.max(a.v.t, b.v.t) > 1.5) faults.push(`over ${say(a.e)} and ${say(b.e)}`); }

  // text that can be read
  if (o.axe) {
    const back = document.documentElement.style.background; if (o.behind) document.documentElement.style.background = o.behind;
    const r = await axe.run(root, { runOnly: ['color-contrast'], resultTypes: ['violations', 'incomplete'], ...(o.skip ? { exclude: [[o.skip]] } : {}) }); document.documentElement.style.background = back;
    for (const v of r.violations) for (const n of v.nodes) { const d = n.any[0].data; faults.push(`pale ${n.target} ${d.contrastRatio} ${d.fgColor} on ${d.bgColor}`); }
    // what it leaves open: text over a picture, a sign of one letter (that one it did measure), something half behind a menu
    for (const v of r.incomplete) for (const n of v.nodes) { const d = n.any[0].data || {}; if (d.contrastRatio && d.contrastRatio < 4.5) faults.push(`pale ${n.target} ${d.contrastRatio} ${d.fgColor} on ${d.bgColor}`); else open.push(`${n.target} ${d.messageKey}`); }
  }
  if (o.open) return open;
  return [...new Set(faults)];
}
export const JUDGE = String(judge);
