import { type Fluid, push, sample, swirl } from "./fluid.ts";
import {
  BLANK,
  CELL_HEIGHT,
  CELL_WIDTH,
  CLOSE,
  COLON,
  COMMA,
  CURL_CLOSE,
  CURL_OPEN,
  DASH,
  DOT,
  EQUALS,
  HASH,
  LOW,
  lineFor,
  OPEN,
  PLUS,
  type Rgb,
  SEMICOLON,
  STAR,
  TICK,
  TILDE,
} from "./glyphs.ts";

export type Chain = Readonly<{ x: Float32Array; y: Float32Array; px: Float32Array; py: Float32Array }>;

export type Jelly = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  spin: number;
  tilt: number;
  lean: number;
  strands: number;
  beat: number;
  squeeze: number;
  startle: number;
  flash: number;
  flee: number;
  scale: number;
  clock: number;
  readonly size: number;
  readonly fringe: readonly Chain[];
  readonly arms: readonly Chain[];
};

export type Goal = Readonly<{ x: number; y: number; urge: number }>;

export type Paint = Readonly<{
  tint: Rgb;
  line: Rgb;
  organ: Rgb;
  strand: Rgb;
  glow: Rgb;
  // washed around the jelly and under its strands so it reads against any band
  halo: Rgb;
  body: number;
  // dense glyphs mean light on a dark night, shadow on a light sunset
  glows: boolean;
}>;

export type Cells = Readonly<{
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  tiles: Uint8Array;
  inks: Uint8Array;
  layer: Uint8Array;
}>;

// share of a pulse spent contracting: real jellies snap shut and relax slowly
const STROKE = 0.3;
const THRUST = 1.8;
const DRAG = 1.4;
const TURN = 1.3;
const SPIN = 0.13;
const WATER = 7;
const HANG = 260;
const TENTACLES = 48;
const TENTACLE_LINKS = 7;
const ARM_LINKS = 15;
const SKIN_THICKNESS = 0.11;

const SKIN = 1;
const BACK = 2;
const RIM = 3;
const STRAND = 4;
const ARM = 5;
const ORGAN = 6;
const EYE = 7;

const SUB_X = [0.25, 0.75] as const;
const SUB_Y = [1 / 6, 0.5, 5 / 6] as const;
const SHADE = [BLANK, DOT, COMMA, COLON, SEMICOLON, EQUALS, PLUS, STAR, HASH];
// up and to the left, slightly in front
const LIGHT = [-0.42, -0.72, 0.55] as const;

export const squeezeAt = (beat: number): number =>
  beat < STROKE
    ? Math.sin((beat / STROKE) * (Math.PI / 2)) ** 2
    : Math.cos(((beat - STROKE) / (1 - STROKE)) * (Math.PI / 2)) ** 2;

const chain = (links: number, x: number, y: number): Chain => ({
  x: new Float32Array(links).fill(x),
  y: Float32Array.from({ length: links }, (_, i) => y + i),
  px: new Float32Array(links).fill(x),
  py: Float32Array.from({ length: links }, (_, i) => y + i),
});

export const createJelly = (x: number, y: number, size: number, scale: number): Jelly => ({
  x,
  y,
  vx: 0,
  vy: 0,
  heading: -Math.PI / 2,
  spin: 0,
  tilt: 0.3,
  lean: 0.3,
  strands: 1,
  beat: 0,
  squeeze: 0,
  startle: 0,
  flash: 0,
  flee: 0,
  scale,
  clock: 0,
  size,
  fringe: Array.from({ length: TENTACLES }, () => chain(TENTACLE_LINKS, x, y)),
  arms: Array.from({ length: 4 }, () => chain(ARM_LINKS, x, y)),
});

type Bell = Readonly<{ radius: number; height: number; lip: number; lipSin: number }>;

// an ellipsoid cap whose margin curls under as the bell contracts
const bellOf = (jelly: Jelly): Bell => {
  const r = jelly.size * jelly.scale;
  const edge = 1.62 + 0.42 * jelly.squeeze;
  return {
    radius: r * (1 - 0.2 * jelly.squeeze),
    height: r * (0.6 + 0.24 * jelly.squeeze),
    lip: Math.cos(edge),
    lipSin: Math.sin(edge),
  };
};

