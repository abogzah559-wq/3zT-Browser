'use strict';
const $ = id => document.getElementById(id);
let S = { tabs: [], activeId: null, url: '', isNewtab: true, lang: new URLSearchParams(location.search).get('lang') || 'ar' };
const en = () => S.lang === 'en';
const L = (ar, e) => (en() ? e : ar);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TIPS = {
  back: ['رجوع (Alt+←)، واضغط مطوّل للصفحات السابقة', 'Back (Alt+←), hold for the pages before'], forward: ['للأمام (Alt+→)، واضغط مطوّل للصفحات التالية', 'Forward (Alt+→), hold for the pages after'], reload: ['تحديث (F5)', 'Reload (F5)'],
  star: ['حفظ في المفضلة (Ctrl+D)', 'Bookmark (Ctrl+D)'], ext: ['الإضافات', 'Extensions'], menu: ['القائمة', 'Menu'], downloads: ['التنزيلات', 'Downloads'],
  prev: ['السابق (Shift+F3)', 'Previous (Shift+F3)'], next: ['التالي (F3)', 'Next (F3)'], endfind: ['إغلاق البحث (Esc)', 'Close the search (Esc)'],
  newtab: ['تبويب جديد (Ctrl+T)', 'New tab (Ctrl+T)'], translate: ['ترجمة الصفحة', 'Translate page'],
  song: ['وش الأغنية الشغالة؟', 'What song is playing?'], reader: ['وضع القراءة', 'Reader view'], tabsearch: ['البحث في التبويبات (Ctrl+Shift+A)', 'Search tabs (Ctrl+Shift+A)'], media: ['تحميل الفيديو أو الصور من هذي الصفحة', 'Download the video or photos on this page']
};
const ICO = {
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path d="M9 12a3 3 0 1 1 6 0a3 3 0 1 1 -6 0zM12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 1 16 0a8 8 0 1 1 -16 0zM12 8v4l3 2"/></svg>',
  search: '<svg viewBox="0 0 24 24"><path d="M5 11a6 6 0 1 1 12 0a6 6 0 1 1 -12 0zM20 20l-4.5-4.5"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 19h14"/></svg>',
  full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  code: '<svg viewBox="0 0 24 24"><path d="M9 7l-5 5 5 5M15 7l5 5-5 5"/></svg>',
  win: '<svg viewBox="0 0 24 24"><path d="M5.5 5h13a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-13a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2zM3.5 9h17"/></svg>',
  incog: '<svg viewBox="0 0 24 24"><path d="M3 11h18M6 11l2-6h8l2 6M4.5 16a3 3 0 1 1 6 0a3 3 0 1 1 -6 0zM13.5 16a3 3 0 1 1 6 0a3 3 0 1 1 -6 0zM10.5 16h3"/></svg>',
  hist: '<svg viewBox="0 0 24 24"><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4v4h4M12 8v4l3 2"/></svg>',
  print: '<svg viewBox="0 0 24 24"><path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M7 14h10v6h-10z"/></svg>',
  find: '<svg viewBox="0 0 24 24"><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM9 13.5a2.5 2.5 0 1 1 5 0a2.5 2.5 0 1 1 -5 0zM13.5 15.5l2 2"/></svg>',
  tr: '<svg viewBox="0 0 24 24"><path d="M3 5h9M7.5 3v2M5 5c.6 3 2.6 5.6 5.5 7M10 5c-.6 3-3 6-6.5 7.5M12.5 21l4-10 4 10M14 17.5h5"/></svg>',
  chip: '<svg viewBox="0 0 24 24"><path d="M8 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><path d="M3.5 12a8.5 8.5 0 1 1 17 0a8.5 8.5 0 1 1 -17 0zM3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M9 4h6l-1 6 4 4H6l4-4zM12 14v7"/></svg>',
  key: '<svg viewBox="0 0 24 24"><path d="M4 15a4 4 0 1 1 8 0a4 4 0 1 1 -8 0zM11 12l9-9M16 7l3 3M14 9l2 2"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M9 6v12M15 6v12"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
  retry: '<svg viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 9.5l5 5M21 9.5l-5 5"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 3l7 2.8v5.3c0 4.6-3 8.3-7 9.9-4-1.6-7-5.3-7-9.9V5.8zM9 12l2.1 2.1L15.2 10"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><path d="M10.5 8.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-7a2 2 0 0 1 -2 -2v-7a2 2 0 0 1 2 -2zM15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
};

/* ---------- the window's buttons (winbuttons.js), in their place from the first picture ---------- */
const placeButtons = winButtons($('winctl'), cmd => ui.send('win', cmd));
try { placeButtons(JSON.parse(new URLSearchParams(location.search).get('look'))); } catch (e) {}

