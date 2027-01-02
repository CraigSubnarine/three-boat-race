// The courses as data, plus the geometry both the rules (sim.js) and the 3D view use.
// Plain script, no three.js, so tools/check.js can load it in Node. Units are metres; the water is the x/z plane.
//
// main    the loop: [x, z, half width]. The start line is the first point, heading +z.
// cuts    other ways round: corridors that leave the loop and rejoin it. secret ones are for players to find.
// ramps   fractions round the loop (each gets a red can in the air behind it), or { on: cut id, at: fraction along it }.
// cans    boost. side: -1..1 across the corridor; big ones are red; y is height above the water. `cansEvery` spreads that
//         many round the loop, swapping sides.
// levels  [x, z, y, d]: the water's height at the loop's nearest point (d metres on), straight lines between.
//         A sudden step down is a waterfall.
// pipe    [[x, z], [x, z]]: from..to along the loop; it grabs boats and fires them out of the top.
// blocks  solid things in the water: r is the radius, sway how far it drifts from side to side (beat: how fast),
//         flow how fast it travels round the loop (m/s).
// hazards see HAZARDS. Everything that moves or fires runs on the race clock, so it is the same for everyone and can be learnt.
// swell   how big the waves are (1 is normal).
// medals  gold, silver, bronze in seconds.
const cansEvery = (n, extra = []) => [...Array.from({ length: n }, (_, i) => ({ on: 'main', at: (i + 0.6) / n, side: [0.5, -0.5, 0, -0.4, 0.4][i % 5], big: i % 5 === 2 })), ...extra];
const row = (kind, spots, more) => spots.map(([at, side = 0, own]) => ({ kind, on: 'main', at, side, ...more, ...own }));

// Stage hazards. does: hit (lose speed and fuel), lift (thrown in the air), pull (dragged in and spun), pad (a free burst of speed).
// wide, long: metres each way from its middle, or 'half' the channel. every: seconds between goes, up: the share of that it is live
// (no `every`: always live). Each warns for WARN seconds first, and leaves room to go round.
const WARN = 1.3;
const HAZARDS = {
  cannon: { does: 'hit', wide: 5.5, long: 5.5, every: 4.2, up: 0.12 }, // balls from the old fort
  bomb: { does: 'hit', wide: 6, long: 6, every: 4.4, up: 0.14 }, // lava bombs
  icefall: { does: 'hit', wide: 6, long: 6, every: 4.8, up: 0.13 },
  bolt: { does: 'hit', wide: 6, long: 6, every: 3.8, up: 0.1 }, // lightning
  laser: { does: 'hit', wide: 'half', long: 1.4, every: 3.4, up: 0.5 },
  flame: { does: 'hit', wide: 'half', long: 2.6, every: 3.8, up: 0.42 },
  slam: { does: 'hit', wide: 'half', long: 2.4, every: 4, up: 0.42 }, // stone blocks that punch out of the wall
  geyser: { does: 'lift', wide: 5.5, long: 5.5, every: 4.6, up: 0.3 },
  whirl: { does: 'pull', wide: 11, long: 11 },
  spout: { does: 'pull', wide: 10, long: 10, sway: 8, beat: 0.35 },
  pad: { does: 'pad', wide: 3.6, long: 5 },
};
const hazardPhase = (h, t) => h.every ? (t / h.every + h.off) % 1 : 0;
const hazardOn = (h, t) => !h.every || hazardPhase(h, t) < h.up;

