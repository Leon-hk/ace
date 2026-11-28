import type { Encounter, House, Point, SpaceMap } from './maps';

export type Direction = 'up' | 'down' | 'left' | 'right';

export const directions: Record<Direction, Point> = {
  up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
};

export const viewSize = { x: 384, y: 240 };
const worldSize = { x: 832, y: 608 };
const tile = 16;

export type Target = Encounter | 'treasure';

export function checkpoint(map: SpaceMap, clues: number, opened: boolean): Point {
  if (opened) return map.treasure;
  const last = map.encounters[clues - 1];
  return last ? { x: last.x, y: last.y + 13 } : map.spawn;
}

function noise(x: number, y: number) {
  return ((Math.imul(x + 11, 374761393) ^ Math.imul(y + 17, 668265263)) >>> 11) % 1024 / 1024;
}

function land(map: SpaceMap, x: number, y: number) {
  return map.land.some(([cx, cy, rx, ry]) =>
    ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1.02 + (noise(x + map.seed, y) - 0.5) * 0.11);
}

function water(map: SpaceMap, x: number, y: number) {
  return map.pools.some(([cx, cy, rx, ry]) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1);
}

function onTiles(regions: SpaceMap['bridges'], x: number, y: number) {
  return regions.some(([left, top, right, bottom]) => x >= left && x <= right && y >= top && y <= bottom);
}

function inside(point: Point, x: number, y: number, width: number, depth: number) {
  return point.x >= x && point.x < x + width && point.y >= y && point.y < y + depth;
}

export function canWalk(map: SpaceMap, point: Point) {
  const x = Math.floor(point.x / tile);
  const y = Math.floor(point.y / tile);
  if (!onTiles(map.bridges, x, y) && (!land(map, x, y) || water(map, x, y))) return false;
  if (map.crystals.some(({ x, y, scale }) => inside(point, x - 7 * scale, y - 20 * scale, 15 * scale, 24 * scale))) return false;
  if (map.houses.some((house) => inside(point, house.x, house.y, house.width, house.depth))) return false;
  return !hasStone(map, x, y) || !inside(point, x * tile + 4, y * tile + 7, 8, 9);
}

export function nearestTarget(map: SpaceMap, point: Point, clues: number, opened: boolean): Target | null {
  if (opened) return null;
  const { encounters, treasure } = map;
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

function crystal(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, colors: SpaceMap['palette']['crystal']) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  rect(ctx, '#242749', -7, -3, 15, 5);
  rect(ctx, colors[0], -4, -12, 9, 11);
  rect(ctx, colors[1], -6, -14, 6, 12);
  rect(ctx, colors[0], 0, -17, 5, 13);
  rect(ctx, colors[2], -3, -20, 4, 14);
  rect(ctx, '#deffff', -2, -18, 2, 6);
  rect(ctx, colors[1], 5, -9, 3, 7);
  ctx.restore();
}

function rock(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  rect(ctx, '#222343', x - 1, y + 1, size + 3, 4);
  rect(ctx, '#50527c', x, y - 2, size + 1, 4);
  rect(ctx, '#726a98', x + 1, y - 4, Math.max(2, size - 2), 3);
}

