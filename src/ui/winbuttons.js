'use strict';
/*
 * The window's own buttons (minimize, maximize, close): the same three in every window with a bar, the toolbar and the
 * downloader. Returns the function that puts them where the main process says (winLook in main.js):
 *   { side: 'left' | 'right', y: how far below their usual place, maximized, lang }
 */
function winButtons(host, send) {
  const names = { min: ['تصغير', 'Minimize'], max: ['تكبير', 'Maximize'], back: ['استعادة', 'Restore'], close: ['إغلاق', 'Close'] };
  const marks = {
    min: '<path d="M2 6h8"/>', max: '<rect x="2" y="2" width="8" height="8" rx="1.2"/>', close: '<path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/>',
    back: '<rect x="2" y="4" width="6" height="6" rx="1"/><path d="M4 4V2.6c0-.3.3-.6.6-.6h4.8c.3 0 .6.3.6.6v4.8c0 .3-.3.6-.6.6H8"/>'
  };
  const all = [['wMin', 'min'], ['wMax', 'max'], ['wClose', 'close']].map(([id, cmd]) => {
    const b = document.createElement('button');
    b.id = id; b.className = 'wb'; b.type = 'button'; b.onclick = () => send(cmd);
    host.append(b);
    return [b, cmd];
  });
  let shown = '';
  return look => {
    if (JSON.stringify(look) === shown) return;
    shown = JSON.stringify(look);
    host.dataset.side = look.side; host.style.setProperty('--y', (+look.y || 0) + 'px');
    for (const [b, cmd] of all) {
      const k = cmd === 'max' && look.maximized ? 'back' : cmd;
      b.title = names[k][look.lang === 'en' ? 1 : 0]; b.innerHTML = `<svg viewBox="0 0 12 12">${marks[k]}</svg>`;
    }
  };
}
