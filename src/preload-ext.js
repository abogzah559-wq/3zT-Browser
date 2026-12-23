/* The small window of an extension: its page may always close itself, as in Chrome (what blink-settings in main.js stops is
   meant for websites) */
const { contextBridge, ipcRenderer } = require('electron');
if (location.protocol === 'chrome-extension:' && window === top) contextBridge.executeInMainWorld({ func: close => { window.close = () => close(); }, args: [() => ipcRenderer.send('ext:closeSelf')] });
