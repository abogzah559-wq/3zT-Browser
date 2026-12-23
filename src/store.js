'use strict';
/*
 * Small JSON files in the profile folder. Saved whole, a moment after the last change, while the browser goes on: written
 * beside the file, then renamed over it, so the file is always one that was written to its end.
 *   later   the file is read while the browser goes on; who needs it before it is there reads it on the spot, so
 *           what is asked for is always the real thing
 *   fix     sees what was read first
 *   wait    how long after a change it is saved: longer for a large file that can be made again
 */
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

/* one file, written whole. text: what belongs in it now
     save    soon                 flush      now; settles when it is on the disk
     end     on the spot, for the moment the browser closes: nothing written before it can come after it
   again: how it is tried again when it failed */
class Writer {
  constructor(file, text, { wait = 800, sure = true, again } = {}) { Object.assign(this, { file, text, wait, sure, again: again || (() => this.flush()), timer: null, changed: false, writing: null, turn: 0 }); }
  save() { this.changed = true; if (!this.timer) this.timer = setTimeout(() => this.flush(), this.wait); }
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
    try {
      if (this.writing) try { fs.rmSync(this.file + '.tmp', { force: true }); } catch (e) {}
      fs.writeFileSync(this.file + '.end', this.text()); fs.renameSync(this.file + '.end', this.file);
    } catch (e) { this.failed(e); }
  }
}

function makeStore(name, def, { later, fix, wait } = {}) {
  const file = path.join(app.getPath('userData'), name);
  let data;
  const take = text => {
    let d = null; try { d = JSON.parse(text); } catch (e) {}
    if (Array.isArray(def)) data = Array.isArray(d) ? d : [];
    else data = Object.assign(structuredClone(def), d && typeof d === 'object' ? d : {});
    if (fix) data = fix(data);
  };
  const read = () => { let text = ''; try { text = fs.readFileSync(file, 'utf8'); } catch (e) {} take(text); };
  const disk = new Writer(file, () => JSON.stringify(data), { wait, sure: !wait });
  if (!later) read();
  return {
    get data() { if (data === undefined) read(); return data; },
    set data(v) { data = v; disk.save(); },
    get loaded() { return data !== undefined; },
    ready: later && fs.promises.readFile(file, 'utf8').catch(() => '').then(text => { if (data === undefined) take(text); }),
    save: () => disk.save(), flush: () => disk.flush(), end: () => disk.end()
  };
}
/* a file made elsewhere (a list from the internet), into place the same way */
async function put(file, text) {
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await fs.promises.writeFile(file + '.tmp', text); await fs.promises.rename(file + '.tmp', file);
}
module.exports = { makeStore, Writer, put };
