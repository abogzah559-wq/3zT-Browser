'use strict';
/*
 * The bookmarks: one "bar" folder like Chrome's bookmarks bar. Its first level is the row of shortcuts on the new tab
 * page. An address is in it or it is not: what takes one away takes every copy of it, wherever it is in the folders, and
 * nothing else: a page's parts (#inbox, #sent) are bookmarks of their own.
 */
const { normUrl, hashOf } = require('./urls');

const KEPT = 50;   // deletions that can still be taken back
const whole = url => normUrl(url) + hashOf(url);

class Bookmarks {
  /* store: bookmarks.json (store.js)   changed(): something came or went */
  constructor(store, changed) { this.store = store; this.changed = changed; this.norms = new WeakMap(); this.gone = new Map(); this.last = 0; }
  // a bookmark's address, as addresses are compared: with the page's every time the bar is drawn
  norm(c) { let v = this.norms.get(c); if (!v || v.of !== c.url) this.norms.set(c, v = { of: c.url, page: normUrl(c.url), part: hashOf(c.url) }); return v; }
  each(fn, node = this.store.data) { for (const c of node.children || []) { if (c.url) fn(c); if (c.children) this.each(fn, c); } }
  /* the address of the bookmark that lights the star of a page: its own, or the one of the page without a part */
  of(url) {
    const page = normUrl(url), part = hashOf(url); let own = '', near = '';
    this.each(c => { const n = this.norm(c); if (n.page !== page) return; if (n.part === part) own ||= c.url; else if (!n.part) near ||= c.url; });
    return own || near;
  }
  has(url) { return this.store.loaded && !!this.of(url); }
  urls() { const l = []; this.each(c => l.push(c.url)); return l; }
  /* the links that are not there yet, at the end, or in the folder that has the name of theirs; says how many those were */
  add(items) {
    const have = new Set(this.urls().map(whole)); let n = 0;
    const put = (to, from, was = [...to]) => {
      for (const c of from) {
        if (c.url) { if (!have.has(whole(c.url))) { to.push(c); n++; } continue; }
        const own = was.find(f => f.children && f.title === c.title), f = own || { ...c, children: [] }, had = n;
        put(f.children, c.children || []); if (!own && (n > had || !(c.children || []).length)) to.push(f);   // (not one whose links are all somewhere else)
      }
    };
    put(this.store.data.children, items); this.done(); return n;
  }
  /* returns a number for restore(), 0 when there was none */
  remove(urls) {
    const from = new Set(urls.map(whole)), out = [];
    const look = parent => {
      const l = parent.children || [];
      for (let at = 0; at < l.length;) { const c = l[at]; if (c.url && from.has(whole(c.url))) { out.push({ parent, at, item: c }); l.splice(at, 1); } else { if (c.children) look(c); at++; } }
    };
    look(this.store.data); if (!out.length) return 0;
    return this.undoable(out);
  }
  /* a folder with all that is in it. way: its place in each folder on the way there; null when another one is there now */
  removeFolder(way, title) {
    const at = way.pop(); let parent = this.store.data; for (const i of way) parent = parent?.children?.[i];
    const item = parent?.children?.[at]; if (!item?.children || item.title !== title) return null;
    parent.children.splice(at, 1); return this.undoable([{ parent, at, item }]);
  }
  undoable(what) { this.gone.set(++this.last, what); this.gone.delete(this.last - KEPT); this.done(); return this.last; }
  /* each back in its place, the last one first (not where its star was lit again meanwhile) */
  restore(id) {
    const out = this.gone.get(id), again = new Set(this.urls().map(whole)), top = this.store.data.children; if (!out) return; this.gone.delete(id);
    if (out.children) { if (top.includes(out)) top.splice(top.indexOf(out), 1); return this.done(); }   // (what came, and goes again: folder())
    for (const { parent, at, item } of out.reverse()) if (item.children || !again.has(whole(item.url))) parent.children.splice(at, 0, item);
    this.done();
  }
  /* the star. Returns the number for restore() when more than one copy went */
  toggle(title, url) {
    const old = this.of(url), id = old && this.remove([old]); if (id) return this.gone.get(id).length > 1 ? id : 0;
    this.store.data.children.push({ title: title || url, url }); this.done(); return 0;
  }
  /* a new folder; the number takes it away again */
  folder(title, children) { const f = { title, children }; this.store.data.children.push(f); return this.undoable(f); }
  done() { this.store.save(); this.changed(); }
}
module.exports = { Bookmarks };
