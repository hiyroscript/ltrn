/* ---- tools/gen.js ----
   ============================================================================
   Level tools: measure a map, and search for maps.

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
const R = require("../js/rules.js");
const { solve, explore } = require("./solve.js");
const T = R.T;

/* ---------------- measuring ---------------- */
function analyze(def, opt) {
  opt = opt || {};
  const L = R.compile(def);
  const r = solve(L, { maxStates: opt.maxStates || 4e5 });
  const out = { par: r.par, sol: r.sol || null, moves: r.sol ? r.sol.length : 0, gaveUp: !!r.gaveUp };
  if (r.par === null) return out;
  const g = explore(L, { maxStates: opt.maxStates || 4e5 });
  out.states = g.nodes.length;
  if (g.gaveUp) { if (opt.light) return light(L, r, out); out.gaveUp = true; return out; }
  const nodes = g.nodes, n = nodes.length;
  /* which states can still reach the chest (backwards from the winning swipes) */
  const back = []; for (let i = 0; i < n; i++) back.push([]);
  const can = new Uint8Array(n), q = [];
  for (let i = 0; i < n; i++) for (let d = 0; d < 4; d++) {
    const o = nodes[i].out[d];
    if (o >= 0) back[o].push(i);
    else if (o === -3 && !can[i]) { can[i] = 1; q.push(i); }
  }
  while (q.length) { const i = q.pop(); for (const p of back[i]) if (!can[p]) { can[p] = 1; q.push(p); } }
  let live = 0, doomed = 0;
  for (let i = 0; i < n; i++) { live++; if (!can[i]) doomed++; }
  out.doomed = doomed / Math.max(1, live);
  /* fewest moves to the chest, and the fewest cells among those */
  const dist = new Int32Array(n).fill(-1); dist[0] = 0; const bq = [0];
  let fast = -1, fastUsed = 1e9;
  for (let h = 0; h < bq.length; h++) {
    const i = bq[h];
    if (fast >= 0 && dist[i] >= fast) break;
    for (let d = 0; d < 4; d++) {
      const o = nodes[i].out[d];
      if (o === -3) { const s1 = R.clone(nodes[i].st); R.move(L, s1, d); if (fast < 0 || dist[i] + 1 <= fast) { fast = dist[i] + 1; fastUsed = Math.min(fastUsed, s1.used); } }
      else if (o >= 0 && dist[o] < 0) { dist[o] = dist[i] + 1; bq.push(o); }
    }
  }
  out.fastMoves = fast; out.fastUsed = fastUsed;
  /* along sol: choices and traps, dives and dashes */
  const ids = g.ids;
  let st = R.newState(L), choices = 0, traps = 0, phases = 0, slides = 0, air = 0, plants = 0, firstTrap = 0;
  const uses = {}, use = function (k) { uses[k] = (uses[k] || 0) + 1; };
  for (let m = 0; m < r.sol.length; m++) {
    const id = ids.get(R.key(L, st)), nd = nodes[id], want = R.DN.indexOf(r.sol[m]);
    for (let d = 0; d < 4; d++) {
      if (d === want) continue;
      const o = nd.out[d];
      if (o >= 0 || o === -3) { choices++; if (o >= 0 && !can[o]) { traps++; if (m === 0) firstTrap++; } }
    }
    const ev = R.move(L, st, want);
    /* which obstacles sol makes use of: takes the key, stops in goo, collapses a block, hits the switch, warps, is
       pulled by a magnet, slips through a pulse laser while it is off or across a saw's track, dives a one-way wall */
    for (const e of ev) {
      if (e.k === "key" || e.k === "goo" || e.k === "crumble" || e.k === "switch" || e.k === "warp" || e.k === "gem") use(e.k);
      if (e.k === "pull" || e.k === "hold") use("magnet");
      if (e.k === "dash" && L.kind[e.c] === T.PULSE) use("pulse");
      if (e.k === "dash" && L.kind[e.c] === T.TRACK) use("track");
      if (e.k === "dive" && e.thru.some(function (x) { return L.kind[x] === T.OW; })) use("oneway");
    }
    if (ev.some(function (e) { return e.k === "dive"; })) phases++;
    else {
      slides++;
      if (ev.some(function (e) { return e.k === "dash" && e.air; })) air++;
      if (ev.some(function (e) { return e.k === "plant"; })) plants++;
    }
  }
  Object.assign(out, { choices: choices, traps: traps, firstTrap: firstTrap, phases: phases, slides: slides, air: air, plants: plants, uses: uses });
  /* floor cells never stood in or painted (every trail of every state, and of the winning swipes, or-ed together) */
  const seen = new Uint8Array(L.N), any = new Uint32Array(L.words);
  const mark = function (s) { seen[s.c] = 1; for (let w = 0; w < any.length; w++) any[w] |= s.trail[w]; };
  for (let i = 0; i < n; i++) {
    mark(nodes[i].st);
    for (let d = 0; d < 4; d++) {
      if (nodes[i].out[d] !== -3) continue;
      const s1 = R.clone(nodes[i].st); R.move(L, s1, d); mark(s1);
    }
  }
  for (const c of L.cells) { const b = L.bit[c]; if (any[b >> 5] >>> (b & 31) & 1) seen[c] = 1; }
  let unused = 0;
  const s0 = R.newState(L);
  for (let i = 0; i < L.N; i++) if (!R.solid(L, s0, i) && !seen[i] && L.kind[i] !== T.LASER && L.kind[i] !== T.PULSE && L.kind[i] !== T.TRACK) unused++;
  out.unused = unused;
  const np = solve(L, { noPhase: true, maxStates: opt.maxStates || 4e5 });
  out.needPhase = np.par === null || np.par > r.par;
  if (np.gaveUp) out.gaveUp = true;   /* can't tell whether it needs a dive */
  return out;
}

