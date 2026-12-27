// Run from the game folder:  node test/levels.test.js
// Checks every claim in src/levels.js, including the searches showing that the 5- and
// 6-square puzzles and the psi puzzle are the smallest of their kind.
'use strict';
const fs = require('fs');
const path = require('path');
const F = require('../src/formula.js');
const LV = require('../src/levels.js');
const { differ } = require('../tools/tied_pool.js');

let failures = 0;
function check(name, ok, detail) {
  if (!ok) failures++;
  console.log(`  [${ok ? 'OK ' : 'BAD'}] ${name}${detail ? '  ' + detail : ''}`);
}
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
const L = LV.LEVELS;

console.log('coverage');
const small = ['4:windowpane', '5:shelf', '6:column', ...[7, 8].flatMap(n => F.STRATEGIES[n].map(s => `${n}:${s.id}`))];
const NINES = L.filter(l => l.n === 9);
check('100 levels, numbered in order', L.length === 100 && LV.COUNT === 100 && L.every((l, i) => l.level === i + 1));
check('up to 8 squares: every strategy has one level of its own', L.filter(l => l.n < 9).map(l => `${l.n}:${l.id}`).sort().join() === small.sort().join());
{
  const shown = new Set(NINES.flatMap(l => l.ids));
  check('9 squares: every one of the 150 strategies wins in some level', F.STRATEGIES[9].every(s => shown.has(s.id)), `${shown.size}`);
  check('no two levels have the same winners', new Set(L.map(l => l.id)).size === L.length);
  const k = l => l.ids.length, mean = a => a.reduce((t, l) => t + k(l), 0) / a.length;
  check('9 squares: one to four winners, one in each of the last ten levels, few before', NINES.every(l => k(l) <= 4) &&
    L.slice(-10).every(l => l.n === 9 && k(l) === 1) && NINES.slice(0, -10).filter(l => k(l) === 1).length === 3,
    [1, 2, 3, 4].map(w => `${w}: ${NINES.filter(l => k(l) === w).length}`).join(', '));
  const by = [1, 2, 3, 4, 5].map(st => mean(NINES.filter(l => l.stars === st)));
  check('4, 5, 6, 7 and 8 squares all come before the first level with 9', [4, 5, 6, 7, 8].every(n => L.find(l => l.n === n).level < NINES[0].level), `level ${NINES[0].level}`);
  check('9 squares: no more winners on average from one star to the next', by.every((v, i) => !i || v < by[i - 1] + 0.1), by.map(v => v.toFixed(1)).join(' '));
}
check('get() and byStrategy()', LV.get(1).id === 'windowpane' && LV.byStrategy(7, 'top').id === 'top' &&
  F.STRATEGIES[9].every(s => LV.byStrategy(9, s.id).ids.includes(s.id)) && !LV.get(101) && !LV.get(0));

console.log('puzzles');
for (const l of L) {
  const s = l.s, tag = `level ${l.level} ${l.id}`;
  const sorted = s.length === l.n && s.every((x, i) => Number.isInteger(x) && x > 0 && (i === 0 || x <= s[i - 1]));
  const prim = s.reduce(gcd) === 1;
  const Ls = F.Lstar(s.slice());
  let winner = true, packs;
  if (l.n === 4) {
    packs = F.isPacking(s, F.analyze(s.slice()).reveal[0].positions, Ls);
  } else {
    const a = F.analyze(s.slice());
    winner = a.cls === (l.ids.length === 1 ? 'unique' : 'tied') && a.winners.join('+') === l.id &&
      Ls > F.Lstar(s.slice(0, l.n - 1));
    packs = l.ids.every(id => F.isPacking(s, F.place(id, s, Ls), Ls)) &&
      (l.ids.length === 1 || differ(s.slice(), Ls, l.ids));
  }
  const distinct = new Set(s).size === s.length;
  const sidesOk = l.id === 'psi'
    ? s[0] > s[1] && s[1] > s[2] && s[2] > s[3] && s[3] > s[4] && s[4] === s[5] && s[5] === s[6] && s[6] === s[7]
    : l.ids.length > 1 ? new Set(s).size >= s.length - 1 : distinct || l.n === 9;
  check(`${tag}: ${s.join(' ')}, frame ${l.L}`,
    sorted && prim && Ls === l.L && winner && packs && sidesOk,
    [!sorted && 'not sorted', !prim && 'not primitive', Ls !== l.L && `L* is ${Ls}`,
     !winner && 'other winners, or not above the floor', !packs && 'packing invalid, or two the same',
     !sidesOk && 'side pattern'].filter(Boolean).join(', '));
}

