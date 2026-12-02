/* ---- themes.js ---- */
/* ============================================================================
   THEMES — the composed music, written by hand in the notation of
   js/synth.js (hiyroscript/alva's, by way of hiyroscript/shkr): melodies in
   scale degrees, chord-relative lines, a chord a bar, drum rhythms a
   character a sixteenth.

   THEMES.home plays on the home screen and its panels; THEMES.tracks are the
   three level tracks, one picked at random each time a level starts. All four
   are about a top secret mission (a heist: spy films, safecracking, laser
   grids, a crew on a clock, the getaway), written as remixes of a spy score:
   the score's own language (a driving ostinato, the spy line, brass, surf
   guitar, bongos, a military snare, sonar pings, code, alarms) under club
   production (filter sweeps, gated pads, stutters, risers, drops). The home
   track introduces one hook, the mission motif (a chromatic creep on the fifth
   answered by a leap to the octave that falls back through the major seventh),
   and each level track remixes it in its own style. Every cadence of the hook
   lands on the spy chord (the minor-major seventh: degree 1 with the 7 shape in
   harmonicMinor), so the four sound like one family.

   A theme: `name`, `bpm` (free: the game is turn-based), `tonic` (the MIDI note
   of degree 1), `scale`, `swing`, `reverb`, `delay`, `level`, its `channels`
   (an instrument with its gain, pan, octave, sends and `role`: lead, answer,
   harmony, bass, drums or fx), its `parts` and its sections. They are written
   with build() below: a `song` list of sections [name, bars, chords, play,
   options], which becomes `loop` (played round and round) and the sections.
   `passes`: how many times the loop goes round before it repeats exactly; each
   pass takes the next entry of a channel's list. `lift`: semitones a pass is
   moved by. A section's options: `energy` (0 intro, 1 groove, 2 build, 3 peak /
   drop, 4 climax / second drop; js/music.js builds the remix from it), `scale`
   (its own mode), `transpose`, `filter` ([from, to] Hz: a sweep across the
   section), `crash`, `fill`, `riser`.
   ========================================================================== */
