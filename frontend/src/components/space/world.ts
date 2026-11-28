export type Point = { x: number; y: number };
export type Direction = 'up' | 'down' | 'left' | 'right';

export const directions: Record<Direction, Point> = {
  up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
};

export const viewSize = { x: 384, y: 240 };
const worldSize = { x: 832, y: 608 };
const tile = 16;

export const spawn = { x: 396, y: 338 };
export const treasure = { x: 708, y: 260 };
const inscription = { x: 633, y: 408, scale: 1.25 };
const crystals = [
  { x: 687, y: 260, scale: 1.7 }, { x: 729, y: 260, scale: 1.7 },
  { x: 162, y: 233, scale: 1.2 }, { x: 203, y: 174, scale: 0.8 },
  { x: 292, y: 449, scale: 1.3 }, { x: 516, y: 337, scale: 0.9 },
  inscription, { x: 615, y: 155, scale: 0.9 },
];

export const encounters = [
  {
    id: 'mira', name: 'Mira, the cartographer', x: 304, y: 285, color: '#69dfcb',
    question: 'A straight line passes through (0, 1) and (2, 5). What value does it give at x = 1?',
    expected: [3], clue: 'Head southeast past the landing pad to the amber-roofed house. Talk to Kepler.',
  },
  {
    id: 'kepler', name: 'Kepler, the mechanic', x: 390, y: 425, color: '#f8b65e',
    question: 'Four points have distinct x-coordinates. What is the lowest degree bound that always guarantees an interpolating polynomial?',
    expected: [3], clue: 'Follow the crater lake’s southern shore east. Find the lone blue rock with writing on it.',
  },
  {
    id: 'inscription', name: 'Inscription on the blue rock', ...inscription,
    question: 'Which polynomial interpolates (0, 1), (1, 2), and (2, 5)?',
    expected: [1, 0, 1], clue: 'Follow the lake’s east bank north. The treasure is between the twin blue crystals.',
  },
] as const;

export type Encounter = (typeof encounters)[number];
export type Target = Encounter | 'treasure';

function noise(x: number, y: number) {
  return ((Math.imul(x + 11, 374761393) ^ Math.imul(y + 17, 668265263)) >>> 11) % 1024 / 1024;
}

function land(x: number, y: number) {
  return ((x - 26) / 22) ** 2 + ((y - 18) / 15) ** 2 < 1.02 + (noise(x, y) - 0.5) * 0.11;
}

function water(x: number, y: number) {
  return ((x - 37) / 4.7) ** 2 + ((y - 20) / 6.2) ** 2 < 1;
}

function bridge(x: number, y: number) {
  return y === 16 && x >= 32 && x <= 42;
}

const houses = [
  { x: 245, y: 237, width: 44, depth: 31, roof: '#408986', light: '#83e3c3' },
  { x: 413, y: 388, width: 48, depth: 32, roof: '#985e43', light: '#ffd28b' },
  { x: 466, y: 142, width: 45, depth: 30, roof: '#794e9c', light: '#e1b4ff' },
];

function inside(point: Point, x: number, y: number, width: number, depth: number) {
  return point.x >= x && point.x < x + width && point.y >= y && point.y < y + depth;
}

export function canWalk(point: Point) {
  const x = Math.floor(point.x / tile);
  const y = Math.floor(point.y / tile);
  if (!land(x, y) || (water(x, y) && !bridge(x, y))) return false;
  if (crystals.some(({ x, y, scale }) => inside(point, x - 7 * scale, y - 20 * scale, 15 * scale, 24 * scale))) return false;
  if (houses.some((house) => inside(point, house.x, house.y, house.width, house.depth))) return false;
  return !hasStone(x, y) || !inside(point, x * tile + 4, y * tile + 7, 8, 9);
}

export function nearestTarget(point: Point, clues: number, opened: boolean): Target | null {
  if (opened) return null;
  const next = encounters[clues];
  if (!next && clues !== encounters.length) return null;
  const target = next ?? treasure;
  if (Math.hypot(point.x - target.x, point.y - target.y) > 24) return null;
  return next ?? 'treasure';
}

function rect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function crystal(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  rect(ctx, '#242749', -7, -3, 15, 5);
  rect(ctx, '#416abc', -4, -12, 9, 11);
  rect(ctx, '#71cfff', -6, -14, 6, 12);
  rect(ctx, '#458bd4', 0, -17, 5, 13);
  rect(ctx, '#a6f0ff', -3, -20, 4, 14);
  rect(ctx, '#deffff', -2, -18, 2, 6);
  rect(ctx, '#63b8eb', 5, -9, 3, 7);
  ctx.restore();
}