function drawHouse(ctx: CanvasRenderingContext2D, house: House) {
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

function hasStone(map: SpaceMap, x: number, y: number) {
  return land(map, x, y) && !water(map, x, y) && !onTiles(map.bridges, x, y)
    && !onTiles(map.trails, x, y) && noise(x + map.seed, y) > 0.91;
}

function paintWorld(ctx: CanvasRenderingContext2D, map: SpaceMap) {
  const { palette, inscription, spawn, houses, crystals } = map;
  rect(ctx, palette.sky, 0, 0, worldSize.x, worldSize.y);
  for (let y = 0; y < worldSize.y; y += 7) {
    for (let x = 0; x < worldSize.x; x += 7) {
      const n = noise(x + 7 + map.seed, y + 13);
      if (n > 0.96) rect(ctx, palette.stars[Number(n > 0.985)], x, y, n > 0.995 ? 2 : 1, 1);
    }
  }
  for (let y = 0; y < worldSize.y / tile; y += 1) {
    for (let x = 0; x < worldSize.x / tile; x += 1) {
      const isBridge = onTiles(map.bridges, x, y);
      if (!isBridge && !land(map, x, y)) continue;
      const px = x * tile;
      const py = y * tile;
      const n = noise(x + map.seed, y);
      if (!land(map, x, y + 1)) {
        rect(ctx, palette.rim[0], px, py + 15, tile, 8);
        rect(ctx, palette.rim[1], px, py + 15, tile, 4);
      }
      const isWater = water(map, x, y) && !isBridge;
      const isPath = onTiles(map.trails, x, y);
      const shades = isWater ? palette.pool : isPath ? palette.trail : palette.soil;
      rect(ctx, shades[Math.floor(n * shades.length)], px, py, tile, tile);
      if (!land(map, x, y - 1)) rect(ctx, palette.rim[2], px, py, tile, 2);
      if (isBridge) {
        rect(ctx, '#69536d', px, py + 1, tile, 14);
        for (let step = 0; step < tile; step += 4) rect(ctx, '#c29a83', px + step, py + 2, 3, 11);
        rect(ctx, '#edd0a5', px, py + 1, tile, 1);
        rect(ctx, '#533d54', px, py + 13, tile, 2);
      } else if (isWater) {
        if (n > 0.28) rect(ctx, palette.ripple, px + 3, py + 4 + Math.floor(n * 7), 8, 1);
        if (!water(map, x, y + 1)) rect(ctx, palette.ripple, px, py + 14, tile, 2);
      } else {
        rect(ctx, isPath ? palette.rim[2] : palette.trail[1], px + 4, py + 3, 2, 1);
        rect(ctx, palette.rim[1], px + 10, py + 8, n > 0.7 ? 3 : 1, 1);
        if (hasStone(map, x, y)) rock(ctx, px + 5, py + 11, 4);
      }
    }
  }

  ctx.save();
  ctx.translate(spawn.x - 396, spawn.y - 338);
  rect(ctx, '#414963', 367, 306, 59, 53);
  rect(ctx, '#929bb9', 370, 308, 53, 48);
  rect(ctx, '#5e6787', 373, 311, 47, 42);
  rect(ctx, '#dad9c3', 382, 319, 3, 22);
  rect(ctx, '#dad9c3', 409, 319, 3, 22);
  rect(ctx, '#dad9c3', 385, 328, 24, 3);
  for (const x of [370, 420]) {
    for (const y of [309, 353]) rect(ctx, '#f0ba76', x, y, 3, 3);
  }
  ctx.restore();
  for (const { x, y, scale } of crystals) {
    crystal(ctx, x, y, scale, palette.crystal);
  }
  rect(ctx, palette.crystal[0], inscription.x - 4, inscription.y - 7, 9, 5);
  rect(ctx, palette.crystal[2], inscription.x - 3, inscription.y - 6, 6, 1);
  rect(ctx, palette.crystal[2], inscription.x - 3, inscription.y - 4, 4, 1);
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

function chest(ctx: CanvasRenderingContext2D, treasure: Point, opened: boolean) {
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
  ctx: CanvasRenderingContext2D, map: SpaceMap, backdrop: HTMLCanvasElement, player: Point,
  clues: number, opened: boolean, time: number, moving: boolean, facing: number,
) {
  const { x: cameraX, y: cameraY } = cameraOrigin(player);
  ctx.drawImage(backdrop, cameraX, cameraY, viewSize.x, viewSize.y, 0, 0, viewSize.x, viewSize.y);
  ctx.save();
  ctx.translate(-cameraX, -cameraY);
  const { encounters, treasure } = map;
  const figures = [...encounters.flatMap(({ color, ...encounter }) => color ? [{ ...encounter, color, player: false }] : []),
    { ...player, id: null, color: '#def4ff', player: true }].sort((a, b) => a.y - b.y);
  if (clues === encounters.length) chest(ctx, treasure, opened);
  for (const figure of figures) {
    const stride = figure.player && moving ? Math.floor(time / 94) % 2 : 0;
    person(ctx, figure.x, figure.y, figure.color, figure.player, stride, figure.player ? facing : 0);
    if (figure.id === encounters[0].id && clues === 0) {
      const y = figure.y - 31 - Math.floor(time / 350) % 2;
      rect(ctx, '#222749', figure.x - 5, y - 2, 10, 9);
      rect(ctx, '#ffe19a', figure.x - 1, y - 1, 2, 4);
      rect(ctx, '#ffe19a', figure.x - 1, y + 4, 2, 2);
    }
  }
  ctx.restore();
}

export function createBackdrop(map: SpaceMap) {
  const canvas = document.createElement('canvas');
  canvas.width = worldSize.x;
  canvas.height = worldSize.y;
  const context = canvas.getContext('2d');
  if (context) paintWorld(context, map);
  return canvas;
}