console.log('puzzle sources');
// 5 and 6 squares: no all-different puzzle with a smaller largest side (or the same largest
// side and a smaller frame) makes the strategy the only winner above the floor.
function* desc(n, max) {
  const a = [];
  function* r(top, k) { if (!k) { yield a.slice(); return; } for (let v = top; v >= 1; v--) { a.push(v); yield* r(v - 1, k - 1); a.pop(); } }
  yield* r(max, n);
}
for (const n of [5, 6]) {
  const lv = L.find(l => l.n === n);
  let better = null;
  for (const s of desc(n, lv.s[0])) {
    const a = F.analyze(s);
    if (a.cls !== 'unique' || a.L <= F.Lstar(s.slice(0, n - 1))) continue;
    if (s[0] < lv.s[0] || a.L < lv.L) { better = s; break; }
  }
  check(`${n} squares: ${lv.s.join(' ')} is the smallest all-different puzzle`, !better, better ? `found ${better.join(' ')}` : '');
}
{
  const lv = LV.byStrategy(8, 'psi');
  let first = null;
  for (let s0 = 5; s0 <= lv.s[0] && !first; s0++)
    for (let s1 = s0 - 1; s1 >= 2 && !first; s1--) for (let s2 = s1 - 1; s2 >= 2 && !first; s2--)
      for (let s3 = s2 - 1; s3 >= 2 && !first; s3--) for (let t = s3 - 1; t >= 1; t--) {
        const s = [s0, s1, s2, s3, t, t, t, t];
        if (s1 + 4 * t <= F.Lstar(s.slice(0, 7))) continue;
        const a = F.analyze(s);
        if (a.cls === 'unique' && a.winners.length === 1 && a.winners[0] === 'psi') { first = s; break; }
      }
  check('psi: no puzzle with four equal smallest sides and a smaller largest side',
    first && first.join() === lv.s.join(), first ? `first found ${first.join(' ')}` : 'none found');
}

const read = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', f), 'utf8'));

console.log('difficulty');
{
  const measured = read('difficulty.json');
  check('every level was measured, with at least 10,000 solves', L.every(l => measured[l.id] && measured[l.id].wins >= 10000));
  check('and with the sides it has now', L.every(l => measured[l.id].s === l.s.join(' ')));
  check('src/ratings.js holds the measured efforts', L.every(l => l.effort === +(measured[l.id].moves / measured[l.id].wins).toFixed(1)));
  check('the levels run from the least effort to the most', L.every((l, i) => i === 0 || l.effort >= L[i - 1].effort));
  check('ratings never go down and run from 1.0 to 5.9', L.every((l, i) => i === 0 || l.rating >= L[i - 1].rating) &&
    L[0].rating === 1 && L[L.length - 1].rating === 5.9);
  check('no jump: each level takes at most 2.5 times the effort of the one before, after the first five', L.every((l, i) => i < 5 || l.effort < 2.5 * L[i - 1].effort));
  check('stars are the whole part of the rating, and begin at the steps', L.every(l => l.stars === Math.floor(l.rating) &&
    l.effort >= LV.STEPS[l.stars - 1] && l.effort < LV.STEPS[l.stars]));
  const per = [1, 2, 3, 4, 5].map(k => L.filter(l => l.stars === k).length);
  check('every star has 20 levels', per.every(k => k === 20), per.join(' '));
  // the simulation itself, on puzzles easy enough to replay in a moment
  const { simulate } = require('../tools/difficulty.js');
  const ids = ['windowpane', 'shelf', 'column', 'top', 'center', 'right'];
  const off = ids.filter((id, k) => { const l = L.find(x => x.id === id), r = simulate(l.s, l.L, 77 + k, 2000); return Math.abs(r.moves / r.wins / l.effort - 1) > 0.12; });
  check('a fresh simulation agrees with the saved efforts (4 to 7 squares)', !off.length, off.join(' '));
}

console.log('reduction');
const REDUCE = { shelf: 'windowpane', column: 'shelf', center: 'column', right: 'column',
  beta: 'center', theta: 'center', pi: 'center', rho: 'center', chi: 'center',
  omicron: 'top', phi: 'top', nu: 'right', tau: 'right', psi: 'right' };
{
  const cat = new Map(read('L9.json').strategies.map(x => [x.name, x]));
  const { reducesTo } = require('../tools/build_nine.js');
  const NEW = NINES.filter(l => l.ids.length === 1);
  check('up to 8 squares: reduces-to matches the paper\'s list', L.filter(l => l.n < 9).every(l => (REDUCE[l.id] || null) === l.reducesTo));
  check('8 squares: the computed reduction gives the paper\'s list',
    F.STRATEGIES[8].every(st => reducesTo(st.terms, 8) === (REDUCE[st.id] || null)));
  check('9 squares, one winner: reduces-to is the computed reduction', NEW.every(l => reducesTo(cat.get(l.id).terms, 9) === l.reducesTo),
    `${NEW.filter(l => l.reducesTo).length} reduce, ${NEW.filter(l => !l.reducesTo).length} do not`);
  check('9 squares, one winner: every puzzle is the catalogue\'s witness', NEW.every(l => l.s.join() === cat.get(l.id).witness.join()));
  check('a level links back exactly when the strategy it reduces to comes earlier', L.every(l => {
    const from = l.reducesTo ? L.find(x => x.ids.includes(l.reducesTo)).level : null;
    return l.buildsOn === (from && from < l.level ? from : null);
  }), `${L.filter(l => l.buildsOn).length} links`);
}

console.log(failures ? `\n${failures} FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
