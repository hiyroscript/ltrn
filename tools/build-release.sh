#!/usr/bin/env bash
# =============================================================================
# tools/build-release.sh <outdir>
#
# Builds the RELEASE version of Light's Translocation: only what the game needs
# to run, with every bit of developer code removed. The repo itself (and GitHub
# Pages) is the developer build; this script is the only way the release is
# made. A port of hiyroscript/shkr's.
#
#   1. copies index.html, css/ and js/ into <outdir>, nothing else
#      (no README.md, tools/, .github/ or .git)
#   2. deletes js/dev.js and js/dev-config.js
#   3. removes every line of index.html marked <!-- dev-only -->, and fails if
#      the two expected dev <script> lines are not marked (that means the
#      markers changed)
#   4. stamps <meta name="ltrn-build" content="dev"> with
#      "release · <short-sha> · <UTC date>"
#   5. GUARD: fails if anything in <outdir> still contains developer code or
#      text, if js/gen.js or js/gen-worker.js touches the page, audio, storage
#      or the developer hooks, if index.html (or the worker) loads a file that
#      is missing, or if the release has a file that nothing loads
#
# Exit status is non-zero on any failure. No npm, no dependencies: bash plus
# coreutils, grep, sed, awk and (optionally) git for the stamp.
# Set LTRN_BUILD_SHA to override the commit id in the stamp.
# =============================================================================
set -euo pipefail
export LC_ALL=C

fail() { echo "build-release: FAIL: $*" >&2; exit 1; }
[ $# -eq 1 ] && [ -n "$1" ] || { echo "usage: bash tools/build-release.sh <outdir>" >&2; exit 2; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
for f in index.html css js; do [ -e "$ROOT/$f" ] || fail "source is missing $f"; done

# ---------------------------------------------------------------- output dir
mkdir -p "$1"
OUT="$(cd "$1" && pwd)"
case "$ROOT/" in "$OUT/"*) fail "refusing to build into $OUT: it contains the source tree";; esac
case "$OUT/" in "$ROOT/js/"*|"$ROOT/css/"*|"$ROOT/tools/"*|"$ROOT/.github/"*|"$ROOT/.git/"*)
  fail "refusing to build into $OUT: it is inside a source folder";; esac