/* when the state graph is too big to walk (shards multiply it): the same measures where they can be had without it.
   choices and traps by solving from each other swipe along sol; unused from a walk that ignores the trail (so it can
   only miss floor that is really unused); doomed and the fastest route are not measured */
function light(L, r, out) {
  let st = R.newState(L), choices = 0, traps = 0, firstTrap = 0, phases = 0, slides = 0, air = 0, plants = 0;
  const uses = {}, use = function (k) { uses[k] = (uses[k] || 0) + 1; };
  for (let m = 0; m < r.sol.length; m++) {
    const want = R.DN.indexOf(r.sol[m]);
    for (let d = 0; d < 4; d++) {
      if (d === want) continue;
      const s1 = R.clone(st), ev = R.move(L, s1, d);
      if (!ev || s1.dead) continue;
      choices++;
      if (!s1.won && solve(L, { from: s1, maxStates: 2e5 }).par === null) { traps++; if (m === 0) firstTrap++; }
    }
    const ev = R.move(L, st, want);
    for (const e of ev) {
      if (e.k === "key" || e.k === "goo" || e.k === "crumble" || e.k === "switch" || e.k === "warp" || e.k === "gem") use(e.k);
      if (e.k === "pull" || e.k === "hold") use("magnet");
      if (e.k === "dash" && L.kind[e.c] === T.PULSE) use("pulse");
      if (e.k === "dash" && L.kind[e.c] === T.TRACK) use("track");
      if (e.k === "dive" && e.thru.some(function (x) { return L.kind[x] === T.OW; })) use("oneway");
    }
    if (ev.some(function (e) { return e.k === "dive"; })) phases++;
    else { slides++; if (ev.some(function (e) { return e.k === "dash" && e.air; })) air++; if (ev.some(function (e) { return e.k === "plant"; })) plants++; }
  }
  const seen = new Uint8Array(L.N), ids = new Set(), q = [R.newState(L)];
  const blank = function (s) { s = R.clone(s); s.trail.fill(0); s.used = 0; return s; };
  q[0] = blank(q[0]); ids.add(R.key(L, q[0]));
  for (let h = 0; h < q.length && h < 2e5; h++) {
    seen[q[h].c] = 1;
    for (let d = 0; d < 4; d++) {
      const s1 = R.clone(q[h]), ev = R.move(L, s1, d);
      if (!ev) continue;
      for (const e of ev) if (e.c !== undefined && (e.k === "dash" || e.k === "phase" || e.k === "warp" || e.k === "pull")) seen[e.c] = 1;
      if (s1.dead || s1.won) continue;
      const b = blank(s1), k = R.key(L, b);
      if (!ids.has(k)) { ids.add(k); q.push(b); }
    }
  }
  let unused = 0;
  const s0 = R.newState(L);
  for (let i = 0; i < L.N; i++) if (!R.solid(L, s0, i) && !seen[i] && L.kind[i] !== T.LASER && L.kind[i] !== T.PULSE && L.kind[i] !== T.TRACK) unused++;
  const np = solve(L, { noPhase: true, maxStates: 4e5 });
  return Object.assign(out, { light: true, doomed: 0, fastMoves: 0, fastUsed: 0, choices: choices, traps: traps, firstTrap: firstTrap,
    phases: phases, slides: slides, air: air, plants: plants, uses: uses, unused: unused, needPhase: np.par === null || np.par > r.par });
}

