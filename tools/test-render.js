/* ---- tools/test-render.js ----
   ============================================================================
   Tests for where RENDER (js/render.js) draws the stickman among the tall walls. The rule they guard: the stickman
   must never look as if it stands on a roof (a wall's top). It is drawn halfway down the walls (STAND) by
   RENDER.standAt: on the middle of a wall face that turns towards the viewer, and on the wall's edge where the face
   turns away, never moved onto the wall's top.

   Nothing here depends on what the levels look like. Every check runs on every map there is (LEVELS, every DEMOS
   card, HOME_DEMO) and on a few hundred random mazes besides, at the layouts the game uses (phone, desktop, the home
   strip, a card's preview) and at random sizes and offsets. So a level that is redrawn, added or removed is checked
   the same way, and a change to the drawing that brings the roofs back fails here.

     - every place the stickman could stand, in every map and layout: its feet are never drawn moved onto the wall
       under them, and on a ceiling they still go down the face, off its edge;
     - the real view (RENDER.create, with no canvas), playing every level's sol, every card and the home loop, frame
       by frame: wherever V.figAt (what drawFig draws) puts the stickman, its feet are not on the wall's top; and
       whenever it stands still, it stands on a wall.

   node tools/test-render.js
   ========================================================================== */
"use strict";
global.RULES = require("../js/rules.js");
const R = global.RULES, RENDER = require("../js/render.js");
const { LEVELS, DEMOS, HOME_DEMO } = require("../js/levels.js");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e && e.message || e)); }
}
const EPS = 1e-6;   /* css px */

/* a small seeded random, so a failure can be run again */
let seed = 20261201;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function irnd(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }

/* a random maze that compiles: walls round the edge, random walls inside, a start (beside a wall, as RULES needs)
   and a chest on open cells */
function randomMap(W, H) {
  for (;;) {
    const g = [];
    for (let y = 0; y < H; y++) { g.push([]); for (let x = 0; x < W; x++) g[y].push(x === 0 || y === 0 || x === W - 1 || y === H - 1 || rnd() < 0.38 ? "#" : "."); }
    const open = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (g[y][x] === ".") open.push([x, y]);
    if (open.length < 2) continue;
    const s = open.splice(irnd(0, open.length - 1), 1)[0], c = open[irnd(0, open.length - 1)];
    g[s[1]][s[0]] = "S"; g[c[1]][c[0]] = "C";
    const map = g.map(function (r) { return r.join(""); });
    try { R.compile({ name: "random", map: map }); return map; } catch (e) { /* try another */ }
  }
}

const maps = [];
LEVELS.forEach(function (D, i) { maps.push({ name: "level " + (i + 1), def: D, seq: D.sol, game: true }); });
for (const k in DEMOS) maps.push({ name: "card " + k, def: DEMOS[k], seq: DEMOS[k].sol, card: true });
maps.push({ name: "home demo", def: HOME_DEMO, seq: HOME_DEMO.loop, home: true });
for (let i = 0; i < 300; i++) { const W = irnd(4, 30), H = irnd(3, 30); maps.push({ name: "random maze " + i + " (" + W + "x" + H + ")", def: { name: "r" + i, map: randomMap(W, H) } }); }

/* a view of a map with no canvas behind it, laid out like the game (as js/game.js does) */
function view(L, layout, maxCell) {
  const V = RENDER.create({ getContext: function () { return {}; } }, { maxCell: maxCell });
  V.w = layout.w; V.h = layout.h; V.shakeOn = false;
  V.setLevel(L, R.newState(L)); V.setArea(layout.area(L));
  return V;
}
const LAYOUTS = [
  { name: "phone game", w: 390, h: 844, area: function () { return { x: 13, y: 104, w: 364, h: 716 }; } },
  { name: "desktop game", w: 1440, h: 900, area: function () { return { x: 32, y: 96, w: 1376, h: 780 }; } },
  { name: "home strip", w: 390, h: 844, area: function (L) { const cs = Math.min(44, Math.floor(390 / (L.W - 0.6))); return { x: (390 - cs * L.W) / 2, y: 600, w: cs * L.W, h: cs * L.H }; }, max: 44 },
  { name: "card preview", w: 240, h: 153, area: function () { return { x: 6, y: 6, w: 228, h: 141 }; }, max: 40 }
];
function randomLayout() {
  const w = irnd(200, 2600), h = irnd(200, 1600);
  return { name: "random " + w + "x" + h, w: w, h: h, area: function () { const x = irnd(0, w / 3), y = irnd(0, h / 3); return { x: x, y: y, w: irnd(60, w - x), h: irnd(60, h - y) }; } };
}

/* how far a point drawn at (dx, dy) for an anchor (x, y) has moved into the wall under it (its "up" is th): the
   move's part along -up. 0 or less: on the wall's edge or off it, down a face; more: onto the wall's top */
