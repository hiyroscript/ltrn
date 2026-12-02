#!/usr/bin/env node
/* =============================================================================
   tools/parity-check.js <repo-root> <release-dir>

   Proves that a release build plays exactly like the source, minus the
   developer code. Runs on every release build (after tools/build-release.sh,
   before the zip is made) and locally. Built-in Node modules only. A port of
   hiyroscript/shkr's.

   A. File parity (exact)
      - the release holds only index.html, css/ and js/; every release file
        exists in the source, and every source file under index.html, css/
        and js/ is in the release, except js/dev.js and js/dev-config.js,
        which must not be
      - every shared file is byte-identical (SHA-256), except index.html,
        which must equal the source after removing only the lines marked
        <!-- dev-only --> and restamping the ltrn-build meta
   B. Gameplay parity (behaviour)
      - rules.js, levels.js and gen.js load as classic scripts in two separate
        vm contexts, one from each tree, as the page and the worker load them
      - every level, every obstacle card's scene (DEMOS) and the home strip
        (HOME_DEMO) compiles to the same thing in both (stable JSON, SHA-256)
      - each one's solution (a level's sol: the optimal solver's, which
        tools/check-levels.js checks; a card's sol; the home strip's loop) is
        replayed in both, comparing the state and the move's events after
        every move, and the stars its end earns (RULES.starsFor) must agree
      - a seeded run of each: the solution with one move in its second half
        turned another way and random moves after it, compared after every
        move, so dying and stuck paths are covered too
      - Infinite Light: the first mazes of a fixed seed at each difficulty,
        made the way the game makes a run from a seed (GEN.runOrder, GEN.make;
        each tree in a worker thread of its own), must be the same in every
        field (map, par, sol, D and its parts, kinds, signature, name, tries,
        candidates measured...), each difficulty's target (D of level 10, 20,
        25) too, and each maze's sol replays the same in both

   Prints a table and exits 1 on any mismatch, naming the first differing field.
   ========================================================================== */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");

const DEV_FILES = ["js/dev.js", "js/dev-config.js"];
const GAME_FILES = ["js/rules.js", "js/levels.js", "js/gen.js"];
/* Infinite Light: per difficulty, a seed and how many mazes of its run (each made in both trees). Picked among a few
   for quick ones, so the whole check takes under a minute on four cores: alone, about 3 s easy, 16 s medium, 28 s hard */
const INF_RUNS = [{ seed: 0x5EED0001, n: 3 }, { seed: 0x5EED0001, n: 2 }, { seed: 1, n: 1 }];
const META_DEV = '<meta name="ltrn-build" content="dev">';
const META_RELEASE = /<meta name="ltrn-build" content="release · [0-9A-Za-z._-]+ · [^"]+">/g;
const TAIL = 24;   /* the seeded runs: random moves after the solution's wrong turn */