function rock(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  rect(ctx, '#222343', x - 1, y + 1, size + 3, 4);
  rect(ctx, '#50527c', x, y - 2, size + 1, 4);
  rect(ctx, '#726a98', x + 1, y - 4, Math.max(2, size - 2), 3);
}

function drawHouse(ctx: CanvasRenderingContext2D, house: (typeof houses)[number]) {
  const { x, y, width: w, depth, roof, light } = house;
  rect(ctx, '#202341', x - 4, y + depth - 5, w + 13, 11);
  rect(ctx, '#a09fbc', x + 2, y + 10, w - 4, depth - 10);
  rect(ctx, '#665a86', x + w - 10, y + 12, 8, depth - 12);
  rect(ctx, '#3d3457', x - 4, y + 10, w + 8, 7);
  rect(ctx, roof, x - 4, y + 5, w + 8, 7);
  rect(ctx, roof, x + 1, y, w - 2, 6);
  rect(ctx, roof, x + 6, y - 5, w - 12, 6);
  rect(ctx, roof, x + 11, y - 9, w - 22, 5);
  rect(ctx, light, x + 11, y - 9, w - 22, 1);
  rect(ctx, '#373454', x + 7, y + 20, 9, 8);
  rect(ctx, light, x + 8, y + 21, 7, 5);
  rect(ctx, '#373454', x + w - 13, y + 20, 6, 8);
  rect(ctx, light, x + w - 12, y + 21, 4, 5);
  rect(ctx, '#312845', x + 20, y + 20, 11, depth - 19);
  rect(ctx, '#574168', x + 22, y + 22, 7, depth - 22);
  rect(ctx, '#9486a3', x + 19, y + depth + 1, 13, 3);
}

function pathTile(x: number, y: number) {
  return (y === 20 && x >= 15 && x <= 32)
    || (x === 24 && y >= 20 && y <= 27)
    || (x === 31 && y >= 11 && y <= 20)
    || (y === 16 && x >= 31 && x <= 44)
    || (x === 18 && y >= 17 && y <= 20);
}

function hasStone(x: number, y: number) {
  return land(x, y) && !water(x, y) && !bridge(x, y) && !pathTile(x, y) && noise(x, y) > 0.91;
}

export function paintWorld(ctx: CanvasRenderingContext2D) {
  rect(ctx, '#101329', 0, 0, worldSize.x, worldSize.y);
  for (let y = 0; y < worldSize.y; y += 7) {
    for (let x = 0; x < worldSize.x; x += 7) {
      const n = noise(x + 7, y + 13);
      if (n > 0.96) rect(ctx, n > 0.985 ? '#9daccd' : '#454c77', x, y, n > 0.995 ? 2 : 1, 1);
    }
  }
  for (let y = 0; y < worldSize.y / tile; y += 1) {
    for (let x = 0; x < worldSize.x / tile; x += 1) {
      if (!land(x, y)) continue;
      const px = x * tile;
      const py = y * tile;
      const n = noise(x, y);
      if (!land(x, y + 1)) {
        rect(ctx, '#30274d', px, py + 15, tile, 8);
        rect(ctx, '#44345c', px, py + 15, tile, 4);
      }
      const isBridge = bridge(x, y);
      const isWater = water(x, y) && !isBridge;
      const isPath = pathTile(x, y);
      const shades = isWater ? ['#243953', '#263e59', '#294662']
        : isPath ? ['#777399', '#7e7aa0', '#827ca5'] : ['#5c608a', '#62648d', '#656891'];
      rect(ctx, shades[Math.floor(n * shades.length)], px, py, tile, tile);
      if (!land(x, y - 1)) rect(ctx, '#8484ab', px, py, tile, 2);
      if (isBridge) {
        rect(ctx, '#69536d', px, py + 1, tile, 14);
        for (let step = 0; step < tile; step += 4) rect(ctx, '#c29a83', px + step, py + 2, 3, 11);
        rect(ctx, '#edd0a5', px, py + 1, tile, 1);
        rect(ctx, '#533d54', px, py + 13, tile, 2);
      } else if (isWater) {
        if (n > 0.28) rect(ctx, '#42637b', px + 3, py + 4 + Math.floor(n * 7), 8, 1);
        if (!water(x, y + 1)) rect(ctx, '#4d7189', px, py + 14, tile, 2);
      } else {
        rect(ctx, isPath ? '#9690b3' : '#777aa2', px + 4, py + 3, 2, 1);
        rect(ctx, '#52577e', px + 10, py + 8, n > 0.7 ? 3 : 1, 1);
        if (hasStone(x, y)) rock(ctx, px + 5, py + 11, 4);
      }
    }
  }

  // Landmarks double as the directions given by the three NPCs.
  rect(ctx, '#414963', 367, 306, 59, 53);
  rect(ctx, '#929bb9', 370, 308, 53, 48);
  rect(ctx, '#5e6787', 373, 311, 47, 42);
  rect(ctx, '#dad9c3', 382, 319, 3, 22);
  rect(ctx, '#dad9c3', 409, 319, 3, 22);
  rect(ctx, '#dad9c3', 385, 328, 24, 3);
  for (const x of [370, 420]) {
    for (const y of [309, 353]) rect(ctx, '#f0ba76', x, y, 3, 3);
  }
  for (const { x, y, scale } of crystals) {
    crystal(ctx, x, y, scale);
  }
  rect(ctx, '#224973', inscription.x - 4, inscription.y - 7, 9, 5);
  rect(ctx, '#c0f2f4', inscription.x - 3, inscription.y - 6, 6, 1);
  rect(ctx, '#c0f2f4', inscription.x - 3, inscription.y - 4, 4, 1);
  for (const house of houses) drawHouse(ctx, house);
}

