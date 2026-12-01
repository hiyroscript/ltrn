/* ---- tools/infinite-check.js ----
   ============================================================================
   Checks Infinite Light's maze generator: for each difficulty it makes a run of mazes with GEN.make (js/gen.js, the
   very code the game runs in its worker), from fixed seeds so the run is the same every time, and checks every maze
   against the rules the levels are held to, measured again from scratch:
     - its map compiles, its sol plays through RULES.move to the chest filling exactly par cells, and the optimal
       solver (GEN.solve) finds that par and that sol;
     - its D (GEN.difficulty: the whole state graph, at the levels' own state limit) is what the generator measured,
       and within ±2% of its difficulty's target (D of level 10, 20 or 25, measured too), or within ±5% where the
       generator had to widen the band (the band column says which);
     - every obstacle matters, no floor is unused, beams are shaped right, at most 3 scraps of floor (7 pieces in all),
       at most 4 solid 3 × 3 masses, as much floor as the levels have (0.42 of the inside or more);
     - the start is on the floor, at least two first swipes do something and live, none opens the chest, and medium
       and hard mazes have at least one trap;
     - tools/test-render.js's checks pass on it: the stickman is never drawn on a wall's top, standing anywhere or
       playing the sol frame by frame, and its trail never shows on a wall's roof;
     - no two mazes of a difficulty's run are too alike (GEN.similar), nor like any of the 30 levels.
   It prints a table like tools/difficulty.js and exits non-zero if any maze fails.

   node tools/infinite-check.js              10 easy, 6 medium and 3 hard mazes
   node tools/infinite-check.js 4 2 1        that many of each
   ========================================================================== */
"use strict";
global.RULES = require("../js/rules.js");
const R = global.RULES, GEN = require("../js/gen.js");
const { standing, playing, trail } = require("./test-render.js");

/* how many mazes of each difficulty, and the seed each difficulty's run starts from (maze i gets SEED + i × 7919). The
   seeds are fixed so the run is the same every time; these were picked among a few so it takes a few minutes, as a
   test should (a run in the game, from random seeds, takes what it takes: see the README) */
const COUNT = [10, 6, 3], SEED = [20260101, 11011, 6006];
const want = process.argv.slice(2).map(Number);
const pad = function (s, n) { s = String(s); while (s.length < n) s += " "; return s; };
const lpad = function (s, n) { s = String(s); while (s.length < n) s = " " + s; return s; };

let bad = 0;
const problems = [];
for (let di = 0; di < 3; di++) {
  const n = want.length ? (want[di] | 0) : COUNT[di];
  if (!n) continue;
  const tg = GEN.target(di), name = GEN.DIFFS[di].k;
  console.log("\n" + name + ": " + n + " mazes aimed at level " + GEN.DIFFS[di].lv + "'s D = " + tg.D.toFixed(2));
  console.log(" #  name               size   D        error    band  par moves dives traps choices doomed kinds  states  tries   ms   obstacles");
  /* a run, as the game makes it: each maze unlike the ones before, the kinds not seen for a while favoured */
  const sigs = [], since = {}, names = [], made = [];
  for (let i = 0; i < n; i++) {
    const weights = {};
    for (const k of GEN.KINDS) weights[k] = Math.pow((since[k] === undefined ? 5 : since[k]) + 1, 2);
    const t0 = Date.now();
    const m = GEN.make({ diff: di, seed: SEED[di] + i * 7919, weights: weights, recent: sigs.slice(-3), avoid: sigs.slice(-50) });
    const ms = Date.now() - t0;
    for (const k of GEN.KINDS) since[k] = m.kinds.indexOf(k) >= 0 ? 0 : (since[k] === undefined ? 5 : since[k]) + 1;
    m.name = GEN.name(m.seed, names); names.push(m.name);
    const flags = check(m, di, tg, made);
    sigs.push(m.sig); made.push(m);
    const p = m.parts;
    console.log(lpad(i + 1, 2) + "  " + pad(m.name, 18) + " " + pad(m.map[0].length + "x" + m.map.length, 6) + " " + pad(m.D.toFixed(2), 8) + " " +
      pad((m.err >= 0 ? "+" : "") + (m.err * 100).toFixed(2) + "%", 8) + " " + pad("±" + Math.round(m.band * 100) + "%", 5) + " " +
      lpad(p.par, 3) + " " + lpad(p.moves, 5) + " " + lpad(p.phases, 5) + " " + lpad(p.traps, 5) + " " + lpad(p.choices, 7) + " " +
      lpad((p.doomed * 100).toFixed(1) + "%", 6) + " " + lpad(p.kinds, 5) + " " + lpad(m.states, 7) + " " + lpad(m.tries, 6) + " " + lpad(ms, 6) + "   " +
      m.kinds.join(",") + (flags.length ? "   !! " + flags.join("; ") : ""));
    if (flags.length) { bad++; problems.push(name + " maze " + (i + 1) + " (seed " + m.seed + "): " + flags.join("; ")); }
  }
}
if (bad) { console.log("\n" + bad + " maze(s) not sound:\n  " + problems.join("\n  ")); process.exitCode = 1; }
else console.log("\nevery maze solvable, within its band of its level's D, every obstacle mattering, no floor unused, drawn right, and unlike the others");

