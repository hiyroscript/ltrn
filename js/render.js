/* ---- render.js ----
   ============================================================================
   RENDER: draws a maze (walls, floor, obstacles, the trail) and the stickman on a canvas, and plays a move's events
   (from RULES.move) as an animation. One view per canvas: the game, the home screen's demo and the obstacle cards'
   previews each have their own.
   The view keeps its own copy of the state (vs) and changes it as the animation reaches each event (a cell painted, a
   block collapsing, a gate opening), so what is drawn always matches where the stickman is in its move.
   ========================================================================== */
const RENDER = (function () {
  "use strict";
  const R = RULES, T = R.T, DX = R.DX, DY = R.DY;
  const COL = {
    page: "#EDEFF2", path: "#C6CDD7", wall: "#0A0A10", trail: "#FFFFFF", ink: "#0A0A10", dot: "rgba(10,10,16,.10)",
    laser: "#FF2952", spike: "#FF9F1A", ward: "#6A4DFF", goo: "#1FE05C", crumble: "#B5F51B", key: "#FFC400", pulse: "#FF3DB5",
    eye: "#1FA8FF", ow: "#19E3E3", red: "#EE3DFF", blue: "#19E8A6", portal: "#A64DFF", null: "#7A8290", magnet: "#3D6BFF",
    gem: "#FFEE1A", saw: "#FF5B2E", chest: "#FFC400"
  };
  const TAU = Math.PI * 2;
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const ease = function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  const easeOut = function (t) { return 1 - (1 - t) * (1 - t); };
  const angOf = function (d) { return Math.atan2(DY[d], DX[d]); };
  const lerpAng = function (a, b, t, dir) {
    let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
    if (Math.abs(Math.abs(d) - Math.PI) < 1e-6 && dir) d = Math.PI * dir;
    return a + d * t;
  };
  /* handedness of a pose: +1 if "forward" is "up" turned a quarter clockwise on screen */
  const hand = function (a, f) { const ux = -DX[a], uy = -DY[a]; return DX[f] * -uy + DY[f] * ux > 0 ? 1 : -1; };

  function create(cv, opt) {
    opt = opt || {};
    const ctx = cv.getContext("2d");
    const V = {
      cv: cv, ctx: ctx, dpr: 1, w: 0, h: 0, L: null, vs: null, cs: 32, ox: 0, oy: 0, area: null,
      anim: null, fig: null, parts: [], rings: [], flash: 0, shake: 0, shakeOn: true, time: 0, dead: null, won: false,
      paintT: {}, cache: null, cacheKey: "", sawShow: null, faint: !!opt.faint, maxCell: opt.maxCell || 64, ground: !!opt.ground
    };

    V.resize = function () {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const w = cv.clientWidth || cv.width, h = cv.clientHeight || cv.height;
      V.dpr = dpr; V.w = w; V.h = h;
      cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(h * dpr));
      V.layout();
    };
    /* the maze is fitted into area (css px) or the whole canvas */
    V.setArea = function (a) { V.area = a; V.layout(); };
    V.layout = function () {
      if (!V.L) return;
      const a = V.area || { x: 0, y: 0, w: V.w, h: V.h };
      const cs = Math.max(6, Math.min(V.maxCell, Math.floor(Math.min(a.w / V.L.W, a.h / V.L.H))));
      V.cs = cs; V.ox = Math.round(a.x + (a.w - cs * V.L.W) / 2); V.oy = Math.round(a.y + (a.h - cs * V.L.H) / 2);
      V.cacheKey = "";
      if (V.fig && !V.anim) V.fig = poseAt(V.vs.c, V.vs.a, V.vs.f);
    };
    V.setLevel = function (L, st) {
      V.L = L; V.vs = R.clone(st); V.anim = null; V.parts = []; V.rings = []; V.dead = null; V.won = false; V.flash = 0;
      V.paintT = {}; V.cacheKey = ""; V.sawShow = null; V.layout();
      V.fig = poseAt(st.c, st.a, st.f); V.fig.pose = "idle";
    };
    V.busy = function () { return !!V.anim; };

    /* ---------- geometry ---------- */
    function cx(c) { return V.ox + (c % V.L.W + 0.5) * V.cs; }
    function cy(c) { return V.oy + (((c / V.L.W) | 0) + 0.5) * V.cs; }
    V.cellCentre = function (c) { return [cx(c), cy(c)]; };
    function poseAt(c, a, f) {
      return { x: cx(c) + DX[a] * V.cs / 2, y: cy(c) + DY[a] * V.cs / 2, th: angOf(R.opp(a)), h: hand(a, f), sc: 1, pose: "idle", ph: 0 };
    }
    const open = function (i) { return i >= 0 && !R.solid(V.L, V.vs, i); };

    /* ---------- the move animation ----------
       segs: { t0, d, kind, p0, p1, path(t) -> {x, y}, rot } ; fx: [{ at, fn }] */
    V.play = function (pre, ev, post, onDone) {
      const L = V.L, segs = [], fx = [];
      let t = 0, cur = { c: pre.c, a: pre.a, f: pre.f };
      V.vs = R.clone(pre);
      const P0 = function () { return poseAt(cur.c, cur.a, cur.f); };
      const addSeg = function (kind, d, to, path, extra) {
        const p0 = P0(), p1 = poseAt(to.c, to.a, to.f);
        const s = Object.assign({ t0: t, d: d, kind: kind, p0: p0, p1: p1, path: path }, extra || {});
        segs.push(s); t += d; cur = { c: to.c, a: to.a, f: to.f };
        return s;
      };
      const at = function (fn) { fx.push({ at: t, fn: fn }); };
      let dive = null, dashCells = 0, ticked = false;
      /* the clock ticks after the move: pulse lasers flip, saws step (once; a death on the tick waits for it) */
      const addTick = function () {
        if (ticked) return; ticked = true;
        if (V.L.saws.length && !post.won) {
          const from = V.L.saws.map(function (s) { return R.sawPos(V.L, s, pre.t); }), to = V.L.saws.map(function (s) { return R.sawPos(V.L, s, post.t); });
          segs.push({ t0: t, d: 0.16, kind: "tick", p0: null, p1: null, path: null, saws: [from, to] });
          t += 0.16;
        }
        fx.push({ at: t, fn: function () { V.vs.t = post.t; } });
      };
      for (let i = 0; i < ev.length; i++) {
        const e = ev[i];
        switch (e.k) {
          case "paint": (function (c) { at(function () { paintCell(c); }); })(e.c); break;
          case "dash": {
            const from = P0(), to = poseAt(e.c, e.a, e.f);
            dashCells++;
            addSeg("run", Math.max(0.045, 0.075 - dashCells * 0.004), e, function (u) { return { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u }; });
            break;
          }
          case "wrap": {
            /* round the outside corner of the block: an arc about the block's corner */
            const c0 = cur.c, a0 = cur.a, sdir = R.opp(e.a);
            const kx = cx(c0) + (DX[a0] + DX[sdir]) * V.cs / 2, ky = cy(c0) + (DY[a0] + DY[sdir]) * V.cs / 2;
            const ang0 = Math.atan2(-DY[sdir], -DX[sdir]), ang1 = Math.atan2(DY[a0], DX[a0]), r = V.cs / 2;
            addSeg("wrap", 0.12, e, function (u) { const an = lerpAng(ang0, ang1, u); return { x: kx + Math.cos(an) * r, y: ky + Math.sin(an) * r }; });
            break;
          }
          case "turn": case "regrip": {
            const from = P0(), to = poseAt(e.c, e.a, e.f);
            const kx = cx(e.c) + (DX[cur.a] + DX[e.a]) * V.cs / 2 * 0.72, ky = cy(e.c) + (DY[cur.a] + DY[e.a]) * V.cs / 2 * 0.72;
            addSeg(e.k === "turn" ? "turn" : "regrip", 0.12, e, function (u) {
              if (u < 0.5) { const k = u * 2; return { x: from.x + (kx - from.x) * k, y: from.y + (ky - from.y) * k }; }
              const k = (u - 0.5) * 2; return { x: kx + (to.x - kx) * k, y: ky + (to.y - ky) * k };
            });
            break;
          }
          case "dive": {
            /* wind up: crouch and turn head first towards the wall it dives into */
            dive = e;
            const from = P0(), th1 = angOf(e.s), dir = hand(cur.a, cur.f);
            const s = addSeg("windup", 0.16, cur, function () { return { x: from.x, y: from.y }; }, { th1: th1, dir: dir });
            s.p1 = Object.assign({}, s.p0, { th: th1 });
            (function (c, a) { at(function () { V.rings.push({ x: cx(c) + DX[a] * V.cs / 2, y: cy(c) + DY[a] * V.cs / 2, r: 0, col: COL.ink, life: 0.35, t: 0 }); }); })(cur.c, dive.s === cur.a ? cur.a : dive.s);
            break;
          }
          case "phase": {
            const d = dive ? dive.s : R.opp(e.a);
            const from = P0(), to = poseAt(e.c, e.a, e.f);
            const ex = cx(cur.c) + DX[d] * V.cs / 2, ey = cy(cur.c) + DY[d] * V.cs / 2;
            const n = dive ? dive.thru.length + 1 : 1;
            const s = addSeg("dive", Math.min(0.42, 0.14 + n * 0.07), e, function (u) {
              if (u < 0.2) { const k = u / 0.2; return { x: from.x + (ex - from.x) * k, y: from.y + (ey - from.y) * k }; }
              const k = (u - 0.2) / 0.8; return { x: ex + (to.x - ex) * k, y: ey + (to.y - ey) * k };
            }, { clip: true });
            s.p0 = Object.assign({}, s.p0, { th: angOf(d) });
            s.p1 = Object.assign({}, s.p1, { th: angOf(d) });
            (function (c, a) { at(function () { V.rings.push({ x: cx(c) + DX[a] * V.cs / 2, y: cy(c) + DY[a] * V.cs / 2, r: 0, col: COL.ink, life: 0.4, t: 0 }); }); })(e.c, e.a);
            dive = null;
            break;
          }
          case "warp": {
            const from = P0(), to = poseAt(e.c, e.a, e.f);
            addSeg("warp", 0.34, e, function (u) { return u < 0.5 ? { x: from.x, y: from.y } : { x: to.x, y: to.y }; });
            (function (c) { at(function () { burst(cx(c), cy(c), COL.portal, 14, 0.9); }); })(e.c);
            break;
          }
          case "pull": {
            const from = P0(), to = poseAt(e.c, e.a, e.f);
            addSeg("pull", 0.05, e, function (u) { return { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u }; });
            break;
          }
          case "hold": {
            const from = P0(), to = poseAt(e.c, e.a, e.f);
            addSeg("hold", 0.08, e, function (u) { return { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u }; });
            (function (m) { at(function () { V.rings.push({ x: cx(m), y: cy(m), r: 0, col: COL.magnet, life: 0.4, t: 0 }); }); })(e.m);
            break;
          }
          case "crumble": (function (c) { at(function () { V.vs.crumb |= 1 << V.L.crIdx[c]; V.cacheKey = ""; burst(cx(c), cy(c), COL.crumble, 16, 1.2, true); kick(0.25); }); })(e.c); break;
          case "key": (function (c) { at(function () { V.vs.key = 1; V.cacheKey = ""; burst(cx(c), cy(c), COL.key, 16, 1); for (let g = 0; g < L.N; g++) if (L.kind[g] === T.GATE) burst(cx(g), cy(g), COL.key, 6, 0.7); }); })(e.c); break;
          case "gem": (function (c) { at(function () { V.vs.gems |= 1 << V.L.gemIdx[c]; burst(cx(c), cy(c), COL.gem, 14, 1); V.rings.push({ x: cx(c), y: cy(c), r: 0, col: COL.gem, life: 0.5, t: 0 }); }); })(e.c); break;
          case "switch": (function (c, sw) { at(function () { V.vs.sw = sw; V.cacheKey = ""; V.rings.push({ x: cx(c), y: cy(c), r: 0, col: sw ? COL.blue : COL.red, life: 0.5, t: 0 }); kick(0.2); }); })(e.c, e.sw); break;
          case "goo": (function (c) { at(function () { burst(cx(c), cy(c), COL.goo, 8, 0.6); }); })(e.c); break;
          case "seen": (function (eye) { at(function () { V.rings.push({ x: cx(eye), y: cy(eye), r: 0, col: COL.eye, life: 0.6, t: 0 }); }); })(e.eye); break;
          case "win": at(function () { V.won = true; V.vs.won = true; winFx(e.c); }); break;
          case "die":
            if (e.late) { addTick(); }
            (function (why) { at(function () { V.dead = why; deathFx(why); }); })(e.why); break;
        }
      }
      addTick();
      V.anim = { segs: segs, fx: fx, t: 0, d: t + 0.0001, post: post, done: onDone, last: segs.length ? segs[segs.length - 1] : null };
      return t;
    };
    function finish() {
      const a = V.anim; V.anim = null;
      for (const f of a.fx) if (!f.done) { f.done = true; f.fn(); }
      const post = a.post;
      V.vs = R.clone(post); V.cacheKey = "";
      V.fig = poseAt(post.c, post.a, post.f); V.fig.pose = post.dead ? "dead" : post.won ? "win" : "idle";
      V.sawShow = null;
      if (a.done) a.done();
    }
    function step(dt) {
      const a = V.anim; if (!a) return;
      a.t += dt;
      for (const f of a.fx) if (!f.done && f.at <= a.t) { f.done = true; f.fn(); }
      if (a.t >= a.d) { finish(); return; }
      let s = null;
      for (const g of a.segs) if (a.t >= g.t0 && a.t < g.t0 + g.d) { s = g; break; }
      if (!s) return;
      const u = clamp((a.t - s.t0) / s.d, 0, 1);
      if (s.kind === "tick") { V.sawShow = { from: s.saws[0], to: s.saws[1], u: ease(u) }; return; }
      const p = s.path(s.kind === "run" || s.kind === "pull" ? u : ease(u));
      const f = V.fig;
      f.x = p.x; f.y = p.y; f.clip = !!s.clip; f.sc = 1;
      if (s.kind === "windup") { f.th = lerpAng(s.p0.th, s.th1, easeOut(u), s.dir); f.h = s.p0.h; f.pose = "crouch"; f.crouch = Math.sin(u * Math.PI) * 0.6 + u * 0.4; }
      else if (s.kind === "dive") { f.th = s.p0.th; f.h = s.p1.h; f.pose = "dive"; }
      else if (s.kind === "warp") { f.th = u < 0.5 ? s.p0.th : s.p1.th; f.h = u < 0.5 ? s.p0.h : s.p1.h; f.sc = u < 0.5 ? 1 - u * 2 : (u - 0.5) * 2; f.pose = "idle"; }
      else { f.th = lerpAng(s.p0.th, s.p1.th, u); f.h = u < 0.5 ? s.p0.h : s.p1.h; f.pose = s.kind === "pull" ? "fly" : s.kind === "hold" || s.kind === "regrip" ? "idle" : "run"; }
      f.ph = (f.ph || 0) + dt * 9;
    }

    /* ---------- effects ---------- */
    function paintCell(c) { V.vs.trail[V.L.bit[c] >> 5] |= 1 << (V.L.bit[c] & 31); V.paintT[c] = V.time; }
    function burst(x, y, col, n, sp, chunky) {
      for (let i = 0; i < n; i++) {
        const an = Math.random() * TAU, v = (0.4 + Math.random()) * sp * V.cs * 2.2;
        V.parts.push({ x: x, y: y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, life: 0.45 + Math.random() * 0.4, t: 0, col: col, sz: (chunky ? 0.09 : 0.05) * V.cs * (0.6 + Math.random()), sq: !!chunky });
      }
    }
    function kick(k) { if (V.shakeOn) V.shake = Math.max(V.shake, k); }
    function deathFx(why) {
      const f = V.fig, col = why === "laser" ? COL.laser : why === "spike" ? COL.spike : why === "saw" ? COL.saw : why === "seen" ? COL.eye : COL.ink;
      burst(f.x, f.y, col, 22, 1.3); burst(f.x, f.y, COL.ink, 10, 0.8, true);
      V.flash = 1; kick(0.6); f.pose = "dead";
    }
    function winFx(c) {
      burst(cx(c), cy(c), COL.chest, 30, 1.6); burst(cx(c), cy(c), "#FFFFFF", 18, 1.2);
      V.rings.push({ x: cx(c), y: cy(c), r: 0, col: COL.chest, life: 0.8, t: 0 });
    }
    V.bump = function (d) {
      /* a swipe that does nothing: a small nudge towards it */
      if (V.anim || !V.fig) return;
      V.nudge = { d: d, t: 0 };
    };

    /* ---------- drawing ---------- */
    function rrPath(c, x, y, w, h, r) {
      if (w <= 0 || h <= 0) return;
      r = Math.min(r, w / 2, h / 2);
      c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    }
    function rr(c, x, y, w, h, r) {
      r = Array.isArray(r) ? r : [r, r, r, r];
      c.beginPath(); c.moveTo(x + r[0], y);
      c.lineTo(x + w - r[1], y); r[1] ? c.arcTo(x + w, y, x + w, y + r[1], r[1]) : c.lineTo(x + w, y);
      c.lineTo(x + w, y + h - r[2]); r[2] ? c.arcTo(x + w, y + h, x + w - r[2], y + h, r[2]) : c.lineTo(x + w, y + h);
      c.lineTo(x + r[3], y + h); r[3] ? c.arcTo(x, y + h, x, y + h - r[3], r[3]) : c.lineTo(x, y + h);
      c.lineTo(x, y + r[0]); r[0] ? c.arcTo(x, y, x + r[0], y, r[0]) : c.lineTo(x, y);
      c.closePath();
    }
    /* the static layer: walls, floor, and the parts of obstacles that only change with the grid */
    function buildCache() {
      const L = V.L, vs = V.vs, cs = V.cs, W = L.W, H = L.H, dpr = V.dpr;
      let k = cs + "|" + vs.crumb + "|" + vs.key + "|" + vs.sw + "|" + V.ox + "|" + V.oy;
      if (V.cache && V.cacheKey === k) return;
      const cv2 = V.cache || document.createElement("canvas");
      cv2.width = Math.ceil(W * cs * dpr) + 2; cv2.height = Math.ceil(H * cs * dpr) + 2;
      const c = cv2.getContext("2d");
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W * cs + 2, H * cs + 2);
      const op = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H && !R.solid(L, vs, y * W + x); };
      /* walls: one ink slab with rounded outer corners */
      c.fillStyle = COL.wall; rr(c, 0, 0, W * cs, H * cs, cs * 0.28); c.fill();
      const rad = cs * 0.2;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (!op(x, y)) continue;
        const u = !op(x, y - 1), r = !op(x + 1, y), d = !op(x, y + 1), l = !op(x - 1, y);
        c.fillStyle = COL.path;
        rr(c, x * cs, y * cs, cs, cs, [u && l ? rad : 0, u && r ? rad : 0, d && r ? rad : 0, d && l ? rad : 0]); c.fill();
      }
      /* round the walls' outside corners: a floor-coloured fillet where three floor cells meet a wall corner */
      c.fillStyle = COL.path;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (op(x, y)) continue;
        for (const q of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          if (op(x + q[0], y) && op(x, y + q[1]) && op(x + q[0], y + q[1])) {
            const px = x * cs + (q[0] > 0 ? cs : 0), py = y * cs + (q[1] > 0 ? cs : 0), r2 = rad * 0.9;
            c.beginPath(); c.moveTo(px, py); c.lineTo(px - q[0] * r2, py);
            c.arc(px - q[0] * r2, py - q[1] * r2, r2, q[1] > 0 ? Math.PI / 2 : -Math.PI / 2, q[0] > 0 ? 0 : Math.PI, (q[0] > 0) === (q[1] > 0));
            c.closePath(); c.fill();
          }
        }
      }
      /* floor dots: one per cell, so cells can be counted */
      c.fillStyle = COL.dot;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (op(x, y)) { c.beginPath(); c.arc((x + 0.5) * cs, (y + 0.5) * cs, cs * 0.045, 0, TAU); c.fill(); }
      /* static obstacle art */
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) drawStatic(c, L, vs, x, y, cs, op);
      V.cache = cv2; V.cacheKey = k;
    }
    function face(c, x, y, cs, d, fn) {
      /* call fn with the outer edge of the wall cell (x, y) facing direction d */
      const x0 = x * cs, y0 = y * cs;
      if (d === 0) fn(x0, y0, x0 + cs, y0, 0, 1);
      if (d === 1) fn(x0 + cs, y0, x0 + cs, y0 + cs, -1, 0);
      if (d === 2) fn(x0 + cs, y0 + cs, x0, y0 + cs, 0, -1);
      if (d === 3) fn(x0, y0 + cs, x0, y0, 1, 0);
    }
    function drawStatic(c, L, vs, x, y, cs, op) {
      const i = y * L.W + x, k = L.kind[i], X = x * cs, Y = y * cs, m = cs / 2;
      const solidNow = R.solid(L, vs, i);
      if (k === T.SPIKE) {
        c.fillStyle = COL.spike;
        for (let d = 0; d < 4; d++) {
          if (!op(x + DX[d], y + DY[d])) continue;
          face(c, x, y, cs, d, function (ax, ay, bx, by, nx, ny) {
            /* the face runs a -> b; spikes point outwards (away from the block) */
            const n = 3, len = cs * 0.2;
            for (let s = 0; s < n; s++) {
              const t0 = s / n, t1 = (s + 1) / n, tm = (t0 + t1) / 2;
              const px = ax + (bx - ax) * tm, py = ay + (by - ay) * tm;
              const dx = DX[d], dy = DY[d];
              c.beginPath();
              c.moveTo(ax + (bx - ax) * t0 - dx * 1, ay + (by - ay) * t0 - dy * 1);
              c.lineTo(px + dx * len, py + dy * len);
              c.lineTo(ax + (bx - ax) * t1 - dx * 1, ay + (by - ay) * t1 - dy * 1);
              c.closePath(); c.fill();
            }
          });
        }
        c.strokeStyle = COL.spike; c.lineWidth = cs * 0.06; rr(c, X + cs * 0.2, Y + cs * 0.2, cs * 0.6, cs * 0.6, cs * 0.08); c.stroke();
      } else if (k === T.WARD) {
        c.strokeStyle = COL.ward; c.lineWidth = Math.max(1.2, cs * 0.05);
        rr(c, X + cs * 0.14, Y + cs * 0.14, cs * 0.72, cs * 0.72, cs * 0.1); c.stroke();
        c.beginPath(); c.moveTo(X + m, Y + cs * 0.26); c.lineTo(X + cs * 0.74, Y + m); c.lineTo(X + m, Y + cs * 0.74); c.lineTo(X + cs * 0.26, Y + m); c.closePath(); c.stroke();
        c.beginPath(); c.moveTo(X + m, Y + cs * 0.36); c.lineTo(X + m, Y + cs * 0.64); c.moveTo(X + cs * 0.36, Y + m); c.lineTo(X + cs * 0.64, Y + m); c.stroke();
      } else if (k === T.CRUMBLE) {
        if (solidNow) {
          c.strokeStyle = COL.crumble; c.lineWidth = Math.max(1, cs * 0.045); c.lineCap = "round";
          c.beginPath();
          c.moveTo(X + cs * 0.18, Y + cs * 0.3); c.lineTo(X + cs * 0.42, Y + cs * 0.46); c.lineTo(X + cs * 0.38, Y + cs * 0.7); c.lineTo(X + cs * 0.56, Y + cs * 0.84);
          c.moveTo(X + cs * 0.42, Y + cs * 0.46); c.lineTo(X + cs * 0.7, Y + cs * 0.36); c.lineTo(X + cs * 0.82, Y + cs * 0.2);
          c.moveTo(X + cs * 0.7, Y + cs * 0.36); c.lineTo(X + cs * 0.76, Y + cs * 0.62);
          c.stroke();
        } else {
          c.fillStyle = "rgba(10,10,16,.22)";
          for (const p of [[0.25, 0.7], [0.62, 0.78], [0.45, 0.3], [0.78, 0.5], [0.3, 0.45]]) { c.beginPath(); c.arc(X + p[0] * cs, Y + p[1] * cs, cs * 0.04, 0, TAU); c.fill(); }
        }
      } else if (k === T.GATE) {
        if (solidNow) {
          c.strokeStyle = COL.key; c.lineWidth = Math.max(1.2, cs * 0.07); c.lineCap = "round";
          c.beginPath(); for (const fx of [0.28, 0.5, 0.72]) { c.moveTo(X + fx * cs, Y + cs * 0.16); c.lineTo(X + fx * cs, Y + cs * 0.84); } c.stroke();
          c.fillStyle = COL.key; rr(c, X + cs * 0.34, Y + cs * 0.4, cs * 0.32, cs * 0.24, cs * 0.05); c.fill();
          c.fillStyle = COL.wall; c.beginPath(); c.arc(X + m, Y + cs * 0.5, cs * 0.045, 0, TAU); c.fill();
        } else {
          c.setLineDash([cs * 0.08, cs * 0.08]); c.strokeStyle = "rgba(255,196,0,.7)"; c.lineWidth = Math.max(1, cs * 0.04);
          rr(c, X + cs * 0.1, Y + cs * 0.1, cs * 0.8, cs * 0.8, cs * 0.12); c.stroke(); c.setLineDash([]);
        }
      } else if (k === T.EYE) {
        c.fillStyle = "#fff"; c.beginPath(); c.ellipse(X + m, Y + m, cs * 0.32, cs * 0.22, 0, 0, TAU); c.fill();
      } else if (k === T.OW) {
        const d = L.aux[i];
        c.strokeStyle = COL.ow; c.lineWidth = Math.max(1.4, cs * 0.075); c.lineCap = "round"; c.lineJoin = "round";
        for (const o of [-0.16, 0.12]) {
          const tx = X + m + DX[d] * o * cs, ty = Y + m + DY[d] * o * cs, px = -DY[d], py = DX[d];
          c.beginPath();
          c.moveTo(tx - DX[d] * cs * 0.13 + px * cs * 0.2, ty - DY[d] * cs * 0.13 + py * cs * 0.2);
          c.lineTo(tx + DX[d] * cs * 0.07, ty + DY[d] * cs * 0.07);
          c.lineTo(tx - DX[d] * cs * 0.13 - px * cs * 0.2, ty - DY[d] * cs * 0.13 - py * cs * 0.2);
          c.stroke();
        }
      } else if (k === T.RED || k === T.BLUE) {
        const col = k === T.RED ? COL.red : COL.blue;
        if (solidNow) {
          c.fillStyle = col; rr(c, X + cs * 0.12, Y + cs * 0.12, cs * 0.76, cs * 0.76, cs * 0.12); c.fill();
          c.fillStyle = "rgba(10,10,16,.35)"; rr(c, X + cs * 0.3, Y + cs * 0.3, cs * 0.4, cs * 0.4, cs * 0.06); c.fill();
        } else {
          c.setLineDash([cs * 0.08, cs * 0.07]); c.strokeStyle = col; c.lineWidth = Math.max(1.2, cs * 0.05);
          rr(c, X + cs * 0.14, Y + cs * 0.14, cs * 0.72, cs * 0.72, cs * 0.12); c.stroke(); c.setLineDash([]);
        }
      } else if (k === T.MAGNET) {
        /* a blue block with a horseshoe magnet on it */
        c.fillStyle = COL.magnet; rr(c, X + cs * 0.06, Y + cs * 0.06, cs * 0.88, cs * 0.88, cs * 0.14); c.fill();
        c.lineCap = "butt"; c.lineWidth = cs * 0.15;
        c.strokeStyle = "#fff"; c.beginPath(); c.arc(X + m, Y + cs * 0.44, cs * 0.2, Math.PI, 0, false); c.stroke();
        c.beginPath(); c.moveTo(X + cs * 0.3, Y + cs * 0.43); c.lineTo(X + cs * 0.3, Y + cs * 0.6); c.moveTo(X + cs * 0.7, Y + cs * 0.43); c.lineTo(X + cs * 0.7, Y + cs * 0.6); c.stroke();
        c.strokeStyle = COL.laser; c.beginPath(); c.moveTo(X + cs * 0.3, Y + cs * 0.6); c.lineTo(X + cs * 0.3, Y + cs * 0.76); c.moveTo(X + cs * 0.7, Y + cs * 0.6); c.lineTo(X + cs * 0.7, Y + cs * 0.76); c.stroke();
      } else if (k === T.NULL) {
        c.save(); c.beginPath(); c.rect(X, Y, cs, cs); c.clip();
        c.strokeStyle = "rgba(74,81,92,.45)"; c.lineWidth = Math.max(1, cs * 0.04);
        c.beginPath(); for (let s = -cs; s < cs * 2; s += cs * 0.22) { c.moveTo(X + s, Y); c.lineTo(X + s - cs, Y + cs); } c.stroke();
        c.restore();
      } else if (k === T.TRACK) {
        c.strokeStyle = "rgba(10,10,16,.28)"; c.lineWidth = Math.max(1.5, cs * 0.08); c.lineCap = "round";
        const L2 = L;
        for (let d = 1; d <= 2; d++) { const n = L2.nb[i * 4 + d]; if (n >= 0 && L2.kind[n] === T.TRACK) { c.beginPath(); c.moveTo(X + m, Y + m); c.lineTo(X + m + DX[d] * cs, Y + m + DY[d] * cs); c.stroke(); } }
        c.fillStyle = "rgba(10,10,16,.28)"; c.beginPath(); c.arc(X + m, Y + m, cs * 0.07, 0, TAU); c.fill();
      } else if (k === T.GOO) {
        c.fillStyle = COL.goo;
        for (let d = 0; d < 4; d++) {
          if (op(x + DX[d], y + DY[d])) continue;
          const bx = X + m + DX[d] * m, by = Y + m + DY[d] * m;
          c.beginPath(); c.ellipse(bx, by, DX[d] ? cs * 0.22 : cs * 0.44, DY[d] ? cs * 0.22 : cs * 0.44, 0, 0, TAU); c.fill();
        }
        c.beginPath(); c.arc(X + m, Y + m, cs * 0.16, 0, TAU); c.fill();
        c.fillStyle = "rgba(255,255,255,.55)"; c.beginPath(); c.arc(X + m - cs * 0.05, Y + m - cs * 0.05, cs * 0.05, 0, TAU); c.fill();
      }
    }
    function laserDir(L, i) {
      const k = L.kind[i], same = function (d) { const n = L.nb[i * 4 + d]; return n >= 0 && L.kind[n] === k; };
      if (same(1) || same(3)) return 1;
      if (same(0) || same(2)) return 0;
      const sol = function (d) { const n = L.nb[i * 4 + d]; return n < 0 || R.solid(L, V.vs, n); };
      return sol(1) && sol(3) ? 1 : sol(0) && sol(2) ? 0 : 1;
    }
    function drawDynamic(c, t) {
      const L = V.L, vs = V.vs, cs = V.cs, ox = V.ox, oy = V.oy, m = cs / 2;
      /* the trail: every painted cell (and the joins between neighbours) in one path, filled once */
      c.fillStyle = COL.trail;
      c.shadowColor = "rgba(10,10,16,.16)"; c.shadowBlur = cs * 0.12;
      const inset = cs * 0.1;
      c.beginPath();
      let anyTrail = false;
      for (const i of L.cells) {
        if (!R.painted(L, vs, i)) continue;
        anyTrail = true;
        const x = i % L.W, y = (i / L.W) | 0, age = V.paintT[i] !== undefined ? clamp((V.time - V.paintT[i]) / 0.18, 0, 1) : 1;
        const g = inset + (1 - easeOut(age)) * cs * 0.3;
        rrPath(c, ox + x * cs + g, oy + y * cs + g, cs - 2 * g, cs - 2 * g, cs * 0.16);
        if (age < 1) continue;
        for (const d of [1, 2]) {
          const n = L.nb[i * 4 + d];
          if (n >= 0 && R.painted(L, vs, n) && (V.paintT[n] === undefined || V.time - V.paintT[n] > 0.18)) {
            const rj = cs * 0.17;   /* past the rounded corners on both sides, so the join has no notches */
            if (d === 1) c.rect(ox + x * cs + cs - inset - rj, oy + y * cs + inset, (inset + rj) * 2, cs - 2 * inset);
            else c.rect(ox + x * cs + inset, oy + y * cs + cs - inset - rj, cs - 2 * inset, (inset + rj) * 2);
          }
        }
      }
      if (anyTrail) c.fill("nonzero");
      c.shadowBlur = 0; c.shadowColor = "transparent";
      /* sentry sight */
      if (L.eyes.length) {
        c.fillStyle = "rgba(31,168,255,.16)";
        for (const e of L.eyes) for (const s of R.sight(L, vs, e)) c.fillRect(ox + (s % L.W) * cs, oy + ((s / L.W) | 0) * cs, cs, cs);
      }
      for (let i = 0; i < L.N; i++) {
        const k = L.kind[i]; if (k === T.PATH || k === T.WALL) continue;
        const x = ox + (i % L.W) * cs, y = oy + ((i / L.W) | 0) * cs;
        if (k === T.LASER || k === T.PULSE) {
          const on = k === T.LASER || R.pulseOn(L, i, vs.t), col = k === T.LASER ? COL.laser : COL.pulse, hz = laserDir(L, i);
          c.lineCap = "round";
          if (on) {
            const fl = 0.75 + 0.25 * Math.sin(t * 30 + i);
            c.strokeStyle = col; c.globalAlpha = 0.25 * fl; c.lineWidth = cs * 0.34;
            c.beginPath(); hz ? (c.moveTo(x, y + m), c.lineTo(x + cs, y + m)) : (c.moveTo(x + m, y), c.lineTo(x + m, y + cs)); c.stroke();
            c.globalAlpha = 1; c.lineWidth = cs * 0.1; c.stroke();
            c.strokeStyle = "#fff"; c.lineWidth = cs * 0.035; c.stroke();
          } else {
            c.strokeStyle = col; c.globalAlpha = 0.55; c.lineWidth = Math.max(1, cs * 0.04); c.setLineDash([cs * 0.07, cs * 0.09]);
            c.beginPath(); hz ? (c.moveTo(x, y + m), c.lineTo(x + cs, y + m)) : (c.moveTo(x + m, y), c.lineTo(x + m, y + cs)); c.stroke();
            c.setLineDash([]); c.globalAlpha = 1;
          }
          /* emitters where the beam meets a wall */
          const ends = hz ? [1, 3] : [0, 2];
          for (const d of ends) {
            const n = L.nb[i * 4 + d];
            if (n < 0 || R.solid(L, vs, n)) {
              c.fillStyle = col;
              const ex = x + m + DX[d] * m, ey = y + m + DY[d] * m;
              rr(c, ex - (hz ? cs * 0.07 : cs * 0.17), ey - (hz ? cs * 0.17 : cs * 0.07), hz ? cs * 0.14 : cs * 0.34, hz ? cs * 0.34 : cs * 0.14, cs * 0.04); c.fill();
            }
          }
          if (k === T.PULSE) {
            /* a little dot shows its phase: filled when it will be on for the next move */
            c.fillStyle = on ? col : "rgba(255,61,181,.35)";
          }
        } else if (k === T.EYE) {
          const f = V.fig, ex = x + m, ey = y + m, an = Math.atan2(f.y - ey, f.x - ex), d = Math.min(cs * 0.1, Math.hypot(f.x - ex, f.y - ey));
          const blink = (Math.sin(t * 1.3 + i) > 0.985) ? 0.15 : 1;
          c.save(); c.beginPath(); c.ellipse(ex, ey, cs * 0.32, cs * 0.22 * blink, 0, 0, TAU); c.clip();
          c.fillStyle = "#fff"; c.fillRect(x, y, cs, cs);
          c.fillStyle = COL.eye; c.beginPath(); c.arc(ex + Math.cos(an) * d, ey + Math.sin(an) * d, cs * 0.14, 0, TAU); c.fill();
          c.fillStyle = COL.ink; c.beginPath(); c.arc(ex + Math.cos(an) * d, ey + Math.sin(an) * d, cs * 0.06, 0, TAU); c.fill();
          c.restore();
        } else if (k === T.KEY && !vs.key) {
          const b = Math.sin(t * 3 + i) * cs * 0.04;
          c.save(); c.translate(x + m, y + m + b); c.rotate(-0.6);
          c.strokeStyle = COL.ink; c.lineWidth = cs * 0.1; c.lineCap = "round"; c.lineJoin = "round";
          const drawKey = function () { c.beginPath(); c.arc(-cs * 0.14, 0, cs * 0.1, 0, TAU); c.moveTo(-cs * 0.04, 0); c.lineTo(cs * 0.24, 0); c.moveTo(cs * 0.16, 0); c.lineTo(cs * 0.16, cs * 0.08); c.moveTo(cs * 0.24, 0); c.lineTo(cs * 0.24, cs * 0.1); c.stroke(); };
          drawKey(); c.strokeStyle = COL.key; c.lineWidth = cs * 0.055; drawKey();
          c.restore();
        } else if (k === T.SWITCH) {
          const col = vs.sw ? COL.blue : COL.red;
          c.fillStyle = COL.ink; c.beginPath(); c.arc(x + m, y + m, cs * 0.3, 0, TAU); c.fill();
          c.fillStyle = col; c.beginPath(); c.arc(x + m, y + m, cs * 0.21, 0, TAU); c.fill();
          c.fillStyle = vs.sw ? COL.red : COL.blue; c.beginPath(); c.arc(x + m, y + m, cs * 0.08, 0, TAU); c.fill();
        } else if (k === T.PORTAL) {
          c.lineWidth = cs * 0.07; c.lineCap = "round";
          for (let r = 0; r < 3; r++) {
            c.strokeStyle = r === 1 ? COL.ink : COL.portal;
            c.beginPath(); c.arc(x + m, y + m, cs * (0.33 - r * 0.09), t * (r % 2 ? -3 : 2.4) + r, t * (r % 2 ? -3 : 2.4) + r + 4.2); c.stroke();
          }
        } else if (k === T.GEM && !(vs.gems >>> L.gemIdx[i] & 1)) {
          const b = Math.sin(t * 2.5 + i) * cs * 0.035, s = cs * 0.27;
          c.fillStyle = "rgba(255,238,26,.28)"; c.beginPath(); c.arc(x + m, y + m + b, cs * 0.42, 0, TAU); c.fill();
          c.save(); c.translate(x + m, y + m + b);
          c.fillStyle = COL.ink; c.beginPath(); c.moveTo(0, -s * 1.35); c.lineTo(s * 1.05, 0); c.lineTo(0, s * 1.35); c.lineTo(-s * 1.05, 0); c.closePath(); c.fill();
          const g = c.createLinearGradient(-s, -s, s, s); g.addColorStop(0, "#FF9F1A"); g.addColorStop(0.5, COL.gem); g.addColorStop(1, "#19E3E3");
          c.fillStyle = g; c.beginPath(); c.moveTo(0, -s); c.lineTo(s * 0.72, 0); c.lineTo(0, s); c.lineTo(-s * 0.72, 0); c.closePath(); c.fill();
          c.restore();
        } else if (k === T.CHEST) {
          drawChest(c, x, y, cs, R.chestOpen(L, vs), V.won, L.gems.length - R.popcount(vs.gems), t);
        } else if (k === T.MAGNET) {
          /* the field: faint arcs on its open faces */
          c.strokeStyle = "rgba(61,107,255,.5)"; c.lineWidth = Math.max(1, cs * 0.035);
          for (let d = 0; d < 4; d++) {
            const n = L.nb[i * 4 + d]; if (n < 0 || R.solid(L, vs, n)) continue;
            const ph = (t * 1.6) % 1;
            for (let r = 0; r < 2; r++) {
              const rr2 = cs * (0.25 + ((ph + r * 0.5) % 1) * 0.45), a0 = angOf(d) - 0.7, a1 = angOf(d) + 0.7;
              c.globalAlpha = 1 - ((ph + r * 0.5) % 1); c.beginPath(); c.arc(x + m + DX[d] * m, y + m + DY[d] * m, rr2 * 0.5, a0, a1); c.stroke();
            }
            c.globalAlpha = 1;
          }
        }
      }
      /* saws */
      for (let s = 0; s < L.saws.length; s++) {
        let px, py;
        if (V.sawShow) {
          const a = V.sawShow.from[s], b = V.sawShow.to[s], u = V.sawShow.u;
          px = cx(a) + (cx(b) - cx(a)) * u; py = cy(a) + (cy(b) - cy(a)) * u;
        } else { const p = R.sawPos(L, L.saws[s], vs.t); px = cx(p); py = cy(p); }
        drawSaw(c, px, py, cs, t);
      }
    }
    function drawSaw(c, x, y, cs, t) {
      const r = cs * 0.36, n = 10;
      c.save(); c.translate(x, y); c.rotate(t * 9);
      c.fillStyle = COL.ink; c.beginPath();
      for (let i = 0; i < n * 2; i++) { const an = i / (n * 2) * TAU, rr2 = i % 2 ? r * 0.78 : r; c.lineTo(Math.cos(an) * rr2, Math.sin(an) * rr2); }
      c.closePath(); c.fill();
      c.fillStyle = COL.saw; c.beginPath(); c.arc(0, 0, r * 0.62, 0, TAU); c.fill();
      c.fillStyle = COL.ink; c.beginPath(); c.arc(0, 0, r * 0.18, 0, TAU); c.fill();
      c.restore();
    }
    function drawChest(c, x, y, cs, open, won, left, t) {
      const m = cs / 2, w = cs * 0.62, h = cs * 0.44, X = x + m - w / 2, Y = y + m - h / 2 + cs * 0.06;
      const glow = 0.5 + 0.5 * Math.sin(t * 3);
      if (open) { c.fillStyle = "rgba(255,196,0," + (0.18 + glow * 0.14) + ")"; c.beginPath(); c.arc(x + m, y + m, cs * 0.48, 0, TAU); c.fill(); }
      c.fillStyle = COL.ink; rr(c, X - cs * 0.04, Y - cs * 0.04, w + cs * 0.08, h + cs * 0.08, cs * 0.08); c.fill();
      c.fillStyle = COL.chest; rr(c, X, Y, w, h, cs * 0.05); c.fill();
      /* lid */
      const lift = won ? cs * 0.16 : 0;
      c.fillStyle = COL.ink; rr(c, X - cs * 0.06, Y - cs * 0.06 - lift, w + cs * 0.12, h * 0.42, cs * 0.07); c.fill();
      c.fillStyle = "#FFDB4D"; rr(c, X - cs * 0.02, Y - cs * 0.03 - lift, w + cs * 0.04, h * 0.3, cs * 0.05); c.fill();
      c.fillStyle = COL.ink; c.fillRect(x + m - cs * 0.05, Y + h * 0.25, cs * 0.1, cs * 0.12);
      if (!open && left > 0) {
        c.fillStyle = COL.ink; c.beginPath(); c.arc(X + w + cs * 0.02, Y - cs * 0.02, cs * 0.15, 0, TAU); c.fill();
        c.fillStyle = COL.gem; c.font = "700 " + Math.round(cs * 0.2) + "px ui-monospace, Menlo, monospace"; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(String(left), X + w + cs * 0.02, Y - cs * 0.01);
      }
    }
    /* the stickman: drawn in its own frame (x along its facing, y up from the wall it stands on), in cell units */
    function drawFig(c, f, t) {
      if (!f || f.sc <= 0.01) return;
      const cs = V.cs, ux = Math.cos(f.th), uy = Math.sin(f.th), gx = -uy * f.h, gy = ux * f.h;
      let nx = 0, ny = 0;
      if (V.nudge) {
        const k = Math.sin(clamp(V.nudge.t / 0.16, 0, 1) * Math.PI) * cs * 0.07;
        nx = DX[V.nudge.d] * k; ny = DY[V.nudge.d] * k;
      }
      const s = cs * f.sc * 1.14;
      c.save();
      c.transform(gx * s, gy * s, -ux * s, -uy * s, f.x + nx, f.y + ny);
      /* local: +x forward, +y up (we flipped y so up is positive) -> canvas y is "down" in local, so draw with y negated */
      c.lineCap = "round"; c.lineJoin = "round";
      c.strokeStyle = COL.ink; c.fillStyle = COL.ink;
      const lw = 0.075;
      const P = function (x, y) { return [x, -y]; };
      let hip = [0, 0.24], neck = [0, 0.46], head = [0, 0.565], lf = [-0.07, 0.0], rf = [0.07, 0.0], lk = [-0.04, 0.12], rk = [0.06, 0.12];
      let la = [-0.1, 0.32], ra = [0.1, 0.32], lh = [-0.12, 0.22], rh = [0.12, 0.22];
      const pose = f.pose, ph = f.ph || 0;
      if (pose === "idle") {
        const b = Math.sin(t * 2.2) * 0.008;
        neck[1] += b; head[1] += b;
        la = [-0.07, 0.36]; lh = [-0.1, 0.24]; ra = [0.07, 0.36]; rh = [0.11, 0.25];
      } else if (pose === "run" || pose === "fly") {
        const sw = Math.sin(ph * 2.2), lean = pose === "fly" ? 0.16 : 0.1;
        hip = [0.02, 0.23]; neck = [lean, 0.44]; head = [lean + 0.035, 0.54];
        lf = [sw * 0.13, 0.0 + Math.max(0, -sw) * 0.04]; rf = [-sw * 0.13, Math.max(0, sw) * 0.04];
        lk = [0.04 + sw * 0.07, 0.12]; rk = [0.04 - sw * 0.07, 0.12];
        la = [lean - 0.02 - sw * 0.06, 0.34]; lh = [lean - sw * 0.14, 0.27]; ra = [lean - 0.02 + sw * 0.06, 0.34]; rh = [lean + sw * 0.14, 0.27];
        if (pose === "fly") { lh = [lean + 0.2, 0.5]; rh = [lean + 0.18, 0.44]; la = [lean + 0.1, 0.46]; ra = [lean + 0.1, 0.42]; }
      } else if (pose === "crouch") {
        const k = f.crouch || 0;
        hip = [-0.02 * k, 0.24 - 0.1 * k]; neck = [0.06 * k, 0.46 - 0.14 * k]; head = [0.08 * k, 0.565 - 0.15 * k];
        lk = [0.06, 0.1 - 0.02 * k]; rk = [0.1, 0.1 - 0.02 * k];
        la = [0.1, 0.4 - 0.1 * k]; lh = [0.04 + 0.12 * k, 0.5]; ra = [0.12, 0.38 - 0.1 * k]; rh = [0.06 + 0.12 * k, 0.48];
      } else if (pose === "dive") {
        /* head first, arms over the head, legs together */
        hip = [0, 0.24]; neck = [0, 0.48]; head = [0, 0.58];
        la = [-0.03, 0.62]; lh = [-0.02, 0.74]; ra = [0.03, 0.62]; rh = [0.02, 0.74];
        lf = [-0.02, 0.0]; rf = [0.02, 0.0]; lk = [-0.02, 0.12]; rk = [0.02, 0.12];
      } else if (pose === "win") {
        const b = Math.abs(Math.sin(t * 6)) * 0.04;
        hip[1] += b; neck[1] += b; head[1] += b; lk[1] += b * 0.5; rk[1] += b * 0.5;
        la = [-0.08, 0.5 + b]; lh = [-0.14, 0.66 + b]; ra = [0.08, 0.5 + b]; rh = [0.14, 0.66 + b];
      } else if (pose === "dead") {
        c.restore(); return;
      }
      /* a soft white halo so it reads on the white trail and the dark walls alike */
      const lines = function () {
        c.beginPath();
        const mv = function (p) { const q = P(p[0], p[1]); c.moveTo(q[0], q[1]); }, ln = function (p) { const q = P(p[0], p[1]); c.lineTo(q[0], q[1]); };
        mv(lf); ln(lk); ln(hip); ln(rk); ln(rf);
        mv(hip); ln(neck);
        mv(lh); ln(la); ln([neck[0], neck[1] - 0.06]); ln(ra); ln(rh);
        c.stroke();
      };
      c.strokeStyle = "rgba(255,255,255,.9)"; c.lineWidth = lw + 0.06; lines();
      c.beginPath(); const hq = P(head[0], head[1]); c.arc(hq[0], hq[1], 0.105, 0, TAU); c.fillStyle = "rgba(255,255,255,.9)"; c.fill();
      c.strokeStyle = COL.ink; c.lineWidth = lw; lines();
      c.fillStyle = COL.ink; c.beginPath(); c.arc(hq[0], hq[1], 0.078, 0, TAU); c.fill();
      c.restore();
    }

    /* ---------- one frame ---------- */
    V.frame = function (dt, time) {
      V.time = time;
      if (!V.L) return;
      step(dt);
      if (V.nudge) { V.nudge.t += dt; if (V.nudge.t > 0.16) V.nudge = null; }
      const c = ctx, dpr = V.dpr;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, V.w, V.h);
      let sx = 0, sy = 0;
      if (V.shake > 0) { sx = (Math.random() - 0.5) * V.shake * V.cs * 0.3; sy = (Math.random() - 0.5) * V.shake * V.cs * 0.3; V.shake = Math.max(0, V.shake - dt * 2.4); }
      c.translate(sx, sy);
      buildCache();
      if (V.ground) { c.fillStyle = COL.wall; c.fillRect(-20, V.oy, V.w + 40, V.h - V.oy + 20); }
      c.drawImage(V.cache, 0, 0, V.cache.width, V.cache.height, V.ox, V.oy, V.cache.width / dpr, V.cache.height / dpr);
      drawDynamic(c, time);
      /* the stickman; while diving it is only seen over open floor */
      const f = V.fig;
      if (f) {
        if (f.clip) {
          c.save(); c.beginPath();
          const L = V.L;
          for (let i = 0; i < L.N; i++) if (open(i)) c.rect(V.ox + (i % L.W) * V.cs, V.oy + ((i / L.W) | 0) * V.cs, V.cs, V.cs);
          c.clip(); drawFig(c, f, time); c.restore();
        } else drawFig(c, f, time);
        if (!V.anim && f.pose === "run") f.pose = "idle";
      }
      /* rings and particles */
      for (let i = V.rings.length - 1; i >= 0; i--) {
        const r = V.rings[i]; r.t += dt; const u = r.t / r.life;
        if (u >= 1) { V.rings.splice(i, 1); continue; }
        c.strokeStyle = r.col; c.globalAlpha = 1 - u; c.lineWidth = Math.max(1.5, V.cs * 0.07 * (1 - u));
        c.beginPath(); c.arc(r.x, r.y, V.cs * (0.15 + easeOut(u) * 0.75), 0, TAU); c.stroke(); c.globalAlpha = 1;
      }
      for (let i = V.parts.length - 1; i >= 0; i--) {
        const p = V.parts[i]; p.t += dt;
        if (p.t >= p.life) { V.parts.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.pow(0.04, dt); p.vy *= Math.pow(0.04, dt);
        c.globalAlpha = 1 - p.t / p.life; c.fillStyle = p.col;
        if (p.sq) c.fillRect(p.x - p.sz / 2, p.y - p.sz / 2, p.sz, p.sz); else { c.beginPath(); c.arc(p.x, p.y, p.sz, 0, TAU); c.fill(); }
        c.globalAlpha = 1;
      }
      if (V.flash > 0) { c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = "rgba(255,41,82," + (V.flash * 0.18) + ")"; c.fillRect(0, 0, V.w, V.h); V.flash = Math.max(0, V.flash - dt * 3); }
    };
    return V;
  }
  return { create: create, COL: COL };
})();
