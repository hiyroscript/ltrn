/* ---- tools/check-levels.js ----
   ============================================================================
   Checks js/levels.js against RULES:
     - every level compiles, is numbered in order, and brings in its obstacle on its card's level (OBSTACLES[].lv);
     - its sol reaches the chest through RULES.move, every swipe doing something, filling exactly par cells;
     - from level 3 on, the first swipe isn't forced: at least two swipes from the start do something and live;
     - par and sol are what the optimal solver (tools/solve.js) finds;
     - every DEMOS scene (the new-obstacle cards' previews) plays out as its card says, in 1 to 3 swipes;
     - the HOME_DEMO loop runs cleanly: every swipe does something, nothing dies, and the last swipe opens the chest.

   node tools/check-levels.js
   ========================================================================== */
"use strict";
const R = require("../js/rules.js");
const { LEVELS, OBSTACLES, DEMOS, HOME_DEMO } = require("../js/levels.js");
const { solve } = require("./solve.js");
const T = R.T;

let bad = 0;
function fail(what, msg) { bad++; console.log("FAIL  " + what + ": " + msg); }

/* the map kinds each obstacle is made of */
const KINDS = {
  laser: [T.LASER], spike: [T.SPIKE], ward: [T.WARD], goo: [T.GOO], crumble: [T.CRUMBLE], key: [T.KEY, T.GATE],
  pulse: [T.PULSE], eye: [T.EYE], oneway: [T.OW], switch: [T.SWITCH, T.RED, T.BLUE], portal: [T.PORTAL], null: [T.NULL],
  magnet: [T.MAGNET], gem: [T.GEM], saw: [T.TRACK]
};
function hasKind(L, ks) { for (let i = 0; i < L.N; i++) if (ks.indexOf(L.kind[i]) >= 0) return true; return false; }

/* play moves, returning each step: { d, ev (null: the swipe did nothing), st (after) } */
function trace(L, moves) {
  let st = R.newState(L);
  const out = [];
  for (const ch of moves) {
    const s1 = R.clone(st), ev = R.move(L, s1, R.DN.indexOf(ch));
    if (ev) st = s1;
    out.push({ d: ch, ev: ev, st: st });
  }
  return out;
}
const evs = function (tr) { return [].concat.apply([], tr.map(function (s) { return s.ev || []; })); };
const has = function (tr, k) { return evs(tr).some(function (e) { return e.k === k; }); };
const end = function (tr) { return tr[tr.length - 1].st; };
const bumped = function (tr) { return tr.some(function (s) { return !s.ev; }); };
/* did a dash cross a cell of this kind (and live)? */
const crossed = function (L, tr, kind) {
  return tr.some(function (s) { return s.ev && s.ev.some(function (e) { return e.k === "dash" && L.kind[e.c] === kind; }) && !s.st.dead; });
};

/* what each card's preview has to show (the card's own words in the comment) */
const EXPECT = {
  /* dash into it and you're zapped */
  laser: function (L, tr) { return end(tr).dead === "laser" || "should end zapped by the laser"; },
  /* standing on any face of it, or running along it, ends the run */
  spike: function (L, tr) { return end(tr).dead === "spike" || "should end on the spikes"; },
  /* you can't dive through it; you can still stand on it */
  ward: function (L, tr) { return (bumped(tr) && !end(tr).dead) || "a swipe into the ward should do nothing"; },
  /* a dash that runs into goo stops right there */
  goo: function (L, tr) { return (has(tr, "goo") && end(tr).won) || "should stop in the goo, then reach the chest"; },
  /* collapses into open floor the moment you let go */
  crumble: function (L, tr) { return (has(tr, "crumble") && end(tr).won) || "should collapse a block, then reach the chest"; },
  /* run over the key and every gate opens */
  key: function (L, tr) { return (has(tr, "key") && end(tr).won) || "should take the key, then reach the chest through a gate"; },
  /* on for one move, off for the next */
  pulse: function (L, tr) { return (crossed(L, tr, T.PULSE) && end(tr).won) || "should slide through an off pulse laser to the chest"; },
  /* never end a move in its sight */
  eye: function (L, tr) { return end(tr).dead === "seen" || "should end seen by the sentry"; },
  /* dive through it only the way its arrows point */
  oneway: function (L, tr) { return (bumped(tr) && has(tr, "phase") && end(tr).won) || "should bump the wrong way, dive the right way, reach the chest"; },
  /* landing on the switch stops you and swaps the blocks */
  switch: function (L, tr) { return (has(tr, "switch") && end(tr).won) || "should hit the switch, then reach the chest through an opened block"; },
  /* enter one and you come out of its twin */
  portal: function (L, tr) { return (has(tr, "warp") && end(tr).won) || "should warp, then reach the chest"; },
  /* inside the field you can't dive */
  null: function (L, tr) { return (bumped(tr) && L.kind[end(tr).c] === T.NULL && !end(tr).dead) || "a dive out of the null field should do nothing"; },
  /* it pulls you straight across onto its face */
  magnet: function (L, tr) { return (has(tr, "pull") && has(tr, "hold") && end(tr).won) || "should be pulled onto the magnet, then reach the chest"; },
  /* the chest stays sealed until you have taken every shard */
  gem: function (L, tr) { return (has(tr, "gem") && end(tr).won) || "should take the shards, then open the chest"; },
  /* one cell for every move you make */
  saw: function (L, tr) { return end(tr).dead === "saw" || "should be cut by the saw"; }
};