/* ---------------- does each obstacle matter? ---------------- */
/* what taking an obstacle away leaves: floor for the ones you walk into, a plain wall for the blocks (gates, coloured
   blocks and crumbling blocks are tried both ways) */
const PLAIN = { "-": ["."], "~": ["."], "=": ["."], "g": ["."], "k": ["."], "w": ["."], "p": ["."], "q": ["."], "n": ["."], "*": ["."],
  "s": ["o"], "^": ["#"], "X": ["#"], "E": ["#"], "M": ["#"], "U": ["#"], "R": ["#"], "D": ["#"], "L": ["#"],
  "%": ["#", "."], "G": ["#", "."], "r": ["#", "."], "b": ["#", "."] };
/* the units: single cells, but connected runs of beams, null fields, coloured blocks and gates, and a pair of portals */
function units(def) {
  const map = def.map, H = map.length, W = Math.max.apply(null, map.map(function (r) { return r.length; }));
  const at = function (x, y) { return y >= 0 && y < H && x >= 0 && x < W ? (map[y][x] || "#") : "#"; };
  const done = {}, out = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ch = at(x, y);
    if (!PLAIN[ch] || done[x + "," + y]) continue;
    const cells = [], q = [[x, y]]; done[x + "," + y] = 1;
    /* one obstacle: a beam, a null field, a wall of coloured blocks, a gateway; every block, goo cell, shard... alone */
    const join = "-~=nrbG".indexOf(ch) >= 0;
    while (q.length) {
      const c = q.pop(); cells.push(c);
      if (!join && ch !== "p" && ch !== "q") continue;
      for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = c[0] + d[0], ny = c[1] + d[1];
        if (ch === "p" || ch === "q") continue;
        if (at(nx, ny) === ch && !done[nx + "," + ny]) { done[nx + "," + ny] = 1; q.push([nx, ny]); }
      }
    }
    if (ch === "p" || ch === "q") {
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) if (at(xx, yy) === ch && !done[xx + "," + yy]) { done[xx + "," + yy] = 1; cells.push([xx, yy]); }
    }
    out.push({ ch: ch, cells: cells });
  }
  return out;
}
function withCells(def, cells, ch) {
  const rows = def.map.map(function (r) { return r.split(""); });
  for (const c of cells) rows[c[1]][c[0]] = ch;
  return Object.assign({}, def, { map: rows.map(function (r) { return r.join(""); }) });
}
/* opt.maxStates: the solver's limit for each try (a try that gives up says so: gaveUp, and then its par says nothing) */
function relevance(def, base, opt) {
  opt = opt || {};
  base = base || solve(def, { maxStates: opt.maxStates });
  return units(def).map(function (u) {
    const tried = PLAIN[u.ch].map(function (ch) {
      let r;
      try { r = solve(withCells(def, u.cells, ch), { maxStates: opt.maxStates || 4e5 }); } catch (e) { return { ch: ch, par: "error" }; }
      return r.gaveUp ? { ch: ch, par: null, gaveUp: true } : { ch: ch, par: r.par };
    });
    return { ch: u.ch, cells: u.cells, tried: tried, matters: tried.some(function (t) { return t.par !== base.par; }) };
  });
}

