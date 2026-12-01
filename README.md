# Light's Translocation

A wall-walking maze game. Dash until you hit a wall, dive through walls, never cross your own trail.

30 levels, 15 obstacles, no build step: it is a static page with a canvas, a stylesheet and four plain scripts.

The mazes use the look of Practice Ground, the training room in [hiyroscript/alva](https://github.com/hiyroscript/alva): each maze is a grey training block set in that gridded room, its walls tall blocks whose faces drop to the floor below the stickman's feet, drawn in 2D canvas with perspective, gradients, bevels and soft shadows (no 3D models or libraries).

## How to play

**Controls**

| Input | What it does |
|---|---|
| Swipe (touch) | Move in the swipe's direction |
| Arrow keys or WASD | Move up / right / down / left |
| `R` | Restart the current run |
| `Esc` | Pause during a run; close Settings or Levels |
| `←` / `→` on the home screen | Browse levels |
| `Enter` / `Space` on the home screen | Play the selected level |

On the pause card **quit**, and on the cleared card **home**, are hold buttons: press and hold them to confirm.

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

## Running locally

There is no build step and there are no dependencies. Either open `index.html` directly in a browser, or serve the folder:

```bash
python3 -m http.server
```

and visit <http://localhost:8000>.

GitHub Pages is enabled for this repository; it serves the files as they are. All paths in `index.html` are relative, so the game works from a subpath such as `/ltrn/`.

## Project structure

```
index.html       markup: the canvas, the home / Settings / Levels screens, the HUD, toast and card overlay
css/style.css    all styles
js/rules.js      RULES: movement, trail and obstacle rules (pure, no DOM)
js/levels.js     OBSTACLES, the 30 LEVELS, the obstacle-card DEMOS and the HOME_DEMO strip
js/render.js     RENDER: draws a maze (in its Practice Ground room) and the stickman on a canvas and animates a move's events
js/game.js       screens, cards, HUD, input, saved progress and the main loop
tools/           the solver, the tests and the level tools (Node, no dependencies)
.github/         the workflow that runs the tests on every push and pull request
```

**How the pieces fit.** `rules.js` is the single source of truth for movement: `RULES.move(level, state, direction)` applies one swipe to a state and returns the list of events it caused (cells painted, each cell of a dash, a phase, a plant, a death, the win). It touches no DOM, so it loads in Node as well as the browser. `levels.js` is pure data. `render.js` draws a level on a canvas and plays a move's events back as an animation; the game, the home screen's demo and each obstacle card's preview get their own view. `game.js` owns everything else: the screens, the overlay cards, the HUD, keyboard and swipe input, saved progress and the `requestAnimationFrame` loop. Every move the player makes, and every demo, goes through `RULES.move`.

**Script order matters.** The four files are plain classic scripts (no modules, no `defer`/`async`) that share the page's global scope: `rules.js` sets `RULES`, and `levels.js` and `render.js` declare the top-level constants `OBSTACLES`, `LEVELS`, `DEMOS`, `HOME_DEMO` and `RENDER`. `game.js` reads all of them as soon as it runs and looks up the page's elements immediately, so it must load last, after all of the markup. That is why the `<script>` tags sit at the end of `<body>` in the order rules → levels → render → game.

**Using the rules from Node.** `rules.js` and `levels.js` export through `module.exports` when it exists:

```bash
node -e "const R=require('./js/rules.js'); const {LEVELS}=require('./js/levels.js'); const L=R.compile(LEVELS[0]), st=R.newState(L); for (const c of LEVELS[0].sol) R.move(L, st, R.DN.indexOf(c)); console.log(st.won, st.used, LEVELS[0].par)"
```

Each level's `sol` is one solution that fills exactly `par` cells, written as `U R D L` moves.

## Tools

All of them call `RULES` directly, so they play exactly the game the player plays (`test-render.js` also drives `RENDER`'s own view, with no canvas). GitHub Actions runs the four tests on every push and pull request (`.github/workflows/tests.yml`), so a change to a level or to the drawing that breaks one of them is caught:

```bash
node tools/test-rules.js     # tests for the movement rules: the dash, phasing, the trail, every obstacle
node tools/check-levels.js   # every level's sol reaches the chest filling par cells, and par and sol are what the
                             # solver finds; every obstacle card's preview and the home demo play out as stated
node tools/test-render.js    # the stickman is never drawn standing on a wall's top: every place it could stand in
                             # every map (and in random mazes), and the real view playing every level frame by frame;
                             # and its trail, painted on the floor, never shows on a wall's top, in any map
node tools/difficulty.js     # every level's difficulty score D against the curve (below): within ±2% of its target,
                             # 1.07-1.13× the level before; and no floor unused, every obstacle mattering
node tools/solve.js [n ...]  # the optimal solver: par and one optimal sol for each level, compared with levels.js
node tools/gen.js [n|all]    # measures a level: choices, traps, dives, whether each obstacle matters
```

`tools/solve.js` searches the full state (position, feet, facing, the trail, collapsed blocks, the key, shards, the switch, and the move count's phase for pulse lasers and saws) for the fewest cells filled, then the fewest moves. `tools/gen.js` also has the annealing search that proposed the level maps (aiming each at its difficulty target), which were then picked and touched up by hand.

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

Settings has two switches and a reset:

- **Screen shake**: a small shake when a block collapses or a run ends.
- **Obstacle cards**: show the card with a live preview when a level brings in a new obstacle.
- **Reset progress**: asks for confirmation, then clears all unlocks, stars, best counts and attempts. The two settings are kept.

Progress and settings are saved in the browser's `localStorage` under the key `lightstranslocation.v1`: the selected level, the highest unlocked level, the two settings, and for each level whether it is cleared, its best stars, its fewest cells filled and its number of attempts.

## Credits

The UI (tokens, type, chips, bars, the play orb, the wipe, the home level card, the Levels grid, the overlay cards and panels) is ported from [hiyroscript/shkr](https://github.com/hiyroscript/shkr), itself from hiyroscript/vl.

The stickman is shkr's runner without its scarf: the same side-on silhouette (here pure white with a soft white glow and halo round it, its light, so it stands out on the light grey walls, and wearing black headphones, with little black music notes popping out of them now and then), proportions, stroke weights, two-bone IK limbs and curled-up ball, and the same kind of view-only animation layer (pose targets, decaying blend offsets, springs). Its tunables are in `ANIM` at the top of `js/render.js`.

The maze's look (the Maze Revamp) is ported from Alva's Practice Ground stage ([hiyroscript/alva](https://github.com/hiyroscript/alva), `js/stages/practice-theme.js`): its palette, square grid with minor, major and axis lines snapped to device pixels, lit edges, seams and contact shadow. The maze is drawn as a block set in that room's gridded wall, the wall the same all round it (above, below and beside), with tall walls: their tops are the grid the stickman walks on, and their faces run down in perspective to a floor a wall's height below (`WALL_H`, `WALL_VP`). The stickman is drawn halfway down the walls (`STAND`), so its feet are on the middle of the wall face it stands on, with a soft contact shadow under them (on a wall below it, whose face turns away from the viewer, it stands on the wall's edge), and the walls' tops hide whatever of it is behind them; where it is and how it moves are unchanged. The trail it paints lies on the floor, as pale blue-white paint (`COL.trail`), so the white stickman stands out on it, and the walls in front hide it as they hide the floor. Its colours are in `MAZE` in `js/render.js`. The chest is drawn in the same world: a box of warm wood bound in gold (lid bands, corner caps, a lock plate) standing on the floor of its cell, its lid about where the stickman stands, so it is shorter than the walls round it, leans with their perspective, shows the side faces that turn towards the viewer, is lit from the same top left, casts the same soft shadow and is hidden by the walls in front of it. A sealed chest carries a gem-count badge; a chest ready to open glows; on a win its lid swings open on its hinge and light rises out of it (`CHEST` and `CHEST_BOX`, `drawChest`). Every obstacle is drawn in that world too, with the chest's craft. The solid ones (spike block, warded wall, sentry, one-way wall, magnet, crumbling block, gate, switch blocks) are special wall blocks in their own materials, their tops and faces lit and toned like the walls', with real 3D spikes, carved runes, a socketed eye, inlaid arrows or gold bars. The floor ones stand on the floor or hover over it with a shadow under them (laser emitters and beams, goo, the key, shards, the switch, portals, the null field, the saw on its track), and are hidden by the walls in front like the chest (`*_LOOK`, `OB` and "the obstacles" in `js/render.js`).
