// node tools/tied_pool.js  ->  tools/tied_pool.json      (a few minutes)
//
// Candidate puzzles for the levels in which two, three or four strategies win.  For every
// nine-square strategy, random walks start from its witness (tools/L9.json) scaled to several
// sizes, and change a few sides by one or two units at a time while the strategy stays a winner.
// A puzzle met on the way is kept if
//   - two to four strategies win, strictly above the frame of the eight largest squares;
//   - at most two of its sides are equal, and the sides have no common factor;
//   - the winners' standard packings are really different, not one another's mirror images.
// At most PER puzzles are kept for one set of winners.  Each gets a quick measurement of its
// effort (tools/difficulty.js); tools/pick_levels.js chooses the levels from them.
'use strict';
const { Worker, isMainThread, parentPort } = require('worker_threads');
const fs = require('fs');
const os = require('os');
const path = require('path');
const F = require('../src/formula.js');
const { simulate } = require('./difficulty.js');

const SIZES = [24, 60], WALKS = 400, STEPS = 4000, PER = 3, QUICK = 400;
const N = 9, ST = F.STRATEGIES[N];

function rng(a) {
  return k => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * k);
  };
}
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };

/** The winners of s as indices into ST, or [] if the ninth square is free; and the frame. */
function winners(s) {
  let mn = Infinity, w = [];
  for (let i = 0; i < ST.length; i++) {
    let v = 0;
    for (const t of ST[i].terms) { let x = 0; for (const j of t) x += s[j]; if (x > v) { v = x; if (v > mn) break; } }
    if (v < mn) { mn = v; w = [i]; } else if (v === mn) w.push(i);
  }
  const floor = F._lstar(s, N - 1);
  return { L: Math.max(mn, floor), w: mn > floor ? w : [] };
}

/** A packing's name, the same for its eight rotations and mirror images. */
function shape(s, P, L) {
  let best = null;
  for (let k = 0; k < 8; k++) {
    const t = P.map(([x, y], i) => {
      if (k & 1) x = L - x - s[i];
      if (k & 2) y = L - y - s[i];
      return k & 4 ? `${y},${x}` : `${x},${y}`;
    }).join(' ');
    if (best === null || t < best) best = t;
  }
  return best;
}
const differ = (s, L, ids) => new Set(ids.map(id => shape(s, F.place(id, s, L), L))).size === ids.length;

module.exports = { winners, differ };

function walks(k0) {
  const rnd = rng(20261228 + 7919 * k0), found = new Map();
  const cat = JSON.parse(fs.readFileSync(path.join(__dirname, 'L9.json'), 'utf8')).strategies;
  const base = cat[k0].witness;
  for (let w = 0; w < WALKS; w++) {
    const s0 = SIZES[0] + rnd(SIZES[1] - SIZES[0] + 1);
    let s = base.map(v => Math.max(1, Math.round(v * s0 / base[0]))).sort((a, b) => b - a), on = winners(s).w.includes(k0);
    for (let step = 0; step < STEPS; step++) {
      const q = s.slice();
      for (let c = 1 + rnd(3); c > 0; c--) q[1 + rnd(N - 1)] += [-2, -1, 1, 2][rnd(4)];
      if (q.some(v => v < 1 || v > s0)) continue;
      q.sort((a, b) => b - a);
      const r = winners(q), hit = r.w.includes(k0);
      if (hit) on = true; else if (on) continue;
      s = q;
      if (!hit || r.w.length < 2 || r.w.length > 4) continue;
      if (new Set(q).size < N - 1 || q.reduce(gcd) !== 1) continue;
      const ids = r.w.map(i => ST[i].id), key = ids.join('+'), list = found.get(key) || [];
      if (list.length >= PER || list.some(x => x.s.join() === q.join()) || !differ(q, r.L, ids)) continue;
      found.set(key, list.concat({ s: q, L: r.L, ids }));
    }
  }
  return [...found.values()].flat();
}

if (!isMainThread) {
  parentPort.on('message', j => {
    if (j.walk !== undefined) return parentPort.postMessage({ ...j, out: walks(j.walk) });
    const r = simulate(j.s, j.L, 77 + j.k, QUICK);
    parentPort.postMessage({ k: j.k, effort: Math.round(r.moves / r.wins) });
  });
} else if (require.main === module) {
  const t0 = Date.now(), secs = () => `${((Date.now() - t0) / 1000).toFixed(0)} s`;
  const run = (jobs, each) => new Promise(done => {
    let next = 0, n = 0;
    for (let w = 0; w < Math.max(1, os.cpus().length - 4); w++) {
      const W = new Worker(__filename);
      const go = () => { if (next < jobs.length) W.postMessage(jobs[next++]); else W.terminate(); };
      W.on('message', m => { each(m); go(); if (++n === jobs.length) done(); });
      go();
    }
  });
  (async () => {
    const byStart = [];
    await run(ST.map((_, walk) => ({ walk })), m => { byStart[m.walk] = m.out; });
    const sets = new Map();
    for (const x of byStart.flat()) {
      const key = x.ids.join('+'), list = sets.get(key) || [];
      if (list.length < PER && !list.some(y => y.s.join() === x.s.join())) sets.set(key, list.concat(x));
    }
    const pool = [...sets.values()].flat();
    console.log(`${pool.length} puzzles, ${sets.size} sets of winners  (${secs()})`);
    // every strategy needs a fair choice, but not thousands: keep up to CAP for each
    const CAP = 150, have = {}, rnd = rng(5), order = pool.map((x, i) => [rnd(1 << 30), i]).sort((a, b) => a[0] - b[0]).map(z => pool[z[1]]);
    const kept = order.filter(x => { const low = x.ids.some(id => (have[id] || 0) < CAP); if (low) x.ids.forEach(id => { have[id] = (have[id] || 0) + 1; }); return low; });
    console.log(`${kept.length} kept to measure; strategies seen: ${Object.keys(have).length} of ${ST.length}; fewest ${Math.min(...ST.map(z => have[z.id] || 0))}`);
    await run(kept.map((x, k) => ({ k, s: x.s, L: x.L })), m => { kept[m.k].effort = m.effort; });
    fs.writeFileSync(path.join(__dirname, 'tied_pool.json'), '[\n' + kept.map(x => '  ' + JSON.stringify(x)).join(',\n') + '\n]\n');
    console.log(`wrote tools/tied_pool.json  (${secs()})`);
  })();
}