const COURSES = {
  cay: {
    name: 'Cutlass Cay', line: 'Sun, sand and big ramps. The old fort still has powder.', laps: 2, medals: [74, 83, 96],
    main: [[0, 0, 22], [0, 180, 22], [40, 320, 18], [160, 390, 16], [300, 360, 18], [360, 240, 15], [330, 130, 15],
      [420, 40, 18], [520, -60, 22], [500, -220, 16], [380, -300, 14], [250, -260, 14], [180, -350, 16], [130, -470, 18], [10, -570, 20],
      [-130, -565, 18], [-235, -450, 17], [-190, -320, 17], [-75, -290, 18], [-5, -170, 20]],
    cuts: [
      { id: 'cave', name: 'Waterfall Cave', secret: true, points: [[0, 180, 18], [65, 250, 10], [170, 272, 9], [280, 262, 9], [358, 232, 10]] },
      { id: 'bar', name: "Smuggler's Bar", secret: true, points: [[518, -68, 18], [430, -157, 11], [350, -195, 10], [255, -258, 11]] },
    ],
    ramps: [0.02, 0.35, 0.62, 0.79, { on: 'bar', at: 0.27 }],
    // The sand bar that cut's ramp has to clear: from..to in metres past it. Too slow and you run aground.
    sandbar: { from: 6, to: 72 },
    cans: cansEvery(13, [{ on: 'cave', at: 0.5, side: 0, big: true }, { on: 'bar', at: 0.12, side: 0, big: true }, { on: 'bar', at: 0.7, side: 0, big: true }]),
    blocks: [],
    hazards: [...row('cannon', [[0.11, 0.5], [0.15, -0.4], [0.2, 0.3], [0.44, -0.5], [0.49, 0.5], [0.66, 0.5], [0.71, -0.4], [0.75, 0.4], [0.9, -0.5]]), ...row('whirl', [[0.29, 0.6], [0.56, -0.6], [0.86, 0.6]])],
  },
  isles: {
    name: 'Splinter Isles', line: 'The channel keeps splitting. Mind the sharks and the whirlpools.', laps: 2, medals: [74, 83, 96],
    main: [[0, 0, 22], [0, 170, 22], [-25, 300, 18], [55, 425, 18], [200, 470, 20], [340, 430, 20], [425, 310, 17], [405, 180, 17], [480, 50, 20],
      [610, 15, 20], [730, -50, 18], [765, -180, 18], [695, -300, 20], [565, -315, 18], [480, -225, 20], [350, -195, 17], [220, -230, 17], [130, -330, 18], [10, -330, 18], [-20, -210, 20], [0, -110, 22]],
    cuts: [
      { id: 'needle', name: 'Needle Gap', points: [[0, 165, 18], [80, 240, 10], [115, 345, 10], [205, 465, 14]] },
      { id: 'mango', name: 'Mangrove Run', points: [[335, 432, 16], [318, 310, 10], [325, 180, 10], [385, 80, 10], [478, 48, 14]] },
      { id: 'reach', name: 'Long Reach', points: [[342, 430, 16], [490, 400, 15], [560, 280, 15], [555, 140, 15], [560, 30, 16]] },
      { id: 'gull', name: 'Gull Passage', points: [[612, 14, 16], [610, -90, 11], [625, -200, 11], [690, -300, 14]] },
      { id: 'lagoon', name: 'Middle Lagoon', points: [[478, -222, 16], [400, -110, 12], [290, -75, 12], [160, -90, 12], [70, -130, 12], [0, -95, 16]] },
    ],
    ramps: [0.03, 0.11, 0.9, { on: 'needle', at: 0.45 }, { on: 'reach', at: 0.42 }, { on: 'lagoon', at: 0.4 }],
    cans: cansEvery(13, [{ on: 'reach', at: 0.3, side: 0, big: true }, { on: 'reach', at: 0.55, side: 0, big: true, y: 4 }, { on: 'needle', at: 0.3, side: 0 }, { on: 'mango', at: 0.5, side: 0 }, { on: 'gull', at: 0.5, side: 0 }, { on: 'lagoon', at: 0.52, side: 0, big: true, y: 4 }]),
    blocks: [{ on: 'mango', at: 0.38, side: 0.8, r: 2.4 }, { on: 'mango', at: 0.62, side: -0.8, r: 2.4 }, { on: 'lagoon', at: 0.75, side: 0.7, r: 2.5 },
      ...row('shark', [[0.08, 0], [0.33, 0], [0.5, 0], [0.57, 0], [0.76, 0], [0.95, 0]], { r: 1.7, sway: 11, beat: 0.9 })],
    hazards: [...row('whirl', [[0.17, -0.6], [0.3, 0.6], [0.54, 0.6], [0.65, -0.6], [0.82, 0.6]]), ...row('geyser', [[0.24, 0.3], [0.38, -0.3], [0.6, -0.2], [0.71, 0.3], [0.86, -0.3]])],
  },
  yard: {
    name: 'Rustwater Yard', line: 'Dead ships, two long drops, and a pipe that fires you back to the top.', laps: 2, medals: [76, 85, 98],
    main: [[0, 0, 20], [0, 170, 20], [-75, 290, 17], [-65, 430, 17], [60, 500, 17], [180, 430, 17], [310, 385, 18], [440, 425, 17], [580, 430, 17], [690, 340, 17], [680, 210, 17], [580, 150, 17], [532, 60, 18], [530, -90, 20],
      [580, -220, 18], [530, -355, 17], [390, -410, 17], [220, -420, 17], [75, -412, 15], [2, -310, 9], [0, -250, 8], [0, -150, 8], [0, -90, 17]],
    levels: [[0, 0, 30], [250, 400, 30], [250, 400, 15, 3], [532, 62, 15], [532, 62, 0, 3], [1, -285, 0], [0, -165, 30]],
    pipe: [[1, -288], [0, -165]],
    cuts: [{ id: 'hull', name: 'Through the Hull', secret: true, points: [[530, -60, 16], [492, -170, 12], [405, -265, 12], [300, -352, 12], [180, -419, 14]] }],
    ramps: [0.03, 0.22, 0.34, 0.63, 0.74], cans: cansEvery(13, [{ on: 'hull', at: 0.5, side: 0, big: true }]), blocks: [...row('ball', [[0.16, 0], [0.43, 0], [0.54, 0], [0.7, 0], [0.85, 0]], { r: 2.6, sway: 12, beat: 1.3 }), ...row('rock', [[0.12, 0.7], [0.39, -0.6], [0.82, 0.6]], { r: 3 })],
    hazards: [...row('flame', [[0.1, 0.71], [0.48, -0.71], [0.67, 0.71], [0.79, -0.71]]), ...row('geyser', [[0.19, -0.3], [0.31, 0.4], [0.51, 0.3], [0.6, -0.4], [0.87, 0]])],
  },
  dino: {
    name: 'Bone Creek Park', line: 'The fences are down. Mind the legs.', laps: 2, medals: [74, 83, 96],
    main: [[0, 0, 20], [0, 160, 20], [-60, 290, 17], [-10, 410, 16], [120, 440, 16], [205, 350, 15], [270, 240, 16], [390, 230, 17], [490, 310, 17],
      [600, 260, 18], [610, 120, 17], [520, 20, 16], [430, -60, 16], [460, -180, 17], [380, -280, 17], [240, -250, 16], [140, -180, 16], [60, -260, 16], [-20, -370, 17], [-160, -380, 18], [-240, -270, 17], [-190, -150, 17], [-80, -160, 17], [0, -100, 20]],
    cuts: [
      { id: 'ribs', name: 'Rib Cage Run', secret: true, points: [[0, 158, 16], [65, 225, 10], [165, 245, 10], [268, 242, 13]] },
      { id: 'raptor', name: 'Raptor Alley', points: [[487, 308, 14], [512, 215, 10], [525, 120, 10], [521, 24, 13]] },
    ],
    ramps: [0.02, 0.33, 0.61, 0.93], cans: cansEvery(14, [{ on: 'ribs', at: 0.5, side: 0, big: true }, { on: 'raptor', at: 0.5, side: 0 }]),
    herd: [{ at: 0.215 }, { at: 0.455 }, { at: 0.715 }], // four legs of each long-neck; the view stands the animal on them
    blocks: [{ on: 'raptor', at: 0.35, side: 0.7, r: 2.2 }, { on: 'raptor', at: 0.68, side: -0.7, r: 2.2 },
      ...row('rock', [[0.09, 0.6], [0.3, 0.6], [0.56, -0.6], [0.83, 0.6]], { r: 2.6 })],
    hazards: [...row('geyser', [[0.11, -0.3], [0.17, 0.4], [0.26, 0], [0.39, -0.4], [0.42, 0.4], [0.52, 0.3], [0.58, 0.3], [0.67, -0.3], [0.78, 0.4], [0.81, -0.4], [0.89, 0.2]]), ...row('whirl', [[0.49, -0.6], [0.86, -0.6]])],
  },
  ice: {
    name: 'Frostbite Sound', line: 'Northern lights, black water, and ice coming down.', laps: 2, medals: [75, 84, 97],
    main: [[0, 0, 28], [0, 200, 28], [80, 340, 26], [230, 400, 26], [380, 350, 26], [440, 210, 24], [560, 130, 26], [600, -20, 28], [520, -160, 26],
      [360, -200, 26], [310, -330, 24], [390, -440, 24], [340, -560, 24], [190, -590, 26], [50, -520, 24], [-70, -430, 24], [-90, -290, 26], [-10, -170, 28]],
    cuts: [{ id: 'crevasse', name: 'Blue Crevasse', secret: true, points: [[558, 132, 18], [478, 30, 10], [435, -90, 10], [362, -196, 14]] }],
    ramps: [0.02, 0.2, 0.7, 0.9], cans: cansEvery(13, [{ on: 'crevasse', at: 0.5, side: 0, big: true }]), blocks: [...[[0.07, -0.7, 4], [0.1, 0.5, 4, 5], [0.13, -0.3, 3], [0.16, 0.8, 5], [0.25, -0.7, 4], [0.28, 0.1, 4, 8], [0.31, 0.8, 4], [0.345, -0.6, 4, 5], [0.38, 0.5, 3], [0.41, -0.2, 3, 7], [0.44, 0.8, 5], [0.47, -0.7, 4],
      [0.53, 0.6, 3], [0.56, -0.5, 4, 5], [0.6, 0.6, 4], [0.63, 0, 3, 9], [0.66, -0.8, 5], [0.75, 0.5, 4, 5], [0.78, -0.3, 3], [0.81, 0.8, 4], [0.84, -0.6, 4], [0.87, 0.3, 3, 6], [0.95, 0.8, 4], [0.975, -0.7, 4]]
      .map(([at, side, r, sway]) => ({ on: 'main', at, side, r, sway }))],
    hazards: [...row('icefall', [[0.085, 0.3], [0.145, 0.4], [0.235, 0.4], [0.295, -0.5], [0.36, 0.4], [0.425, 0.4], [0.5, 0], [0.58, 0.3], [0.645, -0.4], [0.765, -0.4], [0.825, 0.2], [0.965, 0.1]])],
  },
  temple: {
    name: 'Sunken Kings', line: 'Sunrise over a drowned city. Its traps still work.', laps: 2, medals: [91, 100, 113],
    main: [[0, 0, 20], [0, 180, 20], [80, 300, 17], [60, 440, 16], [170, 540, 17], [330, 520, 17], [400, 390, 16], [340, 270, 16], [420, 160, 17], [570, 190, 17], [680, 300, 17], [810, 270, 17],
      [845, 120, 17], [740, 10, 16], [600, 0, 17], [540, -120, 17], [620, -240, 17], [570, -370, 18], [410, -395, 17], [290, -300, 16], [160, -340, 17], [30, -330, 18], [0, -190, 20]],
    levels: [[0, 0, 0], [60, 440, 0], [330, 520, 18], [680, 300, 18], [680, 300, 12, 3], [790, 285, 12], [790, 285, 6, 3], [845, 130, 6], [845, 130, 0, 3]],
    cuts: [
      { id: 'tomb', name: "The Kings' Tomb", secret: true, points: [[400, 388, 14], [465, 325, 10], [525, 255, 10], [572, 192, 13]] },
      { id: 'serpent', name: 'Serpent Canal', points: [[596, -2, 14], [490, -20, 10], [430, -130, 10], [440, -270, 10], [412, -393, 14]] },
    ],
    ramps: [0.02, 0.36, 0.55, 0.87], cans: cansEvery(15, [{ on: 'tomb', at: 0.5, side: 0, big: true }, { on: 'serpent', at: 0.5, side: 0 }]), blocks: [...row('rock', [[0.1, 0.7], [0.24, -0.7], [0.58, 0.7], [0.66, -0.7], [0.93, 0.7]], { r: 2.8 })],
    hazards: [...row('flame', [[0.07, 0.71], [0.15, -0.71], [0.29, 0.71], [0.6, -0.71], [0.64, 0.71], [0.77, -0.71], [0.8, 0.71]]), ...row('slam', [[0.12, -0.71], [0.18, 0.71], [0.21, -0.71], [0.41, 0.71], [0.49, -0.71], [0.69, 0.71], [0.72, -0.71], [0.83, -0.71], [0.96, 0.71]]),
      ...row('flame', [[0.35, 0.71], [0.65, -0.71]], { on: 'serpent' })],
  },
  volcano: {
    name: 'Cinder Run', line: 'Up the side of a live volcano at dusk. Look up.', laps: 2, medals: [88, 97, 110],
    main: [[0, 0, 20], [0, 190, 20], [-90, 310, 17], [-80, 450, 16], [50, 530, 17], [200, 500, 17], [300, 410, 16], [430, 420, 17], [560, 480, 18], [690, 400, 18], [690, 250, 17], [580, 170, 16], [600, 40, 17],
      [700, -70, 18], [660, -220, 17], [510, -270, 16], [400, -190, 16], [280, -250, 16], [230, -380, 17], [90, -400, 17], [0, -290, 18], [0, -130, 20]],
    levels: [[0, 0, 0], [50, 530, 0], [430, 420, 24], [695, 340, 24], [695, 340, 12, 3], [590, 90, 12], [590, 90, 0, 3]],
    cuts: [
      { id: 'tube', name: 'The Lava Tube', secret: true, points: [[0, 186, 16], [60, 290, 10], [110, 400, 10], [196, 502, 13]] },
      { id: 'ember', name: 'Ember Gap', points: [[690, 245, 15], [765, 160, 11], [800, 10, 11], [770, -130, 11], [664, -216, 14]] },
    ],
    ramps: [0.02, 0.21, 0.37, 0.56, 0.93], cans: cansEvery(14, [{ on: 'tube', at: 0.5, side: 0, big: true }, { on: 'ember', at: 0.5, side: 0, big: true }]), blocks: [...row('rock', [[0.13, 0.7], [0.27, -0.7], [0.48, 0.7], [0.64, -0.7], [0.8, 0.7]], { r: 2.8 })],
    hazards: [...row('bomb', [[0.07, 0.3], [0.1, -0.4], [0.155, 0.4], [0.18, -0.3], [0.25, 0.4], [0.29, 0], [0.32, -0.4], [0.34, 0.4], [0.41, -0.3], [0.46, 0.3], [0.5, -0.4], [0.52, 0.3], [0.61, 0], [0.67, 0.4], [0.71, -0.4], [0.82, -0.3], [0.97, 0.3]]), ...row('geyser', [[0.12, -0.3], [0.69, 0.1], [0.75, 0.4], [0.78, -0.4], [0.86, 0.2], [0.89, -0.3]])],
  },
  storm: {
    name: 'Stormbreak Point', line: 'Midnight, huge seas, and lightning that aims.', laps: 2, medals: [83, 92, 105], swell: 2.3,
    main: [[0, 0, 24], [0, 240, 24], [100, 370, 22], [250, 360, 20], [340, 240, 20], [480, 200, 22], [620, 270, 22], [770, 240, 22], [850, 110, 22], [800, -40, 22], [660, -80, 20], [600, -210, 20],
      [700, -330, 22], [650, -470, 22], [490, -510, 22], [350, -430, 20], [210, -480, 20], [70, -430, 22], [0, -290, 24], [0, -140, 24]],
    cuts: [{ id: 'sluice', name: "Wrecker's Sluice", secret: true, points: [[803, -34, 17], [830, -130, 11], [800, -240, 11], [702, -328, 14]] }],
    ramps: [0.02, 0.19, 0.32, 0.67, 0.87], cans: cansEvery(14, [{ on: 'sluice', at: 0.5, side: 0, big: true }]), blocks: [],
    hazards: [...row('bolt', [[0.07, 0.3], [0.1, -0.4], [0.13, 0.4], [0.16, 0], [0.24, -0.4], [0.27, 0.4], [0.37, -0.3], [0.4, 0.4], [0.43, -0.4], [0.49, 0.3], [0.53, -0.4], [0.57, 0], [0.62, 0.4], [0.71, 0.3], [0.74, -0.4], [0.78, 0.4], [0.81, 0], [0.84, -0.4], [0.91, 0.4], [0.95, -0.3]]), ...row('spout', [[0.22, 0.3], [0.35, 0], [0.46, 0], [0.6, -0.2], [0.76, 0], [0.93, 0]])],
  },
  neon: {
    name: 'Neon Tideway', line: 'The night highway of 2099. Hit the pads, dodge the lasers.', laps: 2, medals: [74, 83, 96],
    main: [[0, 0, 20], [0, 220, 20], [70, 380, 18], [230, 440, 18], [370, 360, 18], [430, 210, 18], [560, 140, 18], [710, 190, 18], [830, 110, 18], [820, -60, 18], [690, -130, 18], [560, -90, 18],
      [440, -170, 18], [480, -310, 18], [400, -440, 16], [250, -470, 9], [110, -430, 10], [20, -300, 18], [0, -150, 20]],
    levels: [[0, 0, 0], [0, 220, 0], [230, 440, 20], [425, 230, 20], [425, 230, 6, 3], [560, 140, 6], [800, 150, 24], [825, -40, 24], [825, -40, 8, 3], [440, -170, 0], [350, -462, 0], [130, -438, 20], [25, -310, 20], [25, -310, 0, 3]],
    pipe: [[350, -462], [130, -438]],
    cuts: [{ id: 'service', name: 'Service Tunnel', secret: true, points: [[590, 142, 15], [662, 108, 11], [702, 30, 11], [690, -60, 11], [610, -110, 14]] }],
    ramps: [0.02, 0.14, 0.24, 0.6, 0.93], cans: cansEvery(14, [{ on: 'service', at: 0.5, side: 0, big: true }]), blocks: [...row('barge', [[0.08, 0.75], [0.2, -0.75], [0.31, 0.75], [0.44, -0.75], [0.56, 0.75], [0.68, -0.75], [0.85, 0.75], [0.96, -0.75]], { r: 2.7, flow: 24 })],
    hazards: [...row('pad', [[0.05, 0], [0.1, 0.4], [0.17, -0.4], [0.27, 0], [0.33, 0.4], [0.39, -0.4], [0.47, 0], [0.54, 0.4], [0.65, -0.4], [0.73, 0], [0.87, 0], [0.97, 0.3]]), ...row('laser', [[0.065, -0.71], [0.085, 0.71], [0.18, 0.71], [0.2, -0.71], [0.31, -0.71], [0.36, 0.71], [0.42, -0.71], [0.45, 0.71], [0.53, -0.71], [0.56, 0.71], [0.67, -0.71], [0.69, 0.71], [0.71, -0.71]]),
      ...row('pad', [[0.3, 0], [0.5, 0], [0.7, 0]], { on: 'service' })],
  },
};

