import { moonAt } from "./moon.ts";
import { hex, SUNSET_STOPS } from "../sky/cells.ts";

const SIZE = 56;
const GRID = 28;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const IDLE_SPIN = 0.2;
const HOVER_SPIN = 2.4;
const MOON = "#f2ecda";
// a little light on the night side so the whole disc stays readable
const EARTHSHINE = 0.07;
const WARMEST = 360;

type Vec = readonly [number, number, number];

const unit = (x: number, y: number, z: number): Vec => {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
};
const SUN_SIDE = unit(-0.45, -0.5, 0.75);
// tonight's sun angle: behind the moon when it's new, in front of it when it's full
const tonight = moonAt(new Date()).phase * Math.PI * 2;
const MOON_SIDE = unit(Math.sin(tonight), -0.15, -Math.cos(tonight));

const sunsetAt = (y: number): string => {
  const at = (y / (GRID - 1)) * WARMEST;
  const i = Math.max(1, SUNSET_STOPS.findIndex((stop) => stop.at >= at));
  const above = SUNSET_STOPS[i - 1];
  const below = SUNSET_STOPS[i];
  const t = (at - above.at) / (below.at - above.at);
  const [a, b] = [hex(above.colour), hex(below.colour)];
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * t)).join(" ")})`;
};
const SUNSET_ROWS = Array.from({ length: GRID }, (_, y) => sunsetAt(y));

const hash = (x: number, y: number, z: number): number => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t: number): number => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const noise = (x: number, y: number, z: number): number => {
  const [xi, yi, zi] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [smooth(x - xi), smooth(y - yi), smooth(z - zi)];
  const at = (i: number, j: number, k: number): number => hash(xi + i, yi + j, zi + k);
  return mix(
    mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v),
    mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v),
    w,
  );
};

export type Planet = Readonly<{ draw: () => void; kick: () => void }>;

export const startPlanet = (
  canvas: HTMLCanvasElement,
  isDark: () => boolean,
  still: MediaQueryList,
): Planet => {
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 3);
  canvas.width = Math.round(SIZE * dpr);
  canvas.height = Math.round(SIZE * dpr);
  const dot = SIZE / GRID;
  const spin = { angle: 0.8, speed: IDLE_SPIN, target: IDLE_SPIN, last: 0 };

  const draw = (): void => {
    if (!ctx) {
      return;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    const dark = isDark();
    const [lx, ly, lz] = dark ? MOON_SIDE : SUN_SIDE;
    const cos = Math.cos(spin.angle);
    const sin = Math.sin(spin.angle);
    for (let y = 0; y < GRID; y += 1) {
      const ny = ((y + 0.5) / GRID) * 2 - 1;
      ctx.fillStyle = dark ? MOON : SUNSET_ROWS[y];
      for (let x = 0; x < GRID; x += 1) {
        const nx = ((x + 0.5) / GRID) * 2 - 1;
        const d = nx * nx + ny * ny;
        if (d > 1) {
          continue;
        }
        const nz = Math.sqrt(1 - d);
        const lit = Math.max(0, nx * lx + ny * ly + nz * lz) + EARTHSHINE;
        const tx = nx * cos + nz * sin;
        const tz = nz * cos - nx * sin;
        const ground =
          0.65 * noise(tx * 2.2 + 7, ny * 2.2, tz * 2.2) +
          0.35 * noise(tx * 5.5, ny * 5.5 + 3, tz * 5.5);
        if (lit * (0.45 + 0.75 * ground) > (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16) {
          ctx.fillRect(x * dot, y * dot, dot - 0.35, dot - 0.35);
        }
      }
    }
  };

  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - spin.last) / 1000);
    // rAF timestamps are coarsened, so two 60 Hz frames can measure just under 1/30 s
    if (dt < 1 / 30 - 0.004) {
      return;
    }
    spin.last = now;
    spin.speed += (spin.target - spin.speed) * Math.min(1, dt * 2.5);
    spin.angle += spin.speed * dt;
    draw();
  };

  if (still.matches) {
    draw();
  } else {
    canvas.addEventListener("pointerenter", () => {
      spin.target = HOVER_SPIN;
    });
    canvas.addEventListener("pointerleave", () => {
      spin.target = IDLE_SPIN;
    });
    requestAnimationFrame(frame);
  }
  return {
    draw,
    kick: () => {
      spin.speed += 5;
    },
  };
};
