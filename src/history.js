'use strict';
/*
 * The history: history.ndjson, a line for every visit, added at the end of the file. (It was one file written whole
 * after every page: with 8,000 visits in it, 900 KB each time.)
 *   {"url":…,"title":…,"t":…}             a visit
 *   {"url":…,"title":…,"t":…,"again":1}   its title or time changed since
 * A line that was cut short by a crash is passed over. The file is written anew when it has grown past MANY lines, and
 * when something is deleted from it.
 */
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { Writer } = require('./store');

const KEEP = 8000, MANY = 12000, SOON = 250, LATER = 3000;

/* one line's meaning */
function put(list, x) {
  if (!x || typeof x.url !== 'string') return;
  if (x.again) for (let i = list.length - 1, n = 0; i >= 0 && n < 20; i--, n++) if (list[i].url === x.url) { list[i].t = x.t || list[i].t; list[i].title = x.title || list[i].title; return; }
  list.push({ url: x.url, title: x.title || '', t: x.t || 0 });
}
function parse(text) {
  const lines = text.split('\n').filter(Boolean), list = []; let all = null;
  try { all = JSON.parse('[' + lines.join() + ']'); } catch (e) {}
  if (all) for (const x of all) put(list, x);
  else for (const line of lines) try { put(list, JSON.parse(line)); } catch (e) {}
  return { list, lines: lines.length };
}
const line = (x, again) => JSON.stringify(again ? { url: x.url, title: x.title, t: x.t, again: 1 } : x) + '\n';

class History {
  constructor() {
    const dir = app.getPath('userData');
    this.file = path.join(dir, 'history.ndjson'); this.before = path.join(dir, 'history.json');
    this.list = null; this.early = [];   // (what happens before the file has been read)
    this.lines = ''; this.timer = null; this.writing = Promise.resolve();
    this.changed = null;                 // the visit whose title or time changed since it was written
    this.long = 0;                       // lines in the file
    this.shown = new Promise(r => app.once('3zt-shown', r));
    this.blind = false;                  // the file is there and could not be read: it is not written anew then
    this.whole = new Writer(this.file, () => this.list.map(x => line(x)).join(''), { again: () => this.rewrite() });
    this.ready = this.load().catch(e => { console.error('history', e.message); this.list = this.list || []; });
  }
  /* both files; one that is held by another program for a moment is asked for again */
  async read() {
    const one = async f => { for (let i = 0; ; i++) try { return await fs.promises.readFile(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return ''; if (i === 5) throw e; await new Promise(r => setTimeout(r, 300)); } };
    const [text, old] = await Promise.all([one(this.file), one(this.before)]), { list, lines } = parse(text);
    return { list: old ? this.merge(list, old) : list, lines, old, cut: !!text && !text.endsWith('\n') };
  }
  async load() {
    const { list, lines, old, cut } = await this.read().catch(e => { this.blind = true; console.error('history', e.message); return { list: [], lines: 0 }; });
    this.list = list; this.long = lines; if (cut) this.lines = '\n' + this.lines;
    for (const f of this.early.splice(0)) f();
    this.cut();
    if (this.blind) return;
    // (once a window is there: a version that cannot start leaves the file as it was for the one that is put back)
    if (old) this.moved = this.shown.then(() => {   // (in the row of what is written: nothing in between)
      this.rewrite();
      return (this.writing = this.writing.then(() => { if (!this.whole.changed) return fs.promises.rename(this.before, this.before + '.bak'); }).catch(e => { if (e.code !== 'ENOENT') console.error('history', e.message); }));
    });
    else {   // (what an earlier start put aside: every visit in it is in this file since then)
      if (list.length) this.moved = this.shown.then(() => fs.promises.rm(this.before + '.bak', { force: true })).catch(() => {});
      if (lines > MANY) await this.rewrite();
    }
  }
  /* the file of the versions before this one: once, and again after a version from then was used in between */
  merge(list, old) {
    let was = []; try { was = JSON.parse(old); } catch (e) {} if (!Array.isArray(was)) was = [];
    const has = new Set(list.map(x => x.t + ' ' + x.url));
    const all = list.concat(was.filter(x => x && typeof x.url === 'string' && !has.has(x.t + ' ' + x.url)).map(({ url, title, t }) => ({ url, title: title || '', t: t || 0 })));
    return list.length ? all.sort((a, b) => a.t - b.t) : all;
  }
  cut() { if (this.list.length > KEEP) this.list.splice(0, this.list.length - KEEP); }

  add(url, title) {
    if (!/^https?:/i.test(url)) return;
    if (!this.list) { const t = Date.now(); this.early.push(() => this.visit(url, title, t)); } else this.visit(url, title, Date.now());
  }
  visit(url, title, t) {
    const last = this.list.at(-1), again = !!last && last.url === url;
    if (again) { last.t = t; this.change(last); return; }
    this.list.push({ url, title: title || '', t }); this.cut(); this.append(line(this.list.at(-1)));
  }
  /* the title of the page that was opened last */
  retitle(url, title) {
    if (!this.list) { this.early.push(() => this.retitle(url, title)); return; }
    const last = this.list.at(-1); if (!last || last.url !== url || last.title === title) return;
    last.title = title; this.change(last);
  }
  /* one line for all that changed in a while: some titles blink */
  change(x) { this.changed = x; if (!this.timer) this.timer = setTimeout(() => this.flush(), LATER); }
  async remove(url) {
    await this.ready;
    if (this.blind) try { await this.flush(); this.list = (await this.read()).list; } catch (e) { console.error('history', e.message); return; }
    await this.keep(this.list.filter(x => x.url !== url));
  }
  async clear() { await this.ready; await this.keep([]); }
  async keep(list) {
    this.list = list; this.blind = false; this.whole.changed = true; this.old = [this.before, this.before + '.bak'];   // (first: the browser may close now)
    await this.rewrite();
  }
  /* what is deleted is not left in the files of the versions before this one either; one that is held: again when the browser closes.
     (Not while this file could not be written, on a full disk: then they are all there is) */
  spare() { return !this.old || this.whole.changed && this.list.length; }
  async forget() { if (!this.spare()) for (const f of [...this.old]) try { await fs.promises.rm(f, { force: true }); this.old = this.old.filter(x => x !== f); } catch (e) { console.error('history', e.message); } }

  /* what is not in the file yet */
  rest() { const text = this.lines + (this.changed ? line(this.changed, true) : ''); this.lines = ''; this.changed = null; return text; }
  append(text) {
    this.lines = this.rest() + text; this.long++;
    clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), SOON);
  }
  flush() {
    clearTimeout(this.timer); this.timer = null;
    return (this.writing = this.writing.then(async () => {
      if (this.changed) this.long++;
      const text = this.rest(); if (!text) return;
      try { await fs.promises.appendFile(this.file, text); } catch (e) { console.error('save failed history', e.message); this.lines = text + this.lines; }
    })).then(() => (this.long > MANY && !this.blind ? this.rewrite() : undefined));
  }
  rewrite() {
    return (this.writing = this.writing.then(() => { this.rest(); this.long = this.list.length; this.whole.save(); return this.whole.flush(); }).then(() => this.forget()));
  }
  /* the moment the browser closes */
  end() {
    clearTimeout(this.timer); this.timer = null;
    const text = this.rest();
    if (this.whole.changed || this.whole.writing) this.whole.end();
    else if (text) try { fs.appendFileSync(this.file, text); } catch (e) { console.error('save failed history', e.message); }
    if (!this.spare()) for (const f of this.old) try { fs.rmSync(f, { force: true }); } catch (e) {}
  }
}
module.exports = { History };
