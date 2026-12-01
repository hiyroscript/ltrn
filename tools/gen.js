/* ---- tools/gen.js ----
   ============================================================================
   Level tools, from the command line: measure a map, and search for maps. Their code is in js/gen.js (GEN), where
   Infinite Light's maze generator uses it too, so the game and the tools measure with one implementation.

   analyze(def) plays the whole state graph (tools/solve.js explore) and the optimal solver, and measures what makes a
   level a puzzle rather than a corridor:
     par, sol, moves         the optimal solution (fewest cells, then fewest moves)
     phases, slides          dives and dashes in sol; air / plants: dashes in sol that cross a gap or stop in the open
     needPhase               no solution without diving, or only a worse one
     fastUsed                cells filled by the fewest-moves solution (> par: the quick way isn't the cheap way)
     choices, traps          along sol: other swipes that do something and don't kill at once; those of them after which
                             the chest can't be reached any more (a trap you only find out about later)
     doomed                  share of reachable states from which the chest can't be reached
     uses                    the obstacles sol makes use of (takes the key, stops in goo, warps, is pulled...)
     unused                  floor cells no reachable state ever stands in or paints (never wanted)
   relevance(def) takes away each obstacle in turn (a beam, a block, a pair of portals...) and re-solves: an obstacle
   matters when that changes par or whether the level can be solved at all.

   search(spec) anneals maps for a level spec ({ W, H, start: a map to begin from, obstacles, targets, targetD }) and
   keeps the best few. The score wants the targets (moves, par, dives), choices and traps, a quick way that isn't the
   cheap one, and every obstacle mattering; with targetD, a difficulty score (tools/difficulty.js) as close to it as
   can be; and for looks: no unused floor, no scraps of floor, few wall/floor checkerboards, a start on the floor, close
   to the map it began from; with minFirst, that many live first swipes (wFirst and wStart weigh those and the start on
   the floor). spec.zones (rows like the map's, "n" or ".") makes a wall flipped open there null field instead of plain
   floor, so a maze of null field stays one field. It proposed the candidate maps for js/levels.js, which were then
   picked and touched up by hand and re-checked by tools/check-levels.js and tools/difficulty.js.

   node tools/gen.js 7              measure level 7 of js/levels.js
   node tools/gen.js all            measure every level
   ========================================================================== */
"use strict";
const GEN = require("../js/gen.js");
const { analyze, relevance } = GEN;

module.exports = { noise: GEN.noise, misshapen: GEN.misshapen, analyze: analyze, relevance: relevance, units: GEN.units, search: GEN.search, score: GEN.score, show: GEN.show };

if (require.main === module) {
  const { LEVELS } = require("../js/levels.js");
  const arg = process.argv[2] || "all";
  const where = function (u) { return u.ch + "@" + u.cells.map(function (c) { return c.join(","); }).join(";"); };
  for (const def of LEVELS) {
    if (arg !== "all" && +arg !== def.n) continue;
    const a = analyze(def, { light: true }), rel = a.par === null ? [] : relevance(def, { par: a.par }), flags = [];
    if (a.par === null) flags.push("unsolvable");
    if (a.unused) flags.push(a.unused + " floor cell(s) never used");
    if (a.par !== null && !a.needPhase) flags.push("no dive needed");
    rel.forEach(function (u) { if (!u.matters) flags.push(where(u) + " doesn't matter"); });
    console.log("level " + def.n + " " + def.name + ": par " + a.par + " sol " + a.sol + " (" + a.moves + " moves: " + a.phases + " dives, " +
      a.slides + " dashes)  choices " + a.choices + "  traps " + a.traps + (a.light ? "  (too many states to walk: " + a.states + "+)" :
      "  fastest " + a.fastMoves + " moves / " + a.fastUsed + " cells  doomed " + Math.round(a.doomed * 100) + "%  " + a.states + " states"));
    console.log("  obstacles: " + rel.map(function (u) { return where(u) + " (without: " + u.tried.map(function (t) { return t.par === null ? "unsolvable" : "par " + t.par; }).join(" / ") + ")"; }).join("  "));
    if (flags.length) console.log("  !! " + flags.join("; "));
  }
}
