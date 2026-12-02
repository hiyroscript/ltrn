/* ---- music.js ---- */
/* ============================================================================
   MUSIC — the soundtrack engine, ported from hiyroscript/shkr's (itself on
   hiyroscript/alva's notation and instruments, js/synth.js). The four themes
   are composed by hand in js/themes.js; this file plays them, live with Web
   Audio, each one looping for as long as it is wanted.

   makeSong() writes a theme's whole loop up front as a list of note events on
   an integer grid (a sixteenth is 12 of the 48 ticks a beat): its `loop` of
   sections, pass after pass (`passes`; each pass takes the next entry of a
   channel's list), section by section and bar by bar (SYNTH.renderBar), and
   the remix layer on top, written from each section's `energy`. schedule()
   then only plays the events that fall inside a short look-ahead window, at
   t0 + (cycle · loop length + beat) · spb, wraps round to the start of the
   loop seamlessly, and drops any event that is already late.

   Light's Translocation is turn-based: the music never drives the game, so
   each theme has its own tempo and nothing here reads a level or a clock of
   the game's. A theme plays on a player of its own (its own bus: reverb,
   delay, the kick's pump, the remix's low-pass and drop-out gate), so play()
   crossfades: the outgoing bus fades out while the new one fades in, and the
   old one is let go once silent.

   Sections: engine (master chain) → the remix → songs (makeSong, a theme's
   bus and notes) → scheduler and players → API → offline render.

   No audio files: every sample is computed (js/synth.js renders the drums,
   plucked strings, bells and reverbs into buffers).
   ========================================================================== */