// a: bell axis, s: sideways in the screen plane, n: the third axis; z points out of the screen
type Axes = Readonly<{ ax: number; ay: number; az: number; sx: number; sy: number; nx: number; ny: number; nz: number }>;

const axesOf = (jelly: Jelly): Axes => {
  const ch = Math.cos(jelly.heading);
  const sh = Math.sin(jelly.heading);
  const ct = Math.cos(jelly.tilt);
  const st = Math.sin(jelly.tilt);
  return { ax: ch * ct, ay: sh * ct, az: st, sx: -sh, sy: ch, nx: -ch * st, ny: -sh * st, nz: ct };
};

const at = { x: 0, y: 0, z: 0 };
const place = (jelly: Jelly, axes: Axes, side: number, across: number, along: number): typeof at => {
  at.x = jelly.x + axes.sx * side + axes.nx * across + axes.ax * along;
  at.y = jelly.y + axes.sy * side + axes.ny * across + axes.ay * along;
  at.z = axes.nz * across + axes.az * along;
  return at;
};

export const touches = (jelly: Jelly, x: number, y: number): boolean => {
  const r = jelly.size * jelly.scale;
  const axes = axesOf(jelly);
  return Math.hypot(x - jelly.x - axes.ax * r * 0.25, y - jelly.y - axes.ay * r * 0.25) < r * 1.1;
};

export const poke = (jelly: Jelly, x: number, y: number): void => {
  jelly.startle = 1;
  jelly.flee = Math.atan2(jelly.y - y, jelly.x - x);
  const r = jelly.size * jelly.scale;
  jelly.vx += Math.cos(jelly.flee) * r * 0.9;
  jelly.vy += Math.sin(jelly.flee) * r * 0.9;
  // start a fresh contraction from wherever the bell is right now, so it doesn't pop open
  jelly.beat = (Math.asin(Math.sqrt(jelly.squeeze)) / (Math.PI / 2)) * STROKE;
};

const follow = (
  links: Chain,
  x0: number,
  y0: number,
  length: number,
  hang: Readonly<{ x: number; y: number }>,
  pull: number,
  sway: number,
  phase: number,
  fluid: Fluid,
  grid: number,
  dt: number,
): void => {
  const { x, y, px, py } = links;
  x[0] = x0;
  y[0] = y0;
  px[0] = x0;
  py[0] = y0;
  const dt2 = dt * dt;
  for (let i = 1; i < x.length; i += 1) {
    const wx = sample(fluid.vx, fluid.width, fluid.height, x[i] / grid, y[i] / grid) * grid * dt;
    const wy = sample(fluid.vy, fluid.width, fluid.height, x[i] / grid, y[i] / grid) * grid * dt;
    const vx = x[i] - px[i];
    const vy = y[i] - py[i];
    const ex = x[i] - x[i - 1];
    const ey = y[i] - y[i - 1];
    const span = Math.hypot(ex, ey) || 1;
    // the sway grows toward the tips so the arms stay together where they leave the bell
    const wave = sway * (i / x.length) * Math.sin(phase + i * 0.55) * dt2;
    px[i] = x[i];
    py[i] = y[i];
    x[i] += vx + (wx - vx) * pull + hang.x * dt2 - (ey / span) * wave;
    y[i] += vy + (wy - vy) * pull + hang.y * dt2 + (ex / span) * wave;
  }
  for (let i = 1; i < x.length; i += 1) {
    const ex = x[i] - x[i - 1];
    const ey = y[i] - y[i - 1];
    const span = Math.hypot(ex, ey) || 1;
    x[i] = x[i - 1] + (ex / span) * length;
    y[i] = y[i - 1] + (ey / span) * length;
  }
};

