'use strict';
/* What the bar's list of downloads (toolbar.js) and the downloads page (newtab/downloads.js) have in common; L is theirs */
function size(b) {
  if (!b && b !== 0) return '';
  const u = [L('بايت', 'B'), L('ك.ب', 'KB'), L('م.ب', 'MB'), L('ج.ب', 'GB')];
  let i = 0; while (b >= 1024 && i < 3) { b /= 1024; i++; }
  return (i ? b.toFixed(b < 10 ? 1 : 0) : b) + ' ' + u[i];
}
const dlPart = r => size(r.received) + (r.total ? ` ${L('من', 'of')} ${size(r.total)}` : '');
const dlRuns = r => (r.total ? Math.min(100, Math.floor(r.received / r.total * 100)) + '% · ' : '') + dlPart(r) + (r.speed ? ' · ' + size(r.speed) + L('/ث', '/s') : '');
const dlDone = r => (r.exists === false ? L('الملف انحذف أو انتقل', 'File moved or deleted') : size(r.total || r.received));
/* one that stands still: why, and what can be done with it ('page': it came from a form, only its page can send that again) */
const dlWhy = r => (r.state === 'cancelled' ? L('انلغى', 'Cancelled') : r.error === 'proxy' ? L('ما يكمل مع هذا البروكسي، يبدأ من الصفر', 'Cannot resume with this proxy, start over')
  : r.torn ? L('ما فيه مساحة كافية، أو القرص رفض الكتابة', 'Not enough room, or the disk refused')
  : /not the file|Response: 0-\d{1,5}\/|status=4|not-found|control file|Authoriz/.test(r.error) ? L('الموقع ما يعطيه الحين، جرّب بعدين', 'The website does not give it now, try later') : L('توقف التنزيل', 'Download stopped'));
const dlNext = r => (r.posted ? (r.page ? 'page' : '') : r.state === 'interrupted' && r.canResume !== false && r.received ? 'resume' : 'retry');
const DL_SAY = { page: () => L('فتح صفحته', 'Open its page'), resume: () => L('استئناف', 'Resume'), retry: () => L('إعادة المحاولة', 'Retry') };
/* `html` is drawn only when it is another one: a button that is pressed must not be taken away under the mouse. What changes all
   the time, now = [[text, part done], …], is put into its [data-now] and the bar beside it */
function dlDraw(box, html, now) {
  if (box.html !== html || box.first !== box.firstChild) { box.innerHTML = box.html = html; box.first = box.firstChild; }
  box.querySelectorAll('[data-now]').forEach((e, i) => {
    const bar = e.parentElement.querySelector('.pb i'), [text, part] = now[i];
    if (e.textContent !== text) e.textContent = text;
    if (bar) bar.style.setProperty('--p', part);
  });
}
