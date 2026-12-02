#!/usr/bin/env node
/* =============================================================================
   tools/i18n-check.js [repo-root]

   Checks the game's translations (js/i18n.js). Built-in Node modules only.
   Runs in CI with the other tests, and locally:

     node tools/i18n-check.js

   Fails (exit 1) if
     - I18N.LANGS is not the ten languages, in menu order, each with a native
       name, a flag and an <html lang> code
     - any language is missing a key English has, or has a key English doesn't
     - a string's {placeholders} differ from the English string's
     - a string is empty, or contains a double quote (strings go into
       aria-label attributes)
     - a plural family (*.one / *.few / *.many / *.other) is incomplete
     - the English level or obstacle names drift from js/levels.js
       (LEVELS[].name, OBSTACLES[].name), an obstacle has no .body, the English
       deaths drift from js/rules.js (RULES.DEATH), or the English maze-name
       words drift from js/gen.js (GEN.NAME_A, GEN.NAME_B)
     - index.html uses a data-i18n / data-i18n-aria id that English lacks, or
       js/game.js calls t("...") / tn("...") with a literal id English lacks
     - flagSVG() fails for a language, or two flags on one page share an id
   ========================================================================== */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const read = function (f) { return fs.readFileSync(path.join(ROOT, f), "utf8"); };
const errors = [];
const fail = function (m) { errors.push(m); };

/* the game's data, as the tools load it (js/rules.js, js/levels.js and js/gen.js export through module.exports) */
const R = require(path.join(ROOT, "js/rules.js"));
const { LEVELS, OBSTACLES } = require(path.join(ROOT, "js/levels.js"));
const GEN = require(path.join(ROOT, "js/gen.js"));
/* js/i18n.js is a page script: run it with a window */
const ctx = vm.createContext({ console: console, Intl: Intl });
ctx.window = ctx;
new vm.Script(read("js/i18n.js"), { filename: "js/i18n.js" }).runInContext(ctx);
const I = ctx.I18N;
if (!I) { console.log("i18n-check: FAIL: js/i18n.js does not define window.I18N"); process.exit(1); }

/* ---- languages */
const WANT = ["en", "zh", "es", "ru", "ja", "pt", "de", "fr", "ko", "pl"];
const codes = I.LANGS.map(function (l) { return l.code; });
if (codes.join() !== WANT.join()) fail("LANGS must be " + WANT.join(", ") + " in that order, found " + codes.join(", "));
I.LANGS.forEach(function (l) {
  if (!l.name || !l.flag || !l.html) fail(l.code + ": LANGS entry needs name, flag and html");
  if (!I.STR[l.code]) fail(l.code + ": no STR table");
});
Object.keys(I.STR).forEach(function (c) { if (codes.indexOf(c) < 0) fail("STR has a table for " + c + ", which is not in LANGS"); });

/* ---- keys and placeholders */
const EN = I.STR.en, enKeys = Object.keys(EN);
const ph = function (s) { return (s.match(/\{\w+\}/g) || []).slice().sort().join(" "); };
codes.forEach(function (c) {
  const T = I.STR[c]; if (!T) return;
  enKeys.forEach(function (k) {
    if (!Object.prototype.hasOwnProperty.call(T, k)) { fail(c + ': missing "' + k + '"'); return; }
    if (typeof T[k] !== "string" || !T[k].trim()) { fail(c + ': "' + k + '" is empty'); return; }
    if (ph(T[k]) !== ph(EN[k])) fail(c + ': "' + k + '" has placeholders [' + ph(T[k]) + "], English has [" + ph(EN[k]) + "]");
    if (T[k].indexOf('"') >= 0) fail(c + ': "' + k + '" contains a double quote');
  });
  Object.keys(T).forEach(function (k) { if (!Object.prototype.hasOwnProperty.call(EN, k)) fail(c + ': "' + k + '" is not an English key'); });
});
/* plural families */
const FORMS = ["one", "few", "many", "other"];
enKeys.forEach(function (k) {
  const m = k.match(/^(.*)\.(one|few|many|other)$/); if (!m) return;
  FORMS.forEach(function (f) { if (!Object.prototype.hasOwnProperty.call(EN, m[1] + "." + f)) fail('en: plural "' + m[1] + '" has no .' + f); });
});

