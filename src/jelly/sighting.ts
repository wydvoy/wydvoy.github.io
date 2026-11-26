import { createFluid, type Flow, step } from "./fluid.ts";
import { GLYPHS } from "./glyphs.ts";
import { type Chain, createJelly, drawJelly, type Jelly, poke, stepJelly, touches } from "./jelly.ts";
import { paintFor } from "./paints.ts";

const SIZE = 54;
const GRID = 24;
const WIND = 55;
// same dot pitch as the planet, so the two look made of the same stuff
const DOT = 2;
const FLOW: Flow = { confinement: 0.3, damping: 0.5, iterations: 12 };
// roughly the sky colour behind it, so the see-through bell mixes toward something plausible
const SKY_BEHIND = { light: [250, 232, 238], dark: [14, 16, 34] } as const;
// how much of a dot each glyph fills: line glyphs are solid, the shading ramp goes from faint to full
const FAINT: Readonly<Record<string, number>> = { ".": 0.12, ",": 0.15, ":": 0.2, "'": 0.25, ";": 0.25, "=": 0.33, "+": 0.4, "*": 0.8 };
const INK = Array.from(GLYPHS, (glyph) => (glyph === " " ? 0 : (FAINT[glyph] ?? 1)));
// if anything ever holds it on screen, it still goes away
const LONGEST_SECONDS = 60;

// the strands are posed rather than simulated, at this size the simulation reads as jitter
const drape = (jelly: Jelly): void => {
  const r = jelly.size * jelly.scale;
  const down = jelly.heading + Math.PI;
  const nx = -Math.sin(jelly.heading);
  const ny = Math.cos(jelly.heading);
  const pose = (chains: readonly Chain[], splay: number, sway: number, speed: number): void => {
    chains.forEach(({ x, y }, s) => {
      const length = Math.hypot(x[1] - x[0], y[1] - y[0]);
      const side = ((x[0] - jelly.x) * nx + (y[0] - jelly.y) * ny) / r;
      // each contraction fans them out a little
      const fan = side * splay * (1 + 0.6 * jelly.squeeze);
      for (let j = 1; j < x.length; j += 1) {
        const t = j / (x.length - 1);
        const angle = down + fan * (1 - 0.4 * t) + sway * t * Math.sin(jelly.clock * speed - j * 0.7 + s * 1.3);
        x[j] = x[j - 1] + Math.cos(angle) * length;
        y[j] = y[j - 1] + Math.sin(angle) * length;
      }
    });
  };
  pose(jelly.fringe, 0.3, 0.22, 1.6);
  pose(jelly.arms, 1.8, 0.35, 1.1);
};

export type Sight = Readonly<{
  frame: HTMLElement;
  dark: () => boolean;
  moonlight: number;
}>;

