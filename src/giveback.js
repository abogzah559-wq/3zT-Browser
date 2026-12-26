'use strict';
/*
 * Memory that closed tabs leave behind. JavaScript keeps the room it once needed: after an evening of tabs the main
 * process and the bar hold some 40 MB with nothing in them. Once a few tabs are gone (closed, or asleep) and nobody has
 * touched the computer for a moment, both are asked to clean up. Not earlier: it takes them a few hundredths of a second.
 */
const { app, powerMonitor } = require('electron');
const v8 = require('v8');
const vm = require('vm');

const MANY = 5, QUIET = 20;   // pages; seconds

module.exports = ({ bars }) => {
  let gone = 0, timer = null, clean = null;
  const soon = (after = QUIET) => { if (!timer) timer = setTimeout(look, 1000 * after); };
  async function look() {
    timer = null;
    let idle = 0; try { idle = powerMonitor.getSystemIdleTime(); } catch (e) {}
    if (idle < QUIET) return soon(QUIET - idle);
    gone = 0;
    if (!clean) { v8.setFlagsFromString('--expose-gc'); clean = vm.runInNewContext('gc'); v8.setFlagsFromString('--no-expose-gc'); }
    clean(); setTimeout(clean, 1000);   // (what the first one frees lets go of more)
    for (const wc of bars()) {
      wc.send('tidy'); try { const d = wc.debugger; d.attach('1.3'); try { await d.sendCommand('HeapProfiler.collectGarbage'); } finally { d.detach(); } } catch (e) {}   // (its window is closing, or somebody looks into it)
    }
  }
  app.on('web-contents-created', (e, wc) => wc.once('destroyed', () => { if (!wc.isNote && ++gone >= MANY) soon(); }));   // (a note leaves nothing behind)
};
