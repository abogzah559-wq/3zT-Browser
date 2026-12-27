'use strict';
/*
 * The profile folder. TZT_PROFILE (an absolute path) starts a copy with a profile of its own, for development and
 * tests. Such a copy leaves the computer as it found it: no browser registration in Windows, no update of the
 * installed copy, nothing read from Chrome, and downloads go inside that folder.
 */
const fs = require('fs');
const path = require('path');

const own = process.env.TZT_PROFILE || '';
const separate = path.isAbsolute(own);

function setup(app) {
  // the app is called "3zT"; its profile folder keeps the older name so nothing is lost after updating
  app.setPath('userData', separate ? path.normalize(own) : path.join(app.getPath('appData'), '3zT Browser'));
  app.setName('3zT');
  if (!separate) return;
  const downloads = path.join(app.getPath('userData'), 'Downloads');
  fs.mkdirSync(downloads, { recursive: true });
  app.setPath('downloads', downloads);
}

/* a session that is kept in memory: the bar's, a private window's. Chromium gives such a one a file of settings all the same, that of the
   tabs' own session, and writes the copy it began with over what extensions have had kept there since. So each has a new one, elsewhere.
   tools: the developer tools look there as they do in the other windows */
function inMemory(name, tools) {
  const { app, session } = require('electron'), home = app.getPath('sessionData'), apart = path.join(home, 'In memory');
  void session.defaultSession;   // (the tabs' own is there before)
  try { fs.mkdirSync(apart, { recursive: true }); app.setPath('sessionData', apart); fs.rmSync(path.join(apart, 'Preferences'), { force: true }); } catch (e) {}
  if (tools) try {
    const { devtools } = JSON.parse(fs.readFileSync(path.join(home, 'Preferences'), 'utf8')).electron;
    fs.writeFileSync(path.join(apart, 'Preferences'), JSON.stringify({ electron: { devtools } }));
  } catch (e) {}   // (nobody has opened them yet)
  try { session.fromPartition(name); } finally { app.setPath('sessionData', home); }
  return name;
}

module.exports = { separate, setup, inMemory, appId: 'com.3zo.3ztbrowser' + (separate ? '.separate' : '') };