function intoWall(x, y, dx, dy, th) { return -((dx - x) * Math.cos(th) + (dy - y) * Math.sin(th)); }

test("every place it could stand, in every map and layout: never on a wall's top", function () {
  let spots = 0, ceilings = 0;
  const bad = [];
  for (const mp of maps) {
    const L = R.compile(mp.def);
    const layouts = mp.game ? LAYOUTS.slice(0, 2) : mp.card ? [LAYOUTS[3]] : mp.home ? [LAYOUTS[2]] : [];
    for (let i = 0; i < 3; i++) layouts.push(randomLayout());
    for (const lay of layouts) {
      const V = view(L, lay, lay.max || 64);
      for (let c = 0; c < L.N; c++) for (let a = 0; a < 4; a++) {
        /* standing in cell c on the wall in direction a (whatever is there: every cell edge, so every map) */
        const x = V.ox + (c % L.W + 0.5 + R.DX[a] / 2) * V.cs, y = V.oy + (((c / L.W) | 0) + 0.5 + R.DY[a] / 2) * V.cs;
        const th = Math.atan2(-R.DY[a], -R.DX[a]), q = RENDER.standAt(V, x, y, th);
        spots++;
        const into = intoWall(x, y, q[0], q[1], th);
        if (into > EPS) bad.push(mp.name + ", " + lay.name + ": cell " + (c % L.W) + "," + ((c / L.W) | 0) + " on the wall " + "URDL"[a] + " of it, " + (into / V.cs).toFixed(3) + " cell onto its top");
        /* on a ceiling the face turns towards the viewer: it stands down the face, not on its edge */
        if (a === 0) {
          ceilings++;
          const down = -into, want = 0.25 * RENDER.STAND * (1 - V.deep) * (V.vpy - y);
          if (down < want - EPS) bad.push(mp.name + ", " + lay.name + ": cell " + (c % L.W) + "," + ((c / L.W) | 0) + " on a ceiling, only " + (down / V.cs).toFixed(3) + " cell down its face");
        }
      }
    }
  }
  if (bad.length) throw new Error(bad.length + " of " + spots + " places, e.g.\n      " + bad.slice(0, 8).join("\n      "));
  console.log("      " + spots + " places checked (" + ceilings + " on ceilings), in " + maps.length + " maps");
});

test("the real view, playing every level, card and the home loop frame by frame: never on a wall's top", function () {
  let frames = 0, still = 0;
  const bad = [];
  for (const mp of maps) {
    if (!mp.seq) continue;
    for (const lay of mp.game ? LAYOUTS.slice(0, 2) : mp.card ? [LAYOUTS[3]] : [LAYOUTS[2]]) {
      const L = R.compile(mp.def), V = view(L, lay, lay.max || 64);
      let st = R.newState(L), t = 1;
      const look = function () {
        const p = V.figAt(); if (!p) return;
        frames++;
        const into = intoWall(p.x, p.y, p.dx, p.dy, p.th);
        if (into > EPS) bad.push(mp.name + ", " + lay.name + ", " + (V.busy() ? "moving" : "standing") + ": " + (into / V.cs).toFixed(3) + " cell onto a wall's top");
        if (V.busy() || st.dead || st.won) return;   /* a run's end leaves it where it was hit, or on the chest */
        /* standing still: on a wall, its anchor on the edge between its cell and that wall */
        still++;
        const ux = Math.cos(p.th), uy = Math.sin(p.th), gx = Math.floor((p.x - ux * 0.25 * V.cs - V.ox) / V.cs), gy = Math.floor((p.y - uy * 0.25 * V.cs - V.oy) / V.cs);
        const under = gx < 0 || gy < 0 || gx >= L.W || gy >= L.H || R.solid(L, V.vs, gy * L.W + gx);
        if (!under) bad.push(mp.name + ", " + lay.name + ": standing still with no wall under its feet");
      };
      const tick = function () { t += 1 / 60; V.tick(1 / 60, t); look(); };
      for (let i = 0; i < 10; i++) tick();
      for (const ch of mp.seq) {
        const d = R.DN.indexOf(ch), s1 = R.clone(st), ev = R.move(L, s1, d);
        if (!ev) { V.bump(d); for (let i = 0; i < 12; i++) tick(); continue; }
        V.play(st, ev, s1); st = s1;
        for (let g = 0; V.busy() && g < 1200; g++) tick();
        for (let i = 0; i < 12; i++) tick();
        if (st.dead || st.won) break;
      }
    }
  }
  if (bad.length) throw new Error(bad.length + " frames, e.g.\n      " + bad.slice(0, 8).join("\n      "));
  console.log("      " + frames + " frames checked (" + still + " standing still)");
});

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exitCode = 1;
