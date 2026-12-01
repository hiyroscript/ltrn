/* ---- tools/test-render.js ----
   ============================================================================
   Tests for where RENDER (js/render.js) draws the stickman and its trail among the tall walls. The rule they guard:
   neither may ever look as if it is on a roof (a wall's top). It is drawn halfway down the walls (STAND) by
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
       whenever it stands still, it stands on a wall;
     - the trail, painted on the floor: the real drawing code (V.testTrail) run on a stand-in for the canvas that
       records geometry, with every open cell painted, in every map and layout: no point on a wall's roof is both
       painted and inside the clips, and the paint is seen on the floor.

   standing(maps), playing(maps) and trail(maps) are exported, so tools/infinite-check.js runs the same checks on
   Infinite Light's generated mazes.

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

/* every map there is: the levels (played at the game's layouts), the cards, the home strip and 300 random mazes. A map
   is { name, def, seq (the moves to play, if any), game / card / home (which layouts it is seen at) } */
function allMaps() {
  const maps = [];
  LEVELS.forEach(function (D, i) { maps.push({ name: "level " + (i + 1), def: D, seq: D.sol, game: true }); });
  for (const k in DEMOS) maps.push({ name: "card " + k, def: DEMOS[k], seq: DEMOS[k].sol, card: true });
  maps.push({ name: "home demo", def: HOME_DEMO, seq: HOME_DEMO.loop, home: true });
  for (let i = 0; i < 300; i++) { const W = irnd(4, 30), H = irnd(3, 30); maps.push({ name: "random maze " + i + " (" + W + "x" + H + ")", def: { name: "r" + i, map: randomMap(W, H) } }); }
  return maps;
}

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

/* the checks, each over a list of maps (tools/infinite-check.js runs them on Infinite Light's mazes too): what they
   found wrong (bad) and how much they looked at */
function standing(maps) {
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
  return { bad: bad, spots: spots, ceilings: ceilings };
}

function playing(maps) {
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
  return { bad: bad, frames: frames, still: still };
}

/* ---------------- the trail stays on the path, off the walls' roofs ----------------
   The trail is paint on the floor (see drawTrail in js/render.js): the walls' tops in front of it must hide it, as
   they hide the floor. This runs the real drawing code (V.testTrail) on a stand-in for the canvas that only records
   geometry: every shape is flattened into polygons in screen space, every clip is kept, and every fill is kept with
   the clips it was made under. Then, with every open cell of the maze painted, no point on any wall's roof may be
   both inside the paint and inside all its clips. So a maze that is added or redrawn is checked the same way, and a
   change to the drawing that lets the paint over the roofs again fails here. */

/* a path in the stand-in: subpaths flattened into polygons (arcs into short segments), each point put through tf
   (the context's transform when it was added; none for a stand-in Path2D, whose points are transformed when it is
   used) */
