'use strict';
/*
 * Small JSON files in the profile folder. Saved whole, a moment after the last change, while the browser goes on: written
 * beside the file, then renamed over it, so the file is always one that was written to its end.
 *   later   the file is read while the browser goes on; who needs it before it is there reads it on the spot, so
 *           what is asked for is always the real thing
 *   fix     sees what was read first
 *   wait    how long after a change it is saved: longer for a large file that can be made again
 * What was there is never written over because it could not be read (`lost` says so):
 *   'held'  another program did not let go of it: this run has what is new here, and leaves the file alone
 *   'bad'   it is not whole any more: it is kept beside the new one, as <name>.bad
 */
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

/* what a file says; null: there is none. One that another program holds for a moment is asked for again, for a second */
async function read(file) {
  for (let i = 0; ; i++) try { return await fs.promises.readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; if (i === 5) throw e; await new Promise(r => setTimeout(r, 200)); }
}
const stop = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function readNow(file) {
  for (let i = 0; ; i++) try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; if (i === 5) throw e; stop(200); }
}

/* one file, written whole. text: what belongs in it now
     save    soon                 flush      now; settles when it is on the disk
     end     on the spot, for the moment the browser closes: nothing written before it can come after it
   again: how it is tried again when it failed      blind: it is not to be written */
class Writer {
  constructor(file, text, { wait = 800, sure = true, again } = {}) { Object.assign(this, { file, text, wait, sure, again: again || (() => this.flush()), timer: null, blind: false, changed: false, writing: null, turn: 0 }); }
  save() { if (this.blind) return; this.changed = true; if (!this.timer) this.timer = setTimeout(() => this.flush(), this.wait); }
  flush() {
    clearTimeout(this.timer); this.timer = null;
    if (this.writing) return this.writing.then(() => this.flush());   // (one at a time)
    if (!this.changed) return Promise.resolve();
    this.changed = false;
    return (this.writing = this.write(++this.turn).finally(() => { this.writing = null; }));
  }
  async write(turn) {
    try {
      await fs.promises.writeFile(this.file + '.tmp', this.text(), { flush: this.sure });
      if (turn === this.turn) await fs.promises.rename(this.file + '.tmp', this.file);
    } catch (e) { if (turn === this.turn) this.failed(e); }
  }
  failed(e) {
    console.error('save failed', path.basename(this.file), e.message);
    this.changed = true; if (!this.timer) this.timer = setTimeout(this.again, 5000);   // held for a moment by another program: again, and at the latest when the browser closes
  }
  end() {
    clearTimeout(this.timer); this.timer = null;
    if (!this.changed && !this.writing) return;
    this.turn++; this.changed = false;
    if (this.writing) try { fs.rmSync(this.file + '.tmp', { force: true }); } catch (e) {}
    // (there is no later: what is held is tried again on the spot)
    for (let i = 0; ; i++) try { fs.writeFileSync(this.file + '.end', this.text(), { flush: this.sure }); return fs.renameSync(this.file + '.end', this.file); } catch (e) { if (i === 3) return this.failed(e); stop(100); }
  }
}

function makeStore(name, def, { later, fix, wait } = {}) {
  const file = path.join(app.getPath('userData'), name), disk = new Writer(file, () => JSON.stringify(data), { wait, sure: !wait });
  let data, lost = '';
  const held = e => { console.error('could not read', name, e.message); lost = 'held'; disk.blind = true; return null; };
  const take = text => {
    let d = null; try { d = JSON.parse(text); } catch (e) {}
    if (!d || typeof d !== 'object' || Array.isArray(d) !== Array.isArray(def)) d = null;
    if (!d && text !== null) try {
      let to = file + '.bad'; for (let n = 2; fs.existsSync(to); n++) to = file + '.bad' + n;
      fs.renameSync(file, to); lost = 'bad'; console.error('not whole any more:', name);
    } catch (e) { held(e); }
    data = Array.isArray(def) ? d || [] : Object.assign(structuredClone(def), d);
    if (fix) data = fix(data);
  };
  const now = () => { let text; try { text = readNow(file); } catch (e) { text = held(e); } take(text); };
  if (!later) now();
  return {
    get data() { if (data === undefined) now(); return data; },
    set data(v) { data = v; disk.save(); },
    get loaded() { return data !== undefined; },
    get lost() { return lost; },
    ready: later && read(file).then(text => { if (data === undefined) take(text); }, e => { if (data === undefined) take(held(e)); }),
    save: () => disk.save(), flush: () => disk.flush(), end: () => disk.end()
  };
}
/* a file made elsewhere (a list from the internet), into place the same way */
async function put(file, text) {
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await fs.promises.writeFile(file + '.tmp', text); await fs.promises.rename(file + '.tmp', file);
}
module.exports = { makeStore, Writer, put, read };
