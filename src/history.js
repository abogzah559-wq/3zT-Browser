'use strict';
/*
 * The history: history.ndjson, a line for every visit, added at the end of the file. (It was one file written whole
 * after every page: with 8,000 visits in it, 900 KB each time.)
 *   {"url":…,"title":…,"t":…}             a visit
 *   {"url":…,"title":…,"t":…,"again":1}   its title or time changed since
 * A line that was cut short by a crash is passed over. The file is written anew when the browser opens and it has grown
 * past MANY lines, and when something is deleted from it.
 */
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { Writer } = require('./store');

const KEEP = 8000, MANY = 10000, SOON = 250;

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
    this.whole = new Writer(this.file, () => this.list.map(x => line(x)).join(''));
    this.ready = this.load().catch(e => { console.error('history', e.message); this.list = this.list || []; });
  }
  async load() {
    const read = f => fs.promises.readFile(f, 'utf8').catch(() => ''), [text, old] = await Promise.all([read(this.file), read(this.before)]);
    const { list, lines } = parse(text);
    if (text && !text.endsWith('\n')) this.lines = '\n' + this.lines;
    this.list = old ? this.merge(list, old) : list;
    for (const f of this.early.splice(0)) f();
    this.cut();
    if (old) { await this.rewrite(); if (!this.whole.changed) await fs.promises.rename(this.before, this.before + '.bak').catch(e => console.error('history', e.message)); }
    else if (lines > MANY) await this.rewrite();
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
    if (again) last.t = t; else this.list.push({ url, title: title || '', t });
    this.cut(); this.append(line(this.list.at(-1), again));
  }
  /* the title of the page that was opened last */
  retitle(url, title) {
    if (!this.list) { this.early.push(() => this.retitle(url, title)); return; }
    const last = this.list.at(-1); if (!last || last.url !== url || last.title === title) return;
    last.title = title; this.append(line(last, true));
  }
  async remove(url) { await this.ready; await this.keep(this.list.filter(x => x.url !== url)); }
  async clear() { await this.ready; await this.keep([]); }
  /* (what is deleted is not left in the old file either) */
  async keep(list) { this.list = list; await Promise.all([this.rewrite(), fs.promises.rm(this.before + '.bak', { force: true }).catch(() => {})]); }

  append(text) { this.lines += text; if (!this.timer) this.timer = setTimeout(() => this.flush(), SOON); }
  flush() {
    clearTimeout(this.timer); this.timer = null;
    return (this.writing = this.writing.then(async () => {
      const text = this.lines; if (!text) return; this.lines = '';
      try { await fs.promises.appendFile(this.file, text); } catch (e) { console.error('save failed history', e.message); this.lines = text + this.lines; }
    }));
  }
  rewrite() {
    return (this.writing = this.writing.then(() => { this.lines = ''; this.whole.save(); return this.whole.flush(); }));
  }
  /* the moment the browser closes */
  end() {
    clearTimeout(this.timer); this.timer = null;
    if (this.whole.changed || this.whole.writing) { this.lines = ''; this.whole.end(); return; }
    if (this.lines) try { fs.appendFileSync(this.file, this.lines); this.lines = ''; } catch (e) { console.error('save failed history', e.message); }
  }
}
module.exports = { History };
