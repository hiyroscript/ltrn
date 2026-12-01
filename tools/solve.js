/* ---- tools/solve.js ----
   ============================================================================
   The optimal solver. An exhaustive search over the full state (position, feet, facing, the trail's bits, collapsed
   crumbles, the key, gems taken, the switch, and the move count modulo the period of the pulse lasers and saws: that
   is RULES.key), playing every swipe through RULES.move, so it plays exactly the game the player plays.

   solve(def) is a Dijkstra on (cells filled, moves): it returns the par (the fewest cells any solution fills) and one
   optimal solution in U R D L, the one with the fewest moves among those that fill par cells (ties broken by the order
   U R D L, so the result is deterministic), or { par: null } when the chest can't be reached.
   explore(def) walks the whole state graph instead and returns it, for the level tools (tools/gen.js) to measure.
   It keeps each state's moves' events only when asked (opt.events), as they cost much memory in a big graph.

   node tools/solve.js            solve every level in js/levels.js and compare with its par and sol
   node tools/solve.js 3 7 12     only these levels
   ========================================================================== */
"use strict";
const R = require("../js/rules.js");

/* a binary min-heap of ids ordered by a priority array */
function Heap(pri) {
  const h = [];
  return {
    get size() { return h.length; },
    push: function (id) {
      h.push(id); let i = h.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (pri[h[p]] <= pri[id]) break; h[i] = h[p]; i = p; }
      h[i] = id;
    },
    pop: function () {
      const top = h[0], last = h.pop();
      if (h.length) {
        let i = 0; const n = h.length;
        for (;;) {
          let c = 2 * i + 1; if (c >= n) break;
          if (c + 1 < n && pri[h[c + 1]] < pri[h[c]]) c++;
          if (pri[h[c]] >= pri[last]) break;
          h[i] = h[c]; i = c;
        }
        h[i] = last;
      }
      return top;
    }
  };
}

/* opt: maxStates (give up past this many states: { par: null, gaveUp: true }), noPhase (no dives allowed), from (a state
   to start from instead of the level's start) */
function solve(def, opt) {
  opt = opt || {};
  const L = def.N ? def : R.compile(def), max = opt.maxStates || 3e6, M = 1 << 12;
  const st0 = opt.from ? R.clone(opt.from) : R.newState(L);
  const ids = new Map(), sts = [], from = [], via = [], pri = [];
  const heap = Heap(pri);
  const add = function (st, p, d, terminal) {
    const c = st.used * M + (p < 0 ? 0 : (pri[p] % M) + 1);
    if (!terminal) {
      const k = R.key(L, st), old = ids.get(k);
      if (old !== undefined) {
        if (pri[old] <= c) return;
        sts[old] = st; from[old] = p; via[old] = d; pri[old] = c; heap.push(old); return;
      }
      ids.set(k, sts.length);
    }
    const id = sts.length;
    sts.push(st); from.push(p); via.push(d); pri.push(c); heap.push(id);
  };
  add(st0, -1, -1, false);
  const done = [];
  let expanded = 0;
  while (heap.size) {
    const id = heap.pop();
    if (done[id]) continue;
    done[id] = 1;
    const st = sts[id];
    if (st.won) {
      let sol = "";
      for (let i = id; from[i] >= 0; i = from[i]) sol = R.DN[via[i]] + sol;
      return { par: st.used, sol: sol, moves: sol.length, states: ids.size, L: L };
    }
    if (st.dead) continue;
    if (++expanded > max) return { par: null, gaveUp: true, states: ids.size, L: L };
    for (let d = 0; d < 4; d++) {
      const s1 = R.clone(st), ev = R.move(L, s1, d);
      if (!ev) continue;
      if (opt.noPhase && ev.some(function (e) { return e.k === "dive"; })) continue;
      if (s1.dead) continue;
      add(s1, id, d, s1.won);
    }
  }
  return { par: null, states: ids.size, L: L };
}

/* the whole state graph: nodes[i] = { st, out: [4 x (node id | -1 none | -2 dead | -3 won)], ev: [4 x events] (with
   opt.events) }, and ids: RULES.key of a state -> its node id */
function explore(def, opt) {
  opt = opt || {};
  const L = def.N ? def : R.compile(def), max = opt.maxStates || 4e5, keepEv = !!opt.events;
  const ids = new Map(), nodes = [];
  const add = function (st) {
    const k = R.key(L, st); let id = ids.get(k);
    if (id === undefined) { id = nodes.length; ids.set(k, id); nodes.push({ st: st, out: null, ev: null }); }
    return id;
  };
  add(R.newState(L));
  for (let i = 0; i < nodes.length; i++) {
    if (nodes.length > max) return { L: L, nodes: nodes, ids: ids, gaveUp: true };
    const n = nodes[i]; n.out = [-1, -1, -1, -1]; if (keepEv) n.ev = [null, null, null, null];
    for (let d = 0; d < 4; d++) {
      const s1 = R.clone(n.st), ev = R.move(L, s1, d);
      if (!ev) continue;
      if (keepEv) n.ev[d] = ev;
      n.out[d] = s1.won ? -3 : s1.dead ? -2 : add(s1);
      if (s1.won) n.winUsed = Math.min(n.winUsed === undefined ? 1e9 : n.winUsed, s1.used);
    }
  }
  return { L: L, nodes: nodes, ids: ids, gaveUp: false };
}

module.exports = { solve: solve, explore: explore };

if (require.main === module) {
  const { LEVELS } = require("../js/levels.js");
  const want = process.argv.slice(2).map(Number).filter(Boolean);
  let bad = 0;
  for (const def of LEVELS) {
    if (want.length && want.indexOf(def.n) < 0) continue;
    const t0 = Date.now(), r = solve(def), ms = Date.now() - t0;
    const same = r.par === def.par && r.sol === def.sol;
    if (!same) bad++;
    console.log((def.n < 10 ? " " : "") + def.n + "  " + (def.name + "                    ").slice(0, 18) +
      (r.par === null ? (r.gaveUp ? "gave up" : "UNSOLVABLE") : "par " + r.par + "  sol " + r.sol) +
      "  (" + r.states + " states, " + ms + " ms)" + (same ? "" : "   levels.js says par " + def.par + " sol " + def.sol));
  }
  if (bad) { console.log(bad + " level(s) differ from js/levels.js"); process.exitCode = 1; }
}
