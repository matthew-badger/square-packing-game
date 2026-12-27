/*
 * progress.js — what the game remembers between visits, kept in the browser only.
 *
 * One JSON record under the key 'square-packing.v3':
 *   { v: 3,
 *     levels: { "<level id>": { seen, solved, best, bestMs } },
 *     current: <id of the level the Levels screen opens on>,
 *     prefs: { lang, labels, theme, advanced, freeN, ways },
 *     serve: <Free play deck state from serve.js, or null> }
 * Levels are kept by id (levels.js), not by number, so they can be put in another order without
 * touching anyone's progress.  The functions below take level numbers.
 * A level record: seen = its answer or puzzle was shown; solved = times solved; best = fewest
 * hints used on a solve (5 = solved after seeing the answer); bestMs = fastest solve.
 *
 * First visit after v0.2.0 (key 'square-packing.v2', levels by number): every solve, time and
 * setting carries over to the same puzzle at its new place, and the game opens on the first
 * unsolved level.  The old record is left in place, untouched.
 *
 * First visit after v0.1.0: its Atlas progress carries over.  A strategy solved there marks
 * that strategy's level solved, with the same count and best; seen carries over too.  The
 * v0.1.0 settings for language and labels carry over; its keys are left in
 * place, untouched.
 *
 * Storage may be missing, full, or throw (private windows, blocked site data): every read
 * and write is guarded, and the game runs from the in-memory record regardless.  Whatever is
 * read back is checked field by field, so a damaged or edited record cannot break the game.
 *
 * Browser global: SPProgress (needs SPLevels).  Node: module.exports.
 */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const LV = node ? require('./levels.js') : root.SPLevels;

  const KEY = 'square-packing.v3';
  const V2 = 'square-packing.v2';
  const V1 = 'square-packing-game.v1';
  // the levels of v0.2.0 in its order: number k there is the k-th id here
  const V020 = ('windowpane shelf column center right top nu chi omicron theta pi psi rho beta phi tau ' +
    'epsilon lambda kappa upsilon sigma gamma iota alpha delta zeta mu eta xi').split(' ');
  const MAX_HINTS = 5;          // 4 hints; 5 = the answer was shown
  const PREF_DEFAULTS = Object.freeze({
    lang: null, labels: 'value', theme: 'auto', advanced: false, freeN: 7, ways: 'any',
  });
  const PREF_CHOICES = {
    labels: ['value', 'index', 'none'], theme: ['auto', 'dark', 'light'], ways: ['any', '1', '2', '3'],
  };

  function fresh() {
    return { v: 3, levels: {}, current: LV.get(1).id, prefs: Object.assign({}, PREF_DEFAULTS), serve: null };
  }

  const isInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;

  function cleanLevel(r) {
    if (!r || typeof r !== 'object') return null;
    const out = {};
    if (r.seen === true) out.seen = true;
    if (isInt(r.solved, 1, 1e9)) {
      out.solved = r.solved;
      out.seen = true;
      out.best = isInt(r.best, 0, MAX_HINTS) ? r.best : MAX_HINTS;
      if (isInt(r.bestMs, 1, 1e10)) out.bestMs = r.bestMs;
    }
    return Object.keys(out).length ? out : null;
  }

  function cleanPrefs(p) {
    const out = Object.assign({}, PREF_DEFAULTS);
    if (!p || typeof p !== 'object') return out;
    if (typeof p.lang === 'string' && /^[a-z]{2,3}$/.test(p.lang)) out.lang = p.lang;
    for (const k in PREF_CHOICES) if (PREF_CHOICES[k].includes(p[k])) out[k] = p[k];
    if (typeof p.advanced === 'boolean') out.advanced = p.advanced;
    if (isInt(p.freeN, 4, 9)) out.freeN = p.freeN;
    return out;
  }

  /** A v3 record checked field by field; anything malformed is dropped. */
  function clean(raw) {
    const st = fresh();
    if (!raw || typeof raw !== 'object' || raw.v !== 3) return st;
    if (raw.levels && typeof raw.levels === 'object')
      for (const { id } of LV.LEVELS) {
        const r = cleanLevel(raw.levels[id]);
        if (r) st.levels[id] = r;
      }
    if (LV.LEVELS.some(l => l.id === raw.current)) st.current = raw.current;
    st.prefs = cleanPrefs(raw.prefs);
    if (raw.serve && typeof raw.serve === 'object') st.serve = raw.serve;
    return st;
  }

  function readJSON(storage, key) {
    try {
      const s = storage && storage.getItem(key);
      return s ? JSON.parse(s) : null;
    } catch (e) { return null; }
  }

  /** v0.2.0's record as a v3 record, or null if there is none. */
  function fromV2(storage) {
    const old = readJSON(storage, V2);
    if (!old || typeof old !== 'object' || old.v !== 2) return null;
    const levels = {};
    if (old.levels && typeof old.levels === 'object') V020.forEach((id, k) => { levels[id] = old.levels[k + 1]; });
    const st = clean({ v: 3, levels, prefs: old.prefs, serve: old.serve });
    openOn(st, nextUnsolved(st, 1) || 1);
    return st;
  }

  /** v0.1.0's progress and settings as a v3 record, or null if there is nothing to carry. */
  function fromV1(storage) {
    const prog = readJSON(storage, V1 + '.progress');
    const prefs = readJSON(storage, V1 + '.prefs');
    if (!prog && !prefs) return null;
    const st = fresh();
    const atlas = prog && prog.atlas && typeof prog.atlas === 'object' ? prog.atlas : {};
    for (const key of Object.keys(atlas)) {
      const m = /^([4-8]):([a-z]+)$/.exec(key);
      const lvl = m && LV.byStrategy(+m[1], m[2]);
      const r = lvl && cleanLevel(atlas[key]);
      if (r) st.levels[lvl.id] = r;
    }
    if (prefs && typeof prefs === 'object') {
      st.prefs = cleanPrefs({ lang: prefs.lang, labels: prefs.labels, theme: prefs.theme, freeN: prefs.n });
    }
    openOn(st, nextUnsolved(st, 1) || 1);
    return st;
  }

  /** The saved record, else v0.2.0's or v0.1.0's carried over, else a fresh one. */
  function load(storage) {
    const raw = readJSON(storage, KEY);
    if (raw) return clean(raw);
    return fromV2(storage) || fromV1(storage) || fresh();
  }

  /** Write the record; false if storage refused (the game carries on from memory). */
  function save(storage, st) {
    try { storage.setItem(KEY, JSON.stringify(st)); return true; } catch (e) { return false; }
  }

  const idOf = level => LV.get(level).id;
  const rec = (st, level) => (st.levels[idOf(level)] ||= {});
  /** What is remembered of a level, or undefined. */
  const get = (st, level) => st.levels[idOf(level)];
  const isSolved = (st, level) => !!(get(st, level) && get(st, level).solved);
  /** The number of the level the Levels screen opens on, and setting it. */
  const currentLevel = st => LV.LEVELS.find(l => l.id === st.current).level;
  function openOn(st, level) { st.current = idOf(level); }

  /** The first unsolved level at or after `from`, wrapping round; null when all are solved. */
  function nextUnsolved(st, from) {
    for (let k = 0; k < LV.COUNT; k++) {
      const l = ((from - 1 + k) % LV.COUNT) + 1;
      if (!isSolved(st, l)) return l;
    }
    return null;
  }

  function markSeen(st, level) {
    if (!isInt(level, 1, LV.COUNT)) return;
    rec(st, level).seen = true;
  }

  /**
   * Record a solve of `level`.  hints = hints used (0..4), answered = the answer was shown
   * first, ms = time taken (omit if the timer did not run).  The Levels screen then opens on
   * the next unsolved level after this one.  Returns { first, fewerHints, faster }.
   */
  function recordSolve(st, level, o) {
    if (!isInt(level, 1, LV.COUNT)) throw new RangeError('no level ' + level);
    o = o || {};
    const used = o.answered ? MAX_HINTS : Math.max(0, Math.min(MAX_HINTS - 1, o.hints | 0));
    const r = rec(st, level);
    const first = !r.solved;
    const fewerHints = first || used < r.best;
    const faster = isInt(o.ms, 1, 1e10) && (r.bestMs === undefined || o.ms < r.bestMs);
    r.seen = true;
    r.solved = (r.solved || 0) + 1;
    if (fewerHints) r.best = used;
    if (faster) r.bestMs = o.ms;
    openOn(st, nextUnsolved(st, level + 1) || level);
    return { first, fewerHints: !first && fewerHints, faster: !first && faster };
  }

  /*
   * One attempt at a puzzle, from loading it to the first solve.  hints = the furthest hint
   * used, answered = the standard packing was shown, solved = the squares were all in once.
   * What happens after the solve is not part of the attempt: comparing with the standard
   * packing or opening a hint then changes nothing.
   */
  function newAttempt() { return { hints: 0, answered: false, solved: false }; }
  function noteHint(at, k) { if (!at.solved) at.hints = Math.max(at.hints, k); }
  function noteAnswer(at) { if (!at.solved) at.answered = true; }

  function solvedCount(st) {
    let k = 0;
    for (let l = 1; l <= LV.COUNT; l++) if (isSolved(st, l)) k++;
    return k;
  }

  const api = {
    KEY, V1, V2, V020, MAX_HINTS, PREF_DEFAULTS,
    fresh, clean, load, save, fromV1, fromV2,
    get, currentLevel, openOn,
    newAttempt, noteHint, noteAnswer,
    markSeen, recordSolve, isSolved, solvedCount, nextUnsolved,
  };
  if (node) module.exports = api;
  else root.SPProgress = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
