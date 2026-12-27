// Before a release: every commit since the last version tag is the repository owner's own, author and committer,
// and its message ends with its text (no "Name: value" lines added at the end by a program).
//   node scripts/check-commits.mjs     (needs the history and the tags)
import { execFileSync } from 'node:child_process';

const git = (...a) => execFileSync('git', a, { maxBuffer: 1 << 26 }).toString().trim();
// (from the commit before: a release can start with the tag of its own version)
let last = ''; try { last = git('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*', 'HEAD~1'); } catch (e) {}
const owner = (process.env.GITHUB_REPOSITORY_OWNER || git('remote', 'get-url', 'origin').split(/[/:]/).at(-2)).toLowerCase();
const own = mail => new RegExp(`^(\\d+\\+)?${owner}@users\\.noreply\\.github\\.com$`, 'i').test(mail);
const bad = [];
// one whose last sentence begins with "Also:", which git takes for such a line. It was looked at, and what is pushed is not written anew
const SENTENCE = '93082d3845ec71e55625c896e32def979e79daa9';
const ids = git('rev-list', last ? `${last}..HEAD` : 'HEAD').split('\n').filter(Boolean);
for (const id of ids) {
  const [an, am, cn, cm, trailers] = git('log', '-1', '--format=%an%x00%ae%x00%cn%x00%ce%x00%(trailers:only,unfold)', id).split('\0');
  if (an.toLowerCase() !== owner || !own(am)) bad.push(`${id.slice(0, 9)}: author ${an}`);
  if (cn.toLowerCase() !== owner || !own(cm)) bad.push(`${id.slice(0, 9)}: committer ${cn}`);
  if (trailers.trim() && id !== SENTENCE) bad.push(`${id.slice(0, 9)}: ends with "${trailers.trim().split('\n')[0]}"`);
}
console.log(bad.length ? bad.join('\n') : `${ids.length} commit(s) since ${last || 'the start'}: all by ${owner}`);
process.exit(bad.length ? 1 : 0);