const trail = (jelly: Jelly, fluid: Fluid, grid: number, dt: number): void => {
  const axes = axesOf(jelly);
  const bell = bellOf(jelly);
  const r = jelly.size * jelly.scale;
  // tentacles stream out behind the bell and sink a little
  const hang = { x: -axes.ax * 0.7 * HANG, y: (-axes.ay * 0.7 + 0.3) * HANG };
  const pull = 1 - Math.exp(-WATER * dt);
  const ring = bell.radius * bell.lipSin;
  const rim = bell.height * bell.lip;
  jelly.fringe.forEach((tentacle, i) => {
    const around = (i / TENTACLES) * Math.PI * 2 + jelly.spin;
    const p = place(jelly, axes, ring * Math.cos(around), ring * Math.sin(around), rim);
    follow(tentacle, p.x, p.y, (r * 0.42 * jelly.strands) / (TENTACLE_LINKS - 1), hang, pull, 0, 0, fluid, grid, dt);
  });
  jelly.arms.forEach((arm, i) => {
    const around = (i / 4) * Math.PI * 2 + Math.PI / 4 + jelly.spin;
    const p = place(jelly, axes, r * 0.08 * Math.cos(around), r * 0.08 * Math.sin(around), rim * 0.8);
    const phase = jelly.clock * 1.7 + i * 1.6;
    follow(arm, p.x, p.y, (r * 1.05 * jelly.strands) / (ARM_LINKS - 1), hang, pull, 260, phase, fluid, grid, dt);
  });
};

// the two halves of the vortex ring each contraction leaves behind the bell
const shed = (jelly: Jelly, fluid: Fluid, grid: number, stroke: number, r: number, dx: number, dy: number): void => {
  const strength = 90 * stroke * jelly.scale;
  const reach = Math.max(2, (r * 0.5) / grid);
  const bx = jelly.x - dx * r * 0.2;
  const by = jelly.y - dy * r * 0.2;
  swirl(fluid, (bx - dy * r) / grid, (by + dx * r) / grid, reach, -strength);
  swirl(fluid, (bx + dy * r) / grid, (by - dx * r) / grid, reach, strength);
  const jet = strength * 0.4;
  push(fluid, (jelly.x - dx * r * 0.7) / grid, (jelly.y - dy * r * 0.7) / grid, reach, -dx * jet, -dy * jet);
};

// a bite makes the bell light up and pulse faster for a moment
export const feed = (jelly: Jelly): void => {
  jelly.flash = 1;
};

export const settle = (jelly: Jelly, fluid: Fluid, grid: number): void => {
  for (let i = 0; i < 90; i += 1) {
    trail(jelly, fluid, grid, 1 / 60);
  }
};

export const stepJelly = (
  jelly: Jelly,
  dt: number,
  goal: Goal,
  fluid: Fluid,
  grid: number,
  walls?: Readonly<{ width: number; height: number }>,
): void => {
  jelly.clock += dt;
  jelly.startle *= Math.exp(-1.1 * dt);
  jelly.flash *= Math.exp(-2.2 * dt);
  const before = jelly.squeeze;
  jelly.beat = (jelly.beat + dt * (0.42 + 0.5 * goal.urge + 1.1 * jelly.startle + 0.8 * jelly.flash)) % 1;
  jelly.squeeze = squeezeAt(jelly.beat);
  const stroke = Math.max(0, jelly.squeeze - before);

  const want = jelly.startle > 0.35 ? jelly.flee : Math.atan2(goal.y - jelly.y, goal.x - jelly.x);
  const off = Math.atan2(Math.sin(want - jelly.heading), Math.cos(want - jelly.heading));
  const most = TURN * (1 + 2 * jelly.startle) * dt;
  const turned = Math.max(-most, Math.min(most, off));
  jelly.heading += turned;
  jelly.spin += SPIN * dt;
  jelly.tilt = jelly.lean + 0.08 * Math.sin(jelly.clock * 0.31);

  const r = jelly.size * jelly.scale;
  const dx = Math.cos(jelly.heading);
  const dy = Math.sin(jelly.heading);
  const near = Math.hypot(goal.x - jelly.x, goal.y - jelly.y) < r * 1.6 && goal.urge < 0.9;
  // pulses stay weak until it faces where it wants to go
  const align = Math.max(0.2, Math.cos(off - turned));
  const drive = ((near ? 0.3 : 0.55 + 0.7 * goal.urge) + 1.4 * jelly.startle) * align;
  jelly.vx += dx * stroke * THRUST * r * drive;
  jelly.vy += dy * stroke * THRUST * r * drive;
  if (walls) {
    const edge = r * 1.2;
    jelly.vx += (Math.max(0, edge - jelly.x) - Math.max(0, jelly.x - walls.width + edge)) * 3 * dt;
    jelly.vy += (Math.max(0, edge - jelly.y) - Math.max(0, jelly.y - walls.height + edge)) * 3 * dt;
  }
  const keep = Math.exp(-DRAG * dt);
  jelly.vx *= keep;
  jelly.vy *= keep;
  jelly.x += jelly.vx * dt;
  jelly.y += jelly.vy * dt;

  if (stroke > 0) {
    shed(jelly, fluid, grid, stroke, r, dx, dy);
  }
  trail(jelly, fluid, grid, dt);
};

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const tint = (cells: Cells, k: number, to: Rgb, alpha: number): void => {
  const o = k * 4;
  const a = clamp01(alpha);
  cells.tiles[o] += (to[0] - cells.tiles[o]) * a;
  cells.tiles[o + 1] += (to[1] - cells.tiles[o + 1]) * a;
  cells.tiles[o + 2] += (to[2] - cells.tiles[o + 2]) * a;
};

