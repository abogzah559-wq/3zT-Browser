'use strict';

function texts() {
  document.title = $('h').textContent = L('السجل', 'History');
  $('q').placeholder = L('ابحث في السجل', 'Search history');
  $('clear').textContent = L('مسح الكل', 'Clear all');
  $('empty').textContent = L('ما فيه شي', 'Nothing here');
}
function day(t) {
  const d = new Date(t), today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  if (diff === 0) return L('اليوم', 'Today');
  if (diff === 1) return L('أمس', 'Yesterday');
  return d.toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
let seq = 0, wait = 0, rest = 0, cur = '', drawn = '';
async function load() {
  const my = ++seq, items = await tzt.searchHistory($('q').value.trim(), 1500), at = scrollY, all = lang + JSON.stringify(items);
  if (my !== seq || all === drawn) return;
  clearTimeout(rest); drawn = all; cur = $('list').textContent = ''; $('empty').hidden = !!items.length;
  more(items, at ? items.length : 60); scrollTo(0, at);   // (all of them where the place it is scrolled to needs them)
}
/* the first rows at once and the others in parts, so that the next letter does not wait for all of them */
function more(items, n) {
  let html = '';
  for (const it of items.splice(0, n)) {
    const d = day(it.lastVisitTime);
    if (d !== cur) { cur = d; html += `<h2>${esc(d)}</h2>`; }
    const tm = new Date(it.lastVisitTime).toLocaleTimeString(lang === 'en' ? 'en-GB' : 'ar-SA-u-nu-latn', { hour: '2-digit', minute: '2-digit' });
    let host = ''; try { host = new URL(it.url).hostname.replace(/^www\./, ''); } catch (e) {}
    html += `<div class="it"><span class="tm small muted">${esc(tm)}</span>${it.favicon ? `<img class="icon" src="${esc(it.favicon)}" alt="">` : '<span class="ph"></span>'}
      <a href="${esc(it.url)}">${esc(it.title || it.url)}</a><span class="host src">${esc(host)}</span>
      <button class="bare del" data-url="${esc(it.url)}" title="${L('حذف', 'Remove')}">✕</button></div>`;
  }
  $('list').insertAdjacentHTML('beforeend', html); if (items.length) rest = setTimeout(more, 20, items, 200);
}
$('q').addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(load, 150); });
$('list').addEventListener('click', async e => {
  const b = e.target.closest('.del'); if (!b) return;
  await tzt.deleteHistory(b.dataset.url);
  const all = [...document.querySelectorAll('.del')], i = all.indexOf(b), next = all[i + 1] || all[i - 1];   // (it has the keyboard then)
  b.closest('.it').remove(); if (next) next.focus({ preventScroll: true }); else load();
});
$('clear').onclick = async () => {
  if (!await sure(L('مسح كل السجل؟', 'Clear all history?'), L('مسح', 'Clear'))) return;
  await tzt.clearHistory(); load();
};
speak(() => { texts(); load(); });
// (Ctrl+H comes back to a page that is open already)
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
