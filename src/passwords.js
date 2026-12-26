'use strict';
/*
 * Password store.
 * Passwords, and the notes that came with them, are encrypted with Electron safeStorage: on Windows
 * that is DPAPI, tied to the user's Windows account (the same protection Chrome uses). The file never
 * holds them as plain text: where the OS offers no encryption nothing is saved, and the UI says so.
 */
const fs = require('fs');
const crypto = require('crypto');
const { Writer } = require('./store');

const originOf = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.origin : ''; } catch (e) { return ''; } };
const hostOf = o => { try { return new URL(o).hostname.toLowerCase(); } catch (e) { return ''; } };
// same site = same registrable domain on the Public Suffix List, so a.github.io never sees b.github.io's passwords
const { site } = require('./domains');

/* RFC 4180 CSV (quotes, commas and new lines inside quotes) */
function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"' && !cell) q = true;   // (in the middle of a cell it is a letter like any other)
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

class PasswordStore {
  /* Another program can hold the file for a moment: it is tried for a second. After that there is no store, and so nothing
     is written over what could not be read. What is no list of passwords (any more) is put aside, never thrown away */
  static async open(file, safeStorage) {
    let text = '', data = null;
    for (let n = 1; ; n++) {
      try { text = await fs.promises.readFile(file, 'utf8'); break; } catch (e) { if (e.code === 'ENOENT') break; if (n === 5) throw e; }
      await new Promise(r => setTimeout(r, 250));
    }
    try { data = JSON.parse(text); } catch (e) {}
    if (!data || !Array.isArray(data.entries)) {
      data = { entries: [] };
      let n = ''; while (fs.existsSync(file + '.broken' + n)) n = (n || 1) + 1;
      if (text) await fs.promises.rename(file, file + '.broken' + n);
    }
    return new PasswordStore(file, safeStorage, data);
  }
  constructor(file, safeStorage, data) {
    this.ss = safeStorage;
    this.data = data;
    this.disk = new Writer(file, () => JSON.stringify(this.data), { wait: 300 });
    // what an older version kept readable (every note, and passwords where there was no encryption) is encrypted now
    for (const e of data.entries) for (const k of ['password', 'note']) {
      const v = e[k]; if (!v || v.startsWith('dpapi:')) continue;
      const sealed = this.enc(v.startsWith('b64:') ? Buffer.from(v.slice(4), 'base64').toString('utf8') : v);
      if (sealed) { e[k] = sealed; this.save(); }
    }
  }
  get encrypted() { try { return this.ss.isEncryptionAvailable(); } catch (e) { return false; } }
  // only ever stored encrypted (Windows DPAPI); without encryption nothing is saved
  enc(s) { try { return 'dpapi:' + this.ss.encryptString(s).toString('base64'); } catch (e) { return null; } }
  dec(s) { try { return this.ss.decryptString(Buffer.from(s.slice(6), 'base64')); } catch (e) { return ''; } }   // ('': not of this Windows account)
  save() { this.disk.save(); }

  find(origin, username) { return this.data.entries.find(e => e.origin === origin && e.username === username); }
  upsert(url, username, password, note) {
    const origin = originOf(url), sealed = origin && password ? this.enc(password) : null; if (!sealed) return null;
    let e = this.find(origin, username);
    if (e) { e.password = sealed; e.updated = Date.now(); }
    else this.data.entries.push(e = { id: crypto.randomUUID(), origin, username, password: sealed, created: Date.now(), used: 0, note: note ? this.enc(note) : '' });
    this.save();
    return e;
  }
  remove(id) { const n = this.data.entries.length; this.data.entries = this.data.entries.filter(e => e.id !== id); this.save(); return n !== this.data.entries.length; }
  get(id) { return this.data.entries.find(e => e.id === id) || null; }
  reveal(id) { const e = this.get(id); return e ? this.dec(e.password) : ''; }

  /* accounts for a page: same origin first, then the same site (e.g. accounts.example.com on example.com) */
  forOrigin(origin) {
    const host = hostOf(origin), s = site(host);
    const exact = [], related = [];
    for (const e of this.data.entries) {
      if (e.origin === origin) exact.push(e);
      else if (origin.startsWith('https:') && e.origin.startsWith('https:') && site(hostOf(e.origin)) === s) related.push(e);
    }
    const sort = a => a.sort((x, y) => (y.used || 0) - (x.used || 0));
    return [...sort(exact), ...sort(related)];
  }
  touch(id) { const e = this.get(id); if (e) { e.used = Date.now(); this.save(); } }

  /* Chrome / Edge / Firefox export: name,url,username,password,note (column order may differ).
     The file does not say which password is the newer one: an account that is here with another one is only counted
     (`other`), or gets the one in the file with `replace` */
  importCSV(text, replace) {
    const res = { added: 0, updated: 0, skipped: 0, other: 0 }, rows = parseCSV(text);
    if (!rows.length) return res;
    const head = rows[0].map(h => h.trim().toLowerCase());
    const col = n => head.findIndex(h => n.includes(h));
    const iu = col(['url', 'website', 'origin', 'login_uri']), iun = col(['username', 'login', 'user', 'login_username']),
      ip = col(['password', 'login_password']), inote = col(['note', 'notes']);
    if (iu < 0 || ip < 0) throw new Error('not a passwords CSV');
    const done = new Set(), other = new Set();   // (an account can be in the file more than once: the last one counts)
    for (const r of rows.slice(1)) {
      const url = (r[iu] || '').trim(), pw = r[ip] || '', un = iun >= 0 ? (r[iun] || '') : '';
      const had = this.find(originOf(url), un), old = had && this.dec(had.password);
      if (old && old === pw) continue;
      if (old && pw && !replace && !done.has(had)) { other.add(had); continue; }
      const e = this.upsert(url, un, pw, r[inote]);
      if (!e) res.skipped++; else if (!done.has(e)) { done.add(e); res[had ? 'updated' : 'added']++; }
    }
    res.other = other.size;
    return res;
  }
  list() {
    return this.data.entries.map(e => ({ id: e.id, origin: e.origin, host: hostOf(e.origin), username: e.username }))
      .sort((a, b) => a.host.localeCompare(b.host) || a.username.localeCompare(b.username));
  }
}

module.exports = { PasswordStore };