function person(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, player: boolean, stride: number, facing: number) {
  x = Math.round(x);
  y = Math.round(y);
  rect(ctx, '#272644', x - 7, y - 2, 14, 4);
  rect(ctx, '#21243e', x - 6, y - 13, 12, 10);
  rect(ctx, color, x - 5, y - 12, 10, 7);
  rect(ctx, '#f4e0c8', x - 4, y - 20, 8, 8);
  rect(ctx, player ? '#e8eef6' : color, x - 6, y - 21, 12, 4);
  rect(ctx, player ? '#67cbeb' : '#634779', x - 3 + facing, y - 17, 5, 3);
  rect(ctx, '#252943', x - 4, y - 5 + stride, 3, 4);
  rect(ctx, '#252943', x + 1, y - 5 - stride, 3, 4);
  if (player) rect(ctx, '#f8b969', x - 7 - facing, y - 11, 2, 5);
}

function chest(ctx: CanvasRenderingContext2D, opened: boolean) {
  const { x, y } = treasure;
  rect(ctx, '#282642', x - 10, y - 2, 20, 5);
  rect(ctx, '#b76d46', x - 9, y - 8, 18, 8);
  rect(ctx, '#ffca68', x - 8, y - 10, 16, 4);
  rect(ctx, '#fff0a5', x - 2, y - 7, 4, 5);
  if (opened) {
    rect(ctx, '#ffda77', x - 7, y - 17, 14, 4);
    rect(ctx, '#fff7cf', x - 1, y - 27, 2, 6);
    rect(ctx, '#fff7cf', x - 3, y - 25, 6, 2);
  }
}

export function cameraOrigin(player: Point): Point {
  return {
    x: Math.round(Math.max(0, Math.min(worldSize.x - viewSize.x, player.x - viewSize.x / 2))),
    y: Math.round(Math.max(0, Math.min(worldSize.y - viewSize.y, player.y - viewSize.y / 2))),
  };
}

export function paintFrame(
  ctx: CanvasRenderingContext2D, backdrop: HTMLCanvasElement, player: Point,
  clues: number, opened: boolean, time: number, moving: boolean, facing: number,
) {
  const { x: cameraX, y: cameraY } = cameraOrigin(player);
  ctx.drawImage(backdrop, cameraX, cameraY, viewSize.x, viewSize.y, 0, 0, viewSize.x, viewSize.y);
  ctx.save();
  ctx.translate(-cameraX, -cameraY);
  const figures = [...encounters.filter((encounter) => 'color' in encounter).map((encounter) => ({ ...encounter, player: false })),
    { ...player, id: null, color: '#def4ff', player: true }].sort((a, b) => a.y - b.y);
  if (clues === encounters.length) chest(ctx, opened);
  for (const figure of figures) {
    const stride = figure.player && moving ? Math.floor(time / 94) % 2 : 0;
    person(ctx, figure.x, figure.y, figure.color, figure.player, stride, figure.player ? facing : 0);
    if (figure.id === 'mira' && clues === 0) {
      const y = figure.y - 31 - Math.floor(time / 350) % 2;
      rect(ctx, '#222749', figure.x - 5, y - 2, 10, 9);
      rect(ctx, '#ffe19a', figure.x - 1, y - 1, 2, 4);
      rect(ctx, '#ffe19a', figure.x - 1, y + 4, 2, 2);
    }
  }
  ctx.restore();
}

export function createBackdrop() {
  const canvas = document.createElement('canvas');
  canvas.width = worldSize.x;
  canvas.height = worldSize.y;
  const context = canvas.getContext('2d');
  if (context) paintWorld(context);
  return canvas;
}
