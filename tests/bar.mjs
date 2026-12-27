// The bar as it is used: many tabs, what is typed in the address, the suggestions, the menus while a page works, search in
// the page, and the names of its buttons.
//   node tests/bar.mjs <3zT.exe | electron> [app folder]
import { launch, sleep, poll, connect, freshProfile } from './lib/browser.mjs';
import { serve } from './lib/https.mjs';
import { pull } from './lib/screen.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, app] = process.argv.slice(2);
let google = 0;   // how long Google takes to answer; -1: it never does
const srv = await serve((q, r) => {
  const u = new URL(q.url, 'https://' + q.headers.host), send = (type, body) => { r.setHeader('Content-Type', type + '; charset=utf-8'); r.end(body); };
  if (q.headers.host.startsWith('suggest')) { const w = u.searchParams.get('q'); if (google >= 0) setTimeout(() => send('application/json', JSON.stringify([w, [w + ' one', w + ' two']])), google); return; }
  if (!/^(one|two)\.test$/.test(q.headers.host) || u.pathname === '/favicon.ico') { r.writeHead(404); return r.end(); }
  if (u.pathname === '/never') return;   // (a picture that does not come)
  const name = decodeURIComponent(u.pathname.slice(1)), article = u.pathname === '/article' && `<article><h1>An article</h1>${`<p>${'Some long text of an article, with many words in it, one after another. '.repeat(12)}</p>`.repeat(12)}</article>`;
  send('text/html', `<!doctype html><title>${name || 'front'}</title><style>body{margin:0;height:3000px}</style>${article || 'apple '.repeat(name.length)}${name === 'still' ? '<img src="/never">' : ''}`);
});
const profile = freshProfile({ 'settings.json': { lang: 'ar', dlAsk: false, bounds: { x: 20, y: 20, width: 1200, height: 760 }, bookmarksImported: true, favImported: true, ntpImported: true, extImported: true } });
const b = launch({ exe, app, port: 9486, profile, env: { TZT_E2E: '1' }, args: ['--no-proxy-server', '--ignore-certificate-errors', `--host-resolver-rules=MAP * 127.0.0.1:${srv.address().port}, EXCLUDE 127.0.0.1`, ...JSON.parse(process.env.E2E_ARGS || '[]')] });
await b.firstPage(); await sleep(2500); const bar = await b.toolbar(), S = async k => JSON.parse(await bar.ev(`JSON.stringify(S.${k} ?? null)`) || 'null');
const mouse = (type, [x, y], more) => bar.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...more });
const mid = async sel => JSON.parse(await bar.ev(`(e => { const r = (e || document.body).getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })(${sel[0] === '(' ? sel : `document.querySelector(${JSON.stringify(sel)})`})`));
const click = async (at, more) => { await mouse('mouseMoved', at); await mouse('mousePressed', at, more); await sleep(50); await mouse('mouseReleased', at, more); };
const type = async text => { for (const c of text) { await bar.send('Input.insertText', { text: c }); await sleep(40); } };
const key = async (k, code, modifiers = 0) => { for (const t of ['rawKeyDown', 'keyUp']) await bar.send('Input.dispatchKeyEvent', { type: t, key: k, code: k, windowsVirtualKeyCode: code, modifiers }); await sleep(60); };
const open = async (url, newTab = false) => { url = 'https://' + url; await b.go(url, newTab); await poll(async () => await S('url') === url && !(await S('loading')), 15000, 60); await sleep(300); };
const page = async match => { for (const t of (await b.targets()).filter(t => t.type === 'page' && t.url.includes(match))) { const c = await connect(t); if (await c.ev('document.visibilityState') === 'visible') return c; c.close(); } };
const ids = async () => (await S('tabs')).map(t => t.id), tab = id => `.tab[data-id="${id}"]`, turn = async id => { await bar.ev(`ui.send('tab', 'activate', ${id}), 1`); await poll(async () => await S('activeId') === id, 5000, 50); await sleep(300); };
const real = async sel => { const [x, y] = await mid(sel); return [Math.round(20 + x), Math.round(20 + y)]; };   // (on the screen)
const shut = () => bar.ev('closeDrop(), 1'), away = () => mouse('mouseMoved', [600, 400]);

