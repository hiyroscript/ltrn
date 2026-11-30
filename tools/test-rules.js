/* ---- tools/test-rules.js ----
   ============================================================================
   Tests for RULES (js/rules.js): the dash's slide (it doesn't stop at gaps beside it, stops at a wall ahead, works away
   from the wall too, and where its feet and facing end up), phasing, the trail, and one regression test or more for
   every obstacle. Every map here is tiny and drawn with the game's own map characters.

   node tools/test-rules.js
   ========================================================================== */
"use strict";
const R = require("../js/rules.js");
const U = 0, RT = 1, D = 2, LT = 3;

let passed = 0, failed = 0, cur = "";
function test(name, fn) {
  cur = name;
  try { fn(); passed++; } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e && e.message || e)); }
}
function eq(got, want, what) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) throw new Error((what || "value") + ": got " + g + ", want " + w);
}
function ok(v, what) { if (!v) throw new Error(what || "expected true"); }

/* compile a map, then play moves ("URDL"); each move must do something unless it is written in lower case, which
   means "this swipe must do nothing" */
function play(map, moves, opt) {
  const L = R.compile(Object.assign({ name: cur, map: map }, opt || {})), st = R.newState(L), evs = [];
  for (const ch of moves || "") {
    const d = R.DN.indexOf(ch.toUpperCase()), ev = R.move(L, st, d);
    if (ch === ch.toLowerCase()) { if (ev) throw new Error("move " + ch + " should do nothing"); continue; }
    if (!ev) throw new Error("move " + ch + " did nothing (state at " + xy(L, st.c) + ")");
    evs.push(ev);
  }
  return { L: L, st: st, evs: evs, last: evs[evs.length - 1] || [] };
}
function xy(L, c) { return [c % L.W, (c / L.W) | 0]; }
function pos(g) { return xy(g.L, g.st.c); }
function cell(L, x, y) { return y * L.W + x; }
function painted(g, x, y) { return R.painted(g.L, g.st, cell(g.L, x, y)); }
function kinds(ev) { return ev.map(function (e) { return e.k; }); }

