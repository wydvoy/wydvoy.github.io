import { type Fluid, sample } from "../jelly/fluid.ts";
import { BLANK, DOT, PLUS, type Rgb, STAR } from "../jelly/glyphs.ts";
import type { Cells } from "../jelly/jelly.ts";

export type Speck = { x: number; y: number; age: number; spark: number };
export type Pop = Readonly<{ x: number; y: number; born: number }>;

const LIFE = 30;
const MOST = 90;
const SINK = 6;
const WANDER = 30;
const POP_SECONDS = 0.5;

export const sprinkle = (specks: Speck[], x: number, y: number): void => {
  for (let i = 0; i < 10; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const reach = Math.sqrt(Math.random()) * 34;
    specks.push({
      x: x + Math.cos(angle) * reach,
      y: y + Math.sin(angle) * reach * 0.7,
      age: 0,
      spark: Math.random() * Math.PI * 2,
    });
  }
  specks.splice(0, Math.max(0, specks.length - MOST));
};

export const drift = (specks: Speck[], fluid: Fluid, grid: number, dt: number, width: number, height: number): void => {
  for (let i = specks.length - 1; i >= 0; i -= 1) {
    const s = specks[i];
    s.age += dt;
    const ux = sample(fluid.vx, fluid.width, fluid.height, s.x / grid, s.y / grid) * grid;
    const uy = sample(fluid.vy, fluid.width, fluid.height, s.x / grid, s.y / grid) * grid;
    s.x += (ux + (Math.random() - 0.5) * WANDER) * dt;
    s.y += (uy + (Math.random() - 0.5) * WANDER + SINK) * dt;
    if (s.age > LIFE || s.x < 0 || s.y < 0 || s.x > width || s.y > height) {
      specks.splice(i, 1);
    }
  }
};

// specks near the bell get drawn in, so a bite reads as a catch
export const pull = (specks: readonly Speck[], x: number, y: number, reach: number, dt: number): void => {
  for (const s of specks) {
    const dx = x - s.x;
    const dy = y - s.y;
    const d = Math.hypot(dx, dy);
    if (d < reach) {
      const k = Math.min(1, 3 * (1 - d / reach) * dt);
      s.x += dx * k;
      s.y += dy * k;
    }
  }
};

export const nearest = (specks: readonly Speck[], x: number, y: number): Speck | undefined => {
  let best: Speck | undefined;
  let bestDistance = Infinity;
  for (const s of specks) {
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < bestDistance) {
      best = s;
      bestDistance = d;
    }
  }
  return best;
};

const cellOf = (cells: Cells, x: number, y: number): number => {
  const c = Math.floor(x / cells.cellWidth);
  const r = Math.floor(y / cells.cellHeight);
  if (c < 0 || r < 0 || c >= cells.columns || r >= cells.rows) {
    return -1;
  }
  const k = r * cells.columns + c;
  return cells.tiles[k * 4 + 3] === 0 ? -1 : k;
};

const glow = (cells: Cells, k: number, halo: Rgb, amount: number): void => {
  const o = k * 4;
  for (let i = 0; i < 3; i += 1) {
    cells.tiles[o + i] += (halo[i] - cells.tiles[o + i]) * amount;
  }
  cells.inks[o + 3] = BLANK;
};

const spark = (cells: Cells, k: number, glyph: number, food: Rgb, halo: Rgb, amount: number): void => {
  const { tiles, inks } = cells;
  const o = k * 4;
  for (let i = 0; i < 3; i += 1) {
    tiles[o + i] += (halo[i] - tiles[o + i]) * 0.6 * amount;
    inks[o + i] = tiles[o + i] + (food[i] - tiles[o + i]) * 0.95 * amount;
  }
  inks[o + 3] = glyph;
};

// fades out over its last few seconds instead of popping away
const fade = (s: Speck): number => Math.min(1, (LIFE - s.age) / 4);

export const drawFood = (specks: readonly Speck[], cells: Cells, clock: number, food: Rgb, halo: Rgb): void => {
  const { columns, rows } = cells;
  // light patches first and specks on top, so specks side by side don't erase each other
  for (const s of specks) {
    const k = cellOf(cells, s.x, s.y);
    if (k < 0) {
      continue;
    }
    const c = k % columns;
    const r = Math.floor(k / columns);
    for (const n of [c > 0 ? k - 1 : -1, c < columns - 1 ? k + 1 : -1, r > 0 ? k - columns : -1, r < rows - 1 ? k + columns : -1]) {
      if (n >= 0 && cells.tiles[n * 4 + 3] !== 0) {
        glow(cells, n, halo, 0.5 * fade(s));
      }
    }
  }
  for (const s of specks) {
    const k = cellOf(cells, s.x, s.y);
    if (k >= 0) {
      const twinkle = Math.sin(clock * 5 + s.spark);
      spark(cells, k, twinkle > 0.3 ? STAR : twinkle > -0.4 ? PLUS : DOT, food, halo, fade(s));
    }
  }
};

// a small burst of sparks where a speck got eaten
export const drawPops = (pops: Pop[], cells: Cells, clock: number, food: Rgb, halo: Rgb): void => {
  for (let i = pops.length - 1; i >= 0; i -= 1) {
    const { x, y, born } = pops[i];
    const t = (clock - born) / POP_SECONDS;
    if (t >= 1) {
      pops.splice(i, 1);
      continue;
    }
    const radius = 6 + 28 * Math.sqrt(t);
    const glyph = t < 0.4 ? STAR : t < 0.75 ? PLUS : DOT;
    for (let a = 0; a < 8; a += 1) {
      const angle = (a / 8) * Math.PI * 2 + t;
      const k = cellOf(cells, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
      if (k >= 0) {
        spark(cells, k, glyph, food, halo, 1 - t * t);
      }
    }
  }
};