const ink = (cells: Cells, k: number, priority: number, to: Rgb, alpha: number, glyph: number): void => {
  if (cells.layer[k] > priority) {
    return;
  }
  cells.layer[k] = priority;
  const o = k * 4;
  const a = clamp01(alpha);
  cells.inks[o] = cells.tiles[o] + (to[0] - cells.tiles[o]) * a;
  cells.inks[o + 1] = cells.tiles[o + 1] + (to[1] - cells.tiles[o + 1]) * a;
  cells.inks[o + 2] = cells.tiles[o + 2] + (to[2] - cells.tiles[o + 2]) * a;
  cells.inks[o + 3] = glyph;
};

const cellAt = (cells: Cells, x: number, y: number): number => {
  const c = Math.floor(x / cells.cellWidth);
  const r = Math.floor(y / cells.cellHeight);
  return c < 0 || r < 0 || c >= cells.columns || r >= cells.rows ? -1 : r * cells.columns + c;
};

const shown = (cells: Cells, k: number): boolean => k >= 0 && cells.tiles[k * 4 + 3] !== 0;

const line = (
  cells: Cells,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  priority: number,
  to: Rgb,
  alpha: number,
  glyph: number,
  last: number,
  wash?: Rgb,
  washAlpha = 0,
): number => {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.min(2.5, cells.cellWidth * 0.7)));
  let previous = last;
  for (let s = 0; s <= steps; s += 1) {
    const k = cellAt(cells, x0 + (dx * s) / steps, y0 + (dy * s) / steps);
    if (k !== previous && shown(cells, k)) {
      if (wash) {
        tint(cells, k, wash, washAlpha);
      }
      ink(cells, k, priority, to, alpha, glyph);
    }
    previous = k;
  }
  return previous;
};

const COVERED = Array.from({ length: 64 }, (_, bits) => {
  let n = 0;
  for (let s = 0; s < 6; s += 1) {
    n += (bits >> s) & 1;
  }
  return n;
});

// edge glyph for a cell, keyed by which of its 6 sample points (2 across, 3 down) hit the bell
const OUTLINE = Array.from({ length: 64 }, (_, bits) => {
  const n = COVERED[bits];
  if (n === 0 || n === 6) {
    return BLANK;
  }
  let cx = 0;
  let cy = 0;
  for (let s = 0; s < 6; s += 1) {
    if ((bits >> s) & 1) {
      cx += (SUB_X[s & 1] - 0.5) * CELL_WIDTH;
      cy += (SUB_Y[s >> 1] - 0.5) * CELL_HEIGHT;
    }
  }
  const ox = -cx / n;
  const oy = -cy / n;
  if (Math.abs(oy) > Math.abs(ox) * 1.2) {
    return oy < 0 ? (n <= 2 ? DOT : DASH) : n <= 2 ? TICK : LOW;
  }
  if (Math.abs(ox) > Math.abs(oy) * 1.2) {
    return ox < 0 ? OPEN : CLOSE;
  }
  return lineFor(-oy, ox);
});

