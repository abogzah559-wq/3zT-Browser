'use strict';
/*
 * The program's entry, with only what has to come before everything else:
 *   - an update is being installed: this copy closes, the setup opens 3zT again when it is done
 *   - 3zT is already open: it gets the link, and this copy closes without loading the rest
 *   - a light update (updater.js) leaves the version it replaced in resources/app.old until the new one has shown its
 *     toolbar. Two starts in a row without it: that version is put back, the new one is not downloaded again
 */
process.env.UV_THREADPOOL_SIZE = 1;   // (Node reads and writes files beside the program in threads: four of them, and on Windows each takes 8 MB
                                      // at once, needed or not. Our files are small and few: one does it. Before anything reads one)
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
require('./startlog');   // (counts from here)
const PROFILE = require('./profile');
const { waitIfInstalling } = require('./installing');

const WINDOW_MS = 30000;   // (the slowest starts seen take 8 s)

PROFILE.setup(app);
const DIR = path.join(app.getPath('userData'), 'update'), TRIAL = path.join(DIR, 'trial.json');
if (waitIfInstalling(DIR) || !app.requestSingleInstanceLock()) process.exit(0);

const APP = path.join(__dirname, '..');
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const again = () => { app.relaunch(); app.exit(0); };
/* a folder can be held for a moment, for example by an antivirus */
function move(from, to) {
  for (let i = 0; ; i++) try { return fs.renameSync(from, to); } catch (e) { if (i > 40) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); }
}

function goBack(trial) {
  const failed = APP + '.next';   // (cleared by the updater on the next start)
  fs.accessSync(path.join(APP + '.old', 'package.json'));
  fs.rmSync(failed, { recursive: true, force: true });
  move(APP, failed);
  try { move(APP + '.old', APP); } catch (e) { move(failed, APP); throw e; }
  fs.writeFileSync(path.join(DIR, 'failed.json'), JSON.stringify({ version: trial.to, error: trial.error || '' }));
}

/* the start of a version that has not shown its toolbar yet. true: this copy is closing */
function onTrial(trial) {
  if (trial.to !== read(path.join(APP, 'package.json')).version) { fs.unlinkSync(TRIAL); return false; }
  if (trial.starts >= 2) {
    goBack(trial);   // (not possible now: this version is tried once more, and the next start goes back)
    fs.unlinkSync(TRIAL); again(); return true;
  }
  const save = () => fs.writeFileSync(TRIAL, JSON.stringify(trial));
  trial.starts = (trial.starts || 0) + 1; save();
  const late = setTimeout(again, WINDOW_MS);
  app.once('3zt-shown', () => clearTimeout(late));
  try { require('./main'); } catch (e) { trial.error = String(e && e.stack || e).slice(0, 2000); save(); again(); }
  return true;
}

const trial = app.isPackaged ? read(TRIAL) : null;
let done = false;
if (trial) try { done = onTrial(trial); } catch (e) { console.error('[3zT] going back failed', e); }
if (!done) require('./main');
