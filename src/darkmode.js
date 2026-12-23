'use strict';
/*
 * Which websites are dark by themselves. Chromium darkens every page that does not say it is dark (main.js, DARK_PAGES);
 * what is known about a site goes to its next page before the first picture (preload-newtab.js, darkMode, which also
 * finds out and tells):
 *   native   dark by itself: Chromium leaves it alone
 *   forced   light: Chromium darkens it
 *   light    you want it the way it was made (the switch in the menu; for the whole site)
 * Kept in dark-sites.json by host, the last 2,000; your own choices by site (*.example.com). A private window keeps
 * both in memory (`own`).
 */
const { makeStore } = require('./store');
const { site } = require('./domains');

const MAX = 2000, store = makeStore('dark-sites.json', {}, { later: true });
const whole = host => '*.' + (site(host) || host);

const kept = k => (Object.hasOwn(store.data, k) ? store.data[k] : '');
const chosen = (host, own) => ((own && own.get(whole(host))) ?? kept(whole(host))) === 'light';
const stateOf = (host, own) => (chosen(host, own) ? 'light' : (own && own.get(host)) || kept(host));

function learn(host, state, own) {
  const d = store.data;
  if (!host || !['native', 'forced', 'reader'].includes(state)) return;
  if (state === 'reader') state = '';   // (Dark Reader does it: this says nothing about the site)
  if (own) { own.set(host, state); return; }
  if (!state) { if (d[host]) { delete d[host]; store.save(); } return; }
  const known = d[host] === state;
  delete d[host]; d[host] = state;   // (the newest is last)
  if (known) return;
  const all = Object.keys(d);
  if (all.length > MAX) delete d[all.find(k => d[k] !== 'light') || all[0]];
  store.save();
}
/* the switch: the way it was made, or automatic again */
function toggle(host, own) {
  const d = store.data, k = whole(host);
  if (own) { own.set(k, chosen(host, own) ? '' : 'light'); return; }
  if (chosen(host)) delete d[k]; else d[k] = 'light';
  store.save();
}
/* with the history (or with a page's entry in it, its host): what is left are your own choices */
function forget(host) { store.data = Object.fromEntries(Object.entries(store.data).filter(([k, s]) => s === 'light' || (host && k !== host))); store.flush(); }

module.exports = { store, stateOf, chosen, learn, toggle, forget };
