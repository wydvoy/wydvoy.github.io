export type Fluid = Readonly<{
  width: number;
  height: number;
  vx: Float32Array;
  vy: Float32Array;
  pressure: Float32Array;
  divergence: Float32Array;
  curl: Float32Array;
  nextX: Float32Array;
  nextY: Float32Array;
}>;

export type Flow = Readonly<{ confinement: number; damping: number; iterations: number }>;

export const createFluid = (width: number, height: number): Fluid => {
  const field = (): Float32Array => new Float32Array(width * height);
  return {
    width,
    height,
    vx: field(),
    vy: field(),
    pressure: field(),
    divergence: field(),
    curl: field(),
    nextX: field(),
    nextY: field(),
  };
};

// Bilinear read of a cell-centred field, clamped at the edges.
export const sample = (
  field: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
): number => {
  const cx = x < 0 ? 0 : x > width - 1 ? width - 1 : x;
  const cy = y < 0 ? 0 : y > height - 1 ? height - 1 : y;
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = x0 + 1 < width ? x0 + 1 : x0;
  const y1 = y0 + 1 < height ? y0 + 1 : y0;
  const tx = cx - x0;
  const ty = cy - y0;
  const a = field[y0 * width + x0];
  const b = field[y0 * width + x1];
  const c = field[y1 * width + x0];
  const d = field[y1 * width + x1];
  const top = a + (b - a) * tx;
  return top + (c + (d - c) * tx - top) * ty;
};

const around = (
  fluid: Fluid,
  x: number,
  y: number,
  radius: number,
  apply: (k: number, dx: number, dy: number, fall: number) => void,
): void => {
  const { width, height } = fluid;
  const r2 = radius * radius;
  const top = Math.max(0, Math.floor(y - radius));
  const bottom = Math.min(height - 1, Math.ceil(y + radius));
  const left = Math.max(0, Math.floor(x - radius));
  const right = Math.min(width - 1, Math.ceil(x + radius));
  for (let j = top; j <= bottom; j += 1) {
    for (let i = left; i <= right; i += 1) {
      const dx = i - x;
      const dy = j - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < r2) {
        const fall = 1 - d2 / r2;
        apply(j * width + i, dx, dy, fall * fall);
      }
    }
  }
};

// Spins the fluid around (x, y), in grid cells; positive strength turns clockwise on screen.
export const swirl = (fluid: Fluid, x: number, y: number, radius: number, strength: number): void => {
  const { vx, vy } = fluid;
  around(fluid, x, y, radius, (k, dx, dy, fall) => {
    vx[k] -= (dy * strength * fall) / radius;
    vy[k] += (dx * strength * fall) / radius;
  });
};

export const push = (fluid: Fluid, x: number, y: number, radius: number, ux: number, uy: number): void => {
  const { vx, vy } = fluid;
  around(fluid, x, y, radius, (k, _dx, _dy, fall) => {
    vx[k] += ux * fall;
    vy[k] += uy * fall;
  });
};

// Vorticity confinement: puts back the small swirls that advection smears out.
const confine = (fluid: Fluid, strength: number, dt: number): void => {
  const { width, height, vx, vy, curl } = fluid;
  for (let j = 1; j < height - 1; j += 1) {
    for (let i = 1; i < width - 1; i += 1) {
      const k = j * width + i;
      curl[k] = 0.5 * (vy[k + 1] - vy[k - 1] - (vx[k + width] - vx[k - width]));
    }
  }
  for (let j = 2; j < height - 2; j += 1) {
    for (let i = 2; i < width - 2; i += 1) {
      const k = j * width + i;
      const gx = 0.5 * (Math.abs(curl[k + 1]) - Math.abs(curl[k - 1]));
      const gy = 0.5 * (Math.abs(curl[k + width]) - Math.abs(curl[k - width]));
      const length = Math.sqrt(gx * gx + gy * gy) + 1e-5;
      const force = curl[k] * strength * dt;
      vx[k] += (gy / length) * force;
      vy[k] -= (gx / length) * force;
    }
  }
};

// Makes the velocity divergence free, with the edges of the screen as walls.
export const project = (fluid: Fluid, iterations: number): void => {
  const { width, height, vx, vy, pressure, divergence } = fluid;
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const k = j * width + i;
      const left = i > 0 ? vx[k - 1] : -vx[k];
      const right = i < width - 1 ? vx[k + 1] : -vx[k];
      const up = j > 0 ? vy[k - width] : -vy[k];
      const down = j < height - 1 ? vy[k + width] : -vy[k];
      divergence[k] = 0.5 * (right - left + down - up);
      pressure[k] *= 0.8;
    }
  }
  for (let n = 0; n < iterations; n += 1) {
    for (let j = 0; j < height; j += 1) {
      for (let i = 0; i < width; i += 1) {
        const k = j * width + i;
        const p = pressure[k];
        const left = i > 0 ? pressure[k - 1] : p;
        const right = i < width - 1 ? pressure[k + 1] : p;
        const up = j > 0 ? pressure[k - width] : p;
        const down = j < height - 1 ? pressure[k + width] : p;
        pressure[k] = (left + right + up + down - divergence[k]) * 0.25;
      }
    }
  }
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const k = j * width + i;
      const p = pressure[k];
      const left = i > 0 ? pressure[k - 1] : p;
      const right = i < width - 1 ? pressure[k + 1] : p;
      const up = j > 0 ? pressure[k - width] : p;
      const down = j < height - 1 ? pressure[k + width] : p;
      vx[k] -= 0.5 * (right - left);
      vy[k] -= 0.5 * (down - up);
    }
  }
};

const advect = (fluid: Fluid, dt: number): void => {
  const { width, height, vx, vy, nextX, nextY } = fluid;
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const k = j * width + i;
      const x = i - dt * vx[k];
      const y = j - dt * vy[k];
      nextX[k] = sample(vx, width, height, x, y);
      nextY[k] = sample(vy, width, height, x, y);
    }
  }
  vx.set(nextX);
  vy.set(nextY);
};

export const step = (fluid: Fluid, dt: number, flow: Flow): void => {
  confine(fluid, flow.confinement, dt);
  advect(fluid, dt);
  project(fluid, flow.iterations);
  const keep = Math.exp(-flow.damping * dt);
  for (let k = 0; k < fluid.vx.length; k += 1) {
    fluid.vx[k] *= keep;
    fluid.vy[k] *= keep;
  }
};

// Advects a field that sits on a finer grid than the fluid's.
export const carry = (
  fluid: Fluid,
  field: Float32Array,
  scratch: Float32Array,
  columns: number,
  rows: number,
  cellWidth: number,
  cellHeight: number,
  gridSize: number,
  dt: number,
): void => {
  const { width, height, vx, vy } = fluid;
  for (let r = 0; r < rows; r += 1) {
    const y = (r + 0.5) * cellHeight;
    for (let c = 0; c < columns; c += 1) {
      const x = (c + 0.5) * cellWidth;
      const gx = x / gridSize - 0.5;
      const gy = y / gridSize - 0.5;
      const fromX = x - dt * gridSize * sample(vx, width, height, gx, gy);
      const fromY = y - dt * gridSize * sample(vy, width, height, gx, gy);
      scratch[r * columns + c] = sample(field, columns, rows, fromX / cellWidth - 0.5, fromY / cellHeight - 0.5);
    }
  }
  field.set(scratch);
};