// donut.c style: each cell picks a glyph from how much light its patch of skin catches
const drawBell = (jelly: Jelly, axes: Axes, bell: Bell, cells: Cells, paint: Paint, rimInk: Rgb): void => {
  const { radius, height } = bell;
  const iR2 = 1 / (radius * radius);
  const iH2 = 1 / (height * height);
  const qa = axes.nz * axes.nz * iR2 + axes.az * axes.az * iH2;
  const lowest = bell.lip * height;
  const reach = radius * 1.15 + height * 0.5;
  const mx = jelly.x + axes.ax * height * 0.3;
  const my = jelly.y + axes.ay * height * 0.3;
  const { cellWidth, cellHeight } = cells;
  const c0 = Math.max(0, Math.floor((mx - reach) / cellWidth) - 1);
  const c1 = Math.min(cells.columns - 1, Math.floor((mx + reach) / cellWidth) + 1);
  const r0 = Math.max(0, Math.floor((my - reach) / cellHeight) - 1);
  const r1 = Math.min(cells.rows - 1, Math.floor((my + reach) / cellHeight) + 1);
  const canalGap = (Math.PI * 2) / 8;
  const shades = SHADE.length - 1;
  for (let r = r0; r <= r1; r += 1) {
    for (let c = c0; c <= c1; c += 1) {
      const k = r * cells.columns + c;
      if (cells.tiles[k * 4 + 3] === 0) {
        continue;
      }
      let bits = 0;
      let opacity = 0;
      let light = 0;
      let lit = 0;
      for (let s = 0; s < 6; s += 1) {
        const px = (c + SUB_X[s & 1]) * cellWidth - jelly.x;
        const py = (r + SUB_Y[s >> 1]) * cellHeight - jelly.y;
        const side = px * axes.sx + py * axes.sy;
        const across0 = px * axes.nx + py * axes.ny;
        const along0 = px * axes.ax + py * axes.ay;
        const qb = 2 * (across0 * axes.nz * iR2 + along0 * axes.az * iH2);
        const qc = (side * side + across0 * across0) * iR2 + along0 * along0 * iH2 - 1;
        const disc = qb * qb - 4 * qa * qc;
        if (disc < 0) {
          continue;
        }
        const root = Math.sqrt(disc);
        let front = true;
        for (let sign = 1; sign >= -1; sign -= 2) {
          const t = (-qb + sign * root) / (2 * qa);
          const across = across0 + t * axes.nz;
          const along = along0 + t * axes.az;
          if (along < lowest) {
            continue;
          }
          bits |= 1 << s;
          const gx = side * iR2;
          const gy = across * iR2;
          const gz = along * iH2;
          const size = Math.sqrt(gx * gx + gy * gy + gz * gz);
          const wz = (axes.nz * gy + axes.az * gz) / size;
          const facing = Math.abs(wz);
          opacity += Math.min(1, SKIN_THICKNESS / Math.max(facing, 0.08));
          if (front) {
            front = false;
            const wx = (axes.sx * gx + axes.nx * gy + axes.ax * gz) / size;
            const wy = (axes.sy * gx + axes.ny * gy + axes.ay * gz) / size;
            const local = Math.atan2(across, side) - jelly.spin;
            const polar = Math.acos(Math.max(-1, Math.min(1, along / height)));
            const out = Math.sqrt(side * side + across * across);
            const canal = polar > 0.3 && Math.abs(local - Math.round(local / canalGap) * canalGap) * out < 2.2;
            const sun = Math.max(0, wx * LIGHT[0] + wy * LIGHT[1] + Math.abs(wz) * LIGHT[2]);
            light += 0.12 + 0.5 * sun + 0.6 * (1 - facing) ** 2 + (canal ? 0.22 : 0);
            lit += 1;
          }
        }
      }
      if (bits === 0) {
        continue;
      }
      tint(cells, k, paint.tint, Math.min(0.9, (opacity / 6) * paint.body));
      if (COVERED[bits] < 6) {
        ink(cells, k, RIM, rimInk, 0.95, OUTLINE[bits]);
        continue;
      }
      const glow = Math.min(1, light / Math.max(1, lit));
      const amount = paint.glows ? glow : (1 - glow) * 0.75;
      ink(cells, k, SKIN, paint.line, 0.35 + 0.5 * amount, SHADE[Math.round(amount * shades)]);
    }
  }
};