function check(m, di, tg, made) {
  const flags = [], def = { name: m.name, map: m.map, par: m.par, sol: m.sol };
  let L;
  try { L = R.compile(def); } catch (e) { return ["doesn't compile: " + e.message]; }
  /* the sol, played through the rules */
  let st = R.newState(L);
  for (const ch of m.sol) { const ev = R.move(L, st, R.DN.indexOf(ch)); if (!ev) { flags.push("a swipe of sol does nothing"); break; } }
  if (!st.won) flags.push("sol doesn't reach the chest" + (st.dead ? " (" + st.dead + ")" : ""));
  else if (st.used !== m.par) flags.push("sol fills " + st.used + " cells, par is " + m.par);
  const r = GEN.solve(def, { maxStates: GEN.MAX_STATES });
  if (r.par !== m.par || r.sol !== m.sol) flags.push("the solver says par " + r.par + " sol " + r.sol);
  /* the difficulty, measured again on the whole state graph */
  let d;
  try { d = GEN.difficulty(def); } catch (e) { flags.push(e.message); return flags; }
  if (Math.abs(d.D - m.D) > 1e-9) flags.push("measures D " + d.D.toFixed(3) + ", the generator said " + m.D.toFixed(3));
  const err = d.D / tg.D - 1;
  if (Math.abs(err) > Math.min(0.05, m.band) + 1e-12) flags.push("off its target by " + (err * 100).toFixed(2) + "% (band ±" + Math.round(m.band * 100) + "%)");
  if (d.a.unused) flags.push(d.a.unused + " floor cell(s) never used");
  d.rel.forEach(function (u) { if (!u.matters) flags.push(u.ch + "@" + u.cells.map(function (c) { return c.join(","); }).join(";") + " doesn't matter"); });
  if (di > 0 && d.a.traps < 1) flags.push("no trap");
  /* shape */
  if (GEN.misshapen(m.map)) flags.push("a beam with no wall at its ends");
  const parts = GEN.floorParts(m.map), scraps = parts.filter(function (c) { return c < 3; }).length;
  if (scraps > 3 || parts.length > 7) flags.push(parts.length + " pieces of floor, " + scraps + " of them scraps");
  if (GEN.lumps(m.map) > 4) flags.push(GEN.lumps(m.map) + " solid masses");
  if (GEN.openness(m.map) < 0.42) flags.push("only " + Math.round(GEN.openness(m.map) * 100) + "% floor");
  /* the start */
  if (L.sa !== 2) flags.push("the start isn't on the floor");
  const s0 = R.newState(L);
  let live = 0, win1 = false;
  for (let k = 0; k < 4; k++) { const s1 = R.clone(s0), ev = R.move(L, s1, k); if (ev && !s1.dead) live++; if (s1.won) win1 = true; }
  if (live < 2) flags.push("only " + live + " live first swipe(s)");
  if (win1) flags.push("one swipe opens the chest");
  /* drawn right: the stickman never on a wall's top, its trail never on a roof */
  const mp = [{ name: m.name, def: def, seq: m.sol, game: true }];
  const a = standing(mp), b = playing(mp), c = trail(mp);
  if (a.bad.length) flags.push("drawn on a wall's top: " + a.bad[0]);
  if (b.bad.length) flags.push("drawn on a wall's top while playing: " + b.bad[0]);
  if (c.bad.length) flags.push("trail on a roof: " + c.bad[0]);
  /* unlike the others and the levels */
  const sig = GEN.signature(m.map, m.sol);
  for (const o of made) if (GEN.similar(sig, o.sig)) flags.push("too like " + o.name + " (" + GEN.likeness(sig, o.sig).toFixed(2) + ")");
  GEN.levelSignatures().forEach(function (o, i) { if (GEN.similar(sig, o)) flags.push("too like level " + (i + 1)); });
  return flags;
}
