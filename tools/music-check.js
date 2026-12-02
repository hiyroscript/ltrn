#!/usr/bin/env node
/* =============================================================================
   tools/music-check.js [--render] [--perf] [home|0|1|2 ...]

   Checks the soundtrack (js/themes.js, played by js/music.js) against the rules
   in README (Music). Adapted from hiyroscript/shkr's. The first part is plain
   Node with built-in modules only: it loads synth.js, themes.js and music.js in
   a vm context and writes every theme's loop the way the game does
   (MUSIC.makeSong), headless.

     node tools/music-check.js            every track
     node tools/music-check.js home 2     some tracks (home, or 0 1 2 for the level tracks)
     node tools/music-check.js --render   also render every track in Chromium (a few minutes)
     node tools/music-check.js --perf     also play them live in Chromium at 4x CPU throttling

   Headless (always)
     theme    the theme compiles (makeSong throws otherwise); every bar of a melody
              or line is 16 sixteenths; a line only uses chord tones (R 3 5 7 8 9
              10 12); every channel names a known instrument and a role; no chord
              part on a synth that plays one note at a time; bass and lead centred,
              answers and harmony panned
     grid     every event sits on an integer tick (48 a beat), inside the loop
     groove   every offset is the theme's swing (odd sixteenths) or nothing
     passes   each pass of the loop differs from every other in at least a fifth
              of its bars (a new counter-line, another kit, a key lift...)
     form     the loop is long enough before it repeats exactly (home 2 minutes, a
              level track 2.5); home never rises above energy 1 (no drops); a level
              track has at least two drops a pass, each after a build of 4 or 8 bars
              (energy 2), a breakdown, and the spy chord (17 in harmonicMinor); a
              section's own filter sweep never on a bar the remix builds or drops on

   --render (needs the pre-installed Playwright + Chromium)
     MUSIC.renderStats at 22050 Hz, full volume, the whole loop and 8 s past its
     seam: peak < 0.97 (never clips), the three level tracks' RMS within 1.5 dB
     of each other and home no more than 2.5 dB under them (or 0.5 over), no silent
     second where the energy is above 0, at most 60 voices at once, and no gap or
     spike at the seam. Prints the trim (dB) that would put each on the median.
   --perf
     plays each track live for 12 s at 4x CPU throttling, crossfading from one to
     the next, and prints the slowest schedule() call, the most voices and the late
     events skipped (must be 0).

   Exits 1 if any check fails.
   ========================================================================== */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, ".."), FILES = ["js/synth.js", "js/themes.js", "js/music.js"];
const args = process.argv.slice(2), RENDER = args.indexOf("--render") >= 0, PERF = args.indexOf("--perf") >= 0;
const MIN_HOME = 120, MIN_TRACK = 150, VOICES = 60;

const ctx = vm.createContext({ console: console });
FILES.forEach(function (f) { new vm.Script(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }).runInContext(ctx); });
const api = vm.runInContext("({ MUSIC: MUSIC, THEMES: THEMES, SYNTH: SYNTH })", ctx);
const TPQ = api.MUSIC._t.TPQ, SYN = api.SYNTH;
/* the tracks: "home" and 0, 1, 2 (THEMES.tracks) */
const ALL = ["home", 0, 1, 2];
const picked = args.filter(function (a) { return a === "home" || /^\d$/.test(a); }).map(function (a) { return a === "home" ? "home" : +a; });
const keys = picked.length ? picked : ALL;
const themeOf = function (k) { return k === "home" ? api.THEMES.home : api.THEMES.tracks[k]; };
let fails = 0;

