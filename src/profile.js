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

module.exports = { separate, setup, appId: 'com.3zo.3ztbrowser' + (separate ? '.separate' : '') };
