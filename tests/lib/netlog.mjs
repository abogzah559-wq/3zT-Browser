// What the engine's own log (--log-net-log=file) says about the requests for one address, once the browser has closed.
import fs from 'node:fs';

export function netSays(file, address) {
  try {
    const { constants, events } = JSON.parse(fs.readFileSync(file, 'utf8')), name = (of, v) => Object.keys(of).find(k => of[k] === v) || v;
    const its = new Set(events.filter(e => JSON.stringify(e.params || '').includes(address)).map(e => e.source.id)); if (!its.size) return 'the engine never got it: it was stopped before that';
    // (and the connections made for it)
    for (let n = 0; n !== its.size;) { n = its.size; for (const e of events) if (its.has(e.source.id) && e.params && e.params.source_dependency) its.add(e.params.source_dependency.id); }
    const own = events.filter(e => its.has(e.source.id)), bad = own.filter(e => e.params && (e.params.net_error || e.params.os_error));
    return bad.map(e => `${name(constants.logEventTypes, e.type)}: ${name(constants.netError, e.params.net_error)}${e.params.os_error ? ', Windows says ' + e.params.os_error : ''}`).join('; ') || `no error; the last: ${own.slice(-3).map(e => name(constants.logEventTypes, e.type)).join(', ')}`;
  } catch (e) { return 'the engine\'s log cannot be read: ' + e.message; }
}
