/* ---- game.js ----
   ============================================================================
   GAME: saved progress, screens (home, Settings, Levels), the overlay cards (pause, cleared, new obstacle), the HUD,
   input (swipes, arrow keys / WASD) and the turn loop. UI behaviour follows hiyroscript/shkr: the same screens, cards,
   wipe, hold-to-confirm buttons and arming delay.
   Every move goes through RULES.move (js/rules.js), the same function the solver (tools/solve.js) plays.
   ========================================================================== */
(function () {
  "use strict";
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  const pad2 = function (n) { return (n < 10 ? "0" : "") + n; };
  const now = function () { return performance.now() / 1000; };
  const esc = function (v) { return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  const R = RULES, N = LEVELS.length;
  const TOUCH = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  const RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const KDIR = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };

  /* ---------------- saved state ----------------
     sel: the level on the home card; unlocked: the highest level open; rec[n]: { d: cleared, s: best stars (4 = rainbow),
     b: fewest cells filled, t: attempts }; shake and cards: the two settings */
  const KEY = "lightstranslocation.v1";
  const DEFAULTS = { shake: true, cards: true, sel: 1, unlocked: 1, rec: {} };
  let S = loadState();
  function loadState() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { raw = {}; }
    const o = {};
    for (const k in DEFAULTS) o[k] = raw[k] !== undefined && raw[k] !== null ? raw[k] : JSON.parse(JSON.stringify(DEFAULTS[k]));
    o.unlocked = Math.max(1, Math.min(N, o.unlocked | 0 || 1)); o.sel = Math.max(1, Math.min(N, o.sel | 0 || 1));
    if (typeof o.rec !== "object" || !o.rec) o.rec = {};
    o.shake = o.shake !== false; o.cards = o.cards !== false;
    return o;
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

  const G = { mode: "home", n: 1, L: null, st: null, tryN: 1, queue: null, cardUp: false, endAt: 0, ending: null, hintOn: false };

  /* ---------------- canvas views ---------------- */
  const cv = $("#cv");
  const view = RENDER.create(cv);           /* the game */
  const homeView = RENDER.create(cv, { maxCell: 44, ground: true });   /* the home screen's demo, on the same canvas */

  /* ---------------- screens ---------------- */
  const SCREENS = ["home", "settings", "levels"];
  function show(id) {
    SCREENS.forEach(function (s) { const el = document.getElementById(s); el.classList.toggle("on", s === id); el.classList.remove("enter"); });
    const el = document.getElementById(id);
    if (el) { void el.offsetWidth; el.classList.add("enter"); }
    if (id === "levels") paintLevels();
    if (id === "home") { paintHome(true); layoutHome(); }
    if (id === "settings") paintSettings();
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
        (a.hold ? ' aria-label="' + esc(a.t + ", hold") + '"><span>' + a.t + '</span><small aria-hidden="true">hold</small><i class="fill" aria-hidden="true"></i>' : ">" + a.t) + "</button>";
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
  function setLetters(el, text) {
    el.innerHTML = "";
    text.split(" ").forEach(function (word, wi, arr) {
      const w = document.createElement("span"); w.style.whiteSpace = "nowrap"; w.style.animation = "none";
      Array.from(word).forEach(function (ch, i) { const s = document.createElement("span"); s.textContent = ch; s.style.animationDelay = (wi * 0.12 + i * 0.03) + "s"; w.appendChild(s); });
      el.appendChild(w);
      if (wi < arr.length - 1) el.appendChild(document.createTextNode(" "));
    });
  }
  function paintHome(retitle) {
    const n = S.sel, locked = n > S.unlocked, r = S.rec[n] || { d: false, s: 0, b: 0, t: 0 };
    $("#lvTag").textContent = "level " + pad2(n) + (locked ? "  ·  locked" : "");
    if (retitle) setLetters($("#title"), LEVELS[n - 1].name);
    $("#title").style.opacity = locked ? 0.28 : 1;
    $("#homeStars").innerHTML = locked ? "" : starsHTML(r.d ? r.s : 0).replace(/^<div class="stars">|<\/div>$/g, "");
    $("#homeStars").style.visibility = locked ? "hidden" : "visible";
    $("#startOrb").classList.toggle("locked", locked);
    $("#startOrb").setAttribute("aria-label", locked ? "Locked" : "Play level " + n);
    $("#startLbl").textContent = locked ? "locked" : r.d ? "replay  ·  best " + r.b + " filled" : r.t ? "play  ·  attempt " + (r.t + 1) : "play";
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
    const cs = Math.min(44, Math.floor(W / (HD.L.W - 0.6)));
    const foot = $("#homeFoot").getBoundingClientRect(), footTop = foot.height ? foot.top : H - 70;
    const y = Math.round(footTop - 6 - (HD.L.H - 1) * cs);
    homeView.setArea({ x: (W - cs * HD.L.W) / 2, y: y, w: cs * HD.L.W, h: cs * HD.L.H });
    document.documentElement.style.setProperty("--demo-h", Math.max(0, H - y - (H - footTop) - 10) + "px");
  }
  function startHome() {
    G.mode = "home"; G.queue = null; G.ending = null;
    $("#hud").classList.remove("on"); hint(false); toast(null);
    homeDemoReset();
  }

  /* the wipe: a black disc grows from (cx, cy) over the screen; fn runs under it, then it fades */
  function wipe(cx, cy, fn) {
    const w = $("#wipe"), W = window.innerWidth, H = window.innerHeight;
    const far = Math.max(Math.hypot(cx, cy), Math.hypot(W - cx, cy), Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy));
    w.style.left = (cx - 5) + "px"; w.style.top = (cy - 5) + "px"; w.style.setProperty("--sc", Math.ceil(far / 5) + "");
    w.classList.remove("go", "fade"); void w.offsetWidth; w.classList.add("go");
    setTimeout(function () {
      fn();
      w.classList.add("fade"); setTimeout(function () { w.classList.remove("go", "fade"); }, 340);
    }, RM ? 120 : 500);
  }
  function orbCentre(el) { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
  function launch() {
    if (G.mode !== "home" || S.sel > S.unlocked) return;
    const c = orbCentre($("#startOrb"));
    G.mode = "launch";
    wipe(c[0], c[1], function () { show(""); startLevel(S.sel, true); });
  }
  $("#startOrb").addEventListener("click", launch);

  /* ---------------- Levels + Settings ---------------- */
  function paintLevels() {
    let html = "";
    for (let i = 1; i <= N; i++) {
      const r = S.rec[i], st = i > S.unlocked ? "locked" : i === S.sel ? "next" : r && r.d ? "done" : "";
      const ob = obstacleOf(i);
      html += '<button class="cell ' + st + '"' + (st === "locked" ? " disabled" : "") + ' data-lv="' + i + '" aria-label="Level ' + i + (ob ? ", new: " + esc(ob.name) : "") + '">' + pad2(i) +
        (i <= S.unlocked ? starsHTML(r && r.d ? r.s : 0) : "") + (ob ? '<s class="new-ob" style="background:' + ob.col + '"></s>' : "") + "</button>";
    }
    $("#lvGrid").innerHTML = html;
    $("#legend").innerHTML = OBSTACLES.map(function (o) {
      const seen = o.lv <= S.unlocked;
      return '<div class="' + (seen ? "" : "locked") + '"><s style="background:' + o.col + '"></s><span>' + pad2(o.lv) + " · " + (seen ? esc(o.name) : "???") + "</span></div>";
    }).join("");
  }
  $("#lvGrid").addEventListener("click", function (e) {
    const b = e.target.closest("[data-lv]"); if (!b || b.disabled) return;
    const d = +b.dataset.lv - S.sel; show("home"); if (d) browse(d);
  });
  function paintSettings() {
    $("#shakeSw").setAttribute("aria-pressed", S.shake ? "true" : "false");
    $("#cardSw").setAttribute("aria-pressed", S.cards ? "true" : "false");
  }
  $("#shakeSw").addEventListener("click", function () { S.shake = !S.shake; view.shakeOn = S.shake; paintSettings(); saveState(); });
  $("#cardSw").addEventListener("click", function () { S.cards = !S.cards; paintSettings(); saveState(); });
  $("#resetBtn").addEventListener("click", function () {
    showCard({ eyebrow: "settings", title: "Reset everything?", body: "All unlocks, stars, best counts and attempts will be cleared.",
      acts: [{ t: "reset", danger: true, fn: function () { S = loadState(); S.rec = {}; S.unlocked = 1; S.sel = 1; saveState(); hideCard(); paintSettings(); } },
        { t: "cancel", fn: hideCard }] });
  });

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
    if (on) hintEl.innerHTML = TOUCH ? "<b>swipe</b> to dash until you hit a wall<br><b>swipe into a wall</b> to dive through it"
      : "<b>arrows / wasd</b> to dash until you hit a wall<br><b>into a wall</b> to dive through it · <b>r</b> restart";
    hintEl.classList.toggle("off", !on);
  }
  function paintHud() {
    const def = LEVELS[G.n - 1];
    $("#hudLevel").innerHTML = "level <b>" + pad2(G.n) + "</b> &nbsp;·&nbsp; " + esc(def.name);
    $("#hudTry").innerHTML = "attempt <b>" + G.tryN + "</b>";
    paintFill(true);
  }
  let shownUsed = -1;
  function paintFill(force) {
    const used = view.vs ? countUsed(view.vs) : 0;
    if (used === shownUsed && !force) return;
    shownUsed = used;
    const def = LEVELS[G.n - 1], s = R.starsFor(def.par, used);
    $("#hudFill").innerHTML = "filled <b>" + used + "</b>";
    $("#hudStars").innerHTML = starsHTML(s) + "<em>min <b>" + def.par + "</b></em>";
  }
  function countUsed(st) { let n = 0; for (let i = 0; i < st.trail.length; i++) n += R.popcount(st.trail[i]); return n; }
  function layoutGame() {
    const top = $("#hud .hud-sub").getBoundingClientRect().bottom + 12;
    const W = window.innerWidth, H = window.innerHeight, pad = Math.max(12, Math.min(32, W * 0.034));
    const bot = (G.hintOn ? 74 : 24) + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("env(safe-area-inset-bottom)")) || 0);
    view.setArea({ x: pad, y: top, w: W - pad * 2, h: Math.max(80, H - top - bot) });
  }
  $("#pauseBtn").addEventListener("click", function (e) { e.stopPropagation(); pauseGame(); });
  $("#restartBtn").addEventListener("click", function (e) { e.stopPropagation(); if (G.mode === "play" || G.mode === "over") beginRun(false); });

  /* ---------------- a level ---------------- */
  function startLevel(n, first) {
    G.n = n; G.L = getL(n);
    $("#hud").classList.add("on");
    view.shakeOn = S.shake;
    beginRun(first);
  }
  function beginRun(first) {
    const r = rec(G.n);
    r.t++; saveState(); G.tryN = r.t;
    G.st = R.newState(G.L); G.queue = null; G.ending = null;
    view.setLevel(G.L, G.st);
    hint(G.n <= 2 && !r.d);
    layoutGame(); paintHud(); toast(null);
    const ob = first ? obstacleOf(G.n) : null;
    if (ob && S.cards) { G.mode = "intro"; obstacleCard(ob); }
    else G.mode = "play";
  }
  /* the new obstacle card: a looping preview of it in a tiny maze, played by the real rules */
  function obstacleCard(ob) {
    showCard({ cls: "wide", pv: esc(ob.name + " in the game"), eyebrow: "new obstacle", title: esc(ob.name), accent: ob.col, body: esc(ob.body),
      acts: [{ t: "understood", solid: true, fn: function () { hideCard(true); G.mode = "play"; } }],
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
    if (st.won) { win(); return; }
    if (st.dead) { died(st.dead); return; }
    /* nothing left to do? (every swipe is a no-op) */
    let any = false;
    for (let d = 0; d < 4 && !any; d++) { const s1 = R.clone(st); if (R.move(G.L, s1, d)) any = true; }
    if (!any) { G.ending = "stuck"; toast("stuck: no move left", true, 1300); setTimeout(function () { if (G.ending === "stuck" && G.mode === "play") beginRun(false); }, 1300); return; }
    if (G.queue !== null) { const q = G.queue; G.queue = null; tryMove(q); }
  }
  function died(why) {
    G.ending = "dead"; G.queue = null;
    toast(R.DEATH[why] || "Run over.", true, 1200);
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
      if (n < N) acts.push({ t: "next level", solid: true, fn: function () { hideCard(); S.sel = n + 1; saveState(); startLevel(n + 1, true); } });
      acts.push({ t: "replay", solid: n >= N, fn: function () { hideCard(); startLevel(n, false); } });
      acts.push({ t: "home", hold: true, fn: function () { hideCard(); if (n < N) S.sel = n + 1; saveState(); goHome(); } });
      const stats = [[used, "filled"], [def.par, "minimum"], [G.tryN, G.tryN === 1 ? "attempt" : "attempts"]];
      const note = stars === 4 ? "As few cells as it can be done in." : "Rainbow at " + bands.rainbow + " · three stars at " + bands.three + " or fewer · two at " + bands.two + ".";
      showCard({ arm: CARD_ARM_AUTO, eyebrow: "level " + pad2(n) + " cleared" + (n === N ? " · the last one" : ""), title: esc(def.name), stars: stars,
        stats: stats, after: '<div class="bands">' + esc(note) + (!first && prevBest && used < prevBest ? "<br>new best: " + used + " (was " + prevBest + ")" : "") + "</div>", acts: acts });
    }, 900);
  }
  function goHome() { show("home"); startHome(); }

  /* ---------------- pause ---------------- */
  function pauseGame() {
    if (G.mode !== "play" || G.cardUp) return;
    showCard({ eyebrow: "level " + pad2(G.n) + "  ·  attempt " + G.tryN, title: "Paused",
      acts: [{ t: "resume", solid: true, fn: function () { hideCard(); } },
        { t: "restart", fn: function () { hideCard(); beginRun(false); } },
        { t: "quit", hold: true, fn: function () { hideCard(); goHome(); } }] });
  }
  document.addEventListener("visibilitychange", function () { if (document.hidden && G.mode === "play" && !view.busy() && !G.ending) pauseGame(); });

  /* ---------------- input ---------------- */
  window.addEventListener("keydown", function (e) {
    const c = e.code;
    if (c === "Escape") {
      if (G.cardUp) { if (G.mode === "play") hideCard(); return; }
      if (G.mode === "play") pauseGame(); else if (panelOn()) show("home");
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
      if (c === "Enter" || c === "Space") { e.preventDefault(); launch(); }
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
    const t = now(), dt = Math.min(0.05, Math.max(0.001, t - last)); last = t;
    if (G.mode === "home" || G.mode === "launch") { homeDemoTick(dt); homeView.frame(dt, t); }
    else { view.frame(dt, t); paintFill(false); }
  }

  /* ---------------- boot ---------------- */
  function onResize() {
    view.resize(); homeView.resize(); layoutHome();
    if (G.mode !== "home" && G.mode !== "launch" && G.L) layoutGame();
  }
  let rz = 0;
  window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(onResize, 100); });
  window.addEventListener("orientationchange", function () { setTimeout(onResize, 160); });
  view.resize(); homeView.resize();
  startHome(); show("home");
  requestAnimationFrame(loop);
  /* a handle for tests and the console */
  window.__LT = { G: G, S: function () { return S; }, startLevel: startLevel, tryMove: tryMove, show: show, goHome: goHome,
    hideCard: hideCard, view: view, N: N, setS: function (o) { S = Object.assign(loadState(), o); saveState(); paintHome(true); return S; } };
})();
