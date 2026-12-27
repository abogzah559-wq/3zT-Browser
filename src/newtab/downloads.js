'use strict';
/* 3zt://downloads - the built-in download manager */
let D = { items: [], folder: '', ask: true };
const icons = new Map();

function left(sec) {
  if (!isFinite(sec) || sec <= 0) return '';
  if (sec < 60) return L('باقي ' + count(Math.ceil(sec), 'ثانية', 'ثانيتين', 'ثواني', 'ثانية'), `${Math.ceil(sec)} s left`);
  if (sec < 3600) return L('باقي ' + count(Math.ceil(sec / 60), 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'), `${Math.ceil(sec / 60)} min left`);
  return L('باقي ' + count((sec / 3600).toFixed(1), 'ساعة', 'ساعتين', 'ساعات', 'ساعة'), `${(sec / 3600).toFixed(1)} h left`);
}
function dayOf(t) {
  const d = new Date(t), n = new Date();
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(d, n)) return L('اليوم', 'Today');
  const y = new Date(n); y.setDate(n.getDate() - 1); if (same(d, y)) return L('أمس', 'Yesterday');
  return d.toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar', { weekday: 'long', day: 'numeric', month: 'long', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' });
}
function status(r) {
  if (r.state === 'progressing') return [r.paused ? `${L('متوقف مؤقتاً', 'Paused')} · ${dlPart(r)}` : dlRuns(r) + (r.total && r.speed ? ' · ' + left((r.total - r.received) / r.speed) : ''), ''];
  if (r.state === 'completed') return [dlDone(r), r.exists === false ? '' : 'ok'];
  return [dlWhy(r) + (r.state === 'interrupted' && r.received ? ' · ' + dlPart(r) : ''), 'bad'];
}
function buttons(r) {
  const b = (cmd, t, cls = '') => `<button data-c="${cmd}" class="${cls}"${t === '✕' ? ` title="${L('إزالة من القائمة', 'Remove from list')}"` : ''}>${t}</button>`;
  if (r.state === 'progressing') return (r.paused ? b('resume', L('استئناف', 'Resume')) : b('pause', L('إيقاف مؤقت', 'Pause'))) + b('cancel', L('إلغاء', 'Cancel'));
  if (r.state === 'completed') return (r.exists === false ? '' : (/\.(mp4|webm|mov|m4v|mkv)$/i.test(r.name || '') ? b('trim', L('قص', 'Trim')) : '') + b('show', L('عرض في المجلد', 'Show in folder'))) + b('remove', '✕', 'bare');
  const next = dlNext(r), cmds = next === 'resume' ? ['resume', 'retry'] : next ? [next] : [];
  return cmds.map(c => b(c, DL_SAY[c]())).join('') + b('remove', '✕', 'bare');
}
function draw() {
  document.title = $('h').textContent = L('التنزيلات', 'Downloads');
  $('q').placeholder = L('ابحث في التنزيلات', 'Search downloads');
  $('clear').textContent = L('مسح القائمة', 'Clear list');
  $('open').textContent = L('فتح مجلد التنزيلات', 'Open downloads folder');
  $('mediaHint').textContent = L('تحميل فيديو أو صوت أو صور من رابط (يوتيوب، تيك توك…)', 'Download a video, audio or photos from a link (YouTube, TikTok…)');
  $('openMedia').textContent = L('فتح محمّل 3zT', 'Open the 3zT downloader');
  $('whereL').textContent = D.ask ? L('يبدأ من:', 'Starts in:') : L('يحفظ في:', 'Saving to:'); $('where').textContent = D.folder;
  $('ask').textContent = D.ask ? L('✓ يسألني وين أحفظ كل ملف', '✓ Asks where to save each file') : L('يحفظ مباشرة بدون سؤال', 'Saves without asking');
  const q = $('q').value.trim().toLowerCase();
  const rows = D.items.filter(r => !q || (r.name || '').toLowerCase().includes(q) || (r.url || '').toLowerCase().includes(q));
  let h = '', lastDay = ''; const now = [];
  for (const r of rows) {
    const day = dayOf(r.added || Date.now());
    if (day !== lastDay) { h += `<div class="day">${esc(day)}</div>`; lastDay = day; }
    const [st, cls] = status(r);
    now.push([st, r.total ? Math.min(1, r.received / r.total) : 0]);
    const ext = ((r.name || '').split('.').pop() || '').slice(0, 4).toUpperCase();
    h += `<div class="it box${r.state === 'completed' && r.exists === false ? ' gone' : ''}" data-id="${esc(r.id)}"${r.state === 'completed' && r.exists !== false ? ` draggable="true" title="${esc(L('اسحبه إلى موقع أو مجلد', 'Drag it onto a website or a folder'))}"` : ''}>
      <div class="ic">${icons.get(r.id) ? `<img src="${icons.get(r.id)}" alt="">` : `<span class="ph">${esc(ext)}</span>`}</div>
      <div class="tx"><div class="nm">${r.state === 'completed' && r.exists !== false ? `<a data-c="open" role="button" tabindex="0">${esc(r.name)}</a>` : esc(r.name)}</div>
        <div class="src" title="${esc(r.url)}">${esc(r.url)}</div>
        <div class="st ${cls}" data-now></div>
        ${r.state === 'progressing' ? `<div class="pb${r.paused ? ' paused' : ''}${r.total ? '' : ' ind'}"><i></i></div>` : ''}</div>
      <div class="acts">${buttons(r)}</div></div>`;
  }
  dlDraw($('list'), h, now);
  $('empty').hidden = !!rows.length;
  $('empty').innerHTML = D.items.length ? L('ما فيه نتائج', 'No matches') : L('ما فيه تنزيلات للحين.<br>أي ملف تنزّله يطلع هنا، وتقدر توقفه وتكمله بعدين.', 'No downloads yet.<br>Files you download show up here; you can pause and resume them.');
  for (const r of rows) if (r.state === 'completed' && !icons.has(r.id)) {
    icons.set(r.id, '');
    tzt.dlIcon(r.id).then(u => { if (u) { icons.set(r.id, u); const im = document.querySelector(`.it[data-id="${CSS.escape(r.id)}"] .ic`); if (im) im.innerHTML = `<img src="${u}" alt="">`; } });
  }
}
async function load() { D = await tzt.dlList() || D; draw(); }

$('list').addEventListener('click', async e => {
  const b = e.target.closest('[data-c]'); if (!b) return;
  const id = b.closest('.it').dataset.id;
  if (b.dataset.c === 'trim') { const r = D.items.find(x => x.id === id); if (r) openTrim({ file: r.path, listId: id }); return; }
  await tzt.dlAct(id, b.dataset.c); load();
});
$('q').addEventListener('input', draw);
$('clear').onclick = async () => { await tzt.dlClear(); load(); };
$('open').onclick = () => tzt.dlFolder();
$('ask').onclick = () => { tzt.set('dlAsk', !D.ask); setTimeout(load, 150); };
tzt.onDl(load);
speak(load);

$('list').addEventListener('dragstart', e => {
  const it = e.target.closest && e.target.closest('.it[draggable=true]'); if (!it) return;
  e.preventDefault(); tzt.dlDrag(it.dataset.id);
});

/* the video downloader has its own window */
$('openMedia').onclick = () => tzt.mediaWindow();
