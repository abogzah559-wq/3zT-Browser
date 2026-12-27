// 3zT's look comes from src/ui/tokens.css alone: no other colour, corner, shadow, size of text or time in any interface.
// The rules are made from that file, so they change with it. Needs stylelint (npm install --no-save stylelint@18.2.0).
//   node tests/style.mjs [folder that holds node_modules/stylelint]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ok, report } from './lib/report.mjs';

const from = createRequire(path.resolve(process.argv[2] || '.', 'x.js')), { default: stylelint } = await import(pathToFileURL(from.resolve('stylelint')));
const TOKENS = 'src/ui/tokens.css', tokens = fs.readFileSync(TOKENS, 'utf8').split('*{box-sizing')[0], names = [...tokens.matchAll(/--([\w-]+):([^;]+);/g)].map(m => [m[1], m[2].trim()]);
const colours = names.filter(([, v]) => /^(#|rgba?\()/.test(v)), kind = re => names.filter(([k]) => re.test(k)).map(([k]) => k), any = list => `var\\(--(${list.join('|')})\\)`;
const R = kind(/^(r\d|round)$/), S = kind(/^s\d$/), T = kind(/^t\d$/), F = kind(/^f\d$/);
ok('sixteen colours at most, four corners, three shadows, three times, four sizes of text', colours.length <= 16 && R.length === 4 && S.length === 3 && T.length === 3 && F.length === 4 && T.every(t => parseFloat(names.find(([k]) => k === t)[1]) <= .32),
  `${colours.length} colours, ${R.length} corners, ${S.length} shadows, ${T.length} times, ${F.length} sizes`);

const corner = `(0|${any(R)})`, move = `(opacity|transform) ${any(T)} var\\(--ease\\)`;
const rules = {
  'color-no-hex': true, 'color-named': 'never', 'function-disallowed-list': ['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color'],
  'declaration-property-value-allowed-list': {
    '/^border(-\\w+)*-radius$/': [`/^${corner}( ${corner})*$/`],
    '/^transition/': [`/^${move}(,\\s*${move})*$/`, 'none!important', 'none'],
    'box-shadow': [`/^${any(S)}$/`, `/^0 0 0 1px var\\(--line\\),${any(S)}$/`],
    'font-size': [`/^${any(F)}$/`, 'inherit', '/^[\\d.]+em$/', '/^calc\\(var\\(--(size|tile,40px)\\) \\* [\\d.]+\\)$/'],
    // (short ones only; what turns while something loads, and the line that runs out under a question, have their own time)
    '/^animation$/': [`/^[\\w-]+ (${any(T)} var\\(--ease\\)|[\\d.]+m?s [\\w-]+( infinite| forwards)( alternate)?)$/`, 'none'],
  },
};
const lint = async (code, where) => (await stylelint.lint({ code, config: { rules, reportNeedlessDisables: true } })).results[0].warnings.map(w => `${where}:${w.line} ${w.text}`);

// what is not part of the look: the moving pictures behind the new tab page, the colours somebody chose, the website's own colour in the strip
const DRAWN = /\bctx\.|addColorStop|S\.theme|const DEF = |--tint/;
const files = ['src/ui', 'src/newtab'].flatMap(d => fs.readdirSync(d).map(f => `${d}/${f}`)), css = [], js = [];
for (const f of files) {
  if (f === TOKENS) continue; const s = /\.(css|html|js)$/.test(f) ? fs.readFileSync(f, 'utf8') : ''; if (!s) continue;
  const at = i => s.slice(0, i).split('\n').length, blank = i => '\n'.repeat(at(i) - 1);
  if (f.endsWith('.css')) css.push([f, s]);
  // a style in a page or made by a script: on the same lines, so a fault names the right one
  else for (const m of s.matchAll(f.endsWith('.html') ? /<style>([\s\S]*?)<\/style>/g : /\.textContent = `(\/\*[\s\S]*?)`/g)) css.push([f, blank(m.index) + m[1]]);
  if (f.endsWith('.js')) s.split('\n').forEach((l, i) => { if (/#[\da-f]{6}\b|#[\da-f]{3}\b(?=['"`;])|\b(rgb|hsl)a?\(/i.test(l) && !DRAWN.test(l)) js.push(`${f}:${i + 1} ${l.trim().slice(0, 90)}`); });
  if (f.endsWith('.html')) for (const m of s.matchAll(/style="([^"]*)"/g)) js.push(`${f}:${at(m.index)} style="${m[1]}"`);
}
const bad = []; for (const [f, s] of css) bad.push(...await lint(s, f));
ok('every style takes its colours, corners, shadows, sizes and times from there', css.length >= 10 && !bad.length, `${css.length} styles, ${bad.length} faults ${bad.slice(0, 12).join(' | ')}`);
// (and what is drawn into websites moves with the same times)
const TIMES = names.filter(([k]) => T.includes(k)).map(([, v]) => parseFloat(v)), slow = ['src/inject/social-view.css', 'src/page/youtube.js', 'src/page/passwords.js'].flatMap(f => [...fs.readFileSync(f, 'utf8').matchAll(/(?:transition|animation):([^;}]*)/g)].flatMap(m => [...m[1].matchAll(/([\d.]+)(m?)s\b/g)].map(t => t[1] / (t[2] ? 1000 : 1)).filter(t => t && !TIMES.includes(t)).map(t => `${f} ${t}s`))); ok('  and inside websites with the same times', TIMES.length === 3 && !slow.length, slow.join());
ok('no colour is hidden in a script or in a page', !js.length, js.slice(0, 12).join(' | '));
// no menu or question of Windows: they are ours (src/menus.js, src/ui/ask.js); choosing a file or a folder stays with Windows.
// The one menu there is, in commands.js, is where Windows looks the shortcuts up; it is never drawn (tests/shortcuts.mjs: "Alt")
const drawn = /buildFromTemplate|showMessageBox|showErrorBox|(?<![.\w])(confirm|alert|prompt)\(/, looked = /(?<!host\.menus)\.popup\(|setApplicationMenu\((?!null)|setMenuBarVisibility\((?!false)|autoHideMenuBar = true|showMessageBox|showErrorBox|(?<![.\w])(confirm|alert|prompt)\(/;
const theirs = fs.readdirSync('src', { recursive: true }).map(f => String(f).replaceAll('\\', '/')).filter(f => f.endsWith('.js') && !f.startsWith('vendor/')).filter(f => (f === 'commands.js' ? looked : drawn).test(fs.readFileSync('src/' + f, 'utf8')));
ok('no menu and no question of Windows is left', !theirs.length, theirs.join());
// the words: one spelling and one name for one thing, "…" and not three dots, no Arabic in the English text
const said = fs.readdirSync('src', { recursive: true }).map(f => 'src/' + String(f).replaceAll('\\', '/')).filter(f => /\.(js|html)$/.test(f) && !f.includes('/vendor/') && !f.endsWith('trword.js')), word = [];
const NOT = [[/جرب(?![\u0600-\u06ff])/, 'جرّب'], [/انستقرام/, 'إنستقرام'], [/كلمة المرور/, 'كلمة السر'], [/اختار "/, 'اختر'], [/البار(?![\u0600-\u06ff])/, 'الشريط'], [/[\u0600-\u06ff]\.\.\./, '…']];
for (const f of said) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => { l = l.replace(/^\s*(\/\/|\/?\*).*$/, '');
  for (const [re, good] of NOT) if (re.test(l)) word.push(`${f}:${i + 1} ${good}`);
  for (const m of l.matchAll(/\b[LT]\((['`])(?:\\.|(?!\1).)*\1, (['"`])((?:\\.|(?!\2).)*)\2\)/g)) if (/[\u0600-\u06ff]|\.\.\./.test(m[3])) word.push(`${f}:${i + 1} ${m[3].slice(0, 60)}`); });
ok('one spelling and one name for one thing, in both languages', said.length > 40 && !word.length, `${said.length} files ${word.slice(0, 12).join(' | ')}`);
// a permission has one name: in the bar's list and in the settings
const part = (f, from, to) => { const s = fs.readFileSync(f, 'utf8'), i = s.indexOf(from); return s.slice(i, s.indexOf(to, i)); }, IN = 'const en = () => lang === \'en\', L = (a, e) => (en() ? e : a);';
const [listed, set] = [`${part('src/ui/toolbar.js', 'const PK = ', 'const pIco')} return Object.keys(PK).map(k => k + ' ' + pTitle(k))`, `${part('src/newtab/settings.js', 'const PNAME', 'const SB')} return Object.keys(PNAME).map(k => k + ' ' + L(...PNAME[k]))`].map(code => ['ar', 'en'].flatMap(l => new Function('lang', IN + code)(l)));
const other = listed.filter(x => !set.includes(x)); ok('a permission has one name, in the list of the bar and in the settings', listed.length > 20 && !other.length, other.join(' | '));
// the checker itself: each of these is a fault
const wrong = ['a{color:#fff}', 'a{color:red}', 'a{background:rgba(0,0,0,.5)}', 'a{border-radius:12px}', 'a{transition:width var(--t1) var(--ease)}', 'a{transition:opacity .5s ease}', 'a{box-shadow:0 0 9px var(--shade)}', 'a{font-size:14px}', 'a{animation:x 2s ease}'];
const seen = []; for (const w of wrong) seen.push((await lint(w, '')).length);
ok('the checker finds what it should', seen.every(n => n === 1), seen.join(' '));
process.exit(report('look'));
