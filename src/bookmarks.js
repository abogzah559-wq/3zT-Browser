'use strict';
/*
 * The bookmarks: one "bar" folder like Chrome's bookmarks bar. Its first level is the row of shortcuts on the new tab
 * page. An address is in it or it is not: what takes one away takes every copy of it, wherever it is in the folders.
 */
const { normUrl } = require('./urls');

const KEPT = 50;   // deletions that can still be taken back

class Bookmarks {
  /* store: bookmarks.json (json.js)   changed(): something came or went */
  constructor(store, changed) { this.store = store; this.changed = changed; this.norms = new WeakMap(); this.gone = new Map(); this.last = 0; }
  // a bookmark's address, as addresses are compared: with the page's every time the bar is drawn
  norm(c) { let v = this.norms.get(c); if (!v || v.of !== c.url) this.norms.set(c, v = { of: c.url, n: normUrl(c.url) }); return v.n; }
  /* { parent, at } of the first one with this address */
  find(url) {
    const n = normUrl(url), look = parent => {
      for (const [at, c] of (parent.children || []).entries()) {
        if (c.url && this.norm(c) === n) return { parent, at };
        const r = c.children && look(c); if (r) return r;
      }
      return null;
    };
    return look(this.store.data);
  }
  has(url) { return this.store.loaded && !!this.find(url); }
  urls(node = this.store.data, out = []) {
    for (const c of node.children || []) { if (c.url) out.push(c.url); if (c.children) this.urls(c, out); }
    return out;
  }
  /* what is not there yet, at the end; says how many that were */
  add(items) {
    const have = new Set(this.urls().map(normUrl)), come = items.filter(c => !c.url || !have.has(normUrl(c.url)));
    this.store.data.children.push(...come); this.done(); return come.length;
  }
  /* returns a number for restore(), 0 when there was none */
  remove(url) {
    const out = []; for (let f; (f = this.find(url));) out.push({ ...f, item: f.parent.children.splice(f.at, 1)[0] });
    if (!out.length) return 0;
    this.gone.set(++this.last, out); this.gone.delete(this.last - KEPT); this.done(); return this.last;
  }
  /* each back in its place: the last one taken away first (not where its star was lit again meanwhile) */
  restore(ids) {
    for (const id of [...ids].sort((a, b) => b - a)) {
      const out = this.gone.get(id) || []; this.gone.delete(id); if (!out.length || this.find(out[0].item.url)) continue;
      for (const { parent, at, item } of out.reverse()) parent.children.splice(at, 0, item);
    }
    this.done();
  }
  toggle(title, url) { if (!this.remove(url)) this.add([{ title: title || url, url }]); }
  done() { this.store.save(); this.changed(); }
}
module.exports = { Bookmarks };