function FlatPath(tf) { this.tf = tf || function (x, y) { return [x, y]; }; this.polys = []; this.cur = null; this.last = null; }
FlatPath.prototype.moveTo = function (x, y) { this.cur = [this.tf(x, y)]; this.polys.push(this.cur); this.last = [x, y]; };
FlatPath.prototype.lineTo = function (x, y) { if (!this.cur) return this.moveTo(x, y); this.cur.push(this.tf(x, y)); this.last = [x, y]; };
FlatPath.prototype.closePath = function () { this.cur = null; };
FlatPath.prototype.rect = function (x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); };
FlatPath.prototype.arc = function (cx, cy, r, a0, a1, ccw) {
  let d = a1 - a0;
  if (ccw) { while (d > 0) d -= Math.PI * 2; } else { while (d < 0) d += Math.PI * 2; }
  const n = Math.max(2, Math.ceil(Math.abs(d) / 0.2));
  for (let i = 0; i <= n; i++) { const a = a0 + d * i / n, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; i === 0 && !this.cur ? this.moveTo(x, y) : this.lineTo(x, y); }
};
FlatPath.prototype.arcTo = function (x1, y1, x2, y2, r) {
  const p0 = this.last || [x1, y1], ax = p0[0] - x1, ay = p0[1] - y1, bx = x2 - x1, by = y2 - y1, la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
  const cos = la && lb ? (ax * bx + ay * by) / (la * lb) : 1;
  if (!r || !la || !lb || Math.abs(cos) > 0.9999) return this.lineTo(x1, y1);
  const half = Math.acos(cos) / 2, t = r / Math.tan(half), ux = ax / la, uy = ay / la, vx = bx / lb, vy = by / lb;
  const t1 = [x1 + ux * t, y1 + uy * t], t2 = [x1 + vx * t, y1 + vy * t], mx = ux + vx, my = uy + vy, ml = Math.hypot(mx, my), k = r / Math.sin(half);
  const c = [x1 + mx / ml * k, y1 + my / ml * k], a0 = Math.atan2(t1[1] - c[1], t1[0] - c[0]), a1 = Math.atan2(t2[1] - c[1], t2[0] - c[0]);
  this.lineTo(t1[0], t1[1]);
  let d = a1 - a0; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  for (let i = 1; i <= 6; i++) { const a = a0 + d * i / 6; this.lineTo(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r); }
};
/* is (x, y) inside these polygons, by the nonzero rule (as the trail is filled and the floor clipped)? */
function inside(polys, x, y) {
  let w = 0;
  for (const p of polys) {
    if (x < p.x0 || x > p.x1 || y < p.y0 || y > p.y1) continue;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const a = p[j], b = p[i];
      if (a[1] <= y) { if (b[1] > y && (b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1]) > 0) w++; }
      else if (b[1] <= y && (b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1]) < 0) w--;
    }
  }
  return w !== 0;
}
function boxed(polys) { for (const p of polys) { p.x0 = Math.min.apply(null, p.map(function (q) { return q[0]; })); p.x1 = Math.max.apply(null, p.map(function (q) { return q[0]; })); p.y0 = Math.min.apply(null, p.map(function (q) { return q[1]; })); p.y1 = Math.max.apply(null, p.map(function (q) { return q[1]; })); } return polys; }
/* the stand-in 2D context: its transform, save / restore, the current path, clips, and the fills made */
function recorder() {
  let m = [1, 0, 0, 1, 0, 0], clips = [], path = null;
  const stack = [], fills = [], tf = function (x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; };
  const mul = function (a, b, c, d, e, f) { m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; };
  const c = {
    fills: fills, fillStyle: "", strokeStyle: "", lineWidth: 1, globalAlpha: 1,
    save: function () { stack.push([m.slice(), clips.slice()]); },
    restore: function () { const s = stack.pop(); if (s) { m = s[0]; clips = s[1]; } },
    translate: function (x, y) { mul(1, 0, 0, 1, x, y); }, scale: function (x, y) { mul(x, 0, 0, y, 0, 0); },
    transform: function (a, b, cc, d, e, f) { mul(a, b, cc, d, e, f); }, setTransform: function (a, b, cc, d, e, f) { m = [a, b, cc, d, e, f]; },
    beginPath: function () { path = new FlatPath(tf); },
    clip: function (p) {
      const src = p instanceof FlatPath ? p.polys.map(function (q) { return q.map(function (r) { return tf(r[0], r[1]); }); }) : path.polys;
      clips = clips.concat([boxed(src.filter(function (q) { return q.length > 2; }))]);
    },
    fill: function () { fills.push({ polys: boxed(path.polys.filter(function (q) { return q.length > 2; })), clips: clips.slice() }); }
  };
  for (const k of ["moveTo", "lineTo", "arc", "arcTo", "rect", "closePath"]) c[k] = function () { if (!path) path = new FlatPath(tf); path[k].apply(path, arguments); };
  return c;
}