/* ---------- what the main process says, as it changes (uistate.js); S has all of it ---------- */
const tabOf = new Map();   // id -> what is known of a tab
ui.on('tabs:patch', p => { const t = tabOf.get(p.id); if (!t) tabOf.set(p.id, p); else { Object.assign(t, p); drawTab(t); if ('pinned' in p) sizeTabs(); if ('url' in p) t.typed = ''; } });   // (typed: in the address, before you left it)
ui.on('tabs:order', ids => {
  S.tabs = ids.map(id => tabOf.get(id));
  for (const id of tabOf.keys()) if (!ids.includes(id)) tabOf.delete(id);
  if (!dragging) orderTabs();
  updateFull();
});
ui.on('counters', c => { Object.assign(S, c); if (openKind === 'shield') renderMenu('shield'); });
let addrTab = null, addrDirty = false, seen = '';   // the tab the address bar text belongs to; dirty = you typed in it; seen: its address as it is shown
/* an address for the eye: letters and digits of every language as they are. Everything else stays in its %.. form, and so does the host */
const eye = url => { const path = url.search(/[^:/?#][/?#]/) + 1; return !path ? url : url.slice(0, path) + url.slice(path).replace(/(%[89a-f][\da-f])+/gi, s => { try { return decodeURIComponent(s).replace(/[^\p{L}\p{M}\p{N}]|\p{DI}/gu, encodeURIComponent); } catch (e) { return s; } }); };
// (with the keyboard in it: the address itself, to be changed or copied. true: it was another one)
const address = () => { const a = $('addr'), to = document.activeElement === a && document.hasFocus() ? S.url : seen; addrDirty = false; if (a.value === to) return false; a.value = to; return true; };
ui.on('page:state', pageState);
function pageState(p) {
  const langChanged = 'lang' in p && p.lang !== S.lang, tabChanged = 'activeId' in p, was = S.activeId;
  Object.assign(S, p); if ('url' in p) seen = eye(S.url);
  const d = document.documentElement;
  if (d.lang !== S.lang) { d.lang = S.lang; d.dir = en() ? 'ltr' : 'rtl'; }   // (written again, it makes the page work out the look of everything in it)
  const b = document.body.classList;
  b.toggle('newtab', S.isNewtab); b.toggle('web', !S.isNewtab); b.toggle('loading', S.loading);
  b.toggle('private', S.private); b.toggle('translated', S.translated);
  b.toggle('isweb', S.isWeb);
  $('incog').hidden = !S.private; $('incog').title = L('نافذة متخفية: ما ينحفظ سجل ولا كوكيز', 'Incognito: no history or cookies are kept');
  $('back').disabled = !S.canGoBack;
  $('fwd').disabled = !S.canGoForward;
  $('star').classList.toggle('on', S.bookmarked);
  $('mediaBtn').hidden = !S.media;
  $('readerBtn').hidden = !(S.reader || S.readerOn);
  $('readerBtn').classList.toggle('on', !!S.readerOn);
  // the page of this tab is in the picture-in-picture window: a note in its place, with a way back
  $('pipNote').hidden = !S.pipHere; $('strip').hidden = !!S.alone;   // (a page on the whole screen: its menu comes without the bar)
  if (S.pipHere) { $('pipMsg').textContent = L('الفيديو شغّال في صورة داخل صورة', 'This video is playing in picture in picture'); $('pipBack').textContent = L('رجّعه هنا', 'Bring it back'); }
  $('act').title = S.isWeb ? (S.translated ? L('عرض الصفحة الأصلية', 'Show original') : TIPS.translate[en() ? 1 : 0]) : '';
  $('act').disabled = !S.isWeb;
  placeButtons(S.buttons);
  // another tab: the bar always shows that tab's address (nothing from the previous tab stays behind);
  // the same tab: what you are typing is kept, otherwise it follows the page
  const focused = document.activeElement === $('addr') && document.hasFocus();
  if (S.activeId !== addrTab) {
    const left = tabOf.get(addrTab), typed = tabOf.get(S.activeId)?.typed; if (left) left.typed = addrDirty && $('addr').value;
    addrTab = S.activeId; if (openKind === 'sug') closeDrop(); closeFind(was);
    address(); if (typed) { $('addr').value = typed; addrDirty = true; } else if (focused) $('addr').select();
  } else if (!addrDirty || !focused && 'url' in p) { const all = focused && $('addr').selectionStart === 0 && $('addr').selectionEnd === $('addr').value.length; if (address() && all) $('addr').select(); }
  if ('docs' in p) closeFind();   // (another page came: what was looked for was in the one before)
  asks();
  $('findq').placeholder = L('ابحث في الصفحة', 'Find in page');
  if (langChanged || 'readerOn' in p) applyTips();
  if (langChanged) { S.tabs.forEach(drawTab); sizeTabs(); }
  else if (tabChanged) { for (const id of [was, S.activeId]) { const t = tabOf.get(id); if (t) drawTab(t); } showOn(); }
  updateFull();
  renderPins();
  drawDl();
  if (!$('drop').hidden && openKind && openKind !== 'sug' && openKind !== 'tabs') renderMenu(openKind);
}
function applyTips() {
  document.querySelectorAll('[data-tip]').forEach(el => {
    const k = el.dataset.tip;
    if (k === 'reader' && S.readerOn) el.title = L('رجوع للصفحة الأصلية', 'Back to the page');
    else if (TIPS[k]) el.title = TIPS[k][en() ? 1 : 0];
  });
}
document.documentElement.lang = S.lang; document.documentElement.dir = en() ? 'ltr' : 'rtl';
applyTips();

/* ---------- 'blend' mode: the strip takes the colour of the site under it ---------- */
ui.on('tint', tint);
function tint(col) {
  const st = document.documentElement.style;
  if (!col) { document.body.classList.remove('tinted', 'light'); st.removeProperty('--tint'); return; }
  st.setProperty('--tint', `rgb(${col.join(',')})`);
  // how bright the tab you are on would be on this colour: its letters need 4.5 to 1, so what is brighter gets the dark ground
  const [r, g, b] = col.map(v => (v + (255 - v) * .34) / 255).map(v => (v < .0405 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)), lum = .2126 * r + .7152 * g + .0722 * b;
  document.body.classList.add('tinted');
  document.body.classList.toggle('light', lum > .155);
}

/* ---------- compact (bar only) or full (tabs row above the bar) ---------- */
let stripH = 0, dropHinting = false;   // (0: the browser is told once, whatever it was before)
function updateFull() {
  const full = !S.isNewtab || S.tabs.length > 1 || dropHinting || S.winCount > 1;   // more than one window: always show tabs so they can be dragged between windows
  document.body.classList.toggle('full', full); $('tabs').inert = !full;   // (nothing for the keyboard in a row that is not there)
  const h = full ? 96 : 56;
  if (h !== stripH) {
    stripH = h;
    document.documentElement.style.setProperty('--strip', h + 'px');
    ui.send('ui:height', h);
  }
}

/* ---------- tabs strip ---------- */
const list = $('tabList');
const letter = s => esc(([...s.trim()][0] || '?').toUpperCase());   // (whole: a small picture is two of JavaScript's letters)
function favHtml(t) {
  if (t.loading && !t.discarded) return '<span class="spin"></span>';
  if (t.favicon === 'app') return '<img src="app.png" alt="">';
  if (t.favicon) return `<img src="${esc(t.favicon)}" alt="" data-fb="${letter(t.title || '')}">`;
  return `<span class="glyph">${t.url ? letter(t.title || t.url) : ''}</span>`;
}
/* every tab keeps its element; only what changed in it is touched */
const elOf = new Map();
function tabEl(t) {
  let el = elOf.get(t.id); if (el) return el;
  el = document.createElement('div'); el.className = 'tab'; el.dataset.id = t.id; el.drawn = {};
  el.innerHTML = `<span class="fi"></span><span class="tt"></span><button class="x" data-close="${t.id}">${ICO.x}</button>`;
  elOf.set(t.id, el); drawTab(t);
  return el;
}
function drawTab(t) {
  const el = elOf.get(t.id); if (!el) return;
  const c = el.classList, was = el.drawn, [fi, tt] = el.children, x = el.lastElementChild;
  c.toggle('on', t.id === S.activeId); c.toggle('zz', !!t.discarded); c.toggle('pin', !!t.pinned); c.remove('closing');
  const fav = favHtml(t);
  if (was.fav !== fav) {
    was.fav = fav; fi.innerHTML = fav;
    const im = fi.querySelector('img[data-fb]'); if (im) im.onerror = () => { const s = document.createElement('span'); s.className = 'glyph'; s.textContent = im.dataset.fb; im.replaceWith(s); };
  }
  if (was.title !== t.title) tt.textContent = was.title = t.title;
  const close = L('إغلاق (Ctrl+W)', 'Close (Ctrl+W)'); if (x.title !== close) x.title = close;
  const snd = t.audible || t.muted ? `<button class="snd" data-mute="${t.id}" title="${t.muted ? L('تشغيل الصوت', 'Unmute') : L('كتم الصوت', 'Mute')}">${t.muted ? ICO.mute : ICO.vol}</button>` : '';
  if ((was.snd || '') !== snd) { was.snd = snd; const b = el.querySelector('.snd'); if (b) b.remove(); if (snd) x.insertAdjacentHTML('beforebegin', snd); }
}
/* the elements as the tabs are: new ones in, closed ones out, the rest in their order */
function orderTabs() {
  const first = !elOf.size, now = new Set(S.tabs.map(t => t.id)), gone = [...elOf].filter(([id]) => !now.has(id)), shut = gone.filter(([, el]) => el.shut);
  // closed with the mouse, which is still there: the others keep their size until it leaves, so that the next ✕ comes to where this one was
  if (shut.length && $('tabs').matches(':hover')) list.style.maxWidth = shut.reduce((w, [, el]) => w - (el === list.lastElementChild ? 0 : el.offsetWidth + 2), list.offsetWidth) + 'px';
  for (const [id, el] of gone) { el.remove(); elOf.delete(id); }
  let at = list.firstElementChild;
  for (const t of S.tabs) {
    const fresh = !elOf.has(t.id), el = tabEl(t);
    if (el === at) at = at.nextElementSibling; else list.insertBefore(el, at);
    if (fresh && !first) { list.style.maxWidth = ''; el.classList.add('new'); setTimeout(() => el.classList.remove('new'), 200); }   // only a tab that just opened
  }
  sizeTabs();
}
/* too many for every title: the first tabs give theirs up, as few as leaves room for the rest (one without its title is a
   little smaller than the others). That is only looked for where it matters: each look lays the whole bar out again */
function sizeTabs() {
  const tabs = [...list.querySelectorAll('.tab:not(.pin)')], n = tabs.length, wide = k => tabs[k].offsetWidth, w = n ? wide(0) : 99;
  const fill = k => tabs.forEach((el, i) => el.classList.toggle('narrow', i < k)), room = k => { fill(k); return k === n || wide(k) >= 74; };
  list.querySelectorAll('.tab.pin').forEach(el => el.classList.add('narrow'));
  let lo = w > 80 || w > 59 && room(0) ? 0 : w < 60 || wide(0) < 66 ? n : 1, hi = lo && n;
  while (lo < hi) { const k = (lo + hi) >> 1; if (room(k)) hi = k; else lo = k + 1; }
  fill(lo); if (!away) showOn();
}
let away = false;   // somebody turned the wheel to look at other tabs: the row stays there, until another tab is the one you are on
function showOn() { away = false; const on = list.querySelector('.tab.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
new ResizeObserver(sizeTabs).observe(list);
$('tabs').addEventListener('mouseleave', () => { list.style.maxWidth = ''; });
list.addEventListener('wheel', e => { away = true; if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) list.scrollLeft += e.deltaY * (en() ? 1 : -1); }, { passive: true });   // (sideways it goes by itself)

$('newTab').onclick = () => ui.send('tab', 'new');

/* where would a tab dropped at x (window px) go? used by the main process when merging windows */
window.tabIndexAt = x => {
  const els = [...list.querySelectorAll('.tab')];
  let i = 0;
  for (const el of els) { const r = el.getBoundingClientRect(), mid = r.left + r.width / 2; if (en() ? x > mid : x < mid) i++; }
  return i;
};
ui.on('drop-hint', x => {
  const m = $('dropMark'), tabs = $('tabs');
  if (x == null) { m.hidden = true; tabs.classList.remove('dropping'); dropHinting = false; updateFull(); return; }
  tabs.classList.add('dropping'); dropHinting = true; updateFull();
  const els = [...list.querySelectorAll('.tab')], i = tabIndexAt(x), tr = tabs.getBoundingClientRect();
  let px;
  if (!els.length) px = tr.width / 2;
  else if (i < els.length) { const r = els[i].getBoundingClientRect(); px = (en() ? r.left : r.right) - tr.left; }
  else { const r = els[els.length - 1].getBoundingClientRect(); px = (en() ? r.right : r.left) - tr.left; }
  m.style.left = (px - 1.5) + 'px'; m.hidden = false;
});

/* click / middle click / right click / drag */
let dragging = null, woke = 0, wokeT = 0, pulled = false;   // woke: the tab that a press went to just now. pulled: this press moved its tab
// cover the whole window while the tab is held, so the drag keeps going outside the strip
const hold = d => { ui.send('ui:expand', true); d.el.setPointerCapture(d.pointerId); };
list.addEventListener('pointerdown', e => {
  pulled = false;
  const tabEl = e.target.closest('.tab'); if (!tabEl) return;
  const id = +tabEl.dataset.id, button = e.target.closest('.x,.snd');
  if (e.button === 1) { e.preventDefault(); tabEl.shut = true; ui.send('tab', 'close', id); return; }
  if (e.button !== 0 || button && !tabEl.classList.contains('narrow')) return;
  dragging = { id, el: tabEl, x0: e.clientX, y0: e.clientY, moved: false, out: false, pointerId: e.pointerId };
  if (button) { dragging.free = true; return; }   // (all there is of a narrow tab is its ✕: it is pulled by that, too)
  if (id !== S.activeId) { woke = id; clearTimeout(wokeT); wokeT = setTimeout(() => { woke = 0; }, 1000); }
  ui.send('tab', 'activate', id); hold(dragging);
});
window.addEventListener('pointermove', e => {
  const d = dragging; if (!d) return;
  if (e.buttons === 0) { endDrag(); return; }   // the button was released somewhere we did not hear about
  if (d.out) return;
  if (!d.moved && Math.abs(e.clientX - d.x0) < 5 && Math.abs(e.clientY - d.y0) < 5) return;
  if (d.free) { hold(d); d.free = false; }
  d.moved = pulled = true; d.el.classList.add('drag');
  // pulled out of the strip: split into its own window. A window's only tab moves the whole window at once (to join another window)
  if (e.clientY > stripH + 26 || e.clientY < -18 || S.tabs.length === 1) {
    d.out = true; d.el.classList.remove('drag');
    ui.send('tab:dragout', { id: d.id, offX: e.clientX });
    return;
  }
  // reorder inside the strip
  const r0 = list.getBoundingClientRect(); const over = document.elementFromPoint(e.clientX, r0.top + r0.height / 2);
  const t = over && over.closest && over.closest('.tab');
  if (t && t !== d.el && t.parentNode === list) {
    const r = t.getBoundingClientRect(), mid = r.left + r.width / 2;
    const before = en() ? e.clientX < mid : e.clientX > mid;
    list.insertBefore(d.el, before ? t : t.nextSibling);
    try { d.el.setPointerCapture(d.pointerId); } catch (err) {}   // moving the element drops capture
  }
});
function endDrag(back) {
  const d = dragging; if (!d) return;
  dragging = null;
  d.el.classList.remove('drag');
  expand(!!openKind);
  if (d.out) { ui.send('tab:dragend'); orderTabs(); return; }
  if (d.moved && back !== true) {
    const to = [...list.querySelectorAll('.tab')].indexOf(d.el);
    ui.send('tab', 'move', { id: d.id, to }); setTimeout(() => dragging || orderTabs(), 150); return;   // (the order comes by itself, unless it is the old one: the tab must not go back for a moment)
  }
  orderTabs();
}
window.addEventListener('pointerup', endDrag);
/* this window is the one following the mouse (a tab pulled out): end the move as soon as the button is up */
let beingMoved = false;
ui.on('being-moved', v => { beingMoved = !!v; });
const moverUp = () => { if (!beingMoved) return; beingMoved = false; if (dragging && dragging.out) { endDrag(); return; } ui.send('tab:dragend'); };
window.addEventListener('mouseup', moverUp, true);
window.addEventListener('mousemove', e => { if (beingMoved && e.buttons === 0) moverUp(); }, true);
window.addEventListener('keydown', e => { if (e.key === 'Escape') endDrag(true); }, true);   // (the tabs in the order they had; a tab that was pulled out: src/tabdrag.js)
window.addEventListener('pointercancel', endDrag);
list.addEventListener('click', e => {
  const c = e.target.closest('[data-close]');
  // (not the second press of a double click on a narrow tab: the first one put the ✕ under the mouse)
  if (c) { const el = c.closest('.tab'); if (!pulled && !(e.detail > 1 && +c.dataset.close === woke) && !el.classList.contains('closing')) { el.shut = true; el.classList.add('closing'); setTimeout(() => ui.send('tab', 'close', +c.dataset.close), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 110); setTimeout(() => el.classList.remove('closing'), 1500); } return; }
  const m = e.target.closest('[data-mute]'); if (m) { ui.send('tab', 'mute', +m.dataset.mute); }
});
list.addEventListener('auxclick', e => { const t = e.target.closest('.tab'); if (t && e.button === 1) e.preventDefault(); });
list.addEventListener('contextmenu', e => { const t = e.target.closest('.tab'); if (t) { e.preventDefault(); ui.send('tab', 'menu', { id: +t.dataset.id, x: e.clientX, y: e.clientY }); } });
$('tabs').addEventListener('dblclick', e => { if (e.target === $('tabs') || e.target === list) ui.send('tab', 'new'); });

/* ---------- pinned extensions + popups ---------- */
function renderPins() {
  const box = $('pins'), list = S.pinned || [];
  const html = list.map(x => `<button class="ib" data-pin="${esc(x.id)}" title="${esc(x.name)}">${x.icon ? `<img src="${esc(x.icon)}" alt="">` : ICO.pin}</button>`).join('');
  if (box._html !== html) { box.innerHTML = html; box._html = html; }
}
function openExt(id, anchor) {
  const r = (anchor || $('ext')).getBoundingClientRect();
  ui.send('ext:popup', { id, rect: { x: r.left, y: r.top, w: r.width, h: r.height } });
}
$('pins').addEventListener('click', e => { const b = e.target.closest('[data-pin]'); if (b) openExt(b.dataset.pin, b); });
// any click in the toolbar (except on a pinned icon) closes an open extension popup
document.addEventListener('pointerdown', e => { if (!e.target.closest('[data-pin],[data-ext]')) ui.send('ext:popupClose'); }, true);

/* ---------- navigation ---------- */
/* a press goes one page; held, or with the right button: the pages to choose from; the wheel, or Ctrl: in a tab beside this one */
for (const [b, cmd, d] of [[$('back'), 'back', -1], [$('fwd'), 'forward', 1], [$('reload'), 'reload', 0]]) {
  let hold = 0, listed = false;
  const pages = () => { const r = b.getBoundingClientRect(); listed = true; ui.send('tab', 'pages', { d, x: en() ? r.left : r.right, y: r.bottom + 4 }); };
  b.onclick = e => { if (listed) listed = false; else if (e.ctrlKey) ui.send('tab', 'beside', d); else ui.send('tab', !d && S.loading ? 'stop' : cmd); };
  b.onauxclick = e => { if (e.button === 1) ui.send('tab', 'beside', d); };
  if (!d) continue;
  b.oncontextmenu = e => { e.preventDefault(); pages(); listed = false; };
  b.onpointerdown = e => { listed = false; if (e.button === 0) hold = setTimeout(pages, 500); };
  b.onpointerup = b.onpointerleave = () => clearTimeout(hold);
}
/* a link pulled here from a page: into the tab under it (or this one, over its address), else a new one */
$('strip').addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/uri-list')) e.preventDefault(); });
$('strip').addEventListener('drop', e => {
  const text = e.dataTransfer.getData('text/uri-list').split(/[\r\n]+/).find(x => /^https?:/i.test(x)); if (!text) return;
  e.preventDefault(); const t = e.target.closest('.tab'); ui.send('tab', 'go', { text, tab: t && +t.dataset.id, newTab: !t && !e.target.closest('#omni') });
});
$('star').onclick = () => ui.send('tab', 'bookmark');
$('mediaBtn').onclick = () => ui.send('media:open');
$('readerBtn').onclick = () => ui.send('reader:toggle');
$('pipBack').onclick = () => ui.send('pip:back');
$('tabSearch').onclick = () => (openKind === 'tabs' ? closeDrop() : openDrop('tabs', $('tabSearch')));
ui.on('tab-search', () => { if (openKind !== 'tabs') openDrop('tabs', $('tabSearch')); });

/* ---------- hover cards: title, site and a small picture of the tab ---------- */
let pvT = 0, pvId = null, pvShown = false, stripT = 0;
const tprev = $('tprev');
$('tabs').addEventListener('mouseenter', () => { if (Date.now() - stripT > 1500) { stripT = Date.now(); ui.send('tabs:strip'); } });   // the tab you are on, before you leave it
function hidePrev() {
  clearTimeout(pvT); pvId = null;
  if (!pvShown) return;
  pvShown = false; tprev.classList.remove('on');
  setTimeout(() => { if (!pvShown) { tprev.hidden = true; if (!openKind) expand(false); } }, 140);
}
/* only the picture of the tab: no card for the tab you are on, or for one with no picture yet */
async function showPrev(el) {
  const id = +el.dataset.id, t = S.tabs.find(x => x.id === id); if (!t || dragging || openKind) return;
  pvId = id;
  if (id === S.activeId) { if (pvShown) hidePrev(); pvId = id; return; }
  const p = await ui.invoke('tabs:preview', id);
  if (pvId !== id || dragging || openKind) return;
  el = list.querySelector(`.tab[data-id="${id}"]`); if (!el) return;   // the strip may have been drawn again meanwhile
  if (!p || !p.img) { if (pvShown) hidePrev(); pvId = id; return; }
  tprev.querySelector('.img').style.backgroundImage = `url("${p.img}")`;
  const r = el.getBoundingClientRect();
  tprev.hidden = false;
  const left = Math.max(8, Math.min(innerWidth - 256, en() ? r.left : r.right - 248));
  tprev.style.left = left + 'px';
  if (!permOn && !toastOn) ui.send('ui:expand', stripH + 200);
  requestAnimationFrame(() => { if (pvId === id) { tprev.classList.add('on'); pvShown = true; } });
}
list.addEventListener('mouseover', e => {
  const el = e.target.closest('.tab'); if (!el || +el.dataset.id === pvId) return;
  clearTimeout(pvT);
  pvT = setTimeout(() => showPrev(el), pvShown ? 0 : 500);
});
list.addEventListener('mouseleave', hidePrev);
list.addEventListener('mousedown', hidePrev, true);
window.addEventListener('blur', hidePrev);
$('act').onclick = () => { if (S.isWeb) ui.send('tab', 'translate'); };

/* ---------- tab search: every window's tabs, then the recently closed ones ---------- */
async function renderTabSearch(d) {
  const asked = ui.invoke('tabs:all');
  d.innerHTML = `<div class="tsq">${ICO.search}<input id="tsIn" spellcheck="false" placeholder="${esc(L('ابحث في التبويبات', 'Search tabs'))}"></div><div class="tsl" id="tsList"></div>`;
  const inp = d.querySelector('#tsIn'), box = d.querySelector('#tsList'); inp.focus({ preventScroll: true });
  const all = await asked; if (openKind !== 'tabs' || !all || !box.isConnected) return;
  let sel = 0, rows = [], later = 0; for (const x of [...all.tabs, ...all.closed]) x.eye = eye(x.url || '');
  const fav = x => x.favicon === 'app' ? '<img src="app.png" alt="">' : x.favicon ? `<img src="${esc(x.favicon)}" alt="">` : `<span class="ph"></span>`;
  const winName = x => x.here ? L('هذي النافذة', 'This window') : x.private ? L('متخفية', 'Incognito') : L('نافذة ', 'Window ') + x.winN;
  const draw = opening => {
    const q = inp.value.trim().toLowerCase();
    const hit = x => !q || (x.title || '').toLowerCase().includes(q) || (x.url || '').toLowerCase().includes(q) || x.eye.toLowerCase().includes(q);
    const open = all.tabs.filter(hit), closed = all.closed.filter(hit);
    rows = [...open.map(x => ({ x, kind: 'open' })), ...closed.map(x => ({ x, kind: 'closed' }))];
    if (sel >= rows.length) sel = Math.max(0, rows.length - 1);
    const h = []; let n = 0;
    const row = (x, end = '') => h.push(`<button class="mi${n === sel ? ' sel' : ''}" data-n="${n++}">${fav(x)}<span class="tc"><span class="t">${esc(x.title)}</span><span class="u">${esc(x.eye)}</span></span>${end}</button>`);
    if (open.length) h.push(`<div class="hd">${L('التبويبات المفتوحة', 'Open tabs')} · ${open.length}</div>`);
    for (const x of open) row(x, x.here ? (x.active ? `<span class="tsw here">${esc(L('الحالي', 'Current'))}</span>` : '') : `<span class="tsw">${esc(winName(x))}</span>`);
    if (closed.length) h.push(`<div class="hd">${L('مقفولة مؤخراً', 'Recently closed')}</div>`);
    for (const x of closed) row(x);
    if (!rows.length) h.push(`<div class="note">${L('ما لقيت تبويب بهذا الاسم.', 'No tab matches.')}</div>`);
    // while it opens, a few rows at a time, in the room they will all need: a long list does not hold it up
    clearTimeout(later); box.textContent = '';
    const more = k => { box.insertAdjacentHTML('beforeend', h.splice(0, k).join('')); box.style.minHeight = h.length ? rows.length * 44 + 'px' : ''; if (h.length) later = setTimeout(more, 20, k); };
    if (opening && !document.hidden) later = setTimeout(more, 20, 4); else more(h.length);   // (the next picture is busy: the bar's layer grows over the page)
  };
  const mark = n => { sel = n; box.querySelectorAll('.mi.sel').forEach(x => x.classList.remove('sel')); const b = box.querySelector(`[data-n="${n}"]`); if (b) b.classList.add('sel'); return b; };
  const go = n => { const r = rows[n]; if (!r) return; closeDrop(); ui.send('tabs:go', r.kind === 'closed' ? { closed: r.x.closed, url: r.x.url } : { win: r.x.win, id: r.x.id }); };
  inp.addEventListener('input', () => { sel = 0; draw(); d.scrollTop = 0; });
  inp.addEventListener('keydown', e => {
    const to = { ArrowDown: Math.min(rows.length - 1, sel + 1), ArrowUp: Math.max(0, sel - 1) }[e.key];
    if (to >= 0) { e.preventDefault(); const b = mark(to); if (b) b.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); go(sel); }
  });
  box.addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) go(+b.dataset.n); });
  box.addEventListener('mousemove', e => { const b = e.target.closest('[data-n]'); if (b && +b.dataset.n !== sel) mark(+b.dataset.n); });
  draw(!inp.value);
}