# only ever wipe an empty folder or a previous release build
for e in "$OUT"/* "$OUT"/.[!.]* "$OUT"/..?*; do
  [ -e "$e" ] || continue
  case "$(basename "$e")" in index.html|css|js) ;;
    *) fail "refusing to wipe $OUT: it is not empty and does not look like a release build (found $(basename "$e"))";; esac
done
rm -rf "$OUT"
mkdir -p "$OUT"

# ---------------------------------------------------------------- 1-2. copy, drop dev files
cp "$ROOT/index.html" "$OUT/"
cp -R "$ROOT/css" "$ROOT/js" "$OUT/"
rm -f "$OUT/js/dev.js" "$OUT/js/dev-config.js"

# ---------------------------------------------------------------- 3. strip dev-only lines
marked="$(grep -F '<!-- dev-only -->' "$ROOT/index.html" || true)"
grep -qF '<script src="js/dev-config.js"></script>' <<<"$marked" \
  || fail 'index.html: the dev-config.js <script> line is not marked <!-- dev-only --> (did the markers change?)'
grep -qF '<script src="js/dev.js"></script>' <<<"$marked" \
  || fail 'index.html: the dev.js <script> line is not marked <!-- dev-only --> (did the markers change?)'

awk 'index($0, "<!-- dev-only -->") == 0' "$OUT/index.html" > "$OUT/index.html.tmp"
mv "$OUT/index.html.tmp" "$OUT/index.html"

# ---------------------------------------------------------------- 4. version stamp
PLACEHOLDER='<meta name="ltrn-build" content="dev">'
[ "$(grep -cF "$PLACEHOLDER" "$OUT/index.html")" = 1 ] || fail "index.html must contain exactly one $PLACEHOLDER"
SHA="${LTRN_BUILD_SHA:-$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)}"
case "$SHA" in *[!0-9A-Za-z._-]*|"") fail "bad commit id for the stamp: '$SHA'";; esac
STAMP="release · $SHA · $(date -u '+%Y-%m-%d %H:%M UTC')"
sed "s|$PLACEHOLDER|<meta name=\"ltrn-build\" content=\"$STAMP\">|" "$OUT/index.html" > "$OUT/index.html.tmp"
mv "$OUT/index.html.tmp" "$OUT/index.html"
grep -qF "<meta name=\"ltrn-build\" content=\"$STAMP\">" "$OUT/index.html" || fail "could not stamp the build"

# ---------------------------------------------------------------- 5. guard
# Anything here means developer code or text reached the release. Keep the
# dev panel strings in sync with the UI text in js/dev.js.
leaks=0
leak() { echo "build-release: LEAK: $1" >&2; [ -z "${2:-}" ] || printf '%s\n' "$2" | sed 's/^/    /' >&2; leaks=$((leaks + 1)); }

hits="$(cd "$OUT" && find . \( -name dev.js -o -name dev-config.js \) -print)"
[ -z "$hits" ] || leak "developer files are present" "$hits"

for s in 'dev.js' 'dev-config.js' 'dev-only' 'lightstranslocation.dev'; do
  if hits="$(grep -rnF -- "$s" "$OUT")"; then leak "'$s' found" "$hits"; fi
done
for s in 'ltrn-dev' 'ltrnDev' 'Unlock all' 'Put progress back' 'Infinite Light seed' 'Set best to 0' 'Soundtracks'; do   # dev panel ids, classes and text
  if hits="$(grep -rniF -- "$s" "$OUT")"; then leak "developer panel text '$s' found" "$hits"; fi
done
# definitions of the dev globals (assignments, object keys, defineProperty); read-only uses are allowed
if hits="$(grep -rnE "LTRN_DEV(_INIT)?['\"]?\]?[[:space:]]*(=([^=]|$)|:)|defineProperty[^;]*LTRN_DEV" "$OUT")"; then
  leak "a definition of LTRN_DEV / LTRN_DEV_INIT was found" "$hits"
fi
# the only place allowed to mention the dev globals at all is the inert hook in game.js
if hits="$(grep -rlF 'LTRN_DEV' "$OUT" | grep -vx "$OUT/js/game.js")"; then
  leak "LTRN_DEV is mentioned outside js/game.js" "$hits"
fi
if grep -qF 'content="dev"' "$OUT/index.html"; then leak "index.html still carries the dev build meta"; fi
# Infinite Light's generator and its worker stay pure (no page, audio, storage or developer hooks), so the tools, the
# parity check and the worker run the same file the game does
for f in js/gen.js js/gen-worker.js; do
  [ -f "$OUT/$f" ] || { leak "$f is missing from the release"; continue; }
  if hits="$(grep -nE 'document\.|window\.|localStorage|AudioContext|LTRN_DEV' "$OUT/$f")"; then
    leak "$f reaches outside the generator (it must stay pure)" "$hits"
  fi
done

# every local <script src> / stylesheet must exist in the release ...
refs="$(grep -oE '<(script|link)[^>]*(src|href)="[^"]*"' "$OUT/index.html" | sed -E 's/.*(src|href)="([^"]*)"/\2/' \
  | grep -vE '^(https?:|//|data:|$)' || true)"
[ -n "$(grep -oE '<script[^>]*src="' "$OUT/index.html")" ] || leak "index.html has no <script src> at all"
while IFS= read -r ref; do
  [ -z "$ref" ] || [ -f "$OUT/$ref" ] || leak "index.html loads $ref, which is not in the release"
done <<<"$refs"
# ... and so must the one file index.html doesn't load itself: Infinite Light's worker, which js/game.js starts
# (new Worker) and which loads its own scripts (importScripts, beside it in js/). It is the only exception.
WORKER=js/gen-worker.js
grep -qF "new Worker(\"$WORKER\")" "$OUT/js/game.js" \
  || leak "js/game.js does not start $WORKER (if the worker moved, update WORKER here and in tools/parity-check.js)"
imports=""
if [ -f "$OUT/$WORKER" ]; then
  imports="$(grep -oE 'importScripts\([^)]*\)' "$OUT/$WORKER" | grep -oE '"[^"]+"' | tr -d '"' | sed 's|^|js/|' || true)"
  [ -n "$imports" ] || leak "$WORKER imports no scripts (did its importScripts change?)"
  while IFS= read -r ref; do
    [ -z "$ref" ] || [ -f "$OUT/$ref" ] || leak "$WORKER imports $ref, which is not in the release"
  done <<<"$imports"
fi
loaded="$(printf '%s\n%s\n%s\n' "$refs" "$WORKER" "$imports")"
# ... and the release holds nothing else: every file is index.html or loaded by it (or by the worker)
while IFS= read -r f; do
  f="${f#./}"
  [ "$f" = index.html ] || grep -qxF -- "$f" <<<"$loaded" \
    || leak "$f is in the release but nothing loads it (delete it, or load it from index.html)"
done < <(cd "$OUT" && find . -type f | sort)

[ "$leaks" -eq 0 ] || fail "$leaks guard check(s) failed; the release in $OUT must not be used"

nfiles="$(find "$OUT" -type f | wc -l | tr -d ' ')"
echo "build-release: ok: $OUT ($nfiles files, $STAMP)"