const MUSIC = (function () {
  "use strict";
  const TPQ = 48;                  /* grid ticks per beat: 16ths (12), eighths (24) and triplets (16) are all whole numbers */
  const LOOK = 0.3, TICK = 25, LATE = 0.02, WARM = 3;
  function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  /* ---------------- engine ---------------- */
  /* cur: the player of the theme playing now; old: players fading out (each { S: its song, bus, t0, ei, cyc, end }) */
  let ctx = null, mix = null, volG = null, pz = null, cache = null, cur = null;
  let vol = 0.8, duckK = 1, timer = 0, offline = false, susT = 0;
  const old = [], act = [];
  const stats = { maxV: 0, skipped: 0, worst: 0, played: 0 };
  /* Chrome, Firefox and Safari delay a DynamicsCompressor's output by a 6 ms look-ahead; the master has two, so every
     event is sent that much early and lands on its beat */
  const PROC = 0.012, MIX = .42;

  function build(c) {
    ctx = c; cache = { bank: new SYNTH.SampleBank(c) };
    /* master: mix -> broad shelves -> glue compressor -> limiter -> safety curve -> volume -> pause fade -> out */
    mix = c.createGain(); mix.gain.value = MIX;
    const ls = c.createBiquadFilter(), hs = c.createBiquadFilter(), glue = c.createDynamicsCompressor(), lim = c.createDynamicsCompressor();
    ls.type = "lowshelf"; ls.frequency.value = 120; ls.gain.value = 1.5; hs.type = "highshelf"; hs.frequency.value = 8500; hs.gain.value = 1.5;
    glue.threshold.value = -18; glue.knee.value = 6; glue.ratio.value = 2.8; glue.attack.value = .01; glue.release.value = .15;
    lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .001; lim.release.value = .08;
    volG = c.createGain(); volG.gain.value = vol * duckK; pz = c.createGain(); pz.gain.value = 1;
    /* the limiter can overshoot a sharp transient by a little; a safety curve, straight up to 0.8 and easing into a
       ceiling of 0.97, makes sure nothing ever clips (it only touches those few peaks) */
    const cap = c.createWaveShaper(), cv = new Float32Array(4097);
    for (let i = 0; i < cv.length; i++) { const x = i / 2048 - 1, a = Math.abs(x); cv[i] = Math.sign(x) * (a <= .8 ? a : .8 + .17 * Math.tanh((a - .8) / .17)); }
    /* (no oversampling on any shaper here: 2x delays its path by 128 samples, which would pull that part off the
       grid; every shaper's input is already low-passed, so the curves add little to alias) */
    cap.curve = cv; cap.oversample = "none";
    mix.connect(ls); ls.connect(hs); hs.connect(glue); glue.connect(lim); lim.connect(cap); cap.connect(volG); volG.connect(pz); pz.connect(c.destination);
  }

  /* ---------------- the remix ----------------
     Production every theme gets on top of what it plays, written from its sections' energy (0 intro, 1 groove, 2
     build, 3 peak / drop, 4 climax / second drop; a breather or breakdown drops back), the way a remix builds and
     drops, in the theme's key, on its chords and through its bus (its reverb, delay and pump). The bar before a rise in
     energy into 3 or 4 is the build: it opens a low-pass on the whole theme from dull to bright while a snare roll
     speeds up from eighths to thirty-seconds under a noise sweep, and its last sixteenth drops out; the drop lands on a
     sub boom. Peak bars add a four-on-the-floor kick (on the beats the theme's own kick leaves free), open hats on the
     off-beats, a sine sub on the chord's root and off-beat chord stabs that pump with the kick; the climax adds claps
     on 2 and 4. A breather right before a drop sinks into a low-pass wash and climbs out of it with the roll. The roll,
     the sweep and the boom bypass the filter and the drop-out (post). The rules are shkr's, unchanged; a loop is read
     round, so the bar before its first is its last. */
  const LAYER = {
    "~kick": { drum: "kick", opts: { punch: 0.8 }, gain: 0.13, duck: 0.3, role: "remix" },
    "~hat": { drum: "hat", opts: { open: true }, gain: 0.27, pan: 0.22, role: "remix" },
    "~clap": { drum: "clap", gain: 0.22, pan: -0.05, reverb: 0.25, role: "remix" },
    "~sub": { synth: "bass", gain: 0.127, role: "remix", params: { wave: "sine", cutoff: 240, level: 0.34, decay: 0.3, sustain: 0.8, snap: 0.02 } },
    "~stab": { synth: "brass", gain: 0.62, pan: 0.05, pump: true, reverb: 0.2, delay: 0.12, role: "remix", params: { stab: true, level: 0.18, attack: 0.004, release: 0.06, bright: 0.75 } },
    "~roll": { drum: "snare", gain: 0.13, pan: 0.05, reverb: 0.2, post: true, role: "remix" },
    "~sweep": { synth: "riser", gain: 1.44, reverb: 0.3, post: true, role: "remix", params: { level: 0.1, top: 8000 } },
    "~boom": { drum: "boom", gain: 0.165, post: true, role: "remix" }
  };
  /* a theme with the layer's channels (the original stays as written) */
  const layered = new WeakMap();
  function withLayers(T) {
    let t = layered.get(T);
    if (!t) { t = Object.assign({}, T, { channels: Object.assign({}, T.channels, LAYER) }); layered.set(T, t); }
    return t;
  }
  const KICKS = { kick: 1, boom: 1, taiko: 1, doum: 1 };
  /* where the theme's own kick (or boom, taiko, doum) already plays in a bar's events: { step: 1 } */
  function kickSteps(T, events) {
    const out = {};
    for (const e of events) { const c = T.channels[e.channel]; if (c && KICKS[c.drum]) out[e.step] = 1; }
    return out;
  }
  const degSemis = function (scale, d) { const k = d - 1, o = Math.floor(k / 7), i = ((k % 7) + 7) % 7; return scale[i] + 12 * o; };
  /* chord tone n of a bar's harmony h ({ chord, scale, base }): 0 root, 1 third (a sus chord's 2 or 4), 2 fifth, 3 the
     octave and so on, with the root folded into the octave from `reg` (a MIDI note) */
  function toneOf(h, n, reg) {
    const c = h.chord, k = ((n % 3) + 3) % 3, o = Math.floor(n / 3);
    let step = [0, 2, 4][k];
    if (k === 1 && c.shape === "sus2") step = 1; else if (k === 1 && c.shape === "sus4") step = 3;
    let r = h.base + degSemis(h.scale, c.degree) + c.acc;
    while (r < reg) r += 12;
    while (r >= reg + 12) r -= 12;
    return r + degSemis(h.scale, c.degree + step) - degSemis(h.scale, c.degree) + 12 * o;
  }
  /* an event of the layer at sixteenth `s` of the song (a half for a thirty-second), swung like the theme */
  function at16(out, sw, c, s, m, n, v) {
    out.push({ y: "t", c: c, b: s / 4, o: s % 2 === 1 ? sw : 0, m: m, n: n, v: v });
  }
  /* the remix of bar b. r: { peak, climax, drop, build, wash } (the bar is in a peak / the climax, starts one, is the
     bar before one, sinks into a breather); kicks: the theme's kick steps in it */
  function remixBar(S, b, r, h, kicks, out) {
    const s0 = b * 16, sw = S.sw16, put = function (c, s, m, n, v) { at16(out, sw, c, s0 + s, m, n, v); };
    const fx = function (s, e) { e.y = "f"; e.b = (s0 + s) / 4; e.o = s % 2 === 1 ? sw : 0; out.push(e); };
    if (r.drop) { put("~boom", 0, null, 1, 1); fx(0, { k: "lp", f0: 20000, f1: 20000, n: 0 }); }
    if (r.peak) {
      for (const s of [0, 4, 8, 12]) if (!kicks[s]) put("~kick", s, null, 1, s ? 0.82 : 0.95);
      const chord = [toneOf(h, 0, 57), toneOf(h, 1, 57), toneOf(h, 2, 57)];
      for (const s of [2, 6, 10, 14]) { put("~hat", s, null, 1, s % 8 === 6 ? 0.62 : 0.52); out.push({ y: "t", c: "~stab", b: (s0 + s) / 4, o: 0, ms: chord, n: 1, v: s % 8 === 2 ? 0.72 : 0.6 }); }
      const root = toneOf(h, 0, 28);
      put("~sub", 0, root, 7, 0.9); put("~sub", 8, root, 7, 0.85);
      if (r.climax) { put("~clap", 4, null, 1, 0.8); put("~clap", 12, null, 1, 0.85); }
    }
    if (r.wash) fx(0, { k: "lp", f0: 20000, f1: 520, n: 0.5 });
    if (r.build) {
      const from = r.wash ? 8 : 0;
      fx(from, { k: "lp", f0: r.wash ? 520 : 1000, f1: 18000, n: (16 - from) / 4 });
      put("~sweep", from, toneOf(h, 0, 48), 16 - from, r.wash ? 0.75 : 0.85);
      const hits = [];
      if (!r.wash) hits.push(0, 2, 4, 6);
      hits.push(8, 9, 10, 11, 12, 12.5, 13, 13.5, 14, 14.5);
      hits.forEach(function (s, i) { put("~roll", s, null, 1, 0.3 + 0.7 * Math.pow((i + 1) / hits.length, 1.3)); });
      /* (swung, the last sixteenth starts late: its drop-out still ends on the downbeat) */
      fx(15, { k: "gap", lo: 0.06, n: 0.25 - sw / S.spb });
    }
  }
  /* the remix's shape of a loop, bar by bar, from its energy: a drop where the energy climbs to 3 or more, the build the
     bar before it, a wash where that bar is a breather (lower than the one before). Read round: bar 0 follows the last */
  function remixPlan(E) {
    const n = E.length, prev = function (b) { return E[(b - 1 + n) % n]; };
    const drop = function (b) { return E[b] >= 3 && E[b] > prev(b); };
    return E.map(function (e, b) {
      const build = drop((b + 1) % n);
      return { peak: e >= 3, climax: e >= 4, drop: drop(b), build: build, wash: build && e < prev(b) };
    });
  }

  /* ---------------- songs ----------------
     A theme's loop, written out as events: its `loop` of sections, `passes` times (each pass takes the next entry of a
     channel's list, and the next of `lift`, semitones the whole pass is moved by), bar by bar (a bar's notes from
     SYNTH.renderBar, on the integer grid), each section in its own `scale` if it names one, and the remix from each
     section's `energy` (a number, or a list taken a pass at a time). Written once per theme and kept. */
  const ROLEG = { lead: "l", answer: "a", harmony: "h", bass: "b", drums: "d", fx: "x", remix: "r" };
  const pick = function (v, p) { return Array.isArray(v) ? v[p % v.length] : v; };
  function makeSong(T) {
    const th = SYNTH.compileTheme(T), spb = 60 / T.bpm, st = spb / 4, swing = T.swing || 0, form = T.loop;
    if (!form || !form.length) throw new Error("[music] " + (T.name || "a theme") + " has no loop");
    const S = { T: T, name: T.name || "", theme: withLayers(T), bpm: T.bpm, spb: spb, sw16: swing * st, passes: T.passes || 1 };
    const R = rng(hash(S.name) ^ 0x51ED), ev = [], harm = [], kicks = [], E = [], marks = [];
    let bar = 0;
    for (let p = 0; p < S.passes; p++) for (const name of form) {
      const sec = th.sections[name], raw = T.sections[name];
      if (!sec) throw new Error("[music] " + S.name + " plays an unknown section " + name);
      const scale = SYNTH.SCALES[raw.scale || T.scale];
      if (!scale) throw new Error("[music] " + S.name + ": unknown scale " + (raw.scale || T.scale));
      const lift = pick(T.lift || 0, p) || 0, en = pick(raw.energy || 0, p) || 0;
      const ver = { scale: scale, transpose: lift, swing: swing, overtime: null };
      marks.push({ bar: bar, name: name, pass: p, energy: en, bars: sec.bars });
      for (let b = 0; b < sec.bars; b++, bar++) {
        const bev = SYNTH.renderBar(th, ver, sec, b, p, 0);
        harm[bar] = { chord: sec.chords[b % sec.chords.length], scale: scale, base: T.tonic + lift + sec.transpose };
        kicks[bar] = kickSteps(T, bev); E[bar] = en;
        for (const e of bev) {
          /* a little life: never two notes exactly alike */
          ev.push({ y: "t", c: e.channel, b: (bar * 16 + e.step) / 4, o: e.step % 2 ? swing * st : 0, m: e.midi, ms: e.midis, n: e.len, v: Math.min(1, e.vel * (0.95 + R() * 0.1)), cents: e.cents });
        }
      }
    }
    S.bars = bar; S.cycle = bar * 4; S.seconds = S.cycle * spb; S.energy = E; S.marks = marks;
    /* a section's own filter sweep (`filter: [from, to]`, Hz, across the section on the remix's low-pass: an intro
       opening up, a breakdown heard through the wall), and wide open again after it if it ends below */
    marks.forEach(function (mk, i) {
      const f = T.sections[mk.name].filter;
      if (!f) return;
      ev.push({ y: "f", k: "lp", f0: f[0], f1: f[1], n: mk.bars * 4, b: mk.bar * 4, o: 0 });
      if (f[1] < 20000) ev.push({ y: "f", k: "lp", f0: 20000, f1: 20000, n: 0, b: marks[(i + 1) % marks.length].bar * 4, o: 0 });
    });
    const plan = remixPlan(E);
    for (let b = 0; b < bar; b++) remixBar(S, b, plan[b], harm[b], kicks[b], ev);
    ev.forEach(function (e) { e.t = e.b + e.o / spb; });
    ev.sort(function (a, b) { return a.t - b.t; });
    S.ev = ev; S.plan = plan;
    return S;
  }
  const songs = new WeakMap();
  function songOf(T) { let S = songs.get(T); if (!S) { S = makeSong(T); songs.set(T, S); } return S; }
  /* a theme's bus: its channels (made on first use), the kick's pump, its own reverb and ping-pong delay */
  function newThemeBus(S) {
    const c = ctx, T = S.theme, b = { out: c.createGain(), lv: c.createGain(), mix: c.createGain(), pump: c.createGain(), strips: {}, last: {} };
    b.lv.gain.value = (T.level || 1) * Math.pow(10, (T.trim || 0) / 20);
    const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 30; hp.Q.value = .6;
    /* the remix's low-pass and drop-out gate on the whole theme (its reverb and delay included); post goes past them */
    b.lp = c.createBiquadFilter(); b.lp.type = "lowpass"; b.lp.frequency.value = 20000; b.lp.Q.value = 2;
    b.gate = c.createGain(); b.post = c.createGain();
    b.pump.connect(b.mix); b.mix.connect(b.lp); b.lp.connect(b.gate); b.gate.connect(b.lv); b.post.connect(b.lv); b.lv.connect(hp); hp.connect(b.out); b.out.connect(mix);
    const rv = c.createConvolver(), rvOut = c.createGain(), RV = T.reverb || {};
    rv.buffer = cache.bank.reverb(RV.seconds || 2.4, RV.damp === undefined ? .5 : RV.damp); rvOut.gain.value = RV.level === undefined ? 1 : RV.level;
    b.rv = c.createGain(); b.rv.connect(rv); rv.connect(rvOut); rvOut.connect(b.lp);
    const DL = T.delay || {}, dIn = c.createGain(), L = c.createDelay(2), Rt = c.createDelay(2), fb = c.createGain(), damp = c.createBiquadFilter(), mg = c.createChannelMerger(2), dOut = c.createGain();
    L.delayTime.value = Rt.delayTime.value = Math.min(1.9, (DL.beats || .75) * S.spb); fb.gain.value = DL.feedback === undefined ? .3 : DL.feedback;
    damp.type = "lowpass"; damp.frequency.value = 3200; dOut.gain.value = DL.level === undefined ? .8 : DL.level;
    dIn.connect(L); L.connect(mg, 0, 0); L.connect(Rt); Rt.connect(mg, 0, 1); Rt.connect(fb); fb.connect(damp); damp.connect(L); mg.connect(dOut); dOut.connect(b.lp);
    b.dl = dIn;
    return b;
  }
  function themeStrip(P, name, spec) {
    const bus = P.bus;
    let s = bus.strips[name];
    if (s) return s;
    const c = ctx, pn = c.createStereoPanner(); s = c.createGain();
    s.gain.value = spec.gain === undefined ? 1 : spec.gain; pn.pan.value = spec.pan || 0;
    s.connect(pn); pn.connect(spec.post ? bus.post : spec.pump ? bus.pump : bus.mix);
    if (spec.reverb) { const g = c.createGain(); g.gain.value = spec.reverb; pn.connect(g); g.connect(bus.rv); }
    if (spec.delay) { const g = c.createGain(); g.gain.value = spec.delay; pn.connect(g); g.connect(bus.dl); }
    return (bus.strips[name] = s);
  }
  /* one note of a theme, on its channel's instrument (SYNTH.playNote); the kick's channel pumps what `pump`s */
  function themeNote(P, e, t) {
    const S = P.S, bus = P.bus, spec = S.theme.channels[e.c];
    if (!spec) return;
    const note = { midi: e.m, midis: e.ms, freq: e.m === undefined || e.m === null ? undefined : SYNTH.midiToFreq(e.m), dur: e.n * S.spb / 4 * (spec.legato || 0.92), vel: e.v };
    if (e.ms) note.freqs = e.ms.map(SYNTH.midiToFreq);
    if (spec.glide && e.m !== undefined) { const prev = bus.last[e.c]; if (prev !== undefined && prev !== e.m) note.from = SYNTH.midiToFreq(prev); bus.last[e.c] = e.m; }
    const sp = e.cents === undefined ? spec : Object.assign({}, spec, { params: Object.assign({}, spec.params, { cents: e.cents }) });
    const end = SYNTH.playNote(ctx, themeStrip(P, e.c, spec), cache.bank, sp, t, note);
    if (spec.duck) { const g = bus.pump.gain; g.setTargetAtTime(1 - spec.duck, t, .004); g.setTargetAtTime(1, t + .03, S.spb * .16); }
    for (let i = act.length - 1; i >= 0; i--) if (act[i] <= t) act.splice(i, 1);
    act.push(end); if (act.length > stats.maxV) stats.maxV = act.length;
  }

  /* ---------------- scheduler and players ----------------
     A player's events sit at t0 + (cycle · loop length + b) · spb + their groove offset; b comes from an integer grid
     tick, so nothing accumulates, and the next cycle's first events are scheduled with the same look-ahead as any
     other, so the loop's seam is seamless. Events more than LATE behind the audio clock (a hiccup, a hidden tab) are
     skipped, never bunched up at the current time. What time a call has left (up to 3 ms) renders the tones of the
     playing theme's next WARM seconds, one at a time, so a new section's notes are ready before it starts. A fading
     player is scheduled up to the end of its fade, then let go. */
  function schedule() {
    if (!ctx) return;
    const w0 = offline ? 0 : performance.now(), now = ctx.currentTime;
    for (let i = old.length - 1; i >= 0; i--) if (now >= old[i].end) { dispose(old[i]); old.splice(i, 1); }
    if (cur) run(cur, w0, now);
    for (const P of old) run(P, w0, now);
    if (!offline) {
      if (cur) warmUntil(cur, w0, 3, WARM);
      stats.worst = Math.max(stats.worst, performance.now() - w0);
      if (!cur && !old.length && timer) { clearInterval(timer); timer = 0; }
    }
  }
  function run(P, w0, now) {
    const S = P.S, E = S.ev, spb = S.spb, until = Math.min(now + LOOK, P.end);
    if (!E.length) return;
    for (;;) {
      if (P.ei >= E.length) { P.ei = 0; P.cyc++; }
      const e = E[P.ei], t = P.t0 + (P.cyc * S.cycle + e.t) * spb - PROC;
      if (t >= until) break;
      /* a busy downbeat (a new chord on every part) is spread over a few calls: stop after ~4 ms of work while the
         next event is still well ahead, so no single call costs a frame */
      if (t > now + .08 && performance.now() - w0 > 4) break;
      P.ei++;
      if (P.mute && muted(P, e)) continue;
      /* a late note is dropped; a late filter move still happens, from where it would be by now */
      if (t < now - LATE) { if (e.y === "f") fxAt(P, e, t, now); else stats.skipped++; continue; }
      playEv(P, e, Math.max(t, now));
    }
  }
  /* render the tones of P's notes in the next `ahead` seconds, one at a time, while less than `cap` ms have passed
     since w0 (a tone can take several milliseconds, and one is never split; a chord's tones are taken one a turn, P.wn
     the next of them, so a four-note chord never lands in one call) */
  function warmUntil(P, w0, cap, ahead) {
    const S = P.S, E = S.ev, spb = S.spb, now = ctx.currentTime;
    if (!E.length) return;
    if (P.wcyc < P.cyc || (P.wcyc === P.cyc && P.wi < P.ei)) { P.wcyc = P.cyc; P.wi = P.ei; P.wn = 0; }
    while (performance.now() - w0 < cap) {
      if (P.wi >= E.length) { P.wi = 0; P.wcyc++; P.wn = 0; }
      const e = E[P.wi], sp = S.theme.channels[e.c];
      if (P.t0 + (P.wcyc * S.cycle + e.t) * spb > now + ahead) break;
      if (sp && sp.tone) {
        const ns = e.ms || [e.m];
        if ((P.wn || 0) < ns.length) { cache.bank.tone(sp.tone, ns[P.wn || 0]); P.wn = (P.wn || 0) + 1; if (P.wn < ns.length) continue; }
      } else if (sp && sp.drum) cache.bank.drum(sp.drum, sp.opts || {});
      P.wi++; P.wn = 0;
    }
  }
  function playEv(P, e, t) { stats.played++; if (e.y === "f") fxAt(P, e, t); else themeNote(P, e, t); }
  /* a role the player leaves out (play's opt.mute): a note's channel's, and remix for the bus's own filter moves */
  function muted(P, e) { return !!P.mute[e.y === "f" ? "remix" : (P.S.theme.channels[e.c] || {}).role]; }
  /* the bus's own automation (the remix's low-pass and drop-out). `at` is when the event is due; given `now` (a late
     event), it is applied from then on, where it would be by that time */
  function fxAt(P, e, at, now) {
    const bus = P.bus;
    if (now === undefined) now = at;
    const end = at + (e.n || 0) * P.S.spb;
    if (e.k === "lp") {
      const p = bus.lp.frequency;
      /* (a hair after `now`: the ramp this one takes over from ends exactly at `now`, and cancelling it would drop the
         filter back to where that ramp began for the rest of it) */
      p.cancelScheduledValues(now + 0.001);
      if (now >= end) { p.setValueAtTime(e.f1, now); return; }
      p.setValueAtTime(e.f0 * Math.pow(e.f1 / e.f0, Math.max(0, now - at) / (end - at)), now);
      p.exponentialRampToValueAtTime(e.f1, end);
    } else if (e.k === "gap") {
      const g = bus.gate.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(1, now);
      /* too late to be heard (less than its two ramps left): the gate stays open, never shut by ramps out of order */
      if (end - now < 0.016) return;
      g.linearRampToValueAtTime(e.lo, now + 0.008);
      g.setValueAtTime(e.lo, end - 0.006);
      g.linearRampToValueAtTime(1, end);
    }
  }
  /* the tone keys a song needs (kept with it) */
  function toneKeys(S) {
    if (S.tones) return S.tones;
    const keys = {};
    for (const e of S.ev) { const sp = S.theme.channels[e.c]; if (sp && sp.tone) for (const n of e.ms || [e.m]) keys["tone:" + sp.tone + ":" + Math.round(n)] = 1; }
    return (S.tones = keys);
  }
  /* a theme's drums, its reverb, the noise and the tones of its first bar, made before it starts so the first notes
     never stall on them (the rest warm a tone at a time, a few seconds ahead); tones no playing theme needs let go (a
     theme's tones can take tens of megabytes) */
  function prepare(S) {
    const T = S.theme, bank = cache.bank, RV = T.reverb || {};
    bank.reverb(RV.seconds || 2.4, RV.damp === undefined ? .5 : RV.damp); bank.noise();
    for (const e of S.ev) {
      const sp = T.channels[e.c]; if (!sp) continue;
      const soon = e.b < 4;
      /* the theme's drums all now; the remix's (channels "~...") only for the first bar, the rest warm ahead */
      if (sp.drum) { if (soon || e.c[0] !== "~") bank.drum(sp.drum, sp.opts || {}); }
      else if (sp.tone && soon) for (const n of e.ms || [e.m]) bank.tone(sp.tone, n);
    }
    const keep = Object.assign({}, toneKeys(S));
    for (const P of old.concat(cur ? [cur] : [])) Object.assign(keep, toneKeys(P.S));
    for (const k of Array.from(bank.cache.keys())) if (k.indexOf("tone:") === 0 && !keep[k]) bank.cache.delete(k);
  }
  /* an equal-power fade of `param` from `from` to `to` over `dur` from `at` (so a crossfade never dips) */
  function fade(param, from, to, at, dur) {
    const n = 33, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * Math.PI / 2; c[i] = to > from ? from + (to - from) * Math.sin(x) : to + (from - to) * Math.cos(x); }
    try { param.setValueCurveAtTime(c, at, dur); } catch (e) { param.linearRampToValueAtTime(to, at + dur); }
  }
  function newPlayer(S, f, opt) {
    /* the bus first (setting up its reverb takes a moment), then the clock, so the first notes are never late */
    const bus = newThemeBus(S), now = ctx.currentTime, P = { S: S, T: S.T, bus: bus, t0: now + 0.1, ei: 0, cyc: 0, wi: 0, wcyc: 0, end: Infinity, at: now,
      mute: opt && opt.mute || null };
    /* from a beat part-way in: the clock set back by it and the events before it passed over, their filter moves
       applied so the filter is where it would be by then */
    const at = opt && opt.at > 0 ? opt.at : 0;
    if (at) {
      P.t0 -= at * S.spb; P.cyc = Math.floor(at / S.cycle);
      const b = at - P.cyc * S.cycle;
      while (P.ei < S.ev.length && S.ev[P.ei].t < b) {
        const e = S.ev[P.ei++];
        if (e.y === "f" && !(P.mute && muted(P, e))) fxAt(P, e, P.t0 + (P.cyc * S.cycle + e.t) * S.spb, now + 0.1);
      }
      P.wi = P.ei; P.wcyc = P.cyc;
    }
    const g = P.bus.out.gain;
    g.setValueAtTime(0, now); fade(g, 0, 1, now + 0.003, Math.max(0.05, f));
    return P;
  }
  function fadeOut(P, f) {
    const now = ctx.currentTime, g = P.bus.out.gain, d = Math.max(0.03, f), v = g.value;
    try { if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now); else g.cancelScheduledValues(now); } catch (e) { g.cancelScheduledValues(now); }
    g.setValueAtTime(v, now); fade(g, v, 0, now + 0.003, d);
    P.end = Math.min(P.end, now + d + 0.05);
  }
  function dispose(P) { try { P.bus.out.disconnect(); } catch (e) {} }

  /* ---------------- API ---------------- */
  /* crossfade from whatever plays to theme T over `f` seconds (default 0.8), looping it from its start; nothing if T is
     already playing. opt, to hear a theme in parts: at, the beat of its loop to start from (counted from its first
     pass); mute, the roles to leave out ({ bass: true }; remix: the remix layer and the sections' filter sweeps). With
     opt, T starts again even if it is playing. False without an audio context (no gesture yet, or no Web Audio) */
  function play(T, f, opt) {
    if (!ctx || !T) return false;
    if (cur && cur.T === T && !opt) return true;
    f = f === undefined ? 0.8 : Math.max(0, f);
    if (cur) { fadeOut(cur, f); old.push(cur); cur = null; }
    const S = songOf(T);
    prepare(S);
    cur = newPlayer(S, f, opt);
    if (!timer && !offline) timer = setInterval(schedule, TICK);
    schedule();
    return true;
  }
  function stop(f) {
    if (!ctx || !cur) return;
    fadeOut(cur, f === undefined ? 0.08 : f); old.push(cur); cur = null;
  }
  /* pause and resume fade the output over a few milliseconds around the context's suspend, so neither clicks */
  function suspend() {
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime; clearTimeout(susT);
    pz.gain.cancelScheduledValues(now); pz.gain.setValueAtTime(pz.gain.value, now); pz.gain.linearRampToValueAtTime(0, now + .012);
    return new Promise(function (res) { susT = setTimeout(function () { susT = 0; if (ctx.state === "running") ctx.suspend().then(res, res); else res(); }, 22); });
  }
  function resume() {
    if (!ctx) return;
    if (susT) { clearTimeout(susT); susT = 0; }
    const up = function () { const now = ctx.currentTime; pz.gain.cancelScheduledValues(now); pz.gain.setValueAtTime(pz.gain.value, now); pz.gain.linearRampToValueAtTime(1, now + .015); };
    if (ctx.state !== "running") return ctx.resume().then(up, function () {});
    up();
  }
  function init() {
    if (ctx) return true;
    if (typeof window === "undefined") return false;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { build(new AC({ latencyHint: "interactive" })); } catch (e) { try { build(new AC()); } catch (e2) { return false; } }
    return true;
  }
  /* the drums and reverbs of every theme, and the songs themselves, made ahead with what idle frames leave (one at a
     time, a drum is never split), so a level's start renders only its first tones */
  let warmQ = null;
  function warm(ms) {
    if (!ctx || !cache || offline) return;
    if (!warmQ) {
      warmQ = [];
      const all = typeof THEMES === "undefined" ? [] : [THEMES.home].concat(THEMES.tracks || []);
      for (const k in LAYER) if (LAYER[k].drum) warmQ.push(LAYER[k]);
      all.forEach(function (T) {
        if (!T) return;
        warmQ.push({ song: T }, { rv: T.reverb || {} });
        for (const k in T.channels) if (T.channels[k].drum) warmQ.push(T.channels[k]);
      });
    }
    const w0 = performance.now();
    while (warmQ.length && performance.now() - w0 < ms) {
      const j = warmQ.shift();
      if (j.song) songOf(j.song);
      else if (j.rv) cache.bank.reverb(j.rv.seconds || 2.4, j.rv.damp === undefined ? .5 : j.rv.damp);
      else cache.bank.drum(j.drum, j.opts || {});
    }
  }
  /* where the playing theme is: its name, beat in the loop, pass and section (for tests and the console) */
  function info() {
    if (!ctx || !cur) return null;
    const S = cur.S, beat = (ctx.currentTime - cur.t0) / S.spb, inLoop = ((beat % S.cycle) + S.cycle) % S.cycle, bar = Math.floor(inLoop / 4);
    let mk = S.marks[0];
    for (const m of S.marks) if (m.bar <= bar) mk = m; else break;
    return { name: S.name, beat: beat, bar: bar, pass: mk.pass, section: mk.name, energy: mk.energy, loops: Math.floor(beat / S.cycle), fading: old.length, at: cur.at };
  }

  /* ---------------- offline render ----------------
     Used by tools/music-check.js (in a browser) to check every track is unclipped and level-matched: `seconds` of theme
     T at full volume from its start (or from `opt.at` seconds into its loop), with the most voices at once and the
     events played. opt.only: a stem, just these groups (l lead, a answers, h harmony, b bass, d drums, x effects, r the
     remix); opt.keep: also return the AudioBuffer. */
  /* the engine's state, to switch between the live context and an offline render (whose notes are scheduled a second
     at a time from the render's own suspends, like the live look-ahead: a graph holding every note of a five-minute
     loop at once would cost Chromium far more per sample than the music does live) */
  function engine() { return [ctx, mix, volG, pz, cache, cur, old.slice(), act.slice(), vol, duckK, offline]; }
  function setEngine(s) {
    ctx = s[0]; mix = s[1]; volG = s[2]; pz = s[3]; cache = s[4]; cur = s[5];
    old.length = 0; s[6].forEach(function (x) { old.push(x); }); act.length = 0; s[7].forEach(function (x) { act.push(x); });
    vol = s[8]; duckK = s[9]; offline = s[10];
  }
  function renderStats(T, seconds, opt) {
    opt = opt || {};
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const sr = opt.sr || 22050, oc = new OC(2, Math.ceil(sr * seconds), sr), live = engine();
    setEngine([null, null, null, null, null, null, [], [], 1, 1, true]); build(oc);
    const S = songOf(T), P = { S: S, T: T, bus: newThemeBus(S), t0: 0.05, ei: 0, cyc: 0, end: Infinity };
    P.bus.out.gain.value = 1;
    stats.maxV = 0; stats.skipped = 0; stats.played = 0;
    const shift = opt.at || 0, span = seconds - .3, E = S.ev, only = opt.only, CH = 1;
    const grp = function (e) { return ROLEG[(S.theme.channels[e.c] || {}).role] || "x"; };
    let n = 0, off = null;
    /* every event before `lim` (seconds into the render) not played yet */
    const upTo = function (lim) {
      for (;;) {
        if (P.ei >= E.length) { P.ei = 0; P.cyc++; }
        const e = E[P.ei], t = P.t0 + (P.cyc * S.cycle + e.t) * S.spb - PROC - shift;
        if (t >= Math.min(lim, span)) break;
        P.ei++;
        if (t < 0) { if (e.y === "f") fxAt(P, e, t, 0); continue; }
        if (only && e.y !== "f" && only.indexOf(grp(e)) < 0) continue;
        playEv(P, e, t); n++;
      }
    };
    upTo(CH + LOOK);
    for (let s = CH; s < span; s += CH) {
      oc.suspend(s).then(function () {
        const back = engine(); setEngine(off); upTo(s + CH + LOOK); off = engine(); setEngine(back);
        oc.resume();
      });
    }
    off = engine(); setEngine(live);
    /* peak and RMS of the whole render, plus the RMS of each second */
    return oc.startRendering().then(function (buf) {
      const st = { voices: stats.maxV, events: n };
      const d0 = buf.getChannelData(0), d1 = buf.getChannelData(1); let pk = 0, pi = 0, sum = 0; const secs = [];
      for (let i = 0; i < d0.length; i++) { const v = Math.max(Math.abs(d0[i]), Math.abs(d1[i])); if (v > pk) { pk = v; pi = i; } const q = (d0[i] * d0[i] + d1[i] * d1[i]) / 2; sum += q; const k = Math.floor(i / sr); secs[k] = (secs[k] || 0) + q; }
      return { peak: +pk.toFixed(4), peakAt: +(pi / sr).toFixed(3), rms: +Math.sqrt(sum / d0.length).toFixed(5), secs: secs.map(function (x) { return +Math.sqrt(x / sr).toFixed(5); }),
        voices: st.voices, events: st.events, cycle: S.seconds, buffer: opt.keep ? buf : undefined };
    });
  }

  return {
    init: init, play: play, stop: stop, suspend: suspend, resume: resume, schedule: schedule, warm: warm, renderStats: renderStats, makeSong: makeSong, info: info,
    setVol: function (v) { vol = v; if (volG) volG.gain.setTargetAtTime(v * duckK, ctx.currentTime, .03); },
    /* the cleared card: the music a little under it (-6 dB), and back */
    duck: function (on) { duckK = on ? 0.5 : 1; if (volG) volG.gain.setTargetAtTime(vol * duckK, ctx.currentTime, .15); },
    get ctx() { return ctx; }, get current() { return cur ? cur.T : null; }, get stats() { return stats; },
    /* for tools/music-check.js only */
    _t: { TPQ: TPQ, PROC: PROC, songOf: songOf, remixPlan: remixPlan, LAYER: LAYER }
  };
})();