/* ---------- menus ---------- */
let openKind = null;
function expand(on) { ui.send('ui:expand', on || (permOn ? permQ.type !== 'ask' || permHeight() : toastOn && stripH + 80)); }   // (a question about the whole page covers all of it)
/* the note under the mouse (tip.js): the bar's layer grows by its height, unless it is larger already */
function tipRoom(h) {
  if (!openKind && !permOn && !toastOn && !pvShown) ui.send('ui:expand', h ? stripH + h : false);
  return h ? Infinity : 0;
}
function openDrop(kind, anchor) {
  if (ctx && kind !== 'ctx') closeDrop();
  openKind = kind; place(anchor);   // (first: asked for after the menu is in, its button's place would lay everything out once more)
  if (kind === 'shield') permChanged = false;
  if (kind === 'dl' && toastOn) keepToast();
  hideNote();
  $('drop').classList.toggle('wide', kind === 'dl');
  $('drop').classList.toggle('tabs', kind === 'tabs');
  hidePrev();
  $('drop').classList.toggle('ctx', kind === 'ctx');
  $('drop').hidden = false; $('backdrop').hidden = false;
  expand(true);
  renderMenu(kind);
}
let dropAt = null, wide = innerWidth;
function place(anchor) {
  $('backdrop').style.clipPath = openKind === 'sug' ? 'inset(var(--strip) 0 0)' : '';   // (what is typed can be pressed while they are open)
  if (openKind === 'ctx') return;
  dropAt = anchor;
  const s = $('drop').style, sug = openKind === 'sug', box = sug && $('omni').getBoundingClientRect(),
    r = !sug ? (anchor.hidden ? $('menuBtn') : anchor).getBoundingClientRect() : box.width < 240 ? $('bar').getBoundingClientRect() : box;   // (suggestions under a very short address: as wide as the bar)
  s.width = sug ? r.width + 'px' : '';
  // under its button, inside the window; its width is what toolbar.css says (--w), so nothing has to be laid out to know it
  s.left = sug ? r.left + 'px' : `clamp(8px,${en() ? `${r.right}px - var(--w)` : r.left + 'px'},100vw - var(--w) - 8px)`;
}
// (shorter in a narrow window: the field cuts it off without a "…" while it has the keyboard)
function asks() { $('addr').placeholder = innerWidth < 700 ? L('ابحث', 'Search') : innerWidth < 900 ? L('ابحث أو اكتب رابط', 'Search or type a URL') : L('ابحث في Google أو اكتب رابط', 'Search Google or type a URL'); }
// (a window made narrower or wider, with a menu open too)
window.addEventListener('resize', () => { if (wide === innerWidth) return; wide = innerWidth; asks(); if (openKind === 'ctx') closeDrop(); else if (dropAt && !$('drop').hidden) place(dropAt); });
/* n: what was chosen of a right-click menu */
function closeDrop(n = -1) {
  if ($('drop').hidden) return;
  const m = ctx; ctx = null;
  $('drop').hidden = true; $('backdrop').hidden = true; openKind = null; sugSel = -1; $('drop').html = ''; if (toastOn && $('toast').hidden) keepToast();
  $('drop').classList.remove('ctx'); $('drop').removeAttribute('role'); $('drop').style.top = $('drop').style.maxHeight = '';
  expand(false); if (!m) return;
  if (m.tabs) { openDrop('tabs', $('tabSearch')); $('tsIn').value = m.tabs[0]; $('tsIn').setSelectionRange(m.tabs[1], m.tabs[2]); }
  ui.send('menu:done', m.id, n);
}
/* the right-click menus of pages and tabs, at the mouse; src/menus.js says what is in them */
let ctx = null;
ui.on('menu', showCtx);
function showCtx(m) {
  const i = openKind === 'tabs' && $('tsIn'); if (i) m.tabs = [i.value, i.selectionStart, i.selectionEnd];   // (in the search of tabs: it is there again afterwards)
  closeDrop(); ctx = m; const d = $('drop'), { x, y, width, height, first } = m.at; wide = width;   // (over a page on the whole screen the bar gets its size only now)
  d.innerHTML = m.items.map((it, i) => it ? `<button class="mi" role="menuitem" tabindex="-1" data-n="${i}"${it.off ? ' disabled' : ''}><span class="t">${esc(it.label)}</span>${it.keys ? `<span class="sub">${esc(it.keys)}</span>` : ''}</button>` : '<div class="sep"></div>').join('');
  d.style.width = ''; d.style.maxHeight = height - 16 + 'px'; openDrop('ctx');
  const w = d.offsetWidth, h = d.offsetHeight, left = en() ? (x + w > width - 8 ? x - w : x) : (x - w < 8 ? x : x - w);
  d.style.left = Math.max(8, Math.min(width - w - 8, left)) + 'px'; d.style.top = (y + h <= height - 8 ? y : y - h >= 8 ? y - h : Math.max(8, height - h - 8)) + 'px'; d.scrollTop = 0;   // (no room under the mouse: above it, or as low as it fits)
  d.setAttribute('role', 'menu'); tell(L('قائمة', 'Menu')); if (first) ctxKey('Home');
}
// (the keyboard stays with the page, so a screen reader has to be told)
const tell = s => { if (document.ariaNotify) document.ariaNotify(s, { priority: 'high' }); };
function ctxKey(k) {
  if (!ctx) return; const all = [...$('drop').querySelectorAll('.mi:not(:disabled)')], at = all.findIndex(e => e.classList.contains('sel'));
  if (k === 'Escape' || k === 'Tab') { closeDrop(); return; }
  if (k === 'Enter' || k === ' ') { if (all[at]) all[at].click(); return; }
  const starts = i => all[i].querySelector('.t').textContent.toLowerCase().startsWith(k.toLowerCase());
  const to = k.length === 1 ? [...all.keys()].map(i => (at + 1 + i) % all.length).find(starts) ?? at : k === 'Home' ? 0 : k === 'End' ? all.length - 1 : at < 0 ? (k === 'ArrowUp' ? all.length - 1 : 0) : (at + (k === 'ArrowUp' ? -1 : 1) + all.length) % all.length;
  all.forEach((e, i) => e.classList.toggle('sel', i === to)); if (all[to]) { all[to].scrollIntoView({ block: 'nearest' }); tell(all[to].querySelector('.t').textContent); }
}
ui.on('menu-key', ctxKey);
$('drop').addEventListener('mousemove', e => { if (!ctx) return; const b = e.target.closest('.mi'), s = $('drop').querySelector('.sel'); if (s && s !== b) s.classList.remove('sel'); });
/* a question of the browser: one after another, over everything */
let asking = Promise.resolve();
ui.on('ask', q => { asking = asking.then(async () => { closeDrop(); openKind = 'ask'; expand(true); const a = await ask(q); openKind = null; expand(false); ui.send('ask:answer', q.id, a); }); });
ui.on('close-menus', closeDrop);
$('backdrop').addEventListener('mousedown', e => { e.preventDefault(); closeDrop(); if (document.activeElement === $('addr')) $('addr').blur(); ui.send('tab', 'giveBack'); });
// a button pressed with the mouse: the keyboard stays with the page, unless something opened that wants it
document.addEventListener('click', e => { if (e.detail && !openKind && e.target.closest('#strip button:not(.fbtn,#newTab)')) ui.send('tab', 'giveBack'); });
// a press on the bar: a right-click menu goes, as Windows' own do; the others when there is nothing under the mouse
$('strip').addEventListener('mousedown', e => { if (ctx || openKind && !e.target.closest('button,input,.tab')) closeDrop(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && openKind && openKind !== 'sug') { closeDrop(); ui.send('tab', 'focusPage'); } });
/* a menu of a button by the keyboard (that of a page or a tab has its own: ctxKey) */
const rows = () => [...$('drop').querySelectorAll('button:not(:disabled),.mi[tabindex]')].filter(b => b.closest('.mi,.row') === b || !b.closest('.mi'));
$('drop').addEventListener('keydown', e => {
  if (ctx || openKind === 'sug' || openKind === 'tabs' || openKind === 'ask') return;
  const all = rows(), at = all.indexOf(document.activeElement), to = { ArrowDown: at + 1, ArrowUp: at < 1 ? all.length - 1 : at - 1, Home: 0, End: all.length - 1 }[e.key];
  if (to !== undefined && all.length) { e.preventDefault(); all[to % all.length].focus(); } else if (e.key === 'Enter' && all[at] && !all[at].matches('button')) all[at].click();
});
/* what a key of the browser wants of the bar (src/commands.js) */
ui.on('bar', what => {
  if (what === 'menu') { if (openKind === 'menu') closeDrop(); else { openDrop('menu', $('menuBtn')); $('drop').focus(); } }
  else (what === 'last' ? $('menuBtn') : [...$('bar').querySelectorAll('button:not(:disabled)')].find(b => b.offsetParent)).focus();
});
/* the music button: one press listens to the tab that plays sound; the answer drops down with a copy button */
let songRes = null, songOn = false;
$('songBtn').onclick = async () => {
  if (songOn) return;                                   // already listening
  if (openKind === 'song') { closeDrop(); return; }
  songOn = true; songRes = null;
  $('songBtn').classList.add('listening');
  $('songBtn').title = L('يسمع…', 'Listening…');
  let r = null;
  try { r = await ui.invoke('song:id'); } catch (e) {}
  songOn = false;
  $('songBtn').classList.remove('listening');
  applyTips();
  songRes = r || { status: 'error' };
  if (songRes.status === 'busy') return;
  closeDrop(); openDrop('song', $('songBtn'));
};
$('ext').onclick = () => (openKind === 'ext' ? closeDrop() : openDrop('ext', $('ext')));
$('menuBtn').onclick = () => (openKind === 'menu' ? closeDrop() : openDrop('menu', $('menuBtn')));

