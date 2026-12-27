// node tools/difficulty.js  ->  tools/difficulty.json
//
// How hard is a puzzle?  Measured by a simulated player who does not plan ahead:
//   - picks up the largest square left half of the time, the next largest a quarter of the
//     time, and so on (weights 1/2, 1/4, 1/8, ...);
//   - puts it in the frame at random among the snug places: those where the square touches a
//     wall or another square on its left or right, and also above or below;
//   - gives up when the square in hand fits nowhere, and starts over.
// tries = attempts per success, so log2(tries) grows by one when a puzzle is twice as hard.
// The puzzles are the levels with 4 to 8 squares (src/levels.js) and the witnesses of the 150
// nine-square strategies (tools/L9.json).  Each puzzle runs until WINS successes or MAX_PLAYS
// attempts, with its own fixed random seed, so a rerun gives the same numbers on any machine.
// src/levels.js turns tries into stars; tools/build_nine.js copies the numbers it needs.
'use strict';
const { Worker, isMainThread, parentPort } = require('worker_threads');
const fs = require('fs');
const os = require('os');
const path = require('path');

const WINS = 1000, MAX_PLAYS = 6e7;

function mulberry32(a) {
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulate(s, L, seed) {
  const n = s.length, rnd = mulberry32(seed);
  const X = new Int32Array(n), Y = new Int32Array(n), S = new Int32Array(n), left = new Int32Array(n);
  const xs = new Int32Array(2 * n + 2), ys = new Int32Array(2 * n + 2);
  const px = new Int32Array(4 * (n + 1) * (n + 1)), py = new Int32Array(px.length);
  let plays = 0, wins = 0;
  while (wins < WINS && plays < MAX_PLAYS) {
    plays++;
    for (let i = 0; i < n; i++) left[i] = s[i];
    let k = 0;                                   // squares placed so far
    for (; k < n; k++) {
      let c = 0;
      while (c < n - k - 1 && rnd() < 0.5) c++;
      const a = left[c];
      let nx = 0, ny = 0;
      const addX = v => { if (v < 0 || v + a > L) return; for (let i = 0; i < nx; i++) if (xs[i] === v) return; xs[nx++] = v; };
      const addY = v => { if (v < 0 || v + a > L) return; for (let i = 0; i < ny; i++) if (ys[i] === v) return; ys[ny++] = v; };
      addX(0); addX(L - a); addY(0); addY(L - a);
      for (let j = 0; j < k; j++) { addX(X[j] + S[j]); addX(X[j] - a); addY(Y[j] + S[j]); addY(Y[j] - a); }
      let m = 0;
      for (let p = 0; p < nx; p++) for (let q = 0; q < ny; q++) {
        const x = xs[p], y = ys[q];
        let tx = x === 0 || x + a === L, ty = y === 0 || y + a === L, ok = true;
        for (let j = 0; j < k; j++) {
          const ox = x < X[j] + S[j] && X[j] < x + a, oy = y < Y[j] + S[j] && Y[j] < y + a;
          if (ox && oy) { ok = false; break; }
          if (oy && (x === X[j] + S[j] || x + a === X[j])) tx = true;
          if (ox && (y === Y[j] + S[j] || y + a === Y[j])) ty = true;
        }
        if (ok && tx && ty) { px[m] = x; py[m++] = y; }
      }
      if (!m) break;
      const r = Math.floor(rnd() * m);
      X[k] = px[r]; Y[k] = py[r]; S[k] = a;
      for (let i = c; i < n - k - 1; i++) left[i] = left[i + 1];
    }
    if (k === n) wins++;
  }
  return { plays, wins };
}

module.exports = { simulate };

if (!isMainThread) {
  parentPort.on('message', j => parentPort.postMessage({ id: j.id, r: simulate(j.s, j.L, j.seed) }));
} else if (require.main === module) {
  const F = require('../src/formula.js');
  const jobs = [];
  for (const l of require('../src/levels.js').LEVELS) if (l.n <= 8) jobs.push({ id: l.id, s: [...l.s], L: l.L });
  const sum = (s, t) => t.reduce((v, i) => v + s[i], 0);
  for (const x of JSON.parse(fs.readFileSync(path.join(__dirname, 'L9.json'), 'utf8')).strategies)
    jobs.push({ id: x.name, s: x.witness, L: Math.max(F.Lstar(x.witness.slice(0, 8)), ...x.terms.map(t => sum(x.witness, t))) });
  jobs.forEach((j, k) => { j.seed = 20261227 + 1000 * k; });
  const out = {}, t0 = Date.now();
  let next = 0, done = 0;
  for (let w = 0; w < Math.max(1, os.cpus().length - 4); w++) {
    const W = new Worker(__filename);
    const go = () => { if (next < jobs.length) W.postMessage(jobs[next++]); else W.terminate(); };
    W.on('message', ({ id, r }) => {
      out[id] = r;
      if (++done === jobs.length) {
        const lines = jobs.map(j => `  ${JSON.stringify(j.id)}: ${JSON.stringify(out[j.id])}`);
        fs.writeFileSync(path.join(__dirname, 'difficulty.json'), `{\n${lines.join(',\n')}\n}\n`);
        console.log(`wrote tools/difficulty.json, ${done} puzzles in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      }
      go();
    });
    go();
  }
}
