/* ---- rules.js ----
   ============================================================================
   RULES: the one set of movement, trail and obstacle rules. The game (js/game.js), the solver
   (tools/solve.js) and the tests (tools/test-rules.js) all call move() below, so the solver
   always plays exactly the game the player plays.

   The maze is a grid of cells. A wall cell is a block; a path cell is open floor. At rest the stickman is always on a
   wall surface: it stands in a path cell `c` with its feet on the side `a` (0 up, 1 right, 2 down, 3 left), where the
   neighbour of c on side a is a wall (or the edge of the grid). It faces `f`, one of the two directions along that wall.

   A swipe s does one of these, decided by what is directly ahead (the cell c + s):
     - wall ahead, path somewhere behind it   -> PHASE: through the wall (every wall cell in a row), landing on its far
                                                 side, feet on it. No trail.
     - wall ahead, nothing behind it          -> nothing
     - open ahead                             -> DASH: slide straight on, cell by cell, until the next cell ahead is solid
                                                 (a wall or the edge of the grid). Gaps in the wall beside it don't stop
                                                 it, and it slides the same along the wall it stands on or away from it.
   Where a dash stops (the feet / facing rule):
     - it ran along its wall (s across a) and that wall is beside it at the stop -> feet stay on it, facing s (it skids
       into the corner)
     - otherwise it plants its feet on the wall it hit (a = s). After a run along its wall it faces away from the wall
       it left (a quarter turn, as if about to run up the new wall: f = the old "up"); after a leap away from its wall
       it keeps its facing (a half flip, feet first onto the far wall).
   On the way it holds its side a (and its facing: s along the wall, unchanged on a leap); where there is no wall on
   that side it is in the air. Each cell it enters is entered like any other (lasers, saws, goo, keys, gems, switches,
   portals, magnets, spikes under its feet: see enter() below), and a crumbling block collapses as it lets go of it.
   Dashes paint every path cell they touch with the trail, the starting cell included. Entering a painted cell again
   (by any move, a phase landing included) ends the run.
   ========================================================================== */