/* ---------------------------------------------------------------- headless */
const CHORD_TONES = ["R", "3", "5", "7", "8", "9", "10", "12"];
const MONO = ["lead", "bass", "drone", "chant", "riser", "siren", "pulse", "tension", "flute", "calliope", "harmonica"];
/* the notation, the instruments and the mix rules of a theme (what compileTheme leaves to the moment a bar is played) */
function themeErrors(T) {
  const errs = [], len = function (tok) { const m = /:(\d+)$/.exec(tok); return m ? +m[1] : 2; };
  Object.keys(T.parts).forEach(function (name) {
    const p = T.parts[name], text = p.melody || p.line;
    if (!text) return;
    text.split("|").forEach(function (bar, i) {
      const toks = bar.trim().split(/\s+/).filter(Boolean), sum = toks.reduce(function (s, t) { return s + len(t); }, 0);
      if (text.indexOf("|") >= 0 ? sum !== 16 : sum % 16 && 16 % sum) errs.push("part " + name + " bar " + (i + 1) + " is " + sum + " sixteenths");
      if (p.line) toks.forEach(function (t) { const v = t.replace(/^[>_]/, "").split(":")[0].replace(/[',#b]/g, ""); if (v !== "." && CHORD_TONES.indexOf(v) < 0) errs.push("part " + name + ": " + v + " is not a chord tone"); });
    });
  });
  Object.keys(T.channels).forEach(function (ch) {
    const c = T.channels[ch], pan = Math.abs(c.pan || 0);
    if (c.drum && !SYN.DRUMS[c.drum] || c.tone && !SYN.TONES[c.tone] || c.synth && !SYN.SYNTHS[c.synth] || !(c.drum || c.tone || c.synth)) errs.push("channel " + ch + ": unknown instrument");
    if (["lead", "answer", "harmony", "bass", "drums", "fx"].indexOf(c.role) < 0) errs.push("channel " + ch + " has no role");
    if ((c.role === "bass" || c.role === "lead") && pan > 0.05) errs.push("channel " + ch + " (" + c.role + ") is not centred (pan " + c.pan + ")");
    if ((c.role === "answer" || c.role === "harmony") && pan < 0.1) errs.push("channel " + ch + " (" + c.role + ") is not panned");
  });
  Object.keys(T.sections).forEach(function (sec) {
    const play = T.sections[sec].play || {};
    Object.keys(play).forEach(function (ch) {
      [].concat(play[ch]).forEach(function (e) {
        const k = typeof e === "string" ? e : e && e.part, p = T.parts[k], c = T.channels[ch];
        if (e && !p) errs.push("section " + sec + " plays an unknown part " + k);
        /* "beat": a drum pattern, a rhythm for each of its drum channels */
        if (ch === "beat") { if (p && p.beat) Object.keys(p.beat).forEach(function (d) { if (!T.channels[d]) errs.push("beat " + k + " plays an unknown channel " + d); }); }
        else if (!c) errs.push("section " + sec + " plays an unknown channel " + ch);
        else if (p && p.chord && MONO.indexOf(c.synth) >= 0) errs.push("section " + sec + ": chord part " + k + " on " + ch + ", a " + c.synth + " (one note at a time)");
      });
    });
  });
  return errs;
}
/* the arrangement: drops, builds, breakdowns, energy, the spy chord, by pass */
function formErrors(k, T, S) {
  const errs = [], E = S.energy, n = E.length, per = n / S.passes, home = k === "home";
  if (S.seconds < (home ? MIN_HOME : MIN_TRACK)) errs.push("form: the loop is " + S.seconds.toFixed(0) + " s before it repeats, under " + (home ? MIN_HOME : MIN_TRACK));
  /* a section's own filter sweep shares the remix's low-pass: never on a bar that builds, drops or washes */
  S.marks.forEach(function (mk) {
    const f = T.sections[mk.name].filter;
    if (!f) return;
    if (!(f[0] >= 20 && f[0] <= 20000 && f[1] >= 20 && f[1] <= 20000)) errs.push("form: section " + mk.name + " filters outside 20 Hz - 20 kHz");
    for (let b = mk.bar; b < mk.bar + mk.bars; b++) if (S.plan[b].build || S.plan[b].drop || S.plan[b].wash) { errs.push("form: section " + mk.name + " filters a bar the remix builds or drops on"); break; }
  });
  if (home) { if (Math.max.apply(null, E) > 1) errs.push("form: home rises above energy 1"); return errs; }
  for (let p = 0; p < S.passes; p++) {
    let drops = 0, brk = false;
    for (let b = p * per; b < (p + 1) * per; b++) {
      if (!S.plan[b].drop) continue;
      drops++;
      let run = 0; for (let i = b - 1; i >= 0 && E[i] === 2; i--) run++;
      if (run !== 4 && run !== 8) errs.push("form: the drop at bar " + b + " (pass " + (p + 1) + ") comes after a build of " + run + " bars");
    }
    for (let b = p * per + 1; b < (p + 1) * per; b++) if (E[b] < E[b - 1] && E[b - 1] >= 3 && b + 1 < n && Math.max.apply(null, E.slice(b, (p + 1) * per)) >= 3) brk = true;
    if (drops < 2) errs.push("form: pass " + (p + 1) + " has " + drops + " drops");
    if (!brk) errs.push("form: pass " + (p + 1) + " has no breakdown between its drops");
  }
  const spy = Object.keys(T.sections).some(function (s) { const sc = T.sections[s]; return (sc.scale || T.scale) === "harmonicMinor" && /(^|\s)17(\s|$)/.test(sc.chords); });
  if (!spy) errs.push("form: no spy chord (17 in harmonicMinor)");
  return errs;
}
/* how much each pass differs from the others: the share of its bars whose notes (channel, step, pitch, length) differ */
function passDiff(S) {
  const per = S.bars / S.passes, sig = [];
  for (let p = 0; p < S.passes; p++) sig.push(Array.from({ length: per }, function () { return []; }));
  S.ev.forEach(function (e) {
    if (e.y !== "t" || e.c[0] === "~") return;
    const bar = Math.floor(e.b / 4), p = Math.floor(bar / per);
    sig[p][bar - p * per].push(e.c + "@" + Math.round((e.b % 4) * TPQ) + ":" + (e.m === undefined ? (e.ms || []).join(",") : e.m) + "/" + e.n);
  });
  const str = sig.map(function (bars) { return bars.map(function (x) { return x.sort().join(" "); }); });
  let worst = 1;
  for (let a = 0; a < S.passes; a++) for (let b = a + 1; b < S.passes; b++) {
    let d = 0; for (let i = 0; i < per; i++) if (str[a][i] !== str[b][i]) d++;
    worst = Math.min(worst, d / per);
  }
  return S.passes > 1 ? worst : 1;
}
console.log("music-check: " + keys.length + " tracks\n");
const rows = [["#", "name", "bpm", "loop", "passes", "events", "theme", "grid", "groove", "passes differ", "form", "lead / scale"]];
keys.forEach(function (k) {
  const T = themeOf(k), errs = [];
  let S = null;
  try { S = api.MUSIC.makeSong(T); } catch (e) { errs.push(e.message); }
  if (T) themeErrors(T).forEach(function (x) { errs.push(x); });
  if (!S) { fails++; rows.push([String(k), T ? T.name : "?", "-", "-", "-", "-", "FAIL", "-", "-", "-", "-", "-"]); errs.slice(0, 6).forEach(function (x) { console.log("  " + k + ": " + x); }); return; }
  const E = S.ev;
  /* grid: an integer tick, inside the loop */
  const gridBad = E.filter(function (e) { return Math.abs(e.b * TPQ - Math.round(e.b * TPQ)) > 1e-6 || e.b < 0 || e.b >= S.cycle; }).length;
  if (gridBad) errs.push("grid: " + gridBad + " events off the integer grid or outside the loop");
  /* groove */
  const sw = (T.swing || 0) * S.spb / 4;
  let worst = 0;
  E.forEach(function (e) { const tick = Math.round(e.b * TPQ), swing = tick % 12 === 0 && (tick / 12) % 2 ? sw : 0; worst = Math.max(worst, Math.abs(e.o - swing)); });
  if (worst > 1e-9) errs.push("groove: offset " + (worst * 1000).toFixed(1) + " ms beyond the swing");
  /* passes */
  const pd = passDiff(S);
  if (pd < 0.2) errs.push("passes: two passes differ in only " + Math.round(pd * 100) + "% of their bars");
  formErrors(k, T, S).forEach(function (x) { errs.push(x); });
  const ok = function (b) { return b ? "ok" : "FAIL"; }, has = function (p) { return errs.some(function (x) { return x.indexOf(p + ":") === 0; }); };
  const roles = function (r) { return Object.keys(T.channels).filter(function (c) { return T.channels[c].role === r; }).map(function (c) { return T.channels[c].tone || T.channels[c].synth; }).join("+") || "none"; };
  const mm = Math.floor(S.seconds / 60), ss = Math.round(S.seconds % 60);
  rows.push([String(k), T.name, String(T.bpm), mm + ":" + (ss < 10 ? "0" : "") + ss + " (" + S.bars + " bars)", String(S.passes), String(E.length),
    ok(!errs.some(function (x) { return !/^(grid|groove|passes|form):/.test(x); })), ok(!has("grid")), ok(!has("groove")), ok(!has("passes")) + " " + Math.round(pd * 100) + "%", ok(!has("form")),
    roles("lead") + " / " + T.scale]);
  if (errs.length) { fails++; errs.slice(0, 8).forEach(function (x) { console.log("  " + T.name + ": " + x); }); }
});
table(rows);

function table(R) {
  const w = R[0].map(function (_, c) { return Math.max.apply(null, R.map(function (r) { return String(r[c]).length; })); });
  R.forEach(function (r, i) {
    console.log("  " + r.map(function (c, j) { return String(c) + " ".repeat(w[j] - String(c).length); }).join("  "));
    if (i === 0) console.log("  " + w.map(function (x) { return "-".repeat(x); }).join("  "));
  });
}

/* ---------------------------------------------------------------- browser */
async function browser() {
  let pw; try { pw = require("playwright"); } catch (e) { console.log("\n--render / --perf need Playwright (pre-installed in the dev container); skipped"); fails++; return; }
  const br = await pw.chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }), page = await br.newPage();
  await page.setContent("<!doctype html><html><body></body></html>");
  for (const f of FILES) await page.addScriptTag({ content: fs.readFileSync(path.join(ROOT, f), "utf8") + "\n//# sourceURL=" + f });
  const db = function (x) { return 20 * Math.log10(Math.max(1e-9, x)); };
  if (RENDER) {
    console.log("\nrender (22050 Hz, full volume, the whole loop and 8 s past its seam)");
    const R = [["#", "name", "peak", "rms dB", "trim", "silent s", "voices", "events", "notes"]], all = [];
    for (const k of keys) {
      const t0 = Date.now();
      const r = await page.evaluate(async function (k) {
        const T = k === "home" ? THEMES.home : THEMES.tracks[k], S = MUSIC._t.songOf(T), secs = Math.ceil(S.seconds + 8.5);
        const s = await MUSIC.renderStats(T, secs, { keep: true });
        const d = s.buffer.getChannelData(0), d1 = s.buffer.getChannelData(1), sr = s.buffer.sampleRate, n0 = Math.floor(.05 * sr), n1 = Math.floor((.05 + S.seconds) * sr);
        /* RMS of exactly one loop */
        let q = 0; for (let i = n0; i < n1; i++) q += (d[i] * d[i] + d1[i] * d1[i]) / 2;
        /* the seam: 50 ms windows either side, no gap (a drop of over 12 dB) and no spike (a peak over 2x the RMS around it + 0.3) */
        const w = Math.floor(sr * .05), rms = function (a) { let x = 0; for (let i = a; i < a + w; i++) x += d[i] * d[i]; return Math.sqrt(x / w); };
        let pk = 0; for (let i = n1 - w; i < n1 + w; i++) pk = Math.max(pk, Math.abs(d[i]));
        const energy = [], spb = S.spb;
        for (let sec = 0; sec < Math.floor(S.seconds); sec++) { const b0 = Math.floor(sec / (spb * 4)), b1 = Math.floor((sec + 1 - 1e-6) / (spb * 4)); energy.push(Math.min(S.energy[b0 % S.bars], S.energy[b1 % S.bars])); }
        return { name: T.name, peak: s.peak, peakAt: s.peakAt, rms: Math.sqrt(q / (n1 - n0)), secs: s.secs, voices: s.voices, events: s.events, energy: energy,
          seam: { before: rms(n1 - 4 * w), at: rms(n1 - (w >> 1)), after: rms(n1 + 2 * w), peak: pk } };
      }, k);
      r.k = k; all.push(r);
      process.stderr.write("  rendered " + r.name + " in " + ((Date.now() - t0) / 1000).toFixed(0) + " s: peak " + r.peak + " at " + r.peakAt + " s, rms " + db(r.rms).toFixed(1) + " dB, voices " + r.voices + "\n");
    }
    const lv = all.filter(function (r) { return r.k !== "home"; }).map(function (r) { return db(r.rms); }).sort(function (a, b) { return a - b; });
    const med = lv.length ? lv[Math.floor(lv.length / 2)] : -21, spread = lv.length ? lv[lv.length - 1] - lv[0] : 0;
    all.forEach(function (r) {
      const notes = [], l = db(r.rms), trim = med - l;
      let silent = 0;
      r.energy.forEach(function (e, s) { if (e > 0 && db(r.secs[s]) < -50) silent++; });
      if (r.peak >= .97) notes.push("CLIP");
      if (r.k === "home" ? trim > 2.5 || trim < -0.5 : Math.abs(trim) > 1.5 || spread > 1.5) notes.push("LEVEL");
      if (silent) notes.push("SILENT");
      if (r.voices > VOICES) notes.push("VOICES");
      const s = r.seam;
      if (db(s.at) < db((s.before + s.after) / 2) - 12) notes.push("GAP@seam");
      if (s.peak > 2 * Math.max(s.before, s.after) + .3) notes.push("SPIKE@seam");
      if (notes.length) fails++;
      R.push([String(r.k), r.name, r.peak.toFixed(3), l.toFixed(1), (trim >= 0 ? "+" : "") + trim.toFixed(1), String(silent), String(r.voices), String(r.events), notes.join(" ") || "ok (seam clean)"]);
    });
    table(R);
    if (lv.length) console.log("  level tracks: median " + med.toFixed(1) + " dBFS RMS, spread " + spread.toFixed(1) + " dB");
  }
  if (PERF) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const p = await page.evaluate(async function (keys) {
      MUSIC.init(); await MUSIC.resume();
      /* what the home screen's idle frames do in the game (MUSIC.warm, a couple of ms a frame): every theme's drums,
         reverb and song made ahead */
      const w0 = performance.now(); MUSIC.warm(60000); const warmMs = performance.now() - w0;
      MUSIC.stats.worst = 0; MUSIC.stats.maxV = 0; MUSIC.stats.skipped = 0;
      const out = [{ name: "(warm-up, spread over idle home frames in the game)", start: warmMs }];
      for (const k of keys) {
        const T = k === "home" ? THEMES.home : THEMES.tracks[k], w0 = performance.now();
        MUSIC.play(T, k === "home" ? 0.8 : 0.6);
        const start = performance.now() - w0;
        await new Promise(function (r) { setTimeout(r, 12000); });
        out.push({ name: T.name, start: start });
      }
      const st = { worst: MUSIC.stats.worst, voices: MUSIC.stats.maxV, skipped: MUSIC.stats.skipped, state: MUSIC.ctx.state, played: MUSIC.stats.played };
      MUSIC.stop(.1); return { tracks: out, st: st };
    }, keys);
    console.log("\nperf (" + keys.length * 12 + " s live, 4x CPU throttling, crossfading track to track)");
    p.tracks.forEach(function (t, i) { console.log("  " + t.name + (i ? ": play() took " : ": ") + t.start.toFixed(1) + " ms" + (i ? " (its first notes)" : "")); });
    console.log("  slowest schedule() " + p.st.worst.toFixed(2) + " ms, most voices " + p.st.voices + ", events played " + p.st.played + ", late events skipped " + p.st.skipped + " (context " + p.st.state + ")");
    if (p.st.skipped) fails++;
  }
  await br.close();
}

(RENDER || PERF ? browser() : Promise.resolve()).then(function () {
  console.log("\nmusic-check: " + (fails ? "FAIL (" + fails + ")" : "ok"));
  process.exit(fails ? 1 : 0);
});
