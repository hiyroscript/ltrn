/* ---- dev.js ---- */
/* ============================================================================
   DEV — developer build only. tools/build-release.sh deletes this file (and
   js/dev-config.js) from the release, and its guard fails the build if any of
   it is left behind. Loaded after game.js, which calls LTRN_DEV_INIT once with
   a copy of its handle (window.__LT) when boot is done. Everything of the
   game's comes through that handle; the rest is the page's shared modules
   (LEVELS, THEMES, MUSIC).
   - first load (no developer save yet): every level unlocked and cleared with
     three rainbow stars
   - Settings gets a developer section: unlock all, reset, put progress back,
     Infinite Light seeds (the last run's, a run from a typed one), set best to
     0, and Soundtracks, a screen to listen to every track (its theme, a map of
     its bars, mutes per part)
   - a DEV badge in the home header
   Saves go to lightstranslocation.dev.v1 (set by dev-config.js), never
   lightstranslocation.v1. The panel is in English only, like shkr's.
   ========================================================================== */
(function () {
  "use strict";
  const DEV_KEY = "lightstranslocation.dev.v1", SNAP_KEY = "lightstranslocation.dev.snapshot";
  const pad2 = function (n) { return (n < 10 ? "0" : "") + n; };
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }

  const CSS =
    "#home .tag.ltrn-dev-badge{background:var(--ink);color:#fff;padding:6px 11px;border-radius:100px;flex:0 0 auto;margin-right:auto;font-weight:700}" +
    ".ltrn-dev{margin-top:28px}" +
    ".ltrn-dev-head{display:flex;align-items:baseline;justify-content:space-between;gap:6px 14px;flex-wrap:wrap;" +
      "padding-bottom:10px;border-bottom:1px solid var(--line)}" +
    ".ltrn-dev-head b{font-family:var(--mono);font-size:11px;font-weight:700;letter-spacing:.24em;text-transform:uppercase;color:var(--fg)}" +
    ".ltrn-dev-head span{font-family:var(--mono);font-size:10px;letter-spacing:.08em;color:var(--faint)}" +
    ".ltrn-dev .chip:disabled{opacity:.35;cursor:default;transform:none}" +
    ".ltrn-dev .chip:disabled:hover{background:none}" +
    ".ltrn-dev-seed,.ltrn-dev-diff{font-family:var(--mono);font-size:12px;padding:7px 12px;border:1px solid var(--line);border-radius:100px;background:none;color:var(--fg);" +
      "-webkit-user-select:text;user-select:text;touch-action:auto}" +
    ".ltrn-dev-seed{width:10.5em}" +
    ".ltrn-dev-seed[aria-invalid=true]{border-color:var(--danger);color:var(--danger)}" +
    ".ltrn-dev .set-ctl.two{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}" +
    /* the soundtrack player */
    ".ltrn-dev-snd-now{padding:4px 0 18px;border-bottom:1px solid var(--line)}" +
    ".ltrn-dev-snd-name{font-size:clamp(19px,4.4vw,28px);font-weight:700;letter-spacing:-.02em;color:var(--fg);margin-top:6px}" +
    ".ltrn-dev-snd-spec{font-family:var(--mono);font-size:11px;line-height:1.6;color:var(--dim);margin-top:6px}" +
    ".ltrn-dev-snd-map{display:flex;align-items:flex-end;gap:1px;height:46px;margin:18px 0 8px;cursor:pointer}" +
    ".ltrn-dev-snd-map i{flex:1;min-width:1px;background:var(--fg);opacity:.22;border-radius:2px 2px 0 0;position:relative}" +
    ".ltrn-dev-snd-map i:hover{opacity:.45}.ltrn-dev-snd-map i.on{opacity:1}" +
    ".ltrn-dev-snd-map i.sec::after{content:\"\";position:absolute;left:0;top:-7px;width:3px;height:3px;border-radius:50%;background:var(--fg)}" +
    ".ltrn-dev-snd-pos{font-family:var(--mono);font-size:11px;letter-spacing:.06em;color:var(--faint)}" +
    ".ltrn-dev-snd-ctl{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:12px}" +
    ".ltrn-dev-snd-ctl .tag{margin-right:4px}" +
    ".ltrn-dev-snd-ctl .chip[aria-pressed=true]{background:var(--fg);color:var(--bg);border-color:var(--fg);text-decoration:line-through}" +
    ".ltrn-dev-snd-list{display:flex;flex-direction:column;margin-top:6px}" +
    ".ltrn-dev-snd-row{display:grid;grid-template-columns:52px 1fr auto;align-items:baseline;gap:10px;text-align:left;padding:11px 4px;border-bottom:1px solid var(--line-2);color:var(--fg)}" +
    ".ltrn-dev-snd-row:hover{background:var(--hover)}" +
    ".ltrn-dev-snd-row b{font-family:var(--mono);font-size:11px;font-weight:400;letter-spacing:.14em;text-transform:uppercase;color:var(--faint)}" +
    ".ltrn-dev-snd-row span{font-size:15px}" +
    ".ltrn-dev-snd-row i{font-style:normal;font-family:var(--mono);font-size:10px;color:var(--faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".ltrn-dev-snd-row.on b{color:var(--fg);font-weight:700}.ltrn-dev-snd-row.on span{font-weight:700}" +
    "@media (max-width:560px){.ltrn-dev-snd-row{grid-template-columns:44px 1fr}.ltrn-dev-snd-row i{grid-column:2}}";

  window.LTRN_DEV_INIT = function (api) {
    /* Without dev-config.js game.js is on the real save key: stay off so a player's progress is never touched. */
    if (!window.LTRN_DEV || window.LTRN_DEV.saveKey !== DEV_KEY) {
      console.warn("[light's translocation dev] js/dev-config.js did not load before game.js; developer tools are off.");
      return;
    }
    const N = api.N, DIFF = ["easy", "medium", "hard"];

    /* ---------------- progress helpers ---------------- */
    /* progress is the levels (unlocked, sel, rec) and Infinite Light (inf: the slider's diff, best and total per difficulty) */
    const copy = function (o) { return JSON.parse(JSON.stringify(o)); };
    function current() { const S = api.S(); return { unlocked: S.unlocked, sel: S.sel, rec: copy(S.rec), inf: copy(S.inf) }; }
    /* every level cleared at its par (rainbow) in one try; Infinite Light as it is */
    function rainbow() {
      const rec = {};
      for (let n = 1; n <= N; n++) rec[n] = { d: true, s: 4, b: LEVELS[n - 1].par, t: 1 };
      return { unlocked: N, sel: api.S().sel, rec: rec, inf: copy(api.S().inf) };
    }
    /* a fresh game, the way Settings' reset makes one: Infinite Light back to nothing too, the slider on easy */
    function fresh() { return { unlocked: 1, sel: 1, rec: {}, inf: { diff: 0, best: [0, 0, 0], total: [0, 0, 0] } }; }
    function summary(p) {
      let done = 0, rb = 0;
      for (let n = 1; n <= N; n++) { const r = p.rec && p.rec[n]; if (r && r.d) { done++; if (r.s === 4) rb++; } }
      return pad2(p.unlocked) + " / " + N + " unlocked, " + done + " cleared, " + rb + " rainbow" + (p.inf ? ", infinite best " + p.inf.best.join(" / ") : "");
    }
    function readSnap() {
      const str = lsGet(SNAP_KEY);
      if (str === null) return null;
      try { const o = JSON.parse(str); return o && typeof o === "object" && o.rec && typeof o.rec === "object" && o.inf ? o : null; } catch (e) { return null; }
    }
    function snapshot() { lsSet(SNAP_KEY, JSON.stringify(current())); }
    /* replace unlocked / sel / rec / inf; setS keeps the rest of the save (music, shake, cards, language, the targets and
       the mazes made ahead). Then repaint, the slider included, and go home if asked */
    function apply(p, home) {
      api.setS({ unlocked: p.unlocked, sel: p.sel, rec: p.rec, inf: p.inf });
      api.slider.set(api.S().inf.diff, false); api.paintInf(true); api.paintLevels();
      if (home) api.goHome();
      paintPanel();
    }
    function confirmCard(title, body, verb, fn) {
      api.showCard({ eyebrow: "developer", title: title, body: body,
        acts: [{ t: verb, danger: true, fn: function () { api.hideCard(); fn(); } }, { t: "cancel", fn: api.hideCard }] });
    }

    /* ---------------- DOM ---------------- */
    const style = document.createElement("style");
    style.id = "ltrn-dev-style"; style.textContent = CSS;
    document.head.appendChild(style);
    document.title = "DEV · " + document.title;

    const brand = document.querySelector("#home header .tag");
    if (brand) {
      const badge = document.createElement("span");
      badge.className = "tag ltrn-dev-badge"; badge.id = "ltrnDevBadge"; badge.textContent = "dev"; badge.title = "Developer build";
      brand.parentNode.insertBefore(badge, brand.nextSibling);
    }

    const row = function (label, desc, ctl, descId) {
      return '<div class="set-row"><div class="lbl"><b>' + label + "</b><span" + (descId ? ' id="' + descId + '"' : "") + ">" + desc + "</span></div>" +
        '<div class="set-ctl">' + ctl + "</div></div>";
    };
    const sec = document.createElement("div");
    sec.className = "ltrn-dev"; sec.id = "ltrnDev";
    sec.innerHTML =
      '<div class="ltrn-dev-head"><b>developer</b><span id="ltrnDevNow"></span></div>' +
      row("Unlock all (rainbow)", "Every level unlocked and cleared with three rainbow stars. Infinite Light is left as it is.", '<button class="chip" id="ltrnDevUnlock">unlock all</button>') +
      row("Reset progress", "A fresh game: level 01 only, no stars or tries, and Infinite Light with no runs, its targets measured again and no mazes made ahead.",
        '<button class="chip danger" id="ltrnDevReset">reset</button>') +
      row("Put progress back", "", '<button class="chip" id="ltrnDevBack">put back</button>', "ltrnDevSnap") +
      row("Infinite Light seed", "", '<input class="ltrn-dev-seed" id="ltrnDevSeed" spellcheck="false" autocomplete="off" aria-label="Seed (decimal or 0x hex)" placeholder="0x…">' +
        '<select class="ltrn-dev-diff" id="ltrnDevDiff" aria-label="Difficulty">' + DIFF.map(function (d, i) { return '<option value="' + i + '">' + d + "</option>"; }).join("") + "</select>" +
        '<button class="chip" id="ltrnDevSeedGo">run</button>', "ltrnDevSeedNow") +
      row("Set best to 0", "Infinite Light's best run back to 0 at every difficulty, to see a first new best again. Mazes cleared stay.", '<button class="chip" id="ltrnDevBest0">set to 0</button>');
    const body = document.querySelector("#settings .panel-body");
    if (body) body.appendChild(sec);
    const backBtn = sec.querySelector("#ltrnDevBack"), snapEl = sec.querySelector("#ltrnDevSnap"), nowEl = sec.querySelector("#ltrnDevNow");
    const seedIn = sec.querySelector("#ltrnDevSeed"), diffIn = sec.querySelector("#ltrnDevDiff"), seedNow = sec.querySelector("#ltrnDevSeedNow");
    seedIn.parentNode.classList.add("two");
    const hex = function (n) { return "0x" + ("0000000" + (n >>> 0).toString(16)).slice(-8); };
    /* "0x1f2e3d4c" or "123456": a 32-bit seed, or null */
    function parseSeed(v) {
      v = String(v || "").trim();
      const n = /^0x[0-9a-f]{1,8}$/i.test(v) ? parseInt(v.slice(2), 16) : /^\d{1,10}$/.test(v) ? Number(v) : NaN;
      return n >= 0 && n <= 0xFFFFFFFF ? n >>> 0 : null;
    }

    function paintPanel() {
      const s = readSnap();
      nowEl.textContent = "saves to " + DEV_KEY + " · now " + summary(api.S());
      backBtn.disabled = !s;
      snapEl.textContent = s ? "Back to how it was before the last reset, unlock all or set best to 0: " + summary(s) + "."
        : "No snapshot yet. Reset, unlock all and set best to 0 take one first.";
      const last = api.G.lastSeed;
      seedNow.textContent = (last === null ? "No run from a seed yet this session." : "Last run: seed " + hex(last) + " (" + last + "), " + DIFF[api.G.lastSeedDiff] + ".") +
        " Type a seed, decimal or 0x hex, to play the run made from it at that difficulty: the same seed makes the same mazes on any screen" +
        " (tools/infinite-check.js runs 20260101 easy, 11011 medium, 6006 hard). A normal run plays mazes made ahead, each from a fresh seed of its own, so it has none.";
      if (!seedIn.value) {
        if (last !== null) seedIn.value = hex(last);
        diffIn.value = String(last !== null ? api.G.lastSeedDiff : api.S().inf.diff);
      }
    }

    /* ---------------- actions ---------------- */
    sec.querySelector("#ltrnDevUnlock").addEventListener("click", function () {
      confirmCard("Unlock everything?", "Every level is unlocked and cleared with three rainbow stars. Current progress is snapshotted first, so it can be put back.",
        "unlock all", function () { snapshot(); apply(rainbow(), true); });
    });
    sec.querySelector("#ltrnDevReset").addEventListener("click", function () {
      confirmCard("Reset to a fresh game?", "Only level 01 stays unlocked, with no stars and no tries; Infinite Light has no runs, measures its targets again and makes its mazes from nothing. Current progress is snapshotted first, so it can be put back.",
        "reset", function () { snapshot(); api.forgetMazes(); apply(fresh(), true); });
    });
    function runSeed() {
      const n = parseSeed(seedIn.value);
      seedIn.setAttribute("aria-invalid", n === null ? "true" : "false");
      if (n !== null) api.launchInf(n, +diffIn.value);
    }
    sec.querySelector("#ltrnDevSeedGo").addEventListener("click", runSeed);
    seedIn.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); runSeed(); } });
    seedIn.addEventListener("input", function () { seedIn.removeAttribute("aria-invalid"); });
    sec.querySelector("#ltrnDevBest0").addEventListener("click", function () {
      confirmCard("Set the best to 0?", "Infinite Light's best runs (" + api.S().inf.best.join(" / ") + ") go back to 0. Current progress is snapshotted first, so it can be put back.",
        "set to 0", function () { snapshot(); const p = current(); p.inf.best = [0, 0, 0]; apply(p, true); });
    });
    backBtn.addEventListener("click", function () {
      const s = readSnap(); if (!s) return;
      confirmCard("Put progress back?", "Restores " + summary(s) + ", exactly as it was right before the last reset, unlock all or set best to 0. Current progress is replaced.",
        "put back", function () {
          const snap = readSnap(); if (!snap) return;
          lsDel(SNAP_KEY);
          apply({ unlocked: snap.unlocked, sel: snap.sel, rec: snap.rec, inf: snap.inf }, true);
        });
    });
    /* progress changes while playing, so refresh the panel whenever Settings opens (its chip, or the home flag) */
    Array.prototype.forEach.call(document.querySelectorAll('[data-go="settings"], #homeFlag'), function (b) { b.addEventListener("click", paintPanel); });

    /* ---------------- soundtrack player ----------------
       A screen of its own (from the developer section) to listen to every track outside a run: the home track and the
       three level tracks (Infinite Light plays those too), each with its theme's key and instruments, a map of its bars
       (height = energy, a dot where a section starts; click a bar to play from it), and mutes per part (a channel's role
       in js/themes.js, and remix: the remix layer and the sections' filter sweeps), so one part can be judged with the
       rest out of the way. A mute plays the track again from the current beat without that part (MUSIC.play's opt).
       Every track loops; what happens at the end of a whole loop is up to the end chip (stop, repeat, next). Each track
       plays as a copy of its theme, so the game's own music cue never mistakes it for its home track: closing the
       screen goes back to Settings and starts the home track again. */
    const NOTE = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
    const TRACKS = [{ k: "home", T: Object.assign({}, THEMES.home), tag: "home screen · loops" }].concat(THEMES.tracks.map(function (T, i) {
      return { k: "lv " + (i + 1), T: Object.assign({}, T), tag: "level track " + (i + 1) + " of 3 · levels and infinite light · loops" };
    }));
    const PARTS = ["lead", "answer", "harmony", "bass", "drums", "fx", "remix"];
    /* a theme's instruments by role: "rhodes (epiano)" */
    function roleList(T, r) { return Object.keys(T.channels).filter(function (k) { return T.channels[k].role === r; }).map(function (k) { const c = T.channels[k], ins = c.tone || c.synth || c.drum; return ins === k ? k : k + " (" + ins + ")"; }); }
    const song = function (t) { return t.S || (t.S = MUSIC.makeSong(t.T)); };
    const clock = function (sec) { const s = Math.max(0, Math.floor(sec)); return Math.floor(s / 60) + ":" + pad2(s % 60); };
    const P = { i: 0, playing: false, from: 0, loops: 0, muted: {}, end: "stop", raf: 0 };
    const ENDS = ["stop", "repeat", "next"];
    const snd = document.createElement("section");
    snd.id = "ltrnDevSnd"; snd.className = "screen paper";
    snd.innerHTML =
      '<div class="col"><div class="panel-head"><h2 class="panel-title">Soundtracks</h2><button class="chip" id="ltrnDevSndClose">close</button></div>' +
      '<div class="panel-body"><div class="ltrn-dev-snd-now">' +
        '<span class="tag" id="ltrnDevSndTag"></span><div class="ltrn-dev-snd-name" id="ltrnDevSndName"></div>' +
        '<div class="ltrn-dev-snd-spec" id="ltrnDevSndSpec"></div>' +
        '<div class="ltrn-dev-snd-map" id="ltrnDevSndMap" title="click a bar to play from it"></div>' +
        '<div class="ltrn-dev-snd-pos" id="ltrnDevSndPos"></div>' +
        '<div class="ltrn-dev-snd-ctl"><button class="chip" id="ltrnDevSndPrev">prev</button><button class="chip solid" id="ltrnDevSndPlay">play</button>' +
          '<button class="chip" id="ltrnDevSndNext">next</button><button class="chip" id="ltrnDevSndEnd"></button></div>' +
        '<div class="ltrn-dev-snd-ctl"><span class="tag">mute</span>' + PARTS.map(function (p) { return '<button class="chip" aria-pressed="false" data-part="' + p + '">' + p + "</button>"; }).join("") + "</div>" +
      '</div><div class="ltrn-dev-snd-list" id="ltrnDevSndList"></div></div></div>';
    document.body.insertBefore(snd, document.getElementById("hud"));
    const $s = function (id) { return snd.querySelector("#" + id); };
    const mapEl = $s("ltrnDevSndMap"), posEl = $s("ltrnDevSndPos"), playBtn = $s("ltrnDevSndPlay"), endBtn = $s("ltrnDevSndEnd"), listEl = $s("ltrnDevSndList");
    listEl.innerHTML = TRACKS.map(function (t, i) {
      const T = t.T;
      return '<button class="ltrn-dev-snd-row" data-i="' + i + '"><b>' + t.k + "</b><span>" + T.name + "</span><i>" +
        T.bpm + " bpm · " + NOTE[T.tonic % 12] + " " + T.scale + " · " + (roleList(T, "lead").join(", ") || "no lead") + "</i></button>";
    }).join("");

    function audio() {
      if (!MUSIC.ctx) { if (!MUSIC.init()) return false; MUSIC.setVol(api.S().music); }
      MUSIC.resume(); return true;
    }
    function play(i, beat) {
      if (!audio()) return;
      P.i = (i + TRACKS.length) % TRACKS.length; P.playing = true; P.from = 0;
      const t = TRACKS[P.i], fb = Math.max(0, beat || 0);
      P.loops = Math.floor(fb / song(t).cycle);
      MUSIC.play(t.T, 0.05, { at: fb, mute: Object.assign({}, P.muted) });
      paintTrack();
    }
    function stopPlay() { if (P.playing) MUSIC.stop(.25); P.playing = false; P.from = 0; paintPos(); playBtn.textContent = "play"; }
    /* the beat playing (counted from the loop's first pass), or where play will start */
    function here() { const inf = P.playing ? MUSIC.info() : null; return Math.max(0, inf ? inf.beat : P.from); }
    function markAt(S, bar) { let mk = S.marks[0]; for (const m of S.marks) if (m.bar <= bar) mk = m; else break; return mk; }
    function paintTrack() {
      const t = TRACKS[P.i], S = song(t), T = t.T, list = [];
      $s("ltrnDevSndTag").textContent = t.tag;
      $s("ltrnDevSndName").textContent = T.name;
      /* its tempo, key and scale, instruments by role, and the rest of its mix */
      list.push(T.bpm + " bpm", NOTE[T.tonic % 12] + " " + T.scale);
      PARTS.forEach(function (r) { const l = roleList(T, r); if (l.length) list.push(r + " " + l.join(", ")); });
      list.push("remix from each section's energy", "reverb " + (T.reverb && T.reverb.seconds || 2.4) + " s" + (T.swing ? " · swing " + T.swing : ""), "level " + T.level,
        (S.passes > 1 ? S.passes + " passes of " + S.bars / S.passes + " bars" : S.bars + " bars") + ", " + clock(S.seconds) + " a loop");
      $s("ltrnDevSndSpec").textContent = list.join(" · ");
      paintMap();
      Array.prototype.forEach.call(listEl.children, function (el, k) { el.classList.toggle("on", k === P.i); });
      playBtn.textContent = P.playing ? "stop" : "play";
      paintPos();
    }
    /* the bar map: every bar of the loop (all its passes) */
    let lastBar = -1;
    function paintMap() {
      const S = song(TRACKS[P.i]), starts = {};
      S.marks.forEach(function (m) { starts[m.bar] = m; });
      let h = "";
      for (let b = 0; b < S.bars; b++) {
        const mk = markAt(S, b);
        h += '<i data-bar="' + b + '" class="' + (starts[b] ? "sec" : "") + '" style="height:' + (18 + S.energy[b] * 20) + '%" title="bar ' + (b + 1) + " · " + mk.name +
          " (pass " + (mk.pass + 1) + ") · energy " + S.energy[b] + '"></i>';
      }
      mapEl.innerHTML = h;
      lastBar = -1;
    }
    function paintPos() {
      const S = song(TRACKS[P.i]), b = here(), inLoop = b % S.cycle, bar = Math.min(S.bars - 1, Math.floor(inLoop / 4)), mk = markAt(S, bar);
      posEl.textContent = "bar " + pad2(bar + 1) + " / " + S.bars + " · " + mk.name + " · pass " + (mk.pass + 1) + " / " + S.passes + " · " + clock(inLoop * S.spb) + " / " + clock(S.seconds) +
        " · energy " + S.energy[bar] + (b >= S.cycle ? " · loop " + (Math.floor(b / S.cycle) + 1) : "") + (P.playing ? "" : " · stopped");
      if (bar !== lastBar || !P.playing) {
        lastBar = bar;
        Array.prototype.forEach.call(mapEl.children, function (el, k) { el.classList.toggle("on", k === bar && (P.playing || P.from > 0)); });
      }
    }
    function tick() {
      P.raf = requestAnimationFrame(tick);
      if (!P.playing) return;
      const t = TRACKS[P.i], S = song(t);
      if (MUSIC.current !== t.T) { stopPlay(); return; }   /* something else took the music over */
      const loops = Math.floor(here() / S.cycle);
      if (loops > P.loops) {
        P.loops = loops;
        if (P.end === "next") { play(P.i + 1, 0); return; }
        if (P.end === "stop") { stopPlay(); return; }
      }
      paintPos();
    }
    function paintEnd() { endBtn.textContent = "at end: " + P.end; }
    function openSnd() {
      if (P.raf) return;
      api.show(""); snd.classList.add("on", "enter");
      MUSIC.stop(.3); P.playing = false; P.from = 0;
      paintEnd(); paintTrack(); tick();
    }
    function closeSnd() {
      if (!P.raf) return;
      cancelAnimationFrame(P.raf); P.raf = 0;
      if (P.playing) MUSIC.stop(.2);
      P.playing = false;
      snd.classList.remove("on", "enter"); api.show("settings"); api.homeMusic(); paintPanel();
    }
    $s("ltrnDevSndClose").addEventListener("click", closeSnd);
    playBtn.addEventListener("click", function () { if (P.playing) stopPlay(); else play(P.i, P.from); });
    $s("ltrnDevSndPrev").addEventListener("click", function () { if (P.playing) play(P.i - 1, 0); else { P.i = (P.i + TRACKS.length - 1) % TRACKS.length; P.from = 0; paintTrack(); } });
    $s("ltrnDevSndNext").addEventListener("click", function () { if (P.playing) play(P.i + 1, 0); else { P.i = (P.i + 1) % TRACKS.length; P.from = 0; paintTrack(); } });
    endBtn.addEventListener("click", function () { P.end = ENDS[(ENDS.indexOf(P.end) + 1) % ENDS.length]; paintEnd(); });
    listEl.addEventListener("click", function (e) { const r = e.target.closest("[data-i]"); if (r) play(+r.dataset.i, 0); });
    mapEl.addEventListener("click", function (e) {
      const el = e.target.closest("[data-bar]"); if (!el) return;
      const bar = +el.dataset.bar, S = song(TRACKS[P.i]);
      /* while it plays, the same bar in the loop that is playing now */
      if (P.playing) play(P.i, Math.floor(here() / S.cycle) * S.cycle + bar * 4); else { P.from = bar * 4; paintPos(); }
    });
    Array.prototype.forEach.call(snd.querySelectorAll("[data-part]"), function (b) {
      b.addEventListener("click", function () {
        const p = b.dataset.part; P.muted[p] = !P.muted[p]; b.setAttribute("aria-pressed", P.muted[p] ? "true" : "false");
        if (P.playing) play(P.i, here());
      });
    });
    /* keys while the screen is up: space plays / stops, ← → change track, Esc closes */
    window.addEventListener("keydown", function (e) {
      if (!P.raf || api.G.cardUp) return;
      if (e.code === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); closeSnd(); }
      else if (e.code === "Space") { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) playBtn.click(); }
      else if (e.code === "ArrowLeft") { e.preventDefault(); $s("ltrnDevSndPrev").click(); }
      else if (e.code === "ArrowRight") { e.preventDefault(); $s("ltrnDevSndNext").click(); }
    }, true);
    const sndRow = document.createElement("div");
    sndRow.innerHTML = row("Soundtracks", "Listen to every track outside a run, the home track and the three level tracks: its theme, a map of its bars to jump around in, and mutes per part.",
      '<button class="chip" id="ltrnDevSndOpen">open</button>');
    sec.appendChild(sndRow.firstChild);
    sec.querySelector("#ltrnDevSndOpen").addEventListener("click", openSnd);

    /* ---------------- default developer state ---------------- */
    if (lsGet(DEV_KEY) === null) apply(rainbow(), false);
    else paintPanel();
  };
})();