const drawMargin = (jelly: Jelly, axes: Axes, bell: Bell, cells: Cells, paint: Paint, rimInk: Rgb): void => {
  const ring = bell.radius * bell.lipSin;
  const rim = bell.height * bell.lip;
  let last = -1;
  let px = 0;
  let py = 0;
  for (let j = 0; j <= 72; j += 1) {
    const around = (j / 72) * Math.PI * 2;
    const p = place(jelly, axes, ring * Math.cos(around), ring * Math.sin(around), rim);
    if (j > 0) {
      const front = p.z >= 0;
      const glyph = lineFor(p.x - px, p.y - py);
      last = line(cells, px, py, p.x, p.y, front ? RIM : BACK, rimInk, front ? 0.9 : 0.4, glyph, last);
    }
    px = p.x;
    py = p.y;
  }
  // eight sense organs along the margin
  for (let e = 0; e < 8; e += 1) {
    const around = (e / 8) * Math.PI * 2 + Math.PI / 8 + jelly.spin;
    const p = place(jelly, axes, ring * Math.cos(around), ring * Math.sin(around), rim);
    const k = cellAt(cells, p.x, p.y);
    if (shown(cells, k)) {
      ink(cells, k, p.z >= 0 ? EYE : BACK, paint.glow, p.z >= 0 ? 1 : 0.5, STAR);
    }
  }
};

const drawGonads = (jelly: Jelly, axes: Axes, bell: Bell, cells: Cells, paint: Paint): void => {
  const r = bell.radius;
  const along = bell.height * 0.42;
  for (let g = 0; g < 4; g += 1) {
    const around = (g / 4) * Math.PI * 2 + Math.PI / 4 + jelly.spin;
    const cx = Math.cos(around) * r * 0.38;
    const cy = Math.sin(around) * r * 0.38;
    let last = -1;
    let px = 0;
    let py = 0;
    for (let j = 0; j <= 20; j += 1) {
      // horseshoes, open toward the rim
      const t = around + 0.55 + (j / 20) * (Math.PI * 2 - 1.1);
      const p = place(jelly, axes, cx + Math.cos(t) * r * 0.2, cy + Math.sin(t) * r * 0.2, along);
      if (j > 0) {
        const front = p.z >= along * axes.az;
        const glyph = lineFor(p.x - px, p.y - py);
        last = line(cells, px, py, p.x, p.y, ORGAN, paint.organ, front ? 0.95 : 0.6, glyph, last, paint.organ, front ? 0.32 : 0.18);
      }
      px = p.x;
      py = p.y;
    }
  }
};

const drawFringe = (jelly: Jelly, axes: Axes, bell: Bell, cells: Cells, paint: Paint): void => {
  const ring = bell.radius * bell.lipSin;
  const rim = bell.height * bell.lip;
  jelly.fringe.forEach((tentacle, i) => {
    const around = (i / TENTACLES) * Math.PI * 2 + jelly.spin;
    const front = axes.nz * ring * Math.sin(around) + axes.az * rim >= 0;
    const { x, y } = tentacle;
    let last = -1;
    for (let j = 1; j < x.length; j += 1) {
      const fade = 1 - (j / x.length) * 0.45;
      const glyph = lineFor(x[j] - x[j - 1], y[j] - y[j - 1]);
      last = line(cells, x[j - 1], y[j - 1], x[j], y[j], front ? STRAND : BACK, paint.strand, (front ? 0.82 : 0.4) * fade, glyph, last, paint.halo, front ? 0.45 : 0.2);
    }
  });
};

