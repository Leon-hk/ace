export type Point = { x: number; y: number };
type TileEllipse = readonly [x: number, y: number, radiusX: number, radiusY: number];
type TileRect = readonly [left: number, top: number, right: number, bottom: number];
export type House = Point & { width: number; depth: number; roof: string; light: string };
export type Encounter = Point & { id: string; name: string; clue: string; color?: string };
type Crystal = Point & { scale: number };

export type SpaceMap = {
  title: string;
  treasureName: string;
  spawn: Point;
  treasure: Point;
  inscription: Crystal;
  crystals: Crystal[];
  houses: House[];
  encounters: [Encounter, Encounter, Encounter];
  land: TileEllipse[];
  pools: TileEllipse[];
  bridges: TileRect[];
  trails: TileRect[];
  seed: number;
  palette: {
    sky: string;
    stars: [string, string];
    rim: [string, string, string];
    soil: [string, string, string];
    trail: [string, string, string];
    pool: [string, string, string];
    ripple: string;
    crystal: [string, string, string];
  };
};

const blueRock = { x: 633, y: 408, scale: 1.25 };
const warmRock = { x: 642, y: 200, scale: 1.4 };
const iceSlab = { x: 253, y: 227, scale: 1.5 };

export const maps = {
  lagrange: {
    title: 'Lagrange Outpost', treasureName: 'star crystal',
    spawn: { x: 396, y: 338 }, treasure: { x: 708, y: 260 }, inscription: blueRock,
    land: [[26, 18, 22, 15]], pools: [[37, 20, 4.7, 6.2]], bridges: [[32, 16, 42, 16]],
    trails: [[15, 20, 32, 20], [24, 20, 24, 27], [31, 11, 31, 20], [31, 16, 44, 16], [18, 17, 18, 20]],
    seed: 0,
    palette: {
      sky: '#101329', stars: ['#454c77', '#9daccd'], rim: ['#30274d', '#44345c', '#8484ab'],
      soil: ['#5c608a', '#62648d', '#656891'], trail: ['#777399', '#7e7aa0', '#827ca5'],
      pool: ['#243953', '#263e59', '#294662'], ripple: '#4d7189', crystal: ['#416abc', '#71cfff', '#a6f0ff'],
    },
    crystals: [
      { x: 687, y: 260, scale: 1.7 }, { x: 729, y: 260, scale: 1.7 }, { x: 162, y: 233, scale: 1.2 },
      { x: 203, y: 174, scale: 0.8 }, { x: 292, y: 449, scale: 1.3 }, { x: 516, y: 337, scale: 0.9 },
      blueRock, { x: 615, y: 155, scale: 0.9 },
    ],
    houses: [
      { x: 245, y: 237, width: 44, depth: 31, roof: '#408986', light: '#83e3c3' },
      { x: 413, y: 388, width: 48, depth: 32, roof: '#985e43', light: '#ffd28b' },
      { x: 466, y: 142, width: 45, depth: 30, roof: '#794e9c', light: '#e1b4ff' },
    ],
    encounters: [
      { id: 'mira', name: 'Mira, the cartographer', x: 304, y: 285, color: '#69dfcb',
        clue: 'Head southeast past the landing pad to the amber-roofed house.' },
      { id: 'kepler', name: 'Kepler, the mechanic', x: 390, y: 425, color: '#f8b65e',
        clue: 'Follow the crater lake’s southern shore east.' },
      { id: 'blue-rock', name: 'Inscription on the blue rock', ...blueRock,
        clue: 'Follow the lake’s east bank north.' },
    ],
  },
  cinder: {
    title: 'Cinder Relay', treasureName: 'relay core',
    spawn: { x: 215, y: 374 }, treasure: { x: 694, y: 332 }, inscription: warmRock,
    land: [[15, 19, 12, 14], [37, 18, 12, 15]], pools: [[14, 13, 4.5, 4], [38, 23, 3.7, 5]],
    bridges: [[23, 19, 29, 20]], trails: [[8, 21, 23, 21], [23, 20, 23, 21], [29, 19, 34, 19], [33, 13, 33, 19], [33, 13, 41, 13], [43, 13, 43, 22]],
    seed: 27,
    palette: {
      sky: '#211521', stars: ['#603c58', '#ddac9a'], rim: ['#3e2029', '#603132', '#d48564'],
      soil: ['#824c45', '#8a5149', '#91574e'], trail: ['#aa6f59', '#b47760', '#bd7d64'],
      pool: ['#943c36', '#ab4835', '#bb5437'], ripple: '#ed9b50', crystal: ['#c3653f', '#ffb04f', '#ffdfa2'],
    },
    crystals: [
      { x: 163, y: 239, scale: 1.2 }, { x: 254, y: 279, scale: 1.5 }, { x: 342, y: 289, scale: 1 },
      { x: 470, y: 351, scale: 1 }, warmRock, { x: 673, y: 332, scale: 1.35 }, { x: 716, y: 332, scale: 1.45 },
      { x: 548, y: 411, scale: 1.3 }, { x: 690, y: 240, scale: 0.8 },
    ],
    houses: [
      { x: 120, y: 297, width: 38, depth: 31, roof: '#7d4849', light: '#ffc98e' },
      { x: 500, y: 275, width: 45, depth: 33, roof: '#7b506f', light: '#f5bcfc' },
      { x: 237, y: 418, width: 43, depth: 29, roof: '#584c71', light: '#f4b46c' },
    ],
    encounters: [
      { id: 'sol', name: 'Sol, the rover pilot', x: 138, y: 350, color: '#ffc073',
        clue: 'Head east across the metal bridge.' },
      { id: 'iona', name: 'Iona, the relay engineer', x: 484, y: 313, color: '#e6a9ff',
        clue: 'Take the trail northeast.' },
      { id: 'warm-rock', name: 'Inscription on the amber crystal', ...warmRock,
        clue: 'Follow the eastern edge south.' },
    ],
  },
  nacre: {
    title: 'Nacre Observatory', treasureName: 'frost lens',
    spawn: { x: 570, y: 432 }, treasure: { x: 466, y: 176 }, inscription: iceSlab,
    land: [[25, 19, 22, 16]], pools: [[26, 19, 11, 6.7], [38, 8, 4, 3]],
    bridges: [[15, 19, 37, 19]], trails: [[24, 29, 39, 29], [39, 23, 39, 29], [10, 28, 24, 28], [10, 14, 10, 28], [10, 14, 14, 14], [14, 11, 29, 11]],
    seed: 73,
    palette: {
      sky: '#112534', stars: ['#466e88', '#c5ecff'], rim: ['#29445d', '#406984', '#aecfe3'],
      soil: ['#567f94', '#5d879d', '#648ca1'], trail: ['#729eb0', '#7ba6b8', '#83adbf'],
      pool: ['#1d4a61', '#26576d', '#31657a'], ripple: '#69a4bc', crystal: ['#5ba9aa', '#a1f3dd', '#d8ffef'],
    },
    crystals: [
      iceSlab, { x: 445, y: 176, scale: 1.55 }, { x: 489, y: 176, scale: 1.55 },
      { x: 647, y: 348, scale: 1.35 }, { x: 346, y: 405, scale: 1.15 }, { x: 137, y: 331, scale: 1.1 },
      { x: 583, y: 213, scale: 1.4 }, { x: 489, y: 470, scale: 1 }, { x: 403, y: 125, scale: 1 },
    ],
    houses: [
      { x: 614, y: 329, width: 42, depth: 31, roof: '#426f91', light: '#b2f5ff' },
      { x: 358, y: 447, width: 46, depth: 32, roof: '#537c75', light: '#b3ffd3' },
      { x: 293, y: 154, width: 42, depth: 31, roof: '#527095', light: '#d3e9ff' },
    ],
    encounters: [
      { id: 'vela', name: 'Vela, the astronomer', x: 627, y: 381, color: '#b4e7ff',
        clue: 'Follow the southern rim west to the green-roofed research lab.' },
      { id: 'noa', name: 'Noa, the lab technician', x: 387, y: 494, color: '#b3ffd3',
        clue: 'Go northwest around the basin.' },
      { id: 'ice-slab', name: 'Inscription on the ice slab', ...iceSlab,
        clue: 'Follow the northern rim east.' },
    ],
  },
} satisfies Record<string, SpaceMap>;

export type MapId = keyof typeof maps;
