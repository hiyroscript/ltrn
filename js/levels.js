/* ---- levels.js ----
   ============================================================================
   LEVELS: the 30 mazes, on a strict difficulty curve: each scores 1.10× the one before (tools/difficulty.js: D, from
   the solution, its dives, traps, choices, doomed states, misleading quick route and the obstacle kinds that matter;
   level n aims at D₁ × 1.10^(n−1), within ±2%). Searched for with tools/gen.js aiming at that target, then picked and
   touched up by hand; par is the fewest cells a solution can fill and sol one solution that does it, both found by the
   optimal solver (tools/solve.js). Every obstacle in a map matters (taking it away changes par or whether the level
   can be solved) and no floor is unused. tools/check-levels.js re-checks every level, the DEMOS and the HOME_DEMO loop
   against RULES; tools/difficulty.js re-measures the curve.
   Map characters (js/rules.js CHARS): # wall  . floor  S start  C chest  - laser  ^ spike block  X warded wall  g goo
   % crumbling block  k key  G gate  ~ = pulse laser (on during even / odd moves)  E sentry  U R D L one-way wall
   w switch  r magenta block  b teal block  p q portals  n null field  M magnet  * light shard  s saw  o saw track
   ========================================================================== */
const OBSTACLES = [
  { k: "laser", name: "Laser", col: "#FF2952", lv: 1,
    body: "A beam across the path. Dash into it and you're zapped, so find a wall to dive through instead." },
  { k: "spike", name: "Spike block", col: "#FF9F1A", lv: 3,
    body: "A block covered in spikes. Standing on any face of it ends the run, and so does a dash that runs along it." },
  { k: "ward", name: "Warded wall", col: "#6A4DFF", lv: 5,
    body: "Runes seal this wall: you can't dive through it. You can still stand on it and dash along it." },
  { k: "goo", name: "Goo", col: "#1FE05C", lv: 7,
    body: "Sticky floor. A dash that runs into goo stops right there, even with open floor ahead." },
  { k: "crumble", name: "Crumbling block", col: "#B5F51B", lv: 9,
    body: "It holds you while you stand on it, then collapses into open floor the moment you let go." },
  { k: "key", name: "Key and gates", col: "#FFC400", lv: 11,
    body: "Gates are solid and can't be dived through. Run over the key and every gate opens." },
  { k: "pulse", name: "Pulse laser", col: "#FF3DB5", lv: 13,
    body: "A laser that flips every move: on for one move, off for the next. A solid beam is on for your next move; a dotted one is off." },
  { k: "eye", name: "Sentry", col: "#1FA8FF", lv: 15,
    body: "An eye in the wall that watches its row and column. You can dash through its sight, but never end a move in it." },
  { k: "oneway", name: "One-way wall", col: "#19E3E3", lv: 17,
    body: "You can dive through it only the way its arrows point." },
  { k: "switch", name: "Switch blocks", col: "#EE3DFF", lv: 19,
    body: "Landing on the switch stops you and swaps the blocks: magenta ones open, teal ones close, and back again next time." },
  { k: "portal", name: "Portals", col: "#A64DFF", lv: 21,
    body: "Enter one and you come out of its twin. Coming out leaves no trail, but its twin's cell must still be clear." },
  { k: "null", name: "Null field", col: "#7A8290", lv: 23,
    body: "Inside the hatched field you can't dive: not out of it, and not into it." },
  { k: "magnet", name: "Magnet", col: "#3D6BFF", lv: 25,
    body: "Enter any cell in a magnet's row or column and it pulls you straight across onto its face, painting the cells on the way." },
  { k: "gem", name: "Light shards", col: "#FFEE1A", lv: 27,
    body: "The chest stays sealed until you have taken every shard. Passing a sealed chest counts as an ordinary cell." },
  { k: "saw", name: "Saw", col: "#FF5B2E", lv: 29,
    body: "It runs back and forth on its track, one cell for every move you make. Don't meet it, and don't stop where it's going." }
];
const LEVELS = [
  { n: 1, name: "First Spark", par: 6, sol: "LURR",
    map: [
      "#######",
      "#######",
      "##..#C#",
      "##.####",
      "##..S-#",
      "#######",
      "#######"
    ] },
  { n: 2, name: "Lamplit Turn", par: 6, sol: "RDLD",
    map: [
      "#######",
      "#.....#",
      "##..S.#",
      "###.#.#",
      "#...###",
      "###C-##",
      "#...###",
      "#######"
    ] },
  { n: 3, name: "Thistle Gate", par: 5, sol: "LURR",
    map: [
      "#######",
      "#.##.C#",
      "#.S^..#",
      "#.#####",
      "##...##",
      "###.#.#",
      "#.....#",
      "##.#.##",
      "#######"
    ] },
  { n: 4, name: "Bramble Cellar", par: 3, sol: "DDR",
    map: [
      "########",
      "#-##S#.#",
      "########",
      "###..#^#",
      "##...#.#",
      "#..#.#C#",
      "##.##..#",
      "########"
    ] },
  { n: 5, name: "Runebound", par: 7, sol: "RUUL",
    map: [
      "########",
      "#-##C.##",
      "#.###.##",
      "#.#.####",
      "#...####",
      "#.S...##",
      "#.X#.#.#",
      "#..#.#.#",
      "########"
    ] },
  { n: 6, name: "Glyph Corridor", par: 6, sol: "LUL",
    map: [
      "#########",
      "#-###..^#",
      "#C#..##.#",
      "#.#....S#",
      "#.#.#.###",
      "#.#...#.#",
      "#.#.#####",
      "#...#####",
      "#########"
    ] },
  { n: 7, name: "Tar Hollow", par: 5, sol: "URUU",
    map: [
      "#########",
      "###..C.##",
      "#.#.#.#.#",
      "#.......#",
      "###.###.#",
      "#X#g#..##",
      "#.#S##-##",
      "#####...#",
      "#########"
    ] },
  { n: 8, name: "Amber Marsh", par: 6, sol: "ULDL",
    map: [
      "#########",
      "###..####",
      "#....#..#",
      "##.#.##g#",
      "#-.#^..S#",
      "#####.###",
      "#C......#",
      "#.X.#.#.#",
      "#..#..#.#",
      "#########"
    ] },
  { n: 9, name: "Ash Bridge", par: 5, sol: "ULUURR",
    map: [
      "#########",
      "#.#..#C.#",
      "#....##.#",
      "#.#%###.#",
      "###.%...#",
      "###..S..#",
      "#...X####",
      "#..#..###",
      "####..###",
      "#########"
    ] },
  { n: 10, name: "Cinder Fall", par: 11, sol: "LLURDD",
    map: [
      "##########",
      "#..###...#",
      "######..##",
      "##...%...#",
      "#...%...##",
      "##.....###",
      "###.##.X.#",
      "###.C#...#",
      "#^..#.S###",
      "##########"
    ] },
  { n: 11, name: "Copper Lock", par: 7, sol: "UURDRUU",
    map: [
      "##########",
      "###C....##",
      "##.G.#####",
      "####.##..#",
      "#k.#....##",
      "#...%....#",
      "###.#.#..#",
      "#S..#....#",
      "##....##.#",
      "##########"
    ] },
  { n: 12, name: "Keyward", par: 7, sol: "DRURURU",
    map: [
      "##########",
      "#-#..###C#",
      "##....##G#",
      "#..####..#",
      "#.g##k..##",
      "#S....#.##",
      "##..#....#",
      "#..###..##",
      "#..#.#.###",
      "#........#",
      "##########"
    ] },
  { n: 13, name: "Metronome", par: 9, sol: "LDDLUU",
    map: [
      "##########",
      "#.#.#S=###",
      "#.C..#####",
      "#....#..##",
      "#........#",
      "#.#####..#",
      "#.g..#####",
      "##.#######",
      "######.###",
      "#####X...#",
      "####...###",
      "##########"
    ] },
  { n: 14, name: "Strobe Vault", par: 10, sol: "RRRDDLUUL",
    map: [
      "###########",
      "##...##...#",
      "##.########",
      "#.S..##.#.#",
      "###..C#G#.#",
      "##.....#.k#",
      "#..#.#~##.#",
      "#.^#..##..#",
      "#.....#.###",
      "##..#...#.#",
      "#######.###",
      "###########"
    ] },
  { n: 15, name: "Lidless Eye", par: 9, sol: "LDLDDLDLULUU",
    map: [
      "###########",
      "###.-##..S#",
      "#...####.##",
      "#.E.#.#..##",
      "#.#..##.###",
      "###.......#",
      "#C...######",
      "#....##..##",
      "###.#.....#",
      "#..####..##",
      "##........#",
      "###########"
    ] },
  { n: 16, name: "Vigil Lamp", par: 9, sol: "LUULLDRRRU",
    map: [
      "###########",
      "#...#....##",
      "#.#...C..##",
      "#.#.#.#..##",
      "#...#######",
      "#..#.#..=.#",
      "##....#E#.#",
      "##.##.....#",
      "##.#.....##",
      "##.#......#",
      "##....#S.##",
      "####.%#####",
      "###########"
    ] },
  { n: 17, name: "Arrowslit", par: 9, sol: "UURRRDLLUULLD",
    map: [
      "###########",
      "##......###",
      "##.##.....#",
      "#...#....##",
      "#......#..#",
      "#.X##..#..#",
      "#..#.######",
      "#C.-...####",
      "#..###.####",
      "#.##US..###",
      "###..#.##.#",
      "####.#.####",
      "###########"
    ] }
];
/* the scenes on the new-obstacle cards (tools/check-levels.js checks that each plays out as its card says) */
const DEMOS = {
  laser: { map: ["########","#S...-C#","########"], sol: "R" },
  spike: { map: ["#######","#S...C#","####^##","#######"], sol: "R" },
  ward: { map: ["#######","#S.X.C#","#######"], sol: "RR" },
  goo: { map: ["#######","#S.g.C#","#######"], sol: "RR" },
  crumble: { map: ["#######","#S.#.C#","##%####","#######"], sol: "RRR" },
  key: { map: ["#########","#S.k.G.C#","#########"], sol: "R" },
  pulse: { map: ["########","#..~..C#","#S######","########"], sol: "UR" },
  eye: { map: ["########","#S.g..C#","###E####","########"], sol: "R" },
  oneway: { map: ["########","#.RS.RC#","########"], sol: "LRR" },
  switch: { map: ["########","#S.w.rC#","########"], sol: "RR" },
  portal: { map: ["#######","#S.p..#","#######","#.p..C#","#######"], sol: "RR" },
  null: { map: ["########","#S.n#.C#","########"], sol: "RR" },
  magnet: { map: ["#######","#..M..#","#....C#","#S....#","#######"], sol: "RR" },
  gem: { map: ["########","#S.*.*C#","########"], sol: "R" },
  saw: { map: ["#######","#S#o.C#","###s###","#######"], sol: "R" }
};
/* the strip of maze behind the home card and the loop of moves the stickman runs on it */
const HOME_DEMO = { name: "home", map: ["##############","#....#...#...#","#.##.#.#...#.#","#S...#.#.#..C#","##############"], loop: "URDRURDRURD" };
if (typeof module === "object" && module.exports) module.exports = { LEVELS: LEVELS, OBSTACLES: OBSTACLES, DEMOS: DEMOS, HOME_DEMO: HOME_DEMO };