// a small jelly drifts once across the sky and bolts if you poke it
export const sight = ({ frame, dark, moonlight }: Sight): void => {
  const width = frame.clientWidth;
  const height = frame.clientHeight;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx || width === 0 || height === 0) {
    return;
  }
  const { canvas } = ctx;
  canvas.className = "sighting";
  canvas.setAttribute("aria-hidden", "true");
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  frame.append(canvas);

  const columns = Math.ceil(width / DOT);
  const rows = Math.ceil(height / DOT);
  const cells = {
    columns,
    rows,
    cellWidth: DOT,
    cellHeight: DOT,
    tiles: new Uint8Array(columns * rows * 4),
    inks: new Uint8Array(columns * rows * 4),
    layer: new Uint8Array(columns * rows),
  };
  const fluid = createFluid(Math.ceil(width / GRID), Math.ceil(height / GRID));
  const leftward = Math.random() < 0.5;
  // below the top of the sky but above where it starts fading out
  const hero = Number.parseFloat(getComputedStyle(frame).getPropertyValue("--sky-hero")) || height;
  const lane = Math.min(height, hero) * (0.5 + Math.random() * 0.2);
  // far enough out that the trailing arms are off screen too
  const out = SIZE * 3;
  const jelly = createJelly(leftward ? width + out : -out, lane, SIZE, 1);
  // at this size the strands are what make it read as a jelly, so they get longer than on the big one
  jelly.strands = 1.8;
  const ahead = leftward ? -1 : 1;

  const listening = new AbortController();
  const { signal } = listening;
  let raf = 0;
  let last = performance.now();
  let pointing = false;
  let fled = false;
  const stop = (): void => {
    cancelAnimationFrame(raf);
    listening.abort();
    canvas.remove();
    if (pointing) {
      document.documentElement.style.cursor = "";
    }
  };
  const local = (e: PointerEvent): { x: number; y: number } => {
    const at = canvas.getBoundingClientRect();
    return { x: e.clientX - at.left, y: e.clientY - at.top };
  };

  const frameStep = (now: number): void => {
    raf = requestAnimationFrame(frameStep);
    const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000));
    last = now;
    // in a current the water travels with the jelly, so the whole animal shifts instead of being pushed through it
    jelly.x += ahead * WIND * (1 + 0.15 * Math.sin(jelly.clock * 0.27)) * dt;
    if (fled) {
      stepJelly(jelly, dt, { x: jelly.x + Math.cos(jelly.flee) * 400, y: jelly.y + Math.sin(jelly.flee) * 400, urge: 1 }, fluid, GRID);
    } else {
      // it pulses upward with a slow sway and sinks back toward its lane between pulses
      stepJelly(jelly, dt, { x: jelly.x + Math.sin(jelly.clock * 0.4) * 60, y: jelly.y - 400, urge: 0.3 }, fluid, GRID);
      jelly.vy += (lane - jelly.y) * 0.8 * dt;
    }
    drape(jelly);
    step(fluid, dt, FLOW);
    const off = jelly.x < -out || jelly.x > width + out || jelly.y < -out || jelly.y > height + out;
    const gone = fled ? off : leftward ? jelly.x < -out : jelly.x > width + out;
    if (gone || jelly.clock > LONGEST_SECONDS) {
      stop();
      return;
    }

    // only the patch around the jelly gets cleared and redrawn
    const reach = SIZE * 4;
    const c0 = Math.max(0, Math.floor((jelly.x - reach) / DOT));
    const c1 = Math.min(columns - 1, Math.ceil((jelly.x + reach) / DOT));
    const r0 = Math.max(0, Math.floor((jelly.y - reach) / DOT));
    const r1 = Math.min(rows - 1, Math.ceil((jelly.y + reach) / DOT));
    const night = dark();
    const behind = night ? SKY_BEHIND.dark : SKY_BEHIND.light;
    const { tiles, inks, layer } = cells;
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        const k = r * columns + c;
        tiles.set(behind, k * 4);
        tiles[k * 4 + 3] = 255;
        layer[k] = 0;
      }
    }
    drawJelly(jelly, cells, paintFor(night ? "night" : "sunset", moonlight));

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        const k = r * columns + c;
        const o = k * 4;
        // the glow around the jelly leaves the layer empty but still tints the tile
        if (layer[k] === 0 && tiles[o] === behind[0] && tiles[o + 1] === behind[1] && tiles[o + 2] === behind[2]) {
          continue;
        }
        const ink = layer[k] === 0 ? 0 : INK[inks[o + 3]];
        // shading is glow on the night sky but shadow on the sunset, where it has to stay light to look milky
        const w = ink < 1 && !night ? ink * 0.6 : ink;
        const red = Math.round(tiles[o] + (inks[o] - tiles[o]) * w);
        const green = Math.round(tiles[o + 1] + (inks[o + 1] - tiles[o + 1]) * w);
        const blue = Math.round(tiles[o + 2] + (inks[o + 2] - tiles[o + 2]) * w);
        ctx.fillStyle = `rgb(${red} ${green} ${blue} / 0.9)`;
        ctx.fillRect(c * DOT, r * DOT, DOT - 0.35, DOT - 0.35);
      }
    }
  };

  document.addEventListener(
    "pointermove",
    (e) => {
      const { x, y } = local(e);
      const over = touches(jelly, x, y);
      if (over !== pointing) {
        pointing = over;
        document.documentElement.style.cursor = over ? "pointer" : "";
      }
    },
    { signal },
  );
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.target instanceof Element && e.target.closest("a, button")) {
        return;
      }
      const { x, y } = local(e);
      if (touches(jelly, x, y)) {
        // keeps the sky from rippling under it
        e.stopPropagation();
        // pretend the poke came from below on the clicked side, so it always bolts upward, bell first
        poke(jelly, jelly.x + Math.sign(x - jelly.x) * SIZE * 0.5, jelly.y + SIZE);
        fled = true;
      }
    },
    { signal },
  );
  globalThis.addEventListener("resize", stop, { signal });
  raf = requestAnimationFrame(frameStep);
};
