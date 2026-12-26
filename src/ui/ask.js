'use strict';
/* A question in the middle of the window, for the bar and for 3zT's own pages.
   q: { title, detail, icon, check, fields, ok, cancel, risky, site }; the answer: { ok, check, fields }. Escape is a no. A risky question
   starts on "Cancel", and so does one a website brings up (site): the key you were just pressing is no answer.
   fields: [[label, type], …] boxes to fill in.   over: it is about the page alone: the bar's tabs and buttons can still be used */
function ask(q, over) {
  return new Promise(done => {
    const d = document.createElement('dialog'), add = (to, tag, text, cls) => { const e = document.createElement(tag); if (text) { e.textContent = text; e.dir = 'auto'; } if (cls) e.className = cls; to.appendChild(e); return e; };
    d.className = 'ask';
    if (q.icon) add(d, 'img').src = q.icon;
    add(d, 'h2', q.title); if (q.detail) add(d, 'p', q.detail);
    const input = (text, type, cls) => { const l = add(d, 'label', '', cls), b = add(l, 'input'); b.type = type; add(l, 'span', text); return b; };
    const boxes = (q.fields || []).map(f => input(...f, 'field')), box = q.check ? input(q.check, 'checkbox') : null;
    const row = add(d, 'div'), yes = add(row, 'button', q.ok, q.risky ? 'risky' : 'main'), no = add(row, 'button', q.cancel);
    yes.onclick = () => d.close('ok'); no.onclick = () => d.close();
    for (const b of boxes) { b.autocomplete = 'off'; b.dir = 'auto'; b.onkeydown = e => { if (e.key === 'Enter') yes.click(); }; }
    d.onclose = () => { d.remove(); done({ ok: d.returnValue === 'ok', check: !!box && box.checked, fields: boxes.map(b => b.value) }); };
    if (over) { d.onkeydown = e => { if (e.key === 'Escape') d.close(); }; document.body.prepend(d); d.show(); } else { document.body.appendChild(d); d.showModal(); }
    (boxes[0] || (q.risky || q.site ? no : yes)).focus();
  });
}