try {
/* ---------- some tabs ---------- */
await open('one.test/t0'); for (let i = 1; i < 7; i++) await open('one.test/t' + i, true);
{
  await turn((await ids()).at(-1)); const at = await mid(tab((await ids())[1]) + ' .x'); await mouse('mouseMoved', at); const seen = [];
  for (let i = 0; i < 3; i++) { await click(at); await sleep(700); seen.push((await S('tabs')).length); }
  ok('three presses in one place close three tabs', seen.join() === '6,5,4', seen.join());
  const w = () => bar.ev(`Math.round($('tabList').firstElementChild.offsetWidth)`), held = await w(); await away(); await sleep(400);
  ok('  and the others grow when the mouse has left', await w() > held, `${held} to ${await w()}`);
  await click(await mid(tab((await ids())[1]) + ' .x'), { button: 'middle' }); await sleep(700); ok('the middle button closes a tab by its ✕ too', (await ids()).length === 3, `${(await ids()).length} left`); await away();
  const l = await ids(), [x, y] = await real(tab(l[2])), [x2] = await real(tab(l[0]));
  await bar.ev(`window.orders = [], (function f() { orders.push([...$('tabList').children].map(e => e.dataset.id).join()); if (orders.length < 240) requestAnimationFrame(f); })(), 1`);
  await pull(x, y, x2 + 60, y); await sleep(900); const steps = JSON.parse(await bar.ev('JSON.stringify(orders)')).filter((s, i, a) => s !== a[i - 1]);
  ok('a tab that is let go stays where it was put', (await ids())[0] === l[2] && new Set(steps).size === steps.length, steps.join(' > '));
}
/* ---------- more than fit ---------- */
{
  for (let i = 0; i < 31; i++) { await b.go('https://one.test/m' + i, true); await sleep(120); } await poll(async () => (await ids()).length === 34, 15000, 200); await sleep(2500);
  const l = await ids(), left = () => bar.ev(`Math.round($('tabList').scrollLeft)`), first = () => mid(tab(l[2]));
  await turn(l.at(-1)); await away(); await mouse('mouseMoved', await mid('#tabList')); for (let i = 0; i < 12; i++) await bar.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 600, y: 20, deltaX: 0, deltaY: -200 }); await sleep(600);
  const was = await left(); await click(await first(), { button: 'middle' }); await sleep(900);
  ok('many tabs: one that is closed leaves the row where the wheel put it', was === 0 && await left() === was && (await ids()).length === 33, `${was} to ${await left()}`);
  const s0 = await left(); await bar.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 600, y: 20, deltaX: -100, deltaY: 0 }); await sleep(700); ok('sideways the row goes as far as the wheel', Math.abs(await left() - s0 + 100) < 12, `${await left() - s0} of -100`);
  await turn(l[1]); await turn(l.at(-1)); ok('  and it comes to the tab you go to', await bar.ev(`(r => (e => e.x >= r.x - 1 && e.right <= r.right + 1)(document.querySelector('${tab(l.at(-1))}').getBoundingClientRect()))($('tabList').getBoundingClientRect())`), String(await left()));
  const n = (await ids()).length; for (const slow of [440, 0]) {   // (Windows calls two presses half a second apart a double click)
    await turn(l[1]); await bar.ev(`$('tabList').scrollLeft = 0, 1`); await sleep(200); const at = await mid(tab(l[4])); await click(at); await sleep(slow); await mouse('mousePressed', at, { clickCount: 2 }); await sleep(slow / 4); await mouse('mouseReleased', at, { clickCount: 2 }); await sleep(900);
    ok(`a ${slow ? 'slow ' : ''}double click on a tab with only its icon goes to it and leaves it open`, await S('activeId') === l[4] && (await ids()).length === n, `${(await ids()).length} of ${n}`);
  }
  const [x, y] = await real(tab(l[4])), [x2] = await real(tab(l[7])); await pull(x, y, x2, y); await sleep(900); ok('  it is pulled by its middle', (await ids()).indexOf(l[4]) > 4 && (await ids()).length === n, `place ${(await ids()).indexOf(l[4])}, was 3`);
  await click(await mid(tab(l[4]) + ' .x')); await sleep(900); ok('  and its ✕ closes it', !(await ids()).includes(l[4])); await away();
  for (const id of (await ids()).slice(2)) await bar.ev(`ui.send('tab', 'close', ${id}), 1`); await sleep(900);
}
const [one, two] = await ids(); await turn(one);

