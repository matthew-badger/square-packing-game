// Run from the game folder:  node test/i18n.test.js
'use strict';
// --full sweeps the larger populations (npm run test:full); the default is a quick sample
const FULL = process.argv.includes('--full');
const TABS = FULL ? Infinity : 2;      // tabs checked per tied seed
const POPS = FULL ? [[4, 12], [5, 12], [6, 11], [7, 10], [8, 9], [9, 7]]
  : [[4, 8], [5, 8], [6, 8], [7, 8], [8, 7], [9, 5]];
const fs = require('fs');
const path = require('path');
const I = require('../src/i18n.js');
const F = require('../src/formula.js');
const R = require('../src/reveal.js');

let failures = 0;
function check(name, ok, detail) {
  if (!ok) failures++;
  console.log(`  [${ok ? 'OK ' : 'BAD'}] ${name}${detail ? '  ' + detail : ''}`);
}
function* tuples(n, M) {
  const s = new Array(n).fill(M);
  for (;;) {
    yield s.slice();
    let i = n - 1;
    while (i >= 0 && s[i] === 1) i--;
    if (i < 0) return;
    s[i]--;
    for (let j = i + 1; j < n; j++) s[j] = s[i];
  }
}

console.log('1. Tables');
const en = Object.keys(I.STR.en), langs = Object.keys(I.STR);
for (const l of langs) {
  const keys = Object.keys(I.STR[l]);
  const missing = en.filter(k => !keys.includes(k)), extra = keys.filter(k => !en.includes(k));
  check(`${l}: same keys as English (${keys.length})`, !missing.length && !extra.length,
        `missing ${missing.join(' ')} extra ${extra.join(' ')}`);
  // an entry may be a plain string in one language and a function in another (plurals and
  // agreement differ); what matters is that both render, which section 2 exercises
}

// what a translation must keep: placeholders, tags, and the names of buttons it quotes
{
  // every parameter an entry can get, with values that reach all its branches
  const COUNTS = [1, 2, 3, 4, 5, 9, 11, 21, 22, 150];
  const samples = key => {
    const p = { a: 'a1', b: 'b1', c: 'c1', d: 'd1', f: 'f1', j: 'j1', s: 's1', t: 't1', v: 5, x: 'x1', y: 'y1', L: 9, Ln: 'Ln1', Lm: 'Lm1', fl: 'fl1',
      name: 'name1', list: 'list1', sum: 'sum1', terms: 'terms1', repo: 'repo1', year: 'year1', who: 'who1', fonts: 'fonts1' };
    return COUNTS.map(k => ({ ...p, k, n: k, m: k, h: k }));
  };
  const tags = x => (x.match(/<\/?\w+>/g) || []).sort().join('');
  const uses = v => new Set((v.match(/\{\w+\}/g) || []));
  // names of the parameters an entry shows, for strings and functions alike
  const shows = (l, key) => {
    const v = I.STR[l][key];
    if (typeof v === 'string') return uses(v);
    const seen = new Set();
    for (const p of samples(key)) v(new Proxy(p, { get: (o, k) => { if (typeof k === 'string') seen.add(`{${k}}`); return o[k]; } }));
    return seen;
  };
  // English writes a count where another language may choose between words, and the reverse
  const FREE = new Set(['verdict.setBy']);
  for (const l of langs.filter(l => l !== 'en')) {
    const bad = [];
    for (const key of en) {
      const A = [...shows('en', key)].sort().join(), B = [...shows(l, key)].sort().join();
      if (A !== B && !FREE.has(key)) bad.push(`${key}: ${B || 'none'}, not ${A || 'none'}`);
      const v = I.STR[l][key], e = I.STR.en[key];
      if (typeof v === 'string' && typeof e === 'string' && tags(v) !== tags(e)) bad.push(`${key}: tags`);
      if (typeof v === 'string' && !v && e) bad.push(`${key}: empty`);
    }
    check(`${l}: every entry shows what the English one does, with the same tags`, !bad.length, bad.slice(0, 4).join(' | '));
    const S = I.STR[l], names = x => [...x.matchAll(/<b>(.*?)<\/b>/g)].map(m => m[1]).join('|');
    const quoted = [];
    if (names(S['help.buttons']) !== ['btn.hint', 'btn.showAnswer', 'btn.reset', 'btn.skip'].map(k => S[k]).join('|')) quoted.push('help.buttons');
    if (names(S['help.free']).split('|').sort().join() !== [S['mode.free'], S['adv.title']].sort().join()) quoted.push('help.free');
    if (!S['status.showing'].includes(S['btn.backToYours'])) quoted.push('status.showing');
    if (!S['adv.note'].includes(S['btn.showAnswer'])) quoted.push('adv.note');
    check(`${l}: texts that name a button use its label`, !quoted.length, quoted.join(' '));
  }
  // right to left: outside the left-to-right isolates there may be no sum, equation or L*
  for (const l of langs.filter(l => I.META[l].dir === 'rtl')) {
    I.setLang(l);
    const bad = [];
    for (const key of en) for (const p of samples(key)) {
      const out = I.t(key, p).replace(/\u2066[^\u2066\u2069]*\u2069/g, '').replace(/<\/?\w+>/g, '');
      if (/[=×+]|L\*|sum1|terms1|L[nm]1|fl1|[\u2066\u2069]/.test(out)) { bad.push(key); break; }
    }
    check(`${l}: sums and formulas keep their left-to-right order`, !bad.length, bad.join(' '));
  }
  I.setLang('ru');
  const ru = [1, 2, 5, 21].map(n => I.t('opt.nsq', { n })).join(', ');
  check('ru: three forms after a number', ru === '1 квадрат, 2 квадрата, 5 квадратов, 21 квадрат', ru);
  I.setLang('ar');
  const ar = [1, 2, 3].map(h => I.t('status.usedHints', { h }));
  check('ar: one, two and a few differ', new Set(ar.map(x => x.replace(/\d/g, ''))).size === 3);
  I.setLang('en');
}

