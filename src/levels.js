/*
 * levels.js — the 100 levels of the default game, in play order.
 *
 * The first 29 puzzles belong to the strategies for 4 to 8 squares: the windowpane, shelf and
 * column (4, 5, 6 squares), the three 7-square and the 23 8-square strategies.  In each, that
 * strategy is the only winner.  The other 71 have nine squares (src/picks.js, chosen by
 * tools/pick_levels.js): in 58 of them two to four strategies win, which makes them easier;
 * three easy ones and the last ten levels have a single winner.  Together they show all 150 nine-square strategies.
 *
 * Order and stars come from one measured number, the effort of the puzzle (src/ratings.js, made
 * by tools/difficulty.js): how many squares a simulated player puts down, failed tries included,
 * before the puzzle is solved.  The levels run from the least effort to the most.
 *   rating   1.0 to 5.9: the stars, then how far the level is towards the next star, on a
 *            logarithmic scale (equal steps multiply the effort by the same factor)
 *   stars    the whole part of the rating.  STEPS holds the efforts where each star begins,
 *            such that every star has 20 levels
 * A level's id is its winning strategies joined by '+'.  Saved progress goes by id
 * (progress.js), so new ratings may reorder the levels.
 *
 * reducesTo: a strategy "reduces" when deleting the smallest square turns its cost into the
 * cost of a strategy with one square fewer (for n = 8 this is the comparison of (3.2) with the
 * seven-square costs (1.2) in the eight-square paper; for n = 9 tools/build_nine.js computes
 * it).  A level with one winner links back to the first level of that strategy if it is earlier.
 *
 * Puzzles: for 7 and 8 squares, a seed in which the strategy wins outright (the showcase seeds
 * of v0.1.0's strategy tour), except psi, which uses the smallest puzzle whose four smallest
 * sides are equal (frame 46 instead of 82); for 5 and 6 squares the smallest puzzle with all
 * sides different in which the strategy wins outright; for 9 squares and one winner the
 * witnesses of the square-packing-catalog.  test/levels.test.js checks every claim made here.
 *
 * Browser global: SPLevels (needs SPNine, SPPicks, SPRatings).  Node: module.exports.
 */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const NINE = node ? require('./nine.js') : root.SPNine;
  const PICKS = node ? require('./picks.js') : root.SPPicks;          // [winners, sides, frame]
  const EFFORT = node ? require('./ratings.js') : root.SPRatings;     // level id -> squares put down

  // [strategy id, squares, reduces to (id or null), sides, frame L*]
  const ROWS = [
    ['windowpane', 4, null, [5, 4, 3, 2], 9],
    ['shelf', 5, 'windowpane', [9, 8, 7, 6, 5], 18],
    ['column', 6, 'shelf', [14, 13, 10, 9, 8, 7], 28],
    ['center', 7, 'column', [25, 21, 17, 16, 13, 12, 11], 48],
    ['right', 7, 'column', [26, 25, 21, 20, 10, 9, 8], 52],
    ['top', 7, null, [22, 15, 14, 11, 10, 9, 8], 38],
    ['nu', 8, 'right', [27, 26, 22, 21, 10, 9, 8, 7], 54],
    ['chi', 8, 'center', [35, 28, 24, 23, 16, 14, 8, 7], 64],
    ['omicron', 8, 'top', [29, 19, 18, 14, 13, 11, 10, 7], 49],
    ['theta', 8, 'center', [23, 21, 18, 16, 14, 13, 11, 8], 49],
    ['pi', 8, 'center', [29, 21, 18, 17, 15, 14, 7, 6], 51],
    ['psi', 8, 'right', [23, 22, 20, 19, 6, 6, 6, 6], 46],
    ['rho', 8, 'center', [32, 25, 22, 21, 14, 13, 11, 6], 58],
    ['beta', 8, 'center', [20, 18, 15, 13, 11, 10, 8, 7], 40],
    ['phi', 8, 'top', [36, 18, 17, 15, 14, 13, 12, 8], 55],
    ['tau', 8, 'right', [32, 17, 16, 15, 12, 11, 10, 9], 50],
    ['epsilon', 8, null, [31, 21, 19, 17, 16, 11, 10, 9], 54],
    ['lambda', 8, null, [26, 23, 20, 17, 13, 12, 10, 9], 51],
    ['kappa', 8, null, [24, 16, 15, 14, 13, 10, 9, 8], 44],
    ['upsilon', 8, null, [35, 21, 16, 15, 14, 13, 12, 11], 57],
    ['sigma', 8, null, [30, 17, 14, 13, 12, 11, 10, 9], 48],
    ['gamma', 8, null, [20, 18, 15, 14, 12, 11, 9, 8], 42],
    ['iota', 8, null, [25, 22, 18, 15, 14, 11, 10, 9], 48],
    ['alpha', 8, null, [21, 18, 15, 13, 12, 10, 9, 8], 41],
    ['delta', 8, null, [23, 21, 18, 16, 13, 12, 10, 9], 48],
    ['zeta', 8, null, [28, 18, 17, 13, 12, 11, 10, 9], 47],
    ['mu', 8, null, [25, 17, 15, 14, 13, 10, 7, 6], 43],
    ['eta', 8, null, [24, 22, 19, 16, 14, 13, 10, 9], 50],
    ['xi', 8, null, [25, 13, 12, 11, 10, 9, 8, 7], 39],
  ];
  for (const [id, s, L] of PICKS) ROWS.push([id, 9, id.includes('+') ? null : NINE[id.slice(4) - 1][2], s, L]);

  // the effort where 1, 2, 3, 4, 5 stars begin, and the top of the scale
  const STEPS = [4, 300, 700, 1700, 5000, 11000];
  const MAX_STARS = STEPS.length - 1;
  function rate(effort) {
    let k = MAX_STARS;
    while (k > 1 && effort < STEPS[k - 1]) k--;
    const part = Math.log(effort / STEPS[k - 1]) / Math.log(STEPS[k] / STEPS[k - 1]);
    // cut, not rounded, to one decimal: a level never shows the stars of the next group
    return k + Math.min(9, Math.max(0, Math.floor(10 * part))) / 10;
  }

  const LEVELS = ROWS.map(([id, n, reducesTo, s, L], k) => ({ id, n, reducesTo, s, L, k, effort: EFFORT[id] }))
    .sort((a, b) => a.effort - b.effort || a.k - b.k)
    .map(({ id, n, reducesTo, s, L, effort }, i) => {
      const rating = rate(effort);
      return { level: i + 1, id, ids: Object.freeze(id.split('+')), n, stars: Math.floor(rating), rating, effort, reducesTo, s: Object.freeze(s.slice()), L };
    });
  // the level a reducing strategy builds on, if the player meets it first
  const LIST = Object.freeze(LEVELS.map(l => {
    const from = l.reducesTo && LEVELS.find(x => x.ids.includes(l.reducesTo)).level;
    return Object.freeze(Object.assign({}, l, { buildsOn: from && from < l.level ? from : null }));
  }));

  const api = {
    LEVELS: LIST,
    COUNT: LIST.length,
    MAX_STARS, STEPS,
    /** Level by number (1-based), or undefined. */
    get(level) { return LIST[level - 1]; },
    /** The first level in which strategy `id` for n squares wins, or undefined. */
    byStrategy(n, id) { return LIST.find(l => l.n === n && l.ids.includes(id)); },
  };
  if (node) module.exports = api;
  else root.SPLevels = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