/* ---------------- searching ---------------- */
function rng(seed) { let s = seed >>> 0 || 1; return function () { s = (s + 0x6D2B79F5) >>> 0; let x = Math.imul(s ^ (s >>> 15), s | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
const FLOORISH = ".-~=gkwpqn*os";
const WALLISH = "#^XEMUDLR%Gr";
/* map shapes the renderer draws badly: a laser beam must run between two walls (its emitters) */
function misshapen(map) {
  const H = map.length, at = function (x, y) { return y >= 0 && y < H && x >= 0 && x < map[y].length ? map[y][x] : "#"; };
  const beam = "-~=", stop = function (ch, b) { return WALLISH.indexOf(ch) >= 0 || ch === b; };
  let n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < map[y].length; x++) {
    const ch = map[y][x];
    if (beam.indexOf(ch) < 0) continue;
    if (!(stop(at(x - 1, y), ch) && stop(at(x + 1, y), ch)) && !(stop(at(x, y - 1), ch) && stop(at(x, y + 1), ch))) n++;
  }
  return n;
}
/* visual noise: 2x2 checkerboards of wall and floor */
function noise(map) {
  const wall = function (x, y) { return WALLISH.indexOf(map[y][x]) >= 0; };
  let n = 0;
  for (let y = 0; y + 1 < map.length; y++) for (let x = 0; x + 1 < map[y].length; x++) {
    const a = wall(x, y), b = wall(x + 1, y), c = wall(x, y + 1), d = wall(x + 1, y + 1);
    if (a === d && b === c && a !== b) n++;
  }
  return n;
}
/* sizes of the 4-connected pieces of floor */
function floorParts(map) {
  const H = map.length, W = map[0].length, seen = {}, out = [];
  const fl = function (x, y) { return y >= 0 && y < H && x >= 0 && x < W && FLOORISH.indexOf(map[y][x]) >= 0 || (y >= 0 && y < H && "SCb".indexOf(map[y][x]) >= 0); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!fl(x, y) || seen[x + "," + y]) continue;
    let n = 0; const q = [[x, y]]; seen[x + "," + y] = 1;
    while (q.length) {
      const c = q.pop(); n++;
      for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = c[0] + d[0], ny = c[1] + d[1]; if (fl(nx, ny) && !seen[nx + "," + ny]) { seen[nx + "," + ny] = 1; q.push([nx, ny]); } }
    }
    out.push(n);
  }
  return out;
}
function score(def, spec) {
  const bad = misshapen(def.map);
  if (bad) return { s: -5e6 - bad, a: null };
  let a;
  try { a = analyze(def, { maxStates: spec.maxStates || 6e4, light: spec.light }); } catch (e) { return { s: -1e9, a: null }; }
  if (a.par === null || a.gaveUp) return { s: a.gaveUp ? -1e8 : -1e7, a: a };
  const tg = spec.targets;
  let s = 0;
  const off = function (v, lo, hi) { return v < lo ? lo - v : v > hi ? v - hi : 0; };
  s -= (spec.wMoves || 15) * off(a.moves, tg.moves[0], tg.moves[1]);
  s -= (spec.wPar || 6) * off(a.par, tg.par[0], tg.par[1]);
  s -= 300 * a.unused;
  if (!a.needPhase) s -= 60;
  s -= 30 * Math.max(0, (tg.phases || 1) - a.phases);
  s -= 20 * Math.max(0, 2 - a.slides);
  s += 5 * Math.min(a.choices, 14);
  s += 9 * Math.min(a.traps, 8);
  if (a.firstTrap) s += 8;
  if (a.fastUsed > a.par) s += 12 + 2 * Math.min(a.fastUsed - a.par, 5);
  s += 25 * a.doomed;
  s += 4 * Math.min(a.air + a.plants, 4);
  if (a.states > (spec.maxStatesSoft || 3e4)) s -= 20;
  /* the obstacles a level is about must be used, not just be in the way */
  for (const k of spec.uses || []) if (!a.uses[k]) s -= 200;
  /* looks: close to the map it started from, and no scraps of floor */
  if (spec.start) {
    let d = 0;
    for (let y = 0; y < def.map.length; y++) for (let x = 0; x < def.map[y].length; x++) if (def.map[y][x] !== (spec.start[y] || "")[x]) d++;
    s -= 1.5 * Math.max(0, d - (spec.budget || 8));
    a.changed = d;
  }
  /* the first swipe isn't forced: at least spec.minFirst swipes from the start do something and don't end the run */
  if (spec.minFirst) {
    const L = R.compile(def), s0 = R.newState(L);
    let k = 0;
    for (let d = 0; d < 4; d++) { const s1 = R.clone(s0), ev = R.move(L, s1, d); if (ev && !s1.dead) k++; }
    a.first = k;
    s -= (spec.wFirst || 100) * Math.max(0, spec.minFirst - k);
  }
  /* a level starts with the stickman on its feet, on the floor */
  for (let y = 0; y < def.map.length; y++) { const x = def.map[y].indexOf("S"); if (x >= 0 && "#XUDLRM%".indexOf((def.map[y + 1] || "")[x]) < 0) s -= spec.wStart || 120; }
  const comps = floorParts(def.map);
  a.parts = comps.length;
  s -= 8 * Math.max(0, comps.length - (spec.parts || 3));
  s -= 12 * comps.filter(function (c) { return c < 3; }).length;
  a.noise = noise(def.map);
  s -= (spec.noise || 4) * a.noise;
  /* every obstacle must matter */
  if (s > -200 || spec.targetD) {
    const rel = relevance(def, { par: a.par }, { maxStates: spec.maxStates || 6e4 });
    a.idle = rel.filter(function (u) { return !u.matters; }).length;
    s -= (spec.idle || 150) * a.idle;
    /* the difficulty score (tools/difficulty.js): as close to the level's target as can be */
    if (spec.targetD) {
      const f = require("./difficulty.js").formula(a, rel);
      a.D = f.D; a.dparts = f.parts;
      s -= (spec.wD || 3000) * Math.abs(f.D / spec.targetD - 1);
    }
  }
  return { s: s, a: a };
}