// frilly ribbons: a soft core between two scalloped edges
const drawArms = (jelly: Jelly, bell: Bell, cells: Cells, paint: Paint): void => {
  jelly.arms.forEach((arm, i) => {
    const { x, y } = arm;
    let core = -1;
    let left = -1;
    let right = -1;
    for (let j = 1; j < x.length; j += 1) {
      const dx = x[j] - x[j - 1];
      const dy = y[j] - y[j - 1];
      const span = Math.hypot(dx, dy) || 1;
      const width = bell.radius * 0.07 * (1 - (j / x.length) * 0.6) * (1 + 0.4 * Math.sin(jelly.clock * 3 + j * 1.3 + i));
      const ox = (-dy / span) * width;
      const oy = (dx / span) * width;
      const flat = Math.abs(dx) > Math.abs(dy);
      const scallop = flat ? TILDE : (j + i) % 2 === 0 ? CURL_OPEN : OPEN;
      const scallopBack = flat ? TILDE : (j + i) % 2 === 0 ? CURL_CLOSE : CLOSE;
      core = line(cells, x[j - 1], y[j - 1], x[j], y[j], ARM, paint.organ, 0.45, flat ? DASH : DOT, core, paint.halo, 0.55);
      left = line(cells, x[j - 1] + ox, y[j - 1] + oy, x[j] + ox, y[j] + oy, ARM, paint.organ, 0.85, dx > 0 ? scallopBack : scallop, left, paint.halo, 0.35);
      right = line(cells, x[j - 1] - ox, y[j - 1] - oy, x[j] - ox, y[j] - oy, ARM, paint.organ, 0.85, dx > 0 ? scallop : scallopBack, right, paint.halo, 0.35);
    }
  });
};

// a soft one-cell glow around everything drawn keeps the busy rings from running into the jelly
const halo = (jelly: Jelly, bell: Bell, cells: Cells, paint: Paint): void => {
  let x0 = jelly.x - bell.radius * 1.3;
  let x1 = jelly.x + bell.radius * 1.3;
  let y0 = jelly.y - bell.radius * 1.3;
  let y1 = jelly.y + bell.radius * 1.3;
  for (const links of [jelly.fringe, jelly.arms]) {
    for (const { x, y } of links) {
      for (let i = 0; i < x.length; i += 1) {
        x0 = Math.min(x0, x[i]);
        x1 = Math.max(x1, x[i]);
        y0 = Math.min(y0, y[i]);
        y1 = Math.max(y1, y[i]);
      }
    }
  }
  const { columns, rows, layer, inks, tiles, cellWidth, cellHeight } = cells;
  const c0 = Math.max(0, Math.floor(x0 / cellWidth) - 1);
  const c1 = Math.min(columns - 1, Math.floor(x1 / cellWidth) + 1);
  const r0 = Math.max(0, Math.floor(y0 / cellHeight) - 1);
  const r1 = Math.min(rows - 1, Math.floor(y1 / cellHeight) + 1);
  for (let r = r0; r <= r1; r += 1) {
    for (let c = c0; c <= c1; c += 1) {
      const k = r * columns + c;
      if (layer[k] !== 0 || tiles[k * 4 + 3] === 0) {
        continue;
      }
      if (
        (c > 0 && layer[k - 1] !== 0) ||
        (c < columns - 1 && layer[k + 1] !== 0) ||
        (r > 0 && layer[k - columns] !== 0) ||
        (r < rows - 1 && layer[k + columns] !== 0)
      ) {
        tint(cells, k, paint.halo, 0.55);
        inks[k * 4 + 3] = BLANK;
      }
    }
  }
};

export const drawJelly = (jelly: Jelly, cells: Cells, paint: Paint): void => {
  const axes = axesOf(jelly);
  const bell = bellOf(jelly);
  const glow = Math.max(jelly.startle, jelly.flash);
  const rimInk: Rgb = [
    paint.line[0] + (paint.glow[0] - paint.line[0]) * glow,
    paint.line[1] + (paint.glow[1] - paint.line[1]) * glow,
    paint.line[2] + (paint.glow[2] - paint.line[2]) * glow,
  ];
  drawBell(jelly, axes, bell, cells, paint, rimInk);
  drawGonads(jelly, axes, bell, cells, paint);
  drawMargin(jelly, axes, bell, cells, paint, rimInk);
  drawFringe(jelly, axes, bell, cells, paint);
  drawArms(jelly, bell, cells, paint);
  halo(jelly, bell, cells, paint);
};