function trail(maps) {
  let checked = 0, views = 0;
  const bad = [];
  for (const mp of maps) {
    const L = R.compile(mp.def);
    const layouts = mp.game ? LAYOUTS.slice(0, 2) : mp.card ? [LAYOUTS[3]] : mp.home ? [LAYOUTS[2]] : [];
    layouts.push(randomLayout());
    for (const lay of layouts) {
      const V = view(L, lay, lay.max || 64);
      for (let w = 0; w < V.vs.trail.length; w++) V.vs.trail[w] = 0xFFFFFFFF;   /* every cell painted */
      const c = recorder();
      V.testTrail(c, new FlatPath());
      views++;
      if (!c.fills.length) { bad.push(mp.name + ", " + lay.name + ": no trail was drawn"); continue; }
      /* and the paint must be seen on the floor (so this can't pass by clipping everything away) */
      const seen = function (px, py) { return c.fills.some(function (f) { return inside(f.polys, px, py) && f.clips.every(function (cl) { return inside(cl, px, py); }); }); };
      let onFloor = false;
      for (let i = 0; i < L.N && !onFloor; i++) {
        if (R.solid(L, V.vs, i)) continue;
        for (const fy of [0.6, 0.75, 0.9]) if (seen(V.ox + (i % L.W + 0.5) * V.cs, V.oy + (((i / L.W) | 0) + fy) * V.cs)) { onFloor = true; break; }
      }
      if (!onFloor) bad.push(mp.name + ", " + lay.name + ": the trail is not seen on the floor anywhere");
      /* points on the roofs: a grid over every wall cell's top beside open floor, clear of the fillets that round a wall's
         corner into the floor (they are floor) */
      const cs = V.cs, near = function (x, y) { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const ax = x + dx, ay = y + dy; if (ax >= 0 && ay >= 0 && ax < L.W && ay < L.H && !R.solid(L, V.vs, ay * L.W + ax)) return true; } return false; };
      for (let i = 0; i < L.N; i++) {
        const x = i % L.W, y = (i / L.W) | 0;
        if (!R.solid(L, V.vs, i) || !near(x, y)) continue;
        for (const fy of [0.15, 0.325, 0.5, 0.675, 0.85]) for (const fx of [0.15, 0.325, 0.5, 0.675, 0.85]) {
          const px = V.ox + (x + fx) * cs, py = V.oy + (y + fy) * cs;
          checked++;
          if (seen(px, py)) bad.push(mp.name + ", " + lay.name + ": paint on the roof of wall " + x + "," + y + " at " + fx + "," + fy);
        }
      }
    }
  }
  return { bad: bad, checked: checked, views: views };
}

module.exports = { standing: standing, playing: playing, trail: trail };

if (require.main === module) {
  const maps = allMaps();
  test("every place it could stand, in every map and layout: never on a wall's top", function () {
    const r = standing(maps);
    if (r.bad.length) throw new Error(r.bad.length + " of " + r.spots + " places, e.g.\n      " + r.bad.slice(0, 8).join("\n      "));
    console.log("      " + r.spots + " places checked (" + r.ceilings + " on ceilings), in " + maps.length + " maps");
  });
  test("the real view, playing every level, card and the home loop frame by frame: never on a wall's top", function () {
    const r = playing(maps);
    if (r.bad.length) throw new Error(r.bad.length + " frames, e.g.\n      " + r.bad.slice(0, 8).join("\n      "));
    console.log("      " + r.frames + " frames checked (" + r.still + " standing still)");
  });
  test("the trail, in every map and layout, with every open cell painted: never on a wall's roof", function () {
    const r = trail(maps);
    if (r.bad.length) throw new Error(r.bad.length + " points, e.g.\n      " + r.bad.slice(0, 8).join("\n      "));
    console.log("      " + r.checked + " roof points checked, in " + r.views + " views of " + maps.length + " maps");
  });
  console.log(passed + " passed, " + failed + " failed");
  if (failed) process.exitCode = 1;
}
