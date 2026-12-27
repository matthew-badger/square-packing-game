// Run from the game folder:  node test/nine.test.js   (--full: larger sweeps)
// The nine-square formula in the game against its source and against exhaustive search.
'use strict';
const FULL = process.argv.includes('--full');
const fs = require('fs');
const path = require('path');
const F = require('../src/formula.js');
const LV = require('../src/levels.js');

let failures = 0;
function check(name, ok, detail) {
  if (!ok) failures++;
  console.log(`  [${ok ? 'OK ' : 'BAD'}] ${name}${detail ? '  ' + detail : ''}`);
}
let seed = 20261227;
const rnd = k => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return Math.floor(seed / 0x80000000 * k); };
const random = M => Array.from({ length: 9 }, () => 1 + rnd(M)).sort((a, b) => b - a);

console.log('1. Against the catalogue (tools/L9.json)');
const cat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'L9.json'), 'utf8')).strategies;
check('150 strategies with the catalogue\'s names and terms', F.STRATEGIES[9].length === 150 &&
  F.STRATEGIES[9].every((st, k) => st.id === cat[k].name && JSON.stringify(st.terms) === JSON.stringify(cat[k].terms)));
{
  // the orders say which squares lie left of and below which; the corners must obey them
  let bad = 0;
  cat.forEach(x => {
    const s = x.witness, P = F.place(x.name, s, F.Lstar(s));
    for (const [i, j] of x.orders.H) if (P[i][0] + s[i] > P[j][0]) bad++;
    for (const [i, j] of x.orders.V) if (P[i][1] + s[i] > P[j][1]) bad++;
  });
  check('every placement obeys its strategy\'s left-right and below-above orders', bad === 0, `${bad}`);
}

console.log('2. Placements');
{
  const N = FULL ? 40000 : 4000;
  let bad = 0, count = 0, below = 0, first = null;
  for (let t = 0; t < N; t++) {
    const s = random([4, 9, 30, 999][t % 4]), floor = F.Lstar(s.slice(0, 8));
    if (F.Lstar(s) < floor) below++;
    for (const st of F.STRATEGIES[9]) {
      count++;
      const L = Math.max(floor, F.strategyValue(s, st.terms));
      if (!F.isPacking(s, F.place(st.id, s, L), L)) { bad++; first ||= `${st.id} at ${s}`; }
    }
  }
  check(`all ${count.toLocaleString()} packings are valid (150 strategies, ${N.toLocaleString()} random puzzles)`, !bad, first || '');
  check('nine squares never need less room than the first eight', below === 0);
}

/*
 * Exhaustive search, independent of the formula.  Nine squares fit in a frame of side L exactly
 * when there are two orderings A, B of the squares with every chain at most L long, where i is
 * left of j if it comes first in both, and below j if it comes first in A only (the lemma in
 * the note on the minimality of the 150 strategies).
 */
function fits(s, L) {
  const n = s.length, A = [], B = [], pos = [], h = [], v = [];
  const ok = () => {
    B.forEach((x, i) => { pos[x] = i; });
    for (let i = 0; i < A.length; i++) {
      const a = A[i];
      let mh = 0, mv = 0;
      for (let j = 0; j < i; j++) {
        const b = A[j];
        if (pos[b] < pos[a]) { if (h[b] > mh) mh = h[b]; } else if (v[b] > mv) mv = v[b];
      }
      h[a] = mh + s[a]; v[a] = mv + s[a];
      if (h[a] > L || v[a] > L) return false;
    }
    return true;
  };
  const put = t => {
    if (t === n) return true;
    for (let a = 0; a <= t; a++) for (let b = 0; b <= t; b++) {
      if (t === 1 && !(a === 1 && b === 1)) continue;        // by symmetry
      A.splice(a, 0, t); B.splice(b, 0, t);
      if (ok() && put(t + 1)) return true;
      A.splice(a, 1); B.splice(b, 1);
    }
    return false;
  };
  return put(0);
}

console.log('3. Against exhaustive search: the frame works and the next smaller whole number does not');
{
  const levels = LV.LEVELS.filter(l => l.n === 9);
  const some = FULL ? levels : levels.filter((_, i) => i % 10 === 0);
  let bad = some.filter(l => !fits(l.s, l.L) || fits(l.s, l.L - 1)).map(l => l.level);
  check(`${some.length} of the 150 level puzzles`, !bad.length, bad.join(' '));
  const N = FULL ? 1000 : 60;
  bad = [];
  for (let t = 0; t < N; t++) {
    const s = random([6, 12, 25, 60][t % 4]), L = F.Lstar(s);
    if (!fits(s, L) || fits(s, L - 1)) bad.push(s.join(' '));
  }
  check(`${N} random puzzles`, !bad.length, bad.slice(0, 3).join(' | '));
}

console.log(failures ? `\n${failures} FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