// Catmull-Rom through the points, then resampled every ~3 m: [{x, z, w, tx, tz, s}] (s = distance from the start).
function samplePath(points, closed, step = 3) {
  const n = points.length, at = i => points[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  const fine = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < 40; k++) {
      const u = k / 40;
      fine.push([0, 1, 2].map(c => 0.5 * (2 * p[1][c] + (p[2][c] - p[0][c]) * u + (2 * p[0][c] - 5 * p[1][c] + 4 * p[2][c] - p[3][c]) * u * u + (3 * p[1][c] - p[0][c] - 3 * p[2][c] + p[3][c]) * u * u * u)));
    }
  }
  fine.push(closed ? fine[0] : points[n - 1].slice());
  const out = [];
  let s = 0, next = 0;
  for (let i = 1; i < fine.length; i++) {
    const a = fine[i - 1], b = fine[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (next <= s + d && d > 0) {
      const u = (next - s) / d;
      out.push({ x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, w: a[2] + (b[2] - a[2]) * u, tx: (b[0] - a[0]) / d, tz: (b[1] - a[1]) / d, s: next });
      next += step;
    }
    s += d;
  }
  if (!closed) { const a = out[out.length - 1], e = points[n - 1]; out.push({ x: e[0], z: e[1], w: e[2], tx: a.tx, tz: a.tz, s }); }
  out.length_ = s;
  return out;
}

