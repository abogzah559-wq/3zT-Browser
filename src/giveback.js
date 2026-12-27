'use strict';
/*
 * Memory that closed tabs leave behind. JavaScript keeps the room it once needed: after an evening of tabs the main
 * process and the bar hold some 40 MB with nothing in them. Once a few tabs are gone (closed, or asleep) and nobody has
 * touched the computer for a moment, both are asked to clean up. Not earlier: it takes them a few hundredths of a second.
 *   Chromium keeps the last 8 MB that websites have read from their databases, and goes on keeping them when the websites are
 * closed. It lets go of them, and of more of that kind, when it is told that memory is short: told once, for all of it.
 *   The bar works its look out again with every tab that comes, changes, goes or is looked at. What that leaves behind is only
 * cleaned up once there are 10 MB of it, and on Windows the program keeps that much room from then on. So the bar is also
 * asked in between, after every few tabs: it has little to do then.
 */
const { app, powerMonitor } = require('electron');
const v8 = require('v8');
const vm = require('vm');

const MANY = 5, QUIET = 20;   // pages; seconds
const FEW = 8, CALM = 1;       // pages that came or went, or were turned to; seconds without another

/* bars(): the pages of the bars. unused(): lets go of what no page needs that is open, and can be had again.
   Gives back what is to be called when another tab is looked at */
module.exports = ({ bars, unused }) => {
  let gone = 0, timer = null, clean = null, moved = 0, calm = null;
  const ask = async (wc, ...what) => { try { const d = wc.debugger; d.attach('1.3'); try { await d.sendCommand(...what); } finally { d.detach(); } } catch (e) {} };   // (its window is closing, or somebody looks into it)
  const sweep = wc => ask(wc, 'HeapProfiler.collectGarbage');
  const between = () => { clearTimeout(calm); moved = 0; for (const wc of bars()) sweep(wc); };
  const stir = () => { clearTimeout(calm); if (++moved >= 2 * FEW) between(); else if (moved >= FEW) calm = setTimeout(between, 1000 * CALM); };
  const soon = (after = QUIET) => { if (!timer) timer = setTimeout(look, 1000 * after); };
  async function look() {
    timer = null;
    let idle = 0; try { idle = powerMonitor.getSystemIdleTime(); } catch (e) {}
    if (idle < QUIET) return soon(QUIET - idle);
    gone = 0; unused();
    if (!clean) { v8.setFlagsFromString('--expose-gc'); clean = vm.runInNewContext('gc'); v8.setFlagsFromString('--no-expose-gc'); }
    clean(); setTimeout(clean, 1000);   // (what the first one frees lets go of more)
    for (const wc of bars()) { wc.send('tidy'); if (moved) await sweep(wc); }   // (else it is clean since the last tab went)
    moved = 0;
    if (bars()[0]) await ask(bars()[0], 'Memory.simulatePressureNotification', { level: 'moderate' });
  }
  app.on('web-contents-created', (e, wc) => { stir(); wc.once('destroyed', () => { stir(); if (!wc.isNote && ++gone >= MANY) soon(); }); });   // (a note leaves nothing behind)
  return stir;
};