(function (root, factory) {
  const R = factory();
  if (typeof module === "object" && module.exports) module.exports = R; else root.RULES = R;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0], DN = "URDL";
  const opp = function (d) { return (d + 2) & 3; };
  const isPerp = function (a, b) { return ((a + b) & 1) === 1; };

  /* cell kinds. Walls first (solid unless something opened them), then floors. */
  const T = {
    PATH: 0, WALL: 1, SPIKE: 2, WARD: 3, CRUMBLE: 4, GATE: 5, EYE: 6, OW: 7, RED: 8, BLUE: 9, MAGNET: 10,
    LASER: 16, PULSE: 17, GOO: 18, KEY: 19, SWITCH: 20, PORTAL: 21, NULL: 22, GEM: 23, TRACK: 24, CHEST: 25
  };
  /* the map characters (js/levels.js) */
  const CHARS = {
    "#": [T.WALL], ".": [T.PATH], "S": [T.PATH], "C": [T.CHEST],
    "-": [T.LASER],                 /* laser beam: entering it kills */
    "^": [T.SPIKE],                 /* spike block: standing on any face of it kills */
    "X": [T.WARD],                  /* warded wall: can't be phased through */
    "g": [T.GOO],                   /* goo: a dash that enters it stops there */
    "%": [T.CRUMBLE],               /* crumbling block: collapses into open floor once you let go of it */
    "k": [T.KEY], "G": [T.GATE],    /* key: entering it opens every gate (gates can't be phased) */
    "~": [T.PULSE, 0], "=": [T.PULSE, 1],   /* pulse laser: on during even (~) or odd (=) moves */
    "E": [T.EYE],                   /* sentry eye: ending a move in its sight (row or column) kills */
    "U": [T.OW, 0], "R": [T.OW, 1], "D": [T.OW, 2], "L": [T.OW, 3],   /* one-way wall: phase only this way */
    "w": [T.SWITCH], "r": [T.RED], "b": [T.BLUE],   /* switch: entering it stops you and swaps red / blue blocks */
    "p": [T.PORTAL, 0], "q": [T.PORTAL, 1],         /* portals: entering one puts you at its twin */
    "n": [T.NULL],                  /* null field: no phasing out of it or into it */
    "M": [T.MAGNET],                /* magnet: entering a cell in its line pulls you onto it */
    "*": [T.GEM],                   /* gem: the chest stays sealed until every gem is taken */
    "s": [T.TRACK, 1], "o": [T.TRACK, 0]   /* saw (s) on its track (o): moves one cell a move, back and forth */
  };
  const DEATH = {
    trail: "You crossed your own trail.", laser: "Zapped by a laser.", spike: "Spiked.", seen: "The sentry saw you stop.",
    saw: "Cut by a saw.", fall: "Nothing left to hold on to."
  };

  /* ---------------- compile a level definition ---------------- */
  function compile(def) {
    const rows = def.map, H = rows.length;
    let W = 0; for (const r of rows) W = Math.max(W, r.length);
    const N = W * H, kind = new Uint8Array(N), aux = new Int8Array(N);
    const nb = new Int32Array(N * 4);
    const L = { def: def, W: W, H: H, N: N, kind: kind, aux: aux, nb: nb, start: -1, chest: -1,
      crumbles: [], crIdx: new Int16Array(N).fill(-1), gems: [], gemIdx: new Int16Array(N).fill(-1),
      eyes: [], magnets: [], portals: [[], []], twin: new Int32Array(N).fill(-1), saws: [], pulses: false,
      bit: new Int16Array(N).fill(-1), cells: [], words: 0, period: 1, has: {} };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, ch = rows[y][x] || "#", m = CHARS[ch];
      if (!m) throw new Error("level " + (def.name || "?") + ": unknown map character '" + ch + "' at " + x + "," + y);
      kind[i] = m[0]; aux[i] = m.length > 1 ? m[1] : 0;
      if (ch === "S") L.start = i;
      if (ch === "C") L.chest = i;
      const k = m[0];
      if (k === T.CRUMBLE) { L.crIdx[i] = L.crumbles.length; L.crumbles.push(i); }
      if (k === T.GEM) { L.gemIdx[i] = L.gems.length; L.gems.push(i); }
      if (k === T.EYE) L.eyes.push(i);
      if (k === T.MAGNET) L.magnets.push(i);
      if (k === T.PORTAL) L.portals[aux[i]].push(i);
      if (k === T.PULSE) L.pulses = true;
      if (k !== T.WALL && k !== T.PATH && k !== T.CHEST) L.has[k] = true;
    }
    for (let i = 0; i < N; i++) {
      const x = i % W, y = (i / W) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        nb[i * 4 + d] = nx < 0 || ny < 0 || nx >= W || ny >= H ? -1 : ny * W + nx;
      }
    }
    if (L.start < 0) throw new Error("level " + def.name + ": no start (S)");
    if (L.chest < 0) throw new Error("level " + def.name + ": no chest (C)");
    if (L.crumbles.length > 30 || L.gems.length > 30) throw new Error("level " + def.name + ": too many crumbles or gems");
    for (const pr of L.portals) {
      if (pr.length === 0) continue;
      if (pr.length !== 2) throw new Error("level " + def.name + ": portals come in pairs");
      L.twin[pr[0]] = pr[1]; L.twin[pr[1]] = pr[0];
    }
    /* every cell that is, or may become, floor gets a trail bit */
    for (let i = 0; i < N; i++) {
      const k = kind[i];
      if (k >= T.LASER || k === T.PATH || k === T.CRUMBLE || k === T.GATE || k === T.RED || k === T.BLUE) { L.bit[i] = L.cells.length; L.cells.push(i); }
    }
    L.words = Math.max(1, Math.ceil(L.cells.length / 32));
    /* saws: each "s" runs on the straight line of track ("o"/"s") through it, back and forth */
    const isTrack = function (i) { return i >= 0 && kind[i] === T.TRACK; };
    for (let i = 0; i < N; i++) if (kind[i] === T.TRACK && aux[i] === 1) {
      const horiz = isTrack(nb[i * 4 + 1]) || isTrack(nb[i * 4 + 3]);
      const back = horiz ? 3 : 0, fwd = horiz ? 1 : 2;
      let e = i; while (isTrack(nb[e * 4 + back])) e = nb[e * 4 + back];
      const track = []; for (let j = e; j >= 0 && isTrack(j); j = nb[j * 4 + fwd]) track.push(j);
      const n = track.length, P = n > 1 ? 2 * (n - 1) : 1;
      let i0 = track.indexOf(i);
      if (i0 === n - 1 && n > 1) i0 = n - 1;   /* at the far end it starts by coming back */
      L.saws.push({ track: track, i0: i0, P: P });
    }
    let P = L.pulses ? 2 : 1;
    const gcd = function (a, b) { return b ? gcd(b, a % b) : a; };
    for (const s of L.saws) P = P / gcd(P, s.P) * s.P;
    L.period = P;
    /* where the stickman starts: feet on the side def.sa (U/R/D/L), else the floor, a left or right wall, the ceiling */
    const want = def.sa ? [DN.indexOf(def.sa)] : [2, 3, 1, 0];
    L.sa = -1;
    for (const d of want) { const n = nb[L.start * 4 + d]; if (n < 0 || kind[n] === T.WALL || kind[n] === T.WARD || kind[n] === T.OW || kind[n] === T.MAGNET || kind[n] === T.CRUMBLE) { L.sa = d; break; } }
    if (L.sa < 0) throw new Error("level " + def.name + ": the start has no wall to stand on");
    L.sf = def.sf ? DN.indexOf(def.sf) : (L.sa === 0 || L.sa === 2 ? 1 : 0);
    if (!isPerp(L.sf, L.sa)) throw new Error("level " + def.name + ": start facing must run along the wall");
    return L;
  }

  /* ---------------- state ---------------- */
  function newState(L) {
    return { c: L.start, a: L.sa, f: L.sf, t: 0, trail: new Uint32Array(L.words), used: 0, crumb: 0, key: 0, sw: 0, gems: 0,
      dead: null, won: false };
  }
  function clone(st) {
    return { c: st.c, a: st.a, f: st.f, t: st.t, trail: st.trail.slice(), used: st.used, crumb: st.crumb, key: st.key, sw: st.sw,
      gems: st.gems, dead: st.dead, won: st.won };
  }
  /* the solver's state key: everything that can change what happens next */
  function key(L, st) {
    return st.c + "," + st.a + st.f + "," + (st.t % L.period) + "," + st.crumb + "," + st.key + st.sw + "," + st.gems + "," + st.trail.join(".");
  }
  const painted = function (L, st, i) { const b = L.bit[i]; return b >= 0 && (st.trail[b >> 5] >>> (b & 31) & 1) === 1; };
  function paint(L, st, i, ev) {
    const b = L.bit[i];
    if (b < 0 || painted(L, st, i)) return;
    st.trail[b >> 5] |= 1 << (b & 31); st.used++;
    if (ev) ev.push({ k: "paint", c: i });
  }

  /* ---------------- the grid as it stands ---------------- */
  function solid(L, st, i) {
    if (i < 0) return true;
    switch (L.kind[i]) {
      case T.WALL: case T.SPIKE: case T.WARD: case T.EYE: case T.OW: case T.MAGNET: return true;
      case T.CRUMBLE: return (st.crumb >>> L.crIdx[i] & 1) === 0;
      case T.GATE: return !st.key;
      case T.RED: return st.sw === 0;
      case T.BLUE: return st.sw === 1;
      default: return false;
    }
  }
  function sawPos(L, s, t) {
    const n = s.track.length; if (n < 2) return s.track[0];
    const u = (s.i0 + t) % s.P;
    return s.track[u < n ? u : s.P - u];
  }
  function sawAt(L, i, t) { for (const s of L.saws) if (sawPos(L, s, t) === i) return true; return false; }
  function pulseOn(L, i, t) { return L.kind[i] === T.PULSE && (t & 1) === L.aux[i]; }
  function chestOpen(L, st) { return st.gems === (L.gems.length >= 31 ? -1 : (1 << L.gems.length) - 1); }
  /* the cells an eye sees: along its row and column until a wall */
  function sight(L, st, e) {
    const out = [];
    for (let d = 0; d < 4; d++) for (let x = L.nb[e * 4 + d]; x >= 0 && !solid(L, st, x); x = L.nb[x * 4 + d]) out.push(x);
    return out;
  }
  /* the nearest magnet whose line runs through cell i: { m, d (from i towards the magnet), k (cells away) } */
  function magnetFor(L, st, i) {
    if (!L.magnets.length) return null;
    let best = null;
    for (let d = 0; d < 4; d++) {
      let x = i, k = 0;
      for (;;) { const n = L.nb[x * 4 + d]; k++; if (n < 0) break; if (solid(L, st, n)) { if (L.kind[n] === T.MAGNET && (!best || k < best.k)) best = { m: n, d: d, k: k }; break; } x = n; }
    }
    return best;
  }

  /* ---------------- moves ---------------- */
  const GO = 0, STOP = 1, END = 2;
  function die(st, cause, ev) { st.dead = cause; ev.push({ k: "die", why: cause, c: st.c, a: st.a, f: st.f }); return END; }
  /* put the stickman at (c, a, f). Letting go of a crumbling block collapses it; touching spikes kills. */
  function place(L, st, c, a, f, ev) {
    const was = L.nb[st.c * 4 + st.a], now = L.nb[c * 4 + a];
    st.c = c; st.a = a; st.f = f;
    if (was !== now && was >= 0 && L.kind[was] === T.CRUMBLE && solid(L, st, was)) {
      st.crumb |= 1 << L.crIdx[was]; ev.push({ k: "crumble", c: was });
    }
    if (now >= 0 && L.kind[now] === T.SPIKE) return die(st, "spike", ev) === END ? false : true;
    return true;
  }
  /* after the grid changed (a gate opened, blocks swapped): still holding on? If not, grab the nearest wall */
  function grip(L, st, ev) {
    if (solid(L, st, L.nb[st.c * 4 + st.a])) return true;
    for (const d of [st.f, opp(st.f), opp(st.a)]) {
      if (solid(L, st, L.nb[st.c * 4 + d])) {
        const f = isPerp(st.f, d) ? st.f : st.a;
        ev.push({ k: "regrip", c: st.c, a: d, f: f });
        return place(L, st, st.c, d, f, ev);
      }
    }
    die(st, "fall", ev); return false;
  }
  /* step into cell i, feet on side a, facing f. how: dash | phase | warp. A dash's step also says its direction s and
     whether it is in the air (no wall on side a) */
  function enter(L, st, i, a, f, how, ev, s) {
    const e = { k: how, c: i, a: a, f: f };
    if (how === "dash") { e.s = s; if (!solid(L, st, L.nb[i * 4 + a])) e.air = 1; }
    ev.push(e);
    if (painted(L, st, i)) { st.c = i; st.a = a; st.f = f; return die(st, "trail", ev); }
    if (L.kind[i] === T.LASER || pulseOn(L, i, st.t)) { st.c = i; st.a = a; st.f = f; return die(st, "laser", ev); }
    if (L.saws.length && sawAt(L, i, st.t)) { st.c = i; st.a = a; st.f = f; return die(st, "saw", ev); }
    if (!place(L, st, i, a, f, ev)) return END;
    if (how !== "phase" && how !== "warp") paint(L, st, i, ev);
    const k = L.kind[i];
    if (k === T.KEY && !st.key) { st.key = 1; ev.push({ k: "key", c: i }); }   /* the end of the move checks it still holds on */
    if (k === T.GEM && !(st.gems >>> L.gemIdx[i] & 1)) { st.gems |= 1 << L.gemIdx[i]; ev.push({ k: "gem", c: i, left: L.gems.length - popcount(st.gems) }); }
    if (k === T.CHEST && chestOpen(L, st)) { st.won = true; ev.push({ k: "win", c: i }); return END; }
    if (k === T.SWITCH) { st.sw ^= 1; ev.push({ k: "switch", c: i, sw: st.sw }); if (!grip(L, st, ev)) return END; return STOP; }
    if (k === T.PORTAL && how !== "warp") return warp(L, st, L.twin[i], ev);
    if (how !== "pull") {
      const m = magnetFor(L, st, i);
      if (m) {
        /* already on the magnet's face: it just holds you there */
        if (m.k === 1 && st.a === m.d) { ev.push({ k: "hold", c: i, a: st.a, f: st.f, m: m.m }); return STOP; }
        return pull(L, st, m, ev);
      }
    }
    if (k === T.GOO && how === "dash") { ev.push({ k: "goo", c: i }); return STOP; }
    return GO;
  }
  function popcount(v) { v = v - ((v >>> 1) & 0x55555555); v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return ((v + (v >>> 4) & 0xF0F0F0F) * 0x1010101) >>> 24; }
  function warp(L, st, q, ev) {
    let a = -1;
    for (const d of [st.a, st.f, opp(st.f), opp(st.a)]) if (solid(L, st, L.nb[q * 4 + d])) { a = d; break; }
    if (a < 0) { st.c = q; return die(st, "fall", ev); }
    const f = isPerp(st.f, a) ? st.f : st.a;
    const r = enter(L, st, q, a, f, "warp", ev);
    return r === GO ? STOP : r;
  }
  /* a magnet's pull: fly straight to it, painting the cells on the way, and hold on to it */
  function pull(L, st, m, ev) {
    const d = m.d, f = isPerp(st.f, d) ? st.f : st.a;
    let x = st.c;
    while (L.nb[x * 4 + d] !== m.m) {
      x = L.nb[x * 4 + d];
      ev.push({ k: "pull", c: x, a: d, f: f });
      if (painted(L, st, x)) { st.c = x; return die(st, "trail", ev); }
      if (L.kind[x] === T.LASER || pulseOn(L, x, st.t)) { st.c = x; return die(st, "laser", ev); }
      if (L.saws.length && sawAt(L, x, st.t)) { st.c = x; return die(st, "saw", ev); }
      paint(L, st, x, ev);
      const k = L.kind[x];
      if (k === T.KEY && !st.key) { st.key = 1; ev.push({ k: "key", c: x }); }
      if (k === T.GEM && !(st.gems >>> L.gemIdx[x] & 1)) { st.gems |= 1 << L.gemIdx[x]; ev.push({ k: "gem", c: x, left: L.gems.length - popcount(st.gems) }); }
      if (k === T.CHEST && chestOpen(L, st)) { st.c = x; st.a = d; st.f = f; st.won = true; ev.push({ k: "win", c: x }); return END; }
    }
    ev.push({ k: "hold", c: x, a: d, f: f, m: m.m });
    if (!place(L, st, x, d, f, ev)) return END;
    return STOP;
  }
  /* dash: slide in direction s until the next cell ahead is solid, then stop (see the feet / facing rule above) */
  function slide(L, st, s, ev) {
    const a0 = st.a, along = isPerp(s, a0), f = along ? s : st.f;
    paint(L, st, st.c, ev);
    for (;;) {
      const nx = L.nb[st.c * 4 + s];
      if (nx < 0 || solid(L, st, nx)) break;
      /* dead, won, or stopped by what it entered (goo, a switch, a portal, a magnet) */
      if (enter(L, st, nx, a0, f, "dash", ev, s) !== GO) return;
    }
    /* the wall ahead stops it: still beside its own wall, it skids to a stop on it; else it plants its feet on the wall it hit */
    if (along && solid(L, st, L.nb[st.c * 4 + a0])) return;
    const nf = along ? opp(a0) : st.f;
    ev.push({ k: "plant", c: st.c, a: s, f: nf });
    place(L, st, st.c, s, nf, ev);
  }
  /* phase through the wall ahead in direction s: false if it can't be done (nothing changes) */
  function phase(L, st, s, ev) {
    if (L.kind[st.c] === T.NULL) return false;
    const thru = [];
    let x = L.nb[st.c * 4 + s];
    while (x >= 0 && solid(L, st, x)) {
      const k = L.kind[x];
      if (k === T.WARD || k === T.GATE) return false;
      if (k === T.OW && L.aux[x] !== s) return false;
      thru.push(x); x = L.nb[x * 4 + s];
    }
    if (x < 0 || L.kind[x] === T.NULL) return false;
    const na = opp(s), nf = isPerp(st.f, na) ? st.f : st.a;
    ev.push({ k: "dive", c: st.c, a: st.a, f: st.f, s: s, thru: thru });
    enter(L, st, x, na, nf, "phase", ev);
    return true;
  }
  /* The one move function. Returns the move's events, or null if the swipe does nothing (state untouched). */
  function move(L, st, s) {
    if (st.dead || st.won) return null;
    const ev = [];
    if (solid(L, st, L.nb[st.c * 4 + s])) { if (!phase(L, st, s, ev)) return null; }
    else slide(L, st, s, ev);
    /* at rest it must hold on to a wall: a key may have opened the gate under it, goo may have stopped it in the air */
    if (!st.dead && !st.won && !solid(L, st, L.nb[st.c * 4 + st.a])) grip(L, st, ev);
    /* the move is over: the sentries look, then the clock ticks (pulse lasers flip, saws step) */
    if (!st.dead && !st.won) {
      for (const e of L.eyes) if (sight(L, st, e).indexOf(st.c) >= 0) { ev.push({ k: "seen", eye: e }); die(st, "seen", ev); break; }
    }
    st.t++;
    if (!st.dead && !st.won) {
      /* late: it happened as the clock ticked, after the move itself */
      if (pulseOn(L, st.c, st.t)) { die(st, "laser", ev); ev[ev.length - 1].late = true; }
      else if (L.saws.length && sawAt(L, st.c, st.t)) { die(st, "saw", ev); ev[ev.length - 1].late = true; }
    }
    return ev;
  }

  /* stars from the filled cells: 4 = three rainbow stars (the solver's minimum), then 3, 2, 1 */
  function starsFor(par, used) {
    const extra = used - par;
    if (extra <= 0) return 4;
    if (extra <= Math.max(1, Math.ceil(par * 0.25))) return 3;
    if (extra <= Math.max(2, Math.ceil(par * 0.6))) return 2;
    return 1;
  }
  function starBands(par) {
    return { rainbow: par, three: par + Math.max(1, Math.ceil(par * 0.25)), two: par + Math.max(2, Math.ceil(par * 0.6)) };
  }

  return { DX: DX, DY: DY, DN: DN, T: T, CHARS: CHARS, DEATH: DEATH, opp: opp, isPerp: isPerp,
    compile: compile, newState: newState, clone: clone, key: key, painted: painted, solid: solid, move: move,
    sawPos: sawPos, pulseOn: pulseOn, chestOpen: chestOpen, sight: sight, magnetFor: magnetFor,
    starsFor: starsFor, starBands: starBands, popcount: popcount };
});