// every key the sources use exists
const used = new Set();
const src = ['page.html', 'reveal.js', 'board.js'].map(f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')).join('\n');
for (const m of src.matchAll(/\bT\(\s*'([\w.]+[\w])'/g)) used.add(m[1]);
for (const m of src.matchAll(/data-i18n(?:-html|-aria|-title)?="([\w.]+)"/g)) used.add(m[1]);
const unknown = [...used].filter(k => !I.has(k));
check(`all ${used.size} keys passed to T() or data-i18n exist`, !unknown.length, unknown.join(' '));
// keys chosen inside an expression, e.g. T(cond ? 'a' : 'b'), appear as quoted literals
for (const m of src.matchAll(/'([a-zA-Z]+\.[\w.]+)'/g)) if (I.has(m[1])) used.add(m[1]);
// keys built at run time
const dynamic = ['corner.ll', 'corner.lr', 'corner.ul', 'corner.ur', 'strat.pair', 'strat.windowpane', 'strat.shelf',
                 'strat.column', 'strat.top', 'strat.center', 'strat.right', 'kb.noRoom', 'kb.blocked'];
check('keys built at run time exist', dynamic.every(k => I.has(k)));
const unused = en.filter(k => !used.has(k) && !dynamic.includes(k) && !['list.sep', 'list.and', 'lang.draft'].includes(k));
check('no unused keys', !unused.length, unused.join(' '));

console.log('\n2. Every answer and hint renders in every language');
const leftover = /\b(?:verdict|hint|corner|strat|atlas|ladder|status|btn|kb|ans|why)\.[a-zA-Z0-9]+\b|\{[a-zA-Z]+\}|undefined|NaN/;
{
  const tally = Object.fromEntries(langs.map(l => [l, { count: 0, bad: 0, first: '' }]));
  for (const [n, M] of POPS) for (const s of tuples(n, M)) {
    const a = F.analyze(s);
    for (let k = 0; k < Math.min(a.reveal.length, TABS); k++) for (const l of langs) {
      I.setLang(l);
      const t = tally[l], ans = R.answer(a, k), h = R.hints(a, k);
      t.count++;
      const text = [ans.title.name, ans.formulaHTML, ans.verdictHTML, ans.defsHTML,
                    ...ans.ledger.map(r => (r.html || '') + (r.name || '')), ...h.steps.map(x => x.html),
                    R.why(a, ans.positions).html].join(' | ');
      if (leftover.test(text)) { t.bad++; t.first ||= `(${s})#${k}: ${text.match(leftover)[0]}`; }
    }
  }
  for (const l of langs) check(`${l}: ${tally[l].count.toLocaleString()} answers and hint ladders, no missing keys or placeholders`, !tally[l].bad, tally[l].first);
}

console.log('\n3. Samples in Spanish');
I.setLang('es');
for (const s of [[19, 16, 13, 12, 10, 9, 8], [9, 9, 9, 8, 8, 8, 8, 8], [20, 19, 13, 13, 12, 10, 9, 8]]) {
  const a = F.analyze(s), ans = R.answer(a, 0), h = R.hints(a, 0);
  console.log(`   (${s.join(',')}) ${ans.title.name}`);
  console.log(`     ${ans.verdictHTML}`);
  h.steps.forEach((x, k) => console.log(`     ${k + 1}. ${x.html}`));
}
console.log(`   ${I.t('status.usedHints', { h: 1 })} | ${I.t('status.usedHints', { h: 3 })} | ` +
            `${I.t('levels.solved', { k: 1, n: 29 })} | ${I.t('status.toGo', { k: 1 })}`);
I.setLang('en');
check('pick: saved choice, else browser, else English',
      I.pick('es', 'en-US') === 'es' && I.pick(null, 'es-MX') === 'es' && I.pick(null, 'sv-SE') === 'en' && I.pick(null, 'ar-EG') === 'ar' && I.pick(null, 'id') === 'id' && I.pick(null, 'ja-JP') === 'ja' && I.pick(null, 'zh-CN') === 'zh' && I.pick(null, 'pt-BR') === 'pt' && I.pick('xx', undefined) === 'en');

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
