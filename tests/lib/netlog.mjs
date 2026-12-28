// What the engine's own log (--log-net-log=file) says about the requests for one address, once the browser has closed.
import fs from 'node:fs';

export function netSays(file, address) {
  try {
    // one event to a line, so that a log which was cut off can be read as well
    const t = fs.readFileSync(file, 'utf8'), at = t.indexOf('"events": ['), { constants } = JSON.parse(t.slice(0, at).replace(/,\s*$/, '') + '}');
    const events = t.slice(at).split('\n').map(l => { try { return JSON.parse(l.trim().replace(/\]?,?$/, '')); } catch (e) { return null; } }).filter(e => e && e.source);
    const name = (of, v) => Object.keys(of).find(k => of[k] === v) || v;
    let cut = ''; try { JSON.parse(t); } catch (e) { cut = ' (the log was cut off: there can be more)'; }
    const its = new Set(events.filter(e => JSON.stringify(e.params || '').includes(address)).map(e => e.source.id)); if (!its.size) return cut ? 'nothing about it' + cut : 'the engine never got it: it was stopped before that';
    // (and the connections made for it)
    for (let n = 0; n !== its.size;) { n = its.size; for (const e of events) if (its.has(e.source.id) && e.params && e.params.source_dependency) its.add(e.params.source_dependency.id); }
    const own = events.filter(e => its.has(e.source.id)), bad = own.filter(e => e.params && (e.params.net_error || e.params.os_error));
    return (bad.map(e => `${name(constants.logEventTypes, e.type)}: ${[e.params.net_error && name(constants.netError, e.params.net_error), e.params.os_error && 'the system says ' + e.params.os_error].filter(Boolean).join(', ')}`).join('; ') || `no error; the last: ${own.slice(-3).map(e => name(constants.logEventTypes, e.type)).join(', ')}`) + cut;
  } catch (e) { return 'the engine\'s log cannot be read: ' + e.message; }
}