/* ---------------- levels ---------------- */
LEVELS.forEach(function (def, i) {
  const what = "level " + def.n + " " + def.name;
  let L;
  try { L = R.compile(def); } catch (e) { fail(what, e.message); return; }
  if (def.n !== i + 1) fail(what, "numbered " + def.n + " at position " + (i + 1));
  const ob = OBSTACLES.filter(function (o) { return o.lv === def.n; })[0];
  if (ob && !hasKind(L, KINDS[ob.k])) fail(what, "brings in " + ob.name + " but has none");
  for (const o of OBSTACLES) if (o.lv > def.n && hasKind(L, KINDS[o.k])) fail(what, "has " + o.name + " before level " + o.lv + " brings it in");
  const tr = trace(L, def.sol), st = end(tr);
  if (tr.some(function (s) { return !s.ev; })) fail(what, "a swipe of sol " + def.sol + " does nothing");
  else if (!st.won) fail(what, "sol " + def.sol + " doesn't reach the chest" + (st.dead ? " (" + st.dead + ")" : ""));
  else if (st.used !== def.par) fail(what, "sol fills " + st.used + " cells, par is " + def.par);
  if (def.n >= 3) {
    const s0 = R.newState(L);
    let live = 0;
    for (let d = 0; d < 4; d++) { const s1 = R.clone(s0), ev = R.move(L, s1, d); if (ev && !s1.dead) live++; }
    if (live < 2) fail(what, "only " + live + " first swipe(s) do something and live (2 or more from level 3 on)");
  }
  const r = solve(def);
  if (r.gaveUp) fail(what, "the solver gave up");
  else if (r.par === null) fail(what, "the solver finds no solution");
  else if (r.par !== def.par || r.sol !== def.sol) fail(what, "the solver says par " + r.par + " sol " + r.sol + ", levels.js par " + def.par + " sol " + def.sol);
});

/* ---------------- obstacle cards ---------------- */
for (const o of OBSTACLES) {
  const D = DEMOS[o.k], what = "demo " + o.k;
  if (!D) { fail(what, "missing"); continue; }
  let L;
  try { L = R.compile(Object.assign({ name: "demo " + o.k }, D)); } catch (e) { fail(what, e.message); continue; }
  if (!hasKind(L, KINDS[o.k])) fail(what, "doesn't show its obstacle");
  if (D.sol.length < 1 || D.sol.length > 3) fail(what, "takes " + D.sol.length + " swipes (1 to 3)");
  const tr = trace(L, D.sol), r = EXPECT[o.k](L, tr);
  if (r !== true) fail(what, r + " (sol " + D.sol + ")");
  /* nothing after the run is over: the preview would just stand there */
  const over = tr.findIndex(function (s) { return s.st.dead || s.st.won; });
  if (over >= 0 && over < tr.length - 1) fail(what, "goes on after the run is over");
}

/* ---------------- home demo ---------------- */
(function () {
  const what = "home demo";
  let L;
  try { L = R.compile(HOME_DEMO); } catch (e) { fail(what, e.message); return; }
  const tr = trace(L, HOME_DEMO.loop);
  for (let i = 0; i < tr.length; i++) {
    const s = tr[i];
    if (!s.ev) { fail(what, "swipe " + (i + 1) + " (" + s.d + ") does nothing"); break; }
    if (s.st.dead) { fail(what, "swipe " + (i + 1) + " (" + s.d + ") ends the run: " + s.st.dead); break; }
    if (s.st.won && i < tr.length - 1) { fail(what, "opens the chest at swipe " + (i + 1) + " of " + tr.length); break; }
  }
  if (!end(tr).won) fail(what, "the loop doesn't end at the chest");
})();

console.log(bad ? bad + " problem(s)" : "all " + LEVELS.length + " levels, " + Object.keys(DEMOS).length + " demos and the home demo check out");
if (bad) process.exitCode = 1;
