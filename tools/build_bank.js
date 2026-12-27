// node tools/build_bank.js  ->  src/bank.js
//
// The seed bank.  For every n = 4..8 it scans all primitive sorted tuples with
// s_0 in WINDOW (ties allowed) and files each tuple under the keys it can be served for:
//   u:<id>  unique   -- strategy <id> is the only winner, strictly above L*_{n-1}
//   t:<id>  tied     -- <id> is one of two winners, strictly above L*_{n-1}
//   m:<id>  many     -- <id> is one of three or four winners, strictly above L*_{n-1}
//   (t: and m: only from n = 8 on: smaller puzzles always have one winner)
//   f:<id>  free     -- L*_n = L*_{n-1}; <id> is the strategy binding at the smallest level
//                       m with L*_m = L*_n (pair, shelf, column, top, center or right)
// For each key it keeps up to K tuples with distinct sides and K with a repeated side,
// at most one per value of s_0, best first:
//   unique         larger relative depth min(up, down) / L*, where down = L* - L*_{n-1} and
//                  up = (smallest strategy value above L*) - L*
//   tied, many     larger relative depth
//   free           fewer strategies that fit, then a larger margin L* - L*_{m-1} at the
//                  binding level
// One s_0 window for every strategy keeps the size of the numbers from giving away which
// strategy a seed tests.
//
// n = 9 is too large to scan (its strategies need sides up to about 60), so there the tuples
// come from random walks: for every strategy and every s_0 in WINDOW9, a walk starts from the
// strategy's witness scaled to that s_0 and moves a few sides by one or two units at a time,
// keeping the strategy the only winner and never losing more than a little depth.  Every tuple
// met on the way is filed under its keys as above, and K9 are kept instead of K.  The keys f:
// also get walks from the 8-square seeds with a ninth square added.  The keys m: are filled
// from tools/tied_pool.json (tools/tied_pool.js) instead.  The random numbers are
// fixed, so a rerun writes the same file.
'use strict';
const fs = require('fs');
const path = require('path');
const F = require('../src/formula.js');

const WINDOW = [12, 30];
const K = 10;
const TIES_FROM = 8;
const WINDOW9 = [32, 64], K9 = 4, STEPS9 = 2500;
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };

const levels = {};   // n -> [{ id, terms }]
for (let n = 5; n <= 9; n++) levels[n] = F.STRATEGIES[n].map(st => ({ id: st.id, terms: st.terms }));
const val = (s, terms) => { let v = 0; for (const t of terms) { let x = 0; for (const i of t) x += s[i]; if (x > v) v = x; } return v; };

// lstar for each prefix length, computed once per tuple
function prefixL(s) {
  const n = s.length, out = new Array(n + 1);
  out[1] = s[0];
  for (let m = 2; m <= n; m++) {
    if (m <= 4) { out[m] = s[0] + s[1]; continue; }
    let mn = Infinity;
    for (const st of levels[m]) { const v = val(s, st.terms); if (v < mn) mn = v; }
    out[m] = Math.max(out[m - 1], mn);
  }
  return out;
}

const pools = {};   // n -> key -> { d: Map(s0 -> cand), r: Map(s0 -> cand) }
function file(n, key, s, score) {
  const P = (pools[n] ||= {});
  const k = (P[key] ||= { d: new Map(), r: new Map() });
  const distinct = s.every((v, i) => i === 0 || v < s[i - 1]);
  const m = distinct ? k.d : k.r;
  const b = m.get(s[0]);
  if (!b || score > b.score) m.set(s[0], { s: s.slice(), score });
}

function consider(s) {
  const n = s.length;
  let g = s[0];
  for (let i = 1; i < n && g > 1; i++) g = gcd(g, s[i]);
  if (g !== 1) return null;
  const Lp = prefixL(s), L = Lp[n], floor = Lp[n - 1];
  if (n >= 5) {
    const vals = levels[n].map(st => val(s, st.terms));
    let mn = Infinity;
    for (const v of vals) if (v < mn) mn = v;
    if (mn > floor) {
      let next = Infinity;
      for (const v of vals) if (v > mn && v < next) next = v;
      const up = next === Infinity ? mn : next - mn;
      const score = Math.min(up, mn - floor) / mn;
      const winners = levels[n].filter((st, i) => vals[i] === mn).map(st => st.id);
      if (winners.length === 1) file(n, 'u:' + winners[0], s, score);
      // more than four is noise, and small puzzles are easy enough with one
      else if (n >= TIES_FROM && winners.length <= 4) for (const id of winners) file(n, (winners.length === 2 ? 't:' : 'm:') + id, s, score);
      return { key: winners.length === 1 ? 'u:' + winners[0] : 't:', score };
    }
  }
  // free: the smallest level with the same value, and its binding strategies
  let m = 2;
  while (m < n && Lp[m] !== L) m++;
  const fit = n >= 5 ? levels[n].filter(st => val(s, st.terms) <= L).length : 1;
  const score = -1000 * fit + (L - Lp[m - 1]) / L;
  if (m <= 4) { file(n, 'f:pair', s, score); return { key: 'f:pair', score }; }
  let key = null;
  for (const st of levels[m]) if (val(s, st.terms) === L) { file(n, 'f:' + st.id, s, score); key ||= 'f:' + st.id; }
  return { key, score };
}

