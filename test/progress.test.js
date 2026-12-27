// Run from the game folder:  node test/progress.test.js
'use strict';
const P = require('../src/progress.js');
const LV = require('../src/levels.js');

let failures = 0;
function check(name, ok, detail) {
  if (!ok) failures++;
  console.log(`  [${ok ? 'OK ' : 'BAD'}] ${name}${detail ? '  ' + detail : ''}`);
}
function store(init) {
  const m = new Map(Object.entries(init || {}));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
}
const at = k => LV.get(k).id;              // the strategy of level k: progress is kept by it
const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };

console.log('loading');
{
  const st = P.load(store());
  check('empty storage gives a fresh record', st.v === 3 && P.currentLevel(st) === 1 && Object.keys(st.levels).length === 0 &&
    st.prefs.labels === 'value' && st.prefs.theme === 'auto' && st.prefs.advanced === false && st.prefs.freeN === 7 && st.serve === null);
  check('storage that throws gives a fresh record', P.currentLevel(P.load(throwing)) === 1);
  check('no storage at all gives a fresh record', P.currentLevel(P.load(null)) === 1);
  check('saving to storage that throws reports false', P.save(throwing, st) === false);
  check('unreadable JSON gives a fresh record', P.currentLevel(P.load(store({ [P.KEY]: '{oops' }))) === 1);
  check('another version gives a fresh record', P.currentLevel(P.load(store({ [P.KEY]: JSON.stringify({ v: 4, current: at(9) }) }))) === 1);
}
{
  const raw = { v: 3, current: 'nonsense', levels: { [at(1)]: { solved: 2, best: 1, bestMs: 5000 }, [at(2)]: { solved: 'x' }, [at(3)]: { seen: true },
    [at(4)]: { solved: 1, best: 9 }, nine151: { solved: 1 }, 5: { solved: 1 } }, prefs: { labels: 'nope', lang: '<b>', advanced: 'yes', freeN: 10, ways: 7, theme: 'neon', snap: 'lattice' } };
  const st = P.load(store({ [P.KEY]: JSON.stringify(raw) }));
  check('a damaged record keeps only well-formed fields',
    P.get(st, 1).solved === 2 && P.get(st, 1).best === 1 && P.get(st, 1).bestMs === 5000 &&
    !P.get(st, 2) && P.get(st, 3).seen && !P.get(st, 3).solved && P.get(st, 4).best === 5 &&
    Object.keys(st.levels).length === 3 && P.currentLevel(st) === 1, JSON.stringify(st.levels));
  check('bad settings fall back to defaults, good ones stay',
    st.prefs.labels === 'value' && st.prefs.lang === null &&
    st.prefs.advanced === false && st.prefs.freeN === 7 && st.prefs.theme === 'auto');
  check('settings that no longer exist are dropped', !('snap' in st.prefs) && !('goal' in st.prefs));
}

console.log('solving');
{
  const st = P.fresh();
  let r = P.recordSolve(st, 1, { hints: 2, ms: 30000 });
  check('first solve', r.first && P.get(st, 1).solved === 1 && P.get(st, 1).best === 2 && P.get(st, 1).bestMs === 30000);
  check('the Levels screen moves on to level 2', P.currentLevel(st) === 2);
  r = P.recordSolve(st, 1, { hints: 3, ms: 20000 });
  check('a slower-hinted, faster solve keeps the best hints and takes the time',
    !r.first && !r.fewerHints && r.faster && P.get(st, 1).best === 2 && P.get(st, 1).bestMs === 20000 && P.get(st, 1).solved === 2);
  r = P.recordSolve(st, 1, { hints: 0 });
  check('fewer hints improves best; no time leaves the time', r.fewerHints && !r.faster && P.get(st, 1).best === 0 && P.get(st, 1).bestMs === 20000);
  P.recordSolve(st, 5, { answered: true, hints: 1 });
  check('solving after seeing the answer counts as 5', P.get(st, 5).best === 5);
  check('after level 5 the next unsolved is 6', P.currentLevel(st) === 6);
  P.recordSolve(st, LV.COUNT, {});
  check('after the last level it wraps round to the first unsolved', P.currentLevel(st) === 2);
  for (let l = 1; l <= LV.COUNT; l++) P.recordSolve(st, l, {});
  check('all solved: every level counted, nothing left, the screen stays on the last level solved',
    P.solvedCount(st) === LV.COUNT && P.nextUnsolved(st, 1) === null && P.currentLevel(st) === LV.COUNT);
  let threw = false;
  try { P.recordSolve(st, LV.COUNT + 1, {}); } catch (e) { threw = true; }
  check('an unknown level is refused', threw);
  const s2 = P.fresh();
  P.markSeen(s2, 7);
  check('seeing a level is remembered without solving it', P.get(s2, 7).seen && !P.isSolved(s2, 7) && P.solvedCount(s2) === 0);
}
{
  const s = store();
  const st = P.fresh();
  P.recordSolve(st, 3, { hints: 1, ms: 9000 });
  st.prefs.advanced = true;
  st.prefs.theme = 'dark';
  st.serve = { decks: { 8: ['alpha'] } };
  check('save and load round-trip', P.save(s, st) && JSON.stringify(P.load(s)) === JSON.stringify(st));
}

