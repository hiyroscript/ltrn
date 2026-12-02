/* ---- game.js ----
   ============================================================================
   GAME: saved progress, screens (home, Settings, Levels), the overlay cards (pause, cleared, new obstacle, a run's
   summary), the HUD, input (swipes, arrow keys / WASD) and the turn loop; and Infinite Light: its card and difficulty
   slider on the home screen, the mazes being made for it (by GEN.make, js/gen.js, in a worker: js/gen-worker.js) and
   its runs. UI behaviour follows hiyroscript/shkr: the same screens, cards, wipe, hold-to-confirm buttons and arming
   delay.
   Every move goes through RULES.move (js/rules.js), the same function the solver (js/gen.js) plays.
   ========================================================================== */
(function () {
  "use strict";
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  const pad2 = function (n) { return (n < 10 ? "0" : "") + n; };
  const now = function () { return performance.now() / 1000; };
  const esc = function (v) { return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  /* every player-visible string comes from js/i18n.js (README: Languages); levels.js keeps its English names as data */
  const I = window.I18N, t = I.t, tn = I.tn;
  const lvName = function (n) { return t("level." + n + ".name"); };
  const obName = function (o) { return t("obstacle." + o.k + ".name"); };
  const dname = function (d) { return d === 2 ? t("inf.hard") : d === 1 ? t("inf.medium") : t("inf.easy"); };
  /* an Infinite Light maze's name: GEN.name makes it in English from two word lists (js/gen.js); shown word by word in
     the current language (inf.mazeName puts them in its order), with the number a rare fallback name ends in */
  const mzName = function (name) {
    const w = String(name).split(" "), a = "maze.a." + w[0], b = "maze.b." + w[1], has = function (k) { return Object.prototype.hasOwnProperty.call(I.STR.en, k); };
    if (w.length < 2 || !has(a) || !has(b)) return String(name);
    return t("inf.mazeName", { a: t(a), b: t(b) }) + (w.length > 2 ? " " + w.slice(2).join(" ") : "");
  };
  const R = RULES, N = LEVELS.length;
  const TOUCH = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  const RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const KDIR = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };

  /* ---------------- saved state ----------------
     sel: the level on the home card; unlocked: the highest level open; rec[n]: { d: cleared, s: best stars (4 = rainbow),
     b: fewest cells filled, t: attempts }; shake and cards: the two settings. inf: Infinite Light's { diff: the
     slider's stop (0 easy, 1 medium, 2 hard), best[diff]: most mazes cleared in one run, total[diff]: mazes cleared
     ever }; tg[diff]: the difficulty's target as measured from its level (GEN.target), kept so it needn't be measured
     again (it is checked against the level, GEN.levelKey); pre[diff]: mazes made and not played yet, so the next visit
     starts with one ready (dropped if the level they were aimed at has changed). A save from before Infinite Light loads
     with no runs. music: the Music slider's volume (0..1); a save from before it loads with the default. lang: the
     language the player picked (a js/i18n.js code), null until they pick one (then the browser's language is used).
     The key can be overridden (README: Builds): the developer build saves under its own, never touching a player's. */
  const KEY = (window.LTRN_DEV && window.LTRN_DEV.saveKey) || "lightstranslocation.v1";
  const DEFAULTS = { music: 0.8, shake: true, cards: true, lang: null, sel: 1, unlocked: 1, rec: {}, inf: { diff: 0, best: [0, 0, 0], total: [0, 0, 0] }, tg: [null, null, null], pre: [[], [], []] };
  let S = loadState();
  function loadState() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { raw = {}; }
    const o = {};
    for (const k in DEFAULTS) o[k] = raw[k] !== undefined && raw[k] !== null ? raw[k] : JSON.parse(JSON.stringify(DEFAULTS[k]));
    o.unlocked = Math.max(1, Math.min(N, o.unlocked | 0 || 1)); o.sel = Math.max(1, Math.min(N, o.sel | 0 || 1));
    if (typeof o.rec !== "object" || !o.rec) o.rec = {};
    o.shake = o.shake !== false; o.cards = o.cards !== false;
    if (!I.has(o.lang)) o.lang = null;     /* not chosen yet (or a code we don't have): the browser's language is used */
    o.music = typeof o.music === "number" && isFinite(o.music) ? Math.max(0, Math.min(1, o.music)) : DEFAULTS.music;
    o.inf = infState(o.inf);
    if (!Array.isArray(o.tg) || o.tg.length !== 3) o.tg = [null, null, null];
    if (!Array.isArray(o.pre) || o.pre.length !== 3) o.pre = [[], [], []];
    o.pre = o.pre.map(function (a) { return Array.isArray(a) ? a.filter(function (m) { return m && Array.isArray(m.map) && typeof m.sol === "string" && m.sig; }) : []; });
    return o;
  }
  function infState(v) {
    v = v && typeof v === "object" ? v : {};
    const three = function (a) { return [0, 1, 2].map(function (i) { return Math.max(0, (Array.isArray(a) ? a[i] : 0) | 0); }); };
    return { diff: Math.max(0, Math.min(2, v.diff | 0)), best: three(v.best), total: three(v.total) };
  }
  function saveState() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function rec(n) { return S.rec[n] || (S.rec[n] = { d: false, s: 0, b: 0, t: 0 }); }
  function starsHTML(v, cls) {
    let h = '<div class="stars' + (cls ? " " + cls : "") + '">';
    for (let i = 0; i < 3; i++) h += '<i class="star' + (v === 4 ? " rb" : i < v ? " on" : "") + '"></i>';
    return h + "</div>";
  }

  /* ---------------- levels ---------------- */
  const cache = {};
  function getL(n) { return cache[n] || (cache[n] = R.compile(LEVELS[n - 1])); }
  function obstacleOf(n) { for (const o of OBSTACLES) if (o.lv === n) return o; return null; }

  /* mode: home, launch, intro (an obstacle card), play, won, inter (between two mazes of a run), over (a run's summary);
     inf: the Infinite Light run being played (null in a level) */
  const G = { mode: "home", n: 1, L: null, st: null, tryN: 1, queue: null, cardUp: false, endAt: 0, ending: null, hintOn: false, inf: null,
    lastSeed: null, lastSeedDiff: 0 };
  /* the maze being played: a level's definition, or the run's current maze */
  function curDef() { return G.inf ? G.inf.def : LEVELS[G.n - 1]; }

  /* ---------------- music ----------------
     js/music.js plays the themes of js/themes.js: THEMES.home on the home screen and its panels (Levels and Settings
     keep it going), and one of the three level tracks (THEMES.tracks) from the moment a level starts: startLevel (Play,
     "next level", "replay") and each maze of an Infinite Light run (its launch, "again", and each maze after one is
     cleared). The track is picked at random among the two that didn't just play, so consecutive levels always change,
     and it loops for as long as that level is played: a death, getting stuck and every restart (beginRun) leave it
     playing straight through. Going home, or the end of a run, crossfades back to the home track. A pause (its card, or
     a hidden tab) suspends the music, and the cleared card ducks it. Browsers allow sound only after a gesture, so audio
     is unlocked by the first tap or key (audioGesture); until then `want` remembers what should be playing. */
  const FADE_HOME = 0.8, FADE_LEVEL = 0.6;
  let audioOn = false, want = null, lastTrack = -1;
  function music(T, f) { want = T; if (MUSIC.ctx) MUSIC.play(T, f); }
  function homeMusic() { MUSIC.duck(false); music(THEMES.home, FADE_HOME); }
  function levelMusic() {
    const others = [];
    for (let i = 0; i < THEMES.tracks.length; i++) if (i !== lastTrack) others.push(i);
    const i = others[Math.floor(Math.random() * others.length)], from = MUSIC.current || want;
    lastTrack = i;
    MUSIC.duck(false);
    music(THEMES.tracks[i], !from || from === THEMES.home ? FADE_HOME : FADE_LEVEL);
  }
  /* the pause card is up (the music stays suspended until it goes) */
  function paused() { return G.cardUp && G.mode === "play"; }
  function audioGesture() {
    if (!MUSIC.ctx) { if (!MUSIC.init()) return; MUSIC.setVol(S.music); }
    if (!paused() && !document.hidden) MUSIC.resume();
    if (!audioOn) { audioOn = true; Promise.resolve(MUSIC.resume()).then(firstMusic); }
  }
  /* once audio runs, what should be playing starts (the home track, on the home screen); not if that first gesture
     launched a level (it is starting its own track under the wipe) */
  function firstMusic() {
    if (!MUSIC.ctx || MUSIC.current || !want || G.mode === "launch") return;
    MUSIC.play(want, 0.3);
    if (paused() || document.hidden) MUSIC.suspend();
  }
  document.addEventListener("pointerdown", audioGesture, { capture: true });
  document.addEventListener("keydown", audioGesture, { capture: true });

  /* ---------------- canvas views ---------------- */
  const cv = $("#cv");
  const view = RENDER.create(cv);           /* the game */
  const homeView = RENDER.create(cv, { maxCell: 44 });   /* the home screen's demo, on the same canvas */

  /* ---------------- screens ---------------- */
  const SCREENS = ["home", "settings", "levels"];
  function show(id) {
    SCREENS.forEach(function (s) { const el = document.getElementById(s); el.classList.toggle("on", s === id); el.classList.remove("enter"); });
    const el = document.getElementById(id);
    if (el) { void el.offsetWidth; el.classList.add("enter"); }
    if (id === "levels") paintLevels();
    if (id === "home") { paintHome(true); paintInf(true); layoutHome(); mkWant(S.inf.diff); }
    if (id === "settings") paintSettings(); else closeLang(false);
  }
  function panelOn() { for (const id of ["settings", "levels"]) if (document.getElementById(id).classList.contains("on")) return id; return ""; }
  $$("[data-go]").forEach(function (b) { b.addEventListener("click", function () { show(b.dataset.go); }); });

  /* ---------------- cards ---------------- */
  const overlay = $("#overlay"), cardEl = $("#card");
  let cardActs = [], cardStop = null, cardFade = 0;
  /* a card's buttons take a press only once it has been up CARD_ARM s, and only a press that started then: a swipe
     that ends as a card comes up never lands on one of its buttons */
  const CARD_ARM = 0.45, CARD_ARM_AUTO = 0.8;
  let cardAt = -1e9, cardDown = -1e9, armT = 0, cardArm = CARD_ARM;
  /* a hold button (a run's quit, a results card's home) takes no click, only a press held HOLD s */
  const HOLD = 0.6;
  let hold = null;
  function holdStart(b, key) {
    const a = cardActs[+b.dataset.act];
    if (hold || !a || !a.hold || !G.cardUp || now() - cardAt < cardArm) return false;
    b.style.setProperty("--hold", HOLD + "s"); b.classList.add("holding");
    hold = { b: b, key: key, tm: setTimeout(function () { hold = null; b.classList.remove("holding"); a.fn(); }, HOLD * 1000) };
    return true;
  }
  function holdEnd(key) {
    if (!hold || (key !== undefined && hold.key !== key)) return;
    clearTimeout(hold.tm); hold.b.classList.remove("holding"); hold = null;
  }
  /* o: cls, eyebrow, title, accent (a colour under the title), body, stars, stats, html, acts [{ t, solid, danger, hold, fn }],
     pv (a preview canvas above the eyebrow; the text is its label), open (called with the card element; may return a
     stop function), arm */
  function showCard(o) {
    stopCard(); clearTimeout(cardFade); holdEnd();
    if (overlay.classList.contains("out")) clearCard();
    let html = "";
    if (o.pv) html += '<div class="pv"><canvas role="img" aria-label="' + o.pv + '"></canvas></div>';
    if (o.eyebrow) html += '<div class="eyebrow">' + o.eyebrow + "</div>";
    if (o.title) html += "<h2" + (o.accent ? ' class="accent" style="--hz:' + o.accent + '"' : "") + ">" + o.title + "</h2>";
    if (o.stars !== undefined) html += starsHTML(o.stars, "big");
    if (o.body) html += "<p>" + o.body + "</p>";
    if (o.stats) { html += '<div class="stat-row">'; o.stats.forEach(function (s) { html += "<div><b>" + s[0] + "</b><span>" + s[1] + "</span></div>"; }); html += "</div>"; }
    if (o.after) html += o.after;
    html += '<div class="acts">';
    (o.acts || []).forEach(function (a, i) {
      html += '<button class="chip' + (a.solid ? " solid" : "") + (a.danger ? " danger" : "") + (a.hold ? " hold" : "") + '" data-act="' + i + '"' +
        (a.hold ? ' aria-label="' + esc(t("card.holdAria", { name: a.t })) + '"><span>' + a.t + '</span><small aria-hidden="true">' + esc(t("card.hold")) + '</small><i class="fill" aria-hidden="true"></i>' : ">" + a.t) + "</button>";
    });
    html += "</div>";
    cardEl.innerHTML = html; cardEl.className = "card arming" + (o.cls ? " " + o.cls : ""); cardActs = o.acts || []; overlay.classList.add("on"); G.cardUp = true;
    cardAt = now(); cardArm = o.arm || CARD_ARM; clearTimeout(armT); armT = setTimeout(function () { cardEl.classList.remove("arming"); }, cardArm * 1000);
    cardEl.style.animation = "none"; void cardEl.offsetWidth; cardEl.style.animation = "";
    if (o.stars !== undefined) $$(".stars.big .star", cardEl).forEach(function (el, i) { setTimeout(function () { el.classList.add("pop"); }, 260 + i * 280); });
    if (o.open) cardStop = o.open(cardEl) || null;
  }
  function hideCard(fade) {
    stopCard(); holdEnd(); cardActs = []; G.cardUp = false; clearTimeout(cardFade);
    if (fade === true && overlay.classList.contains("on")) { overlay.classList.add("out"); cardFade = setTimeout(clearCard, 200); }
    else clearCard();
  }
  function stopCard() { if (cardStop) { const f = cardStop; cardStop = null; f(); } }
  function clearCard() { overlay.classList.remove("on", "out"); cardEl.innerHTML = ""; }
  overlay.addEventListener("pointerdown", function () { cardDown = now(); }, true);
  overlay.addEventListener("click", function (e) {
    const b = e.target.closest("[data-act]"); if (!b || b.classList.contains("hold")) return;
    if (now() - cardAt < cardArm || (e.detail !== 0 && cardDown < cardAt + cardArm)) return;
    const a = cardActs[+b.dataset.act];
    if (a && a.fn) a.fn();
  });
  cardEl.addEventListener("pointerdown", function (e) {
    const b = e.target.closest(".hold[data-act]"); if (!b || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (holdStart(b, "p" + e.pointerId)) try { b.setPointerCapture(e.pointerId); } catch (err) {}
  });
  ["pointerup", "pointercancel"].forEach(function (k) { window.addEventListener(k, function (e) { holdEnd("p" + e.pointerId); }, true); });

  /* ---------------- home ---------------- */
  /* a title, letter by letter: each word kept whole (no-wrap), except Chinese and Japanese, which can break anywhere,
     and a hyphenated word, which may break after its hyphens. A katakana word (\u30a4\u30f3\u30d5\u30a3\u30cb\u30c3\u30c8\u30fb\u30e9\u30a4\u30c8) is kept whole
     too, breaking only after its \u30fb (one letter per span would otherwise let it break anywhere, even before a small \u30c3) */
  const HAN = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/, KANA = /^[\u30a0-\u30ff]+$/;
  function setLetters(el, text) {
    el.innerHTML = ""; el.style.fontSize = ""; el.style.maxWidth = "";
    text.split(" ").forEach(function (word, wi, arr) {
      let i = 0;
      word.replace(/[-\u30fb]/g, "$&\u0000").split("\u0000").forEach(function (part) {
        const cjk = HAN.test(part) && !KANA.test(part);
        const w = document.createElement("span"); w.style.whiteSpace = cjk ? "normal" : "nowrap"; w.style.animation = "none";
        Array.from(part).forEach(function (ch) { const s = document.createElement("span"); s.textContent = ch; s.style.animationDelay = (wi * 0.12 + i++ * 0.03) + "s"; w.appendChild(s); });
        el.appendChild(w);
      });
      if (wi < arr.length - 1) el.appendChild(document.createTextNode(" "));
    });
    fitTitle(el);
  }
  /* a word longer than the title's 13ch (a long German compound) may use the whole card, and if it is longer than
     that too, the title shrinks until it fits. (13ch scales with the font, so shrinking alone would never help.)
     Chinese and Japanese parts can break anywhere, so only no-wrap words count. English titles never get here. */
  function fitTitle(el) {
    if (!el) { fitTitle($("#title")); fitTitle($("#infTitle")); fitTitle($("#ilTitle")); return; }
    el.style.fontSize = ""; el.style.maxWidth = "";
    const box = el.closest(".hcard") || el.parentElement, col = box.clientWidth;
    if (!el.clientWidth || !col) return;
    let max = 0;
    for (const c of el.children) if (c.style.whiteSpace === "nowrap") max = Math.max(max, c.getBoundingClientRect().width);
    if (max <= el.clientWidth + 0.5) return;
    el.style.maxWidth = "100%";
    if (max > col) el.style.fontSize = Math.floor(parseFloat(getComputedStyle(el).fontSize) * col / max * 0.97) + "px";
  }
  function paintHome(retitle) {
    const n = S.sel, locked = n > S.unlocked, r = S.rec[n] || { d: false, s: 0, b: 0, t: 0 };
    $("#lvTag").textContent = t("game.level", { n: pad2(n) }) + (locked ? "  ·  " + t("home.locked") : "");
    if (retitle) setLetters($("#title"), lvName(n));
    $("#title").style.opacity = locked ? 0.28 : 1;
    $("#homeStars").innerHTML = locked ? "" : starsHTML(r.d ? r.s : 0).replace(/^<div class="stars">|<\/div>$/g, "");
    $("#homeStars").style.visibility = locked ? "hidden" : "visible";
    $("#startOrb").classList.toggle("locked", locked);
    $("#startOrb").setAttribute("aria-label", locked ? t("aria.locked") : t("aria.playLevel", { n: n }));
    $("#startLbl").textContent = locked ? t("home.locked") : r.d ? t("common.replay") + "  ·  " + t("home.best", { n: r.b })
      : r.t ? t("home.play") + "  ·  " + t("game.try", { n: r.t + 1 }) : t("home.play");
    $("#prevBtn").disabled = n <= 1; $("#nextBtn").disabled = n >= N;
    let done = 0; for (let i = 1; i <= N; i++) if (S.rec[i] && S.rec[i].d) done++;
    $("#railFill").style.width = (done / N * 100) + "%";
    $("#progTag").textContent = pad2(n) + " / " + N;
  }
  function browse(d) {
    const n = Math.max(1, Math.min(N, S.sel + d)); if (n === S.sel) return;
    S.sel = n; saveState(); paintHome(true);
  }
  $("#prevBtn").addEventListener("click", function () { browse(-1); });
  $("#nextBtn").addEventListener("click", function () { browse(1); });

  /* Infinite Light's card: the title, the best run at the slider's difficulty, its orb and the slider */
  function paintInf(retitle) {
    const d = S.inf.diff, b = S.inf.best[d];
    if (retitle) setLetters($("#infTitle"), t("inf.title"));
    /* one span: .best is a flex box, which would drop the spaces round the <b> */
    $("#infBest").innerHTML = "<span>" + (b ? esc(t("inf.best")) + " &nbsp;·&nbsp; " + tn("inf.mazes", b, { n: "<b>" + b + "</b>" }) : esc(t("inf.none"))) + "</span>";
    $("#diffLbl").textContent = dname(d);
    $("#infOrb").setAttribute("aria-label", t("inf.aria.play", { name: dname(d) }));
  }

  /* ---------------- the difficulty slider ----------------
     Three stops (easy, medium, hard) under Infinite Light's orb. Its thumb is a face drawn here in SVG that gets more
     and more cross the further right it goes: its colour, brows, eyes and mouth all follow the thumb's position p
     (0..1) continuously between three faces (FACES): grinning with happy closed eyes at easy, grimacing with round
     eyes, raised brows and clenched teeth at medium, red with a frown, narrowed eyes and brows in a V at hard. It
     follows the finger or the mouse while dragged and eases into the nearest stop when let go, with a little squash as
     it lands and a shake when it lands on hard (neither with reduced motion). A tap on the track sends it there; arrow
     keys, Page Up / Down, Home and End move it while it has the focus. */
  const FACES = [
    { top: [255, 226, 110], bot: [246, 174, 40], ink: [104, 64, 4], brow: 0, bIn: 25, bOut: 27, bArc: 2, eY: 41, eW: 9.5, eT: -13, eB: -6.2, tilt: 0, shine: 0,
      mW: 25, mY: 60, mC: -5, mT: 4, mB: 25, mK: 0.62, teeth: 0.3, lines: 0 },
    { top: [255, 226, 110], bot: [246, 174, 40], ink: [92, 58, 6], brow: 1, bIn: 18, bOut: 24, bArc: 3, eY: 41, eW: 7.4, eT: -10, eB: 10, tilt: 0, shine: 1,
      mW: 28, mY: 67, mC: 0, mT: -9, mB: 9, mK: 1, teeth: 1, lines: 1 },
    { top: [222, 50, 42], bot: [248, 118, 44], ink: [62, 10, 6], brow: 1, bIn: 37, bOut: 25, bArc: -1.5, eY: 45, eW: 8.6, eT: -3.6, eB: 3.6, tilt: 4.2, shine: 0.3,
      mW: 17, mY: 77, mC: 4, mT: -11, mB: -4.5, mK: 0.62, teeth: 0, lines: 0 }
  ];
  const smooth = function (t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  function faceAt(p) {
    const t = Math.max(0, Math.min(1, p)) * 2, i = Math.min(1, Math.floor(t)), u = smooth(t - i), a = FACES[i], b = FACES[i + 1], o = {};
    for (const k in a) o[k] = Array.isArray(a[k]) ? a[k].map(function (v, j) { return v + (b[k][j] - v) * u; }) : a[k] + (b[k] - a[k]) * u;
    return o;
  }
  const rgb = function (c) { return "rgb(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + ")"; };
  const fx = function (v) { return Math.round(v * 100) / 100; };
  function face(svg) {
    svg.innerHTML = '<defs><radialGradient id="faceG" cx="38%" cy="28%" r="80%"><stop offset="0"/><stop offset="1"/></radialGradient>' +
      '<clipPath id="faceM"><path/></clipPath></defs>' +
      '<circle cx="50" cy="50" r="53" fill="#fff"/><circle cx="50" cy="50" r="48" fill="url(#faceG)"/>' +
      '<path class="fb" fill="none" stroke-width="5.4" stroke-linecap="round"/><path class="fb" fill="none" stroke-width="5.4" stroke-linecap="round"/>' +
      '<path class="fe"/><path class="fe"/><circle class="fs" r="2.5" fill="#fff"/><circle class="fs" r="2.5" fill="#fff"/>' +
      '<path class="fm"/><g clip-path="url(#faceM)"><rect class="ft" x="0" width="100" fill="#fff"/><path class="fl" fill="none" stroke-width="2.2"/></g>' +
      '<path class="fo" fill="none" stroke-width="3" stroke-linejoin="round"/>';
    const q = function (s) { return $$(s, svg); }, stops = q("stop"), brows = q(".fb"), eyes = q(".fe"), shines = q(".fs");
    const mouth = q(".fm")[0], clip = q("#faceM path")[0], teeth = q(".ft")[0], lines = q(".fl")[0], outline = q(".fo")[0];
    return function draw(p) {
      const f = faceAt(p), ink = rgb(f.ink);
      stops[0].setAttribute("stop-color", rgb(f.top)); stops[1].setAttribute("stop-color", rgb(f.bot));
      [-1, 1].forEach(function (sd, i) {
        /* sd: -1 the left eye, 1 the right; its inner corner (towards the nose) sinks by tilt when cross */
        const cx = 50 + sd * 16, ox = cx + sd * 10, ix = cx - sd * 9, top = Math.min(f.bIn, f.bOut) - f.bArc;
        brows[i].setAttribute("d", "M" + fx(ox) + " " + fx(f.bOut) + "Q" + fx((ox + ix) / 2) + " " + fx(top) + " " + fx(ix) + " " + fx(f.bIn));
        brows[i].setAttribute("stroke", ink); brows[i].setAttribute("opacity", fx(f.brow));
        const yl = f.eY + (sd > 0 ? f.tilt : 0), yr = f.eY + (sd < 0 ? f.tilt : 0), ym = f.eY + f.tilt / 2, k = f.eW * 0.55;
        eyes[i].setAttribute("d", "M" + fx(cx - f.eW) + " " + fx(yl) + "C" + fx(cx - k) + " " + fx(ym + f.eT) + " " + fx(cx + k) + " " + fx(ym + f.eT) + " " + fx(cx + f.eW) + " " + fx(yr) +
          "C" + fx(cx + k) + " " + fx(ym + f.eB) + " " + fx(cx - k) + " " + fx(ym + f.eB) + " " + fx(cx - f.eW) + " " + fx(yl) + "Z");
        eyes[i].setAttribute("fill", ink);
        shines[i].setAttribute("cx", fx(cx - f.eW * 0.32)); shines[i].setAttribute("cy", fx(ym + f.eT * 0.38)); shines[i].setAttribute("opacity", fx(f.shine));
      });
      const y0 = f.mY + f.mC, k = f.mW * f.mK, d = "M" + fx(50 - f.mW) + " " + fx(y0) + "C" + fx(50 - k) + " " + fx(f.mY + f.mT) + " " + fx(50 + k) + " " + fx(f.mY + f.mT) + " " + fx(50 + f.mW) + " " + fx(y0) +
        "C" + fx(50 + k) + " " + fx(f.mY + f.mB) + " " + fx(50 - k) + " " + fx(f.mY + f.mB) + " " + fx(50 - f.mW) + " " + fx(y0) + "Z";
      mouth.setAttribute("d", d); mouth.setAttribute("fill", ink); clip.setAttribute("d", d);
      outline.setAttribute("d", d); outline.setAttribute("stroke", ink);
      /* the teeth: a band along the top of the grin, the whole of the grimace, gone in the frown */
      const mt = Math.min(y0, f.mY + 0.75 * f.mT + 0.25 * f.mC), mb = Math.max(y0, f.mY + 0.75 * f.mB + 0.25 * f.mC), mid = (mt + mb) / 2;
      teeth.setAttribute("y", fx(mt - 2)); teeth.setAttribute("height", fx(Math.max(0, f.teeth * (mb - mt) + 2 * f.teeth)));
      let ld = "M" + fx(50 - f.mW) + " " + fx(mid) + "H" + fx(50 + f.mW);
      for (let j = -2; j <= 2; j++) ld += "M" + fx(50 + j * f.mW * 0.36) + " " + fx(mt - 2) + "V" + fx(mb + 2);
      lines.setAttribute("d", ld); lines.setAttribute("stroke", ink); lines.setAttribute("stroke-opacity", fx(f.lines));
      return rgb(f.bot.map(function (v, j) { return (v + f.top[j]) / 2; }));
    };
  }
  const slider = (function () {
    const el = $("#diffSl"), svg = $(".face", el), dots = $$(".dsl-track s", el), draw = face(svg);
    let v = S.inf.diff, p = v / 2, to = p, drag = null, sq = 0, sqv = 0, shakeT = -9, raf = 0, last = 0, landing = false;
    function paint() {
      const c = draw(p), t = now() - shakeT, rot = RM || t > 0.5 ? 0 : Math.sin(t * 44) * 9 * (1 - t / 0.5);
      el.style.setProperty("--p", fx(p)); el.style.setProperty("--fc", c);
      svg.style.transform = "rotate(" + fx(rot) + "deg) scale(" + fx(1 + sq * 0.14) + "," + fx(1 - sq * 0.14) + ")";
      dots.forEach(function (d, i) { d.classList.toggle("on", p >= i / 2 - 0.01); });
    }
    function aria() { el.setAttribute("aria-valuenow", v); el.setAttribute("aria-valuetext", dname(v)); }
    function tick() {
      const t = now(), dt = Math.min(0.05, t - last); last = t; raf = 0;
      if (!drag) {
        p += (to - p) * Math.min(1, dt * (RM ? 30 : 16));
        if (Math.abs(to - p) < 0.002) { p = to; if (landing) { landing = false; if (!RM) { sqv = 5.5; if (v === 2) shakeT = t; } } }
      }
      /* the squash: a spring that is kicked as the thumb lands on a stop */
      sqv += (-sq * 260 - sqv * 16) * dt; sq += sqv * dt;
      if (Math.abs(sq) < 0.001 && Math.abs(sqv) < 0.01) { sq = 0; sqv = 0; }
      paint();
      if (drag || p !== to || sq || t - shakeT < 0.5) raf = requestAnimationFrame(tick);
    }
    function go() { if (!raf) { last = now(); raf = requestAnimationFrame(tick); } }
    /* move to stop nv (animated, or at once), and take it as the difficulty */
    function set(nv, animate) {
      nv = Math.max(0, Math.min(2, nv)); to = nv / 2; landing = true;
      if (!animate) { p = to; landing = false; }
      if (nv !== v) { v = nv; S.inf.diff = v; saveState(); aria(); paintInf(false); mkWant(v); }
      go(); paint();
    }
    const at = function (x) { const r = el.getBoundingClientRect(), th = r.height; return Math.max(0, Math.min(1, (x - r.left - th / 2) / Math.max(1, r.width - th))); };
    el.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      /* (the browser gives it the focus itself, so the focus ring shows only for the keyboard) */
      drag = { id: e.pointerId, x: e.clientX, moved: false, from: p, grab: Math.abs(at(e.clientX) - p) < 0.18 };
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
      el.classList.add("drag");
      /* a press on the track away from the thumb: the thumb comes to the finger */
      if (!drag.grab) { to = at(e.clientX); drag.target = true; }
      go();
    });
    el.addEventListener("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      if (Math.abs(e.clientX - drag.x) > 3) drag.moved = true;
      if (drag.grab) p = Math.max(0, Math.min(1, drag.from + (e.clientX - drag.x) / Math.max(1, el.getBoundingClientRect().width - el.getBoundingClientRect().height)));
      else { to = at(e.clientX); p += (to - p) * 0.5; }
      go();
    });
    const end = function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null; el.classList.remove("drag");
      set(Math.round((to !== p && !e.type.endsWith("cancel") ? (p + to) / 2 : p) * 2), true);
    };
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
    el.addEventListener("keydown", function (e) {
      const k = e.key;
      let nv = null;
      if (k === "ArrowLeft" || k === "ArrowDown" || k === "PageDown") nv = v - 1;
      else if (k === "ArrowRight" || k === "ArrowUp" || k === "PageUp") nv = v + 1;
      else if (k === "Home") nv = 0; else if (k === "End") nv = 2;
      if (nv === null) return;
      e.preventDefault(); e.stopPropagation();
      set(nv, true);
    });
    aria(); paint();
    return { set: set, value: function () { return v; }, aria: aria };
  })();

  /* the demo behind the home card: a strip of maze along the bottom where the stickman runs a loop of moves, played
     by the real rules */
  const HD = { L: null, st: null, i: 0, wait: 0.8 };
  function homeDemoReset() {
    HD.L = R.compile(HOME_DEMO); HD.st = R.newState(HD.L); HD.i = 0; HD.wait = 0.9;
    homeView.setLevel(HD.L, HD.st); layoutHome();
  }
  function homeDemoTick(dt) {
    if (homeView.busy()) return;
    HD.wait -= dt; if (HD.wait > 0) return;
    if (HD.st.won || HD.st.dead || HD.i >= HOME_DEMO.loop.length) { homeDemoReset(); return; }
    const d = R.DN.indexOf(HOME_DEMO.loop[HD.i++]);
    const s1 = R.clone(HD.st), ev = R.move(HD.L, s1, d);
    if (ev) { homeView.play(HD.st, ev, s1); HD.st = s1; }
    HD.wait = s1.won ? 1.6 : 0.42;
  }
  function layoutHome() {
    if (!HD.L) return;
    /* the strip's floor row sits just above the footer; the ink of its bottom wall runs on under the footer */
    const W = window.innerWidth, H = window.innerHeight;
    /* on a short screen (a phone on its side) the strip gets smaller, to leave the cards room */
    const cs = Math.min(44, Math.floor(W / (HD.L.W - 0.6)), Math.max(16, Math.floor(H * 0.055)));
    const foot = $("#homeFoot").getBoundingClientRect(), footTop = foot.height ? foot.top : H - 70;
    const y = Math.round(footTop - 6 - (HD.L.H - 1) * cs);
    homeView.setArea({ x: (W - cs * HD.L.W) / 2, y: y, w: cs * HD.L.W, h: cs * HD.L.H });
    document.documentElement.style.setProperty("--demo-h", Math.max(0, H - y - (H - footTop) - 10) + "px");
  }
  function startHome() {
    G.mode = "home"; G.queue = null; G.ending = null; G.inf = null;
    /* (a run from a seed is over: back to making mazes ahead) */
    mkPump();
    $("#hud").classList.remove("on"); hint(false); toast(null); popOff(); interlude(null);
    homeDemoReset();
    homeMusic();
  }

  /* the wipe: a black disc grows from (cx, cy) over the screen; fn runs under it, then it fades. With hold, fn is
     handed a function to call when the wipe may fade (it waits for the next maze of a run) */
  function wipe(cx, cy, fn, hold) {
    const w = $("#wipe"), W = window.innerWidth, H = window.innerHeight;
    const far = Math.max(Math.hypot(cx, cy), Math.hypot(W - cx, cy), Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy));
    w.style.left = (cx - 5) + "px"; w.style.top = (cy - 5) + "px"; w.style.setProperty("--sc", Math.ceil(far / 5) + "");
    w.classList.remove("go", "fade"); void w.offsetWidth; w.classList.add("go");
    const fade = function () { w.classList.add("fade"); setTimeout(function () { w.classList.remove("go", "fade"); }, 340); };
    setTimeout(function () { if (hold) fn(fade); else { fn(); fade(); } }, RM ? 120 : 500);
  }
  function orbCentre(el) { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
  function launch() {
    if (G.mode !== "home" || S.sel > S.unlocked) return;
    const c = orbCentre($("#startOrb"));
    G.mode = "launch";
    wipe(c[0], c[1], function () { show(""); startLevel(S.sel, true); });
  }
  $("#startOrb").addEventListener("click", launch);

  /* ---------------- Infinite Light: making mazes ----------------
     GEN.make (js/gen.js) makes each maze in a worker (js/gen-worker.js), so a frame is never held up; up to PAR of them
     at once on a phone or computer with the cores for it (a hard maze takes a while to find). Where a worker can't be
     had (most browsers won't start one for a page opened from file://) the same job runs on this thread instead, a few
     milliseconds at a time in the gaps between frames, one maze at a time. Up to BUF mazes are kept ready for the
     difficulty being played (or picked on the home screen), and the next is begun as soon as one is taken, so the next
     maze is almost always there when the chest opens. Changing the difficulty stops the mazes being made and starts on
     the new difficulty (mazes already made for the other one are kept for it).
     A run given a seed (launchInf's, README: Infinite Light) doesn't touch those: its mazes are made for it alone, in
     order, from GEN.runOrder (each follows from the ones before it, so one at a time), while the others wait. The last
     such run's mazes are kept (MK.seeded), so the same seed again starts at once. */
  const BUF = 2, SLICE = 11;
  const PAR = Math.max(1, Math.min(BUF, ((navigator.hardwareConcurrency || 2) - 1)));
  const MK = { ready: [[], [], []], jobs: [], slice: false, want: -1, id: 0, since: [{}, {}, {}], wait: null, seeded: null };
  GEN.DIFFS.forEach(function (d, i) {
    GEN.setTarget(i, S.tg[i]);
    /* the mazes left over from last time, if they were aimed at the level as it is now */
    MK.ready[i] = S.pre[i].filter(function (m) { return m.key === GEN.levelKey(i); }).slice(0, BUF);
  });
  function keepReady() { S.pre = MK.ready.map(function (a) { return a.map(function (m) { return { map: m.map, par: m.par, sol: m.sol, D: m.D, parts: m.parts, err: m.err, band: m.band, kinds: m.kinds, seed: m.seed, sig: m.sig, key: m.key }; }); }); saveState(); }
  const rand32 = function () {
    try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] >>> 0 || 1; } catch (e) { return (Math.random() * 4294967296) >>> 0 || 1; }
  };
  function saveTarget(d, t) { if (t && (!S.tg[d] || S.tg[d].key !== t.key)) { S.tg[d] = t; saveState(); } }
  /* what to ask GEN.make for: a fresh seed, weights that favour the kinds not seen for a while, the mazes to stay
     unlike (the run's last 50, and those already made or being made), and the screen's shape */
  function mkOrder(d) {
    const run = G.inf && G.inf.diff === d ? G.inf : null, recent = (run ? run.sigs : []).concat(MK.ready[d].map(function (m) { return m.sig; }));
    const weights = {};
    for (const k of GEN.KINDS) { const n = MK.since[d][k]; weights[k] = Math.pow((n === undefined ? 5 : n) + 1, 2); }
    const W = window.innerWidth, H = window.innerHeight, pad = Math.max(12, Math.min(32, W * 0.034)), aw = W - pad * 2, ah = H - 128;
    return { diff: d, seed: rand32(), weights: weights, recent: recent.slice(-3), avoid: recent.slice(-50),
      landscape: aw > ah * 1.15, maxW: Math.max(9, Math.floor(aw / 22)), maxH: Math.max(9, Math.floor(ah / 22)) };
  }
  /* run: the run from a seed this job makes a maze for (null: one made ahead, for MK.ready) */
  function mkStart(d, o, run) {
    o = o || mkOrder(d);
    const job = { id: ++MK.id, o: o, p: null, at: performance.now(), w: null, live: false, run: run || null };
    MK.jobs.push(job);
    if (!MK.slice) {
      try { job.w = new Worker("js/gen-worker.js"); } catch (e) { job.w = null; MK.slice = true; }
    }
    if (job.w) {
      const w = job.w;
      w.onmessage = function (e) {
        const m = e.data || {};
        if (MK.jobs.indexOf(job) < 0) return;
        if (m.t === "ready") job.live = true;
        else if (m.t === "target") saveTarget(m.diff, m.target);
        else if (m.t === "progress") { job.p = m.p; mkProgress(); }
        else if (m.t === "done") mkDone(job, m.maze, m.ms);
        else if (m.t === "error") mkFail(job, m.msg);
      };
      /* no worker after all (an error before it said it was ready, or no word from it): every job runs here */
      const giveUp = function () {
        if (job.live || MK.jobs.indexOf(job) < 0) return;
        MK.slice = true; mkDrop(job); mkStart(d, o, job.run);
      };
      w.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); if (!job.live) giveUp(); else mkFail(job, e && e.message); };
      setTimeout(giveUp, 5000);
      w.postMessage({ t: "targets", targets: S.tg });
      w.postMessage({ t: "make", id: job.id, o: o });
      return;
    }
    /* on this thread (one job at a time: the others wait their turn), run a slice at a time by mkSlice */
    if (MK.jobs.some(function (j) { return j !== job && j.it; })) { mkDrop(job); return; }
    job.it = GEN.makeG(o);
    o.progress = function (p) { job.p = p; mkProgress(); };
  }
  /* the job on this thread runs from the frame loop, after the frame is drawn, up to SLICE ms into the frame (2 ms at
     least, so it gets on even when drawing takes the whole frame): frames are never late, and none of the frame's spare
     time is lost. A hidden page has no frames, so it waits (a worker doesn't) */
  function mkSlice(frameAt) {
    const job = MK.jobs.filter(function (j) { return j.it; })[0];
    if (!job) return;
    const until = Math.max(performance.now() + 2, frameAt + SLICE);
    let r;
    try { do { r = job.it.next(); } while (!r.done && performance.now() < until); }
    catch (e) { mkFail(job, e && e.message); return; }
    if (r.done) { job.it = null; saveTarget(job.o.diff, GEN.targetKnown(job.o.diff)); mkDone(job, r.value, Math.round(performance.now() - job.at)); }
  }
  function mkDrop(job) {
    const i = MK.jobs.indexOf(job);
    if (i >= 0) MK.jobs.splice(i, 1);
    if (job.w) { try { job.w.terminate(); } catch (e) {} job.w = null; }
  }
  function mkDone(job, maze, ms) {
    if (MK.jobs.indexOf(job) < 0) return;
    mkDrop(job);
    const d = job.o.diff, q = job.run ? job.run.ready : MK.ready[d];
    maze.ms = ms; maze.key = GEN.levelKey(d);
    if (job.run) { job.run.made.push(maze); q.push(maze); }
    else {
      q.push(maze); keepReady();
      /* the kinds it brings count as seen; every other kind has waited one maze longer */
      for (const k of GEN.KINDS) MK.since[d][k] = maze.kinds.indexOf(k) >= 0 ? 0 : (MK.since[d][k] === undefined ? 5 : MK.since[d][k]) + 1;
    }
    if (window.__LT) (window.__LT.made = window.__LT.made || []).push({ diff: d, ms: ms, D: maze.D, err: maze.err, band: maze.band, tries: maze.tries, evals: maze.evals, slice: MK.slice, seeded: !!job.run });
    if (MK.wait && MK.wait.q === q) { const f = MK.wait.fn; MK.wait = null; f(); }
    mkPump();
  }
  function mkFail(job, msg) {
    if (MK.jobs.indexOf(job) < 0) return;
    mkDrop(job);
    if (window.console) console.warn("Infinite Light: a maze failed to be made, trying another (" + msg + ")");
    setTimeout(mkPump, 200);
  }
  function mkProgress() { if (MK.wait) paintWait(); }
  /* the difficulty to keep mazes ready for (-1: none for now) */
  function mkWant(d) { MK.want = d; mkPump(); }
  function mkPump() {
    /* a run from a seed: its next maze, once the one before it is made; nothing else meanwhile */
    const run = G.inf && G.inf.seed !== null ? G.inf : null, d = MK.want;
    MK.jobs.slice().forEach(function (j) { if (j.run !== run || (!run && d >= 0 && j.o.diff !== d)) mkDrop(j); });
    if (run) { if (!MK.jobs.length && run.ready.length < BUF) mkStart(run.diff, GEN.runOrder(run.diff, run.seed, run.made), run); return; }
    if (d < 0) return;
    /* as many at once as there is room for (one, once jobs run on this thread: that can turn out on the way) */
    while (MK.jobs.length < (MK.slice ? 1 : PAR) && MK.ready[d].length + MK.jobs.length < BUF) {
      const n = MK.jobs.length;
      mkStart(d);
      if (MK.jobs.length <= n) break;
    }
  }
  /* the next maze for difficulty d (for run, if it is a run from a seed), or null if none is ready yet */
  function mkQueue(d, run) { return run && run.seed !== null ? run.ready : MK.ready[d]; }
  function mkTake(d, run) { const q = mkQueue(d, run), m = q.shift() || null; if (m && q === MK.ready[d]) keepReady(); mkPump(); return m; }
  /* forget every maze made ahead and the targets measured, as on a first visit (the developer build's reset uses it) */
  function forgetMazes() {
    MK.jobs.slice().forEach(mkDrop); MK.wait = null; MK.seeded = null;
    MK.ready = [[], [], []]; MK.since = [{}, {}, {}];
    GEN.DIFFS.forEach(function (x, i) { GEN.setTarget(i, null); });
    S.tg = [null, null, null]; keepReady(); mkPump();
  }

  /* ---------------- Levels + Settings ---------------- */
  function paintLevels() {
    let html = "";
    for (let i = 1; i <= N; i++) {
      const r = S.rec[i], st = i > S.unlocked ? "locked" : i === S.sel ? "next" : r && r.d ? "done" : "";
      const ob = obstacleOf(i);
      html += '<button class="cell ' + st + '"' + (st === "locked" ? " disabled" : "") + ' data-lv="' + i + '" aria-label="' + esc(ob ? t("levels.cellNew", { n: i, name: obName(ob) }) : t("levels.cell", { n: i })) + '">' + pad2(i) +
        (i <= S.unlocked ? starsHTML(r && r.d ? r.s : 0) : "") + (ob ? '<s class="new-ob" style="background:' + ob.col + '"></s>' : "") + "</button>";
    }
    $("#lvGrid").innerHTML = html;
    $("#legend").innerHTML = OBSTACLES.map(function (o) {
      const seen = o.lv <= S.unlocked;
      return '<div class="' + (seen ? "" : "locked") + '"><s style="background:' + o.col + '"></s><span>' + pad2(o.lv) + " · " + (seen ? esc(obName(o)) : "???") + "</span></div>";
    }).join("");
  }
  $("#lvGrid").addEventListener("click", function (e) {
    const b = e.target.closest("[data-lv]"); if (!b || b.disabled) return;
    const d = +b.dataset.lv - S.sel; show("home"); if (d) browse(d);
  });
  /* the Music slider (shkr's): 0-100 shown beside it, live, saved as S.music (0..1); --v paints WebKit's filled part */
  const vol = $("#volRange");
  function paintVol() { vol.value = Math.round(S.music * 100); $("#volOut").textContent = vol.value; vol.style.setProperty("--v", vol.value + "%"); }
  vol.addEventListener("input", function () {
    S.music = vol.value / 100; $("#volOut").textContent = vol.value; vol.style.setProperty("--v", vol.value + "%");
    MUSIC.setVol(S.music); saveState();
  });
  paintVol();
  function paintSettings() {
    paintVol();
    $("#shakeSw").setAttribute("aria-pressed", S.shake ? "true" : "false");
    $("#cardSw").setAttribute("aria-pressed", S.cards ? "true" : "false");
  }
  $("#shakeSw").addEventListener("click", function () { S.shake = !S.shake; view.shakeOn = S.shake; paintSettings(); saveState(); });
  $("#cardSw").addEventListener("click", function () { S.cards = !S.cards; paintSettings(); saveState(); });
  $("#resetBtn").addEventListener("click", function () {
    /* only progress: the settings, the language among them, stay (loadState reads them back) */
    showCard({ eyebrow: esc(t("home.settings")), title: esc(t("card.reset.title")), body: esc(t("card.reset.body")),
      acts: [{ t: esc(t("settings.reset.btn")), danger: true, fn: function () { S = loadState(); S.rec = {}; S.unlocked = 1; S.sel = 1; S.inf = infState(null); saveState(); hideCard(); paintSettings(); slider.set(0, false); } },
        { t: esc(t("common.cancel")), fn: hideCard }] });
  });

  /* ---------------- language ----------------
     S.lang is the player's choice (null until they make one: then the browser's language, else English). Settings has
     it as its first row: a chip with the current flag and name that opens the list of all of them; the home screen has
     the round flag under the settings chip, which opens Settings with the list open. Choosing applies at once. */
  const AUTO_LANG = I.detect(navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""]);
  const langBtn = $("#langBtn"), langList = $("#langList"), homeFlag = $("#homeFlag");
  langList.innerHTML = I.LANGS.map(function (l) {
    return '<button class="chip lang-opt" data-lang="' + l.code + '" lang="' + l.html + '" aria-pressed="false"><span class="flag-i" aria-hidden="true">' + I.flagSVG(l.code) + "</span><span>" + esc(l.name) + "</span></button>";
  }).join("");
  const langOpts = $$(".lang-opt", langList);
  function langOpen() { return !langList.classList.contains("hide"); }
  function openLang(focus) {
    langList.classList.remove("hide"); langBtn.setAttribute("aria-expanded", "true");
    if (focus) (langList.querySelector('[aria-pressed="true"]') || langOpts[0]).focus();
  }
  function closeLang(focus) {
    if (!langOpen()) return;
    langList.classList.add("hide"); langBtn.setAttribute("aria-expanded", "false");
    if (focus) langBtn.focus();
  }
  /* a keyboard press on the chip (a click with detail 0) also moves the focus into the list */
  langBtn.addEventListener("click", function (e) { if (langOpen()) closeLang(false); else openLang(e.detail === 0); });
  langList.addEventListener("click", function (e) {
    const b = e.target.closest("[data-lang]"); if (!b) return;
    S.lang = b.dataset.lang; saveState(); applyLang(); closeLang(true);
  });
  /* arrows move between the languages (wrapping), Home / End jump to the ends; Enter or Space picks (native button) */
  langList.addEventListener("keydown", function (e) {
    const i = langOpts.indexOf(document.activeElement); if (i < 0) return;
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    let j = -1;
    if (d) j = (i + d + langOpts.length) % langOpts.length; else if (e.key === "Home") j = 0; else if (e.key === "End") j = langOpts.length - 1;
    if (j >= 0) { e.preventDefault(); langOpts[j].focus(); }
  });
  homeFlag.addEventListener("click", function () {
    show("settings"); $("#settings .panel-body").scrollTop = 0; openLang(true);
  });
  /* the flags and the current language's name, wherever they show */
  function paintLang() {
    const L = I.info(), label = t("home.flag", { name: L.name });
    homeFlag.innerHTML = I.flagSVG(L.code); homeFlag.setAttribute("aria-label", label);
    $("#langBtnFlag").innerHTML = I.flagSVG(L.code);
    const nm = $("#langBtnName"); nm.textContent = L.name; nm.setAttribute("lang", L.html);
    langBtn.setAttribute("aria-label", label);
    langOpts.forEach(function (b) {
      const on = b.dataset.lang === L.code;
      b.setAttribute("aria-pressed", on ? "true" : "false");
      if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    });
  }
  /* switch every string on the page to S.lang (or the browser's language): the marked-up text and labels in
     index.html, then everything the game writes itself */
  function applyLang() {
    I.setLang(S.lang || AUTO_LANG);
    const L = I.info();
    document.documentElement.lang = L.html;
    $$("[data-i18n]").forEach(function (el) { el.textContent = t(el.dataset.i18n); });
    $$("[data-i18n-aria]").forEach(function (el) { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
    /* the canvas text (the chest's gem count) in the language's fonts */
    const cs = getComputedStyle(document.documentElement);
    RENDER.setFont(cs.getPropertyValue("--mono").trim() || "monospace", cs.getPropertyValue("--disp").trim() || "sans-serif");
    paintLang();
    paintHome(true); paintInf(true); slider.aria();
    if ($("#levels").classList.contains("on")) paintLevels();
    if (G.L && $("#hud").classList.contains("on")) paintHud();
    if (G.hintOn) hint(true);
    if (G.inf && ilEl.classList.contains("on")) interlude(ilEl.classList.contains("wait") ? "wait" : "show");
  }

  /* ---------------- HUD ---------------- */
  const toastEl = $("#toast"), hintEl = $("#hint");
  let toastT = 0;
  function toast(text, bad, ms) {
    clearTimeout(toastT);
    if (!text) { toastEl.classList.remove("on"); return; }
    toastEl.textContent = text; toastEl.classList.toggle("bad", !!bad); toastEl.classList.add("on");
    hint(false);
    toastT = setTimeout(function () { toastEl.classList.remove("on"); }, ms || 1400);
  }
  function hint(on) {
    G.hintOn = !!on;
    const b = function (id) { return "<b>" + esc(t(id)) + "</b>"; };
    if (on) hintEl.innerHTML = TOUCH ? t("hint.dash", { k: b("hint.swipe") }) + "<br>" + t("hint.dive", { k: b("hint.swipeWall") })
      : t("hint.dash", { k: b("hint.keys") }) + "<br>" + t("hint.dive", { k: b("hint.intoWall") }) + " · " + t("hint.restart", { k: "<b>r</b>" });
    hintEl.classList.toggle("off", !on);
  }
  function paintHud() {
    const def = curDef();
    $("#hudLevel").innerHTML = G.inf ? esc(t("inf.hud", { name: dname(G.inf.diff) })) + " &nbsp;·&nbsp; " + t("inf.maze", { n: "<b>" + pad2(G.inf.n) + "</b>" }) +
        '<span class="nm"> &nbsp;·&nbsp; ' + esc(mzName(def.name)) + "</span>"
      : t("game.level", { n: "<b>" + pad2(G.n) + "</b>" }) + " &nbsp;·&nbsp; " + esc(lvName(G.n));
    $("#hudTry").innerHTML = t("game.try", { n: "<b>" + G.tryN + "</b>" });
    paintFill(true);
  }
  let shownUsed = -1;
  function paintFill(force) {
    const used = view.vs ? countUsed(view.vs) : 0;
    if (used === shownUsed && !force) return;
    shownUsed = used;
    const def = curDef(), s = R.starsFor(def.par, used);
    $("#hudFill").innerHTML = t("hud.filled", { n: "<b>" + used + "</b>" });
    $("#hudStars").innerHTML = starsHTML(s) + "<em>" + t("hud.min", { n: "<b>" + def.par + "</b>" }) + "</em>";
  }
  function countUsed(st) { let n = 0; for (let i = 0; i < st.trail.length; i++) n += R.popcount(st.trail[i]); return n; }
  function layoutGame() {
    const top = $("#hud .hud-sub").getBoundingClientRect().bottom + 12;
    const W = window.innerWidth, H = window.innerHeight, pad = Math.max(12, Math.min(32, W * 0.034));
    /* the hint's own height: it can take more lines in a longer language */
    const bot = (G.hintOn ? Math.max(74, hintEl.offsetHeight + 30) : 24) + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("env(safe-area-inset-bottom)")) || 0);
    view.setArea({ x: pad, y: top, w: W - pad * 2, h: Math.max(80, H - top - bot) });
  }
  $("#pauseBtn").addEventListener("click", function (e) { e.stopPropagation(); pauseGame(); });
  $("#restartBtn").addEventListener("click", function (e) { e.stopPropagation(); if (G.mode === "play" || G.mode === "over") beginRun(false); });

  /* ---------------- a level ---------------- */
  /* a level starts (Play, "next level", "replay"): a level track of its own, which every restart then keeps */
  function startLevel(n, first) {
    G.n = n; G.L = getL(n);
    $("#hud").classList.add("on");
    view.shakeOn = S.shake;
    levelMusic();
    beginRun(first);
  }
  function beginRun(first) {
    if (G.inf) G.tryN = ++G.inf.tryN;
    else { const r = rec(G.n); r.t++; saveState(); G.tryN = r.t; }
    G.st = R.newState(G.L); G.queue = null; G.ending = null;
    view.setLevel(G.L, G.st);
    /* the first levels' hints and the obstacle cards are the levels' alone */
    hint(!G.inf && G.n <= 2 && !rec(G.n).d);
    layoutGame(); paintHud(); toast(null);
    const ob = first && !G.inf ? obstacleOf(G.n) : null;
    if (ob && S.cards) { G.mode = "intro"; obstacleCard(ob); }
    else G.mode = "play";
  }
  /* the new obstacle card: a looping preview of it in a tiny maze, played by the real rules */
  function obstacleCard(ob) {
    showCard({ cls: "wide", pv: esc(t("card.obstacle.pv", { name: obName(ob) })), eyebrow: esc(t("card.obstacle.eyebrow")), title: esc(obName(ob)), accent: ob.col,
      body: esc(t("obstacle." + ob.k + ".body")),
      acts: [{ t: esc(t("common.understood")), solid: true, fn: function () { hideCard(true); G.mode = "play"; } }],
      open: function (el) { return preview($("canvas", el), DEMOS[ob.k]); } });
  }
  function preview(cvs, D) {
    const V = RENDER.create(cvs, { maxCell: 40 });
    V.shakeOn = false;
    let L = R.compile(D), st, i = 0, wait = 0, raf = 0, last = now(), alive = true;
    const reset = function () { st = R.newState(L); i = 0; wait = 0.7; V.setLevel(L, st); };
    V.resize(); V.setArea({ x: 6, y: 6, w: V.w - 12, h: V.h - 12 }); reset();
    const tick = function () {
      if (!alive) return;
      raf = requestAnimationFrame(tick);
      const t = now(), dt = Math.min(0.05, t - last); last = t;
      if (!V.busy()) {
        wait -= dt;
        if (wait <= 0) {
          if (st.won || st.dead || i >= D.sol.length) reset();
          else {
            const s1 = R.clone(st), ev = R.move(L, s1, R.DN.indexOf(D.sol[i++]));
            if (ev) { V.play(st, ev, s1); st = s1; } else V.bump(R.DN.indexOf(D.sol[i - 1]));
            wait = s1.won || s1.dead ? 1.3 : 0.5;
          }
        }
      }
      V.frame(dt, t);
    };
    raf = requestAnimationFrame(tick);
    return function () { alive = false; cancelAnimationFrame(raf); };
  }

  /* ---------------- a move ---------------- */
  function tryMove(d) {
    if (G.mode !== "play" || G.cardUp) return;
    if (view.busy() || G.ending) { G.queue = d; return; }
    hint(false);
    const s1 = R.clone(G.st), ev = R.move(G.L, s1, d);
    if (!ev) { view.bump(d); return; }
    const pre = G.st; G.st = s1;
    view.play(pre, ev, s1, function () { afterMove(s1); });
  }
  function afterMove(st) {
    if (st.won) { if (G.inf) winInf(); else win(); return; }
    if (st.dead) { died(st.dead); return; }
    /* nothing left to do? (every swipe is a no-op) */
    let any = false;
    for (let d = 0; d < 4 && !any; d++) { const s1 = R.clone(st); if (R.move(G.L, s1, d)) any = true; }
    if (!any) { G.ending = "stuck"; toast(t("toast.stuck"), true, 1300); setTimeout(function () { if (G.ending === "stuck" && G.mode === "play") beginRun(false); }, 1300); return; }
    if (G.queue !== null) { const q = G.queue; G.queue = null; tryMove(q); }
  }
  function died(why) {
    G.ending = "dead"; G.queue = null;
    toast(R.DEATH[why] ? t("death." + why) : t("death.over"), true, 1200);
    setTimeout(function () { if (G.ending === "dead" && G.mode === "play") beginRun(false); }, 1250);
  }
  function win() {
    G.mode = "won"; G.ending = "won";
    const n = G.n, def = LEVELS[n - 1], used = G.st.used, stars = R.starsFor(def.par, used), r = rec(n), first = !r.d;
    const prevBest = r.d ? r.b : 0;
    r.d = true; r.s = Math.max(r.s || 0, stars); r.b = prevBest ? Math.min(prevBest, used) : used;
    if (n < N && S.unlocked < n + 1) S.unlocked = n + 1;
    saveState();
    const bands = R.starBands(def.par);
    setTimeout(function () {
      if (G.mode !== "won" || G.n !== n) return;
      const acts = [];
      if (n < N) acts.push({ t: esc(t("card.win.next")), solid: true, fn: function () { hideCard(); S.sel = n + 1; saveState(); startLevel(n + 1, true); } });
      acts.push({ t: esc(t("common.replay")), solid: n >= N, fn: function () { hideCard(); startLevel(n, false); } });
      acts.push({ t: esc(t("card.win.home")), hold: true, fn: function () { hideCard(); if (n < N) S.sel = n + 1; saveState(); goHome(); } });
      const stats = [[used, esc(t("stat.filled"))], [def.par, esc(t("stat.min"))], [G.tryN, esc(tn("stat.tries", G.tryN))]];
      const note = stars === 4 ? t("card.win.par") : t("card.win.bands", { a: bands.rainbow, b: bands.three, c: bands.two });
      showCard({ arm: CARD_ARM_AUTO, eyebrow: esc(t("card.win.eyebrow", { n: pad2(n) }) + (n === N ? " · " + t("card.win.last") : "")), title: esc(lvName(n)), stars: stars,
        stats: stats, after: '<div class="bands">' + esc(note) + (!first && prevBest && used < prevBest ? "<br>" + esc(t("card.win.newBest", { n: used, old: prevBest })) : "") + "</div>", acts: acts });
      /* the level's track plays on under the card, a little lower (whatever comes next lifts it again) */
      MUSIC.duck(true);
    }, 900);
  }
  function goHome() { show("home"); startHome(); }

  /* ---------------- Infinite Light: a run ----------------
     The orb opens a run at the slider's difficulty: maze after maze, each one new, until the player quits. A maze
     plays exactly like a level (the same rules, input, deaths and restarts of the maze in hand), only with no obstacle
     cards and no hints. Reaching the chest shows the result for a moment, then the wipe closes from the chest and
     opens on the next maze, its number and name shown in between (or the light breathing, if it isn't made yet). */
  /* seed: null for a run of the mazes made ahead, else the seed its own mazes are made from (ready: made and not played
     yet, made: all of them, in order) */
  function newRun(d, seed) {
    const run = { diff: d, seed: seed === null || seed === undefined ? null : seed >>> 0, ready: [], made: [], n: 0, cleared: 0, stars: 0, rainbows: 0,
      sigs: [], names: [], def: null, maze: null, tryN: 0, best: false };
    /* the same seed and difficulty as the last run from a seed: the same mazes, so the ones it made are played again */
    if (run.seed !== null) {
      const was = MK.seeded;
      if (was && was.diff === d && was.seed === run.seed) { run.made = was.made.slice(); run.ready = was.made.slice(); }
      MK.seeded = run; G.lastSeed = run.seed; G.lastSeedDiff = d;
    }
    return run;
  }
  /* the orb, or a run from a seed (at difficulty diff, else the slider's): the same seed always plays the same mazes */
  function launchInf(seed, diff) {
    if (G.mode !== "home") return;
    const seeded = seed !== undefined && seed !== null, d = seeded && diff !== undefined ? Math.max(0, Math.min(2, diff | 0)) : S.inf.diff;
    const c = $("#home").classList.contains("on") ? orbCentre($("#infOrb")) : [window.innerWidth / 2, window.innerHeight / 2];
    G.mode = "launch"; G.inf = newRun(d, seeded ? seed : null); mkWant(d);
    /* a run's launch is a level start: its first maze's track begins under the wipe (and plays while it is made) */
    levelMusic();
    wipe(c[0], c[1], function (fade) { show(""); nextMaze(fade); }, true);
  }
  $("#infOrb").addEventListener("click", function () { launchInf(); });
  /* under the wipe: take the next maze (or wait for it), show its number and name, then start it and let the wipe go */
  function nextMaze(fade) {
    const run = G.inf;
    if (!run) { fade(); return; }
    G.mode = "inter"; G.L = null; popOff(); toast(null); hint(false);
    $("#hud").classList.remove("on");
    const m = mkTake(run.diff, run);
    if (!m) {
      interlude("wait"); run.fade = fade;
      MK.wait = { q: mkQueue(run.diff, run), fn: function () { if (G.inf === run && G.mode === "inter") nextMaze(fade); } };
      return;
    }
    run.n++; run.maze = m;
    m.name = GEN.name(m.seed, run.names); run.names.push(m.name);
    run.sigs.push(m.sig); if (run.sigs.length > 50) run.sigs.shift();
    run.def = { name: m.name, map: m.map, par: m.par, sol: m.sol };
    interlude("show");
    setTimeout(function () {
      if (G.inf !== run) return;
      G.L = R.compile(run.def); run.tryN = 0;
      $("#hud").classList.add("on"); view.shakeOn = S.shake;
      beginRun(false);
      interlude(null, true); fade();
    }, RM ? 450 : 1050);
  }
  /* the interlude over the wipe: "show" the next maze's number and name, "wait" while it is being made, null to go */
  const ilEl = $("#interlude");
  function interlude(what, out) {
    if (!what) {
      if (out && ilEl.classList.contains("on")) { ilEl.classList.add("out"); setTimeout(function () { ilEl.classList.remove("on", "out", "wait"); }, 320); }
      else ilEl.classList.remove("on", "out", "wait");
      return;
    }
    const run = G.inf;
    ilEl.classList.remove("out");
    ilEl.classList.toggle("wait", what === "wait");
    if (what === "show") { $("#ilTag").textContent = t("inf.maze", { n: pad2(run.n) }) + "  ·  " + dname(run.diff); setLetters($("#ilTitle"), mzName(run.def.name)); }
    else { $("#ilTag").textContent = t("inf.maze", { n: pad2(run.n + 1) }) + "  ·  " + dname(run.diff); $("#ilTitle").innerHTML = ""; paintWait(); }
    if (!ilEl.classList.contains("on")) { ilEl.classList.add("on"); }
  }
  /* while it waits, the run can be ended (the chip, or Esc) */
  function quitWaiting() {
    const run = G.inf;
    if (!run || G.mode !== "inter" || !MK.wait) return;
    MK.wait = null; interlude(null, true);
    if (run.fade) run.fade();
    endRun();
  }
  $("#ilQuit").addEventListener("click", quitWaiting);
  function paintWait() {
    let n = 0; for (const j of MK.jobs) if (j.p && j.p.evals) n += j.p.evals;
    $("#ilMsg").textContent = n ? t("inf.shaping") + "  ·  " + tn("inf.tried", n) : t("inf.shaping");
  }
  /* the result of a maze, for a moment over the HUD */
  const popEl = $("#pop");
  let popT = 0;
  function popOn(stars, used, par) {
    clearTimeout(popT);
    popEl.innerHTML = starsHTML(stars) + "<span>" + t("hud.filled", { n: "<b>" + used + "</b>" }) + " &nbsp;·&nbsp; " + t("hud.min", { n: "<b>" + par + "</b>" }) +
      (stars === 4 ? " &nbsp;·&nbsp; " + esc(t("inf.rainbow")) : "") + "</span>";
    popEl.classList.add("on");
    popT = setTimeout(popOff, 1300);
  }
  function popOff() { clearTimeout(popT); popEl.classList.remove("on"); }
  function winInf() {
    G.mode = "won"; G.ending = "won";
    const run = G.inf, d = run.diff, used = G.st.used, stars = R.starsFor(run.def.par, used);
    run.cleared++; run.stars += Math.min(3, stars); if (stars === 4) run.rainbows++;
    S.inf.total[d]++;
    if (run.cleared > S.inf.best[d]) { S.inf.best[d] = run.cleared; run.best = true; }
    saveState();
    setTimeout(function () { if (G.inf === run && G.mode === "won") popOn(stars, used, run.def.par); }, RM ? 200 : 650);
    setTimeout(function () {
      if (G.inf !== run || G.mode !== "won") return;
      const c = view.cellCentre(G.L.chest);
      /* each new maze of a run is a level start too: another track, crossfaded under the wipe */
      wipe(c[0], c[1], function (fade) { if (G.inf === run) { levelMusic(); nextMaze(fade); } else fade(); }, true);
    }, RM ? 1300 : 1900);
  }
  function pauseInf() {
    const run = G.inf;
    showCard({ eyebrow: esc(t("inf.maze", { n: pad2(run.n) }) + "  ·  " + t("game.try", { n: G.tryN })), title: esc(t("card.pause.title")),
      stats: [[run.cleared, esc(tn("stat.mazes", run.cleared))], [run.stars, esc(tn("stat.stars", run.stars))], [esc(dname(run.diff)), esc(t("stat.diff"))]],
      acts: [{ t: esc(t("card.pause.resume")), solid: true, fn: unpause },
        { t: esc(t("card.pause.restart")), fn: function () { unpause(); beginRun(false); } },
        { t: esc(t("card.pause.quit")), hold: true, fn: function () { unpause(); endRun(); } }] });
  }
  /* quitting ends the run (its best was saved as it went): a summary, then home or another run */
  function endRun() {
    const run = G.inf;
    if (!run) return;
    G.mode = "over"; G.ending = "over"; popOff();
    /* the run is over: back to the home track under its summary ("again" starts another run, and another track) */
    homeMusic();
    const d = run.diff, best = S.inf.best[d];
    showCard({ eyebrow: esc(t("inf.tag") + "  ·  " + dname(d)), title: esc(run.best && run.cleared ? t("inf.results.best") : t("inf.results.title")),
      stats: [[run.cleared, esc(tn("stat.mazes", run.cleared))], [run.rainbows, esc(tn("stat.rainbows", run.rainbows))], [best, esc(t("stat.best"))]],
      after: '<div class="bands">' + esc((run.cleared ? tn("inf.results.stars", run.stars) : t("inf.results.none")) + " · " +
        tn("inf.results.total", S.inf.total[d], { name: dname(d) })) + "</div>",
      acts: [{ t: esc(t("card.inf.again")), solid: true, fn: function () { hideCard(); again(); } },
        { t: esc(t("card.win.home")), fn: function () { hideCard(); goHome(); } }] });
  }
  /* another run at the same difficulty; after a run from a seed, that run again */
  function again() {
    const d = G.inf ? G.inf.diff : S.inf.diff;
    G.inf = newRun(d, G.inf ? G.inf.seed : null); G.mode = "launch"; mkWant(d);
    levelMusic();
    wipe(window.innerWidth / 2, window.innerHeight / 2, function (fade) { nextMaze(fade); }, true);
  }

  /* ---------------- pause ----------------
     The pause card suspends the music; it carries on where it was when the card goes (resume, or restart: a restart is
     not a new level, so its track plays on). Quitting goes home, to the home track. A hidden tab suspends it too, on
     any screen, and it comes back with the tab unless the pause card is up. */
  function pauseGame() {
    if (G.mode !== "play" || G.cardUp) return;
    MUSIC.suspend();
    if (G.inf) { pauseInf(); return; }
    showCard({ eyebrow: esc(t("game.level", { n: pad2(G.n) }) + "  ·  " + t("game.try", { n: G.tryN })), title: esc(t("card.pause.title")),
      acts: [{ t: esc(t("card.pause.resume")), solid: true, fn: unpause },
        { t: esc(t("card.pause.restart")), fn: function () { unpause(); beginRun(false); } },
        { t: esc(t("card.pause.quit")), hold: true, fn: function () { unpause(); goHome(); } }] });
  }
  function unpause() { hideCard(); if (!document.hidden) MUSIC.resume(); }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { if (G.mode === "play" && !view.busy() && !G.ending) pauseGame(); MUSIC.suspend(); }
    else if (!paused()) MUSIC.resume();
  });

  /* ---------------- input ---------------- */
  window.addEventListener("keydown", function (e) {
    const c = e.code;
    if (c === "Escape") {
      /* in Settings, the first Esc closes only the language list */
      if (langOpen() && !G.cardUp) { closeLang(true); return; }
      if (G.cardUp) { if (G.mode === "play") unpause(); return; }
      if (G.mode === "play") pauseGame(); else if (G.mode === "inter") quitWaiting(); else if (panelOn()) show("home");
      return;
    }
    if (G.cardUp) {
      const f = document.activeElement;
      if ((c === "Enter" || c === "Space") && f && f.classList && f.classList.contains("hold") && cardEl.contains(f)) { e.preventDefault(); if (!e.repeat) holdStart(f, c); return; }
      if (c === "Enter" && cardActs[0] && !e.repeat && now() - cardAt >= cardArm) { e.preventDefault(); cardActs[0].fn(); }
      else if (KDIR[c] !== undefined || c === "Space") e.preventDefault();
      return;
    }
    if (G.mode === "play") {
      if (KDIR[c] !== undefined) { e.preventDefault(); if (!e.repeat) tryMove(KDIR[c]); }
      else if (c === "KeyR" && !e.repeat) beginRun(false);
    } else if (G.mode === "home" && $("#home").classList.contains("on")) {
      /* Enter / Space play what has the focus: Infinite Light from its card, else the selected level */
      const f = document.activeElement;
      if (c === "Enter" || c === "Space") { e.preventDefault(); if (f && $("#cardInf").contains(f)) launchInf(); else launch(); }
      else if (c === "ArrowLeft") browse(-1); else if (c === "ArrowRight") browse(1);
    }
  });
  window.addEventListener("keyup", function (e) { holdEnd(e.code); });
  /* swipes: the direction is decided as soon as the finger has moved far enough, so a quick flick moves at once */
  const sw = {};
  function swipeMin() { return Math.max(18, Math.min(42, Math.min(window.innerWidth, window.innerHeight) * 0.05)); }
  document.addEventListener("pointerdown", function (e) {
    if (G.mode !== "play" || G.cardUp || (e.target && e.target.closest && e.target.closest("button"))) return;
    sw[e.pointerId] = { x: e.clientX, y: e.clientY, done: false };
  });
  document.addEventListener("pointermove", function (e) {
    const s = sw[e.pointerId]; if (!s || s.done) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < swipeMin()) return;
    s.done = true;
    tryMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
  });
  ["pointerup", "pointercancel"].forEach(function (k) { document.addEventListener(k, function (e) { delete sw[e.pointerId]; }); });
  document.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  document.addEventListener("gesturestart", function (e) { e.preventDefault(); });

  /* ---------------- main loop ---------------- */
  let last = now();
  function loop() {
    requestAnimationFrame(loop);
    const at = performance.now(), t = at / 1000, dt = Math.min(0.05, Math.max(0.001, t - last)); last = t;
    if (G.mode === "home" || G.mode === "launch") { homeDemoTick(dt); homeView.frame(dt, t); }
    else { view.frame(dt, t); if (curDef() && G.L) paintFill(false); }
    if (MK.slice) mkSlice(at);
    /* the music's scheduler runs on its own timer too; here it also gets every frame. On the home screen what a frame
       leaves (a couple of ms) makes the level tracks' drums and songs ahead, so a level's start only renders its first notes */
    if (MUSIC.ctx) { MUSIC.schedule(); if (G.mode === "home" && performance.now() - at < 6) MUSIC.warm(2); }
  }

  /* ---------------- boot ---------------- */
  function onResize() {
    view.resize(); homeView.resize(); layoutHome(); fitTitle();
    if (G.mode !== "home" && G.mode !== "launch" && G.L) layoutGame();
  }
  let rz = 0;
  window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(onResize, 100); });
  window.addEventListener("orientationchange", function () { setTimeout(onResize, 160); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fitTitle(); });
  view.resize(); homeView.resize();
  applyLang();
  startHome(); show("home");
  requestAnimationFrame(loop);
  /* a handle for tests and the console, in both builds (README: Builds); the developer build's panel gets a copy */
  window.__LT = { G: G, S: function () { return S; }, startLevel: startLevel, tryMove: tryMove, show: show, goHome: goHome, startHome: startHome, MK: MK, mkTake: mkTake, mkWant: mkWant,
    slider: slider, endRun: endRun, showCard: showCard, hideCard: hideCard, view: view, N: N, saveState: saveState, paintHome: paintHome, paintInf: paintInf, paintLevels: paintLevels,
    setS: function (o) { S = Object.assign(loadState(), o); saveState(); paintHome(true); return S; },
    /* Infinite Light: a run from wherever the game is, from a seed and at a difficulty if given (G.lastSeed: the last
       such run's); forgetMazes: drop the mazes made ahead and the targets, as on a first visit */
    launchInf: function (seed, diff) { if (G.mode !== "home") { hideCard(); goHome(); } launchInf(seed, diff); }, forgetMazes: forgetMazes,
    /* the music: what plays (MUSIC.info(): name, beat, pass, section), and the last level track picked; homeMusic: the
       home track again */
    music: function () { return { info: MUSIC.info(), want: want && want.name, lastTrack: lastTrack, ctx: MUSIC.ctx && MUSIC.ctx.state }; }, homeMusic: homeMusic,
    pauseGame: pauseGame };

  /* optional init hook (README: Builds): called once after every script has run, if one was defined; otherwise nothing */
  let devHooked = false;
  function devHook() {
    const init = window.LTRN_DEV_INIT;
    if (devHooked || typeof init !== "function") return;
    devHooked = true; init(Object.assign({}, window.__LT));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", devHook); else devHook();
})();