/* ---------------- the slide ---------------- */
test("a dash doesn't stop where the wall beside it has a gap", function () {
  const g = play([
    "#########",
    "#S......#",
    "###.#.###",
    "###C#####"], "R");
  eq(pos(g), [7, 1], "stop");
  eq(g.st.used, 7, "cells filled");
  eq(g.last.filter(function (e) { return e.k === "dash" && e.air; }).map(function (e) { return xy(g.L, e.c); }), [[3, 1], [5, 1]], "cells crossed in the air");
});
test("a dash stops when the next cell ahead is a wall, in the middle of a room", function () {
  const g = play([
    "#######",
    "#.....#",
    "#..#..#",
    "#.....#",
    "#..S..#",
    "##C####"], "U");
  eq(pos(g), [3, 3], "stops under the wall cell in the room");
  eq(g.st.a, U, "feet on the wall it hit");
});
test("the grid's edge stops a dash like a wall", function () {
  const g = play(["C#S..."], "R");
  eq(pos(g), [5, 0], "stop at the edge");
  eq(g.st.a, D, "feet still on the edge below");
});
test("a dash works away from the wall it stands on", function () {
  const g = play([
    "#######",
    "#.....#",
    "#.....#",
    "#..S..#",
    "####C##"], "U");
  eq(pos(g), [3, 1], "slid up to the ceiling");
  eq(g.st.used, 3, "cells filled");
  eq([g.st.a, g.st.f], [U, RT], "feet on the ceiling, facing unchanged");
  eq(kinds(g.last).indexOf("plant") >= 0, true, "plants on the far wall");
});
test("feet and facing: along its wall, still beside it at the stop -> feet stay, facing the dash", function () {
  const g = play([
    "#######",
    "#.....#",
    "#.....#",
    "#S....#",
    "####C##"], "R");
  eq(pos(g), [5, 3]);
  eq([g.st.a, g.st.f], [D, RT]);
  eq(kinds(g.last).indexOf("plant"), -1, "no plant");
});
test("feet and facing: along its wall, wall gone at the stop -> feet on the wall it hit, facing away from the old wall", function () {
  const g = play([
    "#######",
    "#.....#",
    "#S....#",
    "###...#",
    "####C##"], "R");
  eq(pos(g), [5, 2]);
  eq([g.st.a, g.st.f], [RT, U]);
  const L2 = play([
    "#######",
    "#....S#",
    "#.....#",
    "####C##"], "D", { sa: "U", sf: "L" });
  eq(pos(L2), [5, 2]);
  eq([L2.st.a, L2.st.f], [D, LT], "a leap down from the ceiling keeps its facing");
});
test("a dash along the ceiling holds the ceiling", function () {
  const g = play([
    "#######",
    "#S....#",
    "#.....#",
    "####C##"], "R", { sa: "U", sf: "R" });
  eq(pos(g), [5, 1]); eq([g.st.a, g.st.f], [U, RT]);
});
test("a swipe into a wall with nothing behind it does nothing; wrap and turn are gone", function () {
  const g = play([
    "#####",
    "#S..#",
    "#.###",
    "#.#C#",
    "#####"], "Rr");
  eq(pos(g), [3, 1]);
  const h = play([
    "#####",
    "#...#",
    "#.#.#",
    "#S#C#",
    "#####"], "llU");
  eq(pos(h), [1, 1], "swiping away from the floor in a 1-wide shaft slides up it, no turn onto a wall in front");
  const w = play([
    "#######",
    "#S...##",
    "##.####",
    "##..C##",
    "#######"], "R");
  eq(pos(w), [4, 1], "slides past the edge instead of wrapping round it");
});
test("a dash paints its starting cell and every cell it enters", function () {
  const g = play([
    "######",
    "#S...#",
    "####C#",
    "######"], "R");
  for (let x = 1; x <= 4; x++) ok(painted(g, x, 1), "cell " + x + " painted");
  eq(g.st.used, 4);
});
test("entering a painted cell ends the run", function () {
  const g = play([
    "#######",
    "#S....#",
    "#.....#",
    "####C##"], "RL");
  eq(g.st.dead, "trail");
});

/* ---------------- phasing ---------------- */
test("phase: through one wall, landing on the far side with its feet on it, no trail", function () {
  const g = play([
    "#######",
    "#S.#..#",
    "#####C#",
    "#######"], "RR");
  eq(pos(g), [4, 1]); eq(g.st.a, LT, "feet on the wall it came through");
  ok(!painted(g, 4, 1), "the landing cell isn't painted");
  ok(kinds(g.last).indexOf("dive") >= 0 && kinds(g.last).indexOf("phase") >= 0, "dive + phase events");
});
test("phase: through several wall cells in a row", function () {
  const g = play([
    "########",
    "#S###..#",
    "######C#",
    "########"], "R");
  eq(pos(g), [5, 1]);
});
test("phase: into the wall it stands on, and the facing rule there", function () {
  const g = play([
    "#####",
    "#S..#",
    "#####",
    "#..C#",
    "#####"], "D");
  eq(pos(g), [1, 3]); eq([g.st.a, g.st.f], [U, RT]);
});
test("phase: nothing behind the wall -> nothing", function () {
  play([
    "#####",
    "#S.C#",
    "#####"], "ud");
});
test("phase: landing on a painted cell ends the run", function () {
  const g = play([
    "#######",
    "#S....#",
    "#######",
    "#.....#",
    "###C###",
    "#######"], "RDLU");
  eq(g.st.dead, "trail", "dove back up onto its own trail");
  eq(pos(g), [1, 1]);
});
test("phase: a phase landing still triggers the cell it lands on (the chest)", function () {
  const g = play([
    "#####",
    "#S#C#",
    "#####"], "R");
  eq(g.st.won, true, "phased onto the chest");
  eq(g.st.used, 0, "and filled nothing");
});