/* ---------------------------------------------------------------- helpers */
function sha(buf) { return crypto.createHash("sha256").update(buf).digest("hex"); }
function isFile(p) { try { return fs.statSync(p).isFile(); } catch (e) { return false; } }
function walk(root, rel, out) {
  const abs = path.join(root, rel);
  let st; try { st = fs.statSync(abs); } catch (e) { return out; }
  if (st.isDirectory()) fs.readdirSync(abs).sort().forEach(function (n) { walk(root, rel ? rel + "/" + n : n, out); });
  else if (st.isFile()) out.push(rel);
  return out;
}
/* the three game scripts in a fresh context, as classic scripts sharing one global scope (as the page has them) */
function context(root, label) {
  const ctx = vm.createContext({ console: { log: function () {}, warn: function () {}, error: function () {} } });
  GAME_FILES.forEach(function (f) { new vm.Script(fs.readFileSync(path.join(root, f), "utf8"), { filename: label + "/" + f }).runInContext(ctx); });
  return vm.runInContext("({ R: RULES, LEVELS: LEVELS, DEMOS: DEMOS, HOME_DEMO: HOME_DEMO, GEN: GEN })", ctx, { filename: label + "/parity-api" });
}
/* stable serialisation: sorted keys, typed arrays as arrays, -0 and non-finite numbers kept distinct */
function kind(v) { return Object.prototype.toString.call(v).slice(8, -1); }
function stable(v, seen) {
  seen = seen || [];
  if (v === null || v === undefined) return String(v);
  const t = typeof v;
  if (t === "number") return Object.is(v, -0) ? "-0" : String(v);
  if (t === "boolean") return String(v);
  if (t === "string") return JSON.stringify(v);
  if (t === "function") return "fn:" + sha(String(v)).slice(0, 16);
  if (seen.indexOf(v) >= 0) return "[cycle]";
  seen.push(v);
  let s;
  if (Array.isArray(v) || /Array$/.test(kind(v))) s = "[" + Array.prototype.map.call(v, function (x) { return stable(x, seen); }).join(",") + "]";
  else s = "{" + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ":" + stable(v[k], seen); }).join(",") + "}";
  seen.pop();
  return s;
}
function mulberry32(seed) {
  return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/* ---------------------------------------------------------------- Infinite Light, in a worker thread
   One tree, one difficulty: its target, then its run's first mazes, exactly as the game makes a run from a seed */
if (!isMainThread) {
  const C = context(workerData.root, workerData.label), d = workerData.diff, run = workerData.run;
  try {
    const target = C.GEN.target(d), made = [];
    for (let i = 0; i < run.n; i++) made.push(C.GEN.make(C.GEN.runOrder(d, run.seed, made)));
    parentPort.postMessage({ target: JSON.parse(JSON.stringify(target)), mazes: made.map(function (m) { return { json: stable(m), m: JSON.parse(JSON.stringify(m)) }; }) });
  } catch (e) { parentPort.postMessage({ error: String(e && e.stack || e) }); }
  return;
}

const args = process.argv.slice(2);
if (args.length !== 2) { console.error("usage: node tools/parity-check.js <repo-root> <release-dir>"); process.exit(2); }
const SRC = path.resolve(args[0]), REL = path.resolve(args[1]);

const failures = [];
function fail(msg) { failures.push(msg); console.log("  MISMATCH  " + msg); }
/* same rule as build-release.sh: drop every line containing <!-- dev-only --> */
function stripDevOnly(text) { return text.split("\n").filter(function (ln) { return ln.indexOf("<!-- dev-only -->") < 0; }).join("\n"); }
function firstLineDiff(a, b) {
  const A = a.split("\n"), B = b.split("\n");
  for (let i = 0; i < Math.max(A.length, B.length); i++)
    if (A[i] !== B[i]) return "line " + (i + 1) + ": expected " + JSON.stringify(A[i]) + ", release has " + JSON.stringify(B[i]);
  return "same lines, different bytes";
}
/* first differing field between two values, as a path */
function diff(a, b, p, depth) {
  p = p || ""; depth = depth || 0;
  if (stable(a) === stable(b)) return null;
  const container = function (v) { return v !== null && typeof v === "object"; };
  if (depth > 40 || !container(a) || !container(b) || typeof a !== typeof b) return (p || "(value)") + ": source " + short(a) + ", release " + short(b);
  const arr = Array.isArray(a) || /Array$/.test(kind(a));
  const keys = arr ? Array.from({ length: Math.max(a.length, b.length) }, function (_, i) { return i; })
    : Array.from(new Set(Object.keys(a).concat(Object.keys(b)))).sort();
  for (const k of keys) {
    const d = diff(a[k], b[k], arr ? p + "[" + k + "]" : (p ? p + "." : "") + k, depth + 1);
    if (d) return d;
  }
  return (p || "(value)") + ": differs";
}
function short(v) { const s = stable(v); return s.length > 80 ? s.slice(0, 77) + "..." : s; }

/* ---------------------------------------------------------------- A. file parity */
function fileParity() {
  console.log("A. file parity: " + SRC + "  vs  " + REL);
  const before = failures.length;
  if (!isFile(path.join(REL, "index.html"))) { fail("release has no index.html"); return; }
  const relFiles = walk(REL, "", []);
  const srcFiles = ["index.html"].concat(walk(SRC, "css", []), walk(SRC, "js", []));
  relFiles.forEach(function (f) {
    if (f !== "index.html" && !/^(css|js)\//.test(f)) fail(f + ": in the release but not part of the game (only index.html, css/ and js/ belong there)");
    else if (!isFile(path.join(SRC, f))) fail(f + ": in the release but not in the source");
  });
  DEV_FILES.forEach(function (f) { if (isFile(path.join(REL, f))) fail(f + ": developer file is in the release"); });
  let same = 0;
  srcFiles.forEach(function (f) {
    if (DEV_FILES.indexOf(f) >= 0) return;
    const rp = path.join(REL, f);
    if (!isFile(rp)) { fail(f + ": missing from the release"); return; }
    const sb = fs.readFileSync(path.join(SRC, f)), rb = fs.readFileSync(rp);
    if (f === "index.html") {
      const got = rb.toString("utf8"), stamps = got.match(META_RELEASE) || [];
      let want = stripDevOnly(sb.toString("utf8"));
      if (want.split(META_DEV).length !== 2) { fail("index.html: the source must contain exactly one " + META_DEV); return; }
      if (stamps.length !== 1) { fail('index.html: the release must contain exactly one <meta name="ltrn-build" content="release · <sha> · <date>">'); return; }
      want = want.replace(META_DEV, stamps[0]);
      if (want !== got) { fail("index.html: differs from the source beyond the allowed changes (" + firstLineDiff(want, got) + ")"); return; }
    } else if (sha(sb) !== sha(rb)) { fail(f + ": not byte-identical (sha256 " + sha(sb).slice(0, 12) + " vs " + sha(rb).slice(0, 12) + ")"); return; }
    same++;
  });
  if (failures.length === before) console.log("  ok: " + relFiles.length + " release files, all match the source (" + (same - 1) + " byte-identical, index.html equal after removing the dev-only lines and the stamp)");
}

/* ---------------------------------------------------------------- B. gameplay parity */
/* play moves (0 U, 1 R, 2 D, 3 L) in both contexts in lockstep, comparing each move's events and the whole state
   after it; stops at a death or the chest */
function lockstep(S, LS, R, LR, moves) {
  const sa = S.R.newState(LS), sb = R.R.newState(LR);
  let n = 0;
  for (; n < moves.length && !sa.dead && !sa.won; n++) {
    const ea = S.R.move(LS, sa, moves[n]), eb = R.R.move(LR, sb, moves[n]);
    if (stable(ea) !== stable(eb)) return { ok: false, at: n + 1, field: diff(ea, eb, "events") };
    if (stable(sa) !== stable(sb)) return { ok: false, at: n + 1, field: diff(sa, sb, "state") };
  }
  return { ok: true, s: sa, n: n };
}
function endName(s) { return s.won ? "won" : s.dead ? "dead:" + s.dead : "running"; }
const dirs = function (R, sol) { return Array.prototype.map.call(sol, function (c) { return R.DN.indexOf(c); }); };

function gameplayParity(S, R, rows) {
  if (S.LEVELS.length !== R.LEVELS.length) { fail("level count: source " + S.LEVELS.length + ", release " + R.LEVELS.length); return; }
  /* one map: compiled, its solution replayed, a seeded run; par for the stars (none for the home strip) */
  const check = function (id, name, defS, defR, sol, par, seed) {
    const row = [id, name, "", "", "", "", ""];
    let LS, LR;
    try { LS = S.R.compile(defS); } catch (e) { fail(id + " source compile threw: " + e.message); return; }
    try { LR = R.R.compile(defR); } catch (e) { fail(id + " release compile threw: " + e.message); return; }
    const hs = sha(stable(LS)), hr = sha(stable(LR));
    row[2] = hs === hr ? "ok " + hs.slice(0, 8) : "MISMATCH";
    if (hs !== hr) fail(id + " compiled map differs: " + diff(LS, LR, "L"));
    const moves = dirs(S.R, sol), a = lockstep(S, LS, R, LR, moves);
    const stars = function (s) { return par ? S.R.starsFor(par, s.used) + "/" + R.R.starsFor(par, s.used) : "-"; };
    if (a.ok) {
      row[3] = "ok " + endName(a.s) + " " + a.s.used + (par ? "/" + par : "") + " cells"; row[5] = a.n + "/" + moves.length;
      if (par) { const st = stars(a.s).split("/"); row[6] = st[0] === st[1] ? "ok " + st[0] : "MISMATCH"; if (st[0] !== st[1]) fail(id + " starsFor(" + par + ", " + a.s.used + "): source " + st[0] + ", release " + st[1]); }
    } else { row[3] = "MISMATCH"; fail(id + " solution differs at move " + a.at + ": " + a.field); }
    /* the solution with one move in its second half turned another way, then random moves: deep into the map, then
       it dies, gets stuck or finds another way */
    const rnd = mulberry32(0x5EED + seed * 7919), wrong = moves.slice(), k = Math.floor(moves.length / 2 + rnd() * (moves.length - moves.length / 2));
    if (k < wrong.length) wrong[k] = (moves[k] + 1 + ((rnd() * 3) | 0)) % 4;
    for (let i = 0; i < TAIL; i++) wrong.push((rnd() * 4) | 0);
    const b = lockstep(S, LS, R, LR, wrong);
    if (b.ok) row[4] = "ok " + endName(b.s) + " @" + b.n + (b.s.won && par ? " (" + stars(b.s).split("/")[0] + "★)" : "");
    else { row[4] = "MISMATCH"; fail(id + " seeded run differs at move " + b.at + ": " + b.field); }
    if (b.ok && b.s.won && par) { const st = stars(b.s).split("/"); if (st[0] !== st[1]) fail(id + " seeded run's stars: source " + st[0] + ", release " + st[1]); }
    rows.push(row);
  };
  for (let n = 1; n <= S.LEVELS.length; n++) {
    const dS = S.LEVELS[n - 1], dR = R.LEVELS[n - 1];
    if (stable(dS) !== stable(dR)) fail(pad2(n) + " level data differs: " + diff(dS, dR, "LEVELS[" + (n - 1) + "]"));
    check(pad2(n), dS.name, dS, dR, dS.sol, dS.par, n);
  }
  Object.keys(S.DEMOS).forEach(function (k, i) {
    if (!R.DEMOS[k]) { fail("card " + k + ": missing from the release"); return; }
    check("card", k, Object.assign({ name: k }, S.DEMOS[k]), Object.assign({ name: k }, R.DEMOS[k]), S.DEMOS[k].sol, 0, 100 + i);
  });
  if (Object.keys(S.DEMOS).length !== Object.keys(R.DEMOS).length) fail("DEMOS: source has " + Object.keys(S.DEMOS).length + " cards, release " + Object.keys(R.DEMOS).length);
  check("home", "home strip", S.HOME_DEMO, R.HOME_DEMO, S.HOME_DEMO.loop, 0, 200);
}

/* Infinite Light: each tree makes each difficulty's run in a worker thread (six at once), then they are compared */
function make(root, label, diff) {
  return new Promise(function (res) {
    const w = new Worker(__filename, { workerData: { root: root, label: label, diff: diff, run: INF_RUNS[diff] } });
    w.once("message", res);
    w.once("error", function (e) { res({ error: String(e && e.stack || e) }); });
  });
}
function infParity(S, R, rows, done) {
  const jobs = [];
  for (let d = 0; d < 3; d++) jobs.push(make(SRC, "source", d), make(REL, "release", d));
  Promise.all(jobs).then(function (out) {
    for (let d = 0; d < 3; d++) {
      const a = out[d * 2], b = out[d * 2 + 1], name = S.GEN.DIFFS[d].k, run = INF_RUNS[d];
      const id = "inf", label = name + ", seed 0x" + run.seed.toString(16) + ", " + run.n + " maze" + (run.n > 1 ? "s" : "");
      if (a.error || b.error) { fail("inf " + name + " threw: " + (a.error || b.error)); rows.push([id, label, "ERROR", "", "", "", ""]); continue; }
      if (stable(a.target) !== stable(b.target)) fail("inf " + name + " target differs: " + diff(a.target, b.target, "target"));
      const row = [id, label, "", "", "", "", ""];
      let bad = 0, moves = 0, cells = [], stars = [];
      for (let i = 0; i < run.n; i++) {
        const ma = a.mazes[i], mb = b.mazes[i];
        if (!ma || !mb) { bad++; fail("inf " + name + " maze " + (i + 1) + " missing"); continue; }
        if (ma.json !== mb.json) { bad++; fail("inf " + name + " maze " + (i + 1) + " differs: " + diff(ma.m, mb.m, "maze")); continue; }
        /* its sol, played in both */
        const m = ma.m, def = { name: m.name, map: m.map, par: m.par, sol: m.sol };
        const r = lockstep(S, S.R.compile(def), R, R.R.compile(def), dirs(S.R, m.sol));
        if (!r.ok) { bad++; fail("inf " + name + " maze " + (i + 1) + " sol differs at move " + r.at + ": " + r.field); continue; }
        if (!r.s.won || r.s.used !== m.par) { bad++; fail("inf " + name + " maze " + (i + 1) + " sol ends " + endName(r.s) + " with " + r.s.used + " cells, par " + m.par); continue; }
        const sa = S.R.starsFor(m.par, r.s.used), sb = R.R.starsFor(m.par, r.s.used);
        if (sa !== sb) { bad++; fail("inf " + name + " maze " + (i + 1) + " stars: source " + sa + ", release " + sb); }
        moves += r.n; cells.push(m.par); stars.push(sa);
      }
      row[2] = bad ? "MISMATCH" : "ok " + sha(a.mazes.map(function (x) { return x.json; }).join("\n")).slice(0, 8) + " D " + a.mazes.map(function (x) { return x.m.D.toFixed(2); }).join(" ");
      row[3] = bad ? "MISMATCH" : "ok won " + cells.join(", ") + " cells";
      row[4] = "-"; row[5] = String(moves); row[6] = bad ? "" : "ok " + stars.join(" ");
      rows.push(row);
    }
    done();
  });
}

function pad2(n) { return (n < 10 ? "0" : "") + n; }
function table(rows) {
  const w = rows[0].map(function (_, c) { return Math.max.apply(null, rows.map(function (r) { return r[c].length; })); });
  rows.forEach(function (r, i) {
    console.log("  " + r.map(function (c, j) { return c + " ".repeat(w[j] - c.length); }).join("  "));
    if (i === 0) console.log("  " + w.map(function (x) { return "-".repeat(x); }).join("  "));
  });
}
function finish(t0) {
  console.log("");
  if (failures.length) {
    console.log("parity-check: FAIL (" + failures.length + " mismatch" + (failures.length > 1 ? "es" : "") + "), first: " + failures[0]);
    process.exit(1);
  }
  console.log("parity-check: ok, the release plays exactly like the source (" + ((Date.now() - t0) / 1000).toFixed(1) + "s)");
}

const t0 = Date.now();
fileParity();
console.log("\nB. gameplay parity (vm contexts: " + GAME_FILES.join(" → ") + "; Infinite Light in worker threads)");
let S, R;
try { S = context(SRC, "source"); } catch (e) { fail("source scripts failed to load: " + e.message); }
try { R = context(REL, "release"); } catch (e) { fail("release scripts failed to load: " + e.message); }
if (!S || !R) finish(t0);
else {
  const rows = [["what", "name", "data", "solution (every move)", "seeded run (every move)", "moves", "stars"]];
  try { gameplayParity(S, R, rows); } catch (e) { fail("levels threw: " + e.message); }
  infParity(S, R, rows, function () { table(rows); finish(t0); });
}
