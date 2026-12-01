/* ---- gen-worker.js ----
   ============================================================================
   Infinite Light's maze maker, off the page's thread: the game (js/game.js) asks for a maze, this makes it with
   GEN.make (js/gen.js) on the same rules (js/rules.js) and levels (js/levels.js) as everything else, and posts it back.
   Measuring a maze walks its whole state graph, millions of states for the biggest ones, so it never runs where it
   could hold up a frame. Only one maze is made at a time; the game stops a job it no longer wants by ending the
   worker and starting a new one.

   page -> worker  { t: "targets", targets: [3 x target or null] }   targets measured before (saved), to skip measuring
                   { t: "make", id, o }                             make a maze (o: GEN.make's options)
   worker -> page  { t: "ready" }                                   loaded
                   { t: "target", diff, target }                    a difficulty's target, just measured (to save)
                   { t: "progress", id, p }                         now and then while making
                   { t: "done", id, maze, ms }                      the maze
                   { t: "error", id, msg }
   ========================================================================== */
importScripts("rules.js", "levels.js", "gen.js");

const clock = function () { return typeof performance !== "undefined" ? performance.now() : Date.now(); };

self.onmessage = function (e) {
  const m = e.data || {};
  if (m.t === "targets") { (m.targets || []).forEach(function (t, i) { GEN.setTarget(i, t); }); return; }
  if (m.t !== "make") return;
  const t0 = clock();
  try {
    const o = m.o || {}, had = !!GEN.targetKnown(o.diff | 0);
    const tg = GEN.target(o.diff | 0);
    if (!had) self.postMessage({ t: "target", diff: o.diff | 0, target: tg });
    let last = 0;
    o.progress = function (p) {
      const t = clock();
      if (t - last < 250) return;
      last = t; self.postMessage({ t: "progress", id: m.id, p: p });
    };
    const maze = GEN.make(o);
    self.postMessage({ t: "done", id: m.id, maze: maze, ms: Math.round(clock() - t0) });
  } catch (err) {
    self.postMessage({ t: "error", id: m.id, msg: String(err && err.message || err) });
  }
};
self.postMessage({ t: "ready" });
