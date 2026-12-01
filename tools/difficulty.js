/* ---- tools/difficulty.js ----
   ============================================================================
   The difficulty curve. One fixed, objective score per level, measured only from analyze() and relevance() (the whole
   state graph and the optimal solver, played through RULES.move). The score and its measures are in js/gen.js
   (GEN.formula, GEN.difficulty), where Infinite Light uses them to aim its mazes at levels 10, 20 and 30:

     D = 1.0 × par                      cells in the optimal solution
       + 2.0 × moves                    swipes in the optimal solution
       + 1.5 × phases                   dives the solution needs
       + 3.0 × traps                    swipes along sol that look fine but doom the run
       + 0.5 × choices                  live alternatives along sol
       + 20  × doomed                   share (0–1) of reachable states that can't win
       + 1.0 × max(0, fastUsed − par)   how much the "quick" route misleads
       + 4.0 × relevantObstacleKinds    distinct obstacle kinds that matter
       + (needPhase ? 3 : 0)

   The weights were fixed before any level was designed and are never tuned to fit. Level 1's score is D₁, and level
   n must score Tₙ = D₁ × 1.10^(n−1): every level within ±2% of its target, and every level 1.07 to 1.13 times as hard
   as the one before it (so none is easier than the last).

   Every level is measured on its whole state graph: a measure that gives up (too many states) is an error, never a
   guess. Alongside the score this checks what the score relies on: the level is solved, no floor is unused, every
   obstacle in it matters (taking it away changes par or whether it can be solved), and its newest obstacle is there.

   difficulty(def)        { D, parts, a (analyze), rel (relevance) } for one level
   formula(a, rel)        { D, parts } from measures already taken

   node tools/difficulty.js           measure every level of js/levels.js against the curve (exit 1 if one misses)
   node tools/difficulty.js 3 7 12    measure only these (the curve still comes from level 1)
   ========================================================================== */
"use strict";
const GEN = require("../js/gen.js");
const { formula, WEIGHTS, KIND, MAX_STATES } = GEN;

const STEP = 1.10, BAND = 0.02, RATIO = [1.07, 1.13];

/* the whole measure of a level (GEN.difficulty): { D, parts, a (analyze), rel (relevance) }; it throws when a measure
   gives up or the level can't be solved */
function difficulty(def, opt) { return GEN.difficulty(def, opt); }

const target = function (D1, n) { return D1 * Math.pow(STEP, n - 1); };

module.exports = { difficulty: difficulty, formula: formula, target: target, WEIGHTS: WEIGHTS, STEP: STEP, BAND: BAND, RATIO: RATIO, KIND: KIND, MAX_STATES: MAX_STATES };

if (require.main === module) {
  const { LEVELS, OBSTACLES } = require("../js/levels.js");
  const want = process.argv.slice(2).map(Number).filter(Boolean);
  const pad = function (s, n) { s = String(s); while (s.length < n) s += " "; return s; };
  const lpad = function (s, n) { s = String(s); while (s.length < n) s = " " + s; return s; };
  let bad = 0, D1 = null, prev = null;
  const problems = [];
  console.log(" n  name             D        target   error    ratio   par moves dives traps choices doomed misled kinds");
  for (const def of LEVELS) {
    /* level 1 sets the curve, and each level's ratio needs the one before it */
    const show = !want.length || want.indexOf(def.n) >= 0;
    if (!show && def.n !== 1 && want.indexOf(def.n + 1) < 0) continue;
    let m;
    try { m = difficulty(def); } catch (e) { bad++; problems.push(e.message); console.log(lpad(def.n, 2) + "  " + pad(def.name, 16) + " " + e.message); prev = null; continue; }
    if (def.n === 1) D1 = m.D;
    const T = D1 === null ? null : target(D1, def.n), err = T === null ? null : m.D / T - 1, ratio = prev === null || def.n === 1 ? null : m.D / prev;
    const flags = [];
    if (err !== null && Math.abs(err) > BAND) flags.push("off its target by " + (err * 100).toFixed(2) + "%");
    if (ratio !== null && (ratio < RATIO[0] || ratio > RATIO[1])) flags.push("ratio " + ratio.toFixed(3) + " to the level before");
    if (m.a.unused) flags.push(m.a.unused + " floor cell(s) never used");
    m.rel.forEach(function (u) { if (!u.matters) flags.push(u.ch + "@" + u.cells.map(function (c) { return c.join(","); }).join(";") + " doesn't matter"); });
    const ob = OBSTACLES.filter(function (o) { return o.lv === def.n; })[0];
    if (ob && !m.rel.some(function (u) { return u.matters && KIND[u.ch] === ob.k; })) flags.push("its new obstacle (" + ob.name + ") doesn't matter");
    if (show) {
      const p = m.parts;
      console.log(lpad(def.n, 2) + "  " + pad(def.name, 16) + " " + pad(m.D.toFixed(2), 8) + " " + pad(T === null ? "-" : T.toFixed(2), 8) + " " +
        pad(err === null ? "-" : (err >= 0 ? "+" : "") + (err * 100).toFixed(2) + "%", 8) + " " + pad(ratio === null ? "-" : ratio.toFixed(3), 7) + " " +
        lpad(p.par, 3) + " " + lpad(p.moves, 5) + " " + lpad(p.phases, 5) + " " + lpad(p.traps, 5) + " " + lpad(p.choices, 7) + " " +
        lpad((p.doomed * 100).toFixed(1) + "%", 6) + " " + lpad(p.misled, 6) + " " + lpad(p.kinds, 5) + (flags.length ? "   !! " + flags.join("; ") : ""));
      if (flags.length) { bad++; problems.push("level " + def.n + " " + def.name + ": " + flags.join("; ")); }
    }
    prev = m.D;
  }
  if (bad) { console.log("\n" + bad + " level(s) off the curve or not sound:\n  " + problems.join("\n  ")); process.exitCode = 1; }
  else console.log("\nevery level within ±" + (BAND * 100) + "% of D₁ × " + STEP.toFixed(2) + "^(n−1), every step " + RATIO[0] + "–" + RATIO[1] + "× the one before (D₁ = " + D1.toFixed(2) + ")");
}