// Points are 3 m apart, so from one that is d away, none of the next (d - best) / 3 can be nearer: skip them.
// Nothing within `bd`: p is null. (Math.sqrt: Math.hypot is many times slower, and this runs a million times a map.)
function nearest(path, x, z, bd = Infinity) {
  let best = null;
  for (let i = 0; i < path.length;) {
    const p = path[i], dx = p.x - x, dz = p.z - z, d = Math.sqrt(dx * dx + dz * dz);
    if (d < bd) { bd = d; best = p; }
    i += Math.max(1, Math.floor((d - bd) / 3.01));
  }
  return { p: best, d: bd };
}

// How far round the loop a point on a corridor is. A cut's distance stretches over the stretch of loop it skips.
const lapS = (course, n) => n.cut ? (n.cut.from + (n.cut.to - n.cut.from) * n.p.s / n.cut.path.length_) % course.length : n.p.s;

function buildCourse(id = 'cay') {
  const def = COURSES[id], main = samplePath(def.main, true), length = main.length_;
  const paths = { main };
  const cuts = def.cuts.map(c => {
    const path = samplePath(c.points, false);
    paths[c.id] = path;
    // Where it leaves and rejoins the loop, so progress along a cut maps onto the loop.
    const from = nearest(main, path[0].x, path[0].z).p.s;
    let to = nearest(main, path[path.length - 1].x, path[path.length - 1].z).p.s;
    if (to < from) to += length;
    return { ...c, path, from, to };
  });
  const along = (x, z) => { const { p } = nearest(main, x, z); return p.s + (x - p.x) * p.tx + (z - p.z) * p.tz; };
  const course = { id, def, main, cuts, length, swell: def.swell ?? 1 };
  course.levels = def.levels?.map(([x, z, y, d = 0]) => ({ s: Math.max(0, along(x, z) + d), y }));
  course.pipe = def.pipe && { from: along(...def.pipe[0]), to: along(...def.pipe[1]) };
  // A point `at` (fraction) along a corridor, `side` (-1..1) across it.
  const place = o => {
    const path = paths[o.on], p = path[Math.min(path.length - 1, Math.round(o.at * (path.length - 1)))];
    const k = (o.side || 0) * p.w * 0.7;
    const x = p.x - p.tz * k, z = p.z + p.tx * k;
    return { ...o, x, z, tx: p.tx, tz: p.tz, w: p.w, level: levelAt(course, x, z) };
  };
  course.ramps = def.ramps.map(r => place(typeof r === 'number' ? { on: 'main', at: r } : r));
  course.cans = [...def.cans, ...course.ramps.filter(r => r.on === 'main').map(r => ({ on: 'main', at: r.at + 33 / length, side: 0, big: true, y: 4 }))].map(place);
  course.hazards = def.hazards.map(h => {
    const o = place({ off: (h.at * 7.3) % 1, ...HAZARDS[h.kind], ...h });
    if (o.wide === 'half') o.wide = o.w * 0.5;
    return o;
  });
  course.herd = (def.herd ?? []).map(h => place({ on: 'main', side: 0, ...h }));
  // A long-neck's feet: 5 m either side of the middle and 7 m apart, so there is room to go between them.
  const feet = course.herd.flatMap(h => [-1, 1].flatMap(a => [-1, 1].map(b => ({ kind: 'leg', r: 1.3, x: h.x - h.tz * a * 6 + h.tx * b * 5, z: h.z + h.tx * a * 6 + h.tz * b * 5, tx: h.tx, tz: h.tz, side: 0, w: h.w, level: h.level }))));
  course.blocks = [...def.blocks.map(o => ({ ...place(o), ...(o.flow && { course }) })), ...feet];
  return course;
}
// Where a block or hazard is at time t: some drift across the channel, some travel round the loop. Also which way the
// channel runs there, and the water's level.
function blockAt(o, t) {
  if (o.flow) {
    const c = o.course, s = (((o.at * c.length + o.flow * t) % c.length) + c.length) % c.length, i = Math.floor(s / 3) % c.main.length, p = c.main[i], f = s - p.s, k = o.side * p.w * 0.7;
    return [p.x + p.tx * f - p.tz * k, p.z + p.tz * f + p.tx * k, p.tx, p.tz, levelAtS(c, s)];
  }
  const k = o.sway ? Math.sin(t * (o.beat ?? 0.6) + o.at * 40) * o.sway : 0;
  return [o.x - o.tz * k, o.z + o.tx * k, o.tx, o.tz, o.level];
}