/* ---------- the address ---------- */
const value = () => bar.ev(`$('addr').value`), inAddr = () => bar.ev(`document.activeElement === $('addr')`);
{
  const real = 'https://one.test/' + encodeURIComponent('مقال') + '?a=%20b&c=%D9%80%E2%80%8F%2F'; await b.go(real, false); await poll(async () => await S('url') === real, 9000, 60); await sleep(500);
  ok('an Arabic address is shown in Arabic', await value() === 'https://one.test/مقال?a=%20b&c=ـ%E2%80%8F%2F', await value());
  await click(await mid('#addr')); await sleep(200); ok('  the one that is copied is the address itself', await value() === real && await bar.ev(`String(getSelection())`) === real, await value());
  await key('Escape', 27); ok('  and afterwards it is shown as before', /مقال/.test(await value()));
  await bar.ev(`openDrop('tabs', $('tabSearch')), 1`); await sleep(600); ok('  also in the search of tabs', /one\.test\/مقال/.test(await bar.ev(`$('tsList').textContent`))); await shut();

  await click(await mid('#addr')); await sleep(150); await type('zeebra crossing'); await poll(() => bar.ev(`openKind === 'sug'`), 5000, 50); await sleep(300); await click([(await mid('#addr'))[0] + 30, (await mid('#addr'))[1]]); await sleep(300);
  ok('a press into what you are typing leaves it there', await value() === 'zeebra crossing' && await inAddr(), await value());
  await type('Q'); await sleep(300); ok('  and it is typed on', /Q/.test(await value()) && (await value()).length === 16, await value());
  await click([600, 500]); await sleep(300); ok('it stays when the page is pressed', /Q/.test(await value()) && !await inAddr(), await value());
  await turn(two); const there = await value(); await turn(one); ok('  and with its tab, while you are in another one', /t0|t1|t2|m/.test(there) && !/Q/.test(there) && /Q/.test(await value()), `${there} and ${await value()}`);
  await click(await mid('#addr')); await key('Escape', 27); ok('  until Escape', await value() === await S('url') || /مقال/.test(await value()), await value());
}
/* ---------- the suggestions ---------- */
{
  await open('one.test/walrus'); await open('one.test/other');
  const list = () => bar.ev(`openKind === 'sug' ? [...$('drop').querySelectorAll('.t')].map(e => e.textContent).join('|') : ''`), start = async text => { await click(await mid('#addr')); await sleep(150); await type(text); };
  google = -1; await start('walr'); const own = await poll(list, 3000, 50); ok('the pages you were on are suggested while Google does not answer', /^walrus/.test(own || ''), own || 'nothing'); await key('Escape', 27);
  google = 900; await start('walru'); await poll(list, 3000, 30); await sleep(150); const before = await list(); await key('ArrowDown', 40); await sleep(1300);
  ok('what Google says comes below, and the one you have chosen stays', before === 'walrus' && await list() === 'walrus|walru one|walru two' && await bar.ev('sugSel') === 0, `${before}, then ${await list()}; chosen ${await bar.ev('sugSel')}`); await key('Escape', 27);
  google = 300; await start('zebu'); await poll(list, 3000, 30); await key('ArrowDown', 40); await type(' more'); const kept = `${await value()}, ${await bar.ev('sugSel')}`; await sleep(700); const after = await list(); await key('Enter', 13); await poll(async () => /search/.test(await S('url')), 5000, 50);
  ok('  typed on after one was chosen: that is what is looked for', kept === 'zebu one more, -1' && after === 'zebu one more one|zebu one more two' && /[?&]q=zebu(\+|%20)one(\+|%20)more(&|$)/.test(await S('url')), `${kept}; ${after}; ${await S('url')}`);
  await start('gnu'); await poll(list, 3000, 30); await mouse('mouseMoved', await mid('#drop .mi')); await type(' herd'); await sleep(700); const under = await list(); ok('  the mouse rests on them while more is typed: they are of what is typed now', under === 'gnu herd one|gnu herd two', under); await away(); await key('Escape', 27);
  google = 0; await bar.ev(`window.drawn = [], new MutationObserver(() => { if ($('drop').textContent) drawn.push($('drop').textContent); }).observe($('drop'), { childList: true }), 1`); await start('w'); await sleep(900); ok('  and both are drawn together when it answers at once', await bar.ev('drawn.length') === 1 && /w one/.test(await list()), await bar.ev(`drawn.join(' > ')`)); await key('Escape', 27); await sleep(200);
}
/* ---------- the menus ---------- */
{
  await open('one.test/busy'); const c = await page('/busy'); await c.ev(`(function f(i) { history.pushState(0, '', '/busy' + i); document.title = 'busy ' + i; if (i < 400) setTimeout(f, 150, i + 1); })(0), 1`);
  for (const [kind, item] of [['menu', 'zoomReset'], ['ext', 'extAdd'], ['shield', 'adAll']]) {
    await bar.ev(`openDrop('${kind}', $('menuBtn')), 1`); await poll(() => bar.ev(`!!$('drop').querySelector('[data-a="${item}"]')`), 5000, 50); await bar.ev(`window.held = $('drop').querySelector('[data-a="${item}"]'), 1`); await sleep(1500);
    ok(`${{ menu: 'the menu', ext: 'the list of extensions', shield: "the blocker's panel" }[kind]}: a button is not taken away while the page works`, await bar.ev('held.isConnected'));
    if (kind === 'menu') { await bar.ev(`ui.send('tab', 'zoom', 0.1), 1`); await sleep(600); ok('  and what it says is of now', await bar.ev('held.isConnected && held.textContent === S.zoom + "%" && S.zoom > 100'), await bar.ev('held.textContent')); }
    await shut();
  }
  c.close(); await bar.ev(`ui.send('tab', 'zoomReset'), 1`);
  const right = async sel => { await click(await mid(sel), { button: 'right' }); await poll(() => bar.ev(`openKind === 'ctx'`), 3000, 50); await sleep(150); return bar.ev(`openKind === 'ctx' ? $('drop').querySelectorAll('.mi').length : 0`); };
  const pick = async i => { await click(await mid(`#drop [data-n="${i}"]`)).catch(() => {}); await sleep(400); };
  await open('one.test/menu'); await click(await mid('#addr')); await sleep(200); await type('some words'); await sleep(400); await right('#addr'); await pick(3); const n = await right('#addr'); await pick(1); await sleep(200);
  ok('the address bar has a menu with the right button', n === 4 && await value() === 'some words', `${n} lines, ${await value()}`); await key('Escape', 27);
  await bar.ev('openFind(), 1'); await sleep(200); await right('#findq'); await pick(2); ok('  the field of the search in the page', await bar.ev(`$('findq').value`) === 'some words', await bar.ev(`$('findq').value`)); await bar.ev('closeFind(), 1');
  await bar.ev(`openDrop('tabs', $('tabSearch')), 1`); await sleep(500); await type('ab'); await right('#tsIn'); await pick(2); await sleep(400); ok('  and the one of the search of tabs, which is there afterwards', await bar.ev(`openKind === 'tabs' && $('tsIn').value`) === 'absome words', String(await bar.ev(`openKind === 'tabs' && $('tsIn').value`))); await shut();
}
/* ---------- search in the page ---------- */
{
  await open('one.test/seven77'); const finding = () => bar.ev(`$('omni').classList.contains('finding')`); await bar.ev(`openFind(), $('findq').value = '', 1`); await type('apple'); const n = await poll(() => bar.ev(`$('findCount').textContent`), 4000, 50);
  await turn(two); ok('the search in a page is closed when you go to another tab', !!n && !(await finding()) && !await bar.ev(`$('findCount').textContent`), `${n}, ${await finding()}`);
  await turn(one); await bar.ev(`openFind(), 1`); await sleep(500); const c = await page('/seven77'); await c.ev(`history.pushState(0, '', '/seven77#2'), 1`); await sleep(500); const same = await finding(); await b.go('https://one.test/more', false); await poll(async () => /more/.test(await S('url')), 9000, 50); await sleep(400);
  ok('  and when another page comes, not when the same one goes on', same && !(await finding()), `${same}, ${await finding()}`); c.close(); await bar.ev('closeFind(), 1');
  await b.go('https://one.test/still', false); await poll(async () => /still/.test(await S('url')), 9000, 50); await sleep(400); await bar.ev(`openFind(), 1`); await sleep(300); const busy = await S('loading') && await finding();
  await b.go('https://one.test/more', false); await poll(async () => /more/.test(await S('url')) && !(await S('loading')), 9000, 50); await sleep(400); const gone = !(await finding()); await bar.ev(`openFind(), 1`); await bar.ev(`ui.send('tab', 'reload'), 1`); await sleep(1500);
  ok('  also when that one was never done loading, and loading it once more leaves the search open', busy && gone && await finding(), `${busy}, ${gone}, ${await finding()}`); await bar.ev('closeFind(), 1');
}
/* ---------- many tabs: their titles go when there is no room, as one after the other would show; away from the edge the bar is laid out once for it ---------- */
{
  const r = JSON.parse(await bar.ev(`(() => {
    const real = S.tabs, wide = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth'), out = []; let looks = 0;
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { ...wide, get() { looks++; return wide.get.call(this); } });
    const tried = (n, more) => {
      const need = looks, els = [...list.querySelectorAll('.tab:not(.pin)')], shape = () => els.map(e => +e.classList.contains('narrow')).join(''), got = shape(), fill = k => els.forEach((e, i) => e.classList.toggle('narrow', i < k)); let k = 0, w;
      for (; k < els.length; k++) { fill(k); const x = wide.get.call(els[k]); w ??= x; if (x >= 74) break; } fill(k);
      out.push({ n, k, w, of: els.length, same: got === shape() && [...list.querySelectorAll('.tab.pin')].every(e => e.classList.contains('narrow')), need, ...more });
    };
    const put = (n, pins) => { S.tabs = Array.from({ length: n }, (_, i) => ({ id: -1 - i, title: 'a title of some length', url: 'http://one.test/' + i, pinned: i < pins })); looks = 0; orderTabs(); };
    for (const [n, pins] of [[3, 0], [4, 1], [5, 0], [6, 0], [7, 2], [8, 0], [9, 3], [10, 0], [12, 0], [40, 2], [41, 2], [40, 2], [9, 0], [8, 0], [7, 0], [6, 0], [5, 0], [2, 2], [1, 0]]) { put(n, pins); tried(n); }
    for (const [n, pins] of [[5, 0], [9, 3]]) { put(n, pins); for (let px = pins * 42 + (n - pins) * 90; px > pins * 42 + (n - pins) * 56; px -= 3) { list.style.maxWidth = px + 'px'; looks = 0; sizeTabs(); tried(n, { px }); } for (let px = pins * 42 + (n - pins) * 56; px < pins * 42 + (n - pins) * 90; px += 7) { list.style.maxWidth = px + 'px'; looks = 0; sizeTabs(); tried(n, { px }); } }
    list.style.maxWidth = ''; Object.defineProperty(HTMLElement.prototype, 'offsetWidth', wide); S.tabs = real; orderTabs(); return JSON.stringify(out); })()`));
  const say = l => l.map(x => `${x.n}${x.px ? '/' + x.px : ''}:${x.k}${x.same ? '' : '!'}`).join(' '), some = r.filter(x => x.k && x.k < x.of);
  ok('many tabs: their titles go when there is no room for them, and come back', r.every(x => x.same) && r.some(x => x.k === 0) && r.some(x => x.k && x.k === x.of), say(r.filter(x => !x.px || !x.same)));
  ok('  as few as leaves room for the rest', some.length > 3 && some.every(x => x.same), say(some));
  const plain = r.filter(x => x.w > 87 || x.w < 53); ok('  and the bar is laid out once for it', plain.length > 9 && plain.every(x => x.need <= 1), `${plain.map(x => x.need).join()}; near the edge ${Math.max(...r.map(x => x.need))} at most`);
}
/* ---------- names, pictures and offers ---------- */
{
  const names = await bar.ev(`['findPrev', 'findNext', 'findClose'].filter(i => !$(i).title).join()`); ok('the buttons of the search have names', names === '', 'without: ' + names);
  await open('one.test/article'); const there = await poll(() => bar.ev(`!$('readerBtn').hidden`), 8000, 100), before = await bar.ev(`$('readerBtn').title`); await click(await mid('#readerBtn')); await poll(() => S('readerOn'), 8000, 100); await sleep(400); const on = await bar.ev(`$('readerBtn').title`); await click(await mid('#readerBtn')); await poll(async () => !await S('readerOn'), 8000, 100); await sleep(300);
  ok("the reader's button says that it goes back", there && on !== before && on.includes('الأصلية') && await bar.ev(`$('readerBtn').title`) === before, `${before} / ${on}`);
  await open('one.test/' + encodeURIComponent('😀 smile')); ok("a tab's letter can be a small picture", await bar.ev(`document.querySelector('.tab.on .glyph').textContent`) === '😀', await bar.ev(`document.querySelector('.tab.on .fi').textContent`));
  await bar.ev(`offer('Save it?', [{ label: 'Yes', fn: () => {} }, { label: 'No', alt: true, fn: () => {} }], { ms: 60000 }), 1`); await bar.ev(`openDrop('dl', $('dlBtn')), 1`); await sleep(300); const under = await bar.ev(`$('toast').hidden`); await shut(); await sleep(300);
  ok('an offer is there again after the list of downloads', under && await bar.ev(`!$('toast').hidden && innerHeight >= $('toast').getBoundingClientRect().bottom`)); await bar.ev('hideToast(), 1');
  const width = w => bar.send('Emulation.setDeviceMetricsOverride', { width: w, height: 400, deviceScaleFactor: 1, mobile: false }), room = async (w, k) => { await width(w); await bar.ev(`S.pinned = Array.from({ length: ${k} }, (_, i) => ({ id: 'x' + i, name: 'E' + i, icon: '' })), renderPins(), 1`); await sleep(150); return bar.ev(`[...document.querySelectorAll('#bar .ib')].filter(e => e.offsetWidth && !e.closest('#pins')).every(e => ((r, b) => r.left >= b.left + 4 && r.right <= b.right - 4)(e.getBoundingClientRect(), $('bar').getBoundingClientRect())) && Math.round($('omni').offsetWidth)`); };
  const dl = v => bar.ev(`(was => ($('dlBtn').hidden = ${v}, was))($('dlBtn').hidden)`), had = await dl(true), all = [await room(683, 8), await room(560, 8), await room(683, 3)]; ok('the address has room in a narrow window with extensions beside it', all.every(w => w >= 180), all.join());
  await dl(false); const more = [await room(683, 8), await room(560, 8), await room(560, 0)]; ok('  and with a download too: every button is in the bar', more.every(w => w >= 160), more.join()); await dl(had);
  await room(1200, 8); ok('  and all of them are there in a wide one', await bar.ev(`[...$('pins').children].every(e => e.getBoundingClientRect().bottom <= $('pins').getBoundingClientRect().bottom + 1) && $('pins').scrollWidth <= $('pins').clientWidth + 1`)); await bar.ev('S.pinned = [], renderPins(), 1'); await bar.send('Emulation.clearDeviceMetricsOverride'); await sleep(200);
  const site = async () => { await bar.ev(`openDrop('shield', $('menuBtn')), 1`); await sleep(400); const r = await bar.ev(`!!$('drop').querySelector('[data-a="adSite"]')`); await shut(); return r; }, web = await site();
  await bar.ev(`ui.send('tab', 'new'), 1`); await poll(() => S('isNewtab'), 5000, 50); await sleep(700); ok("the blocker's panel speaks of a site only where there is one", web && !await site());
}
} catch (e) { ok('the test went to its end', false, e.stack); }
await b.quit(); srv.close(); process.exit(report('bar'));
