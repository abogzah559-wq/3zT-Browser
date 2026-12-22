// Results of a test run: one line per check, GitHub annotations and the job summary.
import fs from 'node:fs';

const GH = !!process.env.GITHUB_ACTIONS;
const esc = t => String(t).replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A');
const prop = t => esc(t).replace(/:/g, '%3A').replace(/,/g, '%2C');   // inside a property, ':' and ',' must be escaped too

/* kind: notice, warning or error */
export const annotate = (kind, title, text) => { if (GH) console.log(`::${kind} title=${prop(title)}::${esc(text)}`); else console.log(`${kind}: ${title}: ${text}`); };
export const summary = md => { if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n\n'); };
/* a markdown table on screen, as an annotation and in the job summary */
export function table(title, md) { console.log(md); if (GH) annotate('notice', title, md); summary(`### ${title}\n\n${md}`); }

export const results = [];
export function ok(name, pass, info = '') { results.push({ name, pass: !!pass, info }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${info ? '  - ' + info : ''}`); return !!pass; }
/* returns the exit code */
export function report(title, extra = '') {
  if (!results.length) ok('something was checked', false);
  const failed = results.filter(r => !r.pass), count = `${results.length - failed.length}/${results.length}`;
  const line = r => `${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.info ? ' - ' + String(r.info).slice(0, 160) : ''}`;
  if (GH) {
    // the failures first, on their own (a long list is cut short by GitHub)
    for (const r of failed) annotate('error', `${title} FAIL ${r.name.slice(0, 110)}`, String(r.info || 'failed (no details)').slice(0, 3000));
    annotate(failed.length ? 'error' : 'notice', `${title} ${count}`, results.map(line).join('\n') + (extra ? '\n' + extra : ''));
  }
  summary(`### ${title}: ${count}\n\n${failed.length ? failed.map(r => `- **FAIL** ${r.name}: ${String(r.info).slice(0, 500)}`).join('\n') : 'All passed.'}`);
  console.log(`\n${title}: ${count} passed`);
  return failed.length ? 1 : 0;
}
