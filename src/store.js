'use strict';
/*
 * Small JSON files in the profile folder. Saved whole, a moment after the last change: written beside the file,
 * then renamed over it.
 *   later   the file is read while the browser goes on; who needs it before it is there reads it on the spot, so
 *           what is asked for is always the real thing
 *   fix     sees what was read first
 *   wait    how long after a change it is saved: longer for a large file that can be made again
 */
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

module.exports = function makeStore(name, def, { later, fix, wait = 800 } = {}) {
  const file = path.join(app.getPath('userData'), name);
  let data, timer = null;
  const take = text => {
    let d = null; try { d = JSON.parse(text); } catch (e) {}
    if (Array.isArray(def)) data = Array.isArray(d) ? d : [];
    else data = Object.assign(structuredClone(def), d && typeof d === 'object' ? d : {});
    if (fix) data = fix(data);
  };
  const read = () => { let text = ''; try { text = fs.readFileSync(file, 'utf8'); } catch (e) {} take(text); };
  const store = {
    get data() { if (data === undefined) read(); return data; },
    set data(v) { data = v; store.save(); },
    get loaded() { return data !== undefined; },
    ready: later && fs.promises.readFile(file, 'utf8').catch(() => '').then(text => { if (data === undefined) take(text); }),
    save() { if (!timer) timer = setTimeout(store.flush, wait); },
    flush() {
      if (!timer) return;   // nothing changed
      clearTimeout(timer); timer = null;
      try { fs.writeFileSync(file + '.tmp', JSON.stringify(data)); fs.renameSync(file + '.tmp', file); } catch (e) {
        console.error('save failed', name, e.message);
        timer = setTimeout(store.flush, 5000);   // held for a moment by another program: again, and at the latest when the browser closes
      }
    }
  };
  if (!later) read();
  return store;
};