/* a random map: a border of wall and random blocks inside */
function randomMap(spec, rnd) {
  const W = spec.W, H = spec.H, rows = [];
  for (let y = 0; y < H; y++) {
    let r = "";
    for (let x = 0; x < W; x++) r += x === 0 || y === 0 || x === W - 1 || y === H - 1 ? "#" : rnd() < (spec.wall || 0.38) ? "#" : ".";
    rows.push(r.split(""));
  }
  return rows;
}
function cellsOf(rows, chars) {
  const out = [];
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) if (chars.indexOf(rows[y][x]) >= 0) out.push([x, y]);
  return out;
}
const inner = function (rows, x, y) { return x > 0 && y > 0 && y < rows.length - 1 && x < rows[0].length - 1; };
function pick(a, rnd) { return a[(rnd() * a.length) | 0]; }
/* put S and C and the spec's obstacles down on a map, where they can go */
function furnish(rows, spec, rnd) {
  for (const ch of ["S", "C"]) {
    let c = cellsOf(rows, ch);
    if (!c.length) { const fl = cellsOf(rows, "."); if (!fl.length) return false; c = [pick(fl, rnd)]; rows[c[0][1]][c[0][0]] = ch; }
  }
  for (const o of spec.obstacles || []) {
    let have = cellsOf(rows, o.ch).length;
    while (have < o.n) {
      if (!place(rows, o, rnd)) return false;
      have = cellsOf(rows, o.ch).length;
    }
  }
  return true;
}
function place(rows, o, rnd) {
  if (o.ch === "s") {
    /* a saw on a straight track of 2..4 floor cells */
    const fl = cellsOf(rows, ".");
    for (let t = 0; t < 40; t++) {
      const c = pick(fl, rnd), hz = rnd() < 0.5, n = 2 + ((rnd() * 3) | 0), cells = [];
      for (let k = 0; k < n; k++) { const x = c[0] + (hz ? k : 0), y = c[1] + (hz ? 0 : k); if (!inner(rows, x, y) || rows[y][x] !== ".") break; cells.push([x, y]); }
      if (cells.length < 2) continue;
      for (const q of cells) rows[q[1]][q[0]] = "o";
      const sc = pick(cells, rnd); rows[sc[1]][sc[0]] = "s";
      return true;
    }
    return false;
  }
  const wallish = WALLISH.indexOf(o.ch) >= 0 && o.ch !== "r";
  const solidAt = function (x, y) { return !rows[y] || x < 0 || x >= rows[y].length || WALLISH.indexOf(rows[y][x]) >= 0; };
  const pool = cellsOf(rows, wallish ? "#" : ".").filter(function (c) {
    if (wallish && o.border !== true && !inner(rows, c[0], c[1])) return false;
    /* a beam goes between two walls */
    if ("-~=".indexOf(o.ch) >= 0) return (solidAt(c[0] - 1, c[1]) && solidAt(c[0] + 1, c[1])) || (solidAt(c[0], c[1] - 1) && solidAt(c[0], c[1] + 1));
    if (!wallish) return true;
    /* blocks go next to some floor */
    for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const r = rows[c[1] + d[1]]; if (r && ".SC".indexOf(r[c[0] + d[0]]) >= 0) return true; }
    return false;
  });
  if (!pool.length) return false;
  if (o.ch === "p" || o.ch === "q") {
    if (pool.length < 2) return false;
    const a = pick(pool, rnd); let b = pick(pool, rnd); let t = 0;
    while (b === a && t++ < 10) b = pick(pool, rnd);
    rows[a[1]][a[0]] = o.ch; rows[b[1]][b[0]] = o.ch; return true;
  }
  const c = pick(pool, rnd); rows[c[1]][c[0]] = o.ch; return true;
}
function mutate(rows, spec, rnd) {
  const W = rows[0].length, H = rows.length, r = rnd();
  const nr = rows.map(function (x) { return x.slice(); });
  if (r < 0.55) {
    /* flip a cell between wall and floor. spec.zones (rows like the map's) can say which floor a wall becomes there:
       "n" for null field (a maze of it), "." for plain floor (the default); both kinds of floor can become wall */
    for (let t = 0; t < 20; t++) {
      const x = 1 + ((rnd() * (W - 2)) | 0), y = 1 + ((rnd() * (H - 2)) | 0), ch = nr[y][x];
      if (ch === "#") { nr[y][x] = spec.zones && spec.zones[y][x] === "n" ? "n" : "."; return nr; }
      if (ch === "." || (ch === "n" && spec.zones)) { nr[y][x] = "#"; return nr; }
    }
    return nr;
  }
  if (r < 0.7) {
    /* move the start or the chest */
    const ch = rnd() < 0.5 ? "S" : "C", fl = cellsOf(nr, "."), c = cellsOf(nr, ch)[0];
    if (!fl.length || !c) return nr;
    const to = pick(fl, rnd); nr[c[1]][c[0]] = "."; nr[to[1]][to[0]] = ch; return nr;
  }
  /* move an obstacle (a whole saw track, a portal) */
  const obs = spec.obstacles || [];
  if (!obs.length) return mutate(rows, spec, rnd);
  const o = pick(obs, rnd);
  if (o.ch === "s") {
    for (const c of cellsOf(nr, "so")) nr[c[1]][c[0]] = ".";
  } else {
    const have = cellsOf(nr, o.ch);
    if (!have.length) return nr;
    const wallish = WALLISH.indexOf(o.ch) >= 0 && o.ch !== "r";
    if (o.ch === "p" || o.ch === "q") { const c = pick(have, rnd); nr[c[1]][c[0]] = "."; const fl = cellsOf(nr, "."); const t = pick(fl, rnd); nr[t[1]][t[0]] = o.ch; return nr; }
    const c = pick(have, rnd); nr[c[1]][c[0]] = wallish ? "#" : ".";
  }
  return furnish(nr, spec, rnd) ? nr : rows;
}
function show(rows) { return rows.map(function (r) { return Array.isArray(r) ? r.join("") : r; }).join("\n"); }
function search(spec, opt) {
  opt = opt || {};
  const rnd = rng(opt.seed || 1), iters = opt.iters || 2000, keep = opt.keep || 5, best = [];
  for (let run = 0; run < (opt.runs || 4); run++) {
    let rows = spec.start ? spec.start.map(function (r) { return r.split(""); }) : randomMap(spec, rnd);
    if (!furnish(rows, spec, rnd)) continue;
    let cur = score({ name: "gen", map: rows.map(function (r) { return r.join(""); }) }, spec), temp = opt.temp || 30;
    for (let i = 0; i < iters; i++) {
      const nr = mutate(rows, spec, rnd), def = { name: "gen", map: nr.map(function (r) { return r.join(""); }) };
      let sc;
      try { R.compile(def); sc = score(def, spec); } catch (e) { continue; }
      if (sc.s >= cur.s || rnd() < Math.exp((sc.s - cur.s) / temp)) {
        rows = nr; cur = sc;
        const key = def.map.join("/");
        if (cur.a && cur.a.par !== null && !best.some(function (b) { return b.key === key; })) {
          best.push({ key: key, s: cur.s, a: cur.a, map: def.map });
          best.sort(function (x, y) { return y.s - x.s; });
          if (best.length > keep * 4) best.length = keep * 4;
        }
      }
      temp = Math.max(1, temp * 0.999);
      if (opt.log && (i + 1) % (opt.logEvery || 100) === 0) opt.log(run, i + 1, cur, best[0]);
    }
  }
  /* keep distinct-looking ones */
  const out = [];
  for (const b of best) {
    if (out.length >= keep) break;
    if (out.some(function (o) { let d = 0; for (let y = 0; y < o.map.length; y++) for (let x = 0; x < o.map[y].length; x++) if (o.map[y][x] !== b.map[y][x]) d++; return d < 6; })) continue;
    out.push(b);
  }
  return out;
}

module.exports = { noise: noise, misshapen: misshapen, analyze: analyze, relevance: relevance, units: units, search: search, score: score, show: show };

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