async function renderMenu(kind) {
  const d = $('drop'), at = kind === 'tabs' ? -1 : rows().indexOf(document.activeElement); await fillMenu(kind, d);
  if (at >= 0 && openKind === kind && !d.contains(document.activeElement)) (rows()[at] || d).focus();   // (drawn again under the keyboard)
}
/* (written only when it is another one: a page that loads or a download would take a button away under the mouse: dlDraw) */
async function fillMenu(kind, d) {
  if (kind === 'tabs') return renderTabSearch(d);
  if (kind === 'song') {
    const r = songRes || { status: 'error' };
    if (r.status === 'found') {
      dlDraw(d, `<div class="song"><div class="st" dir="auto">${esc(r.title)}</div>${r.artist ? `<div class="sa" dir="auto">${esc(r.artist)}</div>` : ''}</div>
        <button class="mi" data-a="songCopy">${ICO.copy}<span class="t">${L('نسخ', 'Copy')}</span></button>`);
    } else {
      dlDraw(d, `<div class="note">${r.status === 'silent' ? L('ما فيه صوت شغال.', 'Nothing is playing.') : r.status === 'none' ? L('ما لقيت الأغنية.', 'Could not find the song.') : L('ما قدرت أتعرّف عليها الحين. جرّب مرة ثانية.', 'Could not check right now. Try again.')}</div>`);
    }
  } else if (kind === 'shield') {
    const host = (() => { try { return new URL(S.url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } })();
    dlDraw(d, `
      <div class="hd">${L('مانع الإعلانات والمتتبعات', 'Ad and tracker blocker')}</div>
      <div class="big" data-now></div>
      <div class="note">${L('محظورة في هذي الصفحة', 'blocked on this page')}</div>${!S.isWeb ? '' : `
      <div class="row"><span class="lbl">${esc(host)}</span>
        <button class="chip${S.adblock && !S.adSiteOff ? ' on' : ''}" data-a="adSite" ${S.adblock ? '' : 'disabled'}>${S.adSiteOff ? L('طافي لهذا الموقع', 'Off for this site') : L('شغّال', 'On')}</button></div>
      <div class="note">${L('لو موقع ما اشتغل صح، طفّه لهذا الموقع بس.', 'If a site breaks, turn it off for that site only.')}</div>`}
      <div class="sep"></div>
      <div class="row"><span class="lbl">${L('المانع لكل المواقع', 'Blocker for all sites')}</span>
        <button class="chip${S.adblock ? ' on' : ''}" data-a="adAll">${S.adblock ? L('شغّال', 'On') : L('طافي', 'Off')}</button></div>
      <div class="note">${L('المجموع من البداية:', 'Total so far:')} <span data-now></span> · ${L('القواعد:', 'rules:')} ${Number(S.adRules || 0).toLocaleString('en')}</div>`
      + permPanel(), [[S.adblock && !S.adSiteOff ? String(S.blocked) : '—'], [Number(S.blockedTotal || 0).toLocaleString('en')]]);
  } else if (kind === 'dl') {
    const items = await ui.invoke('dl:session') || [];
    if (openKind !== 'dl') return;
    let h = `<div class="hd">${L('التنزيلات', 'Downloads')}</div>`; const now = [];
    if (!items.length) h += `<div class="note">${L('ما فيه تنزيلات من فتحت المتصفح.', 'Nothing downloaded since the browser opened.')}</div>`;
    for (const x of items) {
      const ext = ((x.name || '').split('.').pop() || '').slice(0, 4).toUpperCase();
      const ico = x.icon ? `<img class="fi" src="${esc(x.icon)}" alt="">` : `<span class="fi ph">${esc(ext)}</span>`;
      let st = '', bar = '', acts = '';
      if (x.state === 'progressing') {
        st = x.paused ? L('متوقف مؤقتاً', 'Paused') + ' · ' + size(x.received) : dlRuns(x);
        bar = `<span class="pb${x.paused ? ' paused' : ''}${x.total ? '' : ' ind'}"><i></i></span>`;
        acts = `<button class="ab" data-dla="${x.paused ? 'resume' : 'pause'}" title="${x.paused ? L('استئناف', 'Resume') : L('إيقاف مؤقت', 'Pause')}">${x.paused ? ICO.play : ICO.pause}</button><button class="ab" data-dla="cancel" title="${L('إلغاء', 'Cancel')}">${ICO.x}</button>`;
      } else if (x.state === 'completed') {
        st = dlDone(x);
        if (x.exists) acts = `<button class="ab" data-dla="show" title="${L('عرض في المجلد', 'Show in folder')}">${ICO.folder}</button>`;
      } else {
        st = dlWhy(x); const next = dlNext(x);
        // (going on or starting over is asked on the page of the downloads: one of them deletes what is there)
        acts = x.error === 'proxy' ? `<button class="ab" data-a="downloads" title="${L('كل التنزيلات', 'All downloads')}">${ICO.retry}</button>` : next && `<button class="ab" data-dla="${next}" title="${DL_SAY[next === 'page' ? next : 'retry']()}">${next === 'page' ? ICO.globe : ICO.retry}</button>`;
      }
      const openable = x.state === 'completed' && x.exists; now.push([st, x.total ? Math.min(1, x.received / x.total) : 0]);
      h += `<div ${openable ? 'tabindex="-1" ' : ''}class="mi dli${openable ? ' ok' : ''}${x.state === 'completed' && !x.exists ? ' gone' : ''}" data-dlid="${esc(x.id)}"${openable ? ` draggable="true" title="${L('اضغط للفتح، أو اسحبه إلى موقع أو مجلد', 'Click to open, or drag it onto a website or a folder')}"` : ''}>
        ${ico}<span class="dt"><span class="t">${esc(x.name)}</span><span class="ds${x.state === 'cancelled' || x.state === 'interrupted' ? ' bad' : ''}" data-now></span>${bar}</span>${acts}</div>`;
    }
    h += `<div class="sep"></div><button class="mi" data-a="downloads">${ICO.down}<span class="t">${L('كل التنزيلات', 'All downloads')}</span><span class="sub">Ctrl+J</span></button>`;
    dlDraw(d, h, now);
  } else if (kind === 'notes') {
    const u = updateInfo || { to: '', notes: [] };
    dlDraw(d, `<div class="hd">${L('وش الجديد في', "What's new in")} 3zT ${esc(u.to)}</div>`
      + (u.notes.length ? `<ul class="notes">${u.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : `<div class="note">${L('تحسينات وإصلاحات.', 'Improvements and fixes.')}</div>`)
      + `<div class="sep"></div><button class="mi" data-a="relnotes">${ICO.globe}<span class="t">${L('صفحة النسخة في GitHub', 'Release page on GitHub')}</span></button>`);
  } else if (kind === 'ext') {
    if (!d.querySelector('[data-a=extAdd]')) d.innerHTML = `<div class="note">${L('جاري التحميل…', 'Loading…')}</div>`;
    const items = await ui.invoke('ext:list') || [];
    if (openKind !== 'ext') return;
    let h = `<div class="hd">${L('الإضافات', 'Extensions')}</div>`;
    if (!items.length) h += `<div class="note">${L('ما فيه إضافات للحين. افتح متجر كروم وأضف اللي تبي.', 'No extensions yet. Open the Chrome Web Store and add what you like.')}</div>`;
    for (const x of items) {
      h += `<div class="mi" tabindex="-1" data-ext="${esc(x.id)}" title="${esc(x.name)} ${esc(x.version)}">
        ${x.icon ? `<img src="${esc(x.icon)}" alt="">` : '<span class="ph"></span>'}<span class="t">${esc(x.name)}</span>
        ${x.options ? `<button class="sub" data-opt="${esc(x.options)}" title="${L('إعداداتها', 'Options')}">⚙</button>` : ''}
        <button class="pin${x.pinned ? ' on' : ''}" data-pinx="${esc(x.id)}" title="${x.pinned ? L('إلغاء التثبيت من الشريط', 'Unpin from the bar') : L('تثبيت في الشريط', 'Pin to the bar')}">${ICO.pin}</button>
        <button class="x" data-rm="${esc(x.id)}" title="${L('إزالة', 'Remove')}">${ICO.x}</button></div>`;
    }
    h += `<div class="sep"></div><button class="mi" data-a="store">${ICO.globe}<span class="t">${L('متجر كروم للإضافات', 'Chrome Web Store')}</span></button>
      <button class="mi" data-a="extImport">${ICO.down}<span class="t">${L('استيراد إضافاتي من كروم', 'Import my Chrome extensions')}</span></button>
      <button class="mi" data-a="extAdd">${ICO.plus}<span class="t">${L('إضافة مجلد إضافة…', 'Add extension folder…')}</span></button>`;
    dlDraw(d, h);
  } else if (kind === 'menu') {
    dlDraw(d, `
      <button class="mi" data-a="new">${ICO.plus}<span class="t">${L('تبويب جديد', 'New tab')}</span><span class="sub">Ctrl+T</span></button>
      <button class="mi" data-a="newWindow">${ICO.win}<span class="t">${L('نافذة جديدة', 'New window')}</span><span class="sub">Ctrl+N</span></button>
      <button class="mi" data-a="incognito">${ICO.incog}<span class="t">${L('نافذة متخفية', 'New incognito window')}</span><span class="sub">Ctrl+Shift+N</span></button>
      <div class="sep"></div>
      <button class="mi" data-a="history">${ICO.hist}<span class="t">${L('السجل', 'History')}</span><span class="sub">Ctrl+H</span></button>
      <button class="mi" data-a="downloads">${ICO.down}<span class="t">${L('التنزيلات', 'Downloads')}</span></button>
      <button class="mi" data-a="passwords">${ICO.key}<span class="t">${L('كلمات السر', 'Passwords')}</span></button>
      <button class="mi" data-a="shield">${ICO.shield}<span class="t">${L('مانع الإعلانات', 'Ad blocker')}</span><span class="sub" data-now></span></button>
      ${typeof S.asMade === 'boolean' ? `<div class="row"><span class="lbl">${L('شكل هذا الموقع', 'This site')}</span><button class="chip${S.asMade ? '' : ' on'}" data-a="darkSite" title="${L('لو موقع طلعت ألوانه غلط، خلّه كما صمّمه أصحابه', 'If a site has wrong colors, show it as it was made')}">${S.asMade ? L('كما صمّمه الموقع', 'As it was made') : L('داكن تلقائي', 'Automatic dark')}</button></div>` : ''}
      ${S.closedCount ? `<button class="mi" data-a="reopen">${ICO.clock}<span class="t">${L('إرجاع آخر تبويب مغلق', 'Reopen closed tab')}</span><span class="sub">Ctrl+Shift+T</span></button>` : ''}
      <div class="sep"></div>
      <button class="mi" data-a="find">${ICO.find}<span class="t">${L('بحث في الصفحة', 'Find in page')}</span><span class="sub">Ctrl+F</span></button>
      ${S.isWeb ? `<button class="mi" data-a="translate">${ICO.tr}<span class="t">${S.translated ? L('عرض الصفحة الأصلية', 'Show original') : L('ترجمة الصفحة', 'Translate page')}</span></button>` : ''}
      <button class="mi" data-a="print">${ICO.print}<span class="t">${L('طباعة…', 'Print…')}</span><span class="sub">Ctrl+P</span></button>
      <div class="row"><span class="lbl">${L('تكبير', 'Zoom')}</span>
        <button class="chip" data-z="-0.1">−</button><button class="chip" data-a="zoomReset" data-now></button><button class="chip" data-z="0.1">+</button>
        <button class="chip" data-a="fullscreen" title="F11">${ICO.full}</button></div>
      <div class="sep"></div>
      <button class="mi" data-a="tasks">${ICO.chip}<span class="t">${L('مدير المهام', 'Task manager')}</span><span class="sub">Shift+Esc</span></button>
      <button class="mi" data-a="devtools">${ICO.code}<span class="t">${L('أدوات المطور', 'Developer tools')}</span><span class="sub">F12</span></button>
      <button class="mi" data-a="settings">${ICO.gear}<span class="t">${L('الإعدادات', 'Settings')}</span></button>`,
      [[S.adblock && !S.adSiteOff ? Number(S.blocked || 0).toLocaleString('en') : L('طافي', 'Off')], [S.zoom + '%']]);
  }
}

$('drop').addEventListener('mousedown', e => { if (ctx || openKind === 'sug') e.preventDefault(); });   // (the keyboard stays in the field)
$('drop').addEventListener('click', async e => {
  const t = e.target;
  if (ctx) { const b = t.closest('[data-n]'); if (b) closeDrop(+b.dataset.n); return; }
  const pv = t.closest('[data-perm]'); if (pv) { ui.send('perm:set', { kind: pv.dataset.perm, value: pv.dataset.v }); permChanged = true; setTimeout(() => openKind === 'shield' && renderMenu('shield'), 120); return; }
  const dla = t.closest('[data-dla]'); if (dla) { const id = dla.closest('[data-dlid]').dataset.dlid; ui.send('dl:uiAct', id, dla.dataset.dla); if (/show|page/.test(dla.dataset.dla)) closeDrop(); else setTimeout(() => openKind === 'dl' && renderMenu('dl'), 150); return; }
  const dli = t.closest('.dli.ok'); if (dli) { ui.send('dl:uiAct', dli.dataset.dlid, 'open'); closeDrop(); return; }
  const rm = t.closest('[data-rm]'); if (rm) { await ui.invoke('ext:remove', rm.dataset.rm); renderMenu('ext'); return; }
  const sg = t.closest('[data-sg]'); if (sg) { go(sg.dataset.sg); return; }
  const opt = t.closest('[data-opt]'); if (opt) { ui.send('ext:options', opt.dataset.opt); closeDrop(); return; }
  const pinx = t.closest('[data-pinx]'); if (pinx) { ui.send('ext:pin', pinx.dataset.pinx); setTimeout(() => renderMenu('ext'), 80); return; }
  const exi = t.closest('[data-ext]'); if (exi) { const id = exi.dataset.ext; closeDrop(); setTimeout(() => openExt(id, $('ext')), 30); return; }
  const z = t.closest('[data-z]'); if (z) { ui.send('tab', 'zoom', +z.dataset.z); return; }
  const a = t.closest('[data-a]'); if (!a) return;
  const cmd = a.dataset.a;
  const simple = { new: ['tab', 'new'], newWindow: ['tab', 'newWindow'], incognito: ['tab', 'incognito'], history: ['tab', 'history'],
    reopen: ['tab', 'reopen'], translate: ['tab', 'translate'], print: ['tab', 'print'], tasks: ['tab', 'tasks'], passwords: ['tab', 'passwords'], settings: ['tab', 'settings'], store: ['tab', 'store'],
    downloads: ['misc', 'downloads'], fullscreen: ['misc', 'fullscreen'], devtools: ['misc', 'devtools'] };
  if (simple[cmd]) { ui.send('tab', 'focusPage'); ui.send(...simple[cmd]); closeDrop(); return; }   // (the keyboard goes back first: what is opened may want it)
  switch (cmd) {
    case 'zoomReset': ui.send('tab', 'zoomReset'); break;
    case 'relnotes': closeDrop(); go('https://github.com/abogzah559-wq/3zT-Browser/releases/tag/v' + (updateInfo ? updateInfo.to : '')); break;
    case 'adSite': ui.send('tab', 'adSite'); break;
    case 'darkSite': ui.send('tab', 'darkSite'); break;
    case 'shield': closeDrop(); setTimeout(() => openDrop('shield', $('menuBtn')), 30); break;
    case 'songCopy': {
      const r = songRes; if (!r || r.status !== 'found') break;
      ui.send('song:copy', r.artist ? `${r.title} - ${r.artist}` : r.title);
      a.innerHTML = `${ICO.check}<span class="t">${L('انتسخ', 'Copied')}</span>`; a.classList.add('done');
      setTimeout(() => { if (openKind === 'song') closeDrop(); }, 900);
      break;
    }
    case 'permReload': closeDrop(); ui.send('tab', 'reload'); break;
    case 'permAll': closeDrop(); ui.send('tab', 'settings'); break;
    case 'adAll': ui.send('set', 'adblock', !S.adblock); break;
    case 'find': closeDrop(); openFind(); break;
    case 'extAdd': {
      const r = await ui.invoke('ext:add');
      if (r && r.ok) toast(L('تمت إضافة: ', 'Added: ') + r.name);
      else if (r && r.error) toast(L('ما قدرت أضيفها: ', 'Could not add it: ') + r.error);
      if (openKind === 'ext') renderMenu('ext');
      break;
    }
    case 'extImport': {
      $('drop').innerHTML = `<div class="note">${L('جاري نقل الإضافات من كروم…', 'Importing extensions from Chrome…')}</div>`;
      const r = await ui.invoke('ext:importChrome');
      if (r) toast(L(`انضافت ${r.imported.length} من إضافات كروم`, `Extensions imported from Chrome: ${r.imported.length}`) + (r.imported.length ? ': ' + r.imported.join('، ') : ''));
      if (openKind === 'ext') renderMenu('ext');
      break;
    }
  }
});

/* ---------- address bar + suggestions (history + Google) ---------- */
const addr = $('addr');
let sugItems = [], sugSel = -1, sugSeq = 0, sugT = 0, sugFor = '', own = '', google = [];   // sugFor: what the list was drawn for; own: what was typed, not a suggestion; google: what it said last
// (selecting would take the keyboard back; and what you have typed is gone on with, not written over)
addr.addEventListener('focus', () => { if (addrDirty) return; address(); setTimeout(() => document.activeElement === addr && addr.select(), 0); });
// your searches show only when you click the empty bar yourself (not when a new tab puts the cursor there)
addr.addEventListener('mousedown', () => { if (!addr.value.trim() && openKind !== 'sug') setTimeout(updateSug, 0); });
addr.addEventListener('input', () => { clearTimeout(sugT); sugT = setTimeout(updateSug, 60); });
addr.addEventListener('blur', () => { if (openKind === 'sug') closeDrop(); if (!addrDirty) address(); });
addr.addEventListener('input', () => { addrDirty = true; own = addr.value; if (sugSel >= 0) { sugSel = -1; drawSug(); } });   // (typed on: none is chosen any more)
addr.addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.preventDefault(); closeDrop(); addrDirty = false; addr.blur(); ui.send('tab', 'focusPage'); return; }
  const s = openKind === 'sug' && sugItems[sugSel], n = sugItems.length;
  if (e.key === 'Enter') {   // Ctrl: www.….com; and Shift with it: in a new window; Alt: in a new tab
    e.preventDefault(); const v = s ? s.v : addr.value; go(e.ctrlKey && /^[\w-]+$/.test(v.trim()) ? `www.${v.trim()}.com` : v, e.altKey, e.ctrlKey && e.shiftKey); return;
  }
  if (e.key === 'Delete' && e.shiftKey && s && s.past) {   // forgotten: it is not in the history any more
    e.preventDefault(); ui.invoke('history:delete', s.past); sugItems.splice(sugSel, 1); sugSel = Math.min(sugSel, n - 2);
    if (n < 2) closeDrop(); else drawSug(); addr.value = sugSel >= 0 ? sugItems[sugSel].v : own; return;
  }
  const by = { ArrowDown: 1, ArrowUp: -1, Tab: e.shiftKey ? -1 : 1 }[e.key];
  if (openKind === 'sug' && by && n && !(e.key === 'Tab' && by < 0 && sugSel < 1)) {
    e.preventDefault(); sugSel = by > 0 ? (sugSel + 1) % n : (sugSel < 1 ? n : sugSel) - 1;
    addr.value = sugItems[sugSel].v; drawSug();
  }
});
$('omni').addEventListener('submit', e => e.preventDefault());
function go(v, newTab, newWindow) {
  addrDirty = false;
  v = (v || '').trim(); if (!v) return;
  closeDrop(); addr.blur();
  ui.send('tab', 'go', { text: v, newTab: !!newTab, newWindow: !!newWindow });
}
async function updateSug() {
  const q = addr.value.trim(), my = ++sugSeq, late = () => my !== sugSeq || document.activeElement !== addr;
  // empty bar: your recent searches (like Chrome)
  if (!q) {
    const past = await ui.invoke('search:history', '', 8) || [];
    if (late()) return;
    return void showSug(past.map(s => ({ v: s, label: s, ico: ICO.clock, past: { search: s } })));
  }
  const asked = ui.invoke('suggest', q, S.lang), [past, hist] = await Promise.all([ui.invoke('search:history', q, 3), ui.invoke('history:search', q, 6)]);
  const yours = (past || []).map(s => ({ v: s, label: s, ico: ICO.clock, past: { search: s } })); let pages = 0;
  for (const h of hist || []) {
    if (/^https:\/\/(www\.)?google\.[a-z.]+\/search\?/i.test(h.url) || pages >= 3) continue;   // searches are listed above
    pages++; yours.push({ v: h.url, past: h.url, label: h.title || h.url, sub: eye(h.url).replace(/^https?:\/\/(www\.)?/, '').slice(0, 40), ico: h.favicon ? `<img src="${esc(h.favicon)}" alt="">` : ICO.globe });
  }
  /* `list` and what Google says that is not in it, nine at most */
  const and = (list, words) => { list = list.slice(); for (const s of words) if (list.length < 9 && !list.some(x => x.v.toLowerCase() === s.toLowerCase())) list.push({ v: s, label: s, ico: ICO.search }); return list; };
  const show = list => { sugFor = q; if (showSug(list)) warmFor(q, list[0].v); };
  // Google has a moment, so that the list is drawn once. After that yours do not wait for it, nor what it said before and still fits
  const said = await Promise.race([asked, new Promise(r => setTimeout(r, 100))]); if (late()) return;
  const now = and(yours, said || google.filter(s => s.toLowerCase().includes(q.toLowerCase()))); if (said || now.length) show(now);
  google = said || await asked || []; if (said || late()) return;
  if (openKind !== 'sug' || sugFor !== q || sugSel < 0 && !$('drop').matches(':hover')) return show(and(yours, google));
  const n = sugItems.length; sugItems = and(sugItems, google);   // (one of them is chosen, or under the mouse: they stay as they are)
  $('drop').insertAdjacentHTML('beforeend', sugItems.slice(n).map(sugRow).join('')); $('drop').html = '';
}
function warmFor(typed, first) {
  const site = v => { v = String(v || '').trim(); if (/^https?:\/\//i.test(v)) return v; if (!/\s/.test(v) && /^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(v)) return 'https://' + v; return ''; };
  const u = site(typed) || site(first) || 'https://www.google.com';
  try { ui.send('net:warm', new URL(u).origin); } catch (e) {}
}
function showSug(items) {
  sugItems = items; sugSel = -1;
  if (!items.length) { if (openKind === 'sug') closeDrop(); return false; }
  const opens = openKind !== 'sug'; if (opens) { closeDrop(); openKind = 'sug'; }
  place(addr); if (!opens) drawSug();
  else { $('drop').innerHTML = '<div class="mi"></div>'.repeat(items.length); $('drop').hidden = $('backdrop').hidden = false; expand(true); setTimeout(() => openKind === 'sug' && drawSug(), 20); }   // (its rows' text with the next picture: this one is busy with the panel)
  return true;
}
const sugRow = s => `<div class="mi${s === sugItems[sugSel] ? ' sel' : ''}" data-sg="${esc(s.v)}">${s.ico}<span class="t">${esc(s.label)}</span>${s.sub ? `<span class="sub">${esc(s.sub)}</span>` : ''}</div>`;
function drawSug() { dlDraw($('drop'), sugItems.map(sugRow).join('')); }
ui.on('focus-address', () => { closeFind(); addr.focus(); addr.select(); });

/* ---------- find in page (inside the bar) ---------- */
const fq = $('findq');
function openFind() { $('omni').classList.add('finding'); fq.focus(); fq.select(); if (fq.value) ui.send('find', { text: fq.value }); }
function closeFind(id = S.activeId) { if (!$('omni').classList.contains('finding')) return; $('omni').classList.remove('finding'); $('findCount').textContent = ''; ui.send('find:stop', id); }
ui.on('find-open', () => { openFind(); });
fq.addEventListener('input', () => { ui.send('find', { text: fq.value }); if (!fq.value) $('findCount').textContent = ''; });
fq.addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.preventDefault(); closeFind(); ui.send('tab', 'focusPage'); }
  if (e.key === 'Enter') { e.preventDefault(); ui.send('find', { text: fq.value, forward: !e.shiftKey, next: true }); }
});
$('findNext').onclick = () => ui.send('find', { text: fq.value, forward: true, next: true });
$('findPrev').onclick = () => ui.send('find', { text: fq.value, forward: false, next: true });
$('findClose').onclick = () => { closeFind(); ui.send('tab', 'focusPage'); };
ui.on('found', r => { $('findCount').textContent = fq.value ? `${r.active || 0}/${r.matches || 0}` : ''; });

/* ---------- what waits under the bar: a password to be kept, what an update has changed (small notes: note.js) ---------- */
let toastOn = false, toastT = 0, toastMs = 0;
/* it is there for its time; a question of a site and the list of downloads go first, and then it has its time again */
function keepToast() { const wait = permOn || openKind === 'dl'; $('toast').hidden = wait; clearTimeout(toastT); if (!wait) toastT = setTimeout(hideToast, toastMs); }
function offer(text, btns, opts = {}) {
  const t = $('toast');
  t.innerHTML = (opts.sub ? `<span class="t2"><span>${esc(text)}</span><small>${esc(opts.sub)}</small></span>` : `<span>${esc(text)}</span>`)
    + btns.map((b, i) => `<button class="${b.alt ? '' : 'main'}" data-i="${i}">${esc(b.label)}</button>`).join('');
  t.querySelectorAll('button').forEach(b => { b.onclick = () => { const x = btns[+b.dataset.i]; hideToast(); x.fn && x.fn(); }; });
  t.classList.toggle('ok', !!opts.ok);
  toastOn = true; toastMs = opts.ms; keepToast();
  if (!openKind && !permOn) ui.send('ui:expand', stripH + 80);
}
ui.on('pw-offer', pwOffer);
function pwOffer(o) {
  const answer = choice => ui.send('pw:answer', { id: o.id, choice });
  offer(o.update ? L('تحديث كلمة السر المحفوظة؟', 'Update saved password?') : L('حفظ كلمة السر؟', 'Save password?'),
    [{ label: o.update ? L('تحديث', 'Update') : L('حفظ', 'Save'), fn: () => answer('save') },
     { label: L('لا', 'No'), alt: true, fn: () => answer('no') },
     ...(o.update ? [] : [{ label: L('أبداً لهذا الموقع', 'Never for this site'), alt: true, fn: () => answer('never') }])],
    { sub: `${o.username || L('(بدون اسم مستخدم)', '(no username)')} · ${o.host}`, ms: 20000 });
}
function hideToast() { $('toast').hidden = true; toastOn = false; permFit(); }
/* after a silent update: a calm green note for 3 seconds, "Details" shows what changed */
let updateInfo = null;
ui.on('updated', u => {
  updateInfo = { to: String(u.to || ''), notes: Array.isArray(u.notes) ? u.notes.slice(0, 30) : [] };
  offer(L(`تم تحديث 3zT إلى ${updateInfo.to}`, `3zT was updated to ${updateInfo.to}`),
    [{ label: L('التفاصيل', 'Details'), alt: true, fn: () => openDrop('notes', $('menuBtn')) }], { ok: true, ms: 3000 });
});
let dlDoneUntil = 0, dlFresh = false;   // dlFresh: a download finished and the list was not opened since
function drawDl() {
  const b = $('dlBtn'), d = S.dl || { active: 0, progress: -1 };
  const show = d.active > 0 || d.session > 0 || Date.now() < dlDoneUntil;
  b.hidden = !show; if (!show) return;
  b.classList.toggle('busy', d.active > 0);
  b.classList.toggle('fresh', !d.active && dlFresh);
  b.classList.toggle('ind', d.active > 0 && d.progress < 0);
  $('dlRing').style.strokeDashoffset = d.active && d.progress >= 0 ? String(100.5 * (1 - d.progress)) : '';
  b.title = d.active ? L(`جاري تنزيل ${d.active}`, `${d.active} downloading`) : L('التنزيلات', 'Downloads');
}
$('dlBtn').onclick = () => { dlFresh = false; drawDl(); openKind === 'dl' ? closeDrop() : openDrop('dl', $('dlBtn')); };
ui.on('download', d => {
  if (d.state === 'completed' && openKind !== 'dl') dlFresh = true;
  if (d.state === 'cancelled' || d.state === 'interrupted') { drawDl(); }
  if (openKind === 'dl') { dlDoneUntil = d.state === 'completed' ? Date.now() + 8000 : dlDoneUntil; return; }   // the list is open: it already shows it
  const page = { label: L('التنزيلات', 'Downloads'), fn: () => ui.send('misc', 'downloads') };
  if (d.state === 'completed') { dlDoneUntil = Date.now() + 8000; setTimeout(drawDl, 8100); drawDl(); toast(L('تم التنزيل: ', 'Downloaded: ') + d.name, [{ label: L('عرض في المجلد', 'Show in folder'), fn: () => ui.send('download:show', d.path) }, page]); }
  else if (d.state === 'interrupted') toast(L('توقف التنزيل: ', 'Download stopped: ') + d.name, page);
  else if (d.state === 'started') toast(L('جاري التنزيل: ', 'Downloading: ') + d.name, page);
});

/* ---------- site permissions: a small question under the address bar, never a blocking window ---------- */
const PK = {
  camera: ['الكاميرا', 'your camera', '<rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 11l5-3v8l-5-3z"/>'],
  microphone: ['المايك', 'your microphone', '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'],
  geolocation: ['موقعك', 'your location', '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'],
  notifications: ['الإشعارات', 'notifications', '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>'],
  'clipboard-read': ['قراءة الحافظة', 'to read the clipboard', '<rect x="6" y="4.5" width="12" height="16" rx="2"/><path d="M9.5 4.5V3h5v1.5"/>'],
  midi: ['أجهزة MIDI', 'MIDI devices', '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M8 6v7M12 6v7M16 6v7"/>'],
  'window-management': ['أماكن النوافذ والشاشات', 'window placement', '<rect x="3" y="5" width="11" height="9" rx="1.5"/><rect x="10" y="10" width="11" height="9" rx="1.5"/>'],
  'idle-detection': ['يعرف إذا كنت بعيد عن الجهاز', 'to know when you are away', '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'],
  usb: ['جهاز USB', 'a USB device', '<path d="M12 3v13M10 6l2-3 2 3M8 9v3l4 3 4-3V9"/><circle cx="12" cy="19" r="2"/>'],
  hid: ['جهاز HID', 'an HID device', '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 11h2M11 11h2M15 11h2M8 14h8"/>'],
  serial: ['منفذ تسلسلي', 'a serial port', '<path d="M5 8h14l-2 8H7z"/><path d="M9 12h.01M12 12h.01M15 12h.01"/>'],
  'local-fonts': ['الخطوط اللي في جهازك', 'the fonts of your computer', '<path d="M4 19l5.5-14L15 19M6 14h7"/><circle cx="18" cy="16" r="3"/><path d="M21 12.5V19"/>'],
  files: ['يعدّل ملفات عندك', 'to change files of yours', '<path d="M13 3H6v18h12v-8M13 3l5 5M13 3v5h5"/><path d="M9 17l1-3 7-7"/>'],
  screen: ['مشاركة الشاشة', 'to share your screen', '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/>']
};
const pName = k => (PK[k] ? L(PK[k][0], PK[k][1]) : k);
// on a line of its own, not in the middle of a question
const pTitle = k => (en() ? pName(k).replace(/^(your|an?|to) /, '').replace(/^./, c => c.toUpperCase()) : pName(k).replace(/^يعرف/, 'معرفة').replace(/^يعدّل/, 'تعديل'));
const pIco = (k, off) => `<svg viewBox="0 0 24 24">${PK[k] ? PK[k][2] : ''}${off ? '<path d="M4 4l16 16"/>' : ''}</svg>`;
var permQ = null, permOn = false, permT = 0, permChanged = false;   // var: used by expand() above
const PERM_MS = 6000;               // long enough to read, short enough not to get in the way
function permHeight() { const e = $('perm'); return Math.ceil(e.getBoundingClientRect().bottom + 14); }
function permFit() { if (!openKind) expand(false); }
function permAnswer(choice, pick) {
  if (!permQ) return;
  ui.send('perm:answer', { id: permQ.id, choice, pick });
  hidePerm();
}
function hidePerm() { clearTimeout(permT); permQ = null; permOn = false; const d = document.querySelector('dialog.ask:not(:modal)'); if (d) d.close(); $('perm').hidden = true; $('perm').className = ''; if (toastOn) keepToast(); permFit(); }
function armPerm(ms) { clearTimeout(permT); permT = setTimeout(() => permAnswer('ignore'), ms); }
ui.on('perm-cancel', id => { if (permQ && permQ.id === id) hidePerm(); });
ui.on('perm-ask', askPerm);
function askPerm(q) {
  permQ = q; permOn = true;
  if (toastOn) keepToast();
  // about the page as a whole: to be left, a name and a password for it
  if (q.over) { ask(q.over, true).then(a => { if (permQ === q) permAnswer(a.ok ? 'allow' : 'ignore', JSON.stringify(a.fields)); }); permFit(); return; }
  const el = $('perm'); el.className = q.type;
  if (q.type === 'ask') {
    const what = q.kinds.map(pName);
    const list = what.length > 1 ? what.slice(0, -1).join(L('، ', ', ')) + L(' و', ' and ') + what[what.length - 1] : what[0];
    el.innerHTML = `<span class="pi">${q.kinds.slice(0, 2).map(k => pIco(k)).join('')}</span>
      <span class="pt"><b>${esc(q.host)}</b> ${/^(ي|to )/.test(list) ? L('يبي', 'wants') : L('يبي يستخدم', 'wants to use')} ${esc(list)}${what[0] === pName('files') ? L('. بعد السماح احفظ مرة ثانية', '. Save again after allowing it') : ''}</span>
      <button class="pa" data-pc="allow">${L('سماح', 'Allow')}</button><button data-pc="block">${L('رفض', 'Block')}</button>
      <i class="pbar"></i>`;
    armPerm(PERM_MS);
  } else if (q.type === 'device') {
    el.innerHTML = `<div class="ph">${pIco(q.kind)}<span><b>${esc(q.host)}</b> ${L('يبي يتصل ب', 'wants to connect to ')}${esc(pName(q.kind))}</span></div>
      <div class="pl">${q.devices.length ? q.devices.map(d => `<button class="pd" data-pick="${esc(d.id)}">${esc(d.name || d.id)}</button>`).join('') : `<div class="pn">${L('ما فيه أجهزة متصلة.', 'No devices found.')}</div>`}</div>
      <div class="pf"><button data-pc="ignore">${L('إلغاء', 'Cancel')}</button></div>`;
  } else if (q.type === 'screen') {
    const screens = q.sources.filter(x => x.screen), winds = q.sources.filter(x => !x.screen);
    const grid = arr => arr.map(x => `<button class="ps" data-pick="${esc(x.id)}" title="${esc(x.name)}">${x.thumb ? `<img src="${esc(x.thumb)}" alt="">` : '<span class="pe"></span>'}<span class="cut-off">${esc(x.name)}</span></button>`).join('');
    el.innerHTML = `<div class="ph">${pIco('screen')}<span><b>${esc(q.host)}</b> ${L('يبي يشوف شاشتك. اختر وش تشارك:', 'wants to see your screen. Choose what to share:')}</span></div>
      <div class="pl">${screens.length ? `<div class="pg-t">${L('الشاشة كاملة', 'Entire screen')}${q.audio ? ` <small>${L('(مع صوت الجهاز)', '(with computer sound)')}</small>` : ''}</div><div class="pg">${grid(screens)}</div>` : ''}
      ${winds.length ? `<div class="pg-t">${L('نافذة', 'A window')}</div><div class="pg">${grid(winds)}</div>` : ''}</div>
      <div class="pf"><button data-pc="ignore">${L('إلغاء', 'Cancel')}</button></div>`;
  }
  el.hidden = false;
  requestAnimationFrame(permFit);
}
$('perm').addEventListener('click', e => {
  const c = e.target.closest('[data-pc]'); if (c) { permAnswer(c.dataset.pc); return; }
  const p = e.target.closest('[data-pick]'); if (p) permAnswer('allow', p.dataset.pick);
});
// reading it: the bar waits
$('perm').addEventListener('mouseenter', () => { if (permQ && permQ.type === 'ask') { clearTimeout(permT); $('perm').classList.add('hold'); } });
$('perm').addEventListener('mouseleave', () => {
  if (!permQ || permQ.type !== 'ask') return;
  $('perm').classList.remove('hold');
  const b = $('perm').querySelector('.pbar'); if (b) { const n = b.cloneNode(); n.style.animationDuration = '3s'; b.replaceWith(n); }
  armPerm(3000);
});

/* the small icon in the address bar when a site was refused something on this page */
function drawPermChip() {
  const p = S.perm, b = $('permChip');
  const d = p && p.denied && p.denied.length ? p.denied : [];
  b.hidden = !d.length; if (!d.length) return;
  $('permChipIco').innerHTML = (PK[d[0]] ? PK[d[0]][2] : '') + '<path d="M4 4l16 16"/>';
  b.title = L('انرفض: ', 'Blocked: ') + d.map(pName).join(L('، ', ', ')) + L(' — اضغط عشان تغيّر', ' — click to change');
}
$('permChip').onclick = () => (openKind === 'shield' ? closeDrop() : (closeDrop(), openDrop('shield', $('menuBtn'))));
ui.on('page:state', drawPermChip);

/* the site's permissions inside the shield panel */
function permPanel() {
  const p = S.perm; if (!p) return '';
  const kinds = [...new Set([...Object.keys(p.site || {}), ...(p.asked || []), ...(p.denied || [])])].filter(k => PK[k]);
  let h = `<div class="sep"></div><div class="hd">${L('صلاحيات هذا الموقع', 'Permissions for this site')}</div>`;
  if (!kinds.length) h += `<div class="note">${L('ما طلب أي صلاحية حساسة.', 'It has not asked for anything sensitive.')}</div>`;
  for (const k of kinds) {
    const v = (p.site || {})[k] || '';
    h += `<div class="row prow"><span class="pk">${pIco(k, v === 'block')}</span><span class="lbl">${esc(pTitle(k))}</span>
      <span class="seg"><button data-perm="${k}" data-v="allow" class="${v === 'allow' ? 'on' : ''}">${L('سماح', 'Allow')}</button><button data-perm="${k}" data-v="block" class="${v === 'block' ? 'on off' : ''}">${L('رفض', 'Block')}</button><button data-perm="${k}" data-v="" class="${!v ? 'on every' : ''}" title="${L('يسألك كل مرة', 'Ask every time')}">${L('اسأل', 'Ask')}</button></span></div>`;
  }
  if (permChanged && kinds.length) h += `<button class="mi" data-a="permReload">${ICO.retry || ''}<span class="t">${L('أعد تحميل الصفحة عشان يتطبق', 'Reload the page to apply')}</span></button>`;
  h += `<button class="mi" data-a="permAll">${ICO.gear}<span class="t">${L('صلاحيات كل المواقع', 'All site permissions')}</span></button>`;
  return h;
}

/* drag a finished download from the list onto a website (upload box), the desktop or a folder: a real Windows file drag */
$('drop').addEventListener('dragstart', e => {
  const it = e.target.closest && e.target.closest('.dli.ok[draggable=true]'); if (!it) return;
  e.preventDefault();
  const id = it.dataset.dlid;
  closeDrop();               // out of the way first, so the page under it can take the file
  ui.send('dl:drag', id);
});

ui.send('ui:ready');   // everything above listens now
