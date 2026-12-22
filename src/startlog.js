'use strict';
/*
 * How long the browser took to open, for finding out why a start was slow: the last 30 starts in logs/startup.jsonl,
 * on this computer only. Times in milliseconds since the program started, the version, and whether a link opened it.
 * No addresses.
 *   code     our first line runs           ready    Chromium is up
 *   window   the first window is on screen  bar      its toolbar is there
 *   data     lists and extensions are ready, websites may load
 */
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const KEEP = 30, times = {};
const begun = (process.platform === 'win32' && process.getCreationTime()) || performance.timeOrigin;   // (elsewhere only known to about a second)
function mark(name) { if (!(name in times)) times[name] = Math.round(Date.now() - begun); }
mark('code');

/* once, when the start is over */
async function save(more) {
  const line = JSON.stringify({ at: new Date().toISOString().slice(0, 16), version: app.getVersion(), ...times, ...more });
  if (process.env.TZT_TIMING) console.log('[start]', line);
  const file = path.join(app.getPath('userData'), 'logs', 'startup.jsonl');
  try {
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    const old = await fs.promises.readFile(file, 'utf8').catch(() => '');
    await fs.promises.writeFile(file, [...old.split('\n').filter(Boolean).slice(1 - KEEP), line].join('\n') + '\n');
  } catch (e) {}
}

module.exports = { mark, save };
