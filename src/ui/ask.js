'use strict';
/* A question in the middle of the window, for the bar and for 3zT's own pages.
   q: { title, detail, icon, check, ok, cancel, risky, site }; the answer: { ok, check }. Escape is a no. A risky question starts on "Cancel",
   and so does one a website brings up (site): the key you were just pressing is no answer. */
function ask(q) {
  return new Promise(done => {
    const d = document.createElement('dialog'), add = (to, tag, text, cls) => { const e = document.createElement(tag); if (text) { e.textContent = text; e.dir = 'auto'; } if (cls) e.className = cls; to.appendChild(e); return e; };
    d.className = 'ask';
    if (q.icon) add(d, 'img').src = q.icon;
    add(d, 'h2', q.title); if (q.detail) add(d, 'p', q.detail);
    let box = null; if (q.check) { const l = add(d, 'label'); box = add(l, 'input'); box.type = 'checkbox'; add(l, 'span', q.check); }
    const row = add(d, 'div'), yes = add(row, 'button', q.ok, q.risky ? 'risky' : 'main'), no = add(row, 'button', q.cancel);
    yes.onclick = () => d.close('ok'); no.onclick = () => d.close();
    d.onclose = () => { d.remove(); done({ ok: d.returnValue === 'ok', check: !!box && box.checked }); };
    document.body.appendChild(d); d.showModal(); (q.risky || q.site ? no : yes).focus();
  });
}
