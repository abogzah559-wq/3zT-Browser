'use strict';
/*
 * The program's entry.
 * A light update (updater.js) leaves the version it replaced in resources/app.old until the new one has shown a
 * window. Two starts in a row without a window: that version is put back, the new one is not downloaded again.
 */
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const PROFILE = require('./profile');

const WINDOW_MS = 30000;   // (the slowest starts seen take 8 s)

PROFILE.setup(app);
const DIR = path.join(app.getPath('userData'), 'update'), TRIAL = path.join(DIR, 'trial.json');
const APP = path.join(__dirname, '..');
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const again = () => { app.relaunch(); app.exit(0); };

function goBack(trial) {
  const failed = APP + '.next';   // (cleared by the updater on the next start)
  fs.accessSync(path.join(APP + '.old', 'package.json'));
  fs.rmSync(failed, { recursive: true, force: true });
  fs.renameSync(APP, failed);
  try { fs.renameSync(APP + '.old', APP); } catch (e) { fs.renameSync(failed, APP); throw e; }
  fs.writeFileSync(path.join(DIR, 'failed.json'), JSON.stringify({ version: trial.to, error: trial.error || '' }));
}

/* the start of a version that has not shown a window yet. true: this copy is closing */
function onTrial(trial) {
  if (trial.to !== read(path.join(APP, 'package.json')).version) { fs.unlinkSync(TRIAL); return false; }
  if (trial.starts >= 2) {
    try { goBack(trial); } finally { fs.unlinkSync(TRIAL); }
    again(); return true;
  }
  const save = () => fs.writeFileSync(TRIAL, JSON.stringify(trial));
  trial.starts = (trial.starts || 0) + 1; save();
  setTimeout(() => { if (fs.existsSync(TRIAL)) again(); }, WINDOW_MS);
  try { require('./main'); } catch (e) { trial.error = String(e && e.stack || e).slice(0, 2000); save(); again(); }
  return true;
}

const trial = app.isPackaged ? read(TRIAL) : null;
let done = false;
// (a second copy, opened while the first one is still starting, only hands its link over: it is not counted)
if (trial && app.requestSingleInstanceLock()) try { done = onTrial(trial); } catch (e) { console.error('[3zT] going back failed', e); }
if (!done) require('./main');
