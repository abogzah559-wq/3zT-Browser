'use strict';
// Bridge for the floating toolbar only.
const { contextBridge, ipcRenderer, webFrame } = require('electron');
ipcRenderer.on('tidy', () => webFrame.clearCache());   // (pictures nothing shows any more, and the room they had: giveback.js)

const SEND = new Set(['ui:ready', 'reader:toggle', 'tabs:strip', 'tabs:go', 'ui:expand', 'ui:height', 'win', 'tab', 'set', 'ext:options', 'misc', 'download:show', 'find', 'find:stop', 'tab:dragout', 'tab:dragend', 'ext:popup', 'ext:popupClose', 'ext:pin', 'pw:answer', 'dl:uiAct', 'perm:answer', 'perm:set', 'net:warm', 'media:open', 'dl:drag', 'song:copy', 'pip:back', 'menu:done', 'ask:answer', 'note:size', 'note:close', 'note:undo']);
const INVOKE = new Set(['tabs:preview', 'tabs:all', 'ext:list', 'ext:add', 'ext:remove', 'bm:import', 'ntp:import', 'history:search', 'history:delete', 'suggest', 'ext:importChrome', 'pw:import', 'dl:session', 'search:history', 'song:id']);
const ON = new Set(['bar', 'tab-search', 'tabs:patch', 'tabs:order', 'page:state', 'counters', 'focus-address', 'close-menus', 'download', 'found', 'find-open', 'drop-hint', 'pw-offer', 'tint', 'being-moved', 'updated', 'note', 'note:away', 'perm-ask', 'perm-cancel', 'menu', 'menu-key', 'ask']);

contextBridge.exposeInMainWorld('ui', {
  send: (ch, ...a) => { if (SEND.has(ch)) ipcRenderer.send(ch, ...a); },
  invoke: (ch, ...a) => (INVOKE.has(ch) ? ipcRenderer.invoke(ch, ...a) : Promise.resolve(null)),
  on: (ch, fn) => { if (ON.has(ch)) ipcRenderer.on(ch, (e, ...a) => fn(...a)); }
});
