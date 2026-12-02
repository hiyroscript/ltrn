/* ---- render.js ----
   ============================================================================
   RENDER: draws a maze (walls, floor, obstacles, the trail) and the stickman on a canvas, and plays a move's events
   (from RULES.move) as an animation. One view per canvas: the game, the home screen's demo and the obstacle cards'
   previews each have their own.
   The view keeps its own copy of the state (vs) and changes it as the animation reaches each event (a cell painted, a
   block collapsing, a gate opening), so what is drawn always matches where the stickman is in its move.
   ========================================================================== */
const RENDER = (function () {
  "use strict";
  const R = RULES, T = R.T, DX = R.DX, DY = R.DY;
  let BADGEFONT = "ui-monospace, Menlo, monospace";   /* set by setFont */
  const COL = {
    page: "#EDEFF2", path: "#C6CDD7", wall: "#0A0A10", trail: "#E4EEFB", ink: "#0A0A10",
    laser: "#FF2952", spike: "#FF9F1A", ward: "#6A4DFF", goo: "#1FE05C", crumble: "#B5F51B", key: "#FFC400", pulse: "#FF3DB5",
    eye: "#1FA8FF", ow: "#19E3E3", red: "#EE3DFF", blue: "#19E8A6", portal: "#A64DFF", null: "#7A8290", magnet: "#3D6BFF",
    gem: "#FFEE1A", saw: "#FF5B2E", chest: "#FFC400"
  };
  /* ---------------- the maze's look ----------------
     Ported from Alva's Practice Ground (hiyroscript/alva, js/stages/practice-theme.js): the same pale, cool-grey
     simulation-room material built from one square grid (thin minor lines on every cell, stronger major lines every
     GRID cells, a darker axis through the centre), its palette, lit edges, seams and contact shadow. The maze is a
     training block set in that room's gridded wall, the wall all round it alike (above, below and beside), seen from a
     little above and in front and lit from the top left: wall cells are tall blocks of the material, floor cells lie a
     wall's height below their tops. Canvas 2D only, no 3D: depth comes from perspective, gradients, bevels and soft
     shadows drawn inside each cell's own rectangle, and from the room drawn outside the maze. Cells never move.
     COL above stays as it was for the trail, the stickman and the effects, and as each obstacle's identity colour; the
     chest and the obstacles have their own looks built round it (CHEST, and the obstacles' looks, below). */
  const MAZE = {
    wall: [[0, "#f4f6f8"], [1, "#e2e6eb"]],     /* the room's wall, from the canvas's edge (top or bottom) -> the maze */
    occlusion: [[0, "rgba(46,56,70,0)"], [1, "rgba(46,56,70,.07)"]],   /* contact shadow on the wall along the block */
    floor: [[0, "#cfd5dc"], [1, "#dde1e6"]],    /* the block's top: floor cells, the maze's top row -> bottom row */
    block: [[0, "#98a1ac"], [1, "#a4acb6"]],    /* raised wall blocks' tops (the front and side faces' greys), likewise */
    minor: "rgba(66,78,94,.13)", major: "rgba(66,78,94,.3)", axis: "rgba(48,58,72,.5)",
    seam: "rgba(48,58,72,.36)",
    edge: "rgba(255,255,255,.9)",               /* lit edges */
    shade: "rgba(46,56,70,.3)",                 /* the occlusion colour, as the walls' soft shadow onto the floor */
    bevel: "rgba(255,255,255,.55)",             /* the wall tops' soft lit bevel on edges facing the light */
    /* the walls' faces (rgb), at their top edge and at their foot: facing the front (the greys of Practice Ground's
       block front face),
       facing left, towards the light (lighter), facing right, away from it (the side faces' greys) */
    front: [[179, 187, 197], [152, 161, 172]], lit: [[195, 202, 210], [164, 172, 182]], shaded: [[164, 172, 182], [133, 142, 153]]
  };
  /* ---------------- the chest's look ----------------
     The level's goal, drawn in the walls' world: a box of warm wood bound in gold, standing on the floor of its cell
     and seen, like the walls, from a little above and in front, lit from the same top left (see drawChest). Faces as in
     MAZE: rgb at their top edge and at their foot, facing the front, facing left (towards the light, lighter) and facing
     right (away from it, darker). The gold keys off COL.chest */
  const CHEST = {
    lid: [[0, "#DFAB68"], [.55, "#C48A48"], [1, "#9C6832"]],     /* the lid's top, from its lit top left corner down */
    panel: [[0, "#E8BA7C"], [1, "#B37A3E"]],                     /* the lid's raised middle panel, likewise */
    under: [[0, "#7C4C24"], [1, "#4C2C12"]],                     /* the lid's underside, seen once it swings open */
    wood: { front: [[178, 118, 60], [136, 86, 42]], lit: [[198, 138, 76], [156, 102, 52]], shaded: [[150, 96, 46], [112, 70, 32]] },
    gold: [[0, "#FFE694"], [.5, COL.chest], [1, "#C98F00"]],      /* bands, corner caps and the lock plate on the lid */
    goldFace: { front: [[242, 182, 12], [200, 144, 0]], lit: [[255, 206, 54], [218, 162, 0]], shaded: [[214, 152, 0], [170, 118, 0]] },
    /* the lid's dome: a soft highlight band near the lit corner, falling off to a shade at the far one */
    dome: [[0, "rgba(255,248,232,0)"], [.2, "rgba(255,248,232,.3)"], [.42, "rgba(255,248,232,0)"], [.75, "rgba(60,30,8,0)"], [1, "rgba(60,30,8,.24)"]],
    panelEdge: "rgba(255,238,210,.5)",                           /* the raised panel's lit edge */
    seam: "rgba(72,38,12,.45)", plank: "rgba(92,52,20,.3)",       /* edges away from the light; the planks' seams */
    rim: "rgba(60,32,10,.2)",                                    /* a faint rim round the body, against the pale floor */
    goldEdge: "rgba(255,251,226,.9)", goldSeam: "rgba(122,82,0,.55)",
    contact: "rgba(46,56,70,.32)",                               /* the tight shadow right at its foot (MAZE.shade casts the soft one) */
    inside: [[0, "#6E4422"], [1, "#2A160A"]],                    /* inside the box: its back wall, rim -> bottom */
    coins: [[0, "#FFF0B0"], [.45, COL.chest], [1, "#B07A00"]],   /* the gold inside: each coin, lit top left */
    pile: [[0, "#8A5A00"], [.5, "#C98F00"], [1, "#6A4200"]],     /* and the heap under them */
    keyhole: "rgba(46,24,8,.72)",
    glow: "255,196,0", light: "255,236,170",                     /* rgb: the warm glow round a ready chest, the light inside it */
    badge: "#FFFFFF", badgeShade: "rgba(30,38,50,.28)"           /* the gem count's pill */
  };
  /* its shape, in cells: the body's width and depth (front to back), how far the lid overhangs it, the corners' radius,
     the bands' centres across the lid and their width; its depths down the walls (0 their tops, 1 the floor): the lid's
     top and the rim where the lid meets the body, so it stands about half a wall tall, below the walls round it; and the
     lid's swing when the level is won (rad, s) */
  const CHEST_BOX = { w: .62, d: .47, lip: .028, r: .07, bands: [.25, .75], band: .12, top: .47, rim: .6, open: 1.92, openT: .38 };
  /* where the coins lie on the heap (shares across and back to front), drawn in this order */
  const CHEST_COINS = [[.16, .3], [.4, .22], [.64, .3], [.86, .26], [.28, .5], [.52, .46], [.76, .54], [.12, .72], [.4, .74], [.64, .76], [.88, .78]];
  /* ---------------- the obstacles' looks ----------------
     Every obstacle is drawn in the walls' world like the chest (see "the obstacles" in create). Each keeps its COL hue
     as its identity, so the cards, particles and rings still match, with a richer palette built round it here. As in
     MAZE and CHEST, faces are rgb at their top edge and at their foot, facing the front, facing left (towards the
     light, lighter) and facing right (away from it, darker); top: a block's top face, from its lit top left corner to
     its bottom right; facet: rgb [in shadow, facing the light] for small 3D facets toned by their normal (facetTone);
     edge / seam: the lit bevel on top and left edges and the dark seam on bottom and right ones */
  const STEEL = {    /* gunmetal: the laser emitters' housings, the switch's plinth, the saw's arbor */
    front: [[118, 126, 138], [82, 90, 102]], lit: [[142, 150, 162], [100, 108, 120]], shaded: [[96, 104, 116], [64, 72, 84]],
    top: [[0, "#C3CAD4"], [.55, "#959EAB"], [1, "#717A87"]], facet: [[52, 58, 68], [240, 244, 250]],
    edge: "rgba(255,255,255,.75)", seam: "rgba(24,30,40,.5)", dark: "#262C35"
  };
  const SPIKE_LOOK = {   /* dark, orange-tinted steel, riveted, with bright steel spikes and a hazard stripe */
    front: [[132, 80, 44], [92, 54, 28]], lit: [[156, 98, 56], [110, 68, 36]], shaded: [[108, 64, 34], [76, 44, 22]],
    top: [[0, "#A36A40"], [1, "#6A4024"]], plate: [[0, "#B98050"], [1, "#7C4C2A"]],
    spike: [[92, 44, 8], [255, 226, 178]], tip: "#FFF1DC",
    stripe: COL.spike, stripeDark: "#2B1A0E", bolt: "#F7D2A6", boltShade: "rgba(40,18,4,.65)",
    edge: "rgba(255,226,190,.6)", seam: "rgba(46,22,6,.6)"
  };
  const WARD_LOOK = {    /* violet carved stone, a rune circle cut into its top */
    front: [[112, 92, 204], [76, 60, 158]], lit: [[134, 114, 226], [94, 76, 180]], shaded: [[92, 74, 176], [62, 48, 134]],
    top: [[0, "#A08CF6"], [1, "#6046CE"]], groove: "rgba(28,14,86,.75)", grooveLit: "rgba(236,230,255,.8)",
    rune: "214,204,255", glow: "160,130,255",
    edge: "rgba(238,232,255,.6)", seam: "rgba(30,16,84,.55)"
  };
  const EYE_LOOK = {     /* blue armour round a socket, the eyeball in it */
    front: [[52, 110, 170], [34, 78, 130]], lit: [[66, 130, 194], [44, 96, 150]], shaded: [[42, 92, 150], [26, 64, 110]],
    top: [[0, "#5A9EDC"], [1, "#245C98"]], plate: [[0, "#6AAAE4"], [1, "#2D68A6"]],
    socket: [[0, "#081320"], [1, "#1E4470"]], lid: [[0, "#4F92D2"], [1, "#2A63A0"]], lash: "rgba(6,20,40,.8)",
    sclera: [[0, "#FFFFFF"], [.6, "#E8F0F8"], [1, "#AFC4DA"]], iris: COL.eye, irisDark: "#0A4F92", pupil: "#06111E",
    scan: "31,168,255", edge: "rgba(214,238,255,.6)", seam: "rgba(8,30,60,.55)"
  };
  const OW_LOOK = {      /* dark slate trimmed in cyan, chevrons of light inlaid in it */
    front: [[72, 98, 112], [48, 68, 80]], lit: [[88, 118, 132], [60, 84, 98]], shaded: [[60, 84, 98], [40, 58, 70]],
    top: [[0, "#668898"], [1, "#30495A"]], trim: COL.ow, glow: "25,227,227", inlay: "rgba(6,34,40,.8)",
    edge: "rgba(200,255,255,.55)", seam: "rgba(8,28,36,.6)"
  };
  const MAGNET_LOOK = {  /* blue steel, a horseshoe magnet mounted on top */
    front: [[62, 98, 214], [40, 66, 162]], lit: [[80, 118, 234], [54, 84, 186]], shaded: [[48, 80, 188], [30, 52, 140]],
    top: [[0, "#7296F6"], [1, "#3356CA"]], rib: "rgba(14,26,90,.4)", ribLit: "rgba(214,226,255,.5)",
    shoe: [[0, "#FFFFFF"], [.5, "#DCE2EC"], [1, "#9AA6B8"]], shoeSide: "#6E7A8E", pole: [[0, "#FF8098"], [1, "#C8102E"]], poleSide: "#8A0A1E",
    field: "61,107,255", edge: "rgba(220,230,255,.6)", seam: "rgba(14,24,80,.55)"
  };
  const CRUMBLE_LOOK = { /* lime-tinted stone, split into chunks by cracks */
    front: [[152, 180, 76], [114, 140, 50]], lit: [[172, 200, 92], [130, 158, 62]], shaded: [[128, 154, 60], [94, 118, 38]],
    top: [[0, "#D2EE7C"], [1, "#94B83A"]], crack: "rgba(40,56,8,.85)", crackLit: "rgba(246,255,206,.75)",
    dust: "170,186,110", edge: "rgba(246,255,214,.6)", seam: "rgba(42,58,10,.55)"
  };
  const GATE_LOOK = {    /* dark iron round heavy gold bars (the gold is the chest's: CHEST.gold, goldFace) */
    front: [[64, 54, 40], [38, 32, 22]], lit: [[78, 66, 48], [46, 40, 28]], shaded: [[52, 44, 32], [30, 26, 18]],
    top: [[0, "#55493A"], [1, "#2C251A"]], well: [[0, "#0E0A04"], [1, "#2E2412"]],
    edge: "rgba(255,240,200,.45)", seam: "rgba(20,14,4,.6)"
  };
  /* the switch blocks while solid: glassy energy, a bright rim and a core of light; rgb for the light */
  const RED_LOOK = {
    front: [[228, 116, 246], [178, 54, 206]], lit: [[242, 146, 252], [198, 78, 224]], shaded: [[202, 88, 228], [150, 38, 180]],
    top: [[0, "#F8B4FF"], [.5, "#E870FF"], [1, "#C030E2"]], core: "255,214,255", glow: "238,61,255", rim: "rgba(255,240,255,.95)",
    edge: "rgba(255,240,255,.8)", seam: "rgba(90,10,110,.5)"
  };
  const BLUE_LOOK = {
    front: [[84, 222, 182], [28, 170, 130]], lit: [[118, 236, 200], [44, 190, 148]], shaded: [[56, 200, 160], [18, 146, 110]],
    top: [[0, "#A8FADF"], [.5, "#4CEBB9"], [1, "#10BC88"]], core: "214,255,242", glow: "25,232,166", rim: "rgba(236,255,250,.95)",
    edge: "rgba(236,255,250,.8)", seam: "rgba(6,80,60,.5)"
  };
  const GOO_LOOK = {     /* glossy green slime */
    top: [[0, "#8CFFB0"], [.45, COL.goo], [1, "#0C9A38"]], side: "#08782A", rim: "rgba(4,64,22,.65)", coat: [[0, "rgba(31,224,92,.92)"], [1, "#12A844"]],
    spec: "rgba(255,255,255,.85)", bubble: "rgba(214,255,226,.9)"
  };
  const PORTAL_LOOK = {  /* a violet-steel ring set in the floor round a falling vortex */
    front: [[132, 112, 168], [90, 72, 124]], lit: [[156, 136, 192], [108, 88, 144]], shaded: [[108, 90, 146], [72, 56, 104]],
    top: [[0, "#D6C8F2"], [.5, "#A28CCE"], [1, "#6E5898"]], vortex: [[0, "#1A0434"], [.55, "#5A1CA8"], [.85, COL.portal], [1, "#E2C8FF"]],
    swirl: "214,170,255", edge: "rgba(250,244,255,.75)", seam: "rgba(40,20,70,.55)"
  };
  const NULL_LOOK = {    /* a damping field: a recessed hazard-striped plate and a faint sheet of field over it */
    plate: "#9AA1AB", stripe: "#5D6571", hatch: "rgba(93,101,113,.55)", sheet: "rgba(70,78,90,.85)", well: "rgba(36,42,52,.55)", field: "122,130,144",
    edge: "rgba(255,255,255,.7)", seam: "rgba(36,42,52,.5)"
  };
  /* each special block's material, by its kind (see matOf) */
  const LOOK = {};
  LOOK[T.SPIKE] = SPIKE_LOOK; LOOK[T.WARD] = WARD_LOOK; LOOK[T.EYE] = EYE_LOOK; LOOK[T.OW] = OW_LOOK; LOOK[T.MAGNET] = MAGNET_LOOK;
  LOOK[T.CRUMBLE] = CRUMBLE_LOOK; LOOK[T.GATE] = GATE_LOOK; LOOK[T.RED] = RED_LOOK; LOOK[T.BLUE] = BLUE_LOOK;
  /* the obstacles' shapes, in cells, and depths down the walls (0 their tops, 1 the floor; the stickman stands at
     STAND). Whatever must be read in a corridor stands proud of the floor or hovers (see "the obstacles") */
  const OB = {
    housing: { top: .22, len: .5, thick: .2, beam: .4 },  /* a laser emitter's box against the wall: its top, length, depth into the cell; the
                                                         beam's depth (a little above the stickman's, so it shows down a corridor) */
    spike: { len: .21, rows: [.27, .72], half: .2 },    /* spikes: how far they jut, the depths of their two rows, a base's half height */
    key: { z: .44, bob: .05, thick: .07, turn: .7 },    /* the key: its depth, bob, thickness (depth) and turning speed (rad/s) */
    gem: { z: .4, bob: .035, rise: .22, w: .22, h: .3 },  /* a shard: depth, bob, its apexes above and below it, half width and height */
    saw: { z: .47, thick: .07, r: .35, teeth: 12, spin: 9 },
    portal: { z: .52, ro: .34, ri: .245 },               /* the portal's rim: its top, outer and inner radius */
    swtch: { z: .58, r: .28, socket: .19, dome: .155, sink: .07, sinkT: .32 },  /* the switch's plinth, its button and how it sinks (s) */
    goo: { z: .9 },                                     /* goo's top */
    nul: { z: .5 },                                     /* the null field's sheet */
    magnet: { lift: .2, r: .19, w: .13 },               /* the horseshoe: its height above the top, radius and thickness */
    field: { z: .72 }                                   /* the magnet's field pulses, low over the floor */
  };
  /* a crumbling block's top split into chunks: polygons on the unit cell, meeting along its cracks */
  const CRUMBLE_CHUNKS = [
    [[0, 0], [.44, 0], [.52, .18], [.46, .42], [.3, .46], [0, .36]],
    [[.44, 0], [1, 0], [1, .56], [.62, .6], [.46, .42], [.52, .18]],
    [[0, .36], [.3, .46], [.22, .72], [.26, 1], [0, 1]],
    [[.3, .46], [.46, .42], [.62, .6], [.56, .82], [.62, 1], [.26, 1], [.22, .72]],
    [[.62, .6], [1, .56], [1, 1], [.62, 1], [.56, .82]]
  ];
  const GRID = 5;          /* a major line every GRID cells */
  const FAR_NEAR = 0.5;    /* the back wall's cell over the maze's: Practice Ground's FAR / NEAR (.55 / 1.1), farther away */
  const WALL_H = 0.56;     /* the walls' height (cells) on the maze's middle row */
  const STAND = 0.5;       /* where the stickman stands down the walls' height: 0 their tops, 1 the floor (see drawFig) */
  const WALL_VP = 1.3;     /* how far the vanishing point sits below the maze's centre, in maze sizes (sets the perspective) */
  const PG_CELL = 70;      /* Practice Ground's grid cell (world units): sets line weights and tick lengths per maze cell */
  /* line kinds, drawn in this order so stronger lines sit on top; kindOf: grid index (0 on the axis) -> kind */
  const MINOR = 0, MAJOR = 1, AXIS = 2, KINDS = [MINOR, MAJOR, AXIS];
  const kindOf = function (i, axis) { return axis ? AXIS : i % GRID === 0 ? MAJOR : MINOR; };
  /* crisp lines: a width in whole device pixels lands on a pixel boundary (even) or a pixel centre (odd) */
  const snap = function (v, w) { return w % 2 ? Math.floor(v) + 0.5 : Math.round(v); };
  /* line widths in device pixels from device px per Practice Ground world unit: majors and the axis always read stronger */
  const lineWidths = function (scale) {
    const minor = Math.max(1, Math.round(scale * 0.55)), major = Math.max(minor + 1, Math.round(scale * 1.05));
    return [minor, major, major];
  };
  const strokeKind = function (c, kind, widths) {
    c.strokeStyle = kind === AXIS ? MAZE.axis : kind === MAJOR ? MAZE.major : MAZE.minor; c.lineWidth = widths[kind]; c.stroke();
  };
  /* a vertical gradient from y0 (stop 0) to y1 (stop 1), either way up (y1 may be above y0); a zero-length one would
     paint nothing, so it is given a pixel */
  const vGrad = function (c, y0, y1, stops) {
    const g = c.createLinearGradient(0, y0, 0, Math.abs(y1 - y0) < 1 ? y0 + 1 : y1);
    for (const s of stops) g.addColorStop(s[0], s[1]);
    return g;
  };
  /* a linear gradient from (x0, y0) to (x1, y1) */
  const lGrad = function (c, x0, y0, x1, y1, stops) {
    if (Math.abs(x1 - x0) + Math.abs(y1 - y0) < 0.01) y1 = y0 + 0.01;   /* a zero-length one would paint nothing */
    const g = c.createLinearGradient(x0, y0, x1, y1);
    for (const s of stops) g.addColorStop(s[0], s[1]);
    return g;
  };
  const TAU = Math.PI * 2;
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const ease = function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  const easeOut = function (t) { return 1 - (1 - t) * (1 - t); };
  const angOf = function (d) { return Math.atan2(DY[d], DX[d]); };
  const lerpAng = function (a, b, t, dir) {
    let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
    if (Math.abs(Math.abs(d) - Math.PI) < 1e-6 && dir) d = Math.PI * dir;
    return a + d * t;
  };
  /* handedness of a pose: +1 if "forward" is "up" turned a quarter clockwise on screen */
  const hand = function (a, f) { const ux = -DX[a], uy = -DY[a]; return DX[f] * -uy + DY[f] * ux > 0 ? 1 : -1; };
  const smooth = function (v) { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  const wrapPi = function (a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

  /* ---------------- the stickman ----------------
     Ported from hiyroscript/shkr (js/render.js, "the stickman") without the scarf: the same proportions, silhouette
     (here white, with a white glow of light round it), stroke weights, two-bone IK (knees forward, elbows back), pose channels,
     offset blending, springs and the curled-up ball. It is seen in profile, facing along the wall it stands on.
     View-only: it reads the view's segments, the fig and the frame time and never writes RULES state, so the game, the
     home demo and the cards' previews play the same moves every time. Units are shkr's world units (the runner is 1.7
     tall), y up away from the wall it stands on, x along its facing, origin on the wall under its feet; ANIM.size turns
     units into cells. Times are seconds. All the tunables are here. */
  const RM = typeof window !== "undefined" && !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const ANIM = {
    size: .4,                             /* cells per unit: soles to the top of the head is ~.74 of a cell */
    /* A state change leaves an offset between the drawn pose and the new target, which decays at a rate (1/s; settled
       after ~3/rate s). Settling into idle uses springs instead (damping idleDamp < 1: a small overshoot, not a snap).
       With reduced motion every rate is multiplied by rm */
    blend: { idle: 13, idleDamp: .62, run: 30, air: 24, hop: 36, wind: 30, dive: 34, warp: 40, pull: 30, hold: 30, plant: 30, win: 18, rm: 1.5 },
    hands: { spring: 1.5, damp: .55 },    /* hand offsets settle as a spring (w = rate * spring), so arms overshoot a little */
    head: { kick: .045, hz: 5, damp: .5, max: .06 },  /* head lag per unit/s of the body's change of speed (starts, stops, landings) */
    squash: { hz: 4.5, damp: .3 },        /* squash & stretch spring: > 0 squashed wide, < 0 stretched tall. Kicks below set it */
    face: { t: .09 },                     /* turning round to face the other way while it can be seen (s) */
    /* idle: breathing (Hz, rise in units), the arms' lagging sway, and a secondary action (glance, look back, weight
       shift, shoulder roll) every 3-7 s (seeded per view), each lasting act s */
    idle: { breath: .3, rise: .022, sway: .018, every: [3, 7], act: 1.3 },
    run: {                                /* shkr's sprint, verbatim but for stride, phase, push and dust */
      stance: .23,                        /* share of the cycle a foot is planted. One cycle = 2 steps */
      contact: .3, foot: .05, heel: .1,   /* foot strike ahead of the hip, ankle height, heel lift at toe-off */
      hip: .79, bob: .035,                /* hip height (a low, driving sprint) and half its bob */
      lean: .42, pitch: .05,              /* torso lean (rad, ~24 deg) and its pitch swing per step */
      torso: .55, neck: .23, head: 1.1,   /* head tilt as a share of the lean: the head leads */
      armFwd: .75, armBack: -1.4,         /* upper arm swing from straight down (rad) */
      flexFwd: 1, flexBack: 1,            /* elbow bend (rad) */
      /* swing leg after toe-off: phase, thigh angle from straight down (deg, + forward), knee bend (deg) */
      swing: [.3, -30, 75, .4, -14, 125, .5, 15, 135, .62, 50, 118, .74, 72, 95, .85, 65, 50, .93, 50, 22],
      stride: 4,                          /* units per cycle (shkr's UPB): the planted foot goes back exactly as fast as the wall goes by */
      phase: .1,                          /* where in the cycle a dash starts */
      push: .28,                          /* push-off: extra forward lean (rad) on the first step, blended away */
      dust: [1.1, .3, .045]               /* push-off dust: speed (cells/s), life (s), size (cells) */
    },
    /* a dash's speed: the first cell's time (s), how much faster each cell after it gets, the fastest a cell goes; a
       long dash is sped up as a whole so it never takes more than cap s */
    slide: { cell: .075, quicken: .004, min: .045, cap: .55 },
    brake: { t: .26, sq: .2 },            /* end of a dash: skid pose (lean back, front foot planted, arms forward), its weight decaying over t; squash kick */
    /* over a gap in the wall beside it: the leap's height (cells, for a gap of 2 cells or more), the squash on landing
       back on the wall, the legs' flutter (units, Hz) */
    air: { lift: .16, land: .3, flutter: .05, hz: 7 },
    /* the dash stops in the open and plants its feet on the wall it hit: a quarter turn (s) after a run along a wall, a
       half flip (s) after a leap away from one; landing squash and crouch (s) */
    plant: { turn: .13, flip: .16, sq: .55, land: .24 },
    /* regrip hop (onto another wall when the one it stood on is gone): share of the time crouched before the feet
       leave, crouch depth, its size, landing squash, landing crouch (s) */
    hop: { hold: .18, crouch: .7, regrip: .6, sq: .45, land: .2 },
    /* dive, as shares of the segment: launch (stretch out head first), tuck into the ball, unroll; lift (cells) of the
       hop before a dive down; wind-up lean back (rad); landing squash and crouch (s) */
    dive: { launch: .12, tuck: [.08, .3], unroll: [.74, 1], lift: .3, lean: .1, sq: .7, land: .3 },
    ball: { r: .39, flair: 1.35, step: .9 },  /* shkr's ball: radius, spin beyond rolling, most spin per frame (no strobing) */
    /* portal, as shares of the segment: crouch, stretching thin, shrinking into a point; growing out (share), the pop's
       squash, how many particles streak in */
    warp: { crouch: .24, thin: [.12, .32], gone: [.3, .5], pop: .12, sq: 1.6, sink: 9 },
    pull: { back: .37, flutter: .06, hz: 15, lean: .1 },  /* magnet: how far back from the cell centre it flies (cells), leg flutter (units, Hz), lean */
    hold: { flip: .12, mid: .38, jerk: .3, t: .3, sq: .35 },  /* magnet stop: the flip onto its face (s) about the body's middle (cells above the feet), jerk back (rad), brace decay (s), squash */
    bump: { t: .18, lean: .12, step: .12, rise: .06, shift: .035 },  /* a swipe that does nothing: length, lean and step (units), shove (cells) */
    win: { hops: [.1, .4, .9, .62, .3, .34, 1.02, .26, .2], crouch: .35, sq: .6 },  /* hops: start, length, height (units) */
    hit: { t: .06 }                       /* the hit pose held for a frame or two as the death burst goes off */
  };
  const FIG = "#FFFFFF";                  /* the runner is pure white (its body and the ball) */
  /* phasing through a wall it turns into light, like a white speedster (see drawLight): how long its streak lingers
     behind it (s), the streak's width at its head (cells), how far its lightning crackles either side of it (cells),
     the wind-up's charge (extra glow at the full wind-up), and the afterglow as it turns back on landing (extra
     glow, fading over afterT s). Nothing of it is dark */
  const LIGHTFX = { trail: .16, width: .3, crackle: .13, charge: .7, after: .8, afterT: .32 };
  /* its light: a white glow hugging the white figure, and a faint halo behind it that slowly breathes (steady under
     reduced motion). rgb, the glow's blur (units, at full breath) and the halo's radius (units) and strength */
  const AURA = { rgb: "255,255,255", glow: .34, halo: 1.2, haloA: .6, hz: .45, breathe: .18 };
  const PHONES = "#000";                  /* its headphones */
  /* the music it is listening to: black notes that pop out of the headphones now and then, float away from its head
     (up and a little behind it, in its own "up"), sway, and fade. every: seconds between notes (random in the range);
     life (s); size (cells, a note's height at full size); speed (cells/s, slowing as they go); beam: the share drawn
     as a beamed pair. Drawing only (V.frame), so they never touch the animation or the rules; none under reduced
     motion */
  const NOTES = { col: "#000", every: [.5, 1], life: 1.8, size: .22, speed: .62, beam: .4 };
  /* one note, in its own frame: y up, 1 = its height, the (first) head at the origin. Eighth note: a tilted oval
     head, a stem and a curled flag; beamed pair: two heads and stems under one thick beam */
  function noteGlyph(c, beamed) {
    c.beginPath(); c.ellipse(0, 0, .2, .14, .4, 0, TAU);
    if (beamed) c.ellipse(.52, .1, .2, .14, .4, 0, TAU);
    c.fill();
    c.lineWidth = .075; c.lineCap = "butt";
    c.beginPath(); c.moveTo(.17, .05); c.lineTo(.17, .86);
    if (beamed) { c.moveTo(.69, .15); c.lineTo(.69, .96); }
    else { c.moveTo(.17, .84); c.quadraticCurveTo(.25, .66, .42, .6); c.quadraticCurveTo(.5, .52, .4, .36); }
    c.stroke();
    if (beamed) { c.beginPath(); c.moveTo(.135, .76); c.lineTo(.725, .86); c.lineTo(.725, 1); c.lineTo(.135, .9); c.closePath(); c.fill(); }
  }
  /* black headphones on the head (centre x, y; ux, uy: the head's up, from the neck through it), seen side on like
     the rest of the figure: the near ear cup on the side of the head, a little behind its middle, and the band, one
     even line running from the cup straight up the side of the head to its top, ending on the head's outline (a
     headband seen side on, going over the crown to the far ear). Drawn in the head's own frame (f along
     its facing, u up), so it leans, flips and turns with it. S: css px per unit (the band is never under ~1.3px) */
  function headphones(c, x, y, ux, uy, S) {
    const R = 0.22, bw = Math.max(0.055, 1.3 / S);
    c.save(); c.transform(uy, -ux, ux, uy, x, y);
    c.strokeStyle = c.fillStyle = PHONES; c.lineWidth = bw;
    /* the band: from inside the cup up to the top of the head, bowing very slightly back with its curve */
    c.beginPath(); c.moveTo(-0.035, 0); c.quadraticCurveTo(-0.05, 0.12, -0.035, R + 0.012);
    c.lineCap = "round"; c.stroke();
    /* the ear cup */
    c.beginPath(); c.ellipse(-0.035, -0.01, 0.085, 0.115, 0, 0, TAU); c.fill();
    c.restore();
  }
  /* pose channels: joint targets (hip, neck, head, feet, hands), rotation about mid-torso, knee/elbow bend side,
     ball morph (0 runner .. 1 ball) and vertical stretch */
  const NP = 19, HIP = 0, NECK = 2, HEAD = 4, F1 = 6, F2 = 8, H1 = 10, H2 = 12, ROT = 14, KD = 15, ED = 16, BALL = 17, STR = 18;
  function pose(a, ball, str) { const p = new Float64Array(NP); p.set(a); p[KD] = 1; p[ED] = -1; p[BALL] = ball || 0; p[STR] = str || 0; return p; }
  /*                 hip           neck           head           foot 1        foot 2         hand 1        hand 2        rot */
  const POSE = {
    idle:  pose([0, .9,      .05, 1.45,    .1, 1.67,     .15, .05,     -.1, .05,     .2, .9,       -.13, .93,    0]),
    crouch:pose([-.02, .6,   .2, 1.1,      .31, 1.31,    .22, .05,     -.2, .05,     .38, .82,     .22, .76,     0]),
    skid:  pose([-.1, .74,   -.26, 1.26,   -.26, 1.49,   .44, .05,     -.1, .09,     .32, 1.12,    .2, 1.02,     0]),
    wind:  pose([-.1, .52,   .17, 1,       .3, 1.2,      .2, .05,      -.22, .05,    -.52, .92,    -.58, .86,    0]),
    dive:  pose([0, .92,     .02, 1.47,    .06, 1.69,    .04, .06,     -.04, .12,    .12, 2.06,    .02, 2.04,    0], 0, .1),
    ball:  pose([-.1, .3,    .1, .48,      .13, .5,      .17, .2,      .11, .16,     .2, .3,       .15, .26,     0], 1),
    hop:   pose([0, .84,     .06, 1.38,    .13, 1.59,    .22, .3,      -.04, .36,    .4, 1.42,     -.32, 1.32,   0]),
    tuck:  pose([-.04, .98,  .14, 1.34,    .3, 1.45,     .26, .86,     .2, .82,      .34, .96,     .28, .92,     0]),
    brace: pose([-.06, .82,  -.12, 1.36,   -.08, 1.58,   .26, .05,     -.14, .05,    .5, 1.18,     .42, 1.06,    0]),
    fly:   pose([0, .95,     .03, 1.5,     .07, 1.72,    .08, .08,     -.1, .18,     .14, 2.08,    .02, 2.03,    0], 0, .08),
    reach: pose([0, .9,      0, 1.45,      .02, 1.68,    .04, .02,     -.04, .02,    .04, 2.1,     -.02, 2.1,    0]),
    leap:  pose([0, .96,     .16, 1.46,    .27, 1.66,    .4, .4,       -.44, .3,     .44, 1.3,     -.36, 1.22,   0]),
    cheer: pose([0, .88,     .03, 1.43,    .07, 1.66,    .1, .05,      -.08, .05,    .3, 2,        -.18, 1.98,   0])
  };
  /* hand channels settle as springs; every other channel decays exponentially (or springs, settling into idle) */
  const SPR = new Uint8Array(NP); SPR[H1] = SPR[H1 + 1] = SPR[H2] = SPR[H2 + 1] = 1;
  const K_IDLE = 0, K_RUN = 1, K_AIR = 2, K_HOP = 3, K_WIND = 4, K_DIVE = 5, K_WARP = 6, K_PULL = 7, K_HOLD = 8, K_WIN = 9, K_DEAD = 10, K_PLANT = 11;
  const T3 = TAU / 3;
  function copyPose(d, a) { for (let i = 0; i < NP; i++) d[i] = a[i]; }
  function mixPose(d, a, b, t) { for (let i = 0; i < NP; i++) d[i] = a[i] + (b[i] - a[i]) * t; }
  /* hip height through the run cycle: lowest at each mid-stance, highest in each flight */
  const RUN_HX = -.02;
  function runHipY(u) { const Rn = ANIM.run; return Rn.hip - Rn.bob * Math.cos(4 * Math.PI * (u - Rn.stance / 2)); }
  /* run swing keys (phase, thigh, knee in rad) with Catmull-Rom tangents, built once */
  const SW = (function () {
    const Rn = ANIM.run, D = Math.PI / 180;
    /* thigh angle and knee bend that put the foot at (fx, fy) at phase v (two-bone IK, knee forward) */
    const solve = function (v, fx, fy) {
      const dx = fx - RUN_HX, dy = fy - runHipY(v), d = Math.min(.878, Math.hypot(dx, dy)), k = Math.acos(d / .88), a = Math.atan2(dy, dx) + k;
      return [Math.atan2(Math.cos(a), -Math.sin(a)), 2 * k];
    };
    const off = solve(Rn.stance, Rn.contact - Rn.stride * Rn.stance, Rn.foot + Rn.heel), on = solve(1, Rn.contact, Rn.foot);
    const k = [Rn.stance, off[0], off[1]];
    for (let i = 0; i < Rn.swing.length; i += 3) k.push(Rn.swing[i], Rn.swing[i + 1] * D, Rn.swing[i + 2] * D);
    k.push(1, on[0], on[1]);
    const n = k.length / 3, t = new Float64Array(n), a = new Float64Array(n), b = new Float64Array(n), ma = new Float64Array(n), mb = new Float64Array(n);
    for (let i = 0; i < n; i++) { t[i] = k[i * 3]; a[i] = k[i * 3 + 1]; b[i] = k[i * 3 + 2]; }
    for (let i = 0; i < n; i++) { const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), d = t[i1] - t[i0]; ma[i] = (a[i1] - a[i0]) / d; mb[i] = (b[i1] - b[i0]) / d; }
    return { n: n, t: t, a: a, b: b, ma: ma, mb: mb };
  })();
  /* the planted foot moves back at exactly the stride per cycle, so it never skates */
  function runFoot(p, i, v, hy) {
    const Rn = ANIM.run;
    if (v < Rn.stance) {
      const q = (v - .5 * Rn.stance) / (.5 * Rn.stance);
      p[i] = Rn.contact - Rn.stride * v; p[i + 1] = Rn.foot + (q > 0 ? Rn.heel * q * q : 0);
      return;
    }
    /* swing: interpolate the joint angles, then forward kinematics from the hip */
    let j = 0; while (j < SW.n - 2 && v > SW.t[j + 1]) j++;
    const h = SW.t[j + 1] - SW.t[j], s = (v - SW.t[j]) / h, s2 = s * s, s3 = s2 * s;
    const a = 2 * s3 - 3 * s2 + 1, b = (s3 - 2 * s2 + s) * h, c = 3 * s2 - 2 * s3, d = (s3 - s2) * h;
    const th = a * SW.a[j] + b * SW.ma[j] + c * SW.a[j + 1] + d * SW.ma[j + 1], sh = th - (a * SW.b[j] + b * SW.mb[j] + c * SW.b[j + 1] + d * SW.mb[j + 1]);
    p[i] = RUN_HX + .44 * (Math.sin(th) + Math.sin(sh)); p[i + 1] = Math.max(Rn.foot, hy - .44 * (Math.cos(th) + Math.cos(sh)));
  }
  /* arm i swings forward while leg i is back (opposite to the legs); forward kinematics from the shoulder */
  function runArm(p, i, v, lean) {
    const Rn = ANIM.run, c = Math.cos(TAU * (v - Rn.stance - .03)), sx = p[NECK] + (p[HIP] - p[NECK]) * .1, sy = p[NECK + 1] + (p[HIP + 1] - p[NECK + 1]) * .1;
    const th = (Rn.armFwd + Rn.armBack) / 2 + (Rn.armFwd - Rn.armBack) / 2 * c + lean * .3, fl = th + (Rn.flexFwd + Rn.flexBack) / 2 + (Rn.flexFwd - Rn.flexBack) / 2 * c;
    p[i] = sx + .3 * Math.sin(th) + .3 * Math.sin(fl); p[i + 1] = sy - .3 * Math.cos(th) - .3 * Math.cos(fl);
  }
  /* the sprint at cycle position beat (foot 1 strikes on whole beats, foot 2 on half beats) */
  function poseRun(p, beat) {
    const Rn = ANIM.run, u = beat - Math.floor(beat), v2 = u < .5 ? u + .5 : u - .5, ph = 4 * Math.PI * (u - Rn.stance / 2);
    const hy = runHipY(u), lean = Rn.lean + Rn.pitch * Math.sin(ph);
    p[HIP] = RUN_HX; p[HIP + 1] = hy;
    p[NECK] = RUN_HX + Rn.torso * Math.sin(lean); p[NECK + 1] = hy + Rn.torso * Math.cos(lean);
    p[HEAD] = p[NECK] + Rn.neck * Math.sin(lean * Rn.head); p[HEAD + 1] = p[NECK + 1] + Rn.neck * Math.cos(lean * Rn.head);
    runFoot(p, F1, u, hy); runFoot(p, F2, v2, hy);
    runArm(p, H1, u, lean); runArm(p, H2, v2, lean);
    p[ROT] = 0; p[KD] = 1; p[ED] = -1; p[BALL] = 0; p[STR] = 0;
  }
  /* two-bone IK, added to the current path. dir is the bend side (1: the joint bulges forward, like a knee; -1: back,
     like an elbow) */
  function ik(c, ax, ay, bx, by, l1, l2, dir) {
    let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy); const m = l1 + l2 - .002;
    if (d > m) { dx *= m / d; dy *= m / d; d = m; } if (d < .02) d = .02;
    const a = Math.atan2(dy, dx), co = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), k = Math.acos(Math.max(-1, Math.min(1, co))) * dir;
    c.moveTo(ax, ay); c.lineTo(ax + Math.cos(a + k) * l1, ay + Math.sin(a + k) * l1); c.lineTo(ax + dx, ay + dy);
  }
  /* the curled-up stickman as it turns into light or back out of it (a phase, see drawLight): a ball of white light,
     glowing with the figure's light (see AURA). blur = the glow's shadowBlur (device px) */
  function ballShape(c, cx, cy, Rb, blur) {
    c.beginPath(); c.arc(cx, cy, Rb, 0, TAU); c.fillStyle = FIG;
    c.shadowColor = "rgba(" + AURA.rgb + ",.95)"; c.shadowBlur = blur; c.fill();
    c.shadowBlur = 0; c.shadowColor = "rgba(0,0,0,0)";
  }
  /* a bump's shape over its length (0..1): a lean out and back, then a small recoil the other way */
  function bumpEnv(q) { return q <= 0 || q >= 1 ? 0 : q < 0.6 ? Math.sin(Math.PI * q / 0.6) : -0.3 * Math.sin(Math.PI * (q - 0.6) / 0.4); }
  /* ---------------- the tall walls' perspective, and where the stickman stands in it ----------------
     Pure (no canvas), so tools/test-render.js checks them for every place the stickman can stand, in every map.
     wallView: for a maze W x H cells of cs css px with its top-left corner at (ox, oy), the walls' vanishing point
     (vpx, vpy, css px) and the scale about it of the floor, a wall's height below the tops (deep < 1). See buildCache */
  function wallView(W, H, cs, ox, oy) {
    const vpx = ox + W * cs / 2, vpy = oy + H * cs / 2 + WALL_VP * Math.max(W, H) * cs;
    return { vpx: vpx, vpy: vpy, deep: 1 - WALL_H * cs / (vpy - oy - H * cs / 2) };
  }
  /* the scale about the vanishing point at depth z down the walls (0 their tops, 1 the floor) */
  function depthScale(wv, z) { return 1 - z * (1 - wv.deep); }
  /* where a point (x, y) on the grid (the tops) draws at the stickman's depth, STAND of the way down the walls (times
     z), standing on a wall whose face looks along th (its "up"): moved towards the vanishing point, less any part of
     that move that would take it into that wall. So on a face that turns towards the viewer (a ceiling, a side wall on
     the near side) it is on the middle of the face, and on one that turns away (a wall below it, a side wall on the
     far side) on the wall's edge. Never on a wall's top, whatever the map: the stickman must never look as if it
     stands on a roof (tools/test-render.js). Returns [x, y, how much the face turns towards the viewer, 0..1] */
  function standAt(wv, x, y, th, z) {
    const k = (1 - depthScale(wv, STAND)) * (z === undefined ? 1 : z), ux = Math.cos(th), uy = Math.sin(th);
    let dx = (wv.vpx - x) * k, dy = (wv.vpy - y) * k;
    const into = dx * ux + dy * uy, len = Math.hypot(wv.vpx - x, wv.vpy - y) || 1;
    if (into < 0) { dx -= into * ux; dy -= into * uy; }
    return [x + dx, y + dy, clamp(0.5 + 4 * ((wv.vpx - x) * ux + (wv.vpy - y) * uy) / len, 0, 1)];
  }
  let viewN = 0;   /* views made so far: each gets its own seed for the idle actions */

  function create(cv, opt) {
    opt = opt || {};
    const ctx = cv.getContext("2d");
    const V = {
      cv: cv, ctx: ctx, dpr: 1, w: 0, h: 0, L: null, vs: null, cs: 32, ox: 0, oy: 0, area: null,
      anim: null, fig: null, parts: [], rings: [], notes: [], noteT: 0.4, flash: 0, shake: 0, shakeOn: true, time: 0, dead: null, won: false,
      paintT: {}, chestOpenT: -9, sprites: {}, blob: null, swT: -9, cache: null, cacheKey: "", cacheX: 0, cacheY: 0, soft: null, room: null, vpx: 0, vpy: 0, deep: 1, floorPath: null, roomKey: "", sawShow: null, faint: !!opt.faint,
      maxCell: opt.maxCell || 64
    };
    /* the stickman's animation state (see ANIM): drawn pose P, target T, blend offset O and its spring velocity Vv, the
       pose as drawn this frame D; the state key and its blend rate; the animation clock; the anchor's last position and
       local velocity; distance run (drives the sprint cycle) and the ball's spin; the drawn facing hx (-1..1, tweened
       through 0 when it turns round); the squash spring, the warp's thin-and-tall scale and the head's lag; when the
       one-off reactions started; the idle action and the seeded random state */
    const A = {
      P: new Float64Array(NP), T: new Float64Array(NP), O: new Float64Array(NP), Vv: new Float64Array(NP), D: new Float64Array(NP),
      key: -1, rate: 13, ac: 0, snap: true, px: 0, py: 0, vx: 0, vy: 0, dist: 0, uRun: 0, spin: 0, spin0: 0, unroll: false,
      hx: 1, hFrom: 1, hTo: 1, hT0: -9, sq: 0, sqv: 0, wx: 1, wy: 1, hdx: 0, hdy: 0, hvx: 0, hvy: 0, kick: 0, popped: false,
      gnd: 1, brakeT: -9, landT: -9, landD: .2, braceT: -9, bumpT: -9, bx: 0, by: 0, bd: 0, winT: -9, winP: 0, deadT: -9,
      act: 0, actT: 0, actAt: 0, actS: 1, seed: (opt.seed || ++viewN) * 2654435761 >>> 0, rs: 0
    };
    /* a small seeded random (mulberry32) for the idle actions, so a view plays the same each time it is reset */
    const rnd = function () { let x = (A.rs = (A.rs + 0x6D2B79F5) >>> 0); x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };

    V.resize = function () {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const w = cv.clientWidth || cv.width, h = cv.clientHeight || cv.height;
      V.dpr = dpr; V.w = w; V.h = h;
      cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(h * dpr));
      V.layout();
    };
    /* the maze is fitted into area (css px) or the whole canvas */
    V.setArea = function (a) { V.area = a; V.layout(); };
    V.layout = function () {
      if (!V.L) return;
      const a = V.area || { x: 0, y: 0, w: V.w, h: V.h };
      const cs = Math.max(6, Math.min(V.maxCell, Math.floor(Math.min(a.w / V.L.W, a.h / V.L.H))));
      V.cs = cs; V.ox = Math.round(a.x + (a.w - cs * V.L.W) / 2); V.oy = Math.round(a.y + (a.h - cs * V.L.H) / 2);
      /* the tall walls' perspective (see wallView) */
      const wv = wallView(V.L.W, V.L.H, cs, V.ox, V.oy); V.vpx = wv.vpx; V.vpy = wv.vpy; V.deep = wv.deep;
      V.cacheKey = "";
      if (V.fig && !V.anim) { const p = V.fig.pose; V.fig = poseAt(V.vs.c, V.vs.a, V.vs.f); V.fig.pose = p; A.snap = true; }
    };
    V.setLevel = function (L, st) {
      V.L = L; V.vs = R.clone(st); V.anim = null; V.parts = []; V.rings = []; V.dead = null; V.won = false; V.flash = 0;
      V.notes = []; V.noteT = 0.4; A.ear = null; V.trailL = []; V.lightAt = null; A.glowT = -9; V.chestOpenT = -9; V.sprites = {}; V.swT = -9;
      V.paintT = {}; V.cacheKey = ""; V.sawShow = null; V.layout();
      V.fig = poseAt(st.c, st.a, st.f); V.fig.pose = "idle";
      /* a fresh stickman: no blend, no pending reactions, the same idle actions every time */
      A.snap = true; A.key = -1; A.ac = 0; A.rs = A.seed; A.act = 0; A.actAt = 2 + rnd() * 3;
      A.brakeT = A.landT = A.braceT = A.bumpT = A.winT = A.deadT = -9; A.gnd = 1;
    };
    V.busy = function () { return !!V.anim; };

    /* ---------- geometry ---------- */
    function cx(c) { return V.ox + (c % V.L.W + 0.5) * V.cs; }
    function cy(c) { return V.oy + (((c / V.L.W) | 0) + 0.5) * V.cs; }
    V.cellCentre = function (c) { return [cx(c), cy(c)]; };
    function poseAt(c, a, f) {
      return { x: cx(c) + DX[a] * V.cs / 2, y: cy(c) + DY[a] * V.cs / 2, th: angOf(R.opp(a)), h: hand(a, f), sc: 1, pose: "idle" };
    }
    const open = function (i) { return i >= 0 && !R.solid(V.L, V.vs, i); };
    /* a flash of white light where the stickman turns into light to phase through a wall, or back out of it (on the
       wall in direction a from its cell, at its depth): a ring of light and sparks thrown off (see sparks) */
    const flashAt = function (x, y, a, life) {
      const q = standAt(V, x, y, angOf(R.opp(a)));
      V.rings.push({ x: q[0], y: q[1], r: 0, col: "#FFFFFF", life: life, t: 0, lt: true });
      sparks(q[0], q[1], 12, 1);
    };

    /* ---------- the move animation ----------
       segs: { t0, d, kind, put(u, fig) } ; fx: [{ at, fn }]. put(u) places the stickman u (0..1) of the way through a
       segment: its anchor (x, y: the wall under its feet), th (the angle of "up"), h (the facing it turns to; hs: at
       once), sc (size) and k (which animation state, for the pose; see animate). It is only ever seen over open floor
       (see V.frame), so a dive rolls in and out of the walls */
    V.play = function (pre, ev, post, onDone) {
      const L = V.L, cs = V.cs, segs = [], fx = [];
      let t = 0, cur = { c: pre.c, a: pre.a, f: pre.f };
      V.vs = R.clone(pre);
      const P0 = function () { return poseAt(cur.c, cur.a, cur.f); };
      const addSeg = function (kind, d, to, put, extra) {
        const s = Object.assign({ t0: t, d: d, kind: kind, put: put }, extra || {});
        segs.push(s); t += d; cur = { c: to.c, a: to.a, f: to.f };
        return s;
      };
      const at = function (fn, when) { fx.push({ at: when === undefined ? t : when, fn: fn }); };
      const lerpTo = function (f, a, b, k) { f.x = a.x + (b.x - a.x) * k; f.y = a.y + (b.y - a.y) * k; };
      /* dive: the dive event while its phase is pending, and the facing it winds up to; fly: where a leap or a magnet's
         pull has carried the stickman so far (it flies head first, its anchor held back from the cell centre), with its
         "up" and facing then */
      let dive = null, diveH = 1, fly = null, flyTh = 0, flyH = 1, dashCells = 0, ticked = false;
      /* the dash's cells: each a little quicker than the one before, the whole dash at most ANIM.slide.cap s; and for
         each cell in the air, where it is in its stretch of air (k of n), for the leap's arc */
      const Sl = ANIM.slide, dur = [], airAt = {};
      for (let i = 0, run = []; i <= ev.length; i++) {
        const e = ev[i];
        if (e && e.k === "dash") dur.push(Math.max(Sl.min, Sl.cell - (dur.length + 1) * Sl.quicken));
        if (e && e.k === "dash" && e.air && e.s !== R.opp(e.a)) { run.push(i); continue; }
        if (e && e.k === "paint") continue;
        run.forEach(function (j, k) { airAt[j] = [k, run.length]; }); run = [];
      }
      const total = dur.reduce(function (a, b) { return a + b; }, 0);
      if (total > Sl.cap) for (let i = 0; i < dur.length; i++) dur[i] *= Sl.cap / total;
      /* the clock ticks after the move: pulse lasers flip, saws step (once; a death on the tick waits for it) */
      const addTick = function () {
        if (ticked) return; ticked = true;
        if (V.L.saws.length && !post.won) {
          const from = V.L.saws.map(function (s) { return R.sawPos(V.L, s, pre.t); }), to = V.L.saws.map(function (s) { return R.sawPos(V.L, s, post.t); });
          segs.push({ t0: t, d: 0.16, kind: "tick", p0: null, p1: null, path: null, saws: [from, to] });
          t += 0.16;
        }
        fx.push({ at: t, fn: function () { V.vs.t = post.t; } });
      };
      for (let i = 0; i < ev.length; i++) {
        const e = ev[i];
        switch (e.k) {
          case "paint": (function (c) { at(function () { paintCell(c); }); })(e.c); break;
          case "dash": {
            const d = dur[dashCells++];
            if (e.s === R.opp(e.a)) {
              /* a leap away from the wall it stood on: head first across the open floor (like a magnet's pull), its anchor
                 held back from the cell centre so the body is inside the cell it is passing */
              const back = ANIM.pull.back * cs, thF = angOf(e.s), tgt = { x: cx(e.c) - DX[e.s] * back, y: cy(e.c) - DY[e.s] * back };
              const from = fly ? { x: fly.x, y: fly.y, th: flyTh, h: flyH } : P0();
              addSeg("leap", d, e, function (u, f) {
                lerpTo(f, from, tgt, u); f.th = lerpAng(from.th, thF, easeOut(u), from.h); f.h = from.h; f.k = K_PULL;
              });
              fly = tgt; flyTh = thF; flyH = from.h;
              break;
            }
            /* along its side: running where the wall is beside it (the sprint's feet are driven by the distance run, so
               they never skate), in the air over a gap, on a low arc across the whole gap */
            const from = P0(), to = poseAt(e.c, e.a, e.f), A2 = airAt[i];
            if (!A2) { addSeg("run", d, e, function (u, f) { lerpTo(f, from, to, u); f.th = to.th; f.h = to.h; f.k = K_RUN; }); break; }
            const lift = ANIM.air.lift * cs * Math.min(1, A2[1] / 2), ux = Math.cos(to.th), uy = Math.sin(to.th);
            addSeg("air", d, e, function (u, f) {
              const j = Math.sin(Math.PI * (A2[0] + u) / A2[1]) * lift;
              lerpTo(f, from, to, u); f.x += ux * j; f.y += uy * j; f.th = to.th; f.h = to.h; f.k = K_AIR;
            }, { air: A2 });
            break;
          }
          case "plant": {
            /* the dash stopped in the open: it plants its feet on the wall it hit, turning about the body's middle. After
               a run along a wall that is a quarter turn (the facing doesn't change sides); after a leap, a half flip,
               feet first, the facing switching over while it is tucked */
            const to = poseAt(e.c, e.a, e.f), flip = !!fly, mid = ANIM.hold.mid * cs;
            const from = flip ? { x: fly.x, y: fly.y, th: flyTh, h: flyH } : P0();
            const m0 = { x: from.x + Math.cos(from.th) * mid, y: from.y + Math.sin(from.th) * mid }, m1 = { x: to.x + Math.cos(to.th) * mid, y: to.y + Math.sin(to.th) * mid };
            addSeg("plant", flip ? ANIM.plant.flip : ANIM.plant.turn, e, function (u, f) {
              const v = ease(u), k = easeOut(u); f.th = lerpAng(from.th, to.th, v, from.h);
              f.x = m0.x + (m1.x - m0.x) * k - Math.cos(f.th) * mid; f.y = m0.y + (m1.y - m0.y) * k - Math.sin(f.th) * mid;
              f.h = v < 0.5 ? from.h : to.h; f.hs = true; f.k = K_PLANT;
            }, { flip: flip });
            fly = null;
            break;
          }
          case "regrip": {
            /* hop onto whichever wall still holds it: a moment crouched, then the feet leave on a curve bowed towards
               the cell's centre while the body turns, and land on the new wall. The facing, if it changes, flips mid-turn */
            const from = fly ? { x: fly.x, y: fly.y, th: flyTh, h: flyH } : P0(), to = poseAt(e.c, e.a, e.f), H = ANIM.hop, qx = cx(e.c), qy = cy(e.c);
            addSeg("hop", 0.1, e, function (u, f) {
              const v = ease(clamp((u - H.hold) / (1 - H.hold), 0, 1)), w = 1 - v;
              f.x = w * w * from.x + 2 * v * w * qx + v * v * to.x; f.y = w * w * from.y + 2 * v * w * qy + v * v * to.y;
              f.th = lerpAng(from.th, to.th, v, from.h); f.h = v < 0.5 ? from.h : to.h; f.hs = true; f.k = K_HOP;
            });
            fly = null;
            break;
          }
          case "dive": {
            /* wind up where it stands: turn to face the wall (diving along the wall it stands on), crouch, arms back */
            dive = e;
            const from = P0();
            diveH = R.isPerp(e.s, cur.a) ? hand(cur.a, e.s) : from.h;
            (function (h) { addSeg("wind", 0.16, cur, function (u, f) { f.x = from.x; f.y = from.y; f.th = from.th; f.h = h; f.k = K_WIND; }); })(diveH);
            (function (c, a) { at(function () { flashAt(cx(c) + DX[a] * cs / 2, cy(c) + DY[a] * cs / 2, a, 0.35); }); })(cur.c, dive.s === cur.a ? cur.a : dive.s);
            break;
          }
          case "phase": {
            /* launch head first (pitching forward into the dive, with a little hop when it dives into the wall it
               stands on) in a flash, turn into light and streak through every wall like a white speedster, turn
               back on the far side in another flash (see drawLight). Its body is only seen over open floor; the
               light shows through the walls. "Up" ends as the dive's direction, which is the landing's up, so nothing
               turns at the landing; the facing settles while it is light */
            const d = dive ? dive.s : R.opp(e.a), hD = dive ? diveH : P0().h, Dv = ANIM.dive;
            const from = P0(), to = poseAt(e.c, e.a, e.f), thL = angOf(d);
            const ex = cx(cur.c) + DX[d] * cs / 2, ey = cy(cur.c) + DY[d] * cs / 2;
            const n = dive ? dive.thru.length + 1 : 1, lift = d === cur.a ? Dv.lift * cs : 0, upx = Math.cos(from.th), upy = Math.sin(from.th);
            addSeg("dive", Math.min(0.42, 0.14 + n * 0.07), e, function (u, f) {
              const q = ease(u);
              if (q < 0.2) { const k = q / 0.2, j = Math.sin(Math.PI * k) * lift; f.x = from.x + (ex - from.x) * k + upx * j; f.y = from.y + (ey - from.y) * k + upy * j; }
              else { const k = (q - 0.2) / 0.8; f.x = ex + (to.x - ex) * k; f.y = ey + (to.y - ey) * k; }
              f.th = lerpAng(from.th, thL, smooth(u / Dv.tuck[1]), hD);
              f.h = u < Dv.tuck[1] ? hD : to.h; f.hs = u >= Dv.tuck[1]; f.k = K_DIVE;
            });
            (function (c, a) { at(function () { flashAt(cx(c) + DX[a] * cs / 2, cy(c) + DY[a] * cs / 2, a, 0.4); }); })(e.c, e.a);
            dive = null;
            break;
          }
          case "warp": {
            /* crouch, stretch thin and tall, shrink into a point at the portal's centre as a few sparks streak into it;
               the twin flares, and the stickman pops out of it squashed wide (the squash spring overshoots tall, then
               settles). Hidden at the switch, so "up" and the facing change there */
            const from = fly ? { x: fly.x, y: fly.y, th: flyTh, h: flyH } : P0(), to = poseAt(e.c, e.a, e.f), Wp = ANIM.warp;
            fly = null;
            const q0 = { x: cx(cur.c), y: cy(cur.c) }, q1 = { x: cx(e.c), y: cy(e.c) };
            const s = addSeg("warp", 0.34, e, function (u, f) {
              let sg;
              if (u < 0.5) { sg = 1 - smooth((u - Wp.gone[0]) / (Wp.gone[1] - Wp.gone[0])); lerpTo(f, q0, from, sg); f.th = from.th; f.h = from.h; }
              else { sg = easeOut(clamp((u - 0.5) / Wp.pop, 0, 1)); lerpTo(f, q1, to, sg); f.th = to.th; f.h = to.h; f.hs = true; }
              f.sc = sg; f.k = K_WARP;
            });
            (function (x, y) { at(function () { sink(x, y, COL.portal, ANIM.warp.sink); }, s.t0 + s.d * 0.14); })(q0.x, q0.y);
            (function (x, y) { at(function () { burst(x, y, COL.portal, 14, 0.9); V.rings.push({ x: x, y: y, r: 0, col: COL.portal, life: 0.35, t: 0 }); }, s.t0 + s.d * 0.5); })(q1.x, q1.y);
            break;
          }
          case "pull": {
            /* a magnet's pull: flying head first (arms reaching for it, legs trailing), its anchor held back from the
               cell centre so the body is inside the cell it is passing */
            const d = e.a, back = ANIM.pull.back * cs, to = poseAt(e.c, e.a, e.f), thF = angOf(d), hF = -to.h;
            const tgt = { x: cx(e.c) - DX[d] * back, y: cy(e.c) - DY[d] * back };
            const from = fly ? { x: fly.x, y: fly.y, th: flyTh, h: hF } : P0();
            addSeg("pull", 0.05, e, function (u, f) {
              lerpTo(f, from, tgt, u); f.th = lerpAng(from.th, thF, easeOut(u), from.h); f.h = hF; f.k = K_PULL;
            });
            fly = tgt; flyTh = thF; flyH = hF;
            break;
          }
          case "hold": {
            /* the magnet holds it, feet on its face. After a pull: a forward half flip, feet first onto it (0.12 s, was
               0.08); from another wall of the same cell: a hop onto it; already on its face: brace where it stands */
            const to = poseAt(e.c, e.a, e.f), from = fly ? { x: fly.x, y: fly.y, th: flyTh, h: flyH } : P0(), H = ANIM.hop;
            const mode = fly ? 1 : cur.a === e.a ? 0 : 2, qx = cx(e.c), qy = cy(e.c), mid = ANIM.hold.mid * cs;
            /* the flip turns about the body's middle (not its feet, which would sweep the head through the walls) */
            const m0 = { x: from.x + Math.cos(from.th) * mid, y: from.y + Math.sin(from.th) * mid }, m1 = { x: to.x + Math.cos(to.th) * mid, y: to.y + Math.sin(to.th) * mid };
            addSeg("hold", mode === 1 ? ANIM.hold.flip : 0.08, e, function (u, f) {
              if (mode === 1) {
                /* the body keeps going towards the magnet (ease out) while it turns (ease in-out), so it does not dip back */
                const v = ease(u), k = easeOut(u); f.th = lerpAng(from.th, to.th, v, from.h);
                f.x = m0.x + (m1.x - m0.x) * k - Math.cos(f.th) * mid; f.y = m0.y + (m1.y - m0.y) * k - Math.sin(f.th) * mid;
                f.h = v < 0.5 ? from.h : to.h; f.hs = true;
              }
              else if (mode === 2) {
                const v = ease(clamp((u - H.hold) / (1 - H.hold), 0, 1)), w = 1 - v;
                f.x = w * w * from.x + 2 * v * w * qx + v * v * to.x; f.y = w * w * from.y + 2 * v * w * qy + v * v * to.y;
                f.th = lerpAng(from.th, to.th, v, from.h); f.h = v < 0.5 ? from.h : to.h; f.hs = true;
              } else { f.x = to.x; f.y = to.y; f.th = to.th; f.h = to.h; }
              f.k = K_HOLD;
            }, { mode: mode });
            fly = null;
            (function (m) { at(function () { V.rings.push({ x: cx(m), y: cy(m), r: 0, col: COL.magnet, life: 0.4, t: 0 }); }); })(e.m);
            break;
          }
          case "crumble": (function (c) { at(function () { V.vs.crumb |= 1 << V.L.crIdx[c]; V.cacheKey = ""; burst(cx(c), cy(c), COL.crumble, 16, 1.2, true); kick(0.25); }); })(e.c); break;
          case "key": (function (c) { at(function () { V.vs.key = 1; V.cacheKey = ""; burst(cx(c), cy(c), COL.key, 16, 1); for (let g = 0; g < L.N; g++) if (L.kind[g] === T.GATE) burst(cx(g), cy(g), COL.key, 6, 0.7); }); })(e.c); break;
          case "gem": (function (c) { at(function () { V.vs.gems |= 1 << V.L.gemIdx[c]; burst(cx(c), cy(c), COL.gem, 14, 1); V.rings.push({ x: cx(c), y: cy(c), r: 0, col: COL.gem, life: 0.5, t: 0 }); }); })(e.c); break;
          case "switch": (function (c, sw) { at(function () { V.vs.sw = sw; V.cacheKey = ""; V.swT = V.time; V.rings.push({ x: cx(c), y: cy(c), r: 0, col: sw ? COL.blue : COL.red, life: 0.5, t: 0 }); kick(0.2); }); })(e.c, e.sw); break;
          case "goo": (function (c) { at(function () { burst(cx(c), cy(c), COL.goo, 8, 0.6); }); })(e.c); break;
          case "seen": (function (eye) { at(function () { V.rings.push({ x: cx(eye), y: cy(eye), r: 0, col: COL.eye, life: 0.6, t: 0 }); }); })(e.eye); break;
          case "win": at(function () { V.won = true; V.vs.won = true; winFx(e.c); }); break;
          case "die":
            if (e.late) { addTick(); }
            (function (why) { at(function () { V.dead = why; deathFx(why); }); })(e.why); break;
        }
      }
      addTick();
      V.anim = { segs: segs, fx: fx, t: 0, d: t + 0.0001, post: post, done: onDone, last: segs.length ? segs[segs.length - 1] : null };
      return t;
    };
    function finish() {
      const a = V.anim; V.anim = null;
      for (const f of a.fx) if (!f.done) { f.done = true; f.fn(); }
      const post = a.post;
      V.vs = R.clone(post); V.cacheKey = "";
      V.fig = poseAt(post.c, post.a, post.f); V.fig.pose = post.dead ? "dead" : post.won ? "win" : "idle";
      V.sawShow = null;
      if (a.done) a.done();
    }
    function step(dt) {
      const a = V.anim; if (!a) return;
      a.t += dt;
      for (const f of a.fx) if (!f.done && f.at <= a.t) { f.done = true; f.fn(); }
      if (a.t >= a.d) { finish(); return; }
      let s = null;
      for (const g of a.segs) if (a.t >= g.t0 && a.t < g.t0 + g.d) { s = g; break; }
      if (!s) return;
      const u = clamp((a.t - s.t0) / s.d, 0, 1), f = V.fig;
      /* the clock's tick after the move: the stickman stands where the move left it */
      if (s.kind === "tick") { V.sawShow = { from: s.saws[0], to: s.saws[1], u: ease(u) }; f.k = K_IDLE; return; }
      f.sc = 1; f.hs = false; f.seg = s; f.u = u;
      s.put(u, f);
    }

    /* ---------- effects ---------- */
    function paintCell(c) { V.vs.trail[V.L.bit[c] >> 5] |= 1 << (V.L.bit[c] & 31); V.paintT[c] = V.time; }
    /* white sparks of light thrown off as the stickman turns into light or back (drawn as short glowing streaks) */
    function sparks(x, y, n, sp) {
      if (RM) n = Math.ceil(n / 3);
      for (let i = 0; i < n; i++) {
        const an = Math.random() * TAU, v = (0.5 + Math.random()) * sp * V.cs * 2.6;
        V.parts.push({ x: x, y: y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, life: 0.22 + Math.random() * 0.22, t: 0, col: "#FFFFFF", sz: V.cs * 0.035, lt: true });
      }
    }
    function burst(x, y, col, n, sp, chunky) {
      for (let i = 0; i < n; i++) {
        const an = Math.random() * TAU, v = (0.4 + Math.random()) * sp * V.cs * 2.2;
        V.parts.push({ x: x, y: y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, life: 0.45 + Math.random() * 0.4, t: 0, col: col, sz: (chunky ? 0.09 : 0.05) * V.cs * (0.6 + Math.random()), sq: !!chunky });
      }
    }
    /* n sparks streaking into (x, y) from round it (the portal swallowing the stickman) */
    function sink(x, y, col, n) {
      for (let i = 0; i < n; i++) {
        const an = (i + Math.random() * 0.6) / n * TAU, r = V.cs * (0.42 + Math.random() * 0.3), sx = x + Math.cos(an) * r, sy = y + Math.sin(an) * r;
        V.parts.push({ x: sx, y: sy, x0: sx, y0: sy, tx: x, ty: y, vx: 0, vy: 0, life: 0.14 + Math.random() * 0.06, t: 0, col: col, sz: Math.max(1, V.cs * 0.035) });
      }
    }
    /* a little ink dust from a foot: (x, y) on screen, thrown along (dx, dy) */
    function puff(x, y, dx, dy, n) {
      if (RM) return;
      const D = ANIM.run.dust;
      for (let i = 0; i < n; i++) {
        const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.8, v = D[0] * V.cs * (0.5 + Math.random() * 0.8);
        V.parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: D[1] * (0.7 + Math.random() * 0.6), t: 0, col: COL.ink, sz: D[2] * V.cs * (0.6 + Math.random() * 0.7), al: 0.4 });
      }
    }
    function kick(k) { if (V.shakeOn) V.shake = Math.max(V.shake, k); }
    function deathFx(why) {
      const f = V.fig, col = why === "laser" ? COL.laser : why === "spike" ? COL.spike : why === "saw" ? COL.saw : why === "seen" ? COL.eye : COL.ink;
      /* the body's middle, not its feet, at the stickman's depth */
      const q = standAt(V, f.x, f.y, f.th), bx = q[0] + Math.cos(f.th) * V.cs * 0.3, by = q[1] + Math.sin(f.th) * V.cs * 0.3;
      burst(bx, by, col, 22, 1.3); burst(bx, by, COL.ink, 10, 0.8, true);
      V.flash = 1; kick(0.6); f.pose = "dead";
    }
    function winFx(c) {
      /* the lid starts to swing open (see drawChest), and the burst comes out of the middle of its top, at its depth */
      const G = chestGeo(c), p = lidPt(G, 0, G.x, G.ld / 2, G.tH);
      V.chestOpenT = V.time;
      burst(p[0], p[1], COL.chest, 30, 1.6); burst(p[0], p[1], "#FFFFFF", 18, 1.2);
      V.rings.push({ x: p[0], y: p[1], r: 0, col: COL.chest, life: 0.8, t: 0 });
    }
    V.bump = function (d) {
      /* a swipe that does nothing: a small lean (and step) towards it and a recoil, the head lagging (see poseIdle) */
      if (V.anim || !V.fig) return;
      const f = V.fig, ux = Math.cos(f.th), uy = Math.sin(f.th), hs = A.hx < 0 ? -1 : 1;
      A.bx = (DX[d] * -uy + DY[d] * ux) * hs; A.by = DX[d] * ux + DY[d] * uy; A.bd = d; A.bumpT = A.ac;
    };

    /* ---------- drawing ---------- */
    function rrPath(c, x, y, w, h, r) {
      if (w <= 0 || h <= 0) return;
      r = Math.min(r, w / 2, h / 2);
      c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    }
    function rr(c, x, y, w, h, r) { c.beginPath(); rrAdd(c, x, y, w, h, r); }
    /* adds a rounded rectangle (r: one radius, or [top left, top right, bottom right, bottom left]) to a context's path
       or a Path2D */
    function rrAdd(c, x, y, w, h, r) {
      r = Array.isArray(r) ? r : [r, r, r, r];
      c.moveTo(x + r[0], y);
      c.lineTo(x + w - r[1], y); r[1] ? c.arcTo(x + w, y, x + w, y + r[1], r[1]) : c.lineTo(x + w, y);
      c.lineTo(x + w, y + h - r[2]); r[2] ? c.arcTo(x + w, y + h, x + w - r[2], y + h, r[2]) : c.lineTo(x + w, y + h);
      c.lineTo(x + r[3], y + h); r[3] ? c.arcTo(x, y + h, x, y + h - r[3], r[3]) : c.lineTo(x, y + h);
      c.lineTo(x, y + r[0]); r[0] ? c.arcTo(x, y, x + r[0], y, r[0]) : c.lineTo(x, y);
      c.closePath();
    }
    /* the room (see MAZE): Practice Ground's gridded wall all round the maze, in a layer of its own that is rebuilt only
       when the canvas or the layout changes, and drawn unshaken (the block shakes, the room doesn't). Exactly the
       same above the maze and below it: a little darker beside the maze, lightening outwards over the same distance
       on both sides (as far as the farther canvas edge, so that edge is at the lightest and every point is the
       shade of the point as far away on the other side), with a restrained contact shadow and a seam's line along
       the maze's top and bottom edges. Its grid is the maze's at
       FAR_NEAR the size, as it is farther away, its axis on the maze's centre and its rows counted from the maze's top */
    function buildRoom() {
      const L = V.L, cs = V.cs, dpr = V.dpr, pw = cv.width, ph = cv.height;
      const k = pw + "|" + ph + "|" + cs + "|" + V.ox + "|" + V.oy + "|" + L.W + "|" + L.H;
      if (V.room && V.roomKey === k) return;
      const cv2 = V.room || document.createElement("canvas");
      cv2.width = pw; cv2.height = ph;
      const c = cv2.getContext("2d"), widths = lineWidths(cs * dpr / PG_CELL);
      const seam = Math.round(V.oy * dpr), base = Math.round((V.oy + L.H * cs) * dpr), step = cs * FAR_NEAR * dpr, ax = (V.ox + L.W * cs / 2) * dpr;
      const fade = Math.max(1, seam, ph - base);   /* the distance over which the room lightens, on both sides */
      c.fillStyle = vGrad(c, seam - fade, seam, MAZE.wall); c.fillRect(0, 0, pw, seam);
      c.fillStyle = MAZE.wall[1][1]; c.fillRect(0, seam, pw, base - seam);
      if (base < ph) { c.fillStyle = vGrad(c, base + fade, base, MAZE.wall); c.fillRect(0, base, pw, ph - base); }
      for (const kind of KINDS) {
        c.beginPath();
        for (let i = Math.ceil(-ax / step); ax + i * step < pw; i++) {
          if (kindOf(Math.abs(i), i === 0) !== kind) continue;
          const x = snap(ax + i * step, widths[kind]); c.moveTo(x, 0); c.lineTo(x, ph);
        }
        /* rows counted out from the maze on both sides, up from its top edge and down from its bottom edge, so a
           major line falls as far below the maze as above it whatever the maze's height; and beside it, counted from
           the nearer of the two (the edges themselves are the seams, drawn below) */
        if (kind !== AXIS) {
          for (let j = 1; seam - j * step > 0 || base + j * step < ph; j++) {
            if (kindOf(j) !== kind) continue;
            for (const yy of [seam - j * step, base + j * step]) if (yy > 0 && yy < ph) { const y = snap(yy, widths[kind]); c.moveTo(0, y); c.lineTo(pw, y); }
          }
          for (let j = 1; seam + j * step < base - step / 2; j++) {
            if (kindOf(Math.min(j, Math.round((base - seam) / step) - j)) !== kind) continue;
            const y = snap(seam + j * step, widths[kind]); c.moveTo(0, y); c.lineTo(pw, y);
          }
        }
        strokeKind(c, kind, widths);
      }
      const x0 = Math.round(V.ox * dpr), x1 = Math.round((V.ox + L.W * cs) * dpr), w = widths[MAJOR];
      c.fillStyle = vGrad(c, seam - step, seam, MAZE.occlusion); c.fillRect(x0, seam - step, x1 - x0, step);
      c.fillStyle = vGrad(c, base + step, base, MAZE.occlusion); c.fillRect(x0, base, x1 - x0, step);
      c.fillStyle = MAZE.seam; c.fillRect(x0, seam - w, x1 - x0, w); c.fillRect(x0, base, x1 - x0, w);
      V.room = cv2; V.roomKey = k;
    }
    /* a scratch canvas at least w x h device px, cleared (for the half-resolution soft shadows) */
    function soft(w, h) {
      const t = V.soft || (V.soft = document.createElement("canvas"));
      w = Math.ceil(w); h = Math.ceil(h);
      if (t.width < w || t.height < h) { t.width = Math.max(t.width, w); t.height = Math.max(t.height, h); }
      const tc = t.getContext("2d"); tc.setTransform(1, 0, 0, 1, 0, 0); tc.clearRect(0, 0, t.width, t.height);
      return tc;
    }
    /* the floor's outline at the walls' tops, in css px from the maze's top-left corner, added to p (a Path2D, or
       anything with its moveTo / lineTo / arcTo / arc / closePath): every open cell, its corners rounded where two
       walls meet it, and a fillet rounding each wall corner that juts into open floor (three open cells round it).
       It is the floor's footprint every clip uses (V.floorPath, see clipFloor and clipDeep), made from the map as it
       stands, so any maze, a new or changed one included, gets the same clipping (tools/test-render.js checks it) */
    function floorOutline(p) {
      const L = V.L, cs = V.cs, W = L.W, H = L.H, rad = cs * 0.2;
      const op = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H && !R.solid(L, V.vs, y * W + x); };
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (!op(x, y)) continue;
        const u = !op(x, y - 1), r = !op(x + 1, y), d = !op(x, y + 1), l = !op(x - 1, y);
        rrAdd(p, x * cs, y * cs, cs, cs, [u && l ? rad : 0, u && r ? rad : 0, d && r ? rad : 0, d && l ? rad : 0]);
      }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (op(x, y)) continue;
        for (const q of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          if (op(x + q[0], y) && op(x, y + q[1]) && op(x + q[0], y + q[1])) {
            const px = x * cs + (q[0] > 0 ? cs : 0), py = y * cs + (q[1] > 0 ? cs : 0), r2 = rad * 0.9;
            p.moveTo(px, py); p.lineTo(px - q[0] * r2, py);
            p.arc(px - q[0] * r2, py - q[1] * r2, r2, q[1] > 0 ? Math.PI / 2 : -Math.PI / 2, q[0] > 0 ? 0 : Math.PI, (q[0] > 0) === (q[1] > 0));
            p.closePath();
          }
        }
      }
    }
    /* the static layer, the block (see MAZE): the maze (tall wall blocks and the floor below them, with the grid, the
       soft shadows and the bevels) and the parts of obstacles that only change with the grid. It is laid on whole
       device pixels: its corner is the device pixel at or before the maze's, less a margin, and all in it is drawn
       offset by the remainder (fx, fy), so cells land exactly on their rectangles and lines stay crisp at any dpr */
    function buildCache() {
      const L = V.L, vs = V.vs, cs = V.cs, W = L.W, H = L.H, dpr = V.dpr;
      const k = cs + "|" + vs.crumb + "|" + vs.key + "|" + vs.sw + "|" + V.ox + "|" + V.oy + "|" + dpr;
      if (V.cache && V.cacheKey === k) return;
      const M = 2, bx = Math.floor(V.ox * dpr) - M, by = Math.floor(V.oy * dpr) - M, fx = V.ox * dpr - bx, fy = V.oy * dpr - by;
      const D = cs * dpr, mw = W * D, mh = H * D;   /* a cell and the maze, device px */
      const bottom = Math.ceil(fy + mh) + M;
      const cv2 = V.cache || document.createElement("canvas"), cw = Math.ceil(fx + mw) + M;
      /* a canvas is only resized when it has to be (resizing reallocates it); otherwise cleared, its state reset */
      if (cv2.width !== cw || cv2.height !== bottom) { cv2.width = cw; cv2.height = bottom; }
      V.cacheX = bx / dpr; V.cacheY = by / dpr;
      const c = cv2.getContext("2d");
      const css = function () { c.setTransform(dpr, 0, 0, dpr, fx, fy); };   /* css px from the maze's top-left corner */
      const dev = function () { c.setTransform(1, 0, 0, 1, 0, 0); };         /* device px */
      dev(); c.clearRect(0, 0, cv2.width, cv2.height);
      c.globalAlpha = 1; c.lineCap = "butt"; c.lineJoin = "miter"; c.setLineDash([]);
      const op = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H && !R.solid(L, vs, y * W + x); };
      const widths = lineWidths(D / PG_CELL), w = widths[MAJOR], R0 = cs * 0.28;
      /* the grid's majors: a GRID-cell panel centred on the maze's centre column (with an even width, on its centre
         line), like the stage's axis, and rows counted from the block's front (bottom) edge, as the stage counts its
         top's rows */
      const anchor = W % 2 ? (W - GRID) / 2 : W / 2;
      const colKind = function (e) { return ((e - anchor) % GRID + GRID) % GRID === 0 ? MAJOR : MINOR; };
      const rowKind = function (j) { return (H - j) % GRID === 0 ? MAJOR : MINOR; };

      /* the maze's top, in css px. outer: the slab, its outside corners rounded. floor: every open cell, its corners
         rounded where two walls meet it, and a fillet rounding each wall corner that juts into open floor (three open
         cells round it). walls: the slab less the floor; around: everything but the floor (both even-odd) */
      const outer = new Path2D(), floor = new Path2D(), rad = cs * 0.2;
      rrAdd(outer, 0, 0, W * cs, H * cs, R0);
      floorOutline(floor);
      V.floorPath = floor;
      const walls = new Path2D(outer), around = new Path2D();
      walls.addPath(floor); around.rect(-2 * cs, -2 * cs, (W + 4) * cs, (H + 4) * cs); around.addPath(floor);
      /* the tall walls. The wall cells' tops are the grid itself (where the stickman, the trail and the obstacles are)
         and the floor lies a wall's height below them. Seen, like the whole block, from a little above and in front,
         anything that much lower draws pulled towards the vanishing point VP, far below the maze's centre, by the factor
         S: the floor is the floor's shape scaled by S about VP, and each wall face that turns towards VP (the walls'
         front faces, and the side faces of walls left or right of the centre) runs from its top's edge down to the
         floor. All of it is seen only through the floor's own footprint (the clip), so every cell keeps its rectangle;
         the walls are as tall as WALL_H cells on the middle row, a little taller further up, shorter further down */
      const VPX = V.vpx - V.ox, VPY = V.vpy - V.oy, S = V.deep;
      const TX = VPX * (1 - S), TY = VPY * (1 - S);   /* the floor's offset (css px) at scale S */
      const BIG = cv2.width + cv2.height + 64;
      /* depth from the one light at the top left. Each cast is the shadow of a shape (at scale s, offset tx, ty) filled
         off the canvas, so only its shadow lands, offset and blurred, inside the clip: one shape and one blur, so where
         two edges meet at a corner they blend rather than doubling up. A blurred one is cast at a lower resolution h
         in a scratch canvas and drawn back up: the blur hides the scaling, and it costs h * h as much */
      const cast = function (shape, rule, dx, dy, blur, col, s, tx, ty, h) {
        h = blur ? h : 1;
        const t = blur ? soft(cv2.width * h, cv2.height * h) : c, tw = Math.ceil(cv2.width * h), th = Math.ceil(cv2.height * h);
        t.save();
        t.shadowColor = col; t.shadowBlur = blur * h; t.shadowOffsetX = (dx + BIG) * h; t.shadowOffsetY = dy * h;
        t.setTransform(dpr * s * h, 0, 0, dpr * s * h, (fx + dpr * tx - BIG) * h, (fy + dpr * ty) * h); t.fillStyle = "#000"; t.fill(shape, rule);
        t.restore();
        if (blur) { c.save(); dev(); c.drawImage(t.canvas, 0, 0, tw, th, 0, 0, tw / h, th / h); c.restore(); }
      };
      /* the wall tops: one gradient from the back (top) to the front */
      css(); c.fillStyle = vGrad(c, 0, H * cs, MAZE.block); c.fill(outer);
      c.save(); c.clip(floor);
      /* the floor, deep down: the block-top material and its grid (on whole device pixels), and the walls' short soft
         shadow at their feet, towards the bottom right, away from the light */
      c.setTransform(dpr * S, 0, 0, dpr * S, fx + dpr * TX, fy + dpr * TY);
      c.fillStyle = vGrad(c, 0, H * cs, MAZE.floor); c.fillRect(-cs, -cs, (W + 2) * cs, (H + 2) * cs);
      dev();
      const gx = function (x) { return fx + dpr * (TX + x * S); }, gy = function (y) { return fy + dpr * (TY + y * S); };
      for (const kind of [MINOR, MAJOR]) {
        c.beginPath();
        for (let e = 1; e < W; e++) if (colKind(e) === kind) { const x = snap(gx(e * cs), widths[kind]); c.moveTo(x, gy(0)); c.lineTo(x, gy(H * cs)); }
        for (let j = 1; j < H; j++) if (rowKind(j) === kind) { const y = snap(gy(j * cs), widths[kind]); c.moveTo(gx(0), y); c.lineTo(gx(W * cs), y); }
        strokeKind(c, kind, widths);
      }
      cast(around, "evenodd", D * 0.06, D * 0.06, D * 0.16, MAZE.shade, S, TX, TY, 0.25);
      /* the walls' faces: the floor's outline cut into short straight pieces (the rounded corners and fillets as a few
         each), each the top edge of one face, with its normal pointing out of the wall. A face shows if VP is on the
         floor's side of it, shaded by which way it faces (MAZE.front, .lit, .shaded) and darker at its foot */
      /* each piece also says which wall cell its face belongs to (8: its index, -1 off the grid) and the floor cell it
         faces (9), so a special block's faces (see "the obstacles") are drawn in its own material */
      const r2 = rad * 0.9, P = [], idx = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H ? y * W + x : -1; };
      const arc = function (ox, oy, r, a0, a1, sg, wallOf, fl) {
        while (a1 - a0 > Math.PI) a1 -= TAU; while (a0 - a1 > Math.PI) a1 += TAU;
        for (let i = 0; i < 3; i++) {
          const t0 = a0 + (a1 - a0) * i / 3, t1 = a0 + (a1 - a0) * (i + 1) / 3, tm = (t0 + t1) / 2, nx = sg * Math.cos(tm), ny = sg * Math.sin(tm);
          P.push([ox + r * Math.cos(t0), oy + r * Math.sin(t0), ox + r * Math.cos(t1), oy + r * Math.sin(t1), nx, ny, 0, 0, wallOf(nx, ny), fl]);
        }
      };
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (op(x, y)) {
          for (let d = 0; d < 4; d++) {
            if (op(x + DX[d], y + DY[d])) continue;
            /* the side facing d runs from corner a to corner b; at each end, trimmed where the outline rounds a corner */
            const da = (d + 3) % 4, db = (d + 1) % 4, ux = DX[db], uy = DY[db];
            const ax = (x + 0.5 + (DX[d] + DX[da]) / 2) * cs, ay = (y + 0.5 + (DY[d] + DY[da]) / 2) * cs;
            const trim = function (e) { return !op(x + DX[e], y + DY[e]) ? rad : op(x + DX[d] + DX[e], y + DY[d] + DY[e]) ? r2 : 0; };
            const ta = trim(da), tb = trim(db);
            P.push([ax + ux * ta, ay + uy * ta, ax + ux * (cs - tb), ay + uy * (cs - tb), -DX[d], -DY[d], ta ? 0 : 1, tb ? 0 : 1, idx(x + DX[d], y + DY[d]), y * W + x]);
          }
          /* the floor's rounded corners, where walls meet it on two sides (each piece belongs to the wall it mostly faces) */
          for (const q of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            if (op(x + q[0], y) || op(x, y + q[1])) continue;
            const px = x * cs + (q[0] > 0 ? cs : 0), py = y * cs + (q[1] > 0 ? cs : 0);
            arc(px - q[0] * rad, py - q[1] * rad, rad, q[0] > 0 ? 0 : Math.PI, q[1] > 0 ? Math.PI / 2 : -Math.PI / 2, -1,
              function (nx, ny) { return Math.abs(nx) > Math.abs(ny) ? idx(x + q[0], y) : idx(x, y + q[1]); }, y * W + x);
          }
        } else {
          /* the fillets rounding a wall's corner that juts into open floor */
          for (const q of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            if (!(op(x + q[0], y) && op(x, y + q[1]) && op(x + q[0], y + q[1]))) continue;
            const px = x * cs + (q[0] > 0 ? cs : 0), py = y * cs + (q[1] > 0 ? cs : 0);
            arc(px - q[0] * r2, py - q[1] * r2, r2, q[0] > 0 ? 0 : Math.PI, q[1] > 0 ? Math.PI / 2 : -Math.PI / 2, 1,
              function () { return y * W + x; }, idx(x + q[0], y + q[1]));
          }
        }
      }
      for (const p of P) p[10] = matOf(p[8]);
      const shows = function (p) { return (VPX - (p[0] + p[2]) / 2) * p[4] + (VPY - (p[1] + p[3]) / 2) * p[5] > 1e-6; };
      /* the grid on the faces: a line down a face at every cell edge, from the top's grid down to the floor's (none
         down a special block's own faces, which have their own surface) */
      const lines = [[], []], seen = {};
      for (const p of P) for (let k = 0; k < 2; k++) {
        if (!p[6 + k] || !shows(p) || p[10]) continue;
        const ex = p[k * 2], ey = p[k * 2 + 1], key = ex + "," + ey + "," + p[4] + "," + p[5];
        if (seen[key]) continue; seen[key] = 1;
        lines[p[5] ? colKind(Math.round(ex / cs)) : rowKind(Math.round(ey / cs))].push(ex, ey);
      }
      /* straight pieces that continue one another (the same face, cell after cell, in the same material) are joined
         into one face */
      const at = {}, runs = [];
      for (const p of P) if (p[6] && shows(p)) at[p[0] + "," + p[1] + "," + p[4] + "," + p[5] + "," + p[10]] = p;
      for (const p of P) {
        if (!shows(p) || p.used) continue;
        if (p[6] && P.some(function (q) { return q !== p && q[7] && q[2] === p[0] && q[3] === p[1] && q[4] === p[4] && q[5] === p[5] && q[10] === p[10] && shows(q); })) continue;
        const r = p.slice(0, 6);
        r[6] = p[10];
        let q = p; p.used = true;
        while (q[7] && (q = at[q[2] + "," + q[3] + "," + p[4] + "," + p[5] + "," + p[10]]) && !q.used) { q.used = true; r[2] = q[2]; r[3] = q[3]; }
        runs.push(r);
      }
      css();
      const e = 0.6 / dpr;   /* each face reaches a hair past its ends, so neighbouring faces leave no seam */
      for (const p of runs) {
        const nx = p[4], ny = p[5], len = Math.hypot(p[2] - p[0], p[3] - p[1]) || 1, ux = (p[2] - p[0]) / len * e, uy = (p[3] - p[1]) / len * e;
        const x0 = p[0] - ux, y0 = p[1] - uy, x1 = p[2] + ux, y1 = p[3] + uy;
        const b0x = TX + x0 * S, b0y = TY + y0 * S, b1x = TX + x1 * S, b1y = TY + y1 * S;
        /* its tones: a mix of the front, lit (facing left) and shaded (facing right) faces' by its normal, in the
           walls' material or a special block's own (LOOK) */
        const M = LOOK[p[6]] || MAZE;
        const wf = Math.max(0, ny), wl = Math.max(0, -nx), ws = Math.max(0, nx), wt = wf + wl + ws || 1;
        const g = c.createLinearGradient((x0 + x1) / 2, (y0 + y1) / 2, (b0x + b1x) / 2, (b0y + b1y) / 2);
        for (let k = 0; k < 2; k++) {
          const m = [0, 1, 2].map(function (i) { return Math.round((M.front[k][i] * wf + M.lit[k][i] * wl + M.shaded[k][i] * ws) / wt); });
          g.addColorStop(k, "rgb(" + m.join(",") + ")");
        }
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(b1x, b1y); c.lineTo(b0x, b0y); c.closePath();
        c.fillStyle = g; c.fill();
      }
      dev();
      for (const kind of [MINOR, MAJOR]) {
        const a = lines[kind]; c.beginPath();
        for (let i = 0; i < a.length; i += 2) { c.moveTo(fx + dpr * a[i], fy + dpr * a[i + 1]); c.lineTo(gx(a[i]), gy(a[i + 1])); }
        strokeKind(c, kind, widths);
      }
      /* the obstacles' static art down among the walls: the special blocks' faces, the spikes, and what lies on the
         floor below the stickman's depth (see "the obstacles"). In css px from the canvas's own corner (so proj works) */
      c.setTransform(dpr, 0, 0, dpr, fx - V.ox * dpr, fy - V.oy * dpr);
      staticDeep(c, P, shows, op);
      c.restore();
      /* the grid on the wall tops, on whole device pixels: a minor line on every cell edge, a major every GRID cells */
      c.save(); css(); c.clip(walls, "evenodd"); dev();
      for (const kind of [MINOR, MAJOR]) {
        c.beginPath();
        for (let e = 1; e < W; e++) if (colKind(e) === kind) { const x = snap(fx + e * D, widths[kind]); c.moveTo(x, fy); c.lineTo(x, fy + mh); }
        for (let j = 1; j < H; j++) if (rowKind(j) === kind) { const y = snap(fy + j * D, widths[kind]); c.moveTo(fx, y); c.lineTo(fx + mw, y); }
        strokeKind(c, kind, widths);
      }
      /* the special blocks' tops, in their own materials, over the grid and under the bevels */
      c.setTransform(dpr, 0, 0, dpr, fx - V.ox * dpr, fy - V.oy * dpr);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, m = matOf(i); if (m) blockTop(c, m, i, op); }
      dev();
      /* the tops' edges round the floor: a soft lit bevel where the edge faces up or left, and the stage's crisp lit
         edge where a top meets the face below it (down or right). Edges between two wall cells get none, so connected
         walls read as one mass */
      const B = D * 0.07, p1 = Math.max(1, Math.round(dpr));
      cast(floor, "nonzero", B, B, B * 0.8, MAZE.bevel, 1, 0, 0, 0.5);
      cast(floor, "nonzero", -p1, -p1, 0, MAZE.edge, 1, 0, 0);
      c.restore();
      /* the block's outside edges, lit, like the stage's front edge and ledges */
      c.save(); css(); c.clip(outer); c.lineWidth = 2 * w / dpr; c.strokeStyle = MAZE.edge; c.stroke(outer); c.restore();
      /* what stands on the tops: the magnets' horseshoes, goo splashed over the edges round it */
      c.setTransform(dpr, 0, 0, dpr, fx - V.ox * dpr, fy - V.oy * dpr);
      staticTops(c, walls, op);
      /* the second static layer, drawn over the trail's paint (see staticUp): a canvas the same size and on the same
         whole device pixels, seen through the floor's footprint */
      const cu = V.cacheUp || document.createElement("canvas");
      if (cu.width !== cv2.width || cu.height !== cv2.height) { cu.width = cv2.width; cu.height = cv2.height; }
      const u = cu.getContext("2d");
      u.setTransform(1, 0, 0, 1, 0, 0); u.clearRect(0, 0, cu.width, cu.height);
      u.save(); u.setTransform(dpr, 0, 0, dpr, fx, fy); u.clip(floor);
      u.setTransform(dpr, 0, 0, dpr, fx - V.ox * dpr, fy - V.oy * dpr); staticUp(u); u.restore();
      V.cache = cv2; V.cacheUp = cu; V.cacheKey = k;
    }
    /* ---------- the obstacles ----------
       Every obstacle lives in the walls' world, drawn with the chest's craft (the shared helpers above): every point
       goes through proj, so each leans with the walls round it (differently on the maze's left than on its right);
       faces are toned by their normal, lit from the top left, with lit bevels on top and left edges and dark seams on
       bottom and right ones; shadows fall on the floor to the bottom right; and anything down among the walls is seen
       only through the floor's footprint, so the walls' tops in front hide its foot. Two kinds:
         - solid obstacles (spike block, warded wall, sentry, one-way wall, magnet, an intact crumbling block, a closed
           gate, a switch block while it is solid) are special wall blocks: buildCache draws their tops (blockTop) and
           their faces (in their own material, LOOK, with the walls' rule that a face shows only if it turns towards
           the vanishing point, and faceDeco on each) and what juts out of them (the spikes);
         - floor obstacles stand on the floor of their cell, or hover over it with a shadow under them. The floor is
           pushed well down behind the wall in front of it (up to most of a cell in a corridor), so whatever must be
           read stands proud of it, like the chest, or hovers about the stickman's depth (STAND).
       What goes under the trail and what over it, back to front. The trail is paint on the floor, so only what lies
       flat on the floor goes under it:
         1. the static layer (buildCache, V.cache): the walls and the blocks, and under the paint the null field's
            plate and a collapsed block's dust;
         2. the trail, on the floor;
         3. the static layer over it (V.cacheUp, staticUp): what is cut into the floor or stands on it: the saw's
            track, an open gate's slots, an open switch block's frame, goo, the switch's plinth, the portals' rims,
            the null field's sheet, rubble, the spikes, and their shadows;
         4. their live parts (drawUnder): the portals' vortices, the switch's button, goo's shine and bubbles, the null
            field's shimmer, the magnets' field;
         5. the sentries' sight, so a painted cell in sight still reads as in sight;
         6. what stands at or above the stickman's depth (drawOver): laser emitters and beams, the key, the shards, the
            saw, the chest, and on the blocks' tops the sentries' eyes, the wards' glow and the one-way walls' arrows.
       Then the stickman and the effects already drawn over it. Static art is drawn once: into buildCache, or into a
       small canvas per cell (cached), so a frame only draws what moves. */
    /* the special block a wall cell is (its kind, a key of LOOK), or 0: a plain wall, off the grid, or open now */
    function matOf(i) { if (i < 0) return 0; const k = V.L.kind[i]; return LOOK[k] && R.solid(V.L, V.vs, i) ? k : 0; }
    const DK = function () { return WALL_H * V.cs; };   /* css px per unit of depth (a wall's height, as on the middle row) */
    /* a point of a face q (see drawFace) a across it and v down it */
    function fpt(q, a, v) {
      const tx = q[0][0] + (q[1][0] - q[0][0]) * a, ty = q[0][1] + (q[1][1] - q[0][1]) * a, bx = q[3][0] + (q[2][0] - q[3][0]) * a, by = q[3][1] + (q[2][1] - q[3][1]) * a;
      return [tx + (bx - tx) * v, ty + (by - ty) * v];
    }
    function seg(c, a, b) { c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
    function pathOf(c, pts, close) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let j = 1; j < pts.length; j++) c.lineTo(pts[j][0], pts[j][1]); if (close) c.closePath(); }
    /* a groove cut along points: a lit lip below and right of a dark cut, so it reads as cut in, lit from the top left */
    function groove(c, pts, w, dark, lit) {
      const o = Math.max(0.5, w * 0.55);
      c.save(); c.translate(o, o); c.strokeStyle = lit; c.lineWidth = w * 0.8; pathOf(c, pts); c.stroke(); c.restore();
      c.strokeStyle = dark; c.lineWidth = w; pathOf(c, pts); c.stroke();
    }
    /* a bolt head: its shade to the bottom right and a lit dome */
    function bolt(c, x, y, r, M) {
      c.fillStyle = M.boltShade || M.seam; c.beginPath(); c.arc(x + r * 0.3, y + r * 0.3, r, 0, TAU); c.fill();
      c.fillStyle = M.bolt || M.edge; c.beginPath(); c.arc(x - r * 0.1, y - r * 0.1, r * 0.72, 0, TAU); c.fill();
    }
    /* edges (lit top left, dark bottom right) inside any polygon */
    function polyEdges(c, pts, e, lit, dark) {
      c.save(); pathOf(c, pts, true); c.clip();
      for (const s of [1, -1]) {
        c.beginPath(); c.rect(pts[0][0] - 1e4, pts[0][1] - 1e4, 2e4, 2e4);
        c.moveTo(pts[0][0] + s * e, pts[0][1] + s * e); for (let j = 1; j < pts.length; j++) c.lineTo(pts[j][0] + s * e, pts[j][1] + s * e); c.closePath();
        c.fillStyle = s > 0 ? lit : dark; c.fill("evenodd");
      }
      c.restore();
    }
    /* a small seeded random (the same art for the same cell every time) */
    function seeded(s) { let a = (s * 2654435761) >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let x = Math.imul(a ^ (a >>> 15), a | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
    /* a soft glow (a radial gradient drawn once per view and colour, then scaled), added to what is under it */
    function glow(c, x, y, r, rgb, a) {
      const id = "glow" + rgb;
      let g = V.sprites[id];
      if (!g) {
        g = V.sprites[id] = document.createElement("canvas"); g.width = g.height = 96;
        const x2 = g.getContext("2d"), q = x2.createRadialGradient(48, 48, 0, 48, 48, 48);
        q.addColorStop(0, "rgba(" + rgb + ",1)"); q.addColorStop(0.35, "rgba(" + rgb + ",.45)"); q.addColorStop(1, "rgba(" + rgb + ",0)");
        x2.fillStyle = q; x2.fillRect(0, 0, 96, 96);
      }
      if (a <= 0.004) return;
      c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = Math.min(1, a); c.drawImage(g, x - r, y - r, r * 2, r * 2); c.restore();
    }
    /* a triangle's outward normal (x, y on the grid, z up) and its middle, from points [x, y, depth] round a centre */
    function facetN(p, ctr) {
      const k = DK(), h = function (q) { return [q[0], q[1], -q[2] * k]; }, a = h(p[0]), b = h(p[1]), d = h(p[2]), o = h(ctr);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const m = [(a[0] + b[0] + d[0]) / 3, (a[1] + b[1] + d[1]) / 3, (a[2] + b[2] + d[2]) / 3];
      if (n[0] * (m[0] - o[0]) + n[1] * (m[1] - o[1]) + n[2] * (m[2] - o[2]) < 0) n = [-n[0], -n[1], -n[2]];
      return { n: n, x: m[0], y: m[1], z: -m[2] / k };
    }
    const opn = function (i) { return i >= 0 && !R.solid(V.L, V.vs, i); };
    /* a gate's bars run across its passage: along y if the way through it runs left-right, else along x */
    function gateAlongY(i) { const n = V.L.nb; return (opn(n[i * 4 + 1]) || opn(n[i * 4 + 3])) && !(opn(n[i * 4]) || opn(n[i * 4 + 2])); }
    /* a one-way wall's chevron j (0..2), pointing d, in a cell centred on (x, y), added to the path */
    function chevron(c, x, y, d, cs, j) {
      const o = (j - 1) * 0.21 * cs + 0.07 * cs, px = -DY[d], py = DX[d], tx = x + DX[d] * o, ty = y + DY[d] * o, bk = 0.12 * cs, sd = 0.19 * cs;
      c.moveTo(tx - DX[d] * bk + px * sd, ty - DY[d] * bk + py * sd); c.lineTo(tx, ty); c.lineTo(tx - DX[d] * bk - px * sd, ty - DY[d] * bk - py * sd);
    }

    /* ---- the special blocks' faces (buildCache, clipped to the face q; nx, ny its normal, out of the block) ---- */
    function faceDeco(c, m, wi, q, nx, ny) {
      const cs = V.cs, lw = Math.max(0.7, cs * 0.022), fine = cs >= 22;
      c.lineCap = "butt"; c.lineJoin = "miter";
      if (m === T.SPIKE) {
        /* riveted steel: a hazard stripe under its top edge, a plate seam across, a rivet in each corner */
        const M = SPIKE_LOOK, s = subFace(q, 0, 1, 0, 0.13);
        c.save(); poly(c, s); c.clip(); c.fillStyle = M.stripeDark; c.fill();
        c.strokeStyle = M.stripe; c.lineWidth = cs * 0.05; c.beginPath();
        for (let a = -0.3; a < 1.2; a += 0.17) seg(c, fpt(q, a, -0.05), fpt(q, a + 0.12, 0.2));
        c.stroke(); c.restore();
        groove(c, [fpt(q, 0, 0.56), fpt(q, 1, 0.56)], lw, M.seam, M.edge);
        if (fine) for (const p of [[0.12, 0.34], [0.88, 0.34], [0.12, 0.8], [0.88, 0.8]]) { const b = fpt(q, p[0], p[1]); bolt(c, b[0], b[1], cs * 0.026, M); }
      } else if (m === T.WARD) {
        /* carved stone: a border cut round the face, and a rune cut in its middle, faintly alight */
        const M = WARD_LOOK, rune = [[[0.5, 0.3], [0.5, 0.76]], [[0.5, 0.44], [0.37, 0.31]], [[0.5, 0.44], [0.63, 0.31]], [[0.5, 0.62], [0.38, 0.75]]];
        groove(c, [fpt(q, 0.1, 0.14), fpt(q, 0.9, 0.14), fpt(q, 0.9, 0.88), fpt(q, 0.1, 0.88), fpt(q, 0.1, 0.14)], lw, M.groove, M.grooveLit);
        c.lineCap = "round";
        for (const s of rune) groove(c, [fpt(q, s[0][0], s[0][1]), fpt(q, s[1][0], s[1][1])], lw * 1.3, M.groove, M.grooveLit);
        c.strokeStyle = "rgba(" + M.rune + ",.6)"; c.lineWidth = lw * 0.6; c.beginPath();
        for (const s of rune) seg(c, fpt(q, s[0][0], s[0][1]), fpt(q, s[1][0], s[1][1]));
        c.stroke(); c.lineCap = "butt";
      } else if (m === T.EYE) {
        /* armour plates, and the sentry's watch light: a slit of blue under the top edge */
        const M = EYE_LOOK;
        for (const v of [0.42, 0.74]) groove(c, [fpt(q, 0, v), fpt(q, 1, v)], lw, M.seam, M.edge);
        c.lineCap = "round";
        c.strokeStyle = "rgba(" + M.scan + ",.95)"; c.lineWidth = Math.max(1.2, cs * 0.034); c.beginPath(); seg(c, fpt(q, 0.28, 0.21), fpt(q, 0.72, 0.21)); c.stroke();
        c.strokeStyle = "rgba(225,246,255,.95)"; c.lineWidth = Math.max(0.6, cs * 0.012); c.stroke(); c.lineCap = "butt";
        if (fine) for (const p of [[0.08, 0.42], [0.92, 0.42], [0.08, 0.74], [0.92, 0.74]]) { const b = fpt(q, p[0], p[1]); bolt(c, b[0], b[1], cs * 0.02, M); }
      } else if (m === T.OW) {
        const M = OW_LOOK, d = V.L.aux[wi];
        if (DX[d] === nx && DY[d] === ny) {
          /* the face its arrows point out of: an open membrane of light, the chevrons carrying on over the edge and
             down it, out of the block */
          const s = subFace(q, 0.12, 0.88, 0.07, 0.93), t = fpt(q, 0.5, 0.07), f = fpt(q, 0.5, 0.93);
          c.fillStyle = lGrad(c, t[0], t[1], f[0], f[1], [[0, "rgba(" + M.glow + ",.75)"], [1, "rgba(" + M.glow + ",.2)"]]); poly(c, s); c.fill();
          c.strokeStyle = M.trim; c.lineWidth = lw * 1.2; poly(c, s); c.stroke();
          c.strokeStyle = "rgba(226,255,255,.95)"; c.lineWidth = Math.max(1, cs * 0.04); c.lineJoin = "round"; c.lineCap = "round";
          for (const v of [0.32, 0.66]) { c.beginPath(); const a = fpt(q, 0.3, v - 0.17), b = fpt(q, 0.5, v), e = fpt(q, 0.7, v - 0.17); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(e[0], e[1]); c.stroke(); }
        } else {
          /* any other face is solid, only trimmed (the face the arrows come from is a wall like any other: it is
             phased through, not opened) */
          c.strokeStyle = "rgba(" + M.glow + ",.8)"; c.lineWidth = lw; poly(c, subFace(q, 0.1, 0.9, 0.12, 0.9)); c.stroke();
        }
      } else if (m === T.MAGNET) {
        /* blue steel, ribbed */
        const M = MAGNET_LOOK;
        for (const v of [0.3, 0.52, 0.74]) groove(c, [fpt(q, 0.06, v), fpt(q, 0.94, v)], lw, M.rib, M.ribLit);
      } else if (m === T.CRUMBLE) {
        /* a crack down the face, a branch off it, one side sunk a little */
        const M = CRUMBLE_LOOK, r = seeded(wi * 7 + (nx + 2) * 3 + ny + 2), a0 = 0.3 + r() * 0.4;
        const pts = [[a0, 0], [a0 + (r() - 0.5) * 0.3, 0.36], [a0 + (r() - 0.5) * 0.4, 0.7], [a0 + (r() - 0.5) * 0.3, 1]];
        c.fillStyle = "rgba(30,44,6,.13)"; pathOf(c, pts.map(function (p) { return fpt(q, p[0], p[1]); }).concat([fpt(q, 1.1, 1), fpt(q, 1.1, 0)]), true); c.fill();
        const br = [pts[1], [pts[1][0] + (r() < 0.5 ? -0.32 : 0.32), 0.56 + r() * 0.22]];
        groove(c, pts.map(function (p) { return fpt(q, p[0], p[1]); }), lw * 1.3, M.crack, M.crackLit);
        groove(c, br.map(function (p) { return fpt(q, p[0], p[1]); }), lw, M.crack, M.crackLit);
      } else if (m === T.GATE) {
        /* a cage: the dark inside it, heavy round gold bars rising from the floor in front of that, two crossbars and
           a padlock plate */
        const M = GATE_LOOK, t = fpt(q, 0.5, 0), f = fpt(q, 0.5, 1);
        c.fillStyle = lGrad(c, t[0], t[1], f[0], f[1], M.well); poly(c, subFace(q, 0.04, 0.96, 0.05, 1.02)); c.fill();
        for (const a of [0.18, 0.39, 0.61, 0.82]) {
          const s = subFace(q, a - 0.058, a + 0.058, 0, 1.02);
          c.fillStyle = lGrad(c, s[0][0], s[0][1], s[1][0], s[1][1], [[0, "#FFE48E"], [0.35, COL.key], [1, "#8E6200"]]); poly(c, s); c.fill();
        }
        for (const v of [[0.1, 0.2], [0.8, 0.9]]) {
          const s = subFace(q, 0.03, 0.97, v[0], v[1]); drawFace(c, s, CHEST.goldFace, nx, ny);
          c.strokeStyle = CHEST.goldEdge; c.lineWidth = lw * 0.8; c.beginPath(); seg(c, s[0], s[1]); c.stroke();
          c.strokeStyle = CHEST.goldSeam; c.beginPath(); seg(c, s[3], s[2]); c.stroke();
        }
        const pl = subFace(q, 0.37, 0.63, 0.36, 0.68); drawFace(c, pl, CHEST.goldFace, nx, ny);
        c.strokeStyle = CHEST.goldSeam; c.lineWidth = lw * 0.8; poly(c, pl); c.stroke();
        c.fillStyle = CHEST.keyhole; poly(c, subFace(q, 0.47, 0.53, 0.45, 0.6)); c.fill();
      } else if (m === T.RED || m === T.BLUE) {
        /* glassy energy: a core of light inside, a bright rim, a sheen across */
        const M = LOOK[m], s = subFace(q, 0.16, 0.84, 0.14, 0.86), t = fpt(q, 0.5, 0.14), f = fpt(q, 0.5, 0.86);
        c.fillStyle = lGrad(c, t[0], t[1], f[0], f[1], [[0, "rgba(" + M.core + ",.7)"], [1, "rgba(" + M.core + ",.1)"]]); poly(c, s); c.fill();
        c.strokeStyle = M.rim; c.lineWidth = lw * 1.2; c.beginPath(); seg(c, q[0], q[1]); c.stroke();
        c.strokeStyle = "rgba(" + M.core + ",.6)"; c.lineWidth = lw * 0.8; c.beginPath(); seg(c, q[0], q[3]); seg(c, q[1], q[2]); c.stroke();
        c.strokeStyle = "rgba(255,255,255,.32)"; c.lineWidth = cs * 0.05; c.beginPath(); seg(c, fpt(q, 0.22, 0.1), fpt(q, 0.42, 0.9)); c.stroke();
      }
    }

    /* ---- the special blocks' tops (buildCache, inside the walls' tops; i the cell) ---- */
    function blockTop(c, m, i) {
      const L = V.L, cs = V.cs, X = V.ox + (i % L.W) * cs, Y = V.oy + ((i / L.W) | 0) * cs, x = X + cs / 2, y = Y + cs / 2;
      const M = LOOK[m], e = Math.max(0.6, cs * 0.028), lw = Math.max(0.7, cs * 0.022), ins = cs * 0.03, fine = cs >= 22;
      c.lineCap = "butt"; c.lineJoin = "miter";
      /* its own block set in the wall: its top in its material, bevelled, a seam round it where it meets the walls */
      c.fillStyle = lGrad(c, X, Y, X + cs, Y + cs, M.top); c.fillRect(X, Y, cs, cs);
      if (m === T.CRUMBLE) {
        /* split into chunks by cracks: dark between them, each chunk a little out of line, lit on its top left */
        const fx = i & 1, fy = (i >> 1) & 1, r = seeded(i + 11);
        c.fillStyle = M.crack; c.fillRect(X, Y, cs, cs);
        CRUMBLE_CHUNKS.forEach(function (ch, j) {
          let mx = 0, my = 0;
          const pts = ch.map(function (p) { const px = X + (fx ? 1 - p[0] : p[0]) * cs, py = Y + (fy ? 1 - p[1] : p[1]) * cs; mx += px; my += py; return [px, py]; });
          mx /= pts.length; my /= pts.length;
          const g = cs * 0.026, ox = (r() - 0.5) * cs * 0.03, oy = (r() - 0.5) * cs * 0.03;
          const q = pts.map(function (p) { const dx = mx - p[0], dy = my - p[1], l = Math.hypot(dx, dy) || 1; return [p[0] + dx / l * g + ox, p[1] + dy / l * g + oy]; });
          c.fillStyle = lGrad(c, X, Y, X + cs, Y + cs, M.top); pathOf(c, q, true); c.fill();
          c.fillStyle = j % 2 ? "rgba(255,255,255,.1)" : "rgba(40,60,0,.09)"; c.fill();
          polyEdges(c, q, e, M.edge, M.seam);
        });
        c.strokeStyle = M.seam; c.lineWidth = lw; c.strokeRect(X + lw / 2, Y + lw / 2, cs - lw, cs - lw);
        return;
      }
      edges(c, X + ins, Y + ins, cs - 2 * ins, cs - 2 * ins, cs * 0.06, e, M.edge, M.seam);
      c.strokeStyle = M.seam; c.lineWidth = lw; c.strokeRect(X + lw / 2, Y + lw / 2, cs - lw, cs - lw);
      if (m === T.SPIKE) {
        /* a riveted plate, hazard stripes across it */
        const p = cs * 0.16, w = cs - 2 * p, hb = cs * 0.13;
        c.fillStyle = lGrad(c, X + p, Y + p, X + cs - p, Y + cs - p, M.plate); rr(c, X + p, Y + p, w, w, cs * 0.05); c.fill();
        c.save(); c.beginPath(); c.rect(X + p + e, y - hb, w - 2 * e, hb * 2); c.clip();
        c.fillStyle = M.stripeDark; c.fill();
        c.strokeStyle = M.stripe; c.lineWidth = cs * 0.065; c.beginPath();
        for (let s = -cs; s < cs; s += cs * 0.18) { c.moveTo(x + s, y + hb); c.lineTo(x + s + hb * 2, y - hb); }
        c.stroke(); c.restore();
        edges(c, X + p + e, y - hb, w - 2 * e, hb * 2, 0, e * 0.8, "rgba(0,0,0,.35)", "rgba(255,226,190,.35)");
        edges(c, X + p, Y + p, w, w, cs * 0.05, e, M.edge, M.seam);
        if (fine) for (const q of [[p + cs * 0.07, p + cs * 0.07], [cs - p - cs * 0.07, p + cs * 0.07], [p + cs * 0.07, cs - p - cs * 0.07], [cs - p - cs * 0.07, cs - p - cs * 0.07]]) bolt(c, X + q[0], Y + q[1], cs * 0.028, M);
      } else if (m === T.WARD) {
        /* a rune circle cut into it: a dark groove with a lit lip, ticks round it, and a diamond and cross inside;
           its glow is live (wardLive) */
        const R0 = cs * 0.3, gw = Math.max(1.1, cs * 0.05), o = Math.max(0.5, gw * 0.45);
        c.strokeStyle = M.grooveLit; c.lineWidth = gw * 0.8; c.beginPath(); c.arc(x + o, y + o, R0, 0, TAU); c.stroke();
        c.strokeStyle = M.groove; c.lineWidth = gw; c.beginPath(); c.arc(x, y, R0, 0, TAU); c.stroke();
        const dia = [[x, y - cs * 0.17], [x + cs * 0.17, y], [x, y + cs * 0.17], [x - cs * 0.17, y], [x, y - cs * 0.17]];
        groove(c, dia, gw * 0.75, M.groove, M.grooveLit);
        c.lineCap = "round";
        groove(c, [[x, y - cs * 0.08], [x, y + cs * 0.08]], gw * 0.7, M.groove, M.grooveLit);
        groove(c, [[x - cs * 0.08, y], [x + cs * 0.08, y]], gw * 0.7, M.groove, M.grooveLit);
        if (fine) for (let j = 0; j < 8; j++) {
          const a = j / 8 * TAU + TAU / 16, r0 = R0 + gw * 1.2, r1 = R0 + gw * 2.2;
          groove(c, [[x + Math.cos(a) * r0, y + Math.sin(a) * r0], [x + Math.cos(a) * r1, y + Math.sin(a) * r1]], gw * 0.55, M.groove, M.grooveLit);
        }
        c.lineCap = "butt";
        c.strokeStyle = "rgba(" + M.rune + ",.5)"; c.lineWidth = gw * 0.4; c.beginPath(); c.arc(x, y, R0, 0, TAU); c.stroke();
        pathOf(c, dia); c.stroke();
      } else if (m === T.EYE) {
        /* an armour plate round a socket: an elliptical hollow, its far rim in shade and its near rim lit. The
           eyeball in it is live (eyeLive) */
        const p = cs * 0.09, rx = cs * 0.33, ry = cs * 0.25;
        c.fillStyle = lGrad(c, X + p, Y + p, X + cs - p, Y + cs - p, M.plate); rr(c, X + p, Y + p, cs - 2 * p, cs - 2 * p, cs * 0.1); c.fill();
        edges(c, X + p, Y + p, cs - 2 * p, cs - 2 * p, cs * 0.1, e, M.edge, M.seam);
        c.fillStyle = vGrad(c, y - ry, y + ry, M.socket); c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill();
        c.lineWidth = e * 1.4; c.strokeStyle = M.seam; c.beginPath(); c.ellipse(x, y, rx, ry, 0, Math.PI * 0.95, Math.PI * 1.9); c.stroke();
        c.lineWidth = e; c.strokeStyle = M.edge; c.beginPath(); c.ellipse(x, y, rx + e * 0.5, ry + e * 0.5, 0, -0.15, Math.PI * 0.85); c.stroke();
        if (fine) for (const q of [[0.17, 0.17], [0.83, 0.17], [0.17, 0.83], [0.83, 0.83]]) bolt(c, X + q[0] * cs, Y + q[1] * cs, cs * 0.024, M);
      } else if (m === T.OW) {
        /* a cyan trim round it, and the chevrons' inlay: dark channels, faintly lit (the light flows along them,
           owLive) */
        const d = L.aux[i], p = cs * 0.1;
        c.strokeStyle = M.trim; c.lineWidth = Math.max(1, cs * 0.035); rr(c, X + p, Y + p, cs - 2 * p, cs - 2 * p, cs * 0.07); c.stroke();
        c.lineCap = "round"; c.lineJoin = "round";
        c.beginPath(); for (let j = 0; j < 3; j++) chevron(c, x, y, d, cs, j);
        c.strokeStyle = M.inlay; c.lineWidth = cs * 0.12; c.stroke();
        c.strokeStyle = "rgba(" + M.glow + ",.5)"; c.lineWidth = cs * 0.045; c.stroke();
        c.lineCap = "butt"; c.lineJoin = "miter";
      } else if (m === T.MAGNET) {
        /* ribbed blue steel (the horseshoe on it is drawn over the bevels, staticTops) */
        for (const v of [0.2, 0.8]) groove(c, [[X + cs * 0.12, Y + cs * v], [X + cs * 0.88, Y + cs * v]], lw, M.rib, M.ribLit);
      } else if (m === T.GATE) {
        /* looking down into the cage: a dark well inside a frame, the bars' gold tops in a row across the passage,
           the crossbar joining them and the padlock plate in the middle */
        const p = cs * 0.12, ay = gateAlongY(i), bw = cs * 0.075;
        c.fillStyle = lGrad(c, X, Y, X, Y + cs, M.well); rr(c, X + p, Y + p, cs - 2 * p, cs - 2 * p, cs * 0.06); c.fill();
        edges(c, X + p, Y + p, cs - 2 * p, cs - 2 * p, cs * 0.06, e * 1.4, "rgba(0,0,0,.55)", "rgba(255,240,200,.3)");
        const bar = ay ? [x - bw / 2, Y + p * 0.6, bw, cs - p * 1.2] : [X + p * 0.6, y - bw / 2, cs - p * 1.2, bw];
        c.fillStyle = lGrad(c, bar[0], bar[1], bar[0] + bar[2], bar[1] + bar[3], CHEST.gold); c.fillRect(bar[0], bar[1], bar[2], bar[3]);
        edges(c, bar[0], bar[1], bar[2], bar[3], 0, e * 0.8, CHEST.goldEdge, CHEST.goldSeam);
        for (const u of [-0.29, -0.1, 0.1, 0.29]) {
          const bx = ay ? x : x + u * cs, by = ay ? y + u * cs : y, r = cs * 0.062;
          c.fillStyle = lGrad(c, bx - r, by - r, bx + r, by + r, CHEST.gold); c.beginPath(); c.arc(bx, by, r, 0, TAU); c.fill();
          c.strokeStyle = CHEST.goldSeam; c.lineWidth = lw * 0.7; c.stroke();
          c.fillStyle = CHEST.goldEdge; c.beginPath(); c.arc(bx - r * 0.3, by - r * 0.3, r * 0.35, 0, TAU); c.fill();
        }
        const pw = cs * 0.2, ph = cs * 0.24;
        c.fillStyle = lGrad(c, x - pw / 2, y - ph / 2, x + pw / 2, y + ph / 2, CHEST.gold); rr(c, x - pw / 2, y - ph / 2, pw, ph, cs * 0.04); c.fill();
        edges(c, x - pw / 2, y - ph / 2, pw, ph, cs * 0.04, e * 0.8, CHEST.goldEdge, CHEST.goldSeam);
        c.fillStyle = CHEST.keyhole; c.beginPath(); c.arc(x, y - ph * 0.08, pw * 0.15, 0, TAU); c.fill(); c.fillRect(x - pw * 0.06, y - ph * 0.08, pw * 0.12, ph * 0.3);
      } else if (m === T.RED || m === T.BLUE) {
        /* glassy energy: a core of light, a bright rim inside the bevel, an inner frame and a sheen */
        const p = cs * 0.09, g = c.createRadialGradient(x, y, 0, x, y, cs * 0.38);
        g.addColorStop(0, "rgba(" + M.core + ",.95)"); g.addColorStop(0.5, "rgba(" + M.core + ",.35)"); g.addColorStop(1, "rgba(" + M.core + ",0)");
        c.fillStyle = g; c.fillRect(X, Y, cs, cs);
        c.strokeStyle = M.rim; c.lineWidth = Math.max(1, cs * 0.03); rr(c, X + p, Y + p, cs - 2 * p, cs - 2 * p, cs * 0.07); c.stroke();
        c.strokeStyle = "rgba(" + M.core + ",.7)"; c.lineWidth = Math.max(0.6, cs * 0.014); rr(c, X + cs * 0.24, Y + cs * 0.24, cs * 0.52, cs * 0.52, cs * 0.04); c.stroke();
        c.save(); rr(c, X + p, Y + p, cs - 2 * p, cs - 2 * p, cs * 0.07); c.clip();
        c.strokeStyle = "rgba(255,255,255,.4)"; c.lineWidth = cs * 0.09; c.beginPath(); c.moveTo(X + cs * 0.1, Y + cs * 0.42); c.lineTo(X + cs * 0.42, Y + cs * 0.1); c.stroke();
        c.restore();
      }
    }

    /* ---- what stands on the walls' tops (buildCache, after the bevels): magnets' horseshoes, goo over the edges ---- */
    function staticTops(c, walls) {
      const L = V.L, cs = V.cs;
      for (let i = 0; i < L.N; i++) {
        const k = L.kind[i];
        if (k === T.MAGNET) horseshoe(c, cx(i), cy(i));
        if (k !== T.GOO) continue;
        /* goo splashed up over the edges of the walls round it: glossy blobs on their tops along the edge */
        c.save(); c.translate(V.ox, V.oy); c.clip(walls, "evenodd"); c.translate(-V.ox, -V.oy);
        const r = seeded(i * 13 + 5);
        for (let d = 0; d < 4; d++) {
          if (opn(L.nb[i * 4 + d])) continue;
          const ex = cx(i) + DX[d] * cs / 2, ey = cy(i) + DY[d] * cs / 2, px = -DY[d], py = DX[d];
          for (let j = 0; j < 3; j++) {
            const s = (j - 1) * 0.28 + (r() - 0.5) * 0.12, rad = cs * (0.045 + r() * 0.04), dd = cs * (0.01 + r() * 0.05);
            const bx = ex + px * s * cs + DX[d] * dd, by = ey + py * s * cs + DY[d] * dd;
            c.fillStyle = lGrad(c, bx - rad, by - rad, bx + rad, by + rad, GOO_LOOK.top); c.beginPath(); c.arc(bx, by, rad, 0, TAU); c.fill();
            c.strokeStyle = GOO_LOOK.rim; c.lineWidth = Math.max(0.5, cs * 0.01); c.stroke();
            c.fillStyle = GOO_LOOK.spec; c.beginPath(); c.arc(bx - rad * 0.35, by - rad * 0.35, rad * 0.28, 0, TAU); c.fill();
          }
        }
        c.restore();
      }
    }
    /* a horseshoe magnet mounted on the block's top, its poles (red) towards the viewer: extruded up from the top, its
       sides darker, its top lit with a lit edge */
    function horseshoe(c, x, y) {
      const cs = V.cs, Mg = OB.magnet, M = MAGNET_LOOK, r = Mg.r * cs, w = Mg.w * cs, cy0 = y - cs * 0.05, leg = cs * 0.2, pole = cs * 0.09;
      const arcPath = function () { c.beginPath(); c.moveTo(x - r, cy0 + leg - pole); c.lineTo(x - r, cy0); c.arc(x, cy0, r, Math.PI, 0); c.lineTo(x + r, cy0 + leg - pole); };
      const polePath = function () { c.beginPath(); c.moveTo(x - r, cy0 + leg - pole); c.lineTo(x - r, cy0 + leg); c.moveTo(x + r, cy0 + leg - pole); c.lineTo(x + r, cy0 + leg); };
      c.save(); c.lineCap = "butt"; c.lineJoin = "round";
      /* its shadow on the top, to the bottom right */
      c.save(); c.translate(cs * 0.05, cs * 0.06); c.strokeStyle = "rgba(10,20,70,.35)"; c.lineWidth = w * 1.1; arcPath(); c.stroke(); polePath(); c.stroke(); c.restore();
      const n = 4;
      for (let j = 0; j <= n; j++) {
        const z = -Mg.lift * j / n;
        c.save(); atDepth(c, z);
        if (j < n) { c.strokeStyle = M.shoeSide; c.lineWidth = w; arcPath(); c.stroke(); c.strokeStyle = M.poleSide; polePath(); c.stroke(); }
        else {
          c.strokeStyle = lGrad(c, x - r - w, cy0 - r - w, x + r + w, cy0 + leg, M.shoe); c.lineWidth = w; arcPath(); c.stroke();
          c.strokeStyle = lGrad(c, x - r, cy0 + leg - pole, x + r, cy0 + leg, M.pole); polePath(); c.stroke();
          /* the lit edge round its outside top left, and the seam where the red poles meet the steel */
          c.strokeStyle = "rgba(255,255,255,.9)"; c.lineWidth = Math.max(0.6, cs * 0.016);
          c.beginPath(); c.moveTo(x - r - w / 2, cy0 + leg - pole); c.lineTo(x - r - w / 2, cy0); c.arc(x, cy0, r + w / 2, Math.PI, Math.PI * 1.55); c.stroke();
          c.strokeStyle = "rgba(60,8,16,.6)"; c.beginPath(); c.moveTo(x - r - w / 2, cy0 + leg - pole); c.lineTo(x - r + w / 2, cy0 + leg - pole); c.moveTo(x + r - w / 2, cy0 + leg - pole); c.lineTo(x + r + w / 2, cy0 + leg - pole); c.stroke();
        }
        c.restore();
      }
      c.restore();
    }

    /* ---- down among the walls (buildCache, inside the floor's footprint, css px from the canvas's corner) ---- */
    function staticDeep(c, P, shows, op) {
      const L = V.L, ox = V.ox, oy = V.oy;
      const quad = function (p) { return [[ox + p[0], oy + p[1]], [ox + p[2], oy + p[3]], proj(ox + p[2], oy + p[3], 1), proj(ox + p[0], oy + p[1], 1)]; };
      const straight = function (p) { return Math.abs(p[4]) === 1 || Math.abs(p[5]) === 1; };
      /* the special blocks' faces, each in its own clip */
      for (const p of P) {
        if (!p[10] || !straight(p) || !shows(p)) continue;
        const q = quad(p); c.save(); poly(c, q); c.clip(); faceDeco(c, p[10], p[8], q, p[4], p[5]); c.restore();
      }
      /* goo climbing the faces round it */
      for (const p of P) {
        if (p[9] < 0 || L.kind[p[9]] !== T.GOO || !shows(p)) continue;
        const q = quad(p); c.save(); poly(c, q); c.clip(); gooCoat(c, q, p[9] * 4 + (p[4] + 2) * 2 + p[5]); c.restore();
      }
      /* what lies flat on the floor under the trail's paint (seen only where the floor is): the null field's plate,
         a collapsed block's dust */
      c.save(); clipDeep(c);
      for (let i = 0; i < L.N; i++) floorFlat(c, i, false);
      c.restore();
    }
    /* the static layer over the trail (buildCache's second canvas, see V.frame): what is cut into the floor or stands
       on it, so the trail's paint, on the floor, goes under it. First what lies on the floor (the saw's track, an open
       gate's slots, an open switch block's frame, the shadows of what stands there), then what stands on it, back to
       front, then the spikes, deepest first */
    function staticUp(c) {
      const L = V.L;
      c.save(); clipDeep(c);
      trackSlots(c);
      for (let i = 0; i < L.N; i++) floorFlat(c, i, true);
      c.restore();
      for (let i = 0; i < L.N; i++) floorRaised(c, i);
      spikes(c);
    }
    /* goo up a face q: a coat rising from its foot with a wobbly top, and drips running down from the top edge */
    function gooCoat(c, q, seed) {
      const r = seeded(seed), cs = V.cs, top = [], n = 8;
      const ph = r() * 6, ph2 = r() * 6;
      for (let j = 0; j <= 16; j++) { const a = j / 16; top.push(fpt(q, a, 0.52 + 0.1 * Math.sin(a * 5 + ph) + 0.05 * Math.sin(a * 11 + ph2))); }
      const t = fpt(q, 0.5, 0.4), f = fpt(q, 0.5, 1);
      c.fillStyle = lGrad(c, t[0], t[1], f[0], f[1], GOO_LOOK.coat);
      pathOf(c, top.concat([fpt(q, 1, 1.05), fpt(q, 0, 1.05)]), true); c.fill();
      c.strokeStyle = "rgba(200,255,214,.75)"; c.lineWidth = Math.max(0.6, cs * 0.016); pathOf(c, top); c.stroke();
      for (let j = 0; j < 2; j++) {
        /* a drip: thin where it leaves the edge, swelling into a drop */
        const a = 0.2 + r() * 0.6, len = 0.22 + r() * 0.26, w = cs * (0.04 + r() * 0.025), p0 = fpt(q, a, 0), p1 = fpt(q, a, len);
        c.fillStyle = COL.goo; c.beginPath(); c.moveTo(p0[0] - w * 0.3, p0[1]); c.lineTo(p0[0] + w * 0.3, p0[1]);
        c.quadraticCurveTo(p1[0] + w * 0.15, p1[1] - w * 1.2, p1[0] + w * 0.62, p1[1]); c.arc(p1[0], p1[1], w * 0.62, 0, Math.PI);
        c.quadraticCurveTo(p1[0] - w * 0.15, p1[1] - w * 1.2, p0[0] - w * 0.3, p0[1]); c.fill();
        c.fillStyle = GOO_LOOK.spec; c.beginPath(); c.arc(p1[0] - w * 0.2, p1[1] - w * 0.1, w * 0.18, 0, TAU); c.fill();
      }
    }
    /* the saw's track: a slot in the floor through the track's cells, joined between neighbours: a dark inside, its
       lip lit on the bottom right (facing the light) and in shade on the top left, a lighter strip down its far wall */
    function trackSlots(c) {
      const L = V.L, cs = V.cs, segs = [];
      for (let i = 0; i < L.N; i++) {
        if (L.kind[i] !== T.TRACK) continue;
        let joined = false;
        for (let d = 0; d < 4; d++) { const n = L.nb[i * 4 + d]; if (n >= 0 && L.kind[n] === T.TRACK) { joined = true; if (d === 1 || d === 2) segs.push([cx(i), cy(i), cx(n), cy(n)]); } }
        if (!joined) segs.push([cx(i), cy(i), cx(i) + 0.01, cy(i)]);
      }
      if (!segs.length) return;
      const w = cs * 0.15, e = Math.max(0.7, cs * 0.025), path = function (o) { c.beginPath(); for (const s of segs) { c.moveTo(s[0] + o, s[1] + o); c.lineTo(s[2] + o, s[3] + o); } };
      c.save(); atDepth(c, 1); c.lineCap = "round";
      c.strokeStyle = "rgba(255,255,255,.85)"; c.lineWidth = w + 2 * e; path(e); c.stroke();
      c.strokeStyle = "rgba(40,48,60,.55)"; path(-e * 0.6); c.stroke();
      c.strokeStyle = "#46505d"; c.lineWidth = w; path(0); c.stroke();
      c.strokeStyle = "#262d36"; c.lineWidth = w * 0.55; path(-w * 0.12); c.stroke();
      c.strokeStyle = "rgba(120,132,148,.7)"; c.lineWidth = w * 0.22; path(w * 0.26); c.stroke();
      c.restore();
    }
    /* flat on the floor of cell i (inside clipDeep) */
    /* under the trail's paint (up false): the null field's plate and a collapsed block's dust; over it (up true): the
       rest */
    function floorFlat(c, i, up) {
      const L = V.L, vs = V.vs, k = L.kind[i], cs = V.cs, x = cx(i), y = cy(i), X = x - cs / 2, Y = y - cs / 2;
      if (k === T.NULL ? up : k !== T.CRUMBLE && !up) return;   /* (a collapsed block splits its own, below) */
      if (k === T.NULL) {
        /* a recessed plate: a dark well, the plate a little down in it, grey hazard stripes, its lip lit bottom right */
        c.save(); atDepth(c, 1);
        const p = cs * 0.06, q = cs * 0.1, w = cs - 2 * q;
        c.fillStyle = NULL_LOOK.well; rr(c, X + p, Y + p, cs - 2 * p, cs - 2 * p, cs * 0.06); c.fill();
        c.save(); rr(c, X + q, Y + q, w, w, cs * 0.04); c.clip();
        c.fillStyle = NULL_LOOK.plate; c.fillRect(X, Y, cs, cs);
        c.strokeStyle = NULL_LOOK.stripe; c.lineWidth = cs * 0.075; c.beginPath();
        for (let s = -cs; s < cs * 2; s += cs * 0.22) { c.moveTo(X + s, Y); c.lineTo(X + s - cs, Y + cs); }
        c.stroke(); c.restore();
        edges(c, X + q, Y + q, w, w, cs * 0.04, Math.max(0.6, cs * 0.03), "rgba(20,24,30,.45)", NULL_LOOK.edge);
        c.restore();
      } else if (k === T.GATE && !R.solid(L, vs, i)) {
        /* open: the bars sunk into slots across the passage, a dark slot each, lit on its lip, the gold of the bar's
           top glinting in it */
        c.save(); atDepth(c, 1);
        const ay = gateAlongY(i), sw = cs * 0.1, sh = cs * 0.075, e = Math.max(0.6, cs * 0.022);
        c.strokeStyle = "rgba(255,255,255,.6)"; c.lineWidth = cs * 0.045; c.beginPath();
        ay ? (c.moveTo(x, Y + cs * 0.12), c.lineTo(x, Y + cs * 0.88)) : (c.moveTo(X + cs * 0.12, y), c.lineTo(X + cs * 0.88, y)); c.stroke();
        c.strokeStyle = "rgba(60,48,20,.3)"; c.lineWidth = cs * 0.02; c.stroke();
        for (const u of [-0.29, -0.1, 0.1, 0.29]) {
          const bx = ay ? x : x + u * cs, by = ay ? y + u * cs : y, w = ay ? sh : sw, h = ay ? sw : sh;
          c.fillStyle = "rgba(255,255,255,.8)"; rr(c, bx - w / 2 + e, by - h / 2 + e, w, h, Math.min(w, h) * 0.4); c.fill();
          c.fillStyle = "#1d1810"; rr(c, bx - w / 2, by - h / 2, w, h, Math.min(w, h) * 0.4); c.fill();
          c.fillStyle = lGrad(c, bx - w / 2, by - h / 2, bx + w / 2, by + h / 2, CHEST.gold); c.beginPath(); c.ellipse(bx + e * 0.4, by + e * 0.4, w * 0.3, h * 0.3, 0, 0, TAU); c.fill();
        }
        c.restore();
      } else if ((k === T.RED || k === T.BLUE) && !R.solid(L, vs, i)) {
        /* open: the block's emitter frame on the floor, glowing, a faint grid in it (its ghost hovers over it,
           floorRaised) */
        const rgb = LOOK[k].glow, p = cs * 0.1, w = cs - 2 * p;
        c.save(); atDepth(c, 1);
        c.fillStyle = "rgba(" + rgb + ",.14)"; rr(c, X + p, Y + p, w, w, cs * 0.06); c.fill();
        c.strokeStyle = "rgba(" + rgb + ",.4)"; c.lineWidth = Math.max(0.6, cs * 0.014); c.beginPath();
        for (const f of [1 / 3, 2 / 3]) { c.moveTo(X + p + w * f, Y + p); c.lineTo(X + p + w * f, Y + p + w); c.moveTo(X + p, Y + p + w * f); c.lineTo(X + p + w, Y + p + w * f); }
        c.stroke();
        c.strokeStyle = k === T.RED ? COL.red : COL.blue; c.lineWidth = Math.max(1, cs * 0.035); rr(c, X + p, Y + p, w, w, cs * 0.06); c.stroke();
        c.restore();
      } else if (k === T.CRUMBLE && !R.solid(L, vs, i)) {
        /* collapsed: a dusty patch (under the paint), and the rubble's shadows (over it) */
        if (up) { for (const b of rubble(i)) castShadow(c, b, 1, [[0.015, 0.03, "rgba(40,50,20,.4)"]]); return; }
        c.save(); atDepth(c, 1);
        const g = c.createRadialGradient(x, y, 0, x, y, cs * 0.46);
        g.addColorStop(0, "rgba(" + CRUMBLE_LOOK.dust + ",.5)"); g.addColorStop(0.6, "rgba(" + CRUMBLE_LOOK.dust + ",.22)"); g.addColorStop(1, "rgba(" + CRUMBLE_LOOK.dust + ",0)");
        c.fillStyle = g; c.fillRect(X, Y, cs, cs); c.restore();
      } else if (k === T.PORTAL) {
        const r = OB.portal.ro * cs; castShadow(c, { x0: x - r, y0: y - r, x1: x + r, y1: y + r, r: r }, 1, FOOT_SHADOW);
      } else if (k === T.SWITCH) {
        const r = OB.swtch.r * cs; castShadow(c, { x0: x - r, y0: y - r, x1: x + r, y1: y + r, r: r }, 1, FOOT_SHADOW);
      } else if (k === T.GOO) {
        castShadow(c, { x0: x - cs * 0.36, y0: y - cs * 0.32, x1: x + cs * 0.36, y1: y + cs * 0.36, r: cs * 0.32 }, 1, [[0.01, 0.04, "rgba(4,60,20,.45)"]]);
      }
    }
    /* the rubble of a collapsed block: a few chunks (grid boxes with their heights), back to front */
    function rubble(i) {
      const r = seeded(i * 31 + 7), cs = V.cs, x = cx(i), y = cy(i), out = [];
      for (let j = 0; j < 11; j++) {
        const a = r() * TAU, k = Math.sqrt(r()) * 0.34, u = Math.cos(a) * k, v = Math.sin(a) * k, w = cs * (0.09 + r() * 0.1), d = cs * (0.08 + r() * 0.08);
        out.push({ x0: x + u * cs - w / 2, y0: y + v * cs - d / 2, x1: x + u * cs + w / 2, y1: y + v * cs + d / 2, r: cs * 0.018, h: (0.06 + r() * 0.1) * (1.6 - k * 2.2) });
      }
      return out.sort(function (a, b) { return a.y1 - b.y1; });
    }
    /* a little block standing on the floor: a chunk of rubble or a pebble (b with its height h, in depth) */
    function chunk(c, b, M) {
      const z0 = 1 - b.h, e = Math.max(0.5, V.cs * 0.014);
      extrudeRR(c, b, z0, 1, M);
      c.save(); atDepth(c, z0);
      c.fillStyle = lGrad(c, b.x0, b.y0, b.x1, b.y1, M.top); rr(c, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, b.r); c.fill();
      edges(c, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, b.r, e, M.edge, M.seam);
      c.restore();
    }
    /* standing on the floor of cell i, or hovering in it (inside the floor's footprint) */
    function floorRaised(c, i) {
      const L = V.L, vs = V.vs, k = L.kind[i], cs = V.cs, x = cx(i), y = cy(i), X = x - cs / 2, Y = y - cs / 2;
      if (k === T.PORTAL) {
        /* a ring set in the floor: a squat violet-steel rim standing proud of it, its top bevelled, round the
           vortex's mouth (its swirl is live, portalLive) */
        const Po = OB.portal, ro = Po.ro * cs, ri = Po.ri * cs, M = PORTAL_LOOK, e = Math.max(0.6, cs * 0.024);
        cylSide(c, x, y, ro, Po.z, 1, M);
        c.save(); atDepth(c, Po.z);
        c.beginPath(); c.arc(x, y, ro, 0, TAU); c.arc(x, y, ri, 0, TAU, true);
        c.fillStyle = lGrad(c, x - ro, y - ro, x + ro, y + ro, M.top); c.fill();
        c.lineWidth = e; c.strokeStyle = M.edge; c.beginPath(); c.arc(x, y, ro - e / 2, Math.PI * 0.8, Math.PI * 1.7); c.stroke();
        c.strokeStyle = M.seam; c.beginPath(); c.arc(x, y, ro - e / 2, -0.25, Math.PI * 0.7); c.stroke();
        const g = c.createRadialGradient(x, y, 0, x, y, ri);
        for (const s of M.vortex) g.addColorStop(s[0], s[1]);
        c.fillStyle = g; c.beginPath(); c.arc(x, y, ri, 0, TAU); c.fill();
        c.lineWidth = e * 1.3; c.strokeStyle = "rgba(30,10,60,.7)"; c.beginPath(); c.arc(x, y, ri, Math.PI * 0.85, Math.PI * 1.9); c.stroke();
        c.lineWidth = e; c.strokeStyle = M.edge; c.beginPath(); c.arc(x, y, ri + e * 0.5, -0.2, Math.PI * 0.8); c.stroke();
        if (cs >= 22) for (let j = 0; j < 6; j++) { const a = j / 6 * TAU + 0.5, rb = (ro + ri) / 2; bolt(c, x + Math.cos(a) * rb, y + Math.sin(a) * rb, cs * 0.018, M); }
        c.restore();
      } else if (k === T.SWITCH) {
        /* a round plinth standing on the floor, a steel rim round a dark socket the button sits in (switchLive), a
           ring in the colour it will switch to */
        const Sw = OB.swtch, r = Sw.r * cs, rs = Sw.socket * cs, e = Math.max(0.6, cs * 0.024);
        cylSide(c, x, y, r, Sw.z, 1, STEEL);
        c.save(); atDepth(c, Sw.z);
        c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = lGrad(c, x - r, y - r, x + r, y + r, STEEL.top); c.fill();
        c.lineWidth = e; c.strokeStyle = STEEL.edge; c.beginPath(); c.arc(x, y, r - e / 2, Math.PI * 0.8, Math.PI * 1.7); c.stroke();
        c.strokeStyle = STEEL.seam; c.beginPath(); c.arc(x, y, r - e / 2, -0.25, Math.PI * 0.7); c.stroke();
        c.strokeStyle = vs.sw ? COL.red : COL.blue; c.lineWidth = Math.max(1, cs * 0.035); c.beginPath(); c.arc(x, y, (r + rs) / 2, 0, TAU); c.stroke();
        c.fillStyle = STEEL.dark; c.beginPath(); c.arc(x, y, rs, 0, TAU); c.fill();
        c.lineWidth = e; c.strokeStyle = STEEL.edge; c.beginPath(); c.arc(x, y, rs + e * 0.5, -0.2, Math.PI * 0.8); c.stroke();
        c.restore();
      } else if (k === T.GOO) {
        /* a glossy puddle with some thickness: its side darker, its top lit from the top left with a dark rim and
           a wet highlight. It spreads out to the walls round it (and up them: gooCoat, staticTops) */
        const pts = gooShape(i), z = OB.goo.z;
        for (const zz of [1, (1 + z) / 2]) { c.save(); atDepth(c, zz); c.fillStyle = GOO_LOOK.side; pathOf(c, pts, true); c.fill(); c.restore(); }
        c.save(); atDepth(c, z);
        const g = c.createRadialGradient(x - cs * 0.14, y - cs * 0.16, 0, x, y, cs * 0.55);
        for (const s of GOO_LOOK.top) g.addColorStop(s[0], s[1]);
        c.fillStyle = g; pathOf(c, pts, true); c.fill();
        c.strokeStyle = GOO_LOOK.rim; c.lineWidth = Math.max(0.6, cs * 0.018); c.stroke();
        c.fillStyle = GOO_LOOK.spec; c.beginPath(); c.ellipse(x - cs * 0.13, y - cs * 0.12, cs * 0.09, cs * 0.045, -0.5, 0, TAU); c.fill();
        c.restore();
      } else if (k === T.NULL) {
        /* the damping field over the plate: a faint sheet of it at the stickman's depth, hatched, joined to the
           plate by faint edges (its shimmer is live, nullLive) */
        const z = OB.nul.z, ins = function (d) { const n = L.nb[i * 4 + d]; return n >= 0 && L.kind[n] === T.NULL ? 0 : cs * 0.07; };
        const x0 = X + ins(3), y0 = Y + ins(0), x1 = X + cs - ins(1), y1 = Y + cs - ins(2), rgb = NULL_LOOK.field;
        c.strokeStyle = "rgba(" + rgb + ",.35)"; c.lineWidth = Math.max(0.6, cs * 0.012); c.beginPath();
        for (const p of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) seg(c, proj(p[0], p[1], 1), proj(p[0], p[1], z));
        c.stroke();
        c.save(); atDepth(c, z);
        c.fillStyle = "rgba(" + rgb + ",.24)"; c.fillRect(x0, y0, x1 - x0, y1 - y0);
        c.save(); c.beginPath(); c.rect(x0, y0, x1 - x0, y1 - y0); c.clip();
        c.strokeStyle = NULL_LOOK.hatch; c.lineWidth = Math.max(0.8, cs * 0.035); c.beginPath();
        for (let s = -cs; s < cs * 2; s += cs * 0.2) { c.moveTo(X + s, Y); c.lineTo(X + s - cs, Y + cs); }
        c.stroke(); c.restore();
        c.strokeStyle = NULL_LOOK.sheet; c.lineWidth = Math.max(0.8, cs * 0.024); c.setLineDash([cs * 0.07, cs * 0.05]); c.strokeRect(x0, y0, x1 - x0, y1 - y0); c.setLineDash([]);
        c.restore();
      } else if ((k === T.RED || k === T.BLUE) && !R.solid(L, vs, i)) {
        /* open: a ghost of the block hovering at the stickman's depth, dashed, joined to its frame on the floor */
        const p = cs * 0.12, z = STAND, col = k === T.RED ? COL.red : COL.blue, rgb = LOOK[k].glow;
        c.strokeStyle = "rgba(" + rgb + ",.35)"; c.lineWidth = Math.max(0.6, cs * 0.014); c.beginPath();
        for (const q of [[X + p, Y + p], [X + cs - p, Y + p], [X + cs - p, Y + cs - p], [X + p, Y + cs - p]]) seg(c, proj(q[0], q[1], 1), proj(q[0], q[1], z));
        c.stroke();
        c.save(); atDepth(c, z);
        c.strokeStyle = col; c.globalAlpha = 0.7; c.lineWidth = Math.max(1, cs * 0.03); c.setLineDash([cs * 0.08, cs * 0.06]);
        rr(c, X + p, Y + p, cs - 2 * p, cs - 2 * p, cs * 0.07); c.stroke(); c.setLineDash([]);
        c.restore();
      } else if (k === T.CRUMBLE) {
        if (!R.solid(L, vs, i)) for (const b of rubble(i)) chunk(c, b, CRUMBLE_LOOK);
        else {
          /* intact: a few loose pebbles at its foot, on the floor round it */
          const r = seeded(i * 17 + 3);
          for (let d = 0; d < 4; d++) {
            if (!opn(L.nb[i * 4 + d])) continue;
            const px = -DY[d], py = DX[d];
            for (let j = 0; j < 2; j++) {
              const s = (r() - 0.5) * 0.7, o = 0.56 + r() * 0.1, w = cs * (0.04 + r() * 0.035), bx = x + DX[d] * o * cs + px * s * cs, by = y + DY[d] * o * cs + py * s * cs;
              const b = { x0: bx - w / 2, y0: by - w * 0.4, x1: bx + w / 2, y1: by + w * 0.4, r: w * 0.2, h: 0.04 + r() * 0.04 };
              castShadow(c, b, 1, [[0.012, 0.02, "rgba(40,50,20,.4)"]]); chunk(c, b, CRUMBLE_LOOK);
            }
          }
        }
      }
    }
    /* goo's outline on the grid: wobbly, and spreading out to the walls beside it */
    function gooShape(i) {
      const L = V.L, cs = V.cs, x = cx(i), y = cy(i), r = seeded(i * 3 + 1), s1 = r() * 6, s2 = r() * 6, pts = [], walls = [];
      for (let d = 0; d < 4; d++) if (!opn(L.nb[i * 4 + d])) walls.push(angOf(d));
      for (let j = 0; j < 28; j++) {
        const a = j / 28 * TAU;
        let rad = cs * (0.33 + 0.05 * Math.sin(3 * a + s1) + 0.03 * Math.sin(5 * a + s2));
        for (const w of walls) { const k = Math.pow(Math.max(0, Math.cos(a - w)), 3); rad += k * (cs * 0.6 - rad); }
        pts.push([x + Math.cos(a) * rad, y + Math.sin(a) * rad]);
      }
      return pts;
    }
    /* the spikes: three-sided steel pyramids jutting from every side of a spike block that faces open floor, in two
       rows down the face, each facet toned by its normal against the light, each with a small shadow on the floor.
       Drawn deepest first, so nearer ones (higher up the face) cover them */
    function spikes(c) {
      const L = V.L, cs = V.cs, Sp = OB.spike, list = [];
      for (let i = 0; i < L.N; i++) {
        if (L.kind[i] !== T.SPIKE) continue;
        for (let d = 0; d < 4; d++) {
          if (!opn(L.nb[i * 4 + d])) continue;
          const ex = cx(i) + DX[d] * cs / 2, ey = cy(i) + DY[d] * cs / 2, px = -DY[d], py = DX[d];
          for (const z of Sp.rows) for (const a of [-1 / 3, 0, 1 / 3]) list.push({ x: ex + px * a * cs, y: ey + py * a * cs, z: z, d: d, px: px, py: py });
        }
      }
      if (!list.length) return;
      list.sort(function (a, b) { return b.z - a.z; });
      const hw = cs / 6 * 0.86, len = Sp.len * cs, hz = Sp.half;
      /* the shadows first, on the floor, to the bottom right, further for the higher ones */
      c.save(); clipDeep(c); c.fillStyle = "rgba(46,30,16,.13)";
      for (const s of list) {
        const o = cs * (0.03 + (1 - s.z) * 0.07), tip = proj(s.x + DX[s.d] * len + o, s.y + DY[s.d] * len + o, 1);
        const a = proj(s.x - s.px * hw + o * 0.6, s.y - s.py * hw + o * 0.6, 1), b = proj(s.x + s.px * hw + o * 0.6, s.y + s.py * hw + o * 0.6, 1);
        c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(tip[0], tip[1]); c.lineTo(b[0], b[1]); c.closePath(); c.fill();
      }
      c.restore();
      c.lineJoin = "round"; c.strokeStyle = "rgba(60,26,4,.55)"; c.lineWidth = Math.max(0.5, cs * 0.01);
      for (const s of list) {
        const A = [s.x + DX[s.d] * len, s.y + DY[s.d] * len, s.z], ctr = [s.x, s.y, s.z];
        const B = [[s.x - s.px * hw, s.y - s.py * hw, s.z - hz], [s.x + s.px * hw, s.y + s.py * hw, s.z - hz], [s.x + s.px * hw, s.y + s.py * hw, s.z + hz], [s.x - s.px * hw, s.y - s.py * hw, s.z + hz]];
        for (let j = 0; j < 4; j++) {
          const tri = [A, B[j], B[(j + 1) % 4]], f = facetN(tri, ctr);
          if (!sees(f.n, f.x, f.y, f.z)) continue;
          poly(c, projAll(tri)); c.fillStyle = facetTone(SPIKE_LOOK.spike, f.n); c.fill(); c.stroke();
        }
      }
    }

    /* ---------- live parts ---------- */
    function laserDir(L, i) {
      const k = L.kind[i], same = function (d) { const n = L.nb[i * 4 + d]; return n >= 0 && L.kind[n] === k; };
      if (same(1) || same(3)) return 1;
      if (same(0) || same(2)) return 0;
      const sol = function (d) { const n = L.nb[i * 4 + d]; return n < 0 || R.solid(L, V.vs, n); };
      return sol(1) && sol(3) ? 1 : sol(0) && sol(2) ? 0 : 1;
    }
    /* a laser cell: across it (hz) or down it, its two ends (first the left or top one); where an end meets a wall,
       an emitter's housing stands against it (box, on the grid) and the beam starts at its face */
    function laserGeo(i) {
      const L = V.L, cs = V.cs, x = cx(i), y = cy(i), hz = laserDir(L, i), H = OB.housing, ends = [];
      for (const d of hz ? [3, 1] : [0, 2]) {
        const n = L.nb[i * 4 + d], ex = x + DX[d] * cs / 2, ey = y + DY[d] * cs / 2;
        if (n >= 0 && !R.solid(L, V.vs, n)) { ends.push({ d: d, x: ex, y: ey, box: null }); continue; }
        const t = H.thick * cs, l = H.len * cs / 2, fx = ex - DX[d] * t, fy = ey - DY[d] * t;
        ends.push({ d: d, x: fx, y: fy, box: { x0: DX[d] ? Math.min(ex, fx) : x - l, y0: DY[d] ? Math.min(ey, fy) : y - l, x1: DX[d] ? Math.max(ex, fx) : x + l, y1: DY[d] ? Math.max(ey, fy) : y + l, r: cs * 0.03 } });
      }
      return { x: x, y: y, hz: hz, ends: ends };
    }
    /* an emitter's housing: a raised gunmetal box standing on the floor against the wall, its lens (dark glass in a
       black ring) in the face towards the beam at the beam's height, a seam round it, a vent on its top */
    function housing(c, e, rgb) {
      const b = e.box, H = OB.housing, cs = V.cs, M = STEEL, d = e.d, lw = Math.max(0.6, cs * 0.014), z0 = H.top;
      c.save(); clipDeep(c); castShadow(c, b, 1, FOOT_SHADOW); c.restore();
      extrudeRR(c, b, z0, 1, M, function (q, nx, ny) {
        const m = subFace(q, 0, 1, 0.66, 0.66);
        c.strokeStyle = M.seam; c.lineWidth = lw; c.beginPath(); seg(c, m[0], m[1]); c.stroke();
        if (nx !== -DX[d] || ny !== -DY[d]) return;
        const v = (OB.housing.beam - z0) / (1 - z0), o = fpt(q, 0.5, v), u = [q[1][0] - q[0][0], q[1][1] - q[0][1]], w = [q[3][0] - q[0][0], q[3][1] - q[0][1]];
        const lu = Math.hypot(u[0], u[1]) || 1, lv = Math.hypot(w[0], w[1]) || 1, r = Math.min(cs * 0.085, lv * 0.2 / (1 - z0) * 1.6);
        c.save(); c.transform(u[0] / lu, u[1] / lu, w[0] / lv, w[1] / lv, o[0], o[1]);
        c.fillStyle = "#14181e"; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
        const g = c.createRadialGradient(-r * 0.2, -r * 0.2, 0, 0, 0, r * 0.75);
        g.addColorStop(0, "rgba(" + rgb + ",.95)"); g.addColorStop(1, "rgba(60,8,24,.95)");
        c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 0.68, 0, TAU); c.fill();
        c.fillStyle = "rgba(255,255,255,.7)"; c.beginPath(); c.arc(-r * 0.25, -r * 0.25, r * 0.16, 0, TAU); c.fill();
        c.restore();
      });
      c.save(); atDepth(c, z0);
      const w = b.x1 - b.x0, h = b.y1 - b.y0, e2 = Math.max(0.5, cs * 0.018);
      c.fillStyle = lGrad(c, b.x0, b.y0, b.x1, b.y1, M.top); rr(c, b.x0, b.y0, w, h, b.r); c.fill();
      edges(c, b.x0, b.y0, w, h, b.r, e2, M.edge, M.seam);
      const vx = (b.x0 + b.x1) / 2, vy = (b.y0 + b.y1) / 2, long = w > h;
      for (const o of [-0.22, 0.22]) {
        const ax = long ? vx + o * w - w * 0.1 : vx, ay = long ? vy : vy + o * h - h * 0.1, bx = long ? vx + o * w + w * 0.1 : vx, by = long ? vy : vy + o * h + h * 0.1;
        groove(c, [[ax, ay], [bx, by]], Math.max(0.6, cs * 0.016), M.seam, M.edge);
      }
      c.restore();
    }
    /* the beam's still art (cached per cell): the light it pools on the floor beneath it, and the beam itself hanging
       in the air between the walls (OB.housing.beam), a coloured falloff round a white-hot core */
    function beamArt(c, G, rgb, col) {
      const cs = V.cs, A = G.ends[0], B = G.ends[1], s = depthScale(V, OB.housing.beam), hw = cs * 0.34;
      c.save(); clipDeep(c); atDepth(c, 1);
      const st = [[0, "rgba(" + rgb + ",0)"], [0.5, "rgba(" + rgb + ",.3)"], [1, "rgba(" + rgb + ",0)"]];
      c.fillStyle = G.hz ? lGrad(c, 0, G.y - hw, 0, G.y + hw, st) : lGrad(c, G.x - hw, 0, G.x + hw, 0, st);
      G.hz ? c.fillRect(A.x, G.y - hw, B.x - A.x, 2 * hw) : c.fillRect(G.x - hw, A.y, 2 * hw, B.y - A.y);
      c.restore();
      const a = proj(A.x, A.y, OB.housing.beam), b = proj(B.x, B.y, OB.housing.beam);
      c.lineCap = "butt";
      for (const k of [[0.38, "rgba(" + rgb + ",.16)", 3], [0.2, "rgba(" + rgb + ",.38)", 2.5], [0.12, col, 2], [0.045, "#FFF5F7", 1]]) {
        c.strokeStyle = k[1]; c.lineWidth = Math.max(k[2], cs * k[0] * s); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
      }
    }
    /* a laser or pulse laser: the beam (on: shimmering, a fleck of light running along it; a pulse laser off: a
       faint dotted ghost of it), with the emitters behind and in front of it (cached), their lenses' light, and on
       a pulse laser's emitters a lamp, lit for the move it is on, dark with a charging flicker for the move it is off */
    function laserLive(c, i, t) {
      const L = V.L, cs = V.cs, pulse = L.kind[i] === T.PULSE, on = !pulse || R.pulseOn(L, i, V.vs.t);
      const col = pulse ? COL.pulse : COL.laser, rgb = pulse ? "255,61,181" : "255,41,82", G = laserGeo(i), bx = cellBox(i, cs * 0.3);
      const A = proj(G.ends[0].x, G.ends[0].y, OB.housing.beam), B = proj(G.ends[1].x, G.ends[1].y, OB.housing.beam);
      /* painter's order: an emitter whose lens faces the viewer stands behind its beam (the beam comes out towards
         us), so it is drawn first; one whose lens faces away stands in front of the beam's far end, so it is drawn
         after. Each set is cached on its own */
      const facing = function (e) { return sees([-DX[e.d], -DY[e.d], 0], e.x, e.y, OB.housing.beam); };
      const emitters = function (front) {
        if (!G.ends.some(function (e) { return e.box && facing(e) === front; })) return;
        cached(c, (front ? "lzhF" : "lzhB") + i, bx[0], bx[1], bx[2], bx[3], function (x) { clipFloor(x); for (const e of G.ends) if (e.box && facing(e) === front) housing(x, e, rgb); });
      };
      emitters(true);
      if (on) {
        c.save(); c.globalAlpha = RM ? 1 : 0.88 + 0.12 * Math.sin(t * 23 + i * 1.7) * Math.sin(t * 7.3 + i);
        cached(c, "beam" + i, bx[0], bx[1], bx[2], bx[3], function (x) { clipFloor(x); beamArt(x, G, rgb, col); });
        c.restore();
        if (!RM) {
          const u = (t * 1.4 + i * 0.37) % 1, l = 0.12, p0 = Math.max(0, u - l), px = A[0] + (B[0] - A[0]) * p0, py = A[1] + (B[1] - A[1]) * p0, qx = A[0] + (B[0] - A[0]) * u, qy = A[1] + (B[1] - A[1]) * u;
          c.save(); c.globalCompositeOperation = "lighter"; c.strokeStyle = "rgba(255,255,255,.55)"; c.lineCap = "round"; c.lineWidth = cs * 0.05;
          c.beginPath(); c.moveTo(px, py); c.lineTo(qx, qy); c.stroke(); c.restore();
        }
      } else {
        c.save(); c.strokeStyle = "rgba(" + rgb + ",.9)"; c.lineWidth = Math.max(1.5, cs * 0.045); c.lineCap = "round"; c.setLineDash([cs * 0.04, cs * 0.1]);
        c.lineDashOffset = RM ? 0 : -t * cs * 0.25; c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(B[0], B[1]); c.stroke(); c.restore();
      }
      emitters(false);
      for (const e of G.ends) {
        if (!e.box) continue;
        const p = proj(e.x, e.y, OB.housing.beam), seen = sees([-DX[e.d], -DY[e.d], 0], e.x, e.y, OB.housing.beam);
        if (on && seen) glow(c, p[0], p[1], cs * 0.17, rgb, 0.85);
        if (!on && seen) { const f = RM ? 0.5 : 0.5 + 0.5 * Math.sin(t * 17 + e.d * 2.1 + i); glow(c, p[0], p[1], cs * (0.06 + 0.04 * f), rgb, 0.3 + 0.4 * f); }
        if (pulse) {
          /* the phase lamp on top of the housing */
          const b = e.box, q = proj((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, OB.housing.top), r = cs * 0.042;
          c.fillStyle = "#1a0f17"; c.beginPath(); c.arc(q[0], q[1], r * 1.25, 0, TAU); c.fill();
          c.fillStyle = on ? col : "#4a2440"; c.beginPath(); c.arc(q[0], q[1], r, 0, TAU); c.fill();
          c.fillStyle = on ? "rgba(255,240,250,.95)" : "rgba(255,255,255,.25)"; c.beginPath(); c.arc(q[0] - r * 0.3, q[1] - r * 0.3, r * 0.35, 0, TAU); c.fill();
          if (on) glow(c, q[0], q[1], cs * 0.16, rgb, 0.7);
        }
      }
    }
    /* the key: gold, like the chest's, hovering at about the stickman's depth, bobbing and slowly turning. It is
       extruded (its underside and sides darker gold under its top), its top lit along its top left edges whichever
       way it has turned, and its shadow on the floor shrinks and darkens as it bobs down towards it */
    let KEYP = null;
    function keyPath() {
      if (KEYP) return KEYP;
      const p = new Path2D();
      p.arc(-0.17, 0, 0.125, 0, TAU); p.closePath();
      p.moveTo(-0.115, 0); p.arc(-0.17, 0, 0.055, 0, TAU, true); p.closePath();
      p.rect(-0.07, -0.034, 0.34, 0.068); p.rect(0.15, 0.02, 0.045, 0.1); p.rect(0.225, 0.02, 0.045, 0.125);
      return (KEYP = p);
    }
    function keyLive(c, i, t) {
      const cs = V.cs, x = cx(i), y = cy(i), K = OB.key, b = RM ? 0 : Math.sin(t * 2.6 + i), z = K.z + K.bob * b, ang = RM ? -0.5 : -0.5 + t * K.turn;
      const f = proj(x + cs * 0.05, y + cs * 0.06, 1), P = keyPath();
      blob(c, f[0], f[1], cs * (0.3 - 0.035 * b), cs * (0.2 - 0.025 * b), 0.3 + 0.08 * b);
      const at = function (zz) { c.save(); atDepth(c, zz); c.translate(x, y); c.rotate(ang); c.scale(cs * 1.3, cs * 1.3); };
      for (const k of [[K.thick, "rgb(140,92,0)"], [K.thick * 0.5, "rgb(186,132,0)"]]) { at(z + k[0]); c.fillStyle = k[1]; c.fill(P); c.restore(); }
      at(z);
      const ca = Math.cos(-ang), sa = Math.sin(-ang), rot = function (u, v) { return [u * ca - v * sa, u * sa + v * ca]; }, g0 = rot(-0.3, -0.3), g1 = rot(0.3, 0.3);
      c.fillStyle = lGrad(c, g0[0], g0[1], g1[0], g1[1], CHEST.gold); c.fill(P);
      c.clip(P);
      for (const k of [[1, CHEST.goldEdge], [-1, CHEST.goldSeam]]) {
        const o = rot(k[0] * 0.02, k[0] * 0.02);
        c.save(); c.translate(o[0], o[1]); c.strokeStyle = k[1]; c.lineWidth = 0.03; c.stroke(P); c.restore();
      }
      c.restore();
    }
    /* a light shard: a faceted crystal hovering a little above the stickman's depth, its shadow on the floor and a
       soft glow round it. An elongated octahedron seen from above (the diamond of gemIcon), the multicolour gradient
       across it, each facet toned by its normal, with a highlight slowly going round it */
    function gemLive(c, i, t) {
      const cs = V.cs, x = cx(i), y = cy(i), Gm = OB.gem, b = RM ? 0 : Math.sin(t * 2.2 + i * 1.3), z = Gm.z + Gm.bob * b, w = Gm.w * cs, h = Gm.h * cs, up = Gm.rise;
      const f = proj(x + cs * 0.05, y + cs * 0.06, 1), g = proj(x, y, z);
      blob(c, f[0], f[1], cs * 0.22, cs * 0.15, 0.26 + 0.06 * b);
      glow(c, f[0] - cs * 0.05, f[1] - cs * 0.06, cs * 0.42, "255,238,26", 0.22);
      glow(c, g[0], g[1], cs * 0.5, "255,238,26", 0.42 + (RM ? 0 : 0.08 * Math.sin(t * 3.1 + i)));
      const N = [x, y - h, z], E = [x + w, y, z], S = [x, y + h, z], W = [x - w, y, z], Tp = [x, y, z - up], Bt = [x, y, z + up], ctr = [x, y, z];
      const facets = [[Bt, E, N], [Bt, S, E], [Bt, W, S], [Bt, N, W], [Tp, N, E], [Tp, E, S], [Tp, S, W], [Tp, W, N]];
      const pw = proj(W[0], W[1], z), pe = proj(E[0], E[1], z), pn = proj(N[0], N[1], z), ps = proj(S[0], S[1], z);
      const grad = lGrad(c, pw[0], pn[1], pe[0], ps[1], [[0, "#FF9F1A"], [0.5, COL.gem], [1, "#19E3E3"]]);
      const rotA = RM ? -2.3 : t * 0.9 + i, Lr = [Math.cos(rotA) * 0.6, Math.sin(rotA) * 0.6, 0.8];
      c.save(); c.lineJoin = "round";
      c.strokeStyle = "rgba(10,10,16,.6)"; c.lineWidth = Math.max(1, cs * 0.03); pathOf(c, [pn, pe, ps, pw], true); c.stroke();
      for (const tri of facets) {
        const fn = facetN(tri, ctr);
        if (!sees(fn.n, fn.x, fn.y, fn.z)) continue;
        const q = projAll(tri), l = Math.hypot(fn.n[0], fn.n[1], fn.n[2]) || 1, nn = [fn.n[0] / l, fn.n[1] / l, fn.n[2] / l];
        const d = nn[0] * LIGHT[0] + nn[1] * LIGHT[1] + nn[2] * LIGHT[2], sp = Math.pow(Math.max(0, nn[0] * Lr[0] + nn[1] * Lr[1] + nn[2] * Lr[2]), 6);
        poly(c, q); c.fillStyle = grad; c.fill();
        c.fillStyle = d > 0.35 ? "rgba(255,255,255," + Math.min(0.5, (d - 0.35) * 0.9) + ")" : "rgba(40,24,0," + Math.min(0.5, (0.35 - d) * 0.6) + ")"; c.fill();
        if (sp > 0.02) { c.fillStyle = "rgba(255,255,255," + 0.75 * sp + ")"; c.fill(); }
      }
      c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = Math.max(0.5, cs * 0.01); c.beginPath();
      const pt = proj(Tp[0], Tp[1], Tp[2]); for (const p of [pn, pe, ps, pw]) seg(c, pt, p); c.stroke();
      c.restore();
    }
    /* the saw: a thick steel disc spinning flat on an arbor that rises out of its slot, seen from above: its edge,
       hooked steel teeth (blurred by the spin), a painted face bevelled to its rim, slots in the face turning with it,
       the hub and its bolt; a shadow on the floor, and now and then a spark flicked off its teeth */
    function sawLive(c, x, y, t) {
      const cs = V.cs, Sw = OB.saw, z = Sw.z, r = Sw.r * cs, rot = RM ? 0.3 : t * Sw.spin, s = depthScale(V, z), p = proj(x, y, z), f = proj(x, y, 1);
      blob(c, f[0] + cs * 0.07, f[1] + cs * 0.08, r * 1.05, r * 0.8, 0.36);
      cylSide(c, x, y, cs * 0.05, z + Sw.thick, 1, STEEL);
      cylSide(c, x, y, r * 0.86, z, z + Sw.thick, STEEL);
      c.save(); c.translate(p[0], p[1]); c.scale(s, s);
      const n = Sw.teeth, teeth = function (a0) {
        c.beginPath();
        for (let j = 0; j < n; j++) {
          const a = a0 + j / n * TAU, st = TAU / n;
          c.lineTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8); c.lineTo(Math.cos(a + st * 0.62) * r, Math.sin(a + st * 0.62) * r); c.lineTo(Math.cos(a + st * 0.7) * r * 0.86, Math.sin(a + st * 0.7) * r * 0.86);
        }
        c.closePath();
      };
      const steel = lGrad(c, -r, -r, r, r, STEEL.top);
      if (!RM) {
        c.fillStyle = "rgba(150,160,174,.35)"; c.beginPath(); c.arc(0, 0, r * 0.97, 0, TAU); c.fill();
        for (const k of [[-0.16, 0.25], [-0.08, 0.45]]) { c.globalAlpha = k[1]; c.fillStyle = steel; teeth(rot + k[0]); c.fill(); }
        c.globalAlpha = 1;
      }
      c.fillStyle = steel; teeth(rot); c.fill(); c.strokeStyle = "rgba(30,36,46,.55)"; c.lineWidth = Math.max(0.5, cs * 0.01); c.stroke();
      c.fillStyle = lGrad(c, -r, -r, r, r, [[0, "#FFB592"], [0.45, COL.saw], [1, "#9A2A0A"]]); c.beginPath(); c.arc(0, 0, r * 0.72, 0, TAU); c.fill();
      c.lineWidth = r * 0.07; c.strokeStyle = "rgba(255,230,214,.75)"; c.beginPath(); c.arc(0, 0, r * 0.69, Math.PI * 0.8, Math.PI * 1.7); c.stroke();
      c.strokeStyle = "rgba(70,14,0,.55)"; c.beginPath(); c.arc(0, 0, r * 0.69, -0.25, Math.PI * 0.7); c.stroke();
      c.save(); c.rotate(rot); c.strokeStyle = "rgba(70,14,0,.6)"; c.lineWidth = r * 0.075; c.lineCap = "round";
      for (let j = 0; j < 3; j++) { c.beginPath(); c.arc(0, 0, r * 0.45, j * TAU / 3, j * TAU / 3 + 0.9); c.stroke(); }
      c.restore();
      c.fillStyle = steel; c.beginPath(); c.arc(0, 0, r * 0.22, 0, TAU); c.fill();
      c.strokeStyle = "rgba(30,36,46,.6)"; c.lineWidth = Math.max(0.5, cs * 0.012); c.stroke();
      c.fillStyle = "#2a3039"; c.beginPath(); c.arc(0, 0, r * 0.09, 0, TAU); c.fill();
      c.fillStyle = "rgba(255,255,255,.8)"; c.beginPath(); c.arc(-r * 0.07, -r * 0.07, r * 0.05, 0, TAU); c.fill();
      c.restore();
      if (!RM) {
        const q = (t * 1.3 + x * 0.013) % 1;
        if (q < 0.3) {
          const k = 1 - q / 0.3, a = 0.5 + q, sx = p[0] + Math.cos(a) * r * s, sy = p[1] + Math.sin(a) * r * s;
          c.save(); c.globalCompositeOperation = "lighter"; c.lineCap = "round"; c.strokeStyle = "rgba(255,214,140," + k + ")"; c.lineWidth = Math.max(1, cs * 0.02);
          for (const o of [0, 0.5]) { const l = cs * (0.12 + 0.2 * q), dx = -Math.sin(a + o * 0.4), dy = Math.cos(a + o * 0.4); c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + dx * l, sy + dy * l); c.stroke(); }
          c.restore();
        }
      }
    }
    /* the sentry's eye in its socket: a glossy eyeball (its white drawn once, cached) whose iris follows the
       stickman, a highlight fixed to the light, and armoured lids, a little lowered, that close when it blinks */
    function eyeLive(c, i, t) {
      const cs = V.cs, x = cx(i), y = cy(i), rx = cs * 0.29, ry = cs * 0.215, M = EYE_LOOK;
      cached(c, "eye" + i, x - rx - 2, y - ry - 2, x + rx + 2, y + ry + 2, function (x2) {
        const g = x2.createRadialGradient(x - rx * 0.3, y - ry * 0.45, 0, x, y, rx * 1.15);
        for (const s of M.sclera) g.addColorStop(s[0], s[1]);
        x2.fillStyle = g; x2.beginPath(); x2.ellipse(x, y, rx, ry, 0, 0, TAU); x2.fill();
      });
      const f = V.figAt ? V.figAt() : null, fx = f ? f.dx : x, fy = f ? f.dy : y, an = Math.atan2(fy - y, fx - x), dd = Math.min(cs * 0.1, Math.hypot(fx - x, fy - y) * 0.12);
      const ix = x + Math.cos(an) * dd, iy = y + Math.sin(an) * dd * 0.8, ir = cs * 0.125;
      c.save(); c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.clip();
      const g = c.createRadialGradient(ix - ir * 0.2, iy - ir * 0.25, 0, ix, iy, ir);
      g.addColorStop(0, "#9BE0FF"); g.addColorStop(0.45, M.iris); g.addColorStop(1, M.irisDark);
      c.fillStyle = g; c.beginPath(); c.arc(ix, iy, ir, 0, TAU); c.fill();
      c.strokeStyle = "rgba(4,30,60,.7)"; c.lineWidth = Math.max(0.6, cs * 0.014); c.stroke();
      c.fillStyle = M.pupil; c.beginPath(); c.arc(ix, iy, ir * 0.45, 0, TAU); c.fill();
      c.fillStyle = M.spec; c.beginPath(); c.ellipse(x - rx * 0.32, y - ry * 0.38, cs * 0.04, cs * 0.028, -0.4, 0, TAU); c.fill();
      c.fillStyle = "rgba(255,255,255,.6)"; c.beginPath(); c.arc(ix + ir * 0.35, iy + ir * 0.3, ir * 0.12, 0, TAU); c.fill();
      /* the lids: blink every few seconds (none with reduced motion) */
      const q = ((t * 0.45 + i * 0.37) % 4 + 4) % 4, bl = RM || q > 0.2 ? 0 : Math.sin(Math.PI * q / 0.2);
      const up = y - ry + 2 * ry * (0.14 + 0.36 * bl), lo = y + ry - 2 * ry * (0.07 + 0.43 * bl);
      const lid = function (yy, edge, s) {
        c.beginPath(); c.moveTo(x - rx - 1, edge); c.lineTo(x + rx + 1, edge); c.lineTo(x + rx + 1, y); c.quadraticCurveTo(x, 2 * yy - y, x - rx - 1, y); c.closePath();
        c.fillStyle = vGrad(c, s < 0 ? y - ry : y, s < 0 ? y : y + ry, M.lid); c.fill();
        c.strokeStyle = M.lash; c.lineWidth = Math.max(0.8, cs * 0.02); c.beginPath(); c.moveTo(x + rx + 1, y); c.quadraticCurveTo(x, 2 * yy - y, x - rx - 1, y); c.stroke();
      };
      lid(up, y - ry - 1, -1); lid(lo, y + ry + 1, 1);
      c.restore();
    }
    /* the sentry's sight: its row and column, cell by cell, tinted (as clearly as the flat tint was), a soft band of
       light hanging down the middle at the stickman's depth, and a slow brighter sweep running out from the eye */
    function drawSight(c, t) {
      const L = V.L, vs = V.vs, cs = V.cs, M = EYE_LOOK;
      if (!L.eyes.length) return;
      c.save(); clipFloor(c);
      for (const e of L.eyes) {
        for (let d = 0; d < 4; d++) {
          const run = [];
          for (let x = L.nb[e * 4 + d]; x >= 0 && !R.solid(L, vs, x); x = L.nb[x * 4 + d]) run.push(x);
          if (!run.length) continue;
          c.fillStyle = "rgba(" + M.scan + ",.17)";
          for (const s of run) c.fillRect(V.ox + (s % L.W) * cs, V.oy + ((s / L.W) | 0) * cs, cs, cs);
          const x0 = cx(e) + DX[d] * cs / 2, y0 = cy(e) + DY[d] * cs / 2, last = run[run.length - 1], x1 = cx(last) + DX[d] * cs / 2, y1 = cy(last) + DY[d] * cs / 2;
          const hw = cs * 0.3, hz = DX[d] !== 0, bx = Math.min(x0, x1), by = Math.min(y0, y1);
          const band = function (a) {
            return hz ? lGrad(c, 0, y0 - hw, 0, y0 + hw, [[0, "rgba(" + M.scan + ",0)"], [0.5, "rgba(" + M.scan + "," + a + ")"], [1, "rgba(" + M.scan + ",0)"]])
              : lGrad(c, x0 - hw, 0, x0 + hw, 0, [[0, "rgba(" + M.scan + ",0)"], [0.5, "rgba(" + M.scan + "," + a + ")"], [1, "rgba(" + M.scan + ",0)"]]);
          };
          c.save(); atDepth(c, STAND);
          c.fillStyle = band(0.28);
          hz ? c.fillRect(bx, y0 - hw, Math.abs(x1 - x0), 2 * hw) : c.fillRect(x0 - hw, by, 2 * hw, Math.abs(y1 - y0));
          if (!RM) {
            /* the sweep: a soft-ended pulse of light running out along the band, clipped to it */
            const n = run.length, u = ((t * 0.9 + e * 0.13) % (n + 1.5)) - 0.5, sx = x0 + DX[d] * u * cs, sy = y0 + DY[d] * u * cs, l = cs * 0.9;
            c.beginPath(); hz ? c.rect(bx, y0 - hw, Math.abs(x1 - x0), 2 * hw) : c.rect(x0 - hw, by, 2 * hw, Math.abs(y1 - y0)); c.clip();
            c.globalCompositeOperation = "lighter";
            c.fillStyle = lGrad(c, sx - DX[d] * l, sy - DY[d] * l, sx, sy, [[0, "rgba(" + M.scan + ",0)"], [0.8, "rgba(" + M.scan + ",.3)"], [1, "rgba(" + M.scan + ",0)"]]);
            hz ? c.fillRect(Math.min(sx, sx - DX[d] * l), y0 - hw * 0.7, l, hw * 1.4) : c.fillRect(x0 - hw * 0.7, Math.min(sy, sy - DY[d] * l), hw * 1.4, l);
          }
          c.restore();
        }
      }
      c.restore();
    }
    /* the warded wall's rune circle breathing slowly with light (its glow drawn once, cached; added over its top) */
    function wardLive(c, i, t) {
      const cs = V.cs, x = cx(i), y = cy(i), M = WARD_LOOK, a = RM ? 0.55 : 0.4 + 0.3 * (0.5 + 0.5 * Math.sin(t * 1.3 + i * 0.9));
      c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = a;
      cached(c, "ward" + i, x - cs * 0.55, y - cs * 0.55, x + cs * 0.55, y + cs * 0.55, function (x2) {
        x2.strokeStyle = "rgba(" + M.rune + ",.9)"; x2.lineWidth = Math.max(1, cs * 0.03);
        x2.shadowColor = "rgba(" + M.glow + ",1)"; x2.shadowBlur = cs * 0.16 * V.dpr;
        x2.beginPath(); x2.arc(x, y, cs * 0.3, 0, TAU); x2.stroke();
        x2.beginPath(); x2.moveTo(x, y - cs * 0.17); x2.lineTo(x + cs * 0.17, y); x2.lineTo(x, y + cs * 0.17); x2.lineTo(x - cs * 0.17, y); x2.closePath(); x2.stroke();
      });
      c.restore();
    }
    /* the one-way wall's chevrons: light flowing along them, the way they point */
    function owLive(c, i, t) {
      const cs = V.cs, x = cx(i), y = cy(i), d = V.L.aux[i];
      c.save(); c.globalCompositeOperation = "lighter"; c.lineCap = "round"; c.lineJoin = "round"; c.lineWidth = cs * 0.05;
      for (let j = 0; j < 3; j++) {
        const ph = ((t * 0.9 - j / 3) % 1 + 1) % 1, a = RM ? 0.55 : 0.2 + 0.8 * Math.pow(1 - ph, 2.5);
        c.strokeStyle = "rgba(" + OW_LOOK.glow + "," + a + ")"; c.beginPath(); chevron(c, x, y, d, cs, j); c.stroke();
      }
      c.restore();
    }
    /* the portal's vortex: arms of light swirling in towards its dark middle and motes drifting in along them. Twins
       share one rotation, so a pair turns as one */
    function portalLive(c, i, t) {
      const cs = V.cs, x = cx(i), y = cy(i), Po = OB.portal, ri = Po.ri * cs, aux = V.L.aux[i], ph = (RM ? 0.6 : t * 1.5) * (aux ? -1 : 1);
      c.save(); atDepth(c, Po.z); c.beginPath(); c.arc(x, y, ri, 0, TAU); c.clip();
      c.globalCompositeOperation = "lighter"; c.lineCap = "round";
      for (let j = 0; j < 3; j++) {
        c.beginPath();
        for (let s = 0; s <= 10; s++) { const k = s / 10, rr2 = ri * (0.12 + 0.85 * k), a = ph + j * TAU / 3 + k * 2.4 * (aux ? -1 : 1); s ? c.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2) : c.moveTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); }
        c.strokeStyle = "rgba(" + PORTAL_LOOK.swirl + ",.55)"; c.lineWidth = cs * 0.035; c.stroke();
      }
      if (!RM) for (let j = 0; j < 5; j++) {
        const k = ((t * 0.5 + j / 5) % 1), rr2 = ri * (1 - k) * 0.95, a = ph * 1.4 + j * 1.3 + k * 3 * (aux ? -1 : 1);
        c.fillStyle = "rgba(240,224,255," + (0.9 * Math.sin(Math.PI * k)) + ")"; c.beginPath(); c.arc(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2, cs * 0.022, 0, TAU); c.fill();
      }
      c.restore();
    }
    /* the switch's button: a dome in the colour of the blocks that are solid now (drawn once per state, cached),
       sinking into its socket for a moment when the switch fires */
    function switchLive(c, i) {
      const cs = V.cs, x = cx(i), y = cy(i), Sw = OB.swtch, r = Sw.dome * cs, z = Sw.z - 0.02, col = V.vs.sw ? COL.blue : COL.red;
      const u = RM ? 1 : clamp((V.time - V.swT) / Sw.sinkT, 0, 1), sink = Math.sin(Math.PI * u) * Sw.sink, p0 = proj(x, y, z), p1 = proj(x, y, z + sink);
      c.save(); c.translate(p1[0] - p0[0], p1[1] - p0[1]);
      cached(c, "dome" + i, p0[0] - r * 1.4, p0[1] - r * 1.4, p0[0] + r * 1.4, p0[1] + r * 1.4, function (x2) {
        x2.save(); atDepth(x2, z);
        x2.fillStyle = "rgba(10,14,20,.5)"; x2.beginPath(); x2.arc(x + r * 0.12, y + r * 0.16, r, 0, TAU); x2.fill();
        const g = x2.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x, y, r * 1.05);
        g.addColorStop(0, "#FFFFFF"); g.addColorStop(0.25, col); g.addColorStop(1, "rgba(20,10,30,.95)");
        x2.fillStyle = col; x2.beginPath(); x2.arc(x, y, r, 0, TAU); x2.fill(); x2.globalAlpha = 0.85; x2.fillStyle = g; x2.fill(); x2.globalAlpha = 1;
        x2.strokeStyle = "rgba(20,10,30,.6)"; x2.lineWidth = Math.max(0.6, cs * 0.014); x2.stroke();
        x2.restore();
      });
      c.restore();
    }
    /* goo, alive: its highlight wobbling, a couple of bubbles slowly swelling and popping */
    function gooLive(c, i, t) {
      if (RM) return;
      const cs = V.cs, x = cx(i), y = cy(i), r = seeded(i * 5 + 2);
      c.save(); atDepth(c, OB.goo.z);
      const w = 1 + 0.12 * Math.sin(t * 2.3 + i);
      c.fillStyle = "rgba(255,255,255,.5)"; c.beginPath(); c.ellipse(x - cs * 0.12, y - cs * 0.11, cs * 0.06 * w, cs * 0.028 / w, -0.5, 0, TAU); c.fill();
      for (let j = 0; j < 2; j++) {
        const bx = x + (r() - 0.3) * cs * 0.36, by = y + (r() - 0.35) * cs * 0.32, per = 2.4 + r() * 1.4, k = ((t + r() * per) % per) / per;
        if (k < 0.85) {
          const br = cs * 0.05 * smooth(k / 0.85);
          c.fillStyle = "rgba(10,120,40,.5)"; c.beginPath(); c.arc(bx + br * 0.2, by + br * 0.2, br, 0, TAU); c.fill();
          c.fillStyle = GOO_LOOK.bubble; c.beginPath(); c.arc(bx, by, br, 0, TAU); c.fill();
          c.fillStyle = "rgba(255,255,255,.9)"; c.beginPath(); c.arc(bx - br * 0.35, by - br * 0.35, br * 0.3, 0, TAU); c.fill();
        } else {
          const q = (k - 0.85) / 0.15;
          c.strokeStyle = "rgba(214,255,226," + (1 - q) + ")"; c.lineWidth = Math.max(0.6, cs * 0.012); c.beginPath(); c.arc(bx, by, cs * (0.05 + 0.05 * q), 0, TAU); c.stroke();
        }
      }
      c.restore();
    }
    /* the null field's shimmer: a faint band of light drifting down through its sheet */
    function nullLive(c, i, t) {
      if (RM) return;
      const cs = V.cs, X = cx(i) - cs / 2, Y = cy(i) - cs / 2, k = ((t * 0.45 + i * 0.29) % 1), yy = Y + cs * (-0.2 + 1.4 * k);
      c.save(); atDepth(c, OB.nul.z); c.beginPath(); c.rect(X + cs * 0.07, Y + cs * 0.07, cs * 0.86, cs * 0.86); c.clip();
      c.fillStyle = lGrad(c, 0, yy - cs * 0.12, 0, yy + cs * 0.12, [[0, "rgba(255,255,255,0)"], [0.5, "rgba(255,255,255,.3)"], [1, "rgba(255,255,255,0)"]]);
      c.fillRect(X, yy - cs * 0.12, cs, cs * 0.24); c.restore();
    }
    /* the magnet's field: soft pulses of blue running out along the floor from each of its open sides */
    function fieldLive(c, i, t) {
      const L = V.L, cs = V.cs, x = cx(i), y = cy(i), rgb = MAGNET_LOOK.field;
      c.save(); atDepth(c, OB.field.z); c.lineCap = "round";
      for (let d = 0; d < 4; d++) {
        const n = L.nb[i * 4 + d]; if (n < 0 || R.solid(L, V.vs, n)) continue;
        const ex = x + DX[d] * cs / 2, ey = y + DY[d] * cs / 2, a0 = angOf(d);
        for (let j = 0; j < 3; j++) {
          const k = RM ? (j + 1) / 4 : ((t * 0.7 + j / 3) % 1), rad = cs * (0.12 + 0.95 * k), a = RM ? 0.4 : Math.sin(Math.PI * k) * 0.75;
          c.strokeStyle = "rgba(" + rgb + "," + a * 0.55 + ")"; c.lineWidth = cs * 0.06; c.beginPath(); c.arc(ex, ey, rad, a0 - 0.7, a0 + 0.7); c.stroke();
          c.save(); c.globalCompositeOperation = "lighter"; c.strokeStyle = "rgba(170,196,255," + a * 0.6 + ")"; c.lineWidth = cs * 0.02; c.stroke(); c.restore();
        }
      }
      c.restore();
    }
    /* below the trail (see "the obstacles") */
    function drawUnder(c, t) {
      const L = V.L;
      c.save(); clipFloor(c);
      for (let i = 0; i < L.N; i++) {
        const k = L.kind[i];
        if (k === T.PORTAL) portalLive(c, i, t);
        else if (k === T.SWITCH) switchLive(c, i);
        else if (k === T.GOO) gooLive(c, i, t);
        else if (k === T.NULL) nullLive(c, i, t);
        else if (k === T.MAGNET) fieldLive(c, i, t);
      }
      c.restore();
    }
    /* over the trail: what stands at or above the stickman's depth, back to front, then the blocks' live tops and the
       chest */
    function drawOver(c, t) {
      const L = V.L, vs = V.vs;
      c.save(); clipFloor(c);
      for (let i = 0; i < L.N; i++) {
        const k = L.kind[i];
        if (k === T.LASER || k === T.PULSE) laserLive(c, i, t);
        else if (k === T.KEY && !vs.key) keyLive(c, i, t);
        else if (k === T.GEM && !(vs.gems >>> L.gemIdx[i] & 1)) gemLive(c, i, t);
      }
      for (let s = 0; s < L.saws.length; s++) {
        let px, py;
        if (V.sawShow) {
          const a = V.sawShow.from[s], b = V.sawShow.to[s], u = V.sawShow.u;
          px = cx(a) + (cx(b) - cx(a)) * u; py = cy(a) + (cy(b) - cy(a)) * u;
        } else { const p = R.sawPos(L, L.saws[s], vs.t); px = cx(p); py = cy(p); }
        sawLive(c, px, py, t);
      }
      c.restore();
      for (let i = 0; i < L.N; i++) {
        const k = L.kind[i];
        if (k === T.EYE) eyeLive(c, i, t);
        else if (k === T.WARD) wardLive(c, i, t);
        else if (k === T.OW) owLive(c, i, t);
        else if (k === T.CHEST) drawChest(c, i, R.chestOpen(L, vs), V.won, L.gems.length - R.popcount(vs.gems), t);
      }
    }
    /* the trail, painted on the floor (drawn by drawDynamic) */
    function drawTrail(c) {
      const L = V.L, vs = V.vs, cs = V.cs, ox = V.ox, oy = V.oy;
      /* the trail: paint on the floor of every painted cell (and the joins between neighbours) in one path, filled
         once. It lies on the floor, down where the walls' faces end, so it is seen only where the floor is: inside the
         floor's footprint at the walls' tops (clipFloor: the tops in front hide it) and where the floor itself shows
         deep down (clipDeep: the faces hide it), as the floor is, under everything standing there (V.cacheUp, then
         the live parts). Its colour (COL.trail) is a pale blue-white, so the white stickman stands out on it */
      c.save(); clipDeep(c); atDepth(c, 1);
      c.fillStyle = COL.trail;
      const inset = cs * 0.08;
      c.beginPath();
      let anyTrail = false;
      for (const i of L.cells) {
        if (!R.painted(L, vs, i)) continue;
        anyTrail = true;
        const x = i % L.W, y = (i / L.W) | 0, age = V.paintT[i] !== undefined ? clamp((V.time - V.paintT[i]) / 0.18, 0, 1) : 1;
        const g = inset + (1 - easeOut(age)) * cs * 0.3;
        rrPath(c, ox + x * cs + g, oy + y * cs + g, cs - 2 * g, cs - 2 * g, cs * 0.16);
        if (age < 1) continue;
        for (const d of [1, 2]) {
          const n = L.nb[i * 4 + d];
          if (n >= 0 && R.painted(L, vs, n) && (V.paintT[n] === undefined || V.time - V.paintT[n] > 0.18)) {
            const rj = cs * 0.17;   /* past the rounded corners on both sides, so the join has no notches */
            if (d === 1) c.rect(ox + x * cs + cs - inset - rj, oy + y * cs + inset, (inset + rj) * 2, cs - 2 * inset);
            else c.rect(ox + x * cs + inset, oy + y * cs + cs - inset - rj, cs - 2 * inset, (inset + rj) * 2);
          }
        }
      }
      if (anyTrail) c.fill("nonzero");
      c.restore();
    }
    /* for tools/test-render.js, which has no canvas: the floor's outline built into sink (a stand-in for Path2D) and
       kept as the floor's footprint, then the trail drawn on c (a stand-in for a 2D context), exactly as a frame
       draws them */
    V.testTrail = function (c, sink) { floorOutline(sink); V.floorPath = sink; drawTrail(c); };
    function drawDynamic(c, t) {
      drawTrail(c);
      /* what is cut into the floor or stands on it, over the paint (see staticUp), then the live parts */
      if (V.cacheUp) c.drawImage(V.cacheUp, V.cacheX, V.cacheY, V.cacheUp.width / V.dpr, V.cacheUp.height / V.dpr);
      drawUnder(c, t);
      drawSight(c, t);
      drawOver(c, t);
    }
    /* the gem (see T.GEM): an ink diamond and the faceted gradient inside it, s its half height, at the origin */
    function gemIcon(c, s) {
      c.fillStyle = COL.ink; c.beginPath(); c.moveTo(0, -s * 1.35); c.lineTo(s * 1.05, 0); c.lineTo(0, s * 1.35); c.lineTo(-s * 1.05, 0); c.closePath(); c.fill();
      const g = c.createLinearGradient(-s, -s, s, s); g.addColorStop(0, "#FF9F1A"); g.addColorStop(0.5, COL.gem); g.addColorStop(1, "#19E3E3");
      c.fillStyle = g; c.beginPath(); c.moveTo(0, -s); c.lineTo(s * 0.72, 0); c.lineTo(0, s); c.lineTo(-s * 0.72, 0); c.closePath(); c.fill();
    }
    /* ---------- the chest ----------
       A box standing on the floor of its cell (CHEST_BOX, CHEST), drawn the way buildCache draws the walls: every point
       at depth z down the walls is scaled about the vanishing point by depthScale, so a chest leans like the walls round
       it, differently on the left of the maze than on the right; a side face shows only if it turns towards the
       vanishing point; faces are shaded by which way they face, lit from the top left, with lit bevels and dark seams;
       and a soft shadow falls on the floor to the bottom right. It is seen through the floor's footprint only (as the
       trail and the stickman are), so the walls' tops in front of it hide its foot as they hide the floor. Its body
       is cached (see chestCached); only the glow, glints, the badge and the opening lid are drawn every frame. */
    const CB = CHEST_BOX;
    /* where a point of the grid (x, y, css px) at depth z draws */
    function proj(x, y, z) { const s = depthScale(V, z); return [V.vpx + (x - V.vpx) * s, V.vpy + (y - V.vpy) * s]; }
    /* the chest in cell i: its middle (x, y on the grid), the body's and the lid's footprints, the lid's size (lw, ld)
       and thickness (tH, px), and px per unit of depth (k: a wall's height, as on the middle row) */
    function chestGeo(i) {
      const cs = V.cs, x = cx(i), y = cy(i), hw = CB.w * cs / 2, hd = CB.d * cs / 2, o = CB.lip * cs, k = WALL_H * cs;
      return {
        i: i, cs: cs, x: x, y: y, k: k, lw: 2 * (hw + o), ld: 2 * (hd + o), tH: (CB.rim - CB.top) * k,
        body: { x0: x - hw, y0: y - hd, x1: x + hw, y1: y + hd, r: CB.r * cs },
        lid: { x0: x - hw - o, y0: y - hd - o, x1: x + hw + o, y1: y + hd + o, r: (CB.r + 0.02) * cs }
      };
    }
    /* a point of the lid, swung open th about its hinge (its back bottom edge): x across, a forward from the hinge, b up
       from its underside */
    function lidPt(G, th, x, a, b) {
      const y = G.lid.y0 + a * Math.cos(th) - b * Math.sin(th), h = a * Math.sin(th) + b * Math.cos(th);
      return proj(x, y, CB.rim - h / G.k);
    }
    /* the transform that takes the lid's own frame (u across from its left, v forward from its back, css px) to the
       screen, on its top (b = tH) or its underside (b = 0). Affine from three corners: across a lid, perspective's
       foreshortening is far below a pixel */
    function lidXf(G, th, b) {
      const l = G.lid, O = lidPt(G, th, l.x0, 0, b), U = lidPt(G, th, l.x1, 0, b), W = lidPt(G, th, l.x0, G.ld, b);
      return [(U[0] - O[0]) / G.lw, (U[1] - O[1]) / G.lw, (W[0] - O[0]) / G.ld, (W[1] - O[1]) / G.ld, O[0], O[1]];
    }
    /* ---------- the shared 3D drawing ----------
       The chest's craft, used by it and by every obstacle (see "the obstacles" below) */
    /* seen only through the floor's footprint (at the walls' tops), so the tops in front hide whatever is behind them */
    function clipFloor(c) { if (V.floorPath) { c.translate(V.ox, V.oy); c.clip(V.floorPath); c.translate(-V.ox, -V.oy); } }
    /* only where the floor itself is seen, deep down: for what lies flat on the floor (a shadow, a puddle, a plate, the
       trail), so it never lands on a wall's face, nor on a wall's top in front of it (it is inside clipFloor too) */
    function clipDeep(c) {
      if (!V.floorPath) return;
      clipFloor(c);
      const s = depthScale(V, 1);
      c.translate(V.vpx + (V.ox - V.vpx) * s, V.vpy + (V.oy - V.vpy) * s); c.scale(s, s); c.clip(V.floorPath);
      c.scale(1 / s, 1 / s); c.translate(-(V.vpx + (V.ox - V.vpx) * s), -(V.vpy + (V.oy - V.vpy) * s));
    }
    /* draws what follows flat at depth z: a uniform scale about the vanishing point (see proj), so a shape drawn on the
       grid lands where it is seen that far down */
    function atDepth(c, z) { const s = depthScale(V, z); c.translate(V.vpx, V.vpy); c.scale(s, s); c.translate(-V.vpx, -V.vpy); }
    /* a face's colour (see CHEST.wood): a mix of the front, lit and shaded faces' by its normal, at its top (k 0) or foot */
    function faceTone(M, nx, ny, k) {
      const wf = Math.max(0, ny), wl = Math.max(0, -nx), ws = Math.max(0, nx), wt = wf + wl + ws || 1;
      return "rgb(" + [0, 1, 2].map(function (j) { return Math.round((M.front[k][j] * wf + M.lit[k][j] * wl + M.shaded[k][j] * ws) / wt); }).join(",") + ")";
    }
    /* a small 3D facet's colour from its normal n (x, y on the grid, z up towards the viewer): how much it faces the
       light (above, to the top left), from F[0] (turned away) to F[1] (facing it); a: alpha */
    const LIGHT = (function () { const v = [-0.42, -0.52, 0.74], l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; })();
    function facetTone(F, n, a) {
      const l = Math.hypot(n[0], n[1], n[2]) || 1, d = (n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) / l, k = clamp((d + 0.3) / 1.25, 0, 1);
      const rgb = [0, 1, 2].map(function (j) { return Math.round(F[0][j] + (F[1][j] - F[0][j]) * k); }).join(",");
      return a === undefined ? "rgb(" + rgb + ")" : "rgba(" + rgb + "," + a + ")";
    }
    /* whether a facet with normal n (as facetTone's) at the point (x, y, depth z) turns towards the viewer. The view is
       a perspective from straight above the vanishing point, as high over the walls' tops as the vanishing point is
       below the maze's middle (so a wall's height drawn there is WALL_H cells, see wallView): the walls' own rule
       (a face shows if it turns towards the vanishing point), in 3D */
    function sees(n, x, y, z) {
      const k = WALL_H * V.cs, hc = V.vpy - (V.oy + V.L.H * V.cs / 2);
      return n[0] * (V.vpx - x) + n[1] * (V.vpy - y) + n[2] * (hc + z * k) > 0;
    }
    function poly(c, q) { c.beginPath(); c.moveTo(q[0][0], q[0][1]); for (let j = 1; j < q.length; j++) c.lineTo(q[j][0], q[j][1]); c.closePath(); }
    /* points [x, y, depth] put through proj */
    function projAll(p) { return p.map(function (q) { return proj(q[0], q[1], q[2]); }); }
    /* a face q (top edge q0 -> q1, foot q2 -> q3), shaded from its top to its foot */
    function drawFace(c, q, M, nx, ny) {
      c.fillStyle = lGrad(c, (q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2, (q[2][0] + q[3][0]) / 2, (q[2][1] + q[3][1]) / 2, [[0, faceTone(M, nx, ny, 0)], [1, faceTone(M, nx, ny, 1)]]);
      poly(c, q); c.fill();
    }
    /* the part of a face q from a to b across it and v0 to v1 down it (shares) */
    function subFace(q, a, b, v0, v1) {
      const L = function (p, r, s) { return [p[0] + (r[0] - p[0]) * s, p[1] + (r[1] - p[1]) * s]; };
      const t0 = L(q[0], q[1], a), t1 = L(q[0], q[1], b), f0 = L(q[3], q[2], a), f1 = L(q[3], q[2], b);
      return [L(t0, f0, v0), L(t1, f1, v0), L(t1, f1, v1), L(t0, f0, v1)];
    }
    /* a rounded rectangle's outline at depth z, as points (each corner's arc in a few pieces) */
    function rrPts(b, z) {
      const out = [], C = [[b.x1 - b.r, b.y0 + b.r, -Math.PI / 2], [b.x1 - b.r, b.y1 - b.r, 0], [b.x0 + b.r, b.y1 - b.r, Math.PI / 2], [b.x0 + b.r, b.y0 + b.r, Math.PI]];
      for (const k of C) for (let j = 0; j <= 4; j++) { const a = k[2] + j / 4 * Math.PI / 2; out.push(proj(k[0] + Math.cos(a) * b.r, k[1] + Math.sin(a) * b.r, z)); }
      return out;
    }
    /* the convex hull of points (monotone chain): the outline of a box between two depths */
    function hull(p) {
      p = p.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
      const cr = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }, lo = [], hi = [];
      for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
      for (let j = p.length - 1; j >= 0; j--) { const q = p[j]; while (hi.length > 1 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
      return lo.slice(0, -1).concat(hi.slice(0, -1));
    }
    /* a lit edge along the top and left of a rounded rectangle and a dark seam along its bottom and right, inside it
       (as the walls' tops get theirs): each is the shape less itself moved e towards the other corner */
    function edges(c, x, y, w, h, r, e, lit, dark) {
      c.save(); rr(c, x, y, w, h, r); c.clip();
      for (const s of [1, -1]) {
        c.beginPath(); c.rect(x - w, y - h, w * 3, h * 3); rrAdd(c, x + s * e, y + s * e, w, h, r);
        c.fillStyle = s > 0 ? lit : dark; c.fill("evenodd");
      }
      c.restore();
    }
    /* soft shadows cast on the floor (depth z) by something standing on it, its foot the rounded rectangle b on the
       grid: one per layer [offset, blur (cells), colour], cast to the bottom right, away from the light. Each is the
       shadow of the foot drawn far off to the left, so only the shadow lands */
    function castShadow(c, b, z, layers) {
      const s = depthScale(V, z), a = proj(b.x0, b.y0, z), cs = V.cs, dpr = V.dpr, BIG = V.w + V.h + 64 * cs;
      c.save(); c.fillStyle = "#000";
      for (const L of layers) {
        c.shadowColor = L[2]; c.shadowBlur = cs * L[1] * dpr; c.shadowOffsetX = (BIG + cs * L[0]) * dpr; c.shadowOffsetY = cs * L[0] * dpr;
        rr(c, a[0] - BIG, a[1], (b.x1 - b.x0) * s, (b.y1 - b.y0) * s, b.r * s); c.fill();
      }
      c.restore();
    }
    /* the chest's (and every block standing on the floor's): a tight shadow right at its foot and the walls' soft one */
    const FOOT_SHADOW = [[0.02, 0.06, CHEST.contact], [0.07, 0.17, MAZE.shade]];
    /* a box with rounded corners, b on the grid, from depth z0 (its top) down to z1 (its foot), in the material M (faces
       as MAZE's). Its outline is the hull of its rounded top and foot; inside it, the faces that turn towards the
       vanishing point (the front always, a side only off the maze's middle), each shaded for its facing; deco(q, nx, ny)
       then draws on each face. Returns the outline */
    function extrudeRR(c, b, z0, z1, M, deco) {
      const P = proj, h = hull(rrPts(b, z0).concat(rrPts(b, z1)));
      c.save(); poly(c, h); c.fillStyle = faceTone(M, 0, 1, 1); c.fill(); c.clip();
      const faces = [];
      if (V.vpx < b.x0) faces.push([-1, 0, [P(b.x0, b.y0, z0), P(b.x0, b.y1, z0), P(b.x0, b.y1, z1), P(b.x0, b.y0, z1)]]);
      if (V.vpx > b.x1) faces.push([1, 0, [P(b.x1, b.y1, z0), P(b.x1, b.y0, z0), P(b.x1, b.y0, z1), P(b.x1, b.y1, z1)]]);
      if (V.vpy > b.y1) faces.push([0, 1, [P(b.x0, b.y1, z0), P(b.x1, b.y1, z0), P(b.x1, b.y1, z1), P(b.x0, b.y1, z1)]]);
      for (const f of faces) { drawFace(c, f[2], M, f[0], f[1]); if (deco) deco(f[2], f[0], f[1]); }
      c.restore();
      return h;
    }
    /* the round side of a cylinder (centre x, y on the grid, radius r) from depth z0 down to z1: the hull of its top and
       foot, lit on the left, in shade on the right, darker towards its foot. Returns the outline */
    function cylSide(c, x, y, r, z0, z1, M) {
      const pts = [];
      for (const z of [z0, z1]) for (let j = 0; j < 24; j++) { const a = j / 24 * TAU; pts.push(proj(x + Math.cos(a) * r, y + Math.sin(a) * r, z)); }
      const h = hull(pts), a0 = proj(x - r, y, z0), a1 = proj(x + r, y, z0), t = proj(x, y + r, z0), f = proj(x, y + r, z1);
      poly(c, h);
      c.fillStyle = lGrad(c, a0[0], 0, a1[0], 0, [[0, faceTone(M, -1, 0, 0)], [0.4, faceTone(M, 0, 1, 0)], [1, faceTone(M, 1, 0, 1)]]); c.fill();
      c.fillStyle = lGrad(c, 0, t[1], 0, f[1], [[0, "rgba(20,26,34,0)"], [1, "rgba(20,26,34,.28)"]]); c.fill();
      return h;
    }
    /* something drawn once into a canvas of its own (on whole device pixels, like buildCache's), covering x0..x1,
       y0..y1 (css px), and redrawn only when the layout or the grid changes (V.cacheKey); fn(ctx) draws it */
    function cached(c, id, x0, y0, x1, y1, fn) {
      const dpr = V.dpr, key = V.cacheKey + "|" + V.w + "|" + V.h;
      let e = V.sprites[id];
      if (!e || e.k !== key) {
        const bx = Math.floor(x0 * dpr) / dpr, by = Math.floor(y0 * dpr) / dpr;
        const cv2 = (e && e.cv) || document.createElement("canvas"), w = Math.max(1, Math.ceil((x1 - bx) * dpr)), h = Math.max(1, Math.ceil((y1 - by) * dpr));
        if (cv2.width !== w || cv2.height !== h) { cv2.width = w; cv2.height = h; }
        const x = cv2.getContext("2d");
        x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h);
        x.setTransform(dpr, 0, 0, dpr, -bx * dpr, -by * dpr);
        x.save(); fn(x); x.restore();
        e = V.sprites[id] = { k: key, cv: cv2, x: bx, y: by };
      }
      c.drawImage(e.cv, e.x, e.y, e.cv.width / dpr, e.cv.height / dpr);
    }
    /* the box a cell's contents can draw in: the cell from the walls' tops (depth z0) to the floor (z1), and a margin m */
    function cellBox(i, m, z0, z1) {
      const cs = V.cs, x = cx(i), y = cy(i);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const z of [z0 === undefined ? 0 : z0, z1 === undefined ? 1 : z1]) for (const p of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const q = proj(x + p[0] * cs / 2, y + p[1] * cs / 2, z);
        x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]);
      }
      return [x0 - m, y0 - m, x1 + m, y1 + m];
    }
    /* a soft round shadow under something hovering (a blurred disc drawn once per view, scaled to an ellipse), at
       (x, y) on the floor, rx by ry px, darkness a */
    function blob(c, x, y, rx, ry, a) {
      if (!V.blob) {
        const b = V.blob = document.createElement("canvas"); b.width = b.height = 64;
        const x2 = b.getContext("2d"), g = x2.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, "rgba(46,56,70,1)"); g.addColorStop(0.45, "rgba(46,56,70,.6)"); g.addColorStop(1, "rgba(46,56,70,0)");
        x2.fillStyle = g; x2.fillRect(0, 0, 64, 64);
      }
      if (a <= 0.004) return;
      c.save(); c.globalAlpha = a; c.drawImage(V.blob, x - rx, y - ry, rx * 2, ry * 2); c.restore();
    }
    /* the chest's soft shadows on the floor */
    function chestShadow(c, G) { castShadow(c, G.body, 1, FOOT_SHADOW); }
    /* the body: a box from the floor up to the rim (extrudeRR), with a plank seam along each face it shows, and the
       gold bands and the hasp down the front */
    function chestBody(c, G) {
      const b = G.body, l = G.lid, cs = G.cs, lw = Math.max(0.6, cs * 0.016);
      const h = extrudeRR(c, b, CB.rim, 1, CHEST.wood, function (q, nx, ny) {
        /* a plank seam halfway down, and a soft darkening into the floor */
        const m = subFace(q, 0, 1, 0.5, 0.5);
        c.strokeStyle = CHEST.plank; c.lineWidth = lw; c.beginPath(); c.moveTo(m[0][0], m[0][1]); c.lineTo(m[1][0], m[1][1]); c.stroke();
        if (ny) {
          /* down the front: the lid's bands (where they wrap over its front edge) and the hasp under the lock */
          const fr = function (x) { return (x - b.x0) / (b.x1 - b.x0); };
          for (const u of CB.bands) {
            const bx = l.x0 + G.lw * u, bw = G.lw * CB.band / 2, s = subFace(q, fr(bx - bw), fr(bx + bw), 0, 1);
            drawFace(c, s, CHEST.goldFace, 0, 1);
            c.strokeStyle = CHEST.goldEdge; c.lineWidth = lw; c.beginPath(); c.moveTo(s[0][0], s[0][1]); c.lineTo(s[3][0], s[3][1]); c.stroke();
            c.strokeStyle = CHEST.goldSeam; c.beginPath(); c.moveTo(s[1][0], s[1][1]); c.lineTo(s[2][0], s[2][1]); c.stroke();
          }
          const hp = subFace(q, fr(G.x - cs * 0.055), fr(G.x + cs * 0.055), 0, 0.5);
          drawFace(c, hp, CHEST.goldFace, 0, 1);
          c.fillStyle = CHEST.keyhole; poly(c, subFace(q, fr(G.x - cs * 0.018), fr(G.x + cs * 0.018), 0.14, 0.36)); c.fill();
        }
      });
      /* a faint rim, so the wood holds its shape against the pale floor */
      c.strokeStyle = CHEST.rim; c.lineWidth = 1 / V.dpr; poly(c, h); c.stroke();
    }
    /* the keyhole on the lock plate, in the lid's frame */
    function keyholePath(c, G) {
      const w = G.lw, d = G.ld, pw = w * 0.2, ph = d * 0.34, kx = w / 2, ky = d - ph * 0.6, kr = pw * 0.17;
      c.beginPath(); c.arc(kx, ky, kr, 0, TAU);
      c.moveTo(kx - kr * 0.55, ky); c.lineTo(kx + kr * 0.55, ky); c.lineTo(kx + kr * 0.85, d - ph * 0.14); c.lineTo(kx - kr * 0.85, d - ph * 0.14); c.closePath();
    }
    /* the lid's top, in its own frame (u across, v forward): domed wood with a raised panel and plank seams, two gold
       bands from back to front, a gold cap on each corner and the lock plate on its front edge; lit edges top and left,
       dark seams bottom and right */
    function chestLidTop(c, G) {
      const w = G.lw, d = G.ld, cs = G.cs, r = G.lid.r, lw = Math.max(0.6, cs * 0.016), e = Math.max(0.6, cs * 0.024);
      c.fillStyle = lGrad(c, 0, 0, w, d, CHEST.lid); rr(c, 0, 0, w, d, r); c.fill();
      c.save(); rr(c, 0, 0, w, d, r); c.clip();
      /* the raised panel, its planks running across */
      const p = Math.min(w, d) * 0.14, pr = r * 0.6;
      c.fillStyle = lGrad(c, p, p, w - p, d - p, CHEST.panel); rr(c, p, p, w - 2 * p, d - 2 * p, pr); c.fill();
      edges(c, p, p, w - 2 * p, d - 2 * p, pr, e * 0.8, CHEST.panelEdge, CHEST.seam);
      c.strokeStyle = CHEST.plank; c.lineWidth = lw; c.beginPath();
      for (const k of [1 / 3, 2 / 3]) { const y = p + (d - 2 * p) * k; c.moveTo(p, y); c.lineTo(w - p, y); }
      c.stroke();
      /* the bands */
      const bw = w * CB.band;
      for (const u of CB.bands) {
        const x = w * u - bw / 2;
        c.fillStyle = lGrad(c, x, 0, x + bw, d, CHEST.gold); c.fillRect(x, -1, bw, d + 2);
        edges(c, x, -e, bw, d + 2 * e, 0, e * 0.7, CHEST.goldEdge, CHEST.goldSeam);
        if (cs >= 22) for (const v of [0.22, 0.78]) {
          c.fillStyle = CHEST.goldSeam; c.beginPath(); c.arc(x + bw / 2 + e * 0.3, d * v + e * 0.3, bw * 0.17, 0, TAU); c.fill();
          c.fillStyle = CHEST.goldEdge; c.beginPath(); c.arc(x + bw / 2 - e * 0.15, d * v - e * 0.15, bw * 0.12, 0, TAU); c.fill();
        }
      }
      /* the corner caps: a gold triangle on each corner, its inner edge a seam */
      const cc = Math.min(w, d) * 0.26;
      for (const k of [[0, 0, 1, 1], [w, 0, -1, 1], [w, d, -1, -1], [0, d, 1, -1]]) {
        c.beginPath(); c.moveTo(k[0], k[1]); c.lineTo(k[0] + k[2] * cc, k[1]); c.lineTo(k[0], k[1] + k[3] * cc); c.closePath();
        c.fillStyle = lGrad(c, k[0], k[1], k[0] + k[2] * cc, k[1] + k[3] * cc, CHEST.gold); c.fill();
        c.strokeStyle = CHEST.goldSeam; c.lineWidth = lw;
        c.beginPath(); c.moveTo(k[0] + k[2] * cc, k[1]); c.lineTo(k[0], k[1] + k[3] * cc); c.stroke();
      }
      /* the dome: a soft highlight across the lit corner, a shade into the far one */
      c.fillStyle = lGrad(c, 0, 0, w, d, CHEST.dome); c.fillRect(0, 0, w, d);
      /* the lock plate, over the front edge */
      const pw = w * 0.2, ph = d * 0.34;
      c.beginPath(); rrAdd(c, w / 2 - pw / 2, d - ph, pw, ph + r, [pw * 0.4, pw * 0.4, 0, 0]);
      c.fillStyle = lGrad(c, w / 2 - pw / 2, d - ph, w / 2 + pw / 2, d, CHEST.gold); c.fill();
      edges(c, w / 2 - pw / 2, d - ph, pw, ph + r, pw * 0.4, e * 0.7, CHEST.goldEdge, CHEST.goldSeam);
      keyholePath(c, G); c.fillStyle = CHEST.keyhole; c.fill();
      c.restore();
      edges(c, 0, 0, w, d, r, e, MAZE.bevel, CHEST.seam);
    }
    /* the lid's underside, once it has swung open far enough to be seen: darker wood, its planks across */
    function chestLidUnder(c, G, lit) {
      const w = G.lw, d = G.ld, cs = G.cs, r = G.lid.r, p = Math.min(w, d) * 0.12, e = Math.max(0.6, cs * 0.03);
      c.fillStyle = lGrad(c, 0, 0, w, d, CHEST.under); rr(c, 0, 0, w, d, r); c.fill();
      /* its frame (the lid's rim, a lighter wood) round a recessed inner panel, the planks across it */
      c.fillStyle = lGrad(c, 0, 0, w, d, CHEST.lid); c.beginPath(); rrAdd(c, 0, 0, w, d, r); rrAdd(c, p, p, w - 2 * p, d - 2 * p, r * 0.5); c.fill("evenodd");
      edges(c, p, p, w - 2 * p, d - 2 * p, r * 0.5, e, CHEST.seam, CHEST.panelEdge);
      c.strokeStyle = CHEST.plank; c.lineWidth = Math.max(0.6, cs * 0.016); c.beginPath();
      for (const k of [1 / 3, 2 / 3]) { const y = p + (d - 2 * p) * k; c.moveTo(p, y); c.lineTo(w - p, y); }
      c.stroke();
      edges(c, 0, 0, w, d, r, e, MAZE.bevel, CHEST.seam);
      /* lit warm from the hinge by the gold below it */
      if (lit > 0.01) {
        c.save(); c.globalCompositeOperation = "lighter";
        c.fillStyle = lGrad(c, 0, 0, 0, d, [[0, "rgba(" + CHEST.glow + "," + 0.3 * lit + ")"], [0.6, "rgba(" + CHEST.glow + "," + 0.06 * lit + ")"], [1, "rgba(" + CHEST.glow + ",0)"]]);
        rr(c, 0, 0, w, d, r); c.fill(); c.restore();
      }
    }
    /* the lid, swung open th about its hinge: its underside's outline (rounding the slab's corners), its front edge and
       the side edge towards the vanishing point (with the bands and the lock plate wrapping over the front), then the
       top or, once it faces away, the underside */
    function chestLid(c, G, th, lit) {
      const l = G.lid, D = G.ld, H = G.tH, r = l.r, cs = G.cs, top = lidXf(G, th, H), bot = lidXf(G, th, 0);
      const P = function (x, a, b) { return lidPt(G, th, x, a, b); };
      c.save(); c.transform(bot[0], bot[1], bot[2], bot[3], bot[4], bot[5]);
      c.fillStyle = faceTone(CHEST.wood, 0, 1, 1); rr(c, 0, 0, G.lw, D, r); c.fill(); c.restore();
      /* the sides: a side shows towards the vanishing point, as the body's do */
      if (V.vpx < l.x0) drawFace(c, [P(l.x0, r, H), P(l.x0, D - r, H), P(l.x0, D - r, 0), P(l.x0, r, 0)], CHEST.wood, -1, 0);
      if (V.vpx > l.x1) drawFace(c, [P(l.x1, D - r, H), P(l.x1, r, H), P(l.x1, r, 0), P(l.x1, D - r, 0)], CHEST.wood, 1, 0);
      const q = [P(l.x0 + r, D, H), P(l.x1 - r, D, H), P(l.x1 - r, D, 0), P(l.x0 + r, D, 0)];
      if ((q[1][0] - q[0][0]) * (q[2][1] - q[1][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[1][0]) < 0) {
        drawFace(c, q, CHEST.wood, 0, 1);
        const fr = function (u) { return (u - r) / (G.lw - 2 * r); };
        for (const u of CB.bands) drawFace(c, subFace(q, fr(G.lw * (u - CB.band / 2)), fr(G.lw * (u + CB.band / 2)), 0, 1), CHEST.goldFace, 0, 1);
        drawFace(c, subFace(q, fr(G.lw * 0.4), fr(G.lw * 0.6), 0, 1), CHEST.goldFace, 0, 1);
      }
      if (top[0] * top[3] - top[1] * top[2] > 0) { c.save(); c.transform(top[0], top[1], top[2], top[3], top[4], top[5]); chestLidTop(c, G); c.restore(); }
      else { c.save(); c.transform(bot[0], bot[1], bot[2], bot[3], bot[4], bot[5]); chestLidUnder(c, G, lit); c.restore(); }
    }
    /* the closed chest, still: its shadow, body and lid, drawn once into a canvas of its own (on whole device pixels,
       like buildCache's) and redrawn only when the layout or the floor changes */
    function chestCached(c, G) {
      const b = cellBox(G.i, G.cs * 0.35);
      cached(c, "chest" + G.i, b[0], b[1], b[2], b[3], function (x) { clipFloor(x); chestShadow(x, G); chestBody(x, G); chestLid(x, G, 0); });
    }
    /* light, added to what is under it: a soft glow on the floor round a chest that can be opened (pulsing slowly), or
       swelling as it opens and settling */
    function chestGlow(c, G, a, r) {
      const p = proj(G.x, G.y, 1), R2 = r * depthScale(V, 1);
      c.save(); clipFloor(c); c.globalCompositeOperation = "lighter";
      const g = c.createRadialGradient(p[0], p[1], 0, p[0], p[1], R2);
      g.addColorStop(0, "rgba(" + CHEST.glow + "," + a + ")"); g.addColorStop(0.45, "rgba(" + CHEST.glow + "," + a * 0.45 + ")"); g.addColorStop(1, "rgba(" + CHEST.glow + ",0)");
      c.fillStyle = g; c.fillRect(p[0] - R2, p[1] - R2, R2 * 2, R2 * 2); c.restore();
    }
    /* a four-pointed glint */
    function glint(c, x, y, s) {
      c.beginPath(); c.moveTo(x, y - s);
      c.quadraticCurveTo(x, y, x + s, y); c.quadraticCurveTo(x, y, x, y + s); c.quadraticCurveTo(x, y, x - s, y); c.quadraticCurveTo(x, y, x, y - s);
      c.fill();
    }
    /* ready to open: light leaking out under the lid's front edge, the keyhole lit, and now and then a glint on a corner */
    function chestReady(c, G, t) {
      const cs = G.cs, l = G.lid, pulse = RM ? 0.6 : 0.5 + 0.5 * Math.sin(t * 2.4), dpr = V.dpr;
      c.save(); clipFloor(c); c.globalCompositeOperation = "lighter";
      c.shadowColor = "rgba(" + CHEST.glow + ",.9)"; c.shadowBlur = cs * (0.12 + 0.08 * pulse) * dpr;
      const a = lidPt(G, 0, l.x0 + l.r, G.ld, 0), b = lidPt(G, 0, l.x1 - l.r, G.ld, 0);
      c.strokeStyle = "rgba(" + CHEST.light + "," + (0.35 + 0.35 * pulse) + ")"; c.lineWidth = Math.max(1, cs * 0.035); c.lineCap = "round";
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
      const xf = lidXf(G, 0, G.tH);
      c.save(); c.transform(xf[0], xf[1], xf[2], xf[3], xf[4], xf[5]);
      c.fillStyle = "rgba(" + CHEST.light + "," + (0.75 + 0.25 * pulse) + ")"; keyholePath(c, G); c.fill(); c.restore();
      c.shadowBlur = 0;
      if (!RM) for (let j = 0; j < 3; j++) {
        const k = Math.pow(Math.max(0, Math.sin(t * 0.9 + j * 2.1 + G.i)), 14);
        if (k < 0.02) continue;
        const u = j === 1 ? G.lw - l.r : l.r, v = j === 2 ? G.ld - l.r : l.r, p = lidPt(G, 0, l.x0 + u, v, G.tH);
        c.fillStyle = "rgba(" + CHEST.light + "," + k + ")"; glint(c, p[0], p[1], cs * 0.13 * (0.5 + 0.5 * k));
      }
      c.restore();
    }
    /* idle: every few seconds a glint sweeps down the bands, back to front */
    function chestSweep(c, G, t) {
      if (RM) return;
      const q = ((t + G.i * 0.37) % 4.5) / 0.75;
      if (q >= 1) return;
      const w = G.lw, d = G.ld, bw = w * CB.band, v = d * (-0.3 + 1.6 * q), xf = lidXf(G, 0, G.tH);
      c.save(); clipFloor(c); c.transform(xf[0], xf[1], xf[2], xf[3], xf[4], xf[5]); c.globalCompositeOperation = "lighter";
      c.beginPath(); for (const u of CB.bands) c.rect(w * u - bw / 2, 0, bw, d); c.clip();
      c.fillStyle = lGrad(c, 0, v - d * 0.22, 0, v + d * 0.22, [[0, "rgba(" + CHEST.light + ",0)"], [0.5, "rgba(" + CHEST.light + ",.65)"], [1, "rgba(" + CHEST.light + ",0)"]]);
      c.fillRect(0, v - d * 0.22, w, d * 0.44); c.restore();
    }
    /* the gems still to take: a white pill floating over the back of the lid, with the gem and the count */
    function chestBadge(c, G, n) {
      const top = lidPt(G, 0, G.x, 0, G.tH), h = Math.max(10, G.cs * 0.36), txt = String(n), cs = G.cs;
      c.save();
      c.font = "700 " + Math.round(h * 0.72) + "px " + BADGEFONT; c.textAlign = "left"; c.textBaseline = "middle";
      const tw = c.measureText(txt).width, pad = h * 0.3, gw = h * 0.5, w = pad + gw + h * 0.16 + tw + pad * 0.9;
      const x = top[0] - w / 2, y = top[1] - h - cs * 0.04;
      c.shadowColor = CHEST.badgeShade; c.shadowBlur = h * 0.35 * V.dpr; c.shadowOffsetY = h * 0.08 * V.dpr;
      c.fillStyle = CHEST.badge; rr(c, x, y, w, h, h / 2); c.fill();
      c.shadowColor = "rgba(0,0,0,0)";
      c.save(); c.translate(x + pad + gw / 2, y + h / 2); gemIcon(c, h * 0.27); c.restore();
      c.fillStyle = COL.ink; c.fillText(txt, x + pad + gw + h * 0.16, y + h * 0.53);
      c.restore();
    }
    /* won: the lid swings open on its hinge (CB.openT s, eased; at once with reduced motion), showing the dark inside
       and the gold in it, and a shaft of light rises out of it. Drawn live: it only happens once a level */
    function chestOpening(c, G, t) {
      const cs = G.cs, b = G.body, u = RM ? 1 : clamp((V.time - V.chestOpenT) / CB.openT, 0, 1), th = CB.open * easeOut(u);
      const xf = lidXf(G, th, G.tH), shut = xf[0] * xf[3] - xf[1] * xf[2] > 0;
      /* the lid: in front of the box while its top still faces the viewer, behind it once it has swung past. Seen
         through the floor and anywhere above its hinge, where it rises over the walls behind it */
      const lid = function () {
        c.save();
        if (V.floorPath) {
          const hy = lidPt(G, 0, G.x, 0, 0)[1], p = new Path2D(V.floorPath);
          p.rect(-V.ox - 4 * cs, -V.oy - 4 * cs, V.w + 8 * cs, hy + 4 * cs);
          c.translate(V.ox, V.oy); c.clip(p); c.translate(-V.ox, -V.oy);
        }
        chestLid(c, G, th, smooth(u)); c.restore();
      };
      if (!shut) lid();
      c.save(); clipFloor(c); chestShadow(c, G); chestBody(c, G);
      /* the rim, and the inside: the back wall's inner face down to the gold, which lies a little below the rim */
      const s = depthScale(V, CB.rim), a = proj(b.x0, b.y0, CB.rim);
      c.fillStyle = faceTone(CHEST.wood, -1, 0, 0); rr(c, a[0], a[1], (b.x1 - b.x0) * s, (b.y1 - b.y0) * s, b.r * s); c.fill();
      const wt = cs * 0.045, ib = { x0: b.x0 + wt, y0: b.y0 + wt, x1: b.x1 - wt, y1: b.y1 - wt, r: b.r * 0.6 };
      const ia = proj(ib.x0, ib.y0, CB.rim), iw = (ib.x1 - ib.x0) * s, ih = (ib.y1 - ib.y0) * s;
      c.save(); rr(c, ia[0], ia[1], iw, ih, ib.r * s); c.clip();
      c.fillStyle = vGrad(c, ia[1], ia[1] + ih, CHEST.inside); c.fillRect(ia[0], ia[1], iw, ih);
      const zg = CB.rim + 0.28, sg = depthScale(V, zg), ga = proj(ib.x0, ib.y0, zg), gw = (ib.x1 - ib.x0) * sg, gh = (ib.y1 - ib.y0) * sg;
      c.fillStyle = lGrad(c, ga[0], ga[1], ga[0] + gw, ga[1] + gh, CHEST.pile); rr(c, ga[0], ga[1], gw, gh, ib.r * sg); c.fill();
      /* coins heaped on it, back to front, each lit top left with a dark rim; a heap rising in the middle (drawn a
         little larger and nearer the viewer there) */
      const cr = cs * 0.07;
      for (const k of CHEST_COINS) {
        const hx = ga[0] + gw * k[0], hy = ga[1] + gh * k[1] - cs * 0.06 * (1 - Math.abs(k[0] - 0.5) * 2), r2 = cr * (0.85 + 0.3 * (1 - Math.abs(k[0] - 0.5) * 2));
        c.beginPath(); c.ellipse(hx, hy, r2, r2 * 0.82, 0, 0, TAU);
        c.fillStyle = lGrad(c, hx - r2, hy - r2, hx + r2, hy + r2, CHEST.coins); c.fill();
        c.strokeStyle = CHEST.goldSeam; c.lineWidth = Math.max(0.5, cs * 0.012); c.stroke();
        c.beginPath(); c.ellipse(hx, hy, r2 * 0.6, r2 * 0.48, 0, Math.PI * 1.05, Math.PI * 1.7); c.strokeStyle = CHEST.goldEdge; c.stroke();
      }
      /* the inner walls' shade over the pile's edges: deepest at the back, under the rim */
      c.fillStyle = vGrad(c, ia[1], ia[1] + ih * 0.5, [[0, "rgba(42,22,8,.55)"], [1, "rgba(42,22,8,0)"]]); c.fillRect(ia[0], ia[1], iw, ih * 0.5);
      c.restore(); c.restore();
      if (shut) lid();
      /* the shaft of light, rising out of the opening (towards the viewer, away from the vanishing point), additive */
      const k = smooth(u) * (RM ? 0.85 : 0.8 + 0.2 * Math.sin(t * 2.2)), zt = CB.rim - 2.4, inset = cs * 0.05;
      const sb = { x0: ib.x0 + inset, y0: ib.y0 + inset, x1: ib.x1 - inset, y1: ib.y1 - inset, r: ib.r };
      const h = hull(rrPts(sb, CB.rim).concat(rrPts(sb, zt))), p0 = proj(G.x, G.y, CB.rim), p1 = proj(G.x, G.y, zt);
      if (k > 0.01) {
        c.save(); c.globalCompositeOperation = "lighter";
        c.fillStyle = lGrad(c, p0[0], p0[1], p1[0], p1[1], [[0, "rgba(" + CHEST.light + "," + 0.75 * k + ")"], [0.35, "rgba(" + CHEST.light + "," + 0.3 * k + ")"], [1, "rgba(" + CHEST.light + ",0)"]]);
        poly(c, h); c.fill();
        /* and a brighter core up its middle */
        const cb = { x0: G.x - cs * 0.08, y0: sb.y0, x1: G.x + cs * 0.08, y1: sb.y1, r: 0 }, h2 = hull(rrPts(cb, CB.rim).concat(rrPts(cb, zt)));
        c.fillStyle = lGrad(c, p0[0], p0[1], p1[0], p1[1], [[0, "rgba(" + CHEST.light + "," + 0.5 * k + ")"], [0.5, "rgba(" + CHEST.light + "," + 0.12 * k + ")"], [1, "rgba(" + CHEST.light + ",0)"]]);
        poly(c, h2); c.fill(); c.restore();
      }
    }
    function drawChest(c, i, open, won, left, t) {
      const G = chestGeo(i), cs = G.cs;
      if (won) {
        const q = RM ? 1 : clamp((V.time - V.chestOpenT) / 1.2, 0, 1);
        chestGlow(c, G, 0.55 - 0.25 * smooth(q), cs * (1.05 - 0.25 * smooth(q)));
        chestOpening(c, G, t);
        return;
      }
      const pulse = RM ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2.4);
      if (open) chestGlow(c, G, 0.26 + 0.14 * pulse, cs * (0.66 + 0.06 * pulse));
      chestCached(c, G);
      if (open) chestReady(c, G, t);
      chestSweep(c, G, t);
      if (!open && left > 0) chestBadge(c, G, left);
    }
    /* ---------- the stickman's animation ----------
       Every frame (modelled on shkr's stick()): the state from the segment being played (or idle, the win, the death),
       its target pose, the offset a state change left decaying away (springs for the hands, and for the whole body
       settling into idle), the head lagging the body's changes of speed, and the one-off reactions (push-off, skid,
       landings, the magnet's jerk, the warp's pop, a bump) layered on. The result is A.D, which drawFig draws. */
    function poseIdle(p) {
      const I = ANIM.idle, ac = A.ac;
      copyPose(p, POSE.idle);
      if (!RM) {
        /* breathing, the arms swaying a beat behind it */
        const b = Math.sin(TAU * I.breath * ac), b2 = Math.sin(TAU * I.breath * ac - 1.1);
        p[HIP + 1] += I.rise * 0.3 * b; p[NECK + 1] += I.rise * b; p[HEAD + 1] += I.rise * 1.2 * b;
        p[H1] += I.sway * b2; p[H2] += I.sway * 0.8 * b2; p[H1 + 1] += I.rise * 0.6 * b2; p[H2 + 1] += I.rise * 0.6 * b2;
        /* now and then a secondary action, eased in, held, eased out */
        if (A.act) {
          const q = (ac - A.actT) / I.act;
          if (q >= 1) { A.act = 0; A.actAt = ac + I.every[0] + rnd() * (I.every[1] - I.every[0]); }
          else {
            const e = smooth(q / 0.25) * (1 - smooth((q - 0.7) / 0.3));
            if (A.act === 1) { p[HEAD] += 0.07 * e; p[HEAD + 1] += 0.03 * e; p[NECK] += 0.02 * e; }          /* a glance ahead, chin up */
            else if (A.act === 2) { p[HEAD] -= 0.05 * e; p[HEAD + 1] -= 0.01 * e; p[NECK] -= 0.015 * e; }    /* a look back */
            else if (A.act === 3) {                                                                          /* weight onto one foot */
              const k = 0.07 * e * A.actS;
              p[HIP] += k; p[HIP + 1] -= 0.03 * e; p[NECK] += k * 0.8; p[HEAD] += k * 0.8; p[H1] += k * 0.8; p[H2] += k * 0.8;
            } else {                                                                                         /* a shoulder roll */
              const r = Math.sin(TAU * q) * 0.035 * e, l = (1 - Math.cos(TAU * q)) * 0.02 * e;
              p[NECK] += r; p[NECK + 1] += l; p[HEAD] += r * 0.7; p[HEAD + 1] += l; p[H1] += r * 1.3; p[H2] += r * 1.3;
            }
          }
        } else if (A.key === K_IDLE && ac >= A.actAt) { A.act = 1 + ((rnd() * 4) | 0); A.actT = ac; A.actS = rnd() < 0.5 ? -1 : 1; }
      }
      /* the end of what came before: a skid out of a dash, a landing crouch, a brace against a magnet */
      let tq = ac - A.brakeT; if (tq < ANIM.brake.t) mixPose(p, p, POSE.skid, (1 - tq / ANIM.brake.t) ** 2);
      tq = ac - A.landT; if (tq < A.landD) mixPose(p, p, POSE.crouch, (1 - tq / A.landD) ** 2);
      tq = ac - A.braceT; if (tq < ANIM.hold.t) mixPose(p, p, POSE.brace, (1 - tq / ANIM.hold.t) ** 2);
      /* a bump: lean (and step) towards the swipe, recoil a little past rest, the head a beat behind */
      tq = ac - A.bumpT;
      if (tq < ANIM.bump.t) {
        const Bm = ANIM.bump, e = bumpEnv(tq / Bm.t), eh = bumpEnv(tq / Bm.t - 0.14), lx = A.bx, ly = A.by;
        p[HIP] += lx * Bm.lean * 0.4 * e; p[NECK] += lx * Bm.lean * e; p[HEAD] += lx * Bm.lean * 1.2 * eh;
        p[H1] += lx * Bm.lean * 1.1 * e; p[H2] += lx * Bm.lean * 1.1 * e;
        if (lx > 0.5) p[F1] += Bm.step * Math.max(0, e); else if (lx < -0.5) p[F2] -= Bm.step * Math.max(0, e);
        if (ly > 0.5) { for (let i = 1; i < F1; i += 2) p[i] += Bm.rise * e; p[H1 + 1] += Bm.rise * e; p[H2 + 1] += Bm.rise * e; p[HEAD + 1] += Bm.rise * (eh - e); }
        else if (ly < -0.5) { mixPose(p, p, POSE.crouch, 0.35 * Math.max(0, e)); p[HEAD + 1] -= 0.04 * (e - eh); }
      }
    }
    /* over a gap: the leap pose (front knee up, back leg trailing, arms out), the legs fluttering a little */
    function poseAir(p) {
      const Ar = ANIM.air;
      copyPose(p, POSE.leap);
      if (!RM) { const fl = Ar.flutter * Math.sin(TAU * Ar.hz * A.ac); p[F1] += fl; p[F2] -= fl * 0.6; p[F1 + 1] += fl * 0.5; p[H1 + 1] += fl * 0.4; p[H2 + 1] -= fl * 0.4; }
    }
    function poseHop(p, f) {
      const H = ANIM.hop, u = f.u, sz = H.regrip;
      copyPose(p, POSE.idle);
      mixPose(p, p, POSE.crouch, H.crouch * sz * (1 - smooth((u - H.hold * 0.5) / 0.3)));
      mixPose(p, p, POSE.hop, sz * Math.sin(Math.PI * smooth((u - H.hold) / (1 - H.hold))));
    }
    /* planting its feet on the wall it hit: tucking in as it turns (flies, after a leap), then a landing crouch */
    function posePlant(p, f) {
      const u = f.u;
      mixPose(p, f.seg.flip ? POSE.fly : POSE.leap, POSE.tuck, smooth(u / 0.45));
      if (u > 0.5) mixPose(p, p, POSE.crouch, smooth((u - 0.5) / 0.5));
    }
    function poseWind(p, f) {
      const w = smooth(f.u / 0.75);
      copyPose(p, POSE.idle); mixPose(p, p, POSE.wind, w); p[ROT] += ANIM.dive.lean * w;   /* lean back: the anticipation */
    }
    function poseDive(p, f) {
      const Dv = ANIM.dive, u = f.u, b = smooth((u - Dv.tuck[0]) / (Dv.tuck[1] - Dv.tuck[0])), k = smooth((u - Dv.unroll[0]) / (Dv.unroll[1] - Dv.unroll[0]));
      mixPose(p, POSE.wind, POSE.dive, smooth(u / Dv.launch));   /* stretched out head first, arms over the head */
      if (b > 0) mixPose(p, p, POSE.ball, b);                     /* curled into the ball */
      if (k > 0) mixPose(p, p, POSE.crouch, k);                   /* unrolled into a landing crouch */
      p[ROT] = k > 0 ? A.spin0 * (1 - k) : A.spin;                /* spinning, then rolling forward to upright */
    }
    function posePull(p) {
      const P = ANIM.pull;
      copyPose(p, POSE.fly); p[ROT] = -P.lean;
      if (!RM) { const fl = P.flutter * Math.sin(TAU * P.hz * A.ac); p[F1] += fl; p[F2] -= fl; p[F1 + 1] += fl * 0.5; p[F2 + 1] -= fl * 0.5; p[H1] += fl * 0.3; }
    }
    function poseHold(p, f) {
      const u = f.u, m = f.seg.mode;
      if (m === 1) { mixPose(p, POSE.fly, POSE.tuck, smooth(u / 0.45)); if (u > 0.5) mixPose(p, p, POSE.brace, smooth((u - 0.5) / 0.5)); }
      else if (m === 2) { poseHop(p, f, 0.7); mixPose(p, p, POSE.brace, smooth((u - 0.55) / 0.45)); }
      else copyPose(p, POSE.brace);
    }
    function poseWarp(p, f) {
      const W = ANIM.warp, u = f.u;
      copyPose(p, POSE.idle);
      if (u < 0.5) {
        const t = smooth((u - W.thin[0]) / (W.thin[1] - W.thin[0]));
        mixPose(p, p, POSE.crouch, Math.sin(Math.PI * clamp(u / W.crouch, 0, 1)) * 0.8);
        mixPose(p, p, POSE.reach, t);
        A.wx = 1 - 0.62 * t; A.wy = 1 + 0.5 * t;   /* thin and tall */
      } else { mixPose(p, p, POSE.cheer, 0.45 * (1 - smooth((u - 0.5) / 0.4))); A.wx = A.wy = 1; }
    }
    function poseWin(p) {
      const W = ANIM.win, hp = W.hops, n = hp.length, tw = A.ac - A.winT, last = hp[n - 3] + hp[n - 2];
      copyPose(p, POSE.idle);
      mixPose(p, p, POSE.cheer, smooth((tw - hp[0]) / 0.2));   /* arms thrown up on the first jump, and kept up */
      let lift = 0, cr = tw < hp[0] ? 0.8 * smooth(tw / hp[0]) : tw < last ? W.crouch : 0;
      for (let i = 0; i < n; i += 3) {
        const j = (tw - hp[i]) / hp[i + 1], k = hp[i + 2] / hp[2];
        if (j < 0 || j >= 1) continue;
        lift = hp[i + 2] * 4 * j * (1 - j);
        cr = (i ? W.crouch : 0.8) * (1 - smooth(j / 0.3)) + (i < n - 3 ? W.crouch : 0) * smooth((j - 0.7) / 0.3);
        p[STR] = 0.14 * k * (1 - smooth(j / 0.5));                                       /* stretched on the way up */
        p[F1 + 1] += 0.14 * k * Math.sin(Math.PI * j); p[F2 + 1] += 0.1 * k * Math.sin(Math.PI * j);   /* knees up */
      }
      if (cr > 0) mixPose(p, p, POSE.crouch, cr);
      if (!RM && tw > last) { const b = Math.sin(TAU * ANIM.idle.breath * A.ac); p[NECK + 1] += 0.02 * b; p[HEAD + 1] += 0.025 * b; }
      for (let i = 1; i < ROT; i += 2) p[i] += lift;
    }
    /* screen position of local point (lx, ly) on the wall under the stickman (at its depth), and a little dust thrown
       from it */
    function footDust(f, lx, dir, n) {
      const S0 = V.cs * ANIM.size, ux = Math.cos(f.th), uy = Math.sin(f.th), hs = A.hx < 0 ? -1 : 1, gx = -uy * hs, gy = ux * hs;
      const q = standAt(V, f.x + gx * lx * S0 + ux * 0.05 * S0, f.y + gy * lx * S0 + uy * 0.05 * S0, f.th);
      puff(q[0], q[1], gx * dir + ux * 0.7, gy * dir + uy * 0.7, n);
    }
    /* a landing: squash and a crouch, and dust from its feet; out of light (a phase), no dust but an afterglow */
    function land(sq, d, light) {
      A.landT = A.ac; A.landD = d; A.sq = Math.max(A.sq, sq);
      if (light) { A.glowT = A.ac; return; }
      footDust(V.fig, 0.2, 1, 2); footDust(V.fig, -0.2, -1, 2);
    }

    function animate(dt) {
      const f = V.fig; if (!f) return;
      A.ac += dt;
      const ac = A.ac, An = ANIM, B = An.blend, P = A.P, T = A.T, O = A.O, Vv = A.Vv, D = A.D;
      const k = f.pose === "dead" ? K_DEAD : V.won ? K_WIN : V.anim && f.k !== undefined ? f.k : K_IDLE;
      if (k === K_DEAD) {
        if (A.key !== K_DEAD) {
          /* hit pose: thrown back, head and arms up, for the moment before the burst takes over; then hidden */
          A.key = K_DEAD; A.deadT = ac; copyPose(D, P); D[ROT] += 0.35;
          if (D[BALL] < 0.5) { D[HEAD] = D[NECK] - 0.1; D[HEAD + 1] = D[NECK + 1] + 0.2; D[H1] = D[NECK] - 0.12; D[H1 + 1] = D[NECK + 1] + 0.5; D[H2] = D[NECK] - 0.4; D[H2 + 1] = D[NECK + 1] + 0.32; }
        }
        return;
      }
      /* how the anchor moved: distance (drives the sprint and the ball's spin) and speed in the body's frame (the head lag) */
      const S0 = V.cs * An.size, ux = Math.cos(f.th), uy = Math.sin(f.th), hs = A.hx < 0 ? -1 : 1, gx = -uy * hs, gy = ux * hs;
      let dx = f.x - A.px, dy = f.y - A.py; A.px = f.x; A.py = f.y;
      const jump = A.snap || dt < 0.004 || k === K_WARP || Math.hypot(dx, dy) > V.cs * (dt * 30 + 0.25);
      if (jump) dx = dy = 0;
      const dd = Math.hypot(dx, dy) / S0;
      let dvx = 0, dvy = 0;
      if (!jump) { const vx = (dx * gx + dy * gy) / S0 / dt, vy = (dx * ux + dy * uy) / S0 / dt; dvx = vx - A.vx; dvy = vy - A.vy; A.vx = vx; A.vy = vy; }
      /* facing: at once when the segment says so (hidden, tucked or mid-turn), else turned round through edge-on */
      if (A.snap || f.hs) { A.hx = A.hFrom = A.hTo = f.h; }
      else {
        if (f.h !== A.hTo) { A.hFrom = A.hx; A.hTo = f.h; A.hT0 = ac; }
        if (A.hx !== A.hTo) { const q = (ac - A.hT0) / An.face.t; A.hx = q >= 1 ? A.hTo : A.hFrom + (A.hTo - A.hFrom) * smooth(q); }
      }
      /* one-off reactions to a change of state */
      const was = A.key;
      if (k !== was && !A.snap) {
        if (k === K_IDLE) {
          A.act = 0; A.actAt = ac + An.idle.every[0] + rnd() * (An.idle.every[1] - An.idle.every[0]);
          if (was === K_RUN || was === K_AIR) { A.brakeT = ac; A.sq = Math.max(A.sq, An.brake.sq); footDust(f, 0.44, 1, 3); }
          else if (was === K_PLANT) land(An.plant.sq, An.plant.land);
          else if (was === K_HOP) land(An.hop.sq, An.hop.land);
          else if (was === K_DIVE) land(An.dive.sq, An.dive.land, true);
          else if (was === K_HOLD) { A.braceT = ac; A.sq = Math.max(A.sq, An.hold.sq); A.kick = An.hold.jerk * 0.7; }
        }
        if ((k === K_RUN || k === K_AIR) && was !== K_RUN && was !== K_AIR) {
          A.dist = An.run.phase * An.run.stride; A.uRun = An.run.phase;
          A.kick = -An.run.push; footDust(f, -0.15, -1, 2);   /* push off: a lean forward, blended away */
        }
        if (k === K_AIR && was === K_RUN) footDust(f, -0.2, -1, 2);   /* off the end of the wall */
        if (k === K_RUN && was === K_AIR) { A.sq = Math.max(A.sq, An.air.land); footDust(f, 0.1, 1, 2); }   /* back on a wall */
        if (k === K_HOLD && f.seg && f.seg.mode === 0) { A.kick = An.hold.jerk; A.sq = Math.max(A.sq, An.hold.sq); }   /* stopped dead: jerked back */
        if (k === K_DIVE) { A.spin = 0; A.unroll = false; }
        if (k === K_WARP) A.popped = false;
        if (k === K_WIN) { A.winT = ac; A.winP = 0; }
      }
      if (k !== K_WARP) A.wx = A.wy = 1;
      if (k === K_RUN || k === K_AIR) A.dist += dd;
      if (k === K_DIVE) {
        /* the ball spins as it goes (shkr's rolling plus flair). Fully curled, the limbs are hidden and the quills repeat
           every third of a turn, so the spin is kept within one third: unrolling then rolls forward at most a third */
        const Dv = An.dive, b = smooth((f.u - Dv.tuck[0]) / (Dv.tuck[1] - Dv.tuck[0]));
        if (f.u < Dv.unroll[0]) { A.spin -= Math.min(An.ball.step, dd / An.ball.r * An.ball.flair) * b; if (b > 0.99) { A.spin %= T3; if (A.spin <= 0) A.spin += T3; } }
        else if (!A.unroll) { A.unroll = true; A.spin0 = A.spin; }
      }
      if (k === K_WARP && f.u >= 0.5 && !A.popped) { A.popped = true; A.sq = An.warp.sq; A.sqv = 0; }   /* out of the twin, squashed wide */
      if (k === K_WIN) {
        const hp = An.win.hops, tw = ac - A.winT;
        for (let i = 0; i < hp.length; i += 3) { const te = hp[i] + hp[i + 1]; if (A.winP < te && tw >= te) A.sq = Math.max(A.sq, An.win.sq * hp[i + 2] / hp[2] + 0.12); }
        A.winP = tw;
      }
      /* the target pose */
      switch (k) {
        case K_RUN: poseRun(T, A.dist / An.run.stride); break;
        case K_AIR: poseAir(T); break;
        case K_HOP: poseHop(T, f); break;
        case K_WIND: poseWind(T, f); break;
        case K_DIVE: poseDive(T, f); break;
        case K_WARP: poseWarp(T, f); break;
        case K_PULL: posePull(T); break;
        case K_HOLD: poseHold(T, f); break;
        case K_PLANT: posePlant(T, f); break;
        case K_WIN: poseWin(T); break;
        default: poseIdle(T);
      }
      /* blend: on a state change the offset to the new target is kept and decays (or springs) away */
      if (A.snap) { copyPose(P, T); O.fill(0); Vv.fill(0); A.sq = A.sqv = A.hdx = A.hdy = A.hvx = A.hvy = A.vx = A.vy = A.kick = 0; }
      else {
        if (k !== was) {
          A.rate = (k === K_RUN ? B.run : k === K_AIR ? B.air : k === K_HOP ? B.hop : k === K_WIND ? B.wind : k === K_DIVE ? B.dive :
            k === K_WARP ? B.warp : k === K_PULL ? B.pull : k === K_HOLD ? B.hold : k === K_PLANT ? B.plant : k === K_WIN ? B.win : B.idle) * (RM ? B.rm : 1);
          for (let i = 0; i < NP; i++) { O[i] = P[i] - T[i]; if (!SPR[i]) Vv[i] = 0; }
          O[ROT] = wrapPi(P[ROT] - T[ROT]);
        }
        if (A.kick) { O[ROT] += A.kick; A.kick = 0; }
        const kd = Math.exp(-dt * A.rate), idle = k === K_IDLE && !RM, w = A.rate * An.hands.spring, z = An.hands.damp, wi = A.rate, zi = B.idleDamp;
        const n = Math.ceil(w * dt / 0.3), h = dt / n;
        for (let i = 0; i < NP; i++) {
          if (SPR[i] && !RM) for (let j = 0; j < n; j++) { Vv[i] += (-w * w * O[i] - 2 * z * w * Vv[i]) * h; O[i] += Vv[i] * h; }
          else if (idle && i < ROT) for (let j = 0; j < n; j++) { Vv[i] += (-wi * wi * O[i] - 2 * zi * wi * Vv[i]) * h; O[i] += Vv[i] * h; }
          else O[i] *= kd;
        }
        /* squash & stretch: a spring, so a squash overshoots into a stretch and settles */
        const Q = An.squash, wq = TAU * Q.hz, zq = RM ? 1 : Q.damp, nq = Math.ceil(wq * dt / 0.3), hq = dt / nq;
        for (let j = 0; j < nq; j++) { A.sqv += (-wq * wq * A.sq - 2 * zq * wq * A.sqv) * hq; A.sq += A.sqv * hq; }
      }
      for (let i = 0; i < NP; i++) P[i] = T[i] + O[i];
      A.key = k;
      /* the contact shadow (see drawFig) fades in while its feet are on a wall, out in the air, in a dive, a warp, dead */
      const onWall = k === K_IDLE || k === K_RUN || k === K_WIND || k === K_HOLD || k === K_WIN || k === K_PLANT && f.u > 0.6;
      A.gnd += ((onWall ? 1 : 0) - A.gnd) * (1 - Math.exp(-dt * 16));
      /* head lag: the head trails the body's changes of speed (a dash's start and stop, landings) */
      if (!RM && !A.snap) {
        const Hd = An.head, w = TAU * Hd.hz, n = Math.ceil(w * dt / 0.3), h = dt / n;
        A.hvx -= dvx * Hd.kick; A.hvy -= dvy * Hd.kick;
        for (let j = 0; j < n; j++) {
          A.hvx += (-w * w * A.hdx - 2 * Hd.damp * w * A.hvx) * h; A.hdx += A.hvx * h;
          A.hvy += (-w * w * A.hdy - 2 * Hd.damp * w * A.hvy) * h; A.hdy += A.hvy * h;
        }
        if (Math.abs(A.hdx) > Hd.max) { A.hdx = Math.sign(A.hdx) * Hd.max; A.hvx = 0; }
        if (Math.abs(A.hdy) > Hd.max) { A.hdy = Math.sign(A.hdy) * Hd.max; A.hvy = 0; }
      }
      copyPose(D, P); D[HEAD] += A.hdx; D[HEAD + 1] += A.hdy;
      /* dust: a puff from each push-off foot as it leaves the wall */
      if (k === K_RUN && !jump) {
        const Rn = An.run, u = (A.dist / Rn.stride) % 1, du = u - A.uRun + (u < A.uRun - 0.5 ? 1 : 0), st = Rn.stance;
        for (let leg = 0; leg < 2 && du > 0 && du < 0.5; leg++) {
          const a = ((leg ? st + 0.5 : st) - A.uRun + 1) % 1;
          if (a > 0 && a <= du) footDust(f, Rn.contact - Rn.stride * st, -1, 1);
        }
        A.uRun = u;
      }
      A.snap = false;
    }

    /* ---------- the stickman, drawn ----------
       In its own frame: x along its facing (hx mirrors it, and squeezes it edge-on while it turns round), y up from the
       wall it stands on, in units of ANIM.size cells. Drawn once, white with its light round it (a white glow and a faint
       breathing halo, see AURA), over floor and walls alike: the light keeps it clear of the light grey Practice Ground
       walls and floor (see MAZE) and of its own white trail.
       The walls are tall (see buildCache), and it stands halfway down them (STAND), not on their top edges: it is
       drawn moved towards the walls' vanishing point to that depth (and scaled to it), so its feet are on the middle
       of the face it stands on, with a soft contact shadow under them while they are on a wall (A.gnd). Where that
       face turns away from the viewer (a wall below it) it can't be seen, so it stands on the wall's edge instead,
       never on its top (see standAt). Where it is and how it moves
       are unchanged; only where that is drawn. Going into a portal it rises to the tops, where the portals are, as it
       shrinks into the point */
    /* shkr's drawPose without the scarf. S: css px per unit; blur: its glow's shadowBlur (device px, see AURA) */
    function body(c, S, blur) {
      const p = A.D, st = p[STR], m = p[BALL];
      c.scale((1 + A.sq * 0.2 - st * 0.5) * A.wx, (1 - A.sq * 0.26 + st) * A.wy);
      const hx = p[HIP], hy = p[HIP + 1], nx = p[NECK], ny = p[NECK + 1], mx = (hx + nx) / 2, my = (hy + ny) / 2;
      c.save();
      if (p[ROT]) { c.translate(mx, my); c.rotate(p[ROT]); c.translate(-mx, -my); }
      c.lineCap = "round"; c.lineJoin = "round";
      if (m < 0.97) {
        /* white silhouette with its light round it: the whole figure is drawn once glowing (a white shadowBlur), then
           again in plain white over it, so the glow lies round the figure and never tints it where its parts
           overlap: the limbs (far arm, far leg, near leg, near arm), a thicker torso, the head; then its headphones */
        const shx = nx + (hx - nx) * 0.1, shy = ny + (hy - ny) * 0.1;
        const limbs = function (w) {
          c.beginPath();
          ik(c, shx, shy, p[H2], p[H2 + 1], 0.3, 0.3, p[ED]); ik(c, hx, hy, p[F2], p[F2 + 1], 0.44, 0.44, p[KD]);
          ik(c, hx, hy, p[F1], p[F1 + 1], 0.44, 0.44, p[KD]); ik(c, shx, shy, p[H1], p[H1 + 1], 0.3, 0.3, p[ED]);
          c.lineWidth = w; c.stroke();
        };
        const torso = function (w) { c.beginPath(); c.moveTo(hx, hy); c.lineTo(nx, ny); c.lineWidth = w; c.stroke(); };
        const head = function (r) { c.beginPath(); c.arc(p[HEAD], p[HEAD + 1], r, 0, TAU); c.fill(); };
        c.strokeStyle = c.fillStyle = FIG;
        c.shadowColor = "rgba(" + AURA.rgb + ",.95)"; c.shadowBlur = blur;
        limbs(0.132); torso(0.172); head(0.22);
        c.shadowBlur = 0; c.shadowColor = "rgba(0,0,0,0)";
        limbs(0.132); torso(0.172); head(0.22);
        const ul = Math.hypot(p[HEAD] - nx, p[HEAD + 1] - ny) || 1;
        headphones(c, p[HEAD], p[HEAD + 1], (p[HEAD] - nx) / ul, (p[HEAD + 1] - ny) / ul, S);
      }
      c.restore();
      if (m > 0.03) ballShape(c, mx, my, ANIM.ball.r * smooth((m - 0.15) / 0.7), blur);
    }
    /* where the stickman is drawn this frame, or null when it isn't: its anchor on the grid (x, y: the wall under its
       feet, with a bump's shove), where standAt draws that (dx, dy), the scale there (m), its "up" (th) and how much the
       face under it turns towards the viewer (vis). drawFig draws exactly this; tools/test-render.js checks it */
    V.figAt = function () {
      const f = V.fig;
      if (!f || f.sc <= 0.01 || (A.key === K_DEAD && A.ac - A.deadT >= ANIM.hit.t)) return null;
      let x = f.x, y = f.y;
      const tb = A.ac - A.bumpT;
      if (tb < ANIM.bump.t) { const e = bumpEnv(tb / ANIM.bump.t) * ANIM.bump.shift * V.cs; x += DX[A.bd] * e; y += DY[A.bd] * e; }
      const z = f.k === K_WARP ? f.sc : 1, q = standAt(V, x, y, f.th, z);
      return { x: x, y: y, dx: q[0], dy: q[1], m: depthScale(V, STAND * z), th: f.th, vis: q[2] };
    };
    function drawFig(c) {
      const f = V.fig, p = V.figAt();
      if (!p) return;
      const cs = V.cs, ux = Math.cos(f.th), uy = Math.sin(f.th), hx = A.hx >= 0 ? Math.max(0.12, A.hx) : Math.min(-0.12, A.hx), S = cs * ANIM.size * f.sc;
      const a = -uy * hx * S, b = ux * hx * S, cc = ux * S, d = uy * S, sh = 0.34 * A.gnd * f.sc * p.vis;
      c.save(); c.translate(p.dx, p.dy); c.scale(p.m, p.m);
      if (sh > 0.005) {
        /* the contact shadow: a soft ellipse along the face, under the feet (only on a face that can be seen) */
        c.save(); c.rotate(f.th + Math.PI / 2); c.scale(1, 0.22);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, cs * 0.3);
        g.addColorStop(0, "rgba(46,56,70," + sh + ")"); g.addColorStop(1, "rgba(46,56,70,0)");
        c.fillStyle = g; c.beginPath(); c.arc(0, 0, cs * 0.3, 0, TAU); c.fill(); c.restore();
      }
      /* its light (see AURA): the halo, a soft white disc behind the middle of its body, breathing slowly; charging up
         as it winds up to phase, and glowing on as it turns back out of light (see drawLight) */
      const lt = lightAmount(), ag = (A.ac - A.glowT) / LIGHTFX.afterT;
      const boost = 1 + (A.key === K_WIND && f.u !== undefined ? LIGHTFX.charge * smooth(f.u) : 0) + (ag >= 0 && ag < 1 ? LIGHTFX.after * (1 - smooth(ag)) : 0) + lt * LIGHTFX.after;
      const breath = RM ? 1 : 1 + AURA.breathe * Math.sin(TAU * AURA.hz * V.time), br = breath * boost, D = A.D;
      /* the halo keeps its size (only the breath swells it), brightens with the boost, and gives way to the light */
      const hmx = (D[HIP] + D[NECK]) / 2 * hx, hmy = (D[HIP + 1] + D[NECK + 1]) / 2, hr = AURA.halo * S * breath, ha = Math.min(1, AURA.haloA * br) * (1 - lt);
      const gx = -uy * hmx * S + ux * hmy * S, gy = ux * hmx * S + uy * hmy * S;
      const hg = c.createRadialGradient(gx, gy, 0, gx, gy, hr);
      hg.addColorStop(0, "rgba(" + AURA.rgb + "," + ha + ")"); hg.addColorStop(0.45, "rgba(" + AURA.rgb + "," + ha * 0.4 + ")"); hg.addColorStop(1, "rgba(" + AURA.rgb + ",0)");
      c.fillStyle = hg; c.beginPath(); c.arc(gx, gy, hr, 0, TAU); c.fill();
      c.transform(a, b, cc, d, 0, 0);
      if (lt < 0.99) { c.globalAlpha = 1 - lt; body(c, S, AURA.glow * S * p.m * V.dpr * br); c.globalAlpha = 1; }
      c.restore();
      /* where its head is on screen (its pose put through the same squash, rotation and frame body() draws with), its
         up and facing there, and px per cell: the music notes come out of the headphones here (see music) */
      const st = D[STR], sx = (1 + A.sq * 0.2 - st * 0.5) * A.wx, sy = (1 - A.sq * 0.26 + st) * A.wy;
      const mx = (D[HIP] + D[NECK]) / 2, my = (D[HIP + 1] + D[NECK + 1]) / 2, cr = Math.cos(D[ROT]), sr = Math.sin(D[ROT]);
      const lx = D[HEAD] - mx, ly = D[HEAD + 1] - my, qx = (mx + lx * cr - ly * sr) * sx, qy = (my + lx * sr + ly * cr) * sy, sg = hx < 0 ? -1 : 1;
      A.ear = { x: p.dx + (a * qx + cc * qy) * p.m, y: p.dy + (b * qx + d * qy) * p.m, ux: ux, uy: uy, fx: -uy * sg, fy: ux * sg, s: cs * f.sc * p.m };
      /* where the middle of its body is on screen, and how much of it is light now (drawLight draws the light there) */
      V.lightAt = { x: p.dx + (a * mx * sx + cc * my * sy) * p.m, y: p.dy + (b * mx * sx + d * my * sy) * p.m, a: lt };
    }
    /* how much of the stickman is light (0..1): in a phase, from just after it launches until just before it lands */
    function lightAmount() {
      const f = V.fig;
      if (A.key !== K_DIVE || !f || f.u === undefined) return 0;
      return smooth((f.u - 0.04) / 0.1) * (1 - smooth((f.u - 0.8) / 0.14));
    }
    /* the stickman as light, phasing through walls like a white speedster: a tapered streak of white light along
       where it has just been (its last LIGHTFX.trail s), lightning crackling round it, and a bright point where it is
       now. Drawn after the stickman and over the walls (light shows through them); nothing of it is dark. With
       reduced motion, no lightning */
    function drawLight(c) {
      const now = V.time, tr = V.trailL || (V.trailL = []), Lp = V.lightAt, cs = V.cs;
      if (Lp && Lp.a > 0.01) tr.push({ x: Lp.x, y: Lp.y, t: now, a: Lp.a });
      while (tr.length && (now - tr[0].t > LIGHTFX.trail || now < tr[0].t)) tr.shift();
      if (tr.length > 1) {
        /* the streak: a tapered ribbon, widest at its head, each point as bright as the light was there */
        const L = [], Rt = [], n = tr.length;
        for (let i = 0; i < n; i++) {
          const q = tr[i], o = tr[Math.min(n - 1, i + 1)], pq = tr[Math.max(0, i - 1)], dx = o.x - pq.x, dy = o.y - pq.y, l = Math.hypot(dx, dy) || 1;
          const w = cs * LIGHTFX.width * 0.5 * Math.pow(1 - (now - q.t) / LIGHTFX.trail, 0.6) * q.a;
          L.push([q.x - dy / l * w, q.y + dx / l * w]); Rt.push([q.x + dy / l * w, q.y - dx / l * w]);
        }
        c.save(); c.fillStyle = "#FFFFFF";
        c.shadowColor = "rgba(255,255,255,.95)"; c.shadowBlur = cs * 0.35 * V.dpr;
        c.beginPath(); c.moveTo(L[0][0], L[0][1]);
        for (let i = 1; i < n; i++) c.lineTo(L[i][0], L[i][1]);
        for (let i = n - 1; i >= 0; i--) c.lineTo(Rt[i][0], Rt[i][1]);
        c.closePath(); c.fill();
        /* lightning: two jagged threads of light round it, new every frame, so it crackles */
        if (!RM) {
          c.strokeStyle = "rgba(255,255,255,.95)"; c.lineWidth = Math.max(1, cs * 0.022); c.lineJoin = "round"; c.shadowBlur = cs * 0.12 * V.dpr;
          for (let k = 0; k < 2; k++) {
            c.beginPath();
            for (let i = 0; i < n; i++) {
              const q = tr[i], o = tr[Math.min(n - 1, i + 1)], pq = tr[Math.max(0, i - 1)], dx = o.x - pq.x, dy = o.y - pq.y, l = Math.hypot(dx, dy) || 1;
              const j = (Math.random() * 2 - 1) * cs * LIGHTFX.crackle * q.a * (1 - (now - q.t) / LIGHTFX.trail);
              const x = q.x - dy / l * j, y = q.y + dx / l * j;
              i ? c.lineTo(x, y) : c.moveTo(x, y);
            }
            c.stroke();
          }
        }
        c.restore();
      }
      /* the point of light it is now */
      if (Lp && Lp.a > 0.01) {
        glow(c, Lp.x, Lp.y, cs * 0.5, "255,255,255", 0.7 * Lp.a);
        c.save(); c.globalAlpha = Lp.a; c.fillStyle = "#FFFFFF"; c.shadowColor = "rgba(255,255,255,1)"; c.shadowBlur = cs * 0.18 * V.dpr;
        c.beginPath(); c.arc(Lp.x, Lp.y, cs * LIGHTFX.width * 0.55, 0, TAU); c.fill(); c.restore();
      }
    }
    /* the music (see NOTES): now and then a note pops out of the headphones while it is up and about (not curled into
       the ball, going through a portal or dead); every note floats on, sways and fades, wherever it is now */
    function music(c, dt) {
      const e = A.ear; A.ear = null;
      if (!RM && e && V.fig && A.D[BALL] < 0.4 && A.key !== K_DEAD && V.fig.k !== K_WARP && (V.noteT -= dt) <= 0) {
        V.noteT = NOTES.every[0] + Math.random() * (NOTES.every[1] - NOTES.every[0]);
        /* up out of the head and a little behind it (now and then a little ahead), at a slight random angle */
        const back = (Math.random() < 0.8 ? -1 : 1) * (0.25 + Math.random() * 0.45), sp = NOTES.speed * e.s * (0.85 + Math.random() * 0.3);
        let vx = e.ux + e.fx * back, vy = e.uy + e.fy * back; const l = Math.hypot(vx, vy); vx /= l; vy /= l;
        V.notes.push({ x: e.x + e.ux * 0.12 * e.s, y: e.y + e.uy * 0.12 * e.s, vx: vx * sp, vy: vy * sp, px: -vy, py: vx, ux: e.ux, uy: e.uy, s: e.s,
          t: 0, ph: Math.random() * TAU, tilt: (Math.random() - 0.5) * 0.5, beamed: Math.random() < NOTES.beam });
      }
      const L = NOTES.life;
      for (let i = V.notes.length - 1; i >= 0; i--) {
        const n = V.notes[i]; n.t += dt;
        if (n.t >= L) { V.notes.splice(i, 1); continue; }
        const k = n.t / L, slow = Math.pow(0.45, dt);
        n.x += n.vx * dt; n.y += n.vy * dt; n.vx *= slow; n.vy *= slow;
        /* pop: grows past full size and settles (an overshoot ease); fades in fast, out over the last 45% */
        const q = Math.min(1, k / 0.16), pop = q < 1 ? 1 + 2.4 * Math.pow(q - 1, 3) + 1.4 * Math.pow(q - 1, 2) : 1;
        const al = Math.min(1, k / 0.08) * (k > 0.55 ? 1 - smooth((k - 0.55) / 0.45) : 1);
        const sw = Math.sin(n.t * 4.2 + n.ph) * 0.06 * n.s, sz = NOTES.size * n.s * pop, rot = n.tilt + Math.sin(n.t * 3.1 + n.ph) * 0.22;
        if (sz <= 0.1 || al <= 0.01) continue;
        c.save(); c.globalAlpha = al; c.fillStyle = c.strokeStyle = NOTES.col;
        c.translate(n.x + n.px * sw, n.y + n.py * sw); c.transform(-n.uy, n.ux, n.ux, n.uy, 0, 0); c.rotate(rot); c.scale(sz, sz);
        noteGlyph(c, n.beamed); c.restore();
      }
    }

    /* ---------- one frame ---------- */
    /* moves the animation on by dt without drawing (V.frame draws after it; tools/test-render.js plays moves with it) */
    V.tick = function (dt, time) {
      V.time = time;
      if (!V.L) return false;
      step(dt); animate(dt);
      return true;
    };
    V.frame = function (dt, time) {
      if (!V.tick(dt, time)) return;
      const c = ctx, dpr = V.dpr;
      buildRoom(); buildCache();
      /* the room fills the whole canvas, unshaken; then the block (the maze), shaken */
      c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(V.room, 0, 0);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      let sx = 0, sy = 0;
      if (V.shake > 0) { sx = (Math.random() - 0.5) * V.shake * V.cs * 0.3; sy = (Math.random() - 0.5) * V.shake * V.cs * 0.3; V.shake = Math.max(0, V.shake - dt * 2.4); }
      c.translate(sx, sy);
      c.drawImage(V.cache, V.cacheX, V.cacheY, V.cache.width / dpr, V.cache.height / dpr);
      drawDynamic(c, time);
      /* the stickman, seen only over open floor: it is down among the walls (see drawFig), so their tops, nearer, hide
         whatever of it is behind them; and so a dive rolls in and out of the walls */
      V.lightAt = null;
      if (V.fig) { c.save(); c.translate(V.ox, V.oy); c.clip(V.floorPath); c.translate(-V.ox, -V.oy); drawFig(c); c.restore(); }
      /* the stickman as light while it phases, over the walls round it (see drawLight) */
      drawLight(c);
      /* the music it is listening to, over everything round it (not hidden by the walls: it floats up out of the maze) */
      music(c, dt);
      /* rings and particles */
      for (let i = V.rings.length - 1; i >= 0; i--) {
        const r = V.rings[i]; r.t += dt; const u = r.t / r.life;
        if (u >= 1) { V.rings.splice(i, 1); continue; }
        /* a ring of light (a phase's flash) glows: a burst of white under it, the ring itself blurred with light */
        if (r.lt) glow(c, r.x, r.y, V.cs * (0.35 + easeOut(u) * 0.7), "255,255,255", 1 - u);
        c.strokeStyle = r.col; c.globalAlpha = 1 - u; c.lineWidth = Math.max(1.5, V.cs * 0.07 * (1 - u));
        if (r.lt) { c.shadowColor = "rgba(255,255,255,1)"; c.shadowBlur = V.cs * 0.15 * V.dpr; }
        c.beginPath(); c.arc(r.x, r.y, V.cs * (0.15 + easeOut(u) * 0.75), 0, TAU); c.stroke(); c.globalAlpha = 1; c.shadowBlur = 0;
      }
      for (let i = V.parts.length - 1; i >= 0; i--) {
        const p = V.parts[i]; p.t += dt;
        if (p.t >= p.life) { V.parts.splice(i, 1); continue; }
        const k = p.t / p.life;
        if (p.tx !== undefined) {
          /* drawn into a point: a streak that speeds up as it closes in */
          const e = k * k, e2 = k * k * 0.36;
          c.globalAlpha = Math.min(1, (1 - k) * 3); c.strokeStyle = p.col; c.lineWidth = p.sz; c.lineCap = "round";
          c.beginPath(); c.moveTo(p.x0 + (p.tx - p.x0) * e2, p.y0 + (p.ty - p.y0) * e2); c.lineTo(p.x0 + (p.tx - p.x0) * e, p.y0 + (p.ty - p.y0) * e); c.stroke();
          c.globalAlpha = 1; continue;
        }
        p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.pow(0.04, dt); p.vy *= Math.pow(0.04, dt);
        if (p.lt) {
          /* a spark of light: a short glowing streak along its flight */
          glow(c, p.x, p.y, V.cs * 0.14, "255,255,255", 0.55 * (1 - k));
          c.globalAlpha = 1 - k; c.strokeStyle = "#FFFFFF"; c.lineWidth = p.sz; c.lineCap = "round";
          c.beginPath(); c.moveTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05); c.lineTo(p.x, p.y); c.stroke(); c.globalAlpha = 1;
          continue;
        }
        c.globalAlpha = (1 - k) * (p.al || 1); c.fillStyle = p.col;
        if (p.sq) c.fillRect(p.x - p.sz / 2, p.y - p.sz / 2, p.sz, p.sz); else { c.beginPath(); c.arc(p.x, p.y, p.sz, 0, TAU); c.fill(); }
        c.globalAlpha = 1;
      }
      if (V.flash > 0) { c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = "rgba(255,41,82," + (V.flash * 0.18) + ")"; c.fillRect(0, 0, V.w, V.h); V.flash = Math.max(0, V.flash - dt * 3); }
    };
    return V;
  }
  /* the fonts the canvas writes in, from css/style.css (js/game.js, applyLang): f is --mono for the language (with
     its CJK fallbacks), d is --disp. The only text drawn is the chest's gem count, in f */
  function setFont(f, d) { if (f) BADGEFONT = f; }
  return { create: create, COL: COL, wallView: wallView, standAt: standAt, STAND: STAND, setFont: setFont };
})();
if (typeof module === "object" && module.exports) module.exports = RENDER;
