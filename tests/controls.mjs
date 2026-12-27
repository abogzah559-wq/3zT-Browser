// What is pressed and typed in the browser's own pages arrives, also while the page draws itself again: the task manager,
// the settings with the keyboard, and the times of the trimming window.
//   node tests/controls.mjs <3zT.exe | electron> [app folder]
import { launch, sleep, poll, connect, freshProfile } from './lib/browser.mjs';
import { ok, report } from './lib/report.mjs';

const [exe, app] = process.argv.slice(2), FLAGS = { bookmarksImported: true, favImported: true, ntpImported: true };
const profile = freshProfile({ 'settings.json': { lang: 'ar', memorySaverMin: 0, adAllow: ['one.test', 'two.test'], perms: { 'https://meet.test': { camera: 'allow', microphone: 'allow' } }, ...FLAGS } });
const b = launch({ exe, app, port: 9481, args: JSON.parse(process.env.E2E_ARGS || '[]'), profile, env: { TZT_E2E: '1' } });
await b.firstPage(); await sleep(3000); const bar = await b.toolbar();
const open = async name => { await b.go('3zt://' + name); const c = await connect(await b.find(name + '.html')); await sleep(1500); return c; };
const mouse = (c, type, x, y) => c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
const at = (c, el) => c.ev(`(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]))((e => { e.scrollIntoView({ block: 'center' }); return e.getBoundingClientRect(); })(${el}))`).then(JSON.parse);
const key = async (c, k, text) => { await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: { ' ': 32, Enter: 13, Tab: 9 }[k], text }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: { ' ': 32, Enter: 13, Tab: 9 }[k] }); };

/* ---------- the task manager draws its list again every second and a half ---------- */
{
  await b.go('data:text/html,<title>quiet</title>quiet'); await sleep(1500); const c = await open('tasks');
  const button = `document.querySelector('#rows [data-sleep]')`, there = await poll(() => c.ev(`!!${button}`), 10000);
  const asleep = () => bar.ev(`S.tabs.filter(t => t.discarded).length`), before = await asleep();
  // (the rows go by their memory: one that changes its place just now leaves an empty cell under the mouse, and that is no press of the button.
  // Only such a press is made again; one that did meet the button has to arrive, and one that did not reach the list at all is a fault)
  await c.ev(`window.met = null, addEventListener('pointerdown', e => { met = e.target.closest('#rows') ? !!e.target.closest('[data-sleep]') : null; }, true), 1`);
  let x, y, met = false, turns = 0;
  for (; there && met === false && turns < 3; turns++) { if (turns) await mouse(c, 'mouseReleased', x, y); [x, y] = await at(c, button); await mouse(c, 'mouseMoved', x, y); await mouse(c, 'mousePressed', x, y); met = await c.ev('met'); }
  if (turns) { await sleep(2200); await mouse(c, 'mouseReleased', x, y); }
  await poll(async () => await asleep() > before, 4000, 100); const n = await asleep() - before;
  ok('task manager: a slow press on "Sleep" arrives', there && met && n > 0, `${there ? 'the button was there' : 'no button'}, ${met ? 'under the mouse' : 'never under the mouse'} (${turns}), ${n} asleep by it, ${before} before`);
  const was = await c.ev(`document.querySelector('#rows').firstElementChild.dataset.t = 1`); await sleep(2200); ok('  and the list goes on being drawn', was && !await c.ev(`!!document.querySelector('#rows').firstElementChild.dataset.t`)); c.close();
}

/* ---------- the settings with the keyboard ---------- */
{
  const c = await open('settings'), on = () => c.ev(`(e => e === document.body ? 'nothing' : JSON.stringify(e.dataset) + (e.matches(':focus-visible') ? ' ring' : ''))(document.activeElement)`), S = k => bar.ev('S.' + k);
  const go = async sel => { await c.ev(`document.querySelector(${JSON.stringify(sel)}).focus(), 1`); };
  const press = async sel => { const [x, y] = await at(c, `document.querySelector('${sel}')`); await mouse(c, 'mousePressed', x, y); await mouse(c, 'mouseReleased', x, y); await sleep(800); return on(); };
  const rings = [await press('[data-tog="restoreTabs"]'), await press('[data-tog="restoreTabs"]')]; ok('settings: with the mouse no ring is drawn around anything', !/ring/.test(rings.join()) && await c.ev('S.restoreTabs') === true, rings.join(' '));
  await key(c, 'Tab');   // (from here on somebody uses the keyboard)
  await go('[data-tog="restoreTabs"]'); await key(c, ' ', ' '); await sleep(800); const first = await c.ev(`S.restoreTabs`), one = await on(); await key(c, ' ', ' '); await sleep(800); const second = await c.ev(`S.restoreTabs`);
  ok('settings: a switch pressed twice with the space bar goes off and on', first === false && second === true, `${first}, ${second}; the keyboard is on ${one}`);
  await go('[data-set="winSide"][data-v="right"]'); await key(c, 'Enter', '\r'); await sleep(800); ok('settings: the keyboard stays on the choice that was made', /winSide.*right.* ring/.test(await on()), await on());
  await go('[data-nav="privacy"]'); await key(c, 'Enter', '\r'); await sleep(500); ok('settings: and on the part that was opened', /privacy/.test(await on()), await on());
  await c.ev(`document.querySelector('[data-grp="perms"]').click(), 1`); await sleep(300); await go('[data-act="permSet"]'); const camera = [];
  for (let i = 0; i < 2; i++) { await key(c, 'Enter', '\r'); await sleep(900); camera.push(await c.ev('S.perms[0].kinds.camera')); } ok('settings: a permission is turned over twice from the same place', camera.join() === 'block,allow' && /camera/.test(await on()), `${camera} ${await on()}`);
  await go('[data-act="unallow"]'); await key(c, 'Enter', '\r'); await sleep(800); ok('settings: what is gone leaves the keyboard on nothing else', await on() === 'nothing' && (await c.ev('S.adAllow.join()')) === 'two.test', await on()); c.close();
}

/* ---------- the times of the trimming window ---------- */
{
  const c = await open('downloads'); await c.ev(`openTrim({ file: '/nowhere.mp4', listId: 1 }), 1`); await sleep(500);
  const type = async (id, text, end = 'Tab') => { await c.ev(`document.getElementById('${id}').focus(), document.getElementById('${id}').select(), 1`); await c.send('Input.insertText', { text }); await key(c, end, end === 'Enter' ? '\r' : undefined); await sleep(150); return c.ev(`document.getElementById('${id}').value`); };
  const got = [await type('tsi', '١:٣٠'), await type('tei', '۲:۰۵٫۵', 'Enter'), await c.ev(`JSON.stringify([T.s, T.e, document.getElementById('tlen').textContent])`)];
  ok('trimming: times typed with Arabic and Persian digits', got[2] === '[90,125.5,"0:35.5"]' && got[0] === '1:30.0' && got[1] === '2:05.5', got.join(' '));
  const wrong = [await type('tsi', 'abc'), await type('tsi', '1:', 'Enter'), await type('tsi', ''), await c.ev('T.s')]; ok('trimming: what is not a time gives way to the one before', wrong.join() === '1:30.0,1:30.0,1:30.0,90', wrong.join());
  ok('trimming: the times as before', await type('tsi', ' 1:02:03.5 ') === '1:02:03.5' && await c.ev('T.s') === 3723.5 && await type('tsi', '75') === '1:15.0', String(await c.ev('T.s'))); c.close();
}
await b.quit(); process.exit(report('controls'));
