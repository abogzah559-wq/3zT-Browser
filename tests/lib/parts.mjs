// Which end-to-end parts a push needs, from the files it changed (one per line on stdin).
// Prints groups=<JSON list> for the workflow; each group is one job. Unknown files run everything.
//   git diff --name-only A B | node tests/lib/parts.mjs
import fs from 'node:fs';

const GROUPS = ['smoke,downloads', 'media,passkeys', 'features', 'social,store'];
const RULES = [   // the first match counts
  [/^(README|CHANGELOG|SECURITY|THIRD_PARTY_NOTICES|LICENSE)|^installer\/|^docs\//, []],
  [/^src\/media\//, ['media,passkeys', 'smoke,downloads']],
  [/^src\/(downloads|aria2)\.js$/, ['smoke,downloads', 'media,passkeys']],
  [/^src\/(inject\/social|sociallayout)|^tests\/social\.mjs$/, ['social,store']],
  [/^src\/(songid\.js|ui\/songid)|^tests\/(songid|ytrules)\.mjs$|^src\/ytrules\.js$/, ['features']]
];
const files = fs.readFileSync(0, 'utf8').split(/\r?\n/).filter(Boolean);
const need = new Set(files.length ? files.flatMap(f => (RULES.find(([re]) => re.test(f)) || [0, GROUPS])[1]) : GROUPS);
console.log('groups=' + JSON.stringify(GROUPS.filter(g => need.has(g))));