function scan(n, s0) {
  const s = new Array(n).fill(s0);
  for (;;) {
    consider(s);
    let i = n - 1;
    while (i >= 1 && s[i] === 1) i--;
    if (i < 1) return;
    s[i]--;
    for (let j = i + 1; j < n; j++) s[j] = s[i];
  }
}

const t0 = Date.now();
for (let n = 4; n <= 8; n++) {
  for (let s0 = WINDOW[0]; s0 <= WINDOW[1]; s0++) scan(n, s0);
  console.log(`n=${n} scanned  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}

// ---- n = 9: walks
{
  let r = 20261227;
  const rnd = k => {                                   // mulberry32
    r = (r + 0x6D2B79F5) | 0;
    let t = Math.imul(r ^ (r >>> 15), 1 | r);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * k);
  };
  const walk = (start, key, steps, slack) => {
    let s = start, at = consider(s);
    let here = at && at.key === key ? at.score : -Infinity;
    for (let k = 0; k < steps; k++) {
      const q = s.slice();
      for (let c = 1 + rnd(3); c > 0; c--) q[1 + rnd(8)] += [-2, -1, 1, 2][rnd(4)];
      if (q.some(v => v < 1 || v > s[0])) continue;
      q.sort((a, b) => b - a);
      at = consider(q);
      if (at && at.key === key && at.score >= here - slack) { s = q; here = at.score; }
      // until the walk has reached its key, let it drift
      else if (here === -Infinity && k % 50 === 0) s = start;
      else if (here === -Infinity) s = q;
    }
  };
  const scaled = (w, s0) => w.map(v => Math.max(1, Math.round(v * s0 / w[0]))).sort((a, b) => b - a);
  const NINE = require('../src/nine.js');
  for (let s0 = WINDOW9[0]; s0 <= WINDOW9[1]; s0++) {
    NINE.forEach((row, k) => walk(scaled(row[3], s0), 'u:nine' + (k + 1), STEPS9, 0.002));
    for (const key of Object.keys(pools[8])) {
      if (key.startsWith('t:') || key.startsWith('m:')) continue;
      const seeds = [...pools[8][key].d.values()].sort((a, b) => b.score - a.score);
      if (!seeds.length) continue;
      const s8 = scaled(seeds[rnd(Math.min(5, seeds.length))].s, s0), L8 = F.Lstar(s8);
      let t = s8[7];
      while (t > 1 && F.Lstar([...s8, t]) > L8) t--;
      walk([...s8, t], 'f:' + key.slice(2), STEPS9 / 5, 0.01);
    }
  }
  for (const { s } of require('./tied_pool.json')) if (s[0] >= WINDOW9[0] && s[0] <= WINDOW9[1]) consider(s);
  // a strategy that is never the only winner in this window: its witness, whatever the size
  NINE.forEach((row, k) => {
    if (pools[9]['u:nine' + (k + 1)]) return;
    console.log(`  nine${k + 1}: no unique seed in the window, using the witness ${row[3].join(' ')}`);
    consider(row[3]);
  });
  console.log(`n=9 walked   (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}

// pick the K best of each pool, one per s_0
const bank = { window: WINDOW, window9: WINDOW9, K, K9 };
const report = [];
for (let n = 4; n <= 9; n++) {
  const out = {}, K1 = n === 9 ? K9 : K;
  for (const key of Object.keys(pools[n]).sort()) {
    const pick = m => [...m.values()].sort((a, b) => b.score - a.score || a.s[0] - b.s[0]).slice(0, K1).map(c => c.s);
    const d = pick(pools[n][key].d), r = pick(pools[n][key].r);
    out[key] = d.concat(r);
    report.push([n, key, d.length, r.length]);
  }
  bank[n] = out;
}
const kOf = n => (n === 9 ? K9 : K);
const short = report.filter(([n, , d, r]) => d + r < 2 * kOf(n));
console.log(`\n${report.length} keys; ${report.filter(([n, , d]) => d === kOf(n)).length} with ${K} (n = 9: ${K9}) distinct-sided seeds`);
for (const [n, key, d, r] of report) if (d < kOf(n)) console.log(`  n=${n} ${key.padEnd(10)} distinct ${d}, with repeated sides ${r}`);
if (short.length) console.log(`(${short.length} keys hold fewer than ${2 * K} (n = 9: ${2 * K9}) seeds in all)`);

const body = JSON.stringify(bank);
fs.writeFileSync(path.join(__dirname, '..', 'src', 'bank.js'),
  '// Generated by tools/build_bank.js -- the seed bank (see that file for the rules).\n' +
  '(function (root) {\n  const BANK = ' + body + ';\n' +
  "  if (typeof module !== 'undefined' && module.exports) module.exports = BANK; else root.SPBank = BANK;\n" +
  "})(typeof globalThis !== 'undefined' ? globalThis : this);\n");
console.log(`wrote src/bank.js (${(body.length / 1024).toFixed(1)} KB) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