/* ---- English names match the data the rest of the game (and the tools) read */
const same = function (k, want, where) {
  if (EN[k] !== want) fail('en: "' + k + '" is ' + JSON.stringify(EN[k]) + ", " + where + " says " + JSON.stringify(want));
};
LEVELS.forEach(function (d, i) { same("level." + (i + 1) + ".name", d.name, "js/levels.js"); });
OBSTACLES.forEach(function (o) {
  same("obstacle." + o.k + ".name", o.name, "OBSTACLES");
  same("obstacle." + o.k + ".body", o.body, "OBSTACLES");
});
Object.keys(R.DEATH).forEach(function (k) { same("death." + k, R.DEATH[k], "RULES.DEATH"); });
GEN.NAME_A.forEach(function (w) { same("maze.a." + w, w, "GEN.NAME_A"); });
GEN.NAME_B.forEach(function (w) { same("maze.b." + w, w, "GEN.NAME_B"); });
const nWords = GEN.NAME_A.length + GEN.NAME_B.length;
if (enKeys.filter(function (k) { return /^maze\.[ab]\./.test(k); }).length !== nWords) fail("en: maze.a.* / maze.b.* keys are not exactly GEN.NAME_A and GEN.NAME_B");

/* ---- ids used by the page and the game */
const html = read("index.html"), used = {};
html.replace(/data-i18n(?:-aria)?="([^"]+)"/g, function (m, id) { used[id] = "index.html"; return m; });
const game = read("js/game.js");
game.replace(/\btn?\(\s*"([^"]+)"\s*[,)]/g, function (m, id) { used[id] = "js/game.js"; return m; });
let nUsed = 0;
Object.keys(used).forEach(function (id) {
  nUsed++;
  const fam = FORMS.every(function (f) { return Object.prototype.hasOwnProperty.call(EN, id + "." + f); });
  if (!Object.prototype.hasOwnProperty.call(EN, id) && !fam) fail(used[id] + ' uses "' + id + '", which English does not have');
});
if (!/data-i18n="/.test(html)) fail("index.html has no data-i18n attributes");

/* ---- flags */
const ids = {};
codes.forEach(function (c) {
  let svg = "";
  try { svg = I.flagSVG(c); } catch (e) { fail(c + ": flagSVG threw " + e.message); return; }
  if (!/^<svg[^>]*viewBox="0 0 100 100"/.test(svg) || svg.indexOf("<clipPath") < 0 || !/stroke="currentColor"/.test(svg)) fail(c + ": flagSVG is not a clipped, outlined SVG");
  (svg.match(/\bid="([^"]+)"/g) || []).forEach(function (m) { if (ids[m]) fail(c + ": flag id " + m + " repeats"); ids[m] = 1; });
  const again = I.flagSVG(c);
  (again.match(/\bid="([^"]+)"/g) || []).forEach(function (m) { if (ids[m]) fail(c + ": a second flag reuses " + m); ids[m] = 1; });
});

/* ---- plurals pick the right forms */
const pick = function (c, n) { I.setLang(c); const s = I.tn("inf.mazes", n); I.setLang("en"); return s; };
[["ru", 1, "1 лабиринт"], ["ru", 3, "3 лабиринта"], ["ru", 5, "5 лабиринтов"], ["pl", 2, "2 labirynty"], ["pl", 12, "12 labiryntów"], ["en", 1, "1 maze"], ["en", 4, "4 mazes"]]
  .forEach(function (x) { const got = pick(x[0], x[1]); if (got !== x[2]) fail(x[0] + ": tn(inf.mazes, " + x[1] + ") is " + JSON.stringify(got) + ", expected " + JSON.stringify(x[2])); });

if (errors.length) {
  errors.forEach(function (e) { console.log("  FAIL  " + e); });
  console.log("i18n-check: FAIL (" + errors.length + " problem" + (errors.length > 1 ? "s" : "") + ")");
  process.exit(1);
}
console.log("i18n-check: ok, " + codes.length + " languages × " + enKeys.length + " keys, " + nUsed + " ids used by index.html and game.js, " + codes.length + " flags");
