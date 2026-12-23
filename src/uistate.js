'use strict';
/*
 * What a window's toolbar knows of it, sent as it changes: never the whole again, only what is different.
 *   tabs:patch   one tab's fields that changed (a new tab: all of them)
 *   page:state   what the bar shows of the active tab and of the browser
 *   tabs:order   the window's tabs, in their order (opened, closed, moved)
 *   counters     blocked requests, at most four times a second
 * The toolbar keeps them (ui/toolbar.js).
 */
const SOON = 16, COUNT = 250;
const key = v => (v && typeof v === 'object' ? JSON.stringify(v) : v);
/* the fields of `now` that are not what `was` says, or null; `was` is brought up to date */
function changes(was, now) {
  let out = null;
  for (const k in now) { const v = key(now[k]); if (was[k] !== v || !(k in was)) { was[k] = v; (out = out || {})[k] = now[k]; } }
  return out;
}

class UiState {
  /* send: (channel, value); rows, page, counts: how things are now (rows: one per tab, with its id) */
  constructor({ send, rows, page, counts }) { Object.assign(this, { send, rows, page, counts, timer: null, counting: null }); this.forget(); this.open = false; }
  forget() { this.tabs = new Map(); this.order = ''; this.was = {}; this.counted = {}; }
  /* the toolbar's page is there, and knows nothing yet */
  start() { this.open = true; this.forget(); this.now(); }
  soon() { if (this.open && !this.timer) this.timer = setTimeout(() => this.now(), SOON); }
  now() {
    clearTimeout(this.timer); this.timer = null; if (!this.open) return;
    const rows = this.rows(), seen = new Map();
    for (const row of rows) {
      const was = this.tabs.get(row.id) || {}, p = changes(was, row); seen.set(row.id, was);
      if (p) this.send('tabs:patch', { ...p, id: row.id });
    }
    this.tabs = seen;
    const page = changes(this.was, this.page()); if (page) this.send('page:state', page);
    const order = rows.map(r => r.id), o = order.join(); if (o !== this.order) { this.order = o; this.send('tabs:order', order); }
    this.count();
  }
  count() {
    clearTimeout(this.counting); this.counting = null;
    const c = this.open && changes(this.counted, this.counts()); if (c) this.send('counters', c);
  }
  countSoon() { if (this.open && !this.counting) this.counting = setTimeout(() => this.count(), COUNT); }
  stop() { this.open = false; clearTimeout(this.timer); clearTimeout(this.counting); this.timer = this.counting = null; }
}
module.exports = { UiState };
