'use strict';
let data = { entries: [], encrypted: true, never: [] };
const shown = new Map();   // id -> revealed password (only while the page is open)
const LOST = () => L('ما تنقرأ على هذا الجهاز', 'Cannot be read on this computer');   // (kept with another Windows account)

function texts() {
  document.title = $('h').textContent = L('كلمات السر', 'Passwords');
  $('q').placeholder = L('ابحث عن موقع أو اسم مستخدم', 'Search site or username');
  $('imp').textContent = L('استيراد من ملف كروم (CSV)', 'Import Chrome file (CSV)');
  $('hNever').textContent = L('مواقع ما تنحفظ لها كلمات سر', 'Never saved for these sites');
}
function note() {
  const n = $('note');
  n.className = 'card banner ' + (data.encrypted && !data.held ? 'ok' : 'warn');
  n.innerHTML = data.held ? L('⚠️ ما قدرت أقرأ ملف كلمات السر الحين، يمكن برنامج ثاني ماسكه. ما ضاع منها شي: افتح هذي الصفحة مرة ثانية بعد شوي.', '⚠️ The passwords file cannot be read right now, another program may be using it. Nothing is lost: open this page again in a moment.')
    : data.encrypted
    ? L(`🔒 كلمات السر مشفّرة بحساب ويندوز حقك (نفس حماية كروم). عددها: <b>${data.entries.length}</b>. اضغط على خانة تسجيل الدخول في أي موقع وتطلع لك الحسابات.`,
        `🔒 Passwords are encrypted with your Windows account (same protection as Chrome). Saved: <b>${data.entries.length}</b>. Click a login field on any site to pick an account.`)
    : L('⚠️ نظامك ما يوفر تشفير، فما تنحفظ عندك كلمات سر.', '⚠️ Your system offers no encryption, so no passwords are saved.');
}
async function load() {
  data = await tzt.pwList() || data;
  note(); draw();
}
function draw() {
  const q = $('q').value.trim().toLowerCase();
  const rows = data.entries.filter(e => !q || e.host.includes(q) || e.username.toLowerCase().includes(q));
  $('list').innerHTML = rows.length ? `<div class="row head small muted"><span>${L('الموقع', 'Site')}</span><span>${L('اسم المستخدم', 'Username')}</span><span>${L('كلمة السر', 'Password')}</span><span></span></div>` +
    rows.map(e => `<div class="row" data-id="${esc(e.id)}">
      <span class="site">${e.favicon ? `<img class="icon" src="${esc(e.favicon)}" alt="">` : '<span class="ph"></span>'}<a class="cut-off ltr" href="${esc(e.origin)}" target="_blank">${esc(e.host)}</a></span>
      <span class="cut-off ltr" title="${esc(e.username)}">${esc(e.username) || '—'}</span>
      <span class="pass cut-off ltr">${shown.has(e.id) ? esc(shown.get(e.id)) : '••••••••••'}</span>
      <span class="acts">
        <button data-a="eye">${shown.has(e.id) ? L('إخفاء', 'Hide') : L('إظهار', 'Show')}</button>
        <button data-a="cu" title="${L('نسخ اسم المستخدم', 'Copy username')}">👤</button>
        <button data-a="cp" title="${L('نسخ كلمة السر', 'Copy password')}">📋</button>
        <button data-a="del" title="${L('حذف', 'Delete')}">✕</button>
      </span></div>`).join('') : '';
  $('empty').hidden = !!rows.length || data.held;
  $('empty').textContent = data.entries.length ? L('ما فيه نتائج', 'No matches')
    : L('ما فيه كلمات سر محفوظة. صدّرها من كروم: الإعدادات ← مدير كلمات المرور ← الإعدادات ← تصدير، وبعدين اضغط "استيراد".',
        'No saved passwords yet. Export them from Chrome: Settings → Password Manager → Settings → Export, then press "Import".');
  const nv = data.never || [];
  $('hNever').hidden = !nv.length;
  $('never').innerHTML = nv.map(s => `<span class="chip">${esc(s)}<button data-un="${esc(s)}" title="${L('إزالة', 'Remove')}">✕</button></span>`).join('');
}
$('q').addEventListener('input', draw);
$('list').addEventListener('click', async e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const id = b.closest('.row').dataset.id, entry = data.entries.find(x => x.id === id);
  if (b.dataset.a === 'eye') { if (shown.has(id)) shown.delete(id); else shown.set(id, await tzt.pwReveal(id) || LOST()); draw(); }
  if (b.dataset.a === 'cp') { const p = await tzt.pwReveal(id); if (!p) { shown.set(id, LOST()); return draw(); } await navigator.clipboard.writeText(p); b.textContent = '✓'; setTimeout(draw, 900); }
  if (b.dataset.a === 'cu') { await navigator.clipboard.writeText(entry ? entry.username : ''); b.textContent = '✓'; setTimeout(draw, 900); }
  if (b.dataset.a === 'del') { if (await sure(L(`حذف كلمة السر لـ ${entry.host}؟`, `Delete the password for ${entry.host}?`), L('حذف', 'Delete'))) { await tzt.pwDelete(id); shown.delete(id); load(); } }
});
$('never').addEventListener('click', async e => { const b = e.target.closest('[data-un]'); if (b) { await tzt.pwUnnever(b.dataset.un); load(); } });
$('imp').onclick = async () => {
  const r = await tzt.pwImport(); if (!r) return;
  const box = $('result'); box.hidden = false;
  if (r.error) { box.className = 'card banner warn'; box.textContent = L('ما قدرت أقرأ الملف: ', 'Could not read the file: ') + r.error; return; }
  box.className = 'card banner ok';
  box.innerHTML = L(`تم: انضافت <b>${r.added}</b>، وتحدّثت <b>${r.updated}</b>${r.other ? `، وبقت ${r.other} مثل ما هي عندك` : ''}${r.skipped ? `، وتخطّيت ${r.skipped} (بدون موقع أو كلمة سر)` : ''}.`,
    `Done: <b>${r.added}</b> added, <b>${r.updated}</b> updated${r.other ? `, <b>${r.other}</b> kept as they were here` : ''}${r.skipped ? `, ${r.skipped} skipped (no website or no password)` : ''}.`) +
    `<br>${L('ملف CSV غير مشفّر وفيه كل كلمات السر. الأفضل تحذفه:', 'The CSV file is not encrypted and holds every password. Better delete it:')} <button id="delf">${L('انقله لسلة المحذوفات', 'Move it to the Recycle Bin')}</button>`;
  $('delf').onclick = async () => { const ok = await tzt.pwDeleteFile(r.file); $('delf').replaceWith(document.createTextNode(ok ? L(' ✓ انحذف', ' ✓ Deleted') : L(' ما قدرت أحذفه، احذفه بنفسك', ' Could not delete it, please delete it yourself'))); };
  load();
};
speak(() => { texts(); load(); });
// (it is open already, and something was saved meanwhile)
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
