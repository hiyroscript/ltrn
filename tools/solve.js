/* ---- tools/solve.js ----
   ============================================================================
   The optimal solver, from the command line. Its code is in js/gen.js (GEN.solve, GEN.explore), where Infinite
   Light's maze generator uses it too, so the game and the tools solve with one implementation. An exhaustive search
   over the full state (position, feet, facing, the trail's bits, collapsed crumbles, the key, gems taken, the switch,
   and the move count modulo the period of the pulse lasers and saws: that is RULES.key), playing every swipe through
   RULES.move, so it plays exactly the game the player plays.

   solve(def) is a Dijkstra on (cells filled, moves): it returns the par (the fewest cells any solution fills) and one
   optimal solution in U R D L, the one with the fewest moves among those that fill par cells (ties broken by the order
   U R D L, so the result is deterministic), or { par: null } when the chest can't be reached.
   explore(def) walks the whole state graph instead and returns it, for the level tools (tools/gen.js) to measure.
   It keeps each state's moves' events only when asked (opt.events), as they cost much memory in a big graph.

   node tools/solve.js            solve every level in js/levels.js and compare with its par and sol
   node tools/solve.js 3 7 12     only these levels
   ========================================================================== */
"use strict";
const { solve, explore } = require("../js/gen.js");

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