const THEMES = (function () {
  "use strict";

  /* ---------------- helpers (shkr's) ----------------
     fit(n, lines, last): a melody's bars taken in turn to fill n bars, its last bar(s) replaced by `last` (a cadence),
     so a section of any length ends on a phrase ending; prog(n, chords, last): the same for its chords. build(t) turns
     a theme written as `song`, a list of sections [name, bars, chords, play, options] (or the name of a section already
     written, played again), into the usual form: a play entry mel(lines, last, { vel, octave, shift, repeat }) becomes a
     part of its own, fitted to its section; the sections in order are the theme's `loop`. */
  function bars(s) { return s.split("|").map(function (x) { return x.trim(); }).filter(Boolean); }
  function fit(n, lines, last) {
    const pool = [].concat.apply([], lines.map(bars)), out = [];
    for (let i = 0; i < n; i++) out.push(pool[i % pool.length]);
    if (last) { const l = bars(last); for (let i = 0; i < l.length && i < n; i++) out[n - l.length + i] = l[i]; }
    return out.join(" | ");
  }
  function prog(n, chords, last) {
    const p = chords.split(/\s+/), out = [];
    for (let i = 0; i < n; i++) out.push(p[i % p.length]);
    if (last) { const l = last.split(/\s+/); for (let i = 0; i < l.length && i < n; i++) out[n - l.length + i] = l[i]; }
    return out.join(" ");
  }
  function mel(lines, last, opt) { return Object.assign({ fit: [].concat(lines), last: last }, opt || {}); }
  function build(t) {
    const th = Object.assign({}, t, { parts: Object.assign({}, t.parts), sections: {} }), loop = [];
    t.song.forEach(function (s) {
      if (typeof s === "string") { loop.push(s); return; }
      const name = s[0], n = s[1], o = s[4] || {}, play = {};
      Object.keys(s[3]).forEach(function (ch) {
        const one = function (e, k) {
          if (!e || !e.fit) return e;
          const key = name + "_" + ch + (k ? "_" + k : "");
          th.parts[key] = { melody: fit(n, e.fit, e.last) };
          const out = { part: key };
          ["vel", "octave", "shift", "repeat"].forEach(function (f) { if (e[f] !== undefined) out[f] = e[f]; });
          return out;
        };
        const v = s[3][ch];
        play[ch] = Array.isArray(v) ? v.map(one) : one(v, 0);
      });
      th.sections[name] = { bars: n, chords: prog(n, s[2], o.end), play: play, crash: !!o.crash, fill: o.fill || null, riser: o.riser || 0,
        energy: o.energy || 0, scale: o.scale, transpose: o.transpose || 0, filter: o.filter };
      loop.push(name);
    });
    th.loop = loop; delete th.song;
    return th;
  }
  const CRASH = { drum: "crash", gain: 0.1, pan: 0.2, reverb: 0.3, role: "drums" };
  const RISER = { synth: "riser", octave: -1, gain: 0.45, reverb: 0.3, role: "fx", params: { level: 0.1, top: 4000 } };

  /* ---------------- the mission motif ----------------
     Eight bars. The creep (the fifth, a semitone up, a semitone more, back: semitones 7 8 9 8) and the leap (the
     octave, the major seventh, the fifth); the creep again climbing back to the fifth, a sigh down onto it (open); then
     the creep, the leap a third higher, a run down the harmonic minor, and home: the ninth, the seventh below, the
     tonic, on the spy chord. Written for harmonicMinor; the dorian spelling (6b, 7#) sounds the same notes, and read in
     ionian the same degrees turn it major. SPY is its progression: i(maj7) i(maj7) VImaj7 V7 | i(maj7) iv7 V7 i(maj7). */
  const H = {
    creep: ">5:2 6:2 6#:2 6:2 >5:4 .:4", leap: ">8:6 7:2 >5:4 .:4", climb: ">5:2 6:2 6#:2 6:2 5:2 3:2 4:2 5:2", sigh: ">6:4 5:2 4:2 >5:8",
    leap2: ">10:6 9:2 >8:4 .:4", run: ">8:2 7:2 6:2 5:2 4:2 3:2 2:2 3:2", home: ">2:4 7,:4 >1:8"
  };
  const D = { creep: ">5:2 6b:2 6:2 6b:2 >5:4 .:4", leap: ">8:6 7#:2 >5:4 .:4", climb: ">5:2 6b:2 6:2 6b:2 5:2 3:2 4:2 5:2", sigh: ">6b:4 5:2 4:2 >5:8", leap2: ">10:6 9:2 >8:4 .:4" };
  const MOTIF_A = [H.creep, H.leap, H.climb, H.sigh].join(" | ");
  const MOTIF_B = [H.creep, H.leap2, H.run, H.home].join(" | ");
  const MOTIF = MOTIF_A + " | " + MOTIF_B;
  const SPY = "17 17 67 57 17 47 57 17";
  /* the motif at half speed (eight bars of its first four), for the breakdowns; its chords */
  const HALF = ">5:4 6:4 6#:4 6:4 | >5:8 .:8 | >8:12 7:4 | >5:8 .:8 | >5:4 6:4 6#:4 6:4 | >5:4 3:4 4:4 5:4 | >6:8 5:4 4:4 | >5:16";
  const HALF_PROG = "17 17 17 17 67 67 57 57";

  /* ---------------- the mission's other signals ----------------
     OST: the mission ostinato, sixteenths grouped 3-3-3-3-2-2 (a 4/4 bar that feels like an odd meter: the clock is
     running), on the tonic, its last group dipping to the flat second (written 2b for the scales whose second is a
     whole step; OSTP for phrygian, whose second is already flat). The parts ostL / ostL2 are the same rhythm following
     the chords, and PUSH its accents, for the drums. LINE: the spy line, the tonic sliding down inside the minor chord
     (1, maj7, b7, 6), a spelling per scale. PING a sonar ping, HEART a heartbeat, MORSE a burst of code, ZAPS laser-grid
     zaps (on a gliding synth: each note slides from the one before), STUTTER the hook's first note chopped into
     sixteenths into a drop (its last sixteenth is the remix's drop-out). */
  const OST = ">1:3 1:3 >1:3 1:3 >2b:2 1:2";
  const OST2 = ">1:3 1:3 >1:3 1:3 >3:2 2b:2";
  const OSTP = ">1:3 1:3 >1:3 1:3 >2:2 1:2";
  const PUSH = "X..x..X..x..X.x.", PULL = ".o..o..o..o..o.o";
  const LINE = { harmonicMinor: ">8:8 7:8 | >7b:8 6#:8", dorian: ">8:8 7#:8 | >7:8 6:8", aeolian: ">8:8 7#:8 | >7:8 6#:8" };
  const PING = ">8:16 | .:16";
  const HEART = ">1:1 .:2 1:1 .:12";
  const MORSE = ">5:1 .:1 5:1 .:1 5:3 .:1 5:1 .:3 5:3 .:1 | .:16";
  const ZAPS = ".:16 | .:16 | .:16 | .:8 >8:1 1:1 .:2 8:1 1:1 .:2";
  const STUTTER = ">5:1 5:1 5:1 5:1 5:1 5:1 5:1 5:1 >5:1 5:1 5:1 5:1 >5:1 5:1 5:1 .:1";
  const INTO_DROP = ".:16 | .:16 | .:16 | " + STUTTER;
  /* the drum patterns every level track shares: bongos on the ostinato's accents, a military snare for the builds */
  const BONGO = { bongoHi: PUSH, bongoLo: PULL };
  const MARCH = "x.oox.oox.oox.ox";
  const bongos = function (o) { return Object.assign({}, o, BONGO); };

  /* ---------------- 0 · Safehouse: the briefing, in D dorian ----------------
     A downtempo spy remix at 96 bpm with a light swing and a long warm room: the briefing, late, in a locked room. A
     heartbeat and a sonar ping open it while the strings sing the spy line (D, C#, C, B inside D minor); a low Rhodes
     vamps the creep. The Rhodes states the motif in D harmonic minor on its own progression, a surf guitar twangs
     low in its gaps (the vibraphone in the second pass), morse code blips in the distance; the bridge is a cool
     dorian vamp (G7, Dm7) under the vibraphone, and every phrase lands on the tag: the run down over A7, home on
     Dm(maj7), the spy chord. Upright bass, a dusty trip-hop kit (kick, snare, rim, hats, shaker), muted brass stabs on
     the off-beats. Four passes: the first sparse (strings, heartbeat, the Rhodes over a few brushes), the second the
     full band, the third the motif on the vibraphone over a half-time feel (the Rhodes takes the bridge), the fourth
     back home with the guitar tremolo-picking the creep. Energy never above 1: no drops. 18 bars a pass, 3:00 a loop. */
  const BRIDGE = ">6:4 5:2 4:2 >3:6 4:2 | >5:8 .:4 3:2 4:2 | >6:4 8:2 6:2 >5:6 4:2 | >3:16 | >3:4 5:2 7:2 >9:6 8:2 | >8:4 7:4 >5:8";
  const TWANG = ".:12 >1:4 | .:12 >5,:4 | .:16 | .:8 >5,:8 | .:12 >1:4 | .:12 >4,:4 | .:16 | .:8 >1:8";
  const ANS_A = ".:12 >8:2 10:2 | .:12 >9:2 8:2 | .:16 | .:8 >9:4 7:4 | .:12 >8:2 10:2 | .:12 >12:4 | .:16 | .:8 >5:8";
  const home = build({
    name: "Safehouse", bpm: 96, tonic: 62, scale: "dorian", swing: 0.08, level: 0.8, passes: 4,
    reverb: { seconds: 3.2, damp: 0.55, level: 0.95 }, delay: { beats: 0.75, feedback: 0.35, level: 0.55 },
    channels: {
      rhodes: { tone: "epiano", octave: 0, gain: .44, pan: 0, reverb: 0.32, delay: 0.14, release: 0.3, role: "lead" },
      vibes: { tone: "vibes", octave: 0, gain: .48, pan: 0.3, reverb: 0.4, delay: 0.25, release: 0.4, role: "answer" },
      guitar: { tone: "guitar", octave: -1, gain: 1.5, pan: -0.32, reverb: 0.5, delay: 0.3, release: 0.25, role: "answer" },
      keys: { tone: "epiano", octave: -1, gain: .31, pan: -0.22, reverb: 0.28, strum: 0.014, release: 0.2, role: "harmony" },
      line: { synth: "strings", octave: 0, gain: 1.0, pan: 0.22, reverb: 0.5, role: "harmony", params: { level: 0.07, cutoff: 2000, attack: 0.3, release: 0.6 } },
      pad: { synth: "strings", octave: -1, gain: 1.27, pan: 0.1, reverb: 0.5, role: "harmony", params: { level: 0.08, cutoff: 1800, attack: 0.8, release: 1 } },
      brass: { synth: "brass", octave: -1, gain: .56, pan: -0.15, reverb: 0.3, role: "harmony", params: { stab: true, level: 0.18, bright: 0.4, attack: 0.012, release: 0.08 } },
      bass: { tone: "upright", octave: -2, gain: 1.65, role: "bass" },
      sonar: { tone: "glass", octave: 1, gain: .3, pan: -0.35, reverb: 0.6, delay: 0.5, role: "fx" },
      blip: { synth: "lead", octave: 2, gain: .5, pan: 0.4, reverb: 0.2, delay: 0.35, role: "fx", params: { level: 0.05, wave: "square", wave2: "square", mix2: 0, cutoff: 4200, attack: 0.002, sustain: 0.8, release: 0.02, vibrato: 0 } },
      heart: { synth: "pulse", octave: -2, gain: .6, role: "fx", params: { level: 0.4 } },
      kick: { drum: "kick", opts: { deep: true, punch: 0.5 }, gain: 0.22, role: "drums" },
      snare: { drum: "snare", gain: 0.08, pan: 0.05, reverb: 0.25, role: "drums" },
      brush: { drum: "brush", gain: 0.32, pan: 0.1, reverb: 0.2, role: "drums" },
      shaker: { drum: "shaker", gain: 0.2, pan: 0.35, role: "drums" },
      rim: { drum: "rim", gain: 0.14, pan: -0.25, reverb: 0.2, role: "drums" },
      hat: { drum: "hat", gain: 0.04, pan: 0.3, role: "drums" }
    },
    parts: {
      pads: { chord: 16 },
      held: { chord: 16 },
      comp: { chord: 4, rhythm: "x.....x.......x." },
      comp2: { chord: 3, rhythm: "x.......x..x...." },
      stabs: { chord: 2, rhythm: "......x.......x." },
      bV: { line: ">R:6 R:2 .:2 5,:2 R:4" },
      bSparse: { line: ">R:8 5,:8" },
      bWalk: { line: ">R:4 3:4 5:4 8:4 | >8:4 5:4 3:4 5,:4" },
      bWalk2: { line: ">R:4 5,:4 R:4 3:4 | >R:4 3:4 5:4 3:4" },
      bHalf: { line: ">R:6 R:2 5,:8" },
      light: { beat: { shaker: "o.x.o.x.o.x.o.x.", brush: "........x......." } },
      tripA: { beat: { kick: "X......x..X.....", snare: "....X.......X...", hat: "x.x.x.x.x.x.x.x.", shaker: "..x...x...x...x." } },
      tripB: { beat: { kick: "X......x..X..x..", snare: "....X..o....X.o.", hat: "x.xox.x.x.xox.x.", rim: "..............x." } },
      half: { beat: { kick: "X...............", rim: "........x.......", shaker: "o.x.o.x.o.x.o.x." } }
    },
    song: [
      ["V", 2, "1 1", { line: mel(LINE.dorian, null, { vel: 0.85 }), heart: [mel(HEART), null, mel(HEART), null], sonar: [mel(PING), mel(PING), null, mel(PING)],
        keys: [null, mel(">5:4 6b:4 6:4 6b:4", null, { vel: 0.85 }), mel(">5:4 6b:4 6:4 6b:4", null, { vel: 0.85 }), null],
        guitar: [null, null, null, mel(">5:4 6b:4 6:4 6b:4", null, { repeat: 1, vel: 0.7 })],
        pad: [null, "pads", "pads", "pads"], bass: [null, "bV", "bHalf", "bV"], beat: [null, "tripA", "half", "light"] }, { energy: 0 }],
      ["A", 8, SPY, { rhodes: [mel(MOTIF), mel(MOTIF), null, mel(MOTIF)],
        vibes: [null, mel(ANS_A, null, { vel: 0.6 }), mel(MOTIF), mel(MOTIF, null, { octave: 1, vel: 0.4 })], guitar: [mel(TWANG), null, mel(TWANG), mel(TWANG)],
        blip: [null, mel(".:16 | .:16 | " + MORSE + " | .:16 | .:16 | .:16 | .:16"), null, mel(".:16 | .:16 | .:16 | .:16 | .:16 | .:16 | " + MORSE)],
        keys: ["held", "comp", "held", "comp"], pad: "pads", brass: [null, "stabs", null, "stabs"],
        bass: ["bSparse", "bWalk", "bHalf", "bWalk2"], beat: ["light", "tripA", "half", "tripB"] }, { energy: 1, scale: "harmonicMinor" }],
      ["B", 6, "47 17 47 17 37 57", {
        vibes: [mel(BRIDGE), mel(BRIDGE), mel(".:12 >5:4 | .:16 | .:12 >8:4 | .:16 | .:12 >10:4 | .:16", null, { vel: 0.7 }), mel(BRIDGE)],
        rhodes: [null, null, mel(BRIDGE), null], sonar: [mel(PING), null, mel(PING), null],
        keys: ["held", "comp", "comp", "held"], pad: "pads", brass: [null, "stabs", null, null],
        bass: ["bSparse", "bWalk2", "bHalf", "bWalk"], beat: ["light", "tripB", "half", "tripA"] }, { energy: 1 }],
      ["T", 2, "57 17", {
        rhodes: [mel(H.run + " | " + H.home), mel(H.run + " | " + H.home), null, mel(H.run + " | " + H.home)],
        vibes: [null, mel(".:16 | .:8 >5:2 8:2 >12:4", null, { vel: 0.8 }), mel(H.run + " | " + H.home), mel(H.run + " | " + H.home, null, { octave: 1, vel: 0.45 })],
        guitar: [mel(".:16 | .:8 >1:8"), null, mel(".:16 | .:8 >1:8"), mel(".:16 | .:8 >1:8", null, { repeat: 1 })],
        keys: ["held", "comp2", "held", "held"], pad: "pads", brass: [null, "stabs", null, "stabs"],
        bass: ["bSparse", "bWalk", "bHalf", "bSparse"], beat: ["light", "tripB", "half", "light"] }, { energy: 1, scale: "harmonicMinor" }]
    ]
  });

  /* ---------------- 1 · Infiltration: the stealth remix, in E harmonic minor ----------------
     112 bpm: quiet feet, laser grids, a clock. The intro opens out of a low-pass: a drone, a heartbeat, a sonar ping,
     the clock ticking, and in E phrygian the mission ostinato on low staccato strings (3-3-3-3-2-2, dipping to the
     flat second). The groove is the motif on a music box (then the vibraphone) over pizzicato or that ostinato
     following the chords, bongos on its accents, laser zaps. The build stacks sixteenth strings, taiko on the
     ostinato's accents, a military snare, a dissonant string cluster and the vibraphone climbing B7, and stutters into
     the drop: the motif on a brass section with a filtered saw an octave up, four on the floor, the sub, pumping and
     trance-gated chords. The breakdown is strings and a choir under the motif at half speed, the heartbeat and the ping
     back; the climax has the motif an octave up on a bright lead over the brass. The outro sinks back to the ostinato
     and the clock. Three passes (48 bars each, 5 minutes a loop): the second adds counter-lines, bongos and the gated
     pad, the third the motif in thirds, and it is lifted a semitone. */
  const BUILD = ">3:4 5:4 8:4 5:4 | >5:4 8:4 10:4 8:4 | >7:4 9:4 11:4 9:4 | >7:2 8:2 9:2 10:2 11:4 .:4";
  const ANSWERS = ".:12 >8:2 10:2 | .:12 >12:4 | .:16 | .:8 >9:4 7:4 | .:12 >8:2 10:2 | .:12 >12:4 | .:16 | .:8 >8:8";
  const infiltration = build({
    name: "Infiltration", bpm: 112, tonic: 64, scale: "harmonicMinor", swing: 0, level: 0.86, passes: 3, lift: [0, 0, 1],
    reverb: { seconds: 2.6, damp: 0.5, level: 0.9 }, delay: { beats: 0.75, feedback: 0.32, level: 0.5 },
    channels: {
      brass: { synth: "brass", octave: 0, gain: 0.8, pan: 0, reverb: 0.3, delay: 0.12, role: "lead", params: { level: 0.28, bright: 0.8, attack: 0.02, swell: 0.06 } },
      lead: { synth: "lead", octave: 1, gain: 1.62, pan: 0, reverb: 0.28, delay: 0.18, role: "lead", params: { level: 0.2, wave: "sawtooth", wave2: "square", mix2: 0.35, cutoff: 1900, q: 2.2, vibrato: 8, attack: 0.008 } },
      lead2: { synth: "lead", octave: 1, gain: 1.1, pan: 0, reverb: 0.32, delay: 0.2, role: "lead", params: { level: 0.2, wave: "sawtooth", wave2: "sawtooth", detune: 12, mix2: 0.6, cutoff: 3400, vibrato: 12, attack: 0.008 } },
      box: { tone: "musicbox", octave: 1, gain: .66, pan: 0, reverb: 0.35, delay: 0.25, role: "lead" },
      vibes: { tone: "vibes", octave: 0, gain: .56, pan: -0.18, reverb: 0.35, delay: 0.2, release: 0.35, role: "answer" },
      pizz: { tone: "pizz", octave: -1, gain: 1.55, pan: 0.25, reverb: 0.2, role: "harmony" },
      stacc: { synth: "strings", octave: -1, gain: 3.2, pan: -0.22, reverb: 0.3, role: "harmony", params: { staccato: true, level: 0.12, cutoff: 1400 } },
      strings: { synth: "strings", octave: -1, gain: 1.2, pan: 0.12, reverb: 0.5, role: "harmony", params: { level: 0.09, cutoff: 2200, attack: 0.5, release: 0.9 } },
      choir: { synth: "choir", octave: -1, gain: 1.4, pan: -0.12, reverb: 0.6, role: "harmony", params: { level: 0.14, attack: 0.7, release: 1.1 } },
      gate: { synth: "pad", octave: -1, gain: 1.0, pan: 0.15, pump: true, reverb: 0.3, role: "harmony", params: { level: 0.08, attack: 0.004, release: 0.05, cutoff: 2600, width: 0.9 } },
      drone: { synth: "drone", octave: -2, gain: .6, reverb: 0.35, role: "fx", params: { cutoff: 380, level: 0.12, rate: 0.08 } },
      bass: { synth: "bass", octave: -2, gain: .47, role: "bass", params: { cutoff: 520, level: 0.34, decay: 0.16, sustain: 0.55, sub: 1 } },
      sonar: { tone: "glass", octave: 1, gain: .3, pan: -0.35, reverb: 0.6, delay: 0.5, role: "fx" },
      heart: { synth: "pulse", octave: -2, gain: .6, role: "fx", params: { level: 0.4 } },
      zap: { synth: "lead", octave: 2, gain: .5, pan: 0.35, reverb: 0.3, delay: 0.3, glide: true, role: "fx", params: { level: 0.05, wave: "square", wave2: "sawtooth", mix2: 0.3, cutoff: 5000, glide: 0.035, attack: 0.002, sustain: 0.6, release: 0.04, vibrato: 0 } },
      tension: { synth: "tension", octave: 0, gain: 1.0, pan: -0.15, reverb: 0.5, role: "fx", params: { level: 0.05 } },
      timp: { tone: "timp", octave: -2, gain: .22, reverb: 0.4, role: "drums" },
      taiko: { drum: "taiko", gain: .095, reverb: 0.4, role: "drums" },
      kick: { drum: "kick", opts: { punch: 0.8 }, gain: .19, duck: 0.25, role: "drums" },
      snare: { drum: "snare", gain: .13, reverb: 0.3, role: "drums" },
      rim: { drum: "rim", gain: .12, pan: -0.2, reverb: 0.2, role: "drums" },
      hat: { drum: "hat", gain: .065, pan: 0.3, role: "drums" },
      bongoHi: { drum: "tom", opts: { tone: 2.3 }, gain: .06, pan: 0.3, reverb: 0.15, role: "drums" },
      bongoLo: { drum: "tom", opts: { tone: 1.6 }, gain: .06, pan: -0.25, reverb: 0.15, role: "drums" },
      tick: { drum: "tick", gain: .14, pan: -0.3, role: "drums" },
      tock: { drum: "tick", opts: { low: true }, gain: .12, pan: 0.3, role: "drums" },
      crash: CRASH, riser: RISER
    },
    parts: {
      pads: { chord: 16 },
      gateP: { chord: 2, rhythm: "x..x..x.x..x..x." },
      pedal: { hold: 1, len: 64, every: 64 },
      swell4: { melody: ">1:64" },
      pizzA: { line: ">R:2 .:2 5,:2 R:2 >3:2 .:2 5,:2 R:2" },
      pizzB: { line: ">R:1 R:1 5:2 3:2 R:2 >8:1 7:1 5:2 3:2 R:2" },
      st16: { line: "R:1 R:1 5:1 R:1 8:1 R:1 5:1 R:1 R:1 R:1 5:1 R:1 8:1 R:1 10:1 8:1" },
      ostL: { line: ">R:3 R:3 >R:3 R:3 >5:2 R:2" },
      ostL2: { line: ">R:3 R:3 >8:3 R:3 >7:2 5:2" },
      bassG: { line: ">R:6 R:2 .:2 R:2 5,:4" },
      bassD: { line: ">R:2 R:2 8:2 R:2 >R:2 R:2 8:2 5:2" },
      timpA: { line: ">R:4 .:4 5,:4 .:4" },
      timpH: { line: ">R:16" },
      timpRoll: { line: "R:1 R:1 R:1 R:1 R:1 R:1 R:1 R:1 >R:1 R:1 R:1 R:1 >R:4" },
      clock: { beat: { tick: "x...x...x...x...", tock: "..x...x...x...x." } },
      clock16: { beat: { tick: "x...x...x...x...", tock: "..x...x...x...x.", hat: ".o.o.o.o.o.o.o.o" } },
      grooveA: { beat: { kick: "X.........x.....", rim: "....x.......x...", hat: "x.x.x.x.x.x.x.x.", tick: ".o.o.o.o.o.o.o.o" } },
      grooveB: { beat: bongos({ kick: "X..x......x.....", rim: "....x..o....x...", hat: "xoxoxoxoxoxoxoxo", tock: "..x...x...x...x." }) },
      fillA: { beat: { kick: "X.........x.....", snare: "........x.x.xxxx", taiko: "X..............." } },
      buildA: { beat: { taiko: "X...X...X...X...", hat: "xoxoxoxoxoxoxoxo", rim: "....x.......x..." } },
      buildB: { beat: { taiko: PUSH, hat: "xoxoxoxoxoxoxoxo", snare: MARCH } },
      dropA: { beat: { kick: "X.........X.....", snare: "....X.......X...", hat: "xoxoxoxoxoxoxoxo", taiko: "X..............." } },
      dropB: { beat: bongos({ kick: "X..x......X.....", snare: "....X..o....X..o", hat: "xoxxxoxoxoxxxoxo" }) },
      brkA: { beat: { tick: "x.......x.......", taiko: "X..............." } },
      brkB: { beat: { tick: "x...x...x...x...", taiko: "X.......x......." } },
      climaxA: { beat: { kick: "X..x......X..x..", snare: "....X.......X...", hat: "xoxoxoxoxoxoxoxo", taiko: PUSH, bongoLo: PULL } },
      outroA: { beat: { tick: "x...x...x...x...", tock: "..x...x...x...x.", hat: "x.x.x.x.x.x.x.x.", rim: "....x.......x..." } }
    },
    song: [
      ["intro", 4, "1 1 2 1", { drone: "pedal", sonar: mel(PING, null, { vel: 0.9 }), heart: [mel(HEART), null, mel(HEART)],
        stacc: [null, mel(OSTP, null, { vel: 0.55 }), mel(OSTP, null, { vel: 0.65 })],
        box: [null, null, mel(".:16 | .:8 >5:2 6:2 6#:2 6:2 | >8:6 7#:2 >5:4 .:4 | .:16", null, { vel: 0.8 })],
        timp: [null, "timpH", "timpH"], beat: ["clock", "clock16", "clock16"] }, { energy: 0, scale: "phrygian", filter: [500, 20000] }],
      ["groove", 8, SPY, { box: [mel(MOTIF), null, mel(MOTIF)], vibes: [null, mel(MOTIF), mel(MOTIF, null, { shift: -2, vel: 0.55 })],
        stacc: [null, "ostL", "ostL2"], pizz: ["pizzA", "pizzB", null], bass: ["bassG", "ostL", "ostL2"], drone: [null, "pedal", null],
        zap: [null, mel(ZAPS, null, { vel: 0.8 }), mel(ZAPS)], beat: ["grooveA", "grooveB", "grooveB"] }, { energy: 1, fill: "fillA" }],
      ["build", 4, "47 67 57 57", { vibes: mel(BUILD), stacc: "st16", bass: "bassD", timp: "timpA", tension: "swell4",
        lead: [null, mel(INTO_DROP, null, { vel: 0.7 }), mel(INTO_DROP, null, { vel: 0.7 })], beat: ["buildA", "buildB", "buildB"] }, { energy: 2, riser: 2 }],
      ["drop", 8, SPY, { brass: mel(MOTIF), lead: [mel(MOTIF, null, { vel: 0.5 }), null, mel(MOTIF, null, { vel: 0.5 })],
        vibes: [null, mel(ANSWERS, null, { vel: 0.7 }), mel(MOTIF, null, { shift: -2, vel: 0.5 })], stacc: ["ostL", "ostL2", "ostL2"], bass: ["bassD", "ostL", "ostL2"], strings: "pads",
        gate: [null, "gateP", "gateP"], timp: "timpA", zap: [null, null, mel(ZAPS, null, { vel: 0.7 })], beat: ["dropA", "dropB", "dropB"] }, { energy: 3, crash: true }],
      ["brk", 8, HALF_PROG, { strings: "pads", choir: "pads", drone: "pedal", heart: [mel(HEART), mel(HEART), null], sonar: [mel(PING), null, mel(PING)],
        vibes: [mel(HALF), null, mel(HALF, null, { vel: 0.8 })], lead: [null, mel(HALF, null, { vel: 0.65 }), null],
        box: [null, null, mel(HALF, null, { shift: 2, vel: 0.4 })], beat: ["brkA", "brkB", "brkB"] }, { energy: 1 }],
      ["build2", 4, "47 67 57 57", { box: mel(BUILD), stacc: "st16", bass: "bassD", strings: "pads", tension: "swell4", lead: mel(INTO_DROP, null, { vel: 0.75 }),
        timp: ["timpA", "timpA", "timpRoll"], beat: "buildB" }, { energy: 2, riser: 4 }],
      ["climax", 8, SPY, { lead2: mel(MOTIF), brass: [mel(MOTIF), mel(MOTIF), mel(MOTIF, null, { shift: -2, vel: 0.75 })], strings: "pads", choir: "pads", gate: "gateP",
        stacc: "ostL2", bass: "bassD", timp: "timpA", beat: "climaxA" }, { energy: 4, crash: true }],
      ["outro", 4, "1 1 2 1", { stacc: mel(OSTP, null, { vel: 0.6 }), bass: mel(OSTP, null, { vel: 0.7 }), drone: "pedal", sonar: mel(PING, null, { vel: 0.8 }),
        box: mel(">5:2 6:2 6#:2 6:2 >5:4 .:4 | .:16 | >8:6 7#:2 >5:8 | .:16", null, { vel: 0.75 }), beat: "outroA" }, { energy: 1, scale: "phrygian" }]
    ]
  });

  /* ---------------- 2 · The Vault: the 60s spy-funk / house remix, in A dorian ----------------
     122 bpm with a light swing on the sixteenths: safecracking. The intro is the dial: tumbler clicks and a clunk as
     one falls, out of a low-pass, the surf guitar hinting at the creep. Then a surf guitar picks the motif's first half
     as a riff over the dorian funk vamp (Am7 to D7), a Hammond organ chopping the off-beats (a Rhodes in the first
     pass), a punchy bass, cowbell and bongos. A brass section stretches the creep into each drop under a riser, and the
     lead stutters into it. The drops are in A harmonic minor on the motif's own progression: the motif chopped into call
     and response (the brass calls each creep, the lead answers each leap an octave up), big brass hits on the spy chord,
     gated chords, off-beat house bass, four on the floor. A filtered koto breakdown with the dial clicking again; the
     second build turns to G and F#7, and the second drop is a whole tone up, in B (section transpose: the door opens),
     the lead playing the whole motif with the brass a third under it (shift), strings, claps. The outro drops back to
     A. Three passes (44 bars each, 4:20 a loop): the brass chopped into sixteenths on the second, the guitar
     tremolo-picking (repeat) and doubling the brass on the third. */
  const GRV = [D.creep, D.leap, D.climb, D.sigh].join(" | ");
  const CALL = [H.creep, ".:16", H.climb, ".:16", H.creep, ".:16", H.run, ".:16"].join(" | ");
  const CHOP = [">5:1 .:1 6:1 .:1 6#:1 .:1 6:1 .:1 >5:2 .:6", ".:16", ">5:1 .:1 6:1 .:1 6#:1 .:1 6:1 .:1 5:2 3:2 4:2 5:2", ".:16",
    ">5:1 .:1 6:1 .:1 6#:1 .:1 6:1 .:1 >5:2 .:6", ".:16", H.run, ".:16"].join(" | ");
  const ANSWER = [".:16", H.leap, ".:16", H.sigh, ".:16", H.leap2, ".:16", H.home].join(" | ");
  const STRETCH = ">5:16 | >6:16 | >6#:16 | >7:8 .:8";
  const DIAL = { tick: "x.x.xx.x.x.xx.x." + "x.x.xx.x.xxxx...", tock: "......x.......x." + "......x.........", clunk: "................" + "..............X." };
  const vault = build({
    name: "The Vault", bpm: 122, tonic: 57, scale: "dorian", swing: 0.1, level: 0.8, passes: 3,
    reverb: { seconds: 1.8, damp: 0.45, level: 0.8 }, delay: { beats: 0.75, feedback: 0.3, level: 0.5 },
    channels: {
      lead: { synth: "lead", octave: 1, gain: 1.25, pan: 0, reverb: 0.25, delay: 0.2, role: "lead", params: { level: 0.2, wave: "square", wave2: "sawtooth", mix2: 0.5, cutoff: 2600, vibrato: 10, attack: 0.006 } },
      horns: { synth: "brass", octave: 0, gain: .95, pan: -0.18, reverb: 0.3, role: "answer", params: { level: 0.28, bright: 0.85, attack: 0.02 } },
      hits: { synth: "brass", octave: 0, gain: .63, pan: 0.15, reverb: 0.3, role: "harmony", params: { stab: true, level: 0.3, bright: 0.9, attack: 0.008 } },
      guitar: { tone: "guitar", octave: 0, gain: 2.2, pan: 0, reverb: 0.25, delay: 0.2, release: 0.1, role: "lead" },
      koto: { tone: "koto", octave: 1, gain: 2.2, pan: -0.3, reverb: 0.3, delay: 0.2, role: "answer" },
      rhodes: { tone: "epiano", octave: 0, gain: .3, pan: -0.2, reverb: 0.25, strum: 0.01, release: 0.2, role: "harmony" },
      organ: { synth: "organ", octave: 0, gain: 1.0, pan: 0.25, reverb: 0.25, role: "harmony", params: { level: 0.1 } },
      strings: { synth: "strings", octave: -1, gain: 1.1, pan: 0.12, reverb: 0.5, role: "harmony", params: { level: 0.09, cutoff: 2400, attack: 0.3, release: 0.8 } },
      gate: { synth: "pad", octave: -1, gain: 1.0, pan: -0.15, pump: true, reverb: 0.3, role: "harmony", params: { level: 0.08, attack: 0.004, release: 0.05, cutoff: 2600, width: 0.9 } },
      bass: { synth: "bass", octave: -2, gain: .5, role: "bass", params: { wave: "square", cutoff: 650, q: 4, level: 0.34, decay: 0.12, sustain: 0.45, sub: 0.9, drive: 1.5 } },
      kick: { drum: "kick", opts: { punch: 1 }, gain: .22, duck: 0.3, role: "drums" },
      snare: { drum: "snare", gain: .14, reverb: 0.25, role: "drums" },
      clap: { drum: "clap", gain: .14, reverb: 0.25, role: "drums" },
      hat: { drum: "hat", gain: .07, pan: 0.3, role: "drums" },
      cowbell: { drum: "cowbell", gain: .09, pan: 0.35, role: "drums" },
      wood: { drum: "wood", gain: .15, pan: -0.3, role: "drums" },
      shaker: { drum: "shaker", gain: .13, pan: -0.35, role: "drums" },
      bongoHi: { drum: "tom", opts: { tone: 2.3 }, gain: .06, pan: 0.3, reverb: 0.15, role: "drums" },
      bongoLo: { drum: "tom", opts: { tone: 1.6 }, gain: .06, pan: -0.25, reverb: 0.15, role: "drums" },
      tick: { drum: "tick", gain: .12, pan: -0.3, role: "drums" },
      tock: { drum: "tick", opts: { low: true }, gain: .1, pan: 0.3, role: "drums" },
      clunk: { drum: "tom", opts: { tone: 0.55 }, gain: .12, reverb: 0.3, role: "drums" },
      crash: CRASH, riser: RISER
    },
    parts: {
      held: { chord: 16 },
      pads: { chord: 16 },
      comp: { chord: 2, rhythm: "X.....x...x..x.." },
      chop: { chord: 2, rhythm: "..x...x...x...x." },
      hit: { chord: 3, rhythm: "X.....x........." },
      hitBig: { chord: 8, rhythm: "X..............." },
      gateP: { chord: 2, rhythm: "x..x..x.x..x..x." },
      bIntro: { line: ">R:2 .:14" },
      funk: { line: ">R:2 .:1 R:1 8:2 .:1 R:1 .:2 R:2 7:2 5:2" },
      funk2: { line: ">R:3 R:1 .:2 8:2 .:2 R:1 R:1 >7:2 8:2" },
      pulse: { line: ">R:2 R:2 R:2 R:2 R:2 R:2 R:2 R:2" },
      house: { line: ".:2 >R:2 .:2 R:2 .:2 >R:2 .:2 8:2" },
      house2: { line: ".:2 >R:2 .:1 R:1 8:2 .:2 >R:2 .:2 R:1 5,:1" },
      bBrk: { line: ">R:6 R:2 .:4 5,:4" },
      dial: { beat: DIAL },
      dial2: { beat: Object.assign({ hat: "x.x.x.x.x.x.x.x.", cowbell: "x..x..x...x.x..." }, DIAL) },
      funkA: { beat: { kick: "X..x....X.x.....", snare: "....X.......X...", hat: "x.x.x.x.x.x.x.x.", cowbell: "x..x..x...x.x..." } },
      funkB: { beat: bongos({ kick: "X..x....X.x...x.", snare: "....X..o.o..X..o", hat: "xoxoxoxoxoxoxoxo", wood: "..x...x.....x..." }) },
      buildA: { beat: { kick: "X.......X.......", snare: MARCH, hat: "x.x.x.x.x.x.x.x.", cowbell: "x...x...x...x..." } },
      dropA: { beat: { kick: "X.........X.....", clap: "....X.......X...", hat: "xoxoxoxoxoxoxoxo", wood: "..x..x....x..x.." } },
      dropB: { beat: bongos({ kick: "X.........X..x..", clap: "....X.......X...", snare: ".......o.o.....o", hat: "xxxoxxxoxxxoxxxo" }) },
      brkA: { beat: Object.assign({ shaker: "o.x.o.x.o.x.o.x." }, DIAL) }
    },
    song: [
      ["intro", 4, "17 47 17 47", { guitar: [mel(".:16 | .:8 >5:2 6b:2 6:2 6b:2 | >5:8 .:8 | .:16", null, { vel: 0.8 }), mel(".:16 | .:8 >5:2 6b:2 6:2 6b:2 | >5:8 .:8 | .:16", null, { vel: 0.8, repeat: 1 }),
        mel(".:16 | .:8 >5:2 6b:2 6:2 6b:2 | >8:6 7#:2 >5:8 | .:16", null, { vel: 0.8 })],
        organ: [null, "held", "held"], bass: "bIntro", beat: ["dial", "dial2", "dial2"] }, { energy: 0, filter: [600, 20000] }],
      ["groove", 8, "17 47", { guitar: [mel(GRV, ">6b:4 5:2 4:2 >5:2 .:2 >8:2 .:2"), mel(GRV, ">6b:4 5:2 4:2 >5:2 .:2 >8:2 .:2", { repeat: 1, vel: 0.85 }), null],
        koto: [null, null, mel(GRV, ">6b:4 5:2 4:2 >5:2 .:2 >8:2 .:2")], rhodes: ["comp", null, "comp"], organ: [null, "chop", "chop"],
        bass: ["funk", "funk2", "funk2"], beat: ["funkA", "funkB", "funkB"] }, { energy: 1 }],
      ["build", 4, "47 47 57 57", { horns: mel(STRETCH, null, { vel: 0.85 }), organ: "held", bass: "pulse", strings: [null, "pads", "pads"],
        lead: [null, mel(INTO_DROP, null, { vel: 0.7 }), mel(INTO_DROP, null, { vel: 0.7 })], beat: "buildA" }, { energy: 2, riser: 4, scale: "harmonicMinor" }],
      ["drop", 8, SPY, { horns: [mel(CALL), mel(CHOP), mel(CALL)], lead: mel(ANSWER), hits: "hit", gate: [null, "gateP", "gateP"],
        guitar: [null, null, mel(CALL, null, { repeat: 1, vel: 0.7 })], bass: ["house", "house2", "house2"], beat: ["dropA", "dropB", "dropB"] }, { energy: 3, crash: true, scale: "harmonicMinor" }],
      ["brk", 4, "17 47 17 47", { koto: mel(GRV, null, { vel: 0.8 }), rhodes: "held", bass: "bBrk", beat: "brkA" }, { energy: 1, filter: [900, 20000] }],
      ["build2", 4, "6 6 57 57", { horns: mel(STRETCH, null, { vel: 0.85 }), organ: "held", strings: "pads", bass: "pulse", lead: mel(INTO_DROP, null, { vel: 0.75 }), beat: "buildA" },
        { energy: 2, riser: 4, scale: "harmonicMinor", transpose: 2 }],
      ["drop2", 8, SPY, { lead: [mel(MOTIF), mel(MOTIF), mel(ANSWER)], horns: [mel(MOTIF, null, { shift: -2, vel: 0.7 }), mel(MOTIF, null, { shift: -2, vel: 0.7 }), mel(CHOP)],
        hits: "hitBig", strings: "pads", gate: "gateP", guitar: [null, mel(MOTIF, null, { repeat: 1, vel: 0.6 }), mel(CALL, null, { repeat: 1, vel: 0.7 })],
        bass: "house2", beat: "dropB" }, { energy: 4, crash: true, scale: "harmonicMinor", transpose: 2 }],
      ["outro", 4, "17 47 17 47", { guitar: mel(D.creep + " | " + D.leap + " | .:16 | .:16", null, { vel: 0.8 }), organ: "chop", bass: "funk", beat: ["funkA", "dial2", "funkA"] }, { energy: 1 }]
    ]
  });

  /* ---------------- 3 · Getaway: the high-octane chase remix, in C minor ----------------
     140 bpm, the biggest of the four (but as loud as the others). The engines start out of a low-pass: a siren swells
     over a ghosted bass and hats. Then the chase: the mission ostinato on staccato strings and the bass together
     (3-3-3-3-2-2), a breakbeat with ghost notes and bongos, a pluck arpeggio, and a wide supersaw growling the creep as a
     riff low down (in C aeolian: Cm Ab Eb Bb). Each build is sixteenth strings, taiko on the ostinato's accents, a
     military snare, a dissonant string cluster, timpani and a riser, and the brass stutters into the drop. The drops
     are the motif on the supersaw with a brass section an octave under it, choir, strings and gated chords (the second
     pass re-rhythms it 3-3-2, a chase); the breakdown slows it down under the choir; the second drop takes it an
     octave up; an alarm two-tone and the siren in a two-bar breath; and the third build turns to C major (F, G) so the
     final drop plays the very same motif in ionian: the escape works. Three drops a pass, two passes (58 bars each,
     3:19 a loop). */
  const RIFF = ">5:2 6:2 6#:2 6:2 >5:2 .:2 5:2 .:2 | >8:2 .:2 7:2 .:2 >5:4 .:4";
  const RIFF2 = ">5:2 6:2 6#:2 6:2 >5:2 .:2 5:2 .:2 | >10:2 .:2 9:2 .:2 >8:4 .:4";
  const CLIMB = ">1:4 3:4 4:4 5:4 | >6:4 5:4 4:4 3:4 | >5:4 7:4 9:4 7:4 | >5:2 7:2 9:2 11:2 12:4 .:4";
  const CHASE = [">5:1 6:1 6#:1 6:1 >5:1 6:1 6#:1 6:1 >5:4 .:4", ">8:3 8:3 7:2 >5:4 .:4", ">5:1 6:1 6#:1 6:1 5:2 3:2 4:2 5:2 .:4", ">6:3 5:3 4:2 >5:8",
    ">5:1 6:1 6#:1 6:1 >5:1 6:1 6#:1 6:1 >5:4 .:4", ">10:3 10:3 9:2 >8:4 .:4", H.run, ">2:3 2:3 7,:2 >1:8"].join(" | ");
  const ALARM = ">5:4 8:4 5:4 8:4";
  const getaway = build({
    name: "Getaway", bpm: 140, tonic: 60, scale: "aeolian", swing: 0, level: 0.65, passes: 2,
    reverb: { seconds: 2.8, damp: 0.45, level: 0.9 }, delay: { beats: 0.75, feedback: 0.3, level: 0.45 },
    channels: {
      saw: { synth: "lead", octave: 0, gain: 1.8, pan: 0, reverb: 0.3, delay: 0.15, role: "lead", params: { level: 0.2, wave: "sawtooth", wave2: "sawtooth", detune: 16, mix2: 0.8, cutoff: 3600, vibrato: 12 } },
      brass: { synth: "brass", octave: -1, gain: 0.55, pan: 0, reverb: 0.3, role: "lead", params: { level: 0.28, bright: 0.9, attack: 0.015 } },
      arp: { tone: "pluck", octave: 0, gain: 1.1, pan: 0.3, reverb: 0.3, delay: 0.2, role: "harmony" },
      stacc: { synth: "strings", octave: -1, gain: 2.25, pan: -0.25, reverb: 0.3, role: "harmony", params: { staccato: true, level: 0.13, cutoff: 1500 } },
      strings: { synth: "strings", octave: -1, gain: 1.5, pan: 0.12, reverb: 0.5, role: "harmony", params: { level: 0.1, cutoff: 2600, attack: 0.3, release: 0.8 } },
      choir: { synth: "choir", octave: -1, gain: 1.5, pan: -0.12, reverb: 0.6, role: "harmony", params: { level: 0.16, attack: 0.4, release: 0.9 } },
      gate: { synth: "pad", octave: -1, gain: 1.0, pan: 0.15, pump: true, reverb: 0.3, role: "harmony", params: { level: 0.08, attack: 0.004, release: 0.05, cutoff: 2800, width: 0.9 } },
      bass: { synth: "bass", octave: -2, gain: .54, role: "bass", params: { cutoff: 640, level: 0.34, decay: 0.1, sustain: 0.5, sub: 1, drive: 1.2 } },
      timp: { tone: "timp", octave: -2, gain: .28, reverb: 0.45, role: "drums" },
      kick: { drum: "kick", opts: { deep: true, punch: 1 }, gain: .19, duck: 0.2, role: "drums" },
      snare: { drum: "snare", gain: .14, reverb: 0.3, role: "drums" },
      hat: { drum: "hat", gain: .06, pan: 0.3, role: "drums" },
      taiko: { drum: "taiko", gain: .14, reverb: 0.45, role: "drums" },
      tomLo: { drum: "tom", opts: { tone: 0.65 }, gain: .13, pan: -0.25, reverb: 0.4, role: "drums" },
      bongoHi: { drum: "tom", opts: { tone: 2.3 }, gain: .06, pan: 0.3, reverb: 0.15, role: "drums" },
      bongoLo: { drum: "tom", opts: { tone: 1.6 }, gain: .06, pan: -0.25, reverb: 0.15, role: "drums" },
      siren: { synth: "siren", octave: 0, gain: .6, pan: -0.3, reverb: 0.5, delay: 0.2, role: "fx", params: { level: 0.06, cycles: 2 } },
      alarm: { synth: "lead", octave: 1, gain: .5, pan: 0.3, reverb: 0.4, delay: 0.25, role: "fx", params: { level: 0.045, wave: "square", wave2: "triangle", mix2: 0.5, cutoff: 2600, attack: 0.01, vibrato: 0 } },
      tension: { synth: "tension", octave: 0, gain: 1.0, pan: -0.15, reverb: 0.5, role: "fx", params: { level: 0.05 } },
      crash: CRASH, riser: RISER
    },
    parts: {
      pads: { chord: 16 },
      gateP: { chord: 2, rhythm: "x..x..x.x..x..x." },
      arp16: { line: "R:1 5:1 8:1 5:1 10:1 8:1 5:1 8:1 R:1 5:1 8:1 5:1 10:1 8:1 12:1 10:1" },
      arp8: { line: "R:2 5:2 8:2 10:2 12:2 10:2 8:2 5:2" },
      st16: { line: "R:1 R:1 5:1 R:1 8:1 R:1 5:1 R:1 R:1 R:1 5:1 R:1 8:1 R:1 10:1 8:1" },
      ostL: { line: ">R:3 R:3 >R:3 R:3 >5:2 R:2" },
      ostL2: { line: ">R:3 R:3 >8:3 R:3 >7:2 5:2" },
      drive: { line: ">R:1 R:1 R:1 R:1 8:1 R:1 R:1 R:1 >R:1 R:1 R:1 R:1 8:1 R:1 5:1 R:1" },
      drive2: { line: ">R:1 R:1 8:1 R:1 R:1 8:1 R:1 R:1 >R:1 R:1 8:1 R:1 5:1 R:1 3:1 5:1" },
      ghost: { line: "_R:1 _R:1 R:1 _R:1 _R:1 _R:1 R:1 _R:1 _R:1 _R:1 R:1 _R:1 _R:1 _R:1 R:1 _R:1" },
      bassBrk: { line: ">R:12 5,:4" },
      timpA: { line: ">R:4 .:4 5,:4 .:4" },
      timpRoll: { line: "R:1 R:1 R:1 R:1 R:1 R:1 R:1 R:1 >R:1 R:1 R:1 R:1 >R:4" },
      wail: { melody: ">5:32 .:32" },
      wail2: { melody: ">5:32" },
      swell4: { melody: ">1:64" },
      introA: { beat: { hat: "x.x.x.x.x.x.x.x.", tomLo: "............x.x." } },
      introB: { beat: { hat: "xoxoxoxoxoxoxoxo", kick: "X.......X.......", bongoHi: PUSH } },
      bk1: { beat: { kick: "X.........X.....", snare: "....X..o.o..X..o", hat: "x.x.x.x.x.x.x.x.", bongoHi: PUSH } },
      bk2: { beat: bongos({ kick: "X.x.......X..x..", snare: "....X..o.o..X.oo", hat: "xxoxxxoxxxoxxxox" }) },
      bkBuild: { beat: { taiko: PUSH, hat: "x.x.x.x.x.x.x.x.", snare: MARCH } },
      bkDrop: { beat: { kick: "X..x......X.....", snare: "....X..o.o..X..o", hat: "xoxoxoxoxoxoxoxo", taiko: "X.......X.......", bongoHi: PUSH } },
      bkDrop2: { beat: { kick: "X.x.......X..x..", snare: "....X..o.o..X.oo", hat: "xxoxxxoxxxoxxxox", taiko: PUSH, bongoLo: PULL } },
      bkBrk: { beat: { taiko: "X.......X.......", hat: "....x.......x..." } },
      bkOut: { beat: { kick: "X.........X.....", hat: "x.x.x.x.x.x.x.x.", snare: "....x.......x...", bongoHi: PUSH } },
      fill: { beat: { kick: "X.......X.......", snare: "........x.x.xxxx", tomLo: "............XXXX" } }
    },
    song: [
      ["intro", 4, "1 1 6 7", { siren: "wail", bass: "ghost", timp: [null, "timpA"], stacc: [null, mel(OST, null, { vel: 0.6 })],
        saw: [null, mel(".:16 | .:16 | " + RIFF, null, { octave: -1, vel: 0.7 })], alarm: [null, mel(".:16 | .:16 | .:16 | " + ALARM, null, { vel: 0.8 })],
        beat: ["introA", "introB"] }, { energy: 0, filter: [350, 20000] }],
      ["groove", 8, "1 6 3 7", { saw: [mel(RIFF, null, { octave: -1 }), mel([RIFF, RIFF2], null, { octave: -1 })], stacc: ["ostL", "ostL2"], bass: ["ostL", "ostL2"],
        arp: ["arp8", "arp16"], beat: ["bk1", "bk2"] }, { energy: 1, fill: "fill" }],
      ["build", 4, "4 4 5 5", { saw: mel(CLIMB, null, { vel: 0.85 }), stacc: "st16", bass: "drive", timp: "timpA", strings: [null, "pads"], tension: "swell4",
        brass: mel(INTO_DROP, null, { octave: 1, vel: 0.8 }), beat: "bkBuild" }, { energy: 2, riser: 4, scale: "harmonicMinor" }],
      ["drop", 8, SPY, { saw: [mel(MOTIF), mel(CHASE)], brass: [mel(MOTIF), mel(CHASE)], strings: "pads", choir: [null, "pads"], gate: "gateP", arp: "arp16",
        stacc: ["ostL2", "ostL2"], bass: ["ostL", "drive2"], timp: "timpA", beat: ["bkDrop", "bkDrop2"] }, { energy: 3, crash: true, scale: "harmonicMinor" }],
      ["brk", 4, "1 1 6 7", { saw: mel(">5:4 6:4 6#:4 6:4 | >5:8 .:8 | >8:12 7:4 | >5:8 .:8", null, { vel: 0.6 }), choir: "pads", strings: "pads", bass: "bassBrk", beat: "bkBrk" }, { energy: 1 }],
      ["build2", 4, "4 4 5 5", { saw: mel(CLIMB), stacc: "st16", bass: "drive2", timp: ["timpA", "timpRoll"], strings: "pads", choir: "pads", tension: "swell4",
        brass: mel(INTO_DROP, null, { octave: 1, vel: 0.8 }), beat: "bkBuild" }, { energy: 2, riser: 4, scale: "harmonicMinor" }],
      ["drop2", 8, SPY, { saw: [mel(MOTIF, null, { octave: 1 }), mel(CHASE, null, { octave: 1 })], brass: [mel(MOTIF, null, { octave: 1 }), mel(CHASE, null, { octave: 1 })],
        strings: "pads", choir: "pads", gate: "gateP", arp: "arp16", stacc: ["ostL2", "st16"], bass: "drive2", timp: "timpA", beat: "bkDrop2" }, { energy: 4, crash: true, scale: "harmonicMinor" }],
      ["brk2", 2, "6 7", { siren: "wail2", alarm: mel(ALARM, null, { vel: 0.8 }), choir: "pads", bass: "bassBrk", beat: "bkBrk" }, { energy: 1 }],
      ["build3", 4, "4 4 5 5", { saw: mel(CLIMB), stacc: "st16", bass: "drive", timp: "timpRoll", strings: "pads", brass: mel(INTO_DROP, null, { octave: 1, vel: 0.8 }), beat: "bkBuild" },
        { energy: 2, riser: 4, scale: "ionian" }],
      ["final", 8, "1 1 6 5 1 4 5 1", { saw: mel(MOTIF, null, { octave: 1 }), brass: mel(MOTIF, null, { octave: 1 }), strings: "pads", choir: "pads", gate: "gateP", arp: "arp16",
        stacc: "st16", bass: "drive2", timp: "timpA", beat: "bkDrop2" }, { energy: 4, crash: true, scale: "ionian" }],
      ["outro", 4, "1 6 7 1", { saw: mel(RIFF, null, { octave: -1, vel: 0.75 }), stacc: mel(OST2, null, { vel: 0.6 }), arp: "arp8", bass: "ostL", beat: "bkOut" }, { energy: 1 }]
    ]
  });

  return { home: home, tracks: [infiltration, vault, getaway] };
})();