/* ---------------- obstacles ---------------- */
test("laser: sliding into it zaps you", function () {
  const g = play(["#######", "#S..-C#", "#######"], "R");
  eq(g.st.dead, "laser"); eq(pos(g), [4, 1]);
});
test("laser: phasing past it is fine", function () {
  const g = play(["########", "#S.#-..#", "######C#", "########"], "RR");
  eq(g.st.dead, "laser", "a phase landing on a beam zaps you too");
  const h = play(["########", "#S.#.-.#", "######C#", "########"], "RR");
  eq(pos(h), [4, 1]); eq(h.st.dead, null);
});
test("spike: running along its face kills", function () {
  const g = play(["#######", "#S...C#", "###^###", "#######"], "R");
  eq(g.st.dead, "spike"); eq(pos(g), [3, 1]);
});
test("spike: stopping against it (planting on it) kills", function () {
  const g = play(["#######", "#S....^", "##.####", "##C####"], "R");
  eq(pos(g), [5, 1]); eq(g.st.dead, null, "the floor is still under it");
  const h = play(["#######", "#S....^", "#####.#", "##C####"], "R");
  eq(h.st.dead, "spike", "the floor ends, so it plants on the spike ahead");
});
test("spike: passing with a spike over its head is safe", function () {
  const g = play(["#######", "###^###", "#S...C#", "#######"], "R");
  eq(g.st.won, true);
});
test("ward: can't be phased; can be stood on and slid along", function () {
  play(["#######", "#S.X.C#", "#######"], "Rr");
  const g = play(["#######", "#S...C#", "#XXXXX#", "#######"], "R");
  eq(g.st.won, true);
});
test("goo: a dash that runs into goo stops there", function () {
  const g = play(["########", "#S.g..C#", "########"], "R");
  eq(pos(g), [3, 1]); ok(kinds(g.last).indexOf("goo") >= 0);
  const h = play(["########", "#S.g..C#", "########"], "RR");
  eq(h.st.won, true, "and the next dash goes on");
});
test("goo: stopped in the air, it grabs the nearest wall", function () {
  const g = play([
    "########",
    "####.###",
    "#S.g..C#",
    "###.####",
    "########"], "R");
  eq(pos(g), [3, 2]); eq(g.st.a, U, "regrips onto the only wall there: the ceiling");
  ok(kinds(g.last).indexOf("regrip") >= 0);
  const f = play([
    "#########",
    "#.......#",
    "#.......#",
    "#S.g...C#",
    "##.....##",
    "#########"], "R");
  eq(f.st.dead, "fall", "nothing to hold on to");
});
test("crumble: holds you, collapses when you let go, and becomes floor", function () {
  const g = play([
    "########",
    "#S..%..#",
    "###.##.#",
    "#C.....#",
    "########"], "RD");
  eq(g.st.crumb, 1, "planted on it, then let go of it");
  ok(!R.solid(g.L, g.st, cell(g.L, 4, 1)), "it is floor now");
  const h = play([
    "########",
    "#S..%..#",
    "###.##.#",
    "#C.....#",
    "########"], "RDRUL");
  eq(h.st.dead, "trail", "slid through the hole it left, into its own trail");
  eq(pos(h), [3, 1]);
});
test("crumble: a slide along a row of crumbles collapses each one behind it", function () {
  const g = play(["######", "#S..C#", "##%%##", "######"], "R");
  eq(g.st.won, true); eq(g.st.crumb, 3, "both collapsed as it let go of them");
});
test("key and gates: gates are solid and can't be phased; the key opens them, even mid-slide", function () {
  play(["########", "#S.G..C#", "########"], "Rr");
  const g = play(["#########", "#S.k.G.C#", "#########"], "R");
  eq(g.st.won, true, "picked up the key and slid on through the opened gate");
});
test("key: the gate under it opens as it takes the key -> it plants on the wall ahead instead", function () {
  const g = play([
    "#######",
    "#.....#",
    "#S..k##",
    "###GG##",
    "###..C#",
    "#######"], "R");
  eq(pos(g), [4, 2]); ok(g.st.key === 1);
  eq(g.st.a, RT, "feet on the wall it hit, the gate below being open now");
  ok(kinds(g.last).indexOf("plant") >= 0);
});
test("pulse laser: deadly when on, safe when off; stopping on one that turns on kills late", function () {
  const g = play(["#######", "#S.~.C#", "#######"], "R");
  eq(g.st.dead, "laser", "~ is on during move 0");
  const h = play(["#######", "#S.=.C#", "#######"], "R");
  eq(h.st.won, true, "= is off during move 0");
  const k = play(["######", "#S.~##", "###C##", "######"], "R");
  eq(k.st.dead, "laser", "entered on move 0 when on");
  const m = play(["######", "#S.=##", "######", "#C...#", "######"], "R");
  ok(m.last[m.last.length - 1].late, "stopped on = (off), it turned on as the clock ticked");
});
test("sentry: passing through its sight is fine, ending a move in it kills", function () {
  const g = play(["########", "#S....C#", "###E####", "########"], "R");
  eq(g.st.won, true);
  const h = play(["########", "#S.g..C#", "###E####", "########"], "R");
  eq(h.st.dead, "seen");
});
test("one-way wall: phase only the way its arrows point", function () {
  const g = play(["#######", "#S.R.C#", "#######"], "RRR");
  eq(g.st.won, true);
  play(["#######", "#S.L.C#", "#######"], "Rr");
});
test("switch: entering it stops you and swaps the blocks", function () {
  const g = play(["#########", "#S.w.rC.#", "#########"], "R");
  eq(pos(g), [3, 1]); eq(g.st.sw, 1);
  const h = play(["#########", "#S.w.rC.#", "#########"], "RR");
  eq(h.st.won, true);
  const b = play(["#########", "#S.w.b..#", "#####C###", "#########"], "R");
  eq(b.st.sw, 1); ok(R.solid(b.L, b.st, cell(b.L, 5, 1)), "teal closed");
});
test("portals: entering one puts you at its twin, which leaves no trail", function () {
  const g = play(["#######", "#S.p..#", "#######", "#.p..C#", "#######"], "R");
  eq(pos(g), [2, 3]); ok(!painted(g, 2, 3), "no trail out of the twin");
  const h = play(["#######", "#S.p..#", "#######", "#.p..C#", "#######"], "RR");
  eq(h.st.won, true);
});
test("null field: no phasing out of it or into it", function () {
  play(["########", "#S.n#.C#", "########"], "Rr");
  play(["########", "#S.#n.C#", "########"], "Rr");
});
test("magnet: entering its line pulls you onto its face, painting the cells on the way", function () {
  const g = play([
    "#######",
    "#..M.C#",
    "#.....#",
    "#S....#",
    "#######"], "R");
  eq(pos(g), [3, 2]); eq(g.st.a, U, "held on the magnet's face");
  ok(painted(g, 3, 2) && painted(g, 3, 3), "painted the way up");
});
test("magnet: sliding along its face holds you there", function () {
  const g = play([
    "########",
    "#S....C#",
    "###M####",
    "########"], "R");
  eq(pos(g), [3, 1]);
  ok(kinds(g.last).indexOf("hold") >= 0);
});
test("light shards: the chest stays sealed until every shard is taken", function () {
  const g = play(["########", "#S.C.*.#", "########"], "R");
  eq(g.st.won, false, "passed the sealed chest"); eq(pos(g), [6, 1]);
  const h = play(["########", "#S.*.*C#", "########"], "R");
  eq(h.st.won, true);
});
test("saw: it steps one cell a move; meeting it kills, and so does stopping where it goes", function () {
  const g = play(["#######", "#S....#", "###o###", "###s###", "###o###", "#..C..#", "#######"], "R");
  eq(g.st.dead, null, "the saw is two cells below the corridor");
  const m = play(["########", "#S..s.C#", "########"], "R");
  eq(m.st.dead, "saw", "slid into it");
  const h = play(["#######", "####o##", "####s##", "#S..o##", "#C#####", "#######"], "R");
  eq(pos(h), [4, 3]); eq(h.st.dead, "saw", "stopped where it was going");
  ok(h.last[h.last.length - 1].late, "a late death, on the tick");
});
test("stars: bands from par", function () {
  eq(R.starsFor(6, 6), 4); eq(R.starsFor(6, 8), 3); eq(R.starsFor(6, 10), 2); eq(R.starsFor(6, 11), 1);
});

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exitCode = 1;