console.log('a save from v0.2.0 (levels by number, in another order)');
{
  const V020 = P.V020, rec = { seen: true, solved: 1, best: 0, bestMs: 9000 };
  check('the 29 levels of v0.2.0 are all still here', V020.length === 29 && V020.every(id => LV.LEVELS.some(l => l.id === id)) &&
    V020[11] === 'psi' && V020[28] === 'xi');
  const old = (current, solved) => ({ v: 2, current, levels: Object.fromEntries(solved.map(l => [l, rec])),
    prefs: { lang: 'es', labels: 'value', theme: 'dark', advanced: true, freeN: 8 }, serve: null });
  const v2 = raw => store({ [P.V2]: JSON.stringify(raw) });
  let st = P.load(v2(old(29, V020.map((_, k) => k + 1))));
  check('all 29 solved: every solve moves to the same puzzle\'s new place', P.solvedCount(st) === 29 &&
    LV.LEVELS.every(l => P.isSolved(st, l.level) === V020.includes(l.id)) && st.levels.psi.bestMs === 9000);
  check('the game opens on the first unsolved level, settings kept', P.currentLevel(st) === LV.LEVELS.find(l => !V020.includes(l.id)).level &&
    st.prefs.lang === 'es' && st.prefs.theme === 'dark' && st.prefs.advanced && st.prefs.freeN === 8);
  st = P.load(v2(old(13, [1, 2, 12])));
  check('old level 12 is psi, wherever it is now', P.isSolved(st, LV.byStrategy(8, 'psi').level) && P.solvedCount(st) === 3);
  const s = v2(old(5, [1, 2, 3, 4]));
  st = P.load(s);
  P.openOn(st, 40);
  P.save(s, st);
  check('once saved, the new record is used and the old one is left as it was', P.currentLevel(P.load(s)) === 40 &&
    s.map.get(P.V2) === JSON.stringify(old(5, [1, 2, 3, 4])));
  check('a damaged v0.2.0 record gives a fresh one', P.solvedCount(P.load(v2({ v: 2, levels: 7, current: 'x' }))) === 0);
}

console.log('one attempt');
{
  let at = P.newAttempt();
  check('a new attempt is clean', at.hints === 0 && !at.answered && !at.solved);
  P.noteHint(at, 2); P.noteHint(at, 1);
  check('the furthest hint counts', at.hints === 2);
  P.noteAnswer(at);
  check('seeing the answer before solving counts', at.answered);
  at = P.newAttempt();
  P.noteHint(at, 1);
  at.solved = true;
  P.noteAnswer(at); P.noteHint(at, 3);
  check('after the solve, comparing with the standard packing or a hint changes nothing', !at.answered && at.hints === 1);
}

console.log('carrying over v0.1.0');
{
  const v1 = {
    [P.V1 + '.progress']: JSON.stringify({ atlas: {
      '4:windowpane': { seen: true, solved: 3, best: 0 },
      '7:center': { seen: true, solved: 1, best: 2 },
      '8:psi': { seen: true, solved: 2, best: 5 },
      '8:beta': { seen: true },
      '8:nonsense': { solved: 4, best: 1 },
      'junk': 7 }, ladder: { order: [], pos: 3, results: [] } }),
    [P.V1 + '.prefs']: JSON.stringify({ n: 8, mode: 'specific', lang: 'fr', labels: 'index', snap: 'lattice', goal: 'open', timer: true }),
  };
  const s = store(v1);
  const st = P.load(s);
  check('solved strategies mark their levels solved, with count and best',
    st.levels.windowpane.solved === 3 && st.levels.windowpane.best === 0 &&
    st.levels.center.solved === 1 && st.levels.center.best === 2 &&
    st.levels.psi.solved === 2 && st.levels.psi.best === 5);
  check('seen carries over without a solve', st.levels.beta.seen && !P.isSolved(st, LV.byStrategy(8, 'beta').level));
  check('unknown strategies and junk are ignored', Object.keys(st.levels).length === 4);
  check('language, labels and square count carry over; snapping and goal do not',
    st.prefs.lang === 'fr' && st.prefs.labels === 'index' && st.prefs.freeN === 8 && !('snap' in st.prefs) && !('goal' in st.prefs));
  check('the Levels screen opens on the first unsolved level', P.currentLevel(st) === 2);
  check('the v0.1.0 keys are left as they were', s.map.get(P.V1 + '.progress') === v1[P.V1 + '.progress'] && !s.map.has(P.KEY));
  const s2 = store(Object.assign({ [P.KEY]: JSON.stringify(P.fresh()) }, v1));
  check('a saved record, wins over v0.1.0', Object.keys(P.load(s2).levels).length === 0);
  check('v0.1.0 settings alone still carry over', P.load(store({ [P.V1 + '.prefs']: v1[P.V1 + '.prefs'] })).prefs.lang === 'fr');
  check('unreadable v0.1.0 data gives a fresh record', P.currentLevel(P.load(store({ [P.V1 + '.progress']: '][' }))) === 1);
}

console.log(failures ? `\n${failures} FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
