# Light's Translocation

A wall-walking maze game. Dash until you hit a wall, dive through walls, never cross your own trail.

30 levels, 15 obstacles, and **Infinite Light**: an endless run of mazes made as you play, each one new, at the difficulty of level 10, 20 or 25. No build step: it is a static page with a canvas, a stylesheet and nine plain scripts (and a worker that runs one of them off the page's thread; the developer build that this repo is adds two of its own, see [Builds](#builds)), with a soundtrack computed live in the browser (no audio files): a home track and three level tracks, all on one heist theme.

The mazes use the look of Practice Ground, the training room in [hiyroscript/alva](https://github.com/hiyroscript/alva): each maze is a grey training block set in that gridded room, its walls tall blocks whose faces drop to the floor below the stickman's feet, drawn in 2D canvas with perspective, gradients, bevels and soft shadows (no 3D models or libraries).

## Play

- **Developer build:** https://hiyroscript.github.io/ltrn/ serves this repo as-is, and the repo is the developer build. All 30 levels are unlocked with three rainbow stars, and Settings has a developer section for unlocking, resetting and putting progress back, for playing Infinite Light from a chosen seed, and for listening to the soundtracks. Opening the repo's `index.html` from disk gives the same build.
- **Release build:** the normal game, ready to upload to itch.io, Newgrounds and similar sites. Download [`lights-translocation.zip`](https://github.com/hiyroscript/ltrn/releases/download/latest/lights-translocation.zip) from the rolling `latest` release, or from the `lights-translocation-release` artifact of any **Build release** run on the Actions tab. `index.html` is at the root of the zip. See [Builds](#builds).

Either way there is nothing to install: open `index.html` in a browser.

## How to play

**Controls**

| Input | What it does |
|---|---|
| Swipe (touch) | Move in the swipe's direction |
| Arrow keys or WASD | Move up / right / down / left |
| `R` | Restart the current run |
| `Esc` | Pause during a run; close Settings or Levels (in Settings, while the language list is open, the first `Esc` closes only the list) |
| `←` / `→` on the home screen | Browse levels |
| `Enter` / `Space` on the home screen | Play the selected level; with Infinite Light's orb or slider focused, start a run |
| Drag or tap Infinite Light's slider | Pick easy, medium or hard |
| `←` `→` `↑` `↓`, `Home`, `End` on the focused slider | Step through the difficulties (the arrows only move the slider while it has the focus) |
| `Esc` while the next maze is still being made | End the Infinite Light run |
| `←` `→` `↑` `↓`, `Home`, `End`, `Enter` in the language list | Move between the languages (wrapping), jump to the ends, pick one |

On the pause card **quit**, and on the cleared card **home**, are hold buttons: press and hold them to confirm.

**The home screen** is split down the middle by a dotted line. On the right is the level card: the selected level's number, name and best stars, the arrows to browse, its play orb and a label. On the left is Infinite Light: its best run at the chosen difficulty, its own play orb and, under it, the difficulty slider, whose thumb is a face that gets crosser the harder you set it. Under both runs the demo strip, where the stickman loops through a little maze. Right under the **settings** chip, a small round flag of the current language opens Settings with the language list open. On the narrowest phones (under 360px wide) the two cards stack, Infinite Light on top, with the dotted line across between them.

**The goal** is to reach the chest.

**The stickman always stands on a wall** when it comes to rest. Every move is one swipe, and what it does depends on what is directly ahead:

- **Dash**: swipe towards open floor and you slide in a straight line, cell by cell, until the next cell ahead is a wall (or the edge of the maze). Gaps in the wall beside you don't stop you, and it works the same along the wall you stand on or away from it: swipe away from the floor and you leap up to the ceiling. Where there is no wall beside you on the way, you are in the air.
- **Where a dash stops**: if you ran along your wall and it is still beside you at the stop, you skid to a stop on it. Otherwise you plant your feet on the wall you hit: after a run along a wall you land on the wall ahead facing up it, and after a leap away from a wall you flip over and land feet first on the far one.
- **Phase (dive)**: swipe into a wall that has open floor somewhere behind it, and you pass through every wall cell in that row and land on its far side, feet on it. Phasing leaves no trail. If there is nothing behind the wall, the swipe does nothing.

Dashes paint every floor cell they touch with your trail, the one you start from included. **Entering a cell you have already painted ends the run**, by any move, a phase landing included. A run also ends if you hit an obstacle or are left with nothing to hold on to. When a run ends, or you are stuck with no move left, the level restarts automatically and the attempt counter goes up.

**Stars and par.** Each level has a par: the fewest cells any solution can fill. Stars are awarded on clearing from how many cells you filled (`starsFor` / `starBands` in `js/rules.js`). With `extra` = cells filled − par:

| Result | Condition |
|---|---|
| Rainbow (all three stars turn rainbow) | `extra ≤ 0`: you matched par |
| Three stars | `extra ≤ max(1, ceil(par × 0.25))` |
| Two stars | `extra ≤ max(2, ceil(par × 0.6))` |
| One star | anything else that reaches the chest |

For example, with par 6: rainbow at 6 cells, three stars at 8 or fewer, two at 10 or fewer. Internally the rainbow tier is star value 4; it is shown as three rainbow stars, not a fourth star. The HUD shows the stars your current fill would earn, and the par as "min". Your best stars and fewest cells per level are saved. Clearing a level unlocks the next one.

## Obstacles

A new obstacle comes in on every odd level, with a card and a live preview the first time you play that level (unless you turn the cards off in Settings).

| Obstacle | Level | What it does |
|---|---|---|
| Laser | 1 | A beam across the path. Dash into it and you're zapped, so find a wall to dive through instead. |
| Spike block | 3 | Standing on any face of it ends the run, and so does a dash that runs along it. |
| Warded wall | 5 | Runes seal this wall: you can't dive through it. You can still stand on it and dash along it. |
| Goo | 7 | Sticky floor. A dash that runs into goo stops right there, even with open floor ahead. |
| Crumbling block | 9 | It holds you while you stand on it, then collapses into open floor the moment you let go. |
| Key and gates | 11 | Gates are solid and can't be dived through. Run over the key and every gate opens. |
| Pulse laser | 13 | Flips every move: on for one move, off for the next. A solid beam is on for your next move; a dotted one is off. |
| Sentry | 15 | An eye in the wall that watches its row and column. You can dash through its sight, but never end a move in it. |
| One-way wall | 17 | You can dive through it only the way its arrows point. |
| Switch blocks | 19 | Landing on the switch stops you and swaps the blocks: magenta ones open, teal ones close, and back again next time. |
| Portals | 21 | Enter one and you come out of its twin. Coming out leaves no trail, but its twin's cell must still be clear. |
| Null field | 23 | Inside the hatched field you can't dive: not out of it, and not into it. |
| Magnet | 25 | Enter any cell in a magnet's row or column and it pulls you straight across onto its face, painting the cells on the way. |
| Light shards | 27 | The chest stays sealed until you have taken every shard. Passing a sealed chest counts as an ordinary cell. |
| Saw | 29 | Runs back and forth on its track, one cell for every move you make. Don't meet it, and don't stop where it's going. |

### Map characters

Levels in `js/levels.js` are drawn as arrays of strings, one character per cell (`CHARS` in `js/rules.js`):

| Char | Meaning | Char | Meaning |
|---|---|---|---|
| `#` | wall | `E` | sentry |
| `.` | floor | `U` `R` `D` `L` | one-way wall (dive only this way) |
| `S` | start | `w` | switch |
| `C` | chest | `r` | magenta block |
| `-` | laser | `b` | teal block |
| `^` | spike block | `p` `q` | portals (a twin pair) |
| `X` | warded wall | `n` | null field |
| `g` | goo | `M` | magnet |
| `%` | crumbling block | `*` | light shard |
| `k` | key | `s` | saw |
| `G` | gate | `o` | saw track |
| `~` `=` | pulse laser, on during even (`~`) or odd (`=`) moves | | |

## Infinite Light

An endless run of procedurally generated mazes. Press Infinite Light's orb and you are dropped into a maze made moments ago (or ahead of time, while you were on the home screen); reach its chest and, instead of the cleared card, the result flashes up for a moment (cells filled against the minimum, and the stars), the screen wipes shut from the chest and opens on the next maze, its number and name shown in between. It goes on until you quit.

| Difficulty | Face | Each maze is as hard as | Target D (measured, not stored) |
|---|---|---|---|
| Easy | 😄 grinning | level 10, Cinder Fall | ≈ 53.05 |
| Medium | 😬 grimacing | level 20, Turning Tide | ≈ 137.60 |
| Hard | 😡 cross | level 25, Polestar | ≈ 220.08 |

Hard was first pinned to level 30 (Last Light, D ≈ 352.77). A maze that hard took this generator from two to well over ten minutes to find on a desktop CPU (most tries stall near D ≈ 300), far too long to keep one ready on a phone, so it is pinned to level 25 instead, the hardest level it can make reliably while you play; `GEN.DIFFS` names the level, so moving it back is a one-line change.

The targets are read from the levels themselves: the generator measures level 10, 20 or 25 with the same formula as `tools/difficulty.js` (and keeps the result in the save, checked against the level, so a retuned level moves its difficulty with it). Every one of the 15 obstacles can turn up at every difficulty, with no obstacle cards or demos, and the ones a run hasn't seen for a while are the likeliest to come next, so they all come round, on Easy too (Easy's mazes still score level 10's D as a whole).

A maze plays exactly like a level: the same rules, swipes and keys, deaths and automatic restarts (of the same maze), `R` to restart it, `Esc` to pause. There are no hints. The HUD shows `infinite · easy`, the maze's number in the run and its name, the cells filled, the minimum and the stars your fill would earn, and your attempts at this maze. The pause card shows the run so far (mazes cleared, stars, the difficulty); its **quit** (held) ends the run, and a summary shows the mazes cleared, the rainbows and your best, with **again** and **home**. Your best run (most mazes cleared) is saved for each difficulty as you go.

**How a maze is made** (`GEN.make` in `js/gen.js`). Nothing comes from a list: there are no stored maps, and the 30 levels are never shuffled, mirrored or reused. Each maze gets a fresh 32-bit seed from `crypto.getRandomValues`, and everything about it follows from that seed (so a maze can be made again from it). A try:

1. **Size and obstacles.** A width and height round the target level's (10×10, 12×14, 13×17), a step or two either way, within what fits the screen, and wider than tall on a landscape screen. Then a set of obstacle kinds, as many as the level has give or take one or two, drawn with weights that favour the kinds the run hasn't seen lately. Hard mazes always have a null field among them, as levels 23 to 30 (level 25 among them) do: without one, a maze that size has more states than can be walked (every wall can be dived through), so it couldn't be measured.
2. **A random map**: a border of wall, random walls and floor inside, the start, the chest and the obstacles put down where they can go (portals in a twin pair, a gate with every key, magenta or teal blocks with every switch, a saw on a straight track, beams between two walls, the null field as a block of the map). The first map that can be solved and measured is kept.
3. **Annealing towards the target D.** Each candidate is a small change (a wall flipped, the start or chest moved, an obstacle moved) and is measured for real: `analyze` walks its whole state graph, and once it is near the target `relevance` takes each obstacle away and re-solves. Floor no state ever reaches is filled with wall, an obstacle that doesn't matter is moved next to the optimal route (or left out, as long as the maze keeps at least its level's count of kinds less two), and a solid mass of wall or a scrap of floor is broken up. A try runs on while it keeps getting better, warms up again from its best if that is close, and otherwise gives way to a fresh try from a new seed.
4. **Accepted only when every rule holds**, all checked with the real rules and solver: it can be solved and no measure gave up; **D is within ±2% of the target** (the levels' own band), widened to ±5% only once a budget of candidates has been spent (counted, not timed, so a seed always gives the same maze), and never further; **every obstacle matters**; **no floor is unused**; beams are shaped right; at most 3 scraps of floor and 4 solid 3×3 masses (the levels' own limits), and at least 42% of the inside floor (the levels have 44% to 63%); the start is on the floor with at least two first swipes that do something and live, and no single swipe opens the chest; medium and hard mazes have at least one trap. A maze that fails any rule is never used: it keeps trying instead.
5. **Unlike the others.** A maze's signature is its obstacle kinds, size, start and chest corners, first move, its `sol`, and a fingerprint of its layout (the map cut into a 4×4 grid of wall density). A candidate is turned down if it has the same `sol` as, or the same obstacle kinds and a layout too alike (correlation of the fingerprints, with a little of the likeness of the `sol` move sequences) to, any of the run's last 50 mazes, the ones waiting to be played, or the 30 levels. It is also nudged away from the previous maze's start and chest corners and first move.

Each maze is named from its seed in the levels' flavour, a light, fire, stone or weather word and a place (Ember Hollow, Slate Crossing, Frost Kiln…), never a level's name and never twice in a run. The name is made in English (`GEN.name`, from the word lists `NAME_A` and `NAME_B` in `js/gen.js`) and shown word by word in the current language (see [Languages](#languages)).

**A run from a seed.** A normal run plays the mazes made ahead for it, each from a fresh seed of its own (and the weights and mazes to avoid of the moment it was begun), so it can't be played again. A run can instead be made from one 32-bit seed (`GEN.runOrder`): maze *i* (from 0) gets the seed + *i* × 7919, weights that favour the kinds that run hasn't seen for a while, and the run's last mazes to stay unlike, and nothing else, not even the screen's shape, so the same seed and difficulty make the same mazes on any device. Its mazes are made for it alone, in order, one at a time (each follows from the ones before it), while the mazes made ahead wait; "again" on its summary plays it again, at once. `tools/infinite-check.js` and `tools/parity-check.js` make their runs this way, and the developer build plays one from a typed seed (see [Builds](#builds)), so a maze the check flags can be played in the browser: seed 20260101 on Easy opens with Salt Cistern and Soot Lock, as the check's table shows.

**Where it runs.** Making a maze can mean walking hundreds of thousands of states, so it never runs where it could hold up a frame: `js/gen-worker.js` runs `GEN.make` in a Web Worker (two at once on a phone or computer with the cores for it). Where the page can't start a worker (most browsers refuse one to a page opened from `file://`) the same code runs on the page's own thread a few milliseconds at a time between frames: every long job in `js/gen.js` is written as a step-wise job (a `function*` that yields every so often), which the tools and the worker simply run to the end. Up to two mazes are kept ready for the difficulty being played or picked on the home screen; the next is begun the moment one is taken, so the next maze is almost always there when the chest opens. If it isn't, the light breathes in the wipe until it is (`Esc` or **end run** leaves). Mazes made and not yet played are kept in the save, so the next visit starts with one ready.

**How long a maze takes.** Measured with the code as it is, on one core of a cloud server's Intel Xeon at 2.1 GHz (headless Chromium for the browser rows):

| | Easy | Medium | Hard |
|---|---|---|---|
| Node, one maze at a time (`GEN.make`) | median 0.5 s, slowest 9 s | median 7–28 s (from run to run), slowest 1¾ min | median 52 s, slowest 3½ min |
| Browser, two workers side by side | a maze every 1.2 s (each 1.6 s median) | a maze every 12 s (each 30 s median) | a maze every 65 s (each 3 min median) |
| Page's own thread (`file://`), CPU throttled 4× (devtools' mid-tier phone) | median 6 s, slowest 43 s | median 32 s, slowest 1.5 min | 5.7 min for the one maze timed (a quick one: 1,069 candidates, where the median is about 1,500), so about 8 min typically |

Devtools' CPU throttling slows only the page's thread, not workers, so the last row is the measure of a phone-class CPU (and the worst case: no workers, and frames come first). On a phone with workers, expect roughly two to three times the browser row: Easy and Medium keep well ahead of play, and a Hard maze (level 25 takes a good few minutes to solve) is normally ready by the time the one before it is; only the very first Hard maze on a device can mean a wait, and mazes made ahead are kept for the next visit. While mazes are made on the page's thread the frames stay on time (16.7 ms at the median, 95th percentile and worst, measured): the work runs after each frame is drawn, up to 11 ms into it.

**Trade-offs.** Hard is pinned to level 25 rather than level 30 (see above). D lands within ±2% almost always on Easy and Medium; on Hard about one maze in four needs the ±5% band (and never more). Hard mazes always include a null field. An obstacle that doesn't matter may be left out, so a maze's kinds can end up to two below its level's count (Easy keeps at least two), and each maze must have about as much floor as the levels (at least 42% of the inside) and no more solid wall masses than they do: rules of their own, on top of the levels', that keep a maze looking like one.

`tools/infinite-check.js` runs from fixed seeds picked so the run takes about three and a half minutes; from the game's random seeds a run takes what the table says.

## Languages

The whole game can be played in ten languages. English is the main one: it is the default, and any string missing from another language falls back to it.

| Code | Language | Flag | `<html lang>` |
|---|---|---|---|
| `en` | English | United States | `en` |
| `zh` | 中文 (Mandarin, Simplified Chinese) | China | `zh-Hans` |
| `es` | Español | Spain | `es` |
| `ru` | Русский | Russia | `ru` |
| `ja` | 日本語 | Japan | `ja` |
| `pt` | Português (Brazil) | Brazil | `pt-BR` |
| `de` | Deutsch | Germany | `de` |
| `fr` | Français | France | `fr` |
| `ko` | 한국어 | South Korea | `ko` |
| `pl` | Polski | Poland | `pl` |

- **Choosing.** Settings has Language as its first row: a chip with the current language's round flag and its own name. It opens a list of all ten, the current one marked (`aria-pressed`, `aria-current`). Arrow keys move between them, `Home` / `End` jump to the ends, `Enter` picks, `Esc` closes the list. Picking applies at once, with no reload: every screen, card, the HUD, the hints of the first levels, the toasts, Infinite Light's card, slider, interlude and summary. The round flag under the home screen's "settings" chip shows the current language and opens Settings with the list open.
- **Default.** Until the player picks one, the game uses the first of the browser's languages (`navigator.languages`) it has, matched by prefix (`zh-TW` → 中文, `pt-PT` → Português, `fr-CA` → Français), else English. That guess is not saved; a choice is (`lang` in the save, `null` until then). Resetting progress keeps it. `<html lang>` follows the language, so screen readers, hyphenation and fonts follow it too.
- **Names.** Level and obstacle names are translated, and read the same on the home card, the HUD, the obstacle cards, the Levels legend and the cleared card. `js/levels.js` keeps its English names (and obstacle descriptions) as data, since the tools read them; the game shows `level.<n>.name`, `obstacle.<k>.name` and `obstacle.<k>.body` from `js/i18n.js`. Infinite Light's maze names are made in English by `GEN.name` and shown through `inf.mazeName`, which puts the two translated words (`maze.a.<word>`, `maze.b.<word>`) in the language's order: *Ember Fall* is *Cascada de brasas* in Spanish, *Kaskade der Glut* in German, 残り火の滝 in Japanese. The deaths (`RULES.DEATH` in `js/rules.js`) are `death.<why>`. The game's own name, *Light's Translocation*, stays as it is.
- **Fonts.** Every script comes from system fonts: `--disp` and `--mono` in `css/style.css` start with the platform's own UI and mono faces and end in Cyrillic-capable sans faces and a CJK stack (`--cjk`) whose order follows `:lang()`, so Han characters get Chinese shapes in Chinese and Japanese shapes in Japanese. The canvas's one piece of text (a sealed chest's gem count) uses the same `--mono` (`RENDER.setFont`). In Chinese, Japanese and Korean the wide letter-spacing of tags, chips and labels is dropped. Long words (German, Russian, Polish, Portuguese) wrap or hyphenate instead of running out of their box, a title with a word too long for its card shrinks until it fits, and a katakana word breaks only after its `・`. On a narrow phone, the HUD's stars and minimum move to a row of their own rather than cut a number off.
- **Flags** are drawn as inline SVG by `I18N.flagSVG(code)`: no image files and no emoji (Windows has no flag emoji). Each flag covers its circle like `object-fit: cover`, centred on the part that matters, with a thin dark outline; the US flag shows its canton and stripes with a reduced star pattern, Spain has no coat of arms, Brazil's globe has no motto, and France uses three equal bands. Every flag gets its own clip-path ids.

The engine, the flags, the Settings row, the home flag and the check are hiyroscript/shkr's, unchanged.

**Adding a string.** Give it a stable id, add it to `STR.en` in `js/i18n.js` with the English text, then to every other language. In the page, mark the element `data-i18n="id"` (text) or `data-i18n-aria="id"` (`aria-label`); in `js/game.js`, use `t("id")`, with `{name}` / `{n}` placeholders filled from `t("id", { name: ... })`. A count that changes the words uses a plural family (`id.one`, `id.few`, `id.many`, `id.other`) and `tn("id", n)`, which picks the form with `Intl.PluralRules`. Run `node tools/i18n-check.js`.

**Adding a language.** Add it to `LANGS` in `js/i18n.js` (code, its own name, flag id, `<html lang>` code), a full `STR` table with every English key, and a flag in `FLAGS`. If its script needs other fonts, extend the stacks in `css/style.css`. `tools/i18n-check.js` lists the ten languages it expects, so update it too.

`node tools/i18n-check.js` fails if a language is missing a key English has or has one English doesn't, if a string is empty or has a double quote, if a string's placeholders differ from the English ones, if a plural family is incomplete, if the English level or obstacle names or descriptions drift from `js/levels.js`, the deaths from `js/rules.js` or the maze-name words from `js/gen.js`, if `index.html` or `js/game.js` uses an id English doesn't have, or if a flag doesn't draw. It runs first in CI, on every push and pull request, and on every release build. The developer-only UI (`js/dev.js`) stays in English and isn't checked.

## Music

A soundtrack on one theme, the mission (a heist: spy films, safecracking, laser grids, a crew on a clock, the getaway), in four tracks. There are no audio files: every sound is computed in the browser with Web Audio, by the engine ported from [hiyroscript/shkr](https://github.com/hiyroscript/shkr) (itself on hiyroscript/alva's notation and instruments). The music never touches the rules, the levels or the drawing.

### What plays when

- **Home**: the home track, *Safehouse*, from the first tap or key press (browsers allow sound only after one), looping for as long as you stay on the home screen, Levels or Settings.
- **A level starts** (Play, "next level" or "replay" on the cleared card): one of the three level tracks, *Infiltration*, *The Vault* or *Getaway*, picked at random among the two that didn't just play, so two levels in a row never share a track. It crossfades in (0.8 s from the home track, 0.6 s from another level track), plays under the obstacle card, and loops for as long as the level is played.
- **Deaths, getting stuck and restarts** (the HUD's restart button, `R`, the pause card's restart) are not new levels: the track plays straight through them, never restarted or interrupted.
- **Cleared card**: the level's track plays on under it, 6 dB lower, until "next level", "replay" or "home".
- **Infinite Light**: launching a run (or "again") is a level start, and so is each new maze after one is cleared: a new random track, never the one before. Deaths and restarts inside a maze keep it. Ending the run (quit, or "end run" while a maze is made) crossfades back to the home track under the run's summary.
- **Home again** (quit from the pause card, "home" on a card): the home track, crossfaded over 0.8 s.
- **Pause**: the pause card suspends the music, and resume (or restart) picks it up where it was. A hidden tab suspends it on any screen; it comes back with the tab unless the pause card is up.
- **Volume**: Settings → Music, 0 to 100, live. At 0 the music is silent and everything else carries on.

### The tracks

All four are built on one hook, **the mission motif**: a chromatic creep on the fifth (the fifth, a semitone up, a semitone more, back down: semitones 7 8 9 8) answered by a leap to the octave that falls back through the major seventh to the fifth. Eight bars: creep, leap, the creep again climbing back, a sigh onto the fifth (open); the creep, the leap a third higher, a run down the harmonic minor, and home (the ninth, the seventh below, the tonic). Its progression is i(maj7) i(maj7) VImaj7 V7 | i(maj7) iv7 V7 i(maj7), and every cadence of the hook lands on the **spy chord**, the minor-major seventh (degree 1 with the `7` shape in `harmonicMinor`), so the four sound like one family. The home track introduces it; each level track is a remix of it in its own style.

All four are written as **remixes of a top secret mission score**: the score's own language under club production. The score: **the mission ostinato** (low staccato strings and the bass in sixteenths grouped 3-3-3-3-2-2, so a 4/4 bar feels like an odd meter and the clock is running, dipping to the flat second), **the spy line** (the tonic sliding down a semitone at a time inside the minor chord), the hook on a brass section, surf-guitar twang, a 60s organ, bongos on the ostinato's accents, a military snare and taiko in the builds, and the mission's signals: sonar pings, a heartbeat, morse-code blips, laser-grid zaps, a safe dial's tumbler clicks, an alarm two-tone, a siren, a dissonant string cluster swelling under each build. The production: intros (and the Vault's breakdown) opening out of a low-pass, trance-gated chords and pumping stabs in the drops, the hook's note stuttered into every drop, and the remix layer (see the engine, below).

| Track | Tempo, key | Style | Loop |
| --- | --- | --- | --- |
| **Safehouse** (home) | 96 bpm, D dorian, light swing | The briefing: a downtempo spy remix. A heartbeat and a sonar ping under the spy line on strings open it, a low Rhodes vamps the creep; the Rhodes states the motif in D harmonic minor with a surf guitar twanging in its gaps and morse code in the distance; a cool dorian bridge (G7, Dm7) on vibraphone; every phrase lands on the spy chord. Upright bass, a dusty trip-hop kit, muted brass stabs. Pass 1 sparse, pass 2 the full band, pass 3 the motif on vibraphone over a half-time feel, pass 4 back home with the guitar tremolo-picking the creep. Never above energy 1: no drops. | 3:00 (4 passes of 18 bars) |
| **Infiltration** | 112 bpm, E harmonic minor (phrygian intro and outro) | Stealth. Out of a low-pass: a drone, a heartbeat, sonar, the clock ticking and the ostinato creeping in; the motif on music box then vibraphone over pizzicato or the ostinato, bongos, laser zaps; builds of sixteenth strings, taiko, military snare and a string cluster; drops with the motif on brass under a filtered saw, gated chords; a breakdown of strings and choir under the motif at half speed; a climax an octave up on a bright lead over the brass. Pass 2 adds counter-lines, bongos and the gated pad, pass 3 the motif in thirds, lifted a semitone. | 5:09 (3 passes of 48 bars) |
| **The Vault** | 122 bpm, A dorian / harmonic minor, swung sixteenths | 60s spy-funk and house: safecracking. The intro is the dial (tumbler clicks and a clunk) opening out of a low-pass; a surf guitar picks the motif's first half as a riff over the dorian vamp (Am7, D7) with a Hammond organ chopping the off-beats, punchy bass, cowbell and bongos; brass stretches the creep into each drop under a riser and the lead stutters in; the drops chop the motif into call and response (brass calls each creep, the lead answers each leap), brass hits on the spy chord, gated chords, house bass; a filtered koto breakdown with the dial clicking; the second drop a whole tone up, in B (the door opens), the brass a third under the lead (`shift`). Pass 2 chops the brass into sixteenths, pass 3 tremolo-picks the guitar (`repeat`). | 4:20 (3 passes of 44 bars) |
| **Getaway** | 140 bpm, C minor | The chase. A siren and an alarm two-tone over a ghosted bass, out of a low-pass; then the ostinato on strings and bass together, a breakbeat with ghost notes and bongos, a pluck arpeggio, the supersaw growling the creep low; builds of sixteenth strings, taiko, military snare, a string cluster and timpani, the brass stuttering in; drops with the motif on the supersaw over a brass section an octave down, choir, strings and gated chords (pass 2 re-rhythms it 3-3-2); the second drop an octave up; and the third build turns to C major so the final drop plays the same motif in ionian: the escape works. Three drops a pass. | 3:19 (2 passes of 58 bars) |

Every level track has an intro, a 4- or 8-bar build before each drop, two or three drops a pass, a breakdown, and different parts on each pass; a whole loop runs well past two and a half minutes before it repeats exactly (the home track's, three minutes).

### How a track is written

`js/themes.js` writes the four in the notation of `js/synth.js` (described at its top): melodies in scale degrees (`>5:4 3:2` = degree 5 for a quarter, accented, then 3 for an eighth; `'` / `,` octaves, `#` / `b` semitones, `.:4` a rest), chord-relative lines in chord tones only (`R 3 5 7 8 9 10 12`), a chord a bar (`1 4 6 5`, shapes `7`, `add9`, `sus2`, `sus4`, `5`: `47` is the 4 chord with its seventh), and drum lines a character a sixteenth (`X` accent, `x`, `o` ghost). Because a melody is in degrees, the same hook reads in any mode: the dorian spelling (`6b`, `7#`) sounds exactly the harmonic minor one, and Getaway's final drop plays the harmonic minor degrees in ionian.

A theme has `name`, `bpm` (free: the game is turn-based, so nothing has to keep time with it), `tonic` (the MIDI note of degree 1), `scale`, `swing`, `reverb`, `delay`, `level`, its `channels` (an instrument: a `tone` rendered per note, a `synth` built live or a `drum`, with its `gain`, `pan`, `octave`, sends and its `role`: lead, answer, harmony, bass, drums or fx) and its `parts`. Its sections are written with shkr's `build()`: a `song` list of `[name, bars, chords, play, options]`, where `mel(lines, last, { vel, octave, shift, repeat })` fits a melody to its section and ends it on the cadence `last`, and a channel's entry can be a list, one entry a pass. The sections in order are the theme's `loop`, played `passes` times before it repeats exactly; `lift` moves a whole pass by some semitones. A section's options: `energy` (below), `scale` (its own mode), `transpose`, `filter` (`[from, to]` in Hz: a sweep on the remix's low-pass across the section, never on a bar that builds or drops), `crash` (on its first bar), `fill` (the beat of its last bar), `riser` (into its end).

### The engine

`js/music.js` is shkr's engine, trimmed to what this game needs (nothing in it reads a level, a chart or the game's clock):

- **Master**: the mix → broad shelves → a glue compressor → a limiter → a safety curve (straight to 0.8, easing into a ceiling of 0.97) → the volume → a pause fade → out.
- **A bus per theme**: a 30 Hz high-pass, its own reverb and tempo-synced ping-pong delay (every channel sends to them: reverb and delay live on the bus, never on a note), the kick's pump (`duck` on the kick, `pump` on what it pumps), and the remix's low-pass and drop-out gate. `MUSIC.play(theme, fade)` gives the new theme a bus of its own and fades it in with an equal-power curve while the old bus fades out over the same time; the old one is let go once silent, so a crossfade never cuts a note off.
- **Songs**: `makeSong` writes a theme's whole loop up front as note events on a grid of 48 ticks a beat (bar by bar, `SYNTH.renderBar`), every note's velocity varied a little, and the remix on top. The scheduler plays what falls inside a 0.3 s look-ahead, every 25 ms and every frame, and schedules the next loop's first events with the same look-ahead as any other, so the seam is seamless; an event more than 20 ms late is skipped, never bunched up. It renders the tones of the next 3 seconds with what time a call has left, a tone at a time (a chord's tones one per turn, so no call renders a whole chord), and on the home screen idle frames make the level tracks' drums and songs ahead (`MUSIC.warm`), so a level's start renders only its first bar's notes. A theme's bus is built before its clock starts (setting up a reverb takes a moment), so its first notes are never late. Tones no playing theme needs are let go.
- **The remix**, from each section's `energy` (0 intro, 1 groove, 2 build, 3 peak / drop, 4 climax / second drop), with shkr's rules unchanged: the bar before a rise in energy into 3 or 4 is the build (the low-pass opens on the whole theme from 1 kHz, a snare roll speeds up from eighths to thirty-seconds under a noise sweep, the last sixteenth drops out); the drop lands on a sub boom; peak bars add a four-on-the-floor kick (where the theme's own kick leaves room), open hats on the off-beats, a sine sub on the chord's root and off-beat chord stabs that pump with the kick; the climax adds claps on 2 and 4; a breather right before a drop sinks into a low-pass wash. A loop is read round, so the bar before its first is its last.
- `MUSIC.init()`, `play(theme, fade, opt)` (`opt`, to hear a theme in parts: `at`, the beat of its loop to start from; `mute`, roles to leave out, `remix` for the remix layer and the sections' sweeps; the game never passes it, the developer build's Soundtracks screen does), `stop(fade)`, `suspend()` / `resume()` (a few milliseconds' fade around the context's own, so a pause never clicks), `setVol(v)`, `duck(on)`, `renderStats(theme, seconds, opt)` (an offline render, for the check), `info()` (what plays: name, beat, pass, section), and `ctx`, `current`.

### Mixing rules

Kept true by `tools/music-check.js`:

- **Never clips**: an offline render of every whole loop at full volume peaks under 0.97.
- **Level-matched**: the three level tracks' RMS (over a whole loop) within 1.5 dB of each other, the home track no more than 2.5 dB under them. Within a track each role is set by measurement (K-weighted stems from `renderStats` with `only`): the melody about -22 dB, harmony and bass about -25.5, drums about -24 (softer on the home track's brushes), the answers a few dB under the melody; then the theme's `level` sets the whole.
- **Voices**: at most 60 at once (shkr's cap), and no event scheduled late (`stats.skipped` stays 0 in normal play).
- **Notation**: every bar of a melody or line is exactly 16 sixteenths; lines use only chord tones (`R 3 5 7 8 9 10 12`); every channel names a known instrument and a role; no chord part on a synth that plays one note at a time (lead, bass, drone, siren...).
- **Placement**: the bass mono and centred, every lead centred, answers and harmony panned; reverb and delay on the bus, not per note.

Measured today: peaks 0.60 to 0.72; the level tracks at -18.4 to -18.8 dBFS RMS over a whole loop (0.5 dB apart), the home track about 1 dB under them; at most 41 voices; every loop's seam clean; and played live at 4x CPU throttling, crossfading from track to track, no event late and no `schedule()` call over about 55 ms. A level's start (`play()`) renders only its first bar's notes, about 25 to 45 ms unthrottled, under the wipe.

```bash
node tools/music-check.js            # headless, a second: every theme compiles; the notation, instruments, roles and
                                     # pans; every event on the integer grid and the swing; each pass differing from the
                                     # others; loop lengths; the arrangement (drops after 4- or 8-bar builds, a
                                     # breakdown, the spy chord; home never above energy 1;
                                     # no filter sweep where the remix builds or drops)
node tools/music-check.js --render   # Chromium (the pre-installed Playwright): renders every whole loop and 8 s past its
                                     # seam: peak, RMS and the level spread, silent seconds, voices, the seam
node tools/music-check.js --perf     # plays them live at 4x CPU throttling, crossfading, and counts late events
node tools/music-check.js home 2     # just some tracks (home, 0 Infiltration, 1 The Vault, 2 Getaway)
```

The headless part runs in GitHub Actions with the other tests; `--render` takes several minutes and `--perf` about a minute.

## Builds

One source tree, two builds (the same split as hiyroscript/shkr's):

| | Developer build | Release build |
|---|---|---|
| Where | this repo, served as-is by GitHub Pages at https://hiyroscript.github.io/ltrn/ (or `index.html` opened from disk) | [`lights-translocation.zip`](https://github.com/hiyroscript/ltrn/releases/download/latest/lights-translocation.zip), or the `lights-translocation-release` artifact of a workflow run |
| What | the whole repo: the game plus `js/dev-config.js` and `js/dev.js` | only what the game needs to run: `index.html`, `css/` and the game's `js/` files (Infinite Light's worker among them), with all developer code removed |
| Progress | every level unlocked and cleared with three rainbow stars on first load | the player's own: a new save starts at level 1 with no stars |
| Extras | developer section in Settings (Infinite Light seeds and Soundtracks included), DEV badge on the home screen, "DEV ·" in the tab's title | none |
| Save key | `lightstranslocation.dev.v1` (snapshot for "put back": `lightstranslocation.dev.snapshot`) | `lightstranslocation.v1` |

The developer build needs no build step: Pages keeps deploying the `main` branch root exactly as before. Because the two builds use different save keys, the developer build never reads or writes a player's real save, even on the same origin.

**Developer section** (Settings, below the normal rows; in English only). Each progress action asks for confirmation first, keeps the settings (music, screen shake, obstacle cards, language), and returns to the home screen.

- *Unlock all (rainbow)*: every level unlocked and cleared at its par in one try (three rainbow stars). Infinite Light is left as it is.
- *Reset progress*: a fresh game (level 1, no records, Infinite Light's best and total back to 0 at every difficulty and the slider on easy), and Infinite Light as on a first visit too: no mazes made ahead (`pre` and the ones in memory) and its targets (`tg`) measured again, to test the real first-time flow.
- *Put progress back*: restores `unlocked`, `sel`, `rec` and `inf` exactly as they were right before the last reset, unlock all or set best to 0. Each of those saves a snapshot first. One level of undo, and the button is disabled when there is no snapshot.
- *Infinite Light seed*: shows the seed of the last run from a seed this session (hex and decimal, and its difficulty) and plays the exact run of a typed seed (`0x1f2e3d4c` or `123456`) at the difficulty chosen beside it (the slider's to begin with); a seed that isn't one is marked (`aria-invalid`) and nothing starts. See [A run from a seed](#infinite-light): normal runs have no seed to show, since they play mazes made ahead.
- *Set best to 0*: Infinite Light's best runs back to 0 at every difficulty, to see a first new best again (mazes cleared stay).
- *Soundtracks*: a screen to listen to every track outside a run, the home track and the three level tracks (Infinite Light plays those too). It shows the theme (tempo, key and scale, the instruments of each part, the remix, reverb, swing, level, passes and loop length) and a map of its bars (height = energy, a dot where a section starts; click a bar to play from it). Play / stop, previous / next, what happens at the end of a whole loop (stop, repeat, next), and mutes for each part (lead, answer, harmony, bass, drums, fx, as the theme's channels name them, plus remix): a mute plays on from the same beat without that part (`MUSIC.play`'s `opt`). Keys: `Space` play / stop, `←` / `→` previous / next track, `Esc` back to Settings, which restarts the home track. It needs no confirmation and doesn't touch progress or settings (the music volume applies).

**Release build.** `.github/workflows/build.yml` runs on every push to `main` (except pushes that only touch Markdown files, which don't go into the release) and on manual runs:

1. The seven tests (the same as `tests.yml`, see [Tools](#tools)): `i18n-check.js`, `test-rules.js`, `check-levels.js`, `test-render.js`, `difficulty.js`, `infinite-check.js` and `music-check.js`. Any one stops the job on any failure.
2. `bash tools/build-release.sh dist/release` copies `index.html`, `css/` and `js/` and nothing else (no `README.md`, `tools/`, `.github/` or `.git`), deletes `js/dev.js` and `js/dev-config.js`, removes the `<!-- dev-only -->` lines from `index.html`, and stamps `<meta name="ltrn-build" content="dev">` as `release · <short-sha> · <UTC date>`. Its guard then fails the build if the output still contains `dev.js`, `dev-config.js`, `dev-only`, `lightstranslocation.dev`, the developer section's ids, classes or text, any definition of `LTRN_DEV` / `LTRN_DEV_INIT`, or `LTRN_DEV` anywhere but `js/game.js`; if `index.html` still says `content="dev"`; if `js/gen.js` or `js/gen-worker.js` touches the page, audio, storage or the developer hooks (they must stay pure, so the tools, the worker and the parity check run the files the game does); if `index.html` loads a file that is missing; or if the release holds a file that nothing loads.
3. `node tools/parity-check.js . dist/release` checks that the release holds only `index.html`, `css/` and `js/`, and that every shared file is byte-identical (`index.html` may differ only by the removed dev-only lines and the stamp), then loads `rules.js`, `levels.js` and `gen.js` from both trees in separate `vm` contexts. Every level, every obstacle card's scene and the home strip must compile identically; each one's solution must replay move for move to the same state, with the same events and the same stars (`RULES.starsFor`); and a seeded run that takes a wrong turn part-way must match after every move. Infinite Light's first mazes of a fixed seed at each difficulty (three easy, two medium, one hard, made in worker threads) must be the same in every field (map, par, sol, D and its parts, signature, name...), as must each difficulty's target, and each maze's sol must replay the same in both. It prints a table and names the first differing field on failure. About 40 seconds on four cores.
4. Only if all of them pass: zip `dist/release` with `index.html` at the root, upload it as the `lights-translocation-release` artifact, and replace the rolling `latest` release (tag, title "Light's Translocation — latest build", the commit, its date, the build's date and the commit message in the notes). A manual run on another branch builds, checks and uploads the artifact but leaves `latest` alone.

The gate cannot be skipped: there is no flag for it, and it runs in the same job as the zip.

To build and check locally:

```sh
bash tools/build-release.sh /tmp/ltrn
node tools/parity-check.js . /tmp/ltrn
```

`build-release.sh` builds only into an empty folder or over a previous release (never into the source tree or one of its folders); `LTRN_BUILD_SHA` overrides the commit in the stamp.

**The dev-only marker rule.** Anything that exists only for the developer build must be removable by the build:

- A whole developer file goes in `js/` and is deleted by `tools/build-release.sh` (add it there and to `DEV_FILES` in `tools/parity-check.js`), and its distinctive ids and text go in the guard's list in `build-release.sh`.
- Anything else the game needs at runtime must be loaded by `index.html`, because the release keeps only `index.html` and the files it loads. A file in `css/` or `js/` that nothing loads fails the build. The one exception is Infinite Light's worker, `js/gen-worker.js`: `js/game.js` starts it (`new Worker`) and it loads its own scripts (`importScripts`), so the guard checks that `game.js` still starts it and that every script it imports is in the release.
- Any line of `index.html` that only the developer build should have ends with `<!-- dev-only -->` on the same line, like the two dev `<script>` tags (`js/dev-config.js` first, before `rules.js`; `js/dev.js` last, after `game.js`).
- Shared code (`js/*.js` other than the dev files, `css/style.css`) must not contain developer code. `js/game.js` only reads the optional `window.LTRN_DEV.saveKey` and calls `window.LTRN_DEV_INIT` if it exists (once, after every script has run), which does nothing in the release. `index.html` has `<meta name="ltrn-build" content="dev">` exactly once, for the stamp. `window.__LT`, the handle for tests and the console, is shared and in both builds; the developer section gets a copy of it through `LTRN_DEV_INIT`, and reaches nothing else of the game's. What it uses besides are general seams any caller can use: `launchInf(seed, diff)` and `forgetMazes()` on the handle, `GEN.runOrder` and `GEN.setTarget(i, null)`, and `MUSIC.play`'s `opt`.

## Running locally

There is no build step and there are no dependencies. Either open `index.html` directly in a browser, or serve the folder:

```bash
python3 -m http.server
```

and visit <http://localhost:8000>.

GitHub Pages is enabled for this repository; it serves the files as they are, which is the developer build (see [Builds](#builds)). All paths in `index.html` are relative, so the game works from a subpath such as `/ltrn/`.

## Project structure

```
index.html         markup: the canvas, the home / Settings / Levels screens, the HUD, toast, interlude and card overlay
css/style.css      all styles
js/rules.js        RULES: movement, trail and obstacle rules (pure, no DOM)
js/levels.js       OBSTACLES, the 30 LEVELS, the obstacle-card DEMOS and the HOME_DEMO strip
js/i18n.js         I18N: the languages: every player-visible string in ten languages (I18N.t), and the round flags as
                   inline SVG
js/gen.js          GEN: the solver, the state-graph walk, analyze and relevance, the difficulty formula, the map search, and
                   Infinite Light's maze generator (pure, no DOM; in the page, the worker and Node alike)
js/gen-worker.js   the Web Worker that runs GEN.make for Infinite Light
js/render.js       RENDER: draws a maze (in its Practice Ground room) and the stickman on a canvas and animates a move's events
js/synth.js        SYNTH: the instruments and the music notation (copied verbatim from hiyroscript/shkr)
js/themes.js       THEMES: the four tracks, composed in that notation (home, and the three level tracks)
js/music.js        MUSIC: the soundtrack engine (master chain, a bus per theme, the remix layer, the scheduler, crossfades)
js/game.js         screens, cards, HUD, input, Infinite Light's runs and its difficulty slider, the music cues, saved progress
                   and the main loop
js/dev-config.js   developer build only (deleted from the release): the developer save key, loaded first
js/dev.js          developer build only (deleted from the release): the DEV badge, the rainbow first load, Settings'
                   developer section and the Soundtracks screen, loaded last
tools/             the tests and the command-line level tools (Node, no dependencies; they measure with js/gen.js),
                   music-check.js (the soundtrack) and i18n-check.js (the translations: the same keys and placeholders
                   in every language, the ids the game uses, the flags)
tools/build-release.sh   builds the release (no developer code) and guards it against leaks (see Builds)
tools/parity-check.js    checks that a release plays exactly like the source (see Builds)
.github/workflows/tests.yml   runs the tests on every push and pull request
.github/workflows/build.yml   builds, checks and publishes the release zip on every push to main
.gitignore         dist/, where local release builds go
```

**How the pieces fit.** `rules.js` is the single source of truth for movement: `RULES.move(level, state, direction)` applies one swipe to a state and returns the list of events it caused (cells painted, each cell of a dash, a phase, a plant, a death, the win). It touches no DOM, so it loads in Node as well as the browser. `levels.js` is pure data. `gen.js` is the one implementation of the solver and the measures (the tools in `tools/` are its command lines, and the game's maze generator is built on it). `render.js` draws a level on a canvas and plays a move's events back as an animation; the game, the home screen's demo and each obstacle card's preview get their own view. `game.js` owns everything else: the screens, the overlay cards, the HUD, keyboard and swipe input, saved progress and the `requestAnimationFrame` loop. Every move the player makes, and every demo, goes through `RULES.move`.

**Script order matters.** The nine files are plain classic scripts (no modules, no `defer`/`async`) that share the page's global scope: `rules.js` sets `RULES`, `levels.js` and `render.js` declare the top-level constants `OBSTACLES`, `LEVELS`, `DEMOS`, `HOME_DEMO` and `RENDER`, and `gen.js` sets `GEN`, reading `RULES`, `LEVELS` and `OBSTACLES` as it loads. `i18n.js` sets `I18N` (it needs nothing; the strings and the flags). `synth.js`, `themes.js` and `music.js` declare `SYNTH`, `THEMES` (which needs nothing) and `MUSIC` (which reads `SYNTH`, and `THEMES` once it runs). `game.js` reads all of them as soon as it runs and looks up the page's elements immediately, so it must load last, after all of the markup. That is why the `<script>` tags sit at the end of `<body>` in the order rules → levels → i18n → gen → render → synth → themes → music → game (`i18n.js` after `levels.js` and before `game.js`, as in shkr). The worker, `js/gen-worker.js`, loads rules → levels → gen the same way, with `importScripts`. The developer build adds two more, each on a line marked `<!-- dev-only -->`: `js/dev-config.js` before everything (so `game.js` finds its save key), and `js/dev.js` after `game.js` (see [Builds](#builds)).

**Using the rules from Node.** `rules.js`, `levels.js` and `gen.js` export through `module.exports` when it exists:

```bash
node -e "const R=require('./js/rules.js'); const {LEVELS}=require('./js/levels.js'); const L=R.compile(LEVELS[0]), st=R.newState(L); for (const c of LEVELS[0].sol) R.move(L, st, R.DN.indexOf(c)); console.log(st.won, st.used, LEVELS[0].par)"
```

Each level's `sol` is one solution that fills exactly `par` cells, written as `U R D L` moves.

## Tools

All of them call `RULES` directly, so they play exactly the game the player plays (`test-render.js` also drives `RENDER`'s own view, with no canvas), and they solve and measure with `js/gen.js`, the same code the game's maze generator runs. GitHub Actions runs the seven tests on every push and pull request (`.github/workflows/tests.yml`), so a change to a level, to the drawing or to the generator that breaks one of them is caught:

```bash
node tools/i18n-check.js     # the translations (see Languages): keys, placeholders, plurals, names, ids, flags
node tools/test-rules.js     # tests for the movement rules: the dash, phasing, the trail, every obstacle
node tools/check-levels.js   # every level's sol reaches the chest filling par cells, and par and sol are what the
                             # solver finds; every obstacle card's preview and the home demo play out as stated
node tools/test-render.js    # the stickman is never drawn standing on a wall's top: every place it could stand in
                             # every map (and in random mazes), and the real view playing every level frame by frame;
                             # and its trail, painted on the floor, never shows on a wall's top, in any map
node tools/difficulty.js     # every level's difficulty score D against the curve (below): within ±2% of its target,
                             # 1.07-1.13× the level before; and no floor unused, every obstacle mattering
node tools/infinite-check.js # Infinite Light: a run of 10 easy, 6 medium and 3 hard mazes from fixed seeds, through the
                             # very GEN.make the game runs, each re-measured and checked against every rule above
                             # (solved, D in band, obstacles matter, no unused floor, drawn right, unlike the others)
node tools/music-check.js    # the soundtrack (see Music): every theme compiles, the notation, the instruments, the mix
                             # rules, the grid, the swing, passes that differ, loop lengths and the arrangement
node tools/solve.js [n ...]  # the optimal solver: par and one optimal sol for each level, compared with levels.js
node tools/gen.js [n|all]    # measures a level: choices, traps, dives, whether each obstacle matters
bash tools/build-release.sh /tmp/ltrn      # the release build, guarded against developer code (see Builds)
node tools/parity-check.js . /tmp/ltrn     # the release plays exactly like the source (see Builds)
```

The last two run, after the seven tests, in `.github/workflows/build.yml`, which publishes the release zip from `main` (see [Builds](#builds)).

`tools/solve.js`, `tools/gen.js` and `tools/difficulty.js` are command lines over `js/gen.js` (`GEN.solve`, `GEN.analyze`, `GEN.relevance`, `GEN.formula`, `GEN.difficulty`, `GEN.search`), so there is one implementation and the numbers they print are the ones the game aims at. `tools/solve.js` searches the full state (position, feet, facing, the trail, collapsed blocks, the key, shards, the switch, and the move count's phase for pulse lasers and saws) for the fewest cells filled, then the fewest moves. `tools/gen.js` also has the annealing search that proposed the level maps (aiming each at its difficulty target), which were then picked and touched up by hand.

### Difficulty curve

Every level is exactly 1.10× harder than the one before, by one fixed, objective score. `tools/difficulty.js` measures it on the level's whole state graph, using only `analyze()` and `relevance()` from `tools/gen.js`:

```
D = 1.0 × par                      // cells in the optimal solution
  + 2.0 × moves                    // swipes in the optimal solution
  + 1.5 × phases                   // dives the solution needs
  + 3.0 × traps                    // swipes along sol that look fine but doom the run
  + 0.5 × choices                  // live alternatives along sol
  + 20  × doomed                   // share (0–1) of reachable states that can't win
  + 1.0 × max(0, fastUsed − par)   // how much the "quick" route misleads
  + 4.0 × relevantObstacleKinds    // distinct obstacle kinds that matter
  + (needPhase ? 3 : 0)
```

The weights were fixed before any level was designed. Level 1's score is D₁, and level *n*'s target is Tₙ = D₁ × 1.10^(n−1), so level 30 is about 15.9× level 1. Level 1 is a gentle tutorial (par 6, four swipes, one dive past a laser) and scores D₁ = 22.5; level 30 scores about 353. Every level's D must be within ±2% of its target, and every level must score 1.07 to 1.13 times the level before it, so none is easier than the last. `node tools/difficulty.js` prints n, name, D, Tₙ, the error and the ratio for each level, and exits non-zero if any level misses its band (or if a measure gives up, some floor is never used, or an obstacle doesn't matter).

## Settings and saved data

Settings has the language, the music's volume, two switches and a reset:

- **Language**: the first row; see [Languages](#languages).

- **Music**: the soundtrack's volume, 0 to 100 (80 to begin with), live as the slider moves. At 0 the music is silent but everything else plays on as usual.

- **Screen shake**: a small shake when a block collapses or a run ends.
- **Obstacle cards**: show the card with a live preview when a level brings in a new obstacle.
- **Reset progress**: asks for confirmation, then clears all unlocks, stars, best counts and attempts, and Infinite Light's best runs, maze counts and difficulty. The settings are kept: the language, the volume and the two switches.

Progress and settings are saved in the browser's `localStorage` under the key `lightstranslocation.v1` (the developer build saves under `lightstranslocation.dev.v1` instead, so it never touches a player's save: see [Builds](#builds)): the selected level, the highest unlocked level, the settings (`music`: the volume, 0 to 1; `shake`; `cards`; `lang`: a language code, or `null` to follow the browser), and for each level whether it is cleared, its best stars, its fewest cells filled and its number of attempts. Infinite Light adds `inf.diff` (the slider's stop: 0 easy, 1 medium, 2 hard), `inf.best[diff]` (the most mazes cleared in one run) and `inf.total[diff]` (mazes cleared ever), and two things that aren't progress and that a reset keeps: `tg[diff]`, each difficulty's target as measured from its level (with a fingerprint of the level, so it is measured again if the level changes), and `pre[diff]`, mazes made and not yet played. A save from before Infinite Light loads with no runs and the slider on easy; one from before the music, with the volume at 80.

## Credits

The UI (tokens, type, chips, bars, the play orb, the wipe, the home level card, the Levels grid, the overlay cards and panels) is ported from [hiyroscript/shkr](https://github.com/hiyroscript/shkr), itself from hiyroscript/vl.

The music engine is shkr's too: its instruments and notation (`js/synth.js`, copied verbatim, ported there from [hiyroscript/alva](https://github.com/hiyroscript/alva)'s audio engine), its master chain, theme bus, scheduler and remix layer (`js/music.js`), its theme helpers and its music check. The four tracks, the mission motif and their arrangements are this game's own.

The stickman is shkr's runner without its scarf: the same side-on silhouette (here pure white with a soft white glow and halo round it, its light, so it stands out on the light grey walls, and wearing black headphones, with little black music notes popping out of them now and then), proportions, stroke weights, two-bone IK limbs and curled-up ball, and the same kind of view-only animation layer (pose targets, decaying blend offsets, springs). Its tunables are in `ANIM` at the top of `js/render.js`.

The maze's look (the Maze Revamp) is ported from Alva's Practice Ground stage ([hiyroscript/alva](https://github.com/hiyroscript/alva), `js/stages/practice-theme.js`): its palette, square grid with minor, major and axis lines snapped to device pixels, lit edges, seams and contact shadow. The maze is drawn as a block set in that room's gridded wall, the wall the same all round it (above, below and beside), with tall walls: their tops are the grid the stickman walks on, and their faces run down in perspective to a floor a wall's height below (`WALL_H`, `WALL_VP`). The stickman is drawn halfway down the walls (`STAND`), so its feet are on the middle of the wall face it stands on, with a soft contact shadow under them (on a wall below it, whose face turns away from the viewer, it stands on the wall's edge), and the walls' tops hide whatever of it is behind them; where it is and how it moves are unchanged. The trail it paints lies on the floor, as pale blue-white paint (`COL.trail`), so the white stickman stands out on it, and the walls in front hide it as they hide the floor. Its colours are in `MAZE` in `js/render.js`. The chest is drawn in the same world: a box of warm wood bound in gold (lid bands, corner caps, a lock plate) standing on the floor of its cell, its lid about where the stickman stands, so it is shorter than the walls round it, leans with their perspective, shows the side faces that turn towards the viewer, is lit from the same top left, casts the same soft shadow and is hidden by the walls in front of it. A sealed chest carries a gem-count badge; a chest ready to open glows; on a win its lid swings open on its hinge and light rises out of it (`CHEST` and `CHEST_BOX`, `drawChest`). Every obstacle is drawn in that world too, with the chest's craft. The solid ones (spike block, warded wall, sentry, one-way wall, magnet, crumbling block, gate, switch blocks) are special wall blocks in their own materials, their tops and faces lit and toned like the walls', with real 3D spikes, carved runes, a socketed eye, inlaid arrows or gold bars. The floor ones stand on the floor or hover over it with a shadow under them (laser emitters and beams, goo, the key, shards, the switch, portals, the null field, the saw on its track), and are hidden by the walls in front like the chest (`*_LOOK`, `OB` and "the obstacles" in `js/render.js`).
