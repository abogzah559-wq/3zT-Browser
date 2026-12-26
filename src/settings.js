'use strict';
/*
 * The settings file. Read before anything else: some choices are for Chromium's own start.
 */
const { makeStore } = require('./store');

const settings = makeStore('settings.json', {
  lang: 'ar', winSide: 'auto', winY: 0, memorySaverMin: 15, restoreTabs: true, extensions: [], bookmarksImported: false,
  favImported: false, ntpImported: false, hwAccel: true,
  adblock: true, adAllow: [], adBlockedTotal: 0,
  ytAds: true, dlAsk: true, pinnedExt: [], extImported: false, pwNever: [],
  perfMode: 'normal', sponsorBlock: true, sbCats: ['sponsor', 'selfpromo', 'interaction'], twitchAds: true, ytClean: {}, mergedExt: false
});
// (there was a file, and it could not be read: this is not the first start, nothing is brought over from Chrome again)
if (settings.lost) for (const k of ['bookmarksImported', 'favImported', 'ntpImported', 'extImported', 'mergedExt']) settings.data[k] = true;
const early = { ...settings.data };   // what this run started with (a change to some settings waits for the next start)
const T = (ar, en) => (settings.data.lang === 'en' ? en : ar);

module.exports = { settings, early, T };
