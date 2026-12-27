// node tools/pick_levels.js  ->  src/picks.js, the nine-square levels
//
// The game has 100 levels: the 29 puzzles of the strategies for 4 to 8 squares, each with one
// winning strategy, and 71 nine-square puzzles chosen here.  Groups by stars: GROUPS below.
//   - In most nine-square levels two to four strategies win, more of them early on, and in the
//     last ten levels only one.  More winners make a puzzle easier (tools/tied_pool.js), so
//     hard strategies come with company until the end.
//   - No nine-square level comes before one each with 4, 5, 6, 7 and 8 squares (FIRST).
//   - Within a star the efforts climb in even steps, on a logarithmic scale.
//   - Between them the levels show as many of the 150 strategies as possible.
// One-winner puzzles are the catalogue's witnesses (src/nine.js, tools/difficulty.json); the
// others come from tools/tied_pool.json.  The search is simulated annealing with fixed random
// numbers, so a rerun picks the same levels.
'use strict';
const fs = require('fs');
const path = require('path');
const NINE = require('../src/nine.js');
const read = f => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'));

// stars: effort from, to, levels in all, and for the nine-square ones the cost of having
// 1, 2, 3 or 4 winners (null: not allowed)
const GROUPS = [
  { from: 4, to: 300, count: 20, cost: [1, 0.5, 0, 0] },
  { from: 300, to: 700, count: 20, cost: [1, 0.5, 0, 0.5] },
  { from: 700, to: 1700, count: 20, cost: [1, 0.3, 0, 0.2] },
  { from: 1700, to: 5000, count: 20, cost: [null, 0, 0, 1] },
  { from: 5000, to: 11000, count: 20, cost: [null, 0, 2, null] },
];
const FINALE = 10;                     // the last levels, one winner each
const FIRST = 75;                      // effort of the easiest nine-square level; right (7 squares) has 73
const EDGE = 1.1;                      // tied efforts are known to 5%: stay this far from the edges

const solo = read('difficulty.json');
const effort = id => solo[id].moves / solo[id].wins;
const frame = (terms, s) => Math.max(...terms.split(' ').map(t => [...t].reduce((v, i) => v + s[i], 0)));
const ones = NINE.map(([terms, , , s], k) => ({ ids: ['nine' + (k + 1)], s, L: frame(terms, s), effort: effort('nine' + (k + 1)) }));
const small = Object.keys(solo).filter(id => !id.startsWith('nine')).map(effort);
const top = GROUPS[GROUPS.length - 1].to;
const finale = ones.filter(x => x.effort < top).sort((a, b) => b.effort - a.effort).slice(0, FINALE);
const finaleFrom = Math.min(...finale.map(x => x.effort));
const pool = [...ones.filter(x => !finale.includes(x)), ...read('tied_pool.json')];
for (const x of pool) { x.log = Math.log(x.effort); x.key = x.ids.join('+'); x.equal = new Set(x.s).size < 9 ? 0.15 : 0; }

let r = +process.argv[2] || 1;     // another seed can be tried from the command line
const rnd = () => {                    // mulberry32
  r = (r + 0x6D2B79F5) | 0;
  let t = Math.imul(r ^ (r >>> 15), 1 | r);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const groups = GROUPS.map((g, i) => {
  const last = i === GROUPS.length - 1, to = last ? finaleFrom : g.to;
  const fixed = small.filter(e => e >= g.from && e < to);
  const count = g.count - fixed.length - (last ? FINALE : 0);
  const from = pool.filter(x => g.cost[x.ids.length - 1] !== null &&
    (x.ids.length === 1 ? x.effort >= Math.max(g.from, FIRST) && x.effort < to : x.effort >= Math.max(g.from, FIRST) * EDGE && x.effort < to / EDGE));
  return { ...g, to, fixed, logs: fixed.map(Math.log), count, from };
});

// strategies never shown, or shown again and again, and sets of winners that come twice
const used = new Map(NINE.map((_, k) => ['nine' + (k + 1), 0])), sets = new Map();
const again = u => (u ? 0.15 * (u - 1) ** 2 : 12), twice = u => (u > 1 ? 50 * (u - 1) : 0);
let global = 150 * again(0);
function add(m, k, d) {
  const was = m.get(k) || 0, c = m === used ? again : twice;
  global += c(was + d) - c(was);
  m.set(k, was + d);
}
finale.forEach(x => x.ids.forEach(id => add(used, id, 1)));
/** Cost of one group: steps that are uneven, numbers of winners out of place, equal sides. */
function local(g, list) {
  let c = 0;
  if (g.from > 4) {
    const e = Float64Array.from([...g.logs, ...list.map(x => x.log)]).sort(), a = Math.log(g.from), w = Math.log(g.to) - a;
    for (let i = 0; i < e.length; i++) c += 60 * ((e[i] - a) / w - (i + 0.5) / e.length) ** 2;
  }
  for (const x of list) c += g.cost[x.ids.length - 1] + x.equal;
  return c;
}
const state = groups.map(g => Array.from({ length: g.count }, () => g.from[Math.floor(rnd() * g.from.length)]));
state.flat().forEach(x => { x.ids.forEach(id => add(used, id, 1)); add(sets, x.key, 1); });
const costs = groups.map((g, i) => local(g, state[i]));
const TURNS = 1e7;
for (let t = 0; t < TURNS; t++) {
  const temp = 3 * (0.01 / 3) ** (t / TURNS);
  let i = Math.floor(rnd() * 71), g = 0;
  while (i >= groups[g].count) i = (i - groups[g++].count) % 71, g %= groups.length;
  const before = global, was = state[g][i], now = groups[g].from[Math.floor(rnd() * groups[g].from.length)];
  const move = (x, d) => { x.ids.forEach(id => add(used, id, d)); add(sets, x.key, d); };
  move(was, -1); move(now, 1); state[g][i] = now;
  const c = local(groups[g], state[g]), d = c - costs[g] + global - before;
  if (d <= 0 || rnd() < Math.exp(-d / temp)) costs[g] = c;
  else { move(now, -1); move(was, 1); state[g][i] = was; }
}

const picks = [...state.flat(), ...finale].sort((a, b) => a.effort - b.effort);
state.forEach((list, i) => {
  const k = [1, 2, 3, 4].map(w => list.filter(x => x.ids.length === w).length);
  console.log(`${i + 1} stars: ${groups[i].fixed.length} small, ${list.length} with nine squares, winners 1/2/3/4: ${k.join('/')}, cost ${costs[i].toFixed(1)}`);
});
const missing = NINE.map((_, k) => 'nine' + (k + 1)).filter(id => !used.get(id));
console.log(`${picks.length} nine-square levels show ${150 - missing.length} of 150 strategies${missing.length ? ', without ' + missing.join(' ') : ''}`);
console.log(`total cost ${(global + costs.reduce((a, b) => a + b)).toFixed(2)}`);
if (!process.argv[2]) fs.writeFileSync(path.join(__dirname, '..', 'src', 'picks.js'), `// Generated by tools/pick_levels.js.
// The nine-square levels: [winning strategies, sides, frame].
(function (root) {
  const PICKS = [
${picks.map(x => '    ' + JSON.stringify([x.ids.join('+'), x.s, x.L]) + ',').join('\n')}
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = PICKS; else root.SPPicks = PICKS;
})(typeof globalThis !== 'undefined' ? globalThis : this);
`);