// Which corridor a place belongs to: the loop first, else the cut it is deepest inside. inside > 0 means ashore.
function locate(course, x, z, hull = 0) {
  const m = nearest(course.main, x, z);
  let best = { p: m.p, d: m.d, cut: null, inside: m.d - m.p.w + hull };
  if (best.inside <= 0) return best;
  for (const cut of course.cuts) {
    const n = nearest(cut.path, x, z, best.inside + 30); // no corridor is 30 m each way
    if (!n.p) continue;
    const inside = n.d - n.p.w + hull;
    if (inside < best.inside && best.inside > 0) best = { p: n.p, d: n.d, cut, inside };
  }
  return best;
}
// The water's height before waves.
function levelAtS(course, s) {
  const L = course.levels;
  if (!L) return 0;
  s = (s + course.length) % course.length;
  for (let i = 1; i < L.length; i++) if (s < L[i].s) return L[i - 1].y + (L[i].y - L[i - 1].y) * Math.max(0, s - L[i - 1].s) / (L[i].s - L[i - 1].s);
  return L[L.length - 1].y;
}
function levelAt(course, x, z, n = null) {
  if (!course.levels) return 0;
  n ??= locate(course, x, z);
  const past = n.cut ? 0 : Math.max(-1.5, Math.min(1.5, (x - n.p.x) * n.p.tx + (z - n.p.z) * n.p.tz)); // between two samples
  return levelAtS(course, lapS(course, n) + past);
}

// Signed distance to the water's edge: negative in a corridor, positive on land.
const shoreDistance = (course, x, z) => locate(course, x, z).inside;

// The waves. The water shader in world.js uses the same three waves, so the boat sits on what you see.
const WAVES = [[0.09, 0, 1.6, 0.22], [0, 0.13, -2.1, 0.16], [0.17, 0.17, 2.6, 0.1]]; // [kx, kz, speed, height]
const waveHeight = (x, z, t) => WAVES.reduce((h, [kx, kz, w, a]) => h + a * Math.sin(x * kx + z * kz + t * w), 0);
// The top of the water anywhere on a course.
const seaAt = (course, x, z, t) => waveHeight(x, z, t) * course.swell + levelAt(course, x, z);
