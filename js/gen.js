/* ---- gen.js ----
   ============================================================================
   GEN: the level tools, in the browser as well as in Node. The optimal solver, the walk of a level's whole state
   graph, the analyzer and the obstacle relevance test, the difficulty formula, the map search that proposed the 30
   levels, and Infinite Light's maze generator. tools/solve.js, tools/gen.js and tools/difficulty.js are this file's
   command lines: they measure with exactly this code, and so does the game (in js/gen-worker.js), so a maze is judged
   the same way wherever it is made. Everything plays RULES.move (js/rules.js).

   Each long job is written as a step-wise job (a function*): it yields every so often, so it can run to its end in one
   go (run(), as the tools and the worker do) or a few milliseconds at a time on the page's own thread (when a worker
   can't be had, e.g. from file://). The plain functions (solve, explore, analyze, relevance, difficulty, search, make)
   run their job to its end; the ones ending in G hand the job back.

   The measures:
     solve(def)       par (the fewest cells any solution fills) and one optimal sol (fewest moves among those; ties
                      broken U R D L), on the full state (RULES.key)
     explore(def)     the whole state graph
     analyze(def)     par, sol, moves; phases, slides, air, plants; needPhase; fastUsed; choices and traps along sol;
                      doomed; uses; unused floor (see below)
     relevance(def)   takes away each obstacle in turn and re-solves: an obstacle matters when that changes par or
                      whether the level can be solved at all
     formula(a, rel)  the difficulty score D (WEIGHTS), from those measures
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === "object" && module.exports;
  const G = factory(node ? require("./rules.js") : root.RULES, node ? require("./levels.js") : { LEVELS: LEVELS, OBSTACLES: OBSTACLES });
  if (node) module.exports = G; else root.GEN = G;
})(typeof self !== "undefined" ? self : this, function (R, LV) {
  "use strict";
  const T = R.T;

  /* a state's identity for the searches: what RULES.key says (position, feet, facing, the move count modulo the period,
     collapsed crumbles, the key, the switch, gems taken and the trail), packed into a short string of 16-bit codes
     rather than written out in decimal: the same states are told apart and the same ones are one, so every search
     finds what it would with RULES.key, only sooner */
  const kbuf = [];
  function skey(L, st) {
    const t = st.trail;
    kbuf.length = 0;
    kbuf.push(st.c, st.a * 4 + st.f, st.t % L.period, st.crumb & 0xFFFF, st.crumb >>> 16, st.key * 2 + st.sw, st.gems & 0xFFFF, st.gems >>> 16);
    for (let i = 0; i < t.length; i++) kbuf.push(t[i] & 0xFFFF, t[i] >>> 16);
    return String.fromCharCode.apply(null, kbuf);
  }

  /* run a step-wise job to its end */
  function run(job) { let r = job.next(); while (!r.done) r = job.next(); return r.value; }

  /* ---------------- the optimal solver ----------------
     An exhaustive search over the full state (position, feet, facing, the trail's bits, collapsed crumbles, the key,
     gems taken, the switch, and the move count modulo the period of the pulse lasers and saws: that is RULES.key),
     playing every swipe through RULES.move, so it plays exactly the game the player plays.
     solve is a Dijkstra on (cells filled, moves): it returns the par and one optimal solution in U R D L, the one with
     the fewest moves among those that fill par cells (ties broken by the order U R D L, so the result is
     deterministic), or { par: null } when the chest can't be reached.
     explore walks the whole state graph instead and returns it, for analyze to measure. It keeps each state's moves'
     events only when asked (opt.events), as they cost much memory in a big graph. */

  /* a binary min-heap of ids ordered by a priority array */
  function Heap(pri) {
    const h = [];
    return {
      get size() { return h.length; },
      push: function (id) {
        h.push(id); let i = h.length - 1;
        while (i > 0) { const p = (i - 1) >> 1; if (pri[h[p]] <= pri[id]) break; h[i] = h[p]; i = p; }
        h[i] = id;
      },
      pop: function () {
        const top = h[0], last = h.pop();
        if (h.length) {
          let i = 0; const n = h.length;
          for (;;) {
            let c = 2 * i + 1; if (c >= n) break;
            if (c + 1 < n && pri[h[c + 1]] < pri[h[c]]) c++;
            if (pri[h[c]] >= pri[last]) break;
            h[i] = h[c]; i = c;
          }
          h[i] = last;
        }
        return top;
      }
    };
  }

  /* opt: maxStates (give up past this many states: { par: null, gaveUp: true }), noPhase (no dives allowed), from (a
     state to start from instead of the level's start) */
  function* solveG(def, opt) {
    opt = opt || {};
    const L = def.N ? def : R.compile(def), max = opt.maxStates || 3e6, M = 1 << 12;
    const st0 = opt.from ? R.clone(opt.from) : R.newState(L);
    const ids = new Map(), sts = [], from = [], via = [], pri = [];
    const heap = Heap(pri);
    const add = function (st, p, d, terminal) {
      const c = st.used * M + (p < 0 ? 0 : (pri[p] % M) + 1);
      if (!terminal) {
        const k = skey(L, st), old = ids.get(k);
        if (old !== undefined) {
          if (pri[old] <= c) return;
          sts[old] = st; from[old] = p; via[old] = d; pri[old] = c; heap.push(old); return;
        }
        ids.set(k, sts.length);
      }
      const id = sts.length;
      sts.push(st); from.push(p); via.push(d); pri.push(c); heap.push(id);
    };
    add(st0, -1, -1, false);
    const done = [];
    let expanded = 0;
    while (heap.size) {
      const id = heap.pop();
      if (done[id]) continue;
      done[id] = 1;
      const st = sts[id];
      if (st.won) {
        let sol = "";
        for (let i = id; from[i] >= 0; i = from[i]) sol = R.DN[via[i]] + sol;
        return { par: st.used, sol: sol, moves: sol.length, states: ids.size, L: L };
      }
      if (st.dead) continue;
      if (++expanded > max) return { par: null, gaveUp: true, states: ids.size, L: L };
      if ((expanded & 1023) === 0) yield;
      for (let d = 0; d < 4; d++) {
        const s1 = R.clone(st), ev = R.move(L, s1, d);
        if (!ev) continue;
        if (opt.noPhase && ev.some(function (e) { return e.k === "dive"; })) continue;
        if (s1.dead) continue;
        add(s1, id, d, s1.won);
      }
    }
    return { par: null, states: ids.size, L: L };
  }

  /* the whole state graph: nodes[i] = { st, out: [4 x (node id | -1 none | -2 dead | -3 won)], ev: [4 x events] (with
     opt.events) }, and ids: RULES.key of a state -> its node id */
  function* exploreG(def, opt) {
    opt = opt || {};
    const L = def.N ? def : R.compile(def), max = opt.maxStates || 4e5, keepEv = !!opt.events;
    const ids = new Map(), nodes = [];
    const add = function (st) {
      const k = skey(L, st); let id = ids.get(k);
      if (id === undefined) { id = nodes.length; ids.set(k, id); nodes.push({ st: st, out: null, ev: null }); }
      return id;
    };
    add(R.newState(L));
    for (let i = 0; i < nodes.length; i++) {
      if (nodes.length > max) return { L: L, nodes: nodes, ids: ids, gaveUp: true };
      if ((i & 511) === 511) yield;
      const n = nodes[i]; n.out = [-1, -1, -1, -1]; if (keepEv) n.ev = [null, null, null, null];
      for (let d = 0; d < 4; d++) {
        const s1 = R.clone(n.st), ev = R.move(L, s1, d);
        if (!ev) continue;
        if (keepEv) n.ev[d] = ev;
        n.out[d] = s1.won ? -3 : s1.dead ? -2 : add(s1);
        if (s1.won) n.winUsed = Math.min(n.winUsed === undefined ? 1e9 : n.winUsed, s1.used);
      }
    }
    return { L: L, nodes: nodes, ids: ids, gaveUp: false };
  }

  /* ---------------- measuring ----------------
     analyze(def) plays the whole state graph (explore) and the optimal solver, and measures what makes a level a
     puzzle rather than a corridor:
       par, sol, moves         the optimal solution (fewest cells, then fewest moves)
       phases, slides          dives and dashes in sol; air / plants: dashes in sol that cross a gap or stop in the open
       needPhase               no solution without diving, or only a worse one
       fastUsed                cells filled by the fewest-moves solution (> par: the quick way isn't the cheap way)
       choices, traps          along sol: other swipes that do something and don't kill at once; those of them after
                               which the chest can't be reached any more (a trap you only find out about later)
       doomed                  share of reachable states from which the chest can't be reached
       uses                    the obstacles sol makes use of (takes the key, stops in goo, warps, is pulled...)
       unused                  floor cells no reachable state ever stands in or paints (never wanted) */
  function* analyzeG(def, opt) {
    opt = opt || {};
    const L = R.compile(def);
    const r = yield* solveG(L, { maxStates: opt.maxStates || 4e5 });
    const out = { par: r.par, sol: r.sol || null, moves: r.sol ? r.sol.length : 0, gaveUp: !!r.gaveUp };
    if (r.par === null) return out;
    const g = yield* exploreG(L, { maxStates: opt.maxStates || 4e5 });
    out.states = g.nodes.length;
    if (g.gaveUp) { if (opt.light) return yield* lightG(L, r, out); out.gaveUp = true; return out; }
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
    yield;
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
      const id = ids.get(skey(L, st)), nd = nodes[id], want = R.DN.indexOf(r.sol[m]);
      for (let d = 0; d < 4; d++) {
        if (d === want) continue;
        const o = nd.out[d];
        if (o >= 0 || o === -3) { choices++; if (o >= 0 && !can[o]) { traps++; if (m === 0) firstTrap++; } }
      }
      const ev = R.move(L, st, want);
      usesOf(L, ev, use);
      if (ev.some(function (e) { return e.k === "dive"; })) phases++;
      else {
        slides++;
        if (ev.some(function (e) { return e.k === "dash" && e.air; })) air++;
        if (ev.some(function (e) { return e.k === "plant"; })) plants++;
      }
    }
    Object.assign(out, { choices: choices, traps: traps, firstTrap: firstTrap, phases: phases, slides: slides, air: air, plants: plants, uses: uses });
    yield;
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
    const s0 = R.newState(L), unusedAt = [];
    for (let i = 0; i < L.N; i++) if (!R.solid(L, s0, i) && !seen[i] && L.kind[i] !== T.LASER && L.kind[i] !== T.PULSE && L.kind[i] !== T.TRACK) { unused++; unusedAt.push(i); }
    out.unused = unused; out.unusedAt = unusedAt;
    const np = yield* solveG(L, { noPhase: true, maxStates: opt.maxStates || 4e5 });
    out.needPhase = np.par === null || np.par > r.par;
    if (np.gaveUp) out.gaveUp = true;   /* can't tell whether it needs a dive */
    return out;
  }
  /* which obstacles a move makes use of: takes the key, stops in goo, collapses a block, hits the switch, warps, is
     pulled by a magnet, slips through a pulse laser while it is off or across a saw's track, dives a one-way wall */
  function usesOf(L, ev, use) {
    for (const e of ev) {
      if (e.k === "key" || e.k === "goo" || e.k === "crumble" || e.k === "switch" || e.k === "warp" || e.k === "gem") use(e.k);
      if (e.k === "pull" || e.k === "hold") use("magnet");
      if (e.k === "dash" && L.kind[e.c] === T.PULSE) use("pulse");
      if (e.k === "dash" && L.kind[e.c] === T.TRACK) use("track");
      if (e.k === "dive" && e.thru.some(function (x) { return L.kind[x] === T.OW; })) use("oneway");
    }
  }

  /* when the state graph is too big to walk (shards multiply it): the same measures where they can be had without it.
     choices and traps by solving from each other swipe along sol; unused from a walk that ignores the trail (so it can
     only miss floor that is really unused); doomed and the fastest route are not measured */
  function* lightG(L, r, out) {
    let st = R.newState(L), choices = 0, traps = 0, firstTrap = 0, phases = 0, slides = 0, air = 0, plants = 0;
    const uses = {}, use = function (k) { uses[k] = (uses[k] || 0) + 1; };
    for (let m = 0; m < r.sol.length; m++) {
      const want = R.DN.indexOf(r.sol[m]);
      for (let d = 0; d < 4; d++) {
        if (d === want) continue;
        const s1 = R.clone(st), ev = R.move(L, s1, d);
        if (!ev || s1.dead) continue;
        choices++;
        if (!s1.won && (yield* solveG(L, { from: s1, maxStates: 2e5 })).par === null) { traps++; if (m === 0) firstTrap++; }
      }
      const ev = R.move(L, st, want);
      usesOf(L, ev, use);
      if (ev.some(function (e) { return e.k === "dive"; })) phases++;
      else { slides++; if (ev.some(function (e) { return e.k === "dash" && e.air; })) air++; if (ev.some(function (e) { return e.k === "plant"; })) plants++; }
    }
    const seen = new Uint8Array(L.N), ids = new Set(), q = [R.newState(L)];
    const blank = function (s) { s = R.clone(s); s.trail.fill(0); s.used = 0; return s; };
    q[0] = blank(q[0]); ids.add(skey(L, q[0]));
    for (let h = 0; h < q.length && h < 2e5; h++) {
      if ((h & 511) === 511) yield;
      seen[q[h].c] = 1;
      for (let d = 0; d < 4; d++) {
        const s1 = R.clone(q[h]), ev = R.move(L, s1, d);
        if (!ev) continue;
        for (const e of ev) if (e.c !== undefined && (e.k === "dash" || e.k === "phase" || e.k === "warp" || e.k === "pull")) seen[e.c] = 1;
        if (s1.dead || s1.won) continue;
        const b = blank(s1), k = skey(L, b);
        if (!ids.has(k)) { ids.add(k); q.push(b); }
      }
    }
    let unused = 0;
    const s0 = R.newState(L);
    for (let i = 0; i < L.N; i++) if (!R.solid(L, s0, i) && !seen[i] && L.kind[i] !== T.LASER && L.kind[i] !== T.PULSE && L.kind[i] !== T.TRACK) unused++;
    const np = yield* solveG(L, { noPhase: true, maxStates: 4e5 });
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
  /* opt.maxStates: the solver's limit for each try (a try that gives up says so: gaveUp, and then its par says nothing).
     opt.quick: stop at the first obstacle that doesn't matter (or whose try gave up), for a search that only needs to
     know whether they all do */
  function* relevanceG(def, base, opt) {
    opt = opt || {};
    base = base || (yield* solveG(def, { maxStates: opt.maxStates }));
    const out = [];
    for (const u of units(def)) {
      const tried = [];
      for (const ch of PLAIN[u.ch]) {
        let r;
        try { r = yield* solveG(withCells(def, u.cells, ch), { maxStates: opt.maxStates || 4e5 }); } catch (e) { tried.push({ ch: ch, par: "error" }); continue; }
        tried.push(r.gaveUp ? { ch: ch, par: null, gaveUp: true } : { ch: ch, par: r.par });
        /* one try that changes par is enough to know it matters */
        if (opt.quick && !r.gaveUp && r.par !== base.par) break;
      }
      const v = { ch: u.ch, cells: u.cells, tried: tried, matters: tried.some(function (t) { return t.par !== base.par; }) };
      out.push(v);
      if (opt.quick && (!v.matters || tried.some(function (t) { return t.gaveUp; }))) { out.partial = true; break; }
    }
    return out;
  }

  /* ---------------- the difficulty score ----------------
     One fixed, objective score per maze, measured only from analyze() and relevance():

       D = 1.0 × par                      cells in the optimal solution
         + 2.0 × moves                    swipes in the optimal solution
         + 1.5 × phases                   dives the solution needs
         + 3.0 × traps                    swipes along sol that look fine but doom the run
         + 0.5 × choices                  live alternatives along sol
         + 20  × doomed                   share (0–1) of reachable states that can't win
         + 1.0 × max(0, fastUsed − par)   how much the "quick" route misleads
         + 4.0 × relevantObstacleKinds    distinct obstacle kinds that matter
         + (needPhase ? 3 : 0)

     The weights were fixed before any level was designed and are never tuned to fit. tools/difficulty.js holds the
     levels' curve; Infinite Light aims each maze at the score of a level (DIFFS below). */
  const WEIGHTS = { par: 1.0, moves: 2.0, phases: 1.5, traps: 3.0, choices: 0.5, doomed: 20, misled: 1.0, kinds: 4.0, needPhase: 3 };
  /* the state limit for every search: high enough that none of the levels comes near it */
  const MAX_STATES = 4e6;
  /* the obstacle kind (OBSTACLES[].k) each map character belongs to */
  const KIND = {
    "-": "laser", "^": "spike", "X": "ward", "g": "goo", "%": "crumble", "k": "key", "G": "key", "~": "pulse", "=": "pulse",
    "E": "eye", "U": "oneway", "R": "oneway", "D": "oneway", "L": "oneway", "w": "switch", "r": "switch", "b": "switch",
    "p": "portal", "q": "portal", "n": "null", "M": "magnet", "*": "gem", "s": "saw"
  };
  function formula(a, rel) {
    const kinds = {};
    for (const u of rel) if (u.matters) kinds[KIND[u.ch]] = 1;
    const parts = {
      par: a.par, moves: a.moves, phases: a.phases, traps: a.traps, choices: a.choices, doomed: a.doomed,
      misled: Math.max(0, a.fastUsed - a.par), kinds: Object.keys(kinds).length, needPhase: a.needPhase ? 1 : 0
    };
    let D = 0;
    for (const k in WEIGHTS) D += WEIGHTS[k] * parts[k];
    return { D: D, parts: parts };
  }
  /* the whole measure of one maze, on its whole state graph: a measure that gives up (too many states) is an error,
     never a guess. { D, parts, a (analyze), rel (relevance) } */
  function* difficultyG(def, opt) {
    opt = opt || {};
    const max = opt.maxStates || MAX_STATES, what = (def.n ? "level " + def.n + " " : "") + def.name;
    const a = yield* analyzeG(def, { maxStates: max });
    if (a.par === null) throw new Error(what + (a.gaveUp ? ": the solver gave up" : ": unsolvable"));
    if (a.gaveUp) throw new Error(what + ": the state graph is too big to walk (" + a.states + "+ states)");
    const rel = yield* relevanceG(def, { par: a.par }, { maxStates: max });
    for (const u of rel) if (u.tried.some(function (t) { return t.gaveUp; })) throw new Error(what + ": the solver gave up without " + u.ch);
    const f = formula(a, rel);
    return { D: f.D, parts: f.parts, a: a, rel: rel };
  }

  /* ---------------- maps ---------------- */
  /* a seed's bits stirred (murmur3's finaliser), so seeds that are close together (a test's are) still make unrelated
     mazes and names */
  function mix(h) { h >>>= 0; h ^= h >>> 16; h = Math.imul(h, 0x85EBCA6B); h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35); h ^= h >>> 16; return h >>> 0; }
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
  /* solid masses: 3 × 3 squares of the inside of the map that are all wall (the levels have 4 at most) */
  function lumps(map) {
    const H = map.length, W = map[0].length;
    let n = 0;
    for (let y = 1; y + 3 <= H; y++) for (let x = 1; x + 3 <= W; x++) {
      let all = true;
      for (let dy = 0; dy < 3 && all; dy++) for (let dx = 0; dx < 3; dx++) if (WALLISH.indexOf(map[y + dy][x + dx]) < 0) { all = false; break; }
      if (all) n++;
    }
    return n;
  }
  /* the share of the inside of the map that is floor (the levels have 0.44 to 0.63, the first level aside) */
  function openness(map) {
    let f = 0, n = 0;
    for (let y = 1; y < map.length - 1; y++) for (let x = 1; x < map[y].length - 1; x++) { n++; if (WALLISH.indexOf(map[y][x]) < 0) f++; }
    return n ? f / n : 0;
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

  /* ---------------- the levels' map search ----------------
     search(spec) anneals maps for a level spec ({ W, H, start: a map to begin from, obstacles, targets, targetD }) and
     keeps the best few. The score wants the targets (moves, par, dives), choices and traps, a quick way that isn't the
     cheap one, and every obstacle mattering; with targetD, a difficulty score as close to it as can be; and for looks:
     no unused floor, no scraps of floor, few wall/floor checkerboards, a start on the floor, close to the map it began
     from; with minFirst, that many live first swipes (wFirst and wStart weigh those and the start on the floor).
     spec.zones (rows like the map's, "n" or ".") makes a wall flipped open there null field instead of plain floor, so
     a maze of null field stays one field. It proposed the candidate maps for js/levels.js, which were then picked and
     touched up by hand and re-checked by tools/check-levels.js and tools/difficulty.js. */
  function* scoreG(def, spec) {
    const bad = misshapen(def.map);
    if (bad) return { s: -5e6 - bad, a: null };
    let a;
    try { a = yield* analyzeG(def, { maxStates: spec.maxStates || 6e4, light: spec.light }); } catch (e) { return { s: -1e9, a: null }; }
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
      const k = liveFirst(R.compile(def));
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
      const rel = yield* relevanceG(def, { par: a.par }, { maxStates: spec.maxStates || 6e4 });
      a.idle = rel.filter(function (u) { return !u.matters; }).length;
      s -= (spec.idle || 150) * a.idle;
      /* the difficulty score: as close to the level's target as can be */
      if (spec.targetD) {
        const f = formula(a, rel);
        a.D = f.D; a.dparts = f.parts;
        s -= (spec.wD || 3000) * Math.abs(f.D / spec.targetD - 1);
      }
    }
    return { s: s, a: a };
  }
  /* how many first swipes do something and don't end the run */
  function liveFirst(L) {
    const s0 = R.newState(L);
    let k = 0;
    for (let d = 0; d < 4; d++) { const s1 = R.clone(s0), ev = R.move(L, s1, d); if (ev && !s1.dead) k++; }
    return k;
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
  /* near (optional): only cells whose "x,y" key is in it */
  function place(rows, o, rnd, near) {
    if (o.ch === "s") {
      /* a saw on a straight track of 2..4 floor cells */
      const fl = cellsOf(rows, ".").filter(function (c) { return !near || near[c[0] + "," + c[1]]; });
      if (!fl.length) return false;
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
      if (near && !near[c[0] + "," + c[1]]) return false;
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
  function* searchG(spec, opt) {
    opt = opt || {};
    const rnd = rng(opt.seed || 1), iters = opt.iters || 2000, keep = opt.keep || 5, best = [];
    for (let rn = 0; rn < (opt.runs || 4); rn++) {
      let rows = spec.start ? spec.start.map(function (r) { return r.split(""); }) : randomMap(spec, rnd);
      if (!furnish(rows, spec, rnd)) continue;
      let cur = yield* scoreG({ name: "gen", map: rows.map(function (r) { return r.join(""); }) }, spec), temp = opt.temp || 30;
      for (let i = 0; i < iters; i++) {
        const nr = mutate(rows, spec, rnd), def = { name: "gen", map: nr.map(function (r) { return r.join(""); }) };
        let sc;
        try { R.compile(def); sc = yield* scoreG(def, spec); } catch (e) { continue; }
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
        if (opt.log && (i + 1) % (opt.logEvery || 100) === 0) opt.log(rn, i + 1, cur, best[0]);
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

  /* ---------------- Infinite Light ----------------
     An endless run of mazes made here and now, never picked from a list. Each difficulty is pinned to the score D of
     a level (DIFFS: easy is level 10, medium level 20, hard level 25), measured from the level itself with
     difficulty() above, so a retuned level moves its difficulty with it.

     make(o) makes one maze. Each try draws a size round the level's (a little bigger or smaller), a set of obstacle
     kinds (as many as the level has, give or take; o.weights favours the kinds the run hasn't seen for a while) and a
     random map of walls and floor, then anneals it towards the target D:
       - every candidate is measured for real (analyze, and relevance once it is near the target), on the same rules
         and with the same formula as the levels;
       - floor no state ever reaches is filled with wall, and an obstacle that doesn't matter is moved;
       - it is accepted only when: it can be solved (and no measure gave up), D is within ±2% of the target (±5% once
         o.widenAfter candidates have been measured without one), every obstacle matters, no floor is unused, there
         are no scraps of floor or bad beams, the start is on the floor with at least two first swipes that do
         something and live, no first swipe opens the chest, it has a trap on medium and hard, and it is not too like
         any maze in o.avoid (signature, similar) or the 30 levels.
     A try that runs out of candidates (o.iters) starts again from a new seed; the bar is never lowered past ±5%.
     The result: { map, par, sol, D, parts, kinds, seed, sig, name, band, tries, evals }. Everything comes from the seed
     (and o.weights, o.recent, o.avoid), so the same request makes the same maze. */
  const DIFFS = [
    { k: "easy", lv: 10, iters: 500, patience: 200, cap: 8e3, soft: 1500, relWin: 1, widen: 2500, wall: 0.44 },
    { k: "medium", lv: 20, iters: 700, patience: 250, cap: 1.2e4, soft: 4000, relWin: 0.3, widen: 3000, wall: 0.44 },
    { k: "hard", lv: 25, iters: 800, patience: 300, cap: 3e4, soft: 10000, relWin: 0.2, widen: 5000, wall: 0.5, base: "null" }
  ];
  const KINDS = ["laser", "spike", "ward", "goo", "crumble", "key", "pulse", "eye", "oneway", "switch", "portal", "null", "magnet", "gem", "saw"];
  /* what each kind puts on the map (furnish / place); the null field is a zone of the map instead (zone below) */
  function kit(k, rnd) {
    switch (k) {
      case "laser": return [{ ch: "-", n: 1 }];
      case "spike": return [{ ch: "^", n: 1 }];
      case "ward": return [{ ch: "X", n: 1 }];
      case "goo": return [{ ch: "g", n: 1 }];
      case "crumble": return [{ ch: "%", n: 1 }];
      case "key": return [{ ch: "k", n: 1 }, { ch: "G", n: 1 }];
      case "pulse": return [{ ch: rnd() < 0.5 ? "~" : "=", n: 1 }];
      case "eye": return [{ ch: "E", n: 1 }];
      case "oneway": return [{ ch: "URDL"[(rnd() * 4) | 0], n: 1 }];
      case "switch": { const v = rnd(); return [{ ch: "w", n: 1 }].concat(v < 0.4 ? [{ ch: "r", n: 1 }] : v < 0.8 ? [{ ch: "b", n: 1 }] : [{ ch: "r", n: 1 }, { ch: "b", n: 1 }]); }
      case "portal": return [{ ch: "p", n: 2 }];
      case "magnet": return [{ ch: "M", n: 1 }];
      case "gem": return [{ ch: "*", n: 1 }];
      case "saw": return [{ ch: "s", n: 1 }];
      default: return [];
    }
  }
  /* the null field: a block of the map (a third to two thirds of it each way) whose floor is null field */
  function zone(rows, rnd) {
    const H = rows.length, W = rows[0].length;
    const zw = Math.max(2, Math.round((W - 2) * (0.35 + rnd() * 0.35))), zh = Math.max(2, Math.round((H - 2) * (0.35 + rnd() * 0.35)));
    const zx = 1 + ((rnd() * (W - 1 - zw)) | 0), zy = 1 + ((rnd() * (H - 1 - zh)) | 0);
    const z = rows.map(function (r, y) { return r.map(function (c, x) { return x >= zx && x < zx + zw && y >= zy && y < zy + zh ? "n" : "."; }); });
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (z[y][x] === "n" && rows[y][x] === ".") rows[y][x] = "n";
    return z;
  }

  /* each difficulty's target, measured from its level (and kept, so a page or worker measures each level once) */
  const TARGETS = [];
  function* targetG(i) {
    if (TARGETS[i]) return TARGETS[i];
    const def = LV.LEVELS[DIFFS[i].lv - 1], m = yield* difficultyG(def), L = R.compile(def);
    TARGETS[i] = { D: m.D, W: L.W, H: L.H, kinds: m.parts.kinds, par: m.parts.par, moves: m.parts.moves, key: levelKey(i) };
    return TARGETS[i];
  }
  /* a fingerprint of a difficulty's level, so a target measured earlier (and saved) is only reused for that level */
  function levelKey(i) {
    const def = LV.LEVELS[DIFFS[i].lv - 1], s = def.map.join("/") + "|" + def.par + "|" + def.sol;
    let h = 0x811C9DC5;
    for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 0x01000193); }
    return DIFFS[i].lv + ":" + (h >>> 0).toString(36);
  }
  /* a target measured before (and saved); null forgets this page's, so it is measured again when next needed */
  function setTarget(i, t) { if (t === null) TARGETS[i] = undefined; else if (t && t.key === levelKey(i) && t.D > 0) TARGETS[i] = t; }
  function targetKnown(i) { return TARGETS[i] || null; }

  /* ---------------- how alike two mazes are ----------------
     A maze's signature: its obstacle kinds, its size, where its start and chest are (quadrants), its first move, its
     sol, and a coarse fingerprint of its layout: the map cut into a 4 × 4 grid of wall density. Two mazes are too
     alike when they have the same sol, or the same obstacle kinds and fingerprints closer than SIMILAR: the layouts'
     correlation, with a little of how alike their sols' move sequences are. */
  const SIMILAR = 0.8;
  function signature(map, sol) {
    const H = map.length, W = map[0].length, kinds = {}, g = [];
    let sq = 0, cq = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const ch = map[y][x];
      if (KIND[ch]) kinds[KIND[ch]] = 1;
      const q = (x * 2 >= W ? 1 : 0) + (y * 2 >= H ? 2 : 0);
      if (ch === "S") sq = q; if (ch === "C") cq = q;
    }
    for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
      let w = 0, n = 0;
      for (let y = Math.floor(gy * H / 4); y < Math.floor((gy + 1) * H / 4); y++) for (let x = Math.floor(gx * W / 4); x < Math.floor((gx + 1) * W / 4); x++) { n++; if (WALLISH.indexOf(map[y][x]) >= 0) w++; }
      g.push(n ? Math.round(w / n * 100) / 100 : 1);
    }
    return { k: Object.keys(kinds).sort().join(","), W: W, H: H, g: g, sol: sol, sq: sq, cq: cq, first: sol[0] };
  }
  function corr(a, b) {
    let ma = 0, mb = 0; for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i]; }
    ma /= a.length; mb /= b.length;
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < a.length; i++) { const u = a[i] - ma, v = b[i] - mb; ab += u * v; aa += u * u; bb += v * v; }
    return aa && bb ? ab / Math.sqrt(aa * bb) : aa === bb ? 1 : 0;
  }
  /* 1 - the edit distance between two move sequences over the longer one's length */
  function seqSim(a, b) {
    if (!a.length || !b.length) return a === b ? 1 : 0;
    let prev = []; for (let j = 0; j <= b.length; j++) prev.push(j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
      prev = cur;
    }
    return 1 - prev[b.length] / Math.max(a.length, b.length);
  }
  function likeness(a, b) { return 0.75 * corr(a.g, b.g) + 0.25 * seqSim(a.sol, b.sol); }
  function similar(a, b) { return a.sol === b.sol || (a.k === b.k && likeness(a, b) >= SIMILAR); }
  let levelSigs = null;
  function levelSignatures() { return levelSigs || (levelSigs = LV.LEVELS.map(function (d) { return signature(d.map, d.sol); })); }

  /* ---------------- names ----------------
     Two words in the levels' flavour (Cinder Fall, Copper Lock, Still Water...): a light, fire, stone or weather word
     and a place, from the seed; never one of the levels' names, nor one in avoid (the run's names so far), and sharing
     no word with the last three of those */
  const NAME_A = ["Ember", "Cinder", "Ash", "Amber", "Lantern", "Candle", "Glimmer", "Flare", "Spark", "Torch", "Beacon", "Dusk",
    "Dawn", "Flint", "Slate", "Granite", "Basalt", "Quartz", "Marble", "Obsidian", "Copper", "Iron", "Rust", "Frost", "Hail",
    "Rain", "Mist", "Fog", "Storm", "Thunder", "Gale", "Squall", "Sleet", "Cloud", "Sun", "Moon", "Star", "Prism", "Shadow",
    "Smoke", "Salt", "Glass", "Chalk", "Tallow", "Wick", "Gleam", "Halo", "Kindle", "Blaze", "Soot", "Pewter", "Silver",
    "Gilt", "Opal", "Lumen", "Mirror", "Thaw", "Drift", "Hearth", "Sable"];
  const NAME_B = ["Fall", "Gate", "Cellar", "Hollow", "Marsh", "Bridge", "Lock", "Vault", "Court", "Row", "Cache", "Hall", "Keep",
    "Reach", "Crossing", "Ford", "Well", "Spire", "Steps", "Stair", "Loft", "Yard", "Garden", "Grove", "Pass", "Run", "Den",
    "Nook", "Alcove", "Arch", "Cloister", "Quarry", "Mill", "Kiln", "Forge", "Market", "Lane", "Alley", "Wharf", "Pier",
    "Point", "Rise", "Ridge", "Vale", "Glen", "Moor", "Fen", "Basin", "Sound", "Shore", "Causeway", "Chapel", "Tower",
    "Gallery", "Cistern", "Terrace", "Landing", "Narrows", "Orchard", "Warren"];
  function name(seed, avoid) {
    const rnd = rng(mix(seed ^ 0x5BD1E995) || 1), taken = {}, words = {};
    avoid = avoid || [];
    for (const d of LV.LEVELS) taken[d.name] = 1;
    for (const n of avoid) taken[n] = 1;
    for (const n of avoid.slice(-3)) for (const w of n.split(" ")) words[w] = 1;
    for (let t = 0; t < 400; t++) {
      const a = pick(NAME_A, rnd), b = pick(NAME_B, rnd), n = a + " " + b;
      if (!taken[n] && (t > 300 || (!words[a] && !words[b]))) return n;
    }
    return pick(NAME_A, rnd) + " " + pick(NAME_B, rnd) + " " + (seed % 97);
  }

  /* ---------------- rating a candidate ----------------
     A score to anneal on (higher is better) and whether it passes every rule. ctx: the difficulty's settings, the
     target, the band, the run's recent mazes and the signatures to avoid; it keeps a cache of maps already rated. */
  const ONFLOOR = "#XUDLRM%", OPEN = 0.42;
  function count(ctx, k) { if (ctx.stats) ctx.stats[k] = (ctx.stats[k] || 0) + 1; }
  function copyRows(rows) { return rows.map(function (r) { return r.slice(); }); }
  function* rateG(rows, ctx, depth) {
    depth = depth || 0;
    const map = rows.map(function (r) { return r.join(""); }), key = map.join("/");
    const old = ctx.cache.get(key);
    if (old) return old;
    const out = yield* rateNewG(rows, map, ctx, depth);
    if (ctx.cache.size > 4000) ctx.cache.clear();
    ctx.cache.set(key, out);
    return out;
  }
  function* rateNewG(rows, map, ctx, depth) {
    const def = { name: "infinite", map: map }, out = { rows: rows, map: map, s: -1e9, ok: false };
    if (misshapen(map)) { out.s = -1e6; return out; }
    let L;
    try { L = R.compile(def); } catch (e) { return out; }
    let s = 0;
    /* looks: the start on its feet, no scraps of floor, few checkerboards */
    if (L.sa !== 2) s -= 300;
    const comps = floorParts(map), scraps = comps.filter(function (c) { return c < 3; }).length, lump = lumps(map);
    s -= 8 * scraps + 8 * Math.max(0, comps.length - 4) + 3 * noise(map) + 10 * lump;
    /* past the levels' own limits it costs much more */
    s -= 50 * (Math.max(0, scraps - 3) + Math.max(0, comps.length - 7) + Math.max(0, lump - 4));
    /* and not too much wall: about as much floor as the levels have */
    const open = openness(map);
    s -= 2500 * Math.max(0, OPEN - open);
    out.shape = lump > 4 || open < OPEN ? "lump" : scraps > 3 || comps.length > 7 ? "scrap" : "";
    /* the first swipe: at least two that do something and live, and none that opens the chest */
    const s0 = R.newState(L);
    let live = 0, win1 = 0;
    for (let d = 0; d < 4; d++) { const s1 = R.clone(s0), ev = R.move(L, s1, d); if (ev && !s1.dead) live++; if (s1.won) win1++; }
    s -= 150 * Math.max(0, 2 - live) + 400 * win1;
    ctx.evals++;
    const a = yield* analyzeG(def, { maxStates: ctx.cap });
    count(ctx, a.gaveUp ? "too big" : a.par === null ? "unsolvable" : "measured");
    if (a.par === null || a.gaveUp) { out.s = s - (a.gaveUp ? 6000 : 5000); out.a = a; return out; }
    out.measured = true;
    /* floor that no state ever reaches: fill it with wall and rate that instead */
    if (a.unused && depth < 4) {
      const nr = copyRows(rows);
      let filled = 0;
      for (const i of a.unusedAt) { const x = i % L.W, y = (i / L.W) | 0; if (nr[y][x] === "." || nr[y][x] === "n") { nr[y][x] = "#"; filled++; } }
      if (filled) return yield* rateG(nr, ctx, depth + 1);
    }
    out.a = a;
    s -= 60 * a.unused;
    /* an obstacle cell that is never reached: that obstacle doesn't matter where it is */
    if (a.unused) {
      const us = units(def);
      for (const i of a.unusedAt) {
        const x = i % L.W, y = (i / L.W) | 0;
        const u = us.filter(function (u) { return u.cells.some(function (c) { return c[0] === x && c[1] === y; }); })[0];
        if (u) { out.idle = u; out.near = routeCells(L, a.sol); break; }
      }
    }
    if (ctx.minTraps && a.traps < ctx.minTraps) s -= 80;
    s -= 60 * Math.max(0, a.states / ctx.soft - 1);
    /* D, first as if every obstacle placed matters, then (near the target) with relevance */
    const placed = {};
    for (const r of map) for (let x = 0; x < r.length; x++) if (KIND[r[x]]) placed[KIND[r[x]]] = r[x];
    let f = formula(a, Object.keys(placed).map(function (k) { return { ch: placed[k], matters: true }; })), err = f.D / ctx.D - 1;
    if (!a.unused && Math.abs(err) < ctx.relWin) {
      const rel = yield* relevanceG(def, { par: a.par }, { maxStates: ctx.cap, quick: true });
      const idle = rel.filter(function (u) { return !u.matters || u.tried.some(function (t) { return t.gaveUp; }); });
      if (idle.length || rel.partial) {
        s -= 90; out.idle = idle[0]; out.near = routeCells(L, a.sol);
        /* or do without it: the same maze with that obstacle taken away (if enough kinds are left), rated in turn, so
           a maze near the target sheds the obstacles that don't matter one after another */
        const u = idle[0];
        if (u && depth < 4 && Math.abs(err) < 0.08 && Object.keys(placed).length - (kindLeft(map, u) ? 0 : 1) >= ctx.minKinds) {
          const nr = copyRows(rows);
          if (u.ch === "s") { for (const c of cellsOf(nr, "so")) nr[c[1]][c[0]] = "."; } else for (const c of u.cells) nr[c[1]][c[0]] = PLAIN[u.ch][0] === "o" ? "." : PLAIN[u.ch][0];
          const alt = yield* rateG(nr, ctx, depth + 1);
          if (alt.s > s - 1000 * Math.abs(err)) return alt;
        }
      }
      else { f = formula(a, rel); err = f.D / ctx.D - 1; out.rel = rel; }
    }
    out.D = f.D; out.parts = f.parts; out.err = err;
    s -= 1000 * Math.abs(err);
    /* a little variety from the maze before: its start and chest corners, its first move */
    const sig = signature(map, a.sol), prev = ctx.recent[ctx.recent.length - 1];
    if (prev) { if (prev.sq === sig.sq && prev.cq === sig.cq) s -= 12; if (prev.first === sig.first) s -= 6; }
    out.sig = sig;
    out.s = s;
    /* what turns down a candidate within the band (o.stats) */
    if (ctx.stats && Math.abs(err) <= ctx.band) {
      const add = function (k) { count(ctx, "in band, " + k); };
      add("all"); if (out.idle) add("idle " + out.idle.ch); if (L.sa !== 2) add("start"); if (live < 2) add("first swipes"); if (win1) add("one-swipe win");
      if (a.unused) add("unused floor"); if (scraps > 3 || comps.length > 7) add("scraps"); if (lump > 4) add("lumps"); if (open < OPEN) add("closed");
      if (ctx.minTraps && a.traps < ctx.minTraps) add("no trap"); if (ctx.avoid.some(function (b) { return similar(sig, b); })) add("too alike");
    }
    out.ok = !!out.rel && Math.abs(err) <= ctx.band && L.sa === 2 && live >= 2 && !win1 && !a.unused && scraps <= 3 && comps.length <= 7 && lump <= 4 && open >= OPEN &&
      (!ctx.minTraps || a.traps >= ctx.minTraps) && !ctx.avoid.some(function (b) { return similar(sig, b); });
    return out;
  }
  /* does the map still have that unit's kind with the unit taken away? */
  function kindLeft(map, u) {
    const k = KIND[u.ch], mine = {};
    for (const c of u.cells) mine[c[0] + "," + c[1]] = 1;
    for (let y = 0; y < map.length; y++) for (let x = 0; x < map[y].length; x++) if (KIND[map[y][x]] === k && !mine[x + "," + y] && map[y][x] !== "o") return true;
    return false;
  }
  /* move an obstacle that doesn't matter somewhere else, preferably on or beside the cells the optimal route goes
     through (near), where it is likelier to change it; a null field that doesn't matter turns to plain floor */
  function moveIdle(rows, u, spec, rnd, near) {
    const nr = copyRows(rows);
    /* a one-way wall may need another way round, a pulse laser the other beat, to matter */
    const swap = { U: "URDL", R: "URDL", D: "URDL", L: "URDL", "~": "~=", "=": "~=" }[u.ch];
    if (swap) {
      const ch = swap[(rnd() * swap.length) | 0];
      for (const o of spec.obstacles) if (o.ch === u.ch) o.ch = ch;
      for (const c of u.cells) nr[c[1]][c[0]] = PLAIN[u.ch][0];
      for (const c of cellsOf(nr, u.ch)) nr[c[1]][c[0]] = ch;   /* the others of its kind turn with it (spec has one entry) */
    }
    if (u.ch === "s") { for (const c of cellsOf(nr, "so")) nr[c[1]][c[0]] = "."; }
    else for (const c of u.cells) nr[c[1]][c[0]] = u.ch === "n" ? "." : PLAIN[u.ch][0];
    if (u.ch === "n") return nr;
    if (near && rnd() < 0.8) {
      for (const o of spec.obstacles) {
        let have = cellsOf(nr, o.ch).length;
        while (have < o.n) { if (!place(nr, o, rnd, near) && !place(nr, o, rnd)) return rows; have = cellsOf(nr, o.ch).length; }
      }
      return nr;
    }
    return furnish(nr, spec, rnd) ? nr : rows;
  }
  /* the cells the optimal route goes through, and the cells beside them, as "x,y" keys */
  function routeCells(L, sol) {
    const st = R.newState(L), near = {};
    const mark = function (c) { const x = c % L.W, y = (c / L.W) | 0; near[x + "," + y] = 1; for (let d = 0; d < 4; d++) near[(x + R.DX[d]) + "," + (y + R.DY[d])] = 1; };
    mark(st.c);
    for (const ch of sol) { const ev = R.move(L, st, R.DN.indexOf(ch)) || []; for (const e of ev) if (e.c !== undefined) mark(e.c); }
    return near;
  }
  /* looks: open a wall cell on the edge of a solid mass, next to floor; or fill a scrap of floor (under 3 cells) */
  function breakLump(rows, rnd) {
    const H = rows.length, W = rows[0].length, wall = function (x, y) { return WALLISH.indexOf(rows[y][x]) >= 0; }, cand = [];
    for (let y = 1; y + 3 <= H; y++) for (let x = 1; x + 3 <= W; x++) {
      let all = true;
      for (let dy = 0; dy < 3 && all; dy++) for (let dx = 0; dx < 3; dx++) if (!wall(x + dx, y + dy)) { all = false; break; }
      if (!all) continue;
      for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) {
        const cx = x + dx, cy = y + dy;
        if (rows[cy][cx] !== "#" || !inner(rows, cx, cy)) continue;
        for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (FLOORISH.indexOf(rows[cy + d[1]][cx + d[0]]) >= 0 || "SC".indexOf(rows[cy + d[1]][cx + d[0]]) >= 0) { cand.push([cx, cy]); break; }
      }
    }
    if (!cand.length) return rows;
    const nr = copyRows(rows), c = pick(cand, rnd); nr[c[1]][c[0]] = "."; return nr;
  }
  function fillScrap(rows, rnd) {
    const H = rows.length, W = rows[0].length, seen = {}, small = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      if ((rows[y][x] !== "." && rows[y][x] !== "n") || seen[x + "," + y]) continue;
      const q = [[x, y]], part = []; seen[x + "," + y] = 1;
      let plain = true;
      while (q.length) {
        const c = q.pop(); part.push(c);
        for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = c[0] + d[0], ny = c[1] + d[1], ch = rows[ny][nx];
          if (seen[nx + "," + ny]) continue;
          if (ch === "." || ch === "n") { seen[nx + "," + ny] = 1; q.push([nx, ny]); }
          else if (FLOORISH.indexOf(ch) >= 0 || "SCb".indexOf(ch) >= 0) plain = false;
        }
      }
      if (plain && part.length < 3) small.push(part);
    }
    if (!small.length) return rows;
    const nr = copyRows(rows); for (const c of pick(small, rnd)) nr[c[1]][c[0]] = "#"; return nr;
  }
  /* the start wants a floor under it: move it onto a floor cell that has one */
  function fixStart(rows, rnd) {
    const s = cellsOf(rows, "S")[0];
    if (!s || ONFLOOR.indexOf((rows[s[1] + 1] || [])[s[0]]) >= 0) return;
    const ok = cellsOf(rows, ".").filter(function (c) { return ONFLOOR.indexOf((rows[c[1] + 1] || [])[c[0]]) >= 0; });
    if (!ok.length) return;
    const t = pick(ok, rnd); rows[s[1]][s[0]] = "."; rows[t[1]][t[0]] = "S";
  }
  /* draw k kinds, each with its weight (o.weights), without putting one back */
  function drawKinds(k, weights, rnd) {
    const pool = KINDS.slice(), out = [];
    while (out.length < k && pool.length) {
      const wt = function (k) { return weights && weights[k] !== undefined ? (weights[k] === 0 ? 0 : Math.max(0.01, weights[k])) : 1; };
      let tot = 0; for (const p of pool) tot += wt(p);
      if (tot <= 0) break;
      let r = rnd() * tot, i = 0;
      for (; i < pool.length - 1; i++) { r -= wt(pool[i]); if (r <= 0 && wt(pool[i]) > 0) break; }
      out.push(pool.splice(i, 1)[0]);
    }
    return out;
  }
  /* a step off a level's size or count: mostly none or one, now and then two */
  const around = function (rnd) { const r = rnd(); return r < 0.08 ? -2 : r < 0.3 ? -1 : r < 0.7 ? 0 : r < 0.92 ? 1 : 2; };

  /* o: diff (0 easy, 1 medium, 2 hard), seed, weights { kind: weight }, recent (the run's last mazes' signatures,
     oldest first), avoid (signatures it must not be like; the levels' are always added), maxW / maxH (the most cells
     the screen takes), landscape (a wide screen: the maze is made wider than tall), iters (candidates per try),
     widenAfter (candidates before the band widens to ±5%), progress (called now and then with { tries, evals, D }), and
     to see how it goes: trace (called after each try that missed) and stats (an object it counts outcomes in) */
  function* makeG(o) {
    o = o || {};
    const di = o.diff | 0, cfg = DIFFS[di], tg = yield* targetG(di), rnd = rng(mix(o.seed) || 1);
    const ctx = { D: tg.D, cap: cfg.cap, soft: cfg.soft, relWin: cfg.relWin, band: 0.02, minTraps: di > 0 ? 1 : 0,
      recent: o.recent || [], avoid: (o.avoid || []).concat(levelSignatures()), cache: new Map(), evals: 0, stats: o.stats,
      minKinds: 1 };
    const iters = o.iters || cfg.iters, widenAfter = o.widenAfter || cfg.widen;
    for (let tries = 1; ; tries++) {
      if (ctx.evals >= widenAfter) ctx.band = 0.05;
      const trnd = rng((rnd() * 4294967296) >>> 0);
      /* the size, round the level's */
      let W = Math.max(7, tg.W + around(trnd)), H = Math.max(7, tg.H + around(trnd));
      if (o.landscape ? H > W : W > H && tg.H >= tg.W) { const t = W; W = H; H = t; }
      if (o.maxW) W = Math.min(W, Math.max(7, o.maxW)); if (o.maxH) H = Math.min(H, Math.max(7, o.maxH));
      /* the obstacles */
      /* hard mazes are built on a null field, as levels 23 to 30 are (level 25 among them): without one a maze that
         size has more states than can be walked (every wall can be dived through), so it can't be measured */
      const nk = Math.max(1, Math.min(KINDS.length, tg.kinds + around(trnd)));
      const kinds = cfg.base ? [cfg.base].concat(drawKinds(nk - 1, Object.assign({}, o.weights, { [cfg.base]: 0 }), trnd)) : drawKinds(nk, o.weights, trnd);
      /* an obstacle that won't matter may be dropped, but never below the level's count less two (two at least) */
      ctx.minKinds = Math.max(2, tg.kinds - 2);
      const spec = { W: W, H: H, wall: cfg.wall + trnd() * 0.14, obstacles: [] };
      for (const k of kinds) spec.obstacles = spec.obstacles.concat(kit(k, trnd));
      /* a random map to start from that can be solved and measured: a quick solve first (cheap), and more walls on
         each go that fails */
      let rows = null, cur = null;
      for (let g = 0; g < 16 && !cur; g++) {
        const r0 = randomMap(spec, trnd);
        if (kinds.indexOf("null") >= 0) spec.zones = zone(r0, trnd);
        if (!furnish(r0, spec, trnd)) continue;
        fixStart(r0, trnd);
        let q;
        try { q = yield* solveG({ name: "seed", map: r0.map(function (r) { return r.join(""); }) }, { maxStates: ctx.soft }); } catch (e) { continue; }
        if (q.par === null) { spec.wall = Math.min(0.72, spec.wall + 0.02); continue; }
        const c = yield* rateG(r0, ctx);
        count(ctx, c.measured ? "seed kept" : "seed turned down");
        /* it only has to be solvable and measurable: the anneal sees to the rest */
        if (c.measured) { rows = c.rows; cur = c; } else spec.wall = Math.min(0.72, spec.wall + 0.02);
      }
      if (!cur) continue;
      /* anneal: at least iters candidates, and on while the best keeps getting better (patience), up to 5 × iters */
      let temp = 30, lost = 0, top = cur, i = 0, up = 0, heat = 0;
      for (; i < iters * 5 && lost < 40; i++) {
        /* out of patience: if the best is near enough, warm up again from it (twice at most), else this try is done */
        if (i >= iters && i - up >= cfg.patience) {
          if (heat < 2 && top.measured && Math.abs(top.err) < 0.2) { heat++; rows = top.rows; cur = top; temp = 12; up = i; }
          else break;
        }
        const r = trnd();
        let nr = cur.idle && r < 0.6 ? moveIdle(rows, cur.idle, spec, trnd, cur.near) :
          cur.shape === "lump" && r < 0.75 ? breakLump(rows, trnd) : cur.shape === "scrap" && r < 0.75 ? fillScrap(rows, trnd) : mutate(rows, spec, trnd);
        if (trnd() < 0.7) fixStart(nr, trnd);
        const c = yield* rateG(nr, ctx);
        if (c.ok) return finish(c, o, di, tries, ctx);
        if (c.s >= cur.s || trnd() < Math.exp((c.s - cur.s) / temp)) { rows = c.rows; cur = c; if (c.s > top.s + 0.5) { top = c; up = i; } }
        /* a try that can't find its way back to a maze that can be solved and measured starts again */
        lost = cur.measured ? 0 : lost + 1;
        temp = Math.max(2, temp * 0.995);
        if (o.progress && (ctx.evals & 31) === 0) o.progress({ tries: tries, evals: ctx.evals, D: cur.D || 0, target: tg.D });
        if (ctx.evals >= widenAfter) ctx.band = 0.05;
      }
      if (o.trace) o.trace({ tries: tries, candidates: i, W: W, H: H, kinds: kinds, best: top.D, err: top.err, map: top.map });
    }
  }
  /* a run from one seed, maze after maze: what make() is asked for next, given the run's mazes so far (made: oldest
     first). Maze i (from 0) gets seed + i × 7919, weights that favour the kinds the run hasn't seen for a while, and the
     run's last mazes to stay unlike; nothing else, not even the screen's shape, so a seed makes the same run anywhere.
     tools/infinite-check.js and tools/parity-check.js make their runs this way, and so does the game for a run it is
     given a seed for (its other runs play the mazes made ahead for them, each from a fresh seed of its own) */
  function runOrder(diff, seed, made) {
    const since = {}, weights = {}, sigs = made.map(function (m) { return m.sig; });
    for (const m of made) for (const k of KINDS) since[k] = m.kinds.indexOf(k) >= 0 ? 0 : (since[k] === undefined ? 5 : since[k]) + 1;
    for (const k of KINDS) weights[k] = Math.pow((since[k] === undefined ? 5 : since[k]) + 1, 2);
    return { diff: diff, seed: (seed + made.length * 7919) >>> 0, weights: weights, recent: sigs.slice(-3), avoid: sigs.slice(-50) };
  }
  /* the maze as the game takes it */
  function finish(c, o, di, tries, ctx) {
    const sig = c.sig, a = c.a;
    return { map: c.map, par: a.par, sol: a.sol, D: c.D, parts: c.parts, target: ctx.D, err: c.err, diff: di, kinds: sig.k ? sig.k.split(",") : [],
      seed: o.seed >>> 0, sig: sig, name: name(o.seed >>> 0, o.names), band: Math.abs(c.err) <= 0.02 ? 0.02 : 0.05, tries: tries, evals: ctx.evals, states: a.states };
  }

  return {
    run: run, solve: function (def, opt) { return run(solveG(def, opt)); }, solveG: solveG,
    explore: function (def, opt) { return run(exploreG(def, opt)); }, exploreG: exploreG,
    analyze: function (def, opt) { return run(analyzeG(def, opt)); }, analyzeG: analyzeG,
    relevance: function (def, base, opt) { return run(relevanceG(def, base, opt)); }, relevanceG: relevanceG,
    difficulty: function (def, opt) { return run(difficultyG(def, opt)); }, difficultyG: difficultyG,
    score: function (def, spec) { return run(scoreG(def, spec)); }, scoreG: scoreG,
    search: function (spec, opt) { return run(searchG(spec, opt)); }, searchG: searchG,
    units: units, withCells: withCells, formula: formula, WEIGHTS: WEIGHTS, KIND: KIND, MAX_STATES: MAX_STATES, PLAIN: PLAIN,
    rng: rng, misshapen: misshapen, noise: noise, lumps: lumps, openness: openness, floorParts: floorParts, liveFirst: liveFirst, FLOORISH: FLOORISH, WALLISH: WALLISH,
    randomMap: randomMap, cellsOf: cellsOf, furnish: furnish, place: place, mutate: mutate, show: show,
    make: function (o) { return run(makeG(o)); }, makeG: makeG, runOrder: runOrder, target: function (i) { return run(targetG(i)); }, targetG: targetG,
    setTarget: setTarget, targetKnown: targetKnown, levelKey: levelKey, DIFFS: DIFFS, KINDS: KINDS, signature: signature, similar: similar, likeness: likeness,
    SIMILAR: SIMILAR, levelSignatures: levelSignatures, name: name, NAME_A: NAME_A, NAME_B: NAME_B
  };
});
