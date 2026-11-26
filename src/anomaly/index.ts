import "./anomaly.css";
import { scatter } from "../page/front.ts";
import { recall, remember } from "../jelly/memory.ts";
import { hex } from "../sky/cells.ts";
import { carry, createFluid, type Flow, type Fluid, push, step, swirl } from "../jelly/fluid.ts";
import { BLANK, CELL_HEIGHT, CELL_WIDTH, COLON, DOT, GLYPHS, lineFor, type Rgb, TILDE } from "../jelly/glyphs.ts";
import { createJelly, drawJelly, feed, type Paint, poke, settle, stepJelly, touches } from "../jelly/jelly.ts";
import { paintFor, type Variant } from "../jelly/paints.ts";
import { drawFood, drawPops, drift, nearest, type Pop, pull, type Speck, sprinkle } from "./plankton.ts";
import { createRenderer } from "./render.ts";

type Palette = Readonly<{
  bands: readonly string[];
  ink: string;
  seam: string;
  seamAlpha: number;
  shade: number;
  food: string;
}>;

const PALETTES: Readonly<Record<Variant, Palette>> = {
  sunset: {
    bands: ["#5a4cc2", "#9551c6", "#df4f9d", "#ff6a63", "#ff9148", "#ffbb4a", "#ffe9cf"],
    ink: "#2b1846",
    seam: "#ffffff",
    seamAlpha: 0.16,
    shade: 0.3,
    food: "#7a1f6e",
  },
  night: {
    bands: [
      "#0e1022",
      "#172457",
      "#2d2a7c",
      "#552d8f",
      "#0e1022",
      "#8e2f86",
      "#0f5560",
      "#0e1022",
      "#1d3d7a",
    ],
    ink: "#e7efff",
    seam: "#000000",
    seamAlpha: 0.35,
    shade: 0.22,
    food: "#b6fff0",
  },
};

const GRID = 12;
const RING = 40;
const RING_SPEED = 0.7;
const RELAX = 0.06;
const FRINGE = 90;
const ENTER_SECONDS = 1.6;
const EXIT_SECONDS = 1;
const STREAK = 90;
const GUST = 220;
const STIR = 8;
const FLOW: Flow = { confinement: 0.35, damping: 0.35, iterations: 24 };
// the cursor still counts as company for this long after it stops moving
const CURIOUS_MS = 2500;
// if it can't reach home in time it gets pulled in anyway
const HOMING_SECONDS = 2.6;
const HOLE: Rgb = [24, 12, 40];

const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

type Colours = Readonly<{
  bands: readonly Rgb[];
  texture: readonly Rgb[];
  streak: readonly Rgb[];
  ink: Rgb;
  seam: readonly number[];
  food: Rgb;
  paint: Paint;
}>;

const coloursOf = (palette: Palette, variant: Variant, moonlight: number): Colours => {
  const ink = hex(palette.ink);
  const bands = palette.bands.map(hex);
  return {
    bands,
    texture: bands.map((band) => mixRgb(band, ink, palette.shade)),
    streak: bands.map((band) => mixRgb(band, ink, Math.min(1, palette.shade * 1.5))),
    ink,
    seam: [...hex(palette.seam).map((v) => v / 255), palette.seamAlpha],
    food: hex(palette.food),
    paint: paintFor(variant, moonlight),
  };
};

const isVariant = (value: unknown): value is Variant => value === "sunset" || value === "night";

const ease = (t: number): number => t * t * (3 - 2 * t);

type Home = Readonly<{ x: number; y: number; radius: number }>;

type Scene = Readonly<{
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  fluid: Fluid;
  distance: Float32Array;
  phase: Float32Array;
  scratch: Float32Array;
  bands: Int32Array;
  tiles: Uint8Array;
  inks: Uint8Array;
  layer: Uint8Array;
  reach: number;
  home: Home;
}>;

export type Wake = Readonly<{
  planet: HTMLElement;
  requested: string | null;
  dark: boolean;
  still: boolean;
  // share of tonight's moon that is lit, 0 to 1
  moonlight: number;
  // where the jelly appears if it didn't come out of the planet, and how big it was there
  from?: Readonly<{ x: number; y: number; size: number }>;
}>;

export const enterAnomaly = ({ planet, requested, dark, still, moonlight, from }: Wake): void => {
  if (document.querySelector(".anomaly-canvas")) {
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.className = "anomaly-canvas";
  canvas.setAttribute("aria-hidden", "true");
  const renderer = createRenderer(canvas, GLYPHS);
  if (!renderer) {
    return;
  }
  const nest = document.createElement("button");
  nest.type = "button";
  nest.className = "anomaly-home";
  nest.setAttribute("aria-label", "Send the jelly home");
  nest.setAttribute("aria-keyshortcuts", "Escape");
  nest.innerHTML = '<span aria-hidden="true">home</span>';
  const page = document.querySelector<HTMLElement>(".page");
  const before = document.activeElement;
  document.body.append(canvas, nest);
  document.documentElement.classList.add("anomaly");
  if (page) {
    page.inert = true;
  }
  const listening = new AbortController();
  const { signal } = listening;

  const homeAt = (): Home => {
    const at = planet.getBoundingClientRect();
    return { x: at.left + at.width / 2, y: at.top + at.height / 2, radius: at.width / 2 };
  };

  const build = (): Scene => {
    const home = homeAt();
    Object.assign(nest.style, {
      left: `${home.x - home.radius}px`,
      top: `${home.y - home.radius}px`,
      width: `${home.radius * 2}px`,
      height: `${home.radius * 2}px`,
    });
    const width = innerWidth;
    const height = innerHeight;
    const columns = Math.ceil(width / CELL_WIDTH);
    const rows = Math.ceil(height / CELL_HEIGHT);
    const size = columns * rows;
    const distance = new Float32Array(size);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < columns; c += 1) {
        const dx = (c + 0.5) * CELL_WIDTH - home.x;
        const dy = (r + 0.5) * CELL_HEIGHT - home.y;
        distance[r * columns + c] = Math.hypot(dx, dy);
      }
    }
    renderer.resize(width, height, Math.min(globalThis.devicePixelRatio || 1, 2), CELL_WIDTH, CELL_HEIGHT, columns, rows);
    return {
      columns,
      rows,
      cellWidth: CELL_WIDTH,
      cellHeight: CELL_HEIGHT,
      fluid: createFluid(Math.ceil(width / GRID), Math.ceil(height / GRID)),
      distance,
      phase: Float32Array.from(distance, (d) => d / RING),
      scratch: new Float32Array(size),
      bands: new Int32Array(size),
      tiles: new Uint8Array(size * 4),
      inks: new Uint8Array(size * 4),
      layer: new Uint8Array(size),
      reach: Math.hypot(Math.max(home.x, width - home.x), Math.max(home.y, height - home.y)) + FRINGE,
      home,
    };
  };

  let scene = build();
  const variant: Variant = isVariant(requested) ? requested : dark ? "night" : "sunset";
  const colours = coloursOf(PALETTES[variant], variant, moonlight);
  const memory = recall();
  memory.wakes += 1;
  remember(memory);
  // it grows a little with every visit and every meal, up to 30% bigger
  const growth = 1 + Math.min(0.3, memory.wakes * 0.02 + memory.fed * 0.002);
  const size = Math.max(64, Math.min(150, Math.min(innerWidth, innerHeight) * 0.16)) * growth;
  const start = (from ? from.size : scene.home.radius) / size;
  const specks: Speck[] = [];
  const pops: Pop[] = [];
  const jelly = still
    ? createJelly(
        Math.min(innerWidth - size * 1.3, scene.home.x + size * 1.8),
        Math.min(innerHeight - size * 2.2, scene.home.y + size * 0.9),
        size,
        1,
      )
    : createJelly(from ? from.x : scene.home.x, from ? from.y : scene.home.y, size, start);
  settle(jelly, scene.fluid, GRID);
  let clock = 0;
  let open = still ? 1 : 0;
  let homeward = false;
  let going = 0;
  let closing = false;
  let calling = false;
  let raf = 0;
  let last = performance.now();
  let spin = 1;
  const pointer = { x: 0, y: 0, vx: 0, vy: 0, at: -Infinity, moved: false };

  const stir = (): void => {
    const { fluid } = scene;
    for (let i = 0; i < 6; i += 1) {
      const x = Math.random() * fluid.width;
      const y = Math.random() * fluid.height;
      swirl(fluid, x, y, 5 + Math.random() * 7, (i % 2 === 0 ? 1 : -1) * 45);
    }
  };

  const flow = (dt: number): void => {
    const { fluid, phase, scratch, distance, columns, rows, home } = scene;
    const reach = Math.min(fluid.width, fluid.height) * 0.32;
    for (let i = 0; i < 4; i += 1) {
      const x = fluid.width * (0.5 + 0.36 * Math.sin(clock * (0.05 + 0.021 * i) + i * 1.9));
      const y = fluid.height * (0.5 + 0.34 * Math.cos(clock * (0.043 + 0.017 * i) + i * 2.6));
      swirl(fluid, x, y, reach, (i % 2 === 0 ? 1 : -1) * STIR * dt);
    }
    if (pointer.moved) {
      push(fluid, pointer.x / GRID, pointer.y / GRID, 4, (pointer.vx / GRID) * 0.14, (pointer.vy / GRID) * 0.14);
      pointer.moved = false;
    }
    step(fluid, dt, FLOW);
    carry(fluid, phase, scratch, columns, rows, CELL_WIDTH, CELL_HEIGHT, GRID, dt);
    // the rings stay round where they leave the empty socket and slowly drift back to circles elsewhere
    const pull = 1 - Math.exp(-RELAX * dt);
    const source = home.radius + 12;
    for (let k = 0; k < phase.length; k += 1) {
      const rings = distance[k] / RING;
      phase[k] = distance[k] < source ? rings : phase[k] + (rings - phase[k]) * pull;
    }
  };

  const shade = (radius: number): void => {
    const { columns, rows, phase, bands, distance, tiles, inks, fluid } = scene;
    const shift = clock * RING_SPEED;
    const count = colours.bands.length;
    for (let k = 0; k < phase.length; k += 1) {
      bands[k] = Math.floor(phase[k] - shift);
    }
    for (let r = 0; r < rows; r += 1) {
      const y = (r + 0.5) * CELL_HEIGHT;
      for (let c = 0; c < columns; c += 1) {
        const k = r * columns + c;
        const o = k * 4;
        if (distance[k] > radius - scatter(c, r) * FRINGE) {
          tiles[o + 3] = 0;
          continue;
        }
        const band = bands[k];
        const b = ((band % count) + count) % count;
        const tile = colours.bands[b];
        let ink = colours.ink;
        let mark = BLANK;
        const right = c + 1 < columns ? bands[k + 1] : band;
        const below = r + 1 < rows ? bands[k + columns] : band;
        if (right !== band || below !== band) {
          const gx = (c + 1 < columns ? phase[k + 1] : phase[k]) - (c > 0 ? phase[k - 1] : phase[k]);
          const gy = (r + 1 < rows ? phase[k + columns] : phase[k]) - (r > 0 ? phase[k - columns] : phase[k]);
          mark = lineFor(-gy / CELL_HEIGHT, gx / CELL_WIDTH);
        } else {
          const x = (c + 0.5) * CELL_WIDTH;
          const f =
            Math.min(fluid.height - 1, Math.floor(y / GRID)) * fluid.width +
            Math.min(fluid.width - 1, Math.floor(x / GRID));
          const ux = fluid.vx[f] * GRID;
          const uy = fluid.vy[f] * GRID;
          const speed = Math.abs(ux) + Math.abs(uy);
          if (speed > STREAK) {
            mark = speed > GUST && Math.abs(ux) > 2 * Math.abs(uy) ? TILDE : lineFor(ux, uy);
            ink = colours.streak[b];
          } else {
            const depth = phase[k] - shift - band;
            mark = depth > 0.74 ? COLON : depth > 0.48 ? DOT : BLANK;
            ink = colours.texture[b];
          }
        }
        tiles[o] = tile[0];
        tiles[o + 1] = tile[1];
        tiles[o + 2] = tile[2];
        tiles[o + 3] = 255;
        inks[o] = ink[0];
        inks[o + 1] = ink[1];
        inks[o + 2] = ink[2];
        inks[o + 3] = mark;
      }
    }
  };

  // a dotted ring where the planet used to be, brighter while the jelly is being called home
  const socket = (lit: boolean): void => {
    const { home, columns, rows, tiles, inks } = scene;
    const span = home.radius + 8;
    const c0 = Math.max(0, Math.floor((home.x - span) / CELL_WIDTH));
    const c1 = Math.min(columns - 1, Math.floor((home.x + span) / CELL_WIDTH));
    const r0 = Math.max(0, Math.floor((home.y - span) / CELL_HEIGHT));
    const r1 = Math.min(rows - 1, Math.floor((home.y + span) / CELL_HEIGHT));
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        const k = r * columns + c;
        const o = k * 4;
        if (tiles[o + 3] === 0) {
          continue;
        }
        const d = Math.hypot((c + 0.5) * CELL_WIDTH - home.x, (r + 0.5) * CELL_HEIGHT - home.y);
        if (d < home.radius - 4) {
          for (let i = 0; i < 3; i += 1) {
            tiles[o + i] += (HOLE[i] - tiles[o + i]) * 0.14;
          }
          inks[o + 3] = BLANK;
        } else if (d < home.radius + 3) {
          const a = lit ? 0.95 : 0.6;
          for (let i = 0; i < 3; i += 1) {
            tiles[o + i] += (colours.paint.halo[i] - tiles[o + i]) * 0.6;
            inks[o + i] = tiles[o + i] + (colours.ink[i] - tiles[o + i]) * a;
          }
          inks[o + 3] = (c + r) % 2 === 0 ? DOT : COLON;
        }
      }
    }
  };

  const close = (): void => {
    cancelAnimationFrame(raf);
    listening.abort();
    renderer.dispose();
    canvas.remove();
    nest.remove();
  };

  const collapse = (): void => {
    if (closing) {
      return;
    }
    closing = true;
    document.documentElement.classList.remove("anomaly");
    if (page) {
      page.inert = false;
    }
    nest.classList.add("leaving");
    nest.blur();
    if (before instanceof HTMLElement && before !== document.body) {
      before.focus({ preventScroll: true });
    }
  };

  const leave = (): void => {
    homeward = true;
    if (still) {
      collapse();
    }
  };

  const frame = (now: number): void => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000));
    last = now;
    const { home } = scene;
    if (!still) {
      clock += dt;
      drift(specks, scene.fluid, GRID, dt, innerWidth, innerHeight);
      const meal = homeward || calling ? undefined : nearest(specks, jelly.x, jelly.y);
      const goal =
        homeward || calling
          ? { x: home.x, y: home.y, urge: homeward ? 1 : 0.5 }
          : meal
            ? { x: meal.x, y: meal.y, urge: 0.55 }
            : now - pointer.at < CURIOUS_MS
            ? { x: pointer.x, y: pointer.y, urge: 0.45 }
            : {
                x: innerWidth * (0.5 + 0.3 * Math.sin(clock * 0.09)),
                y: innerHeight * (0.5 + 0.25 * Math.sin(clock * 0.13 + 1)),
                urge: 0.2,
              };
      stepJelly(jelly, dt, goal, scene.fluid, GRID, { width: innerWidth, height: innerHeight });
      pull(specks, jelly.x, jelly.y, jelly.size * jelly.scale * 1.8, dt);
      for (let i = specks.length - 1; i >= 0; i -= 1) {
        if (touches(jelly, specks[i].x, specks[i].y)) {
          pops.push({ x: specks[i].x, y: specks[i].y, born: clock });
          specks.splice(i, 1);
          feed(jelly);
          memory.fed += 1;
          remember(memory);
        }
      }
      const away = Math.hypot(jelly.x - home.x, jelly.y - home.y) / jelly.size;
      const small = home.radius / jelly.size;
      // it grows to full size on the way in and shrinks back into the planet on the way home
      if (homeward) {
        going += dt;
        jelly.scale = Math.max(small, Math.min(jelly.scale, small + (1 - small) * Math.min(1, away / 1.5)));
        if (away < 0.25 || going > HOMING_SECONDS) {
          collapse();
        }
      } else {
        jelly.scale = start + (1 - start) * ease(Math.min(1, clock / ENTER_SECONDS));
      }
      if (closing) {
        const pull = Math.min(1, dt * 6);
        jelly.x += (home.x - jelly.x) * pull;
        jelly.y += (home.y - jelly.y) * pull;
        jelly.scale += (small - jelly.scale) * pull;
      }
      flow(dt);
    }
    const target = closing ? -dt / EXIT_SECONDS : dt / ENTER_SECONDS;
    open = still ? (closing ? 0 : 1) : Math.min(1, Math.max(0, open + target));
    if (closing && open === 0) {
      close();
      return;
    }
    shade(scene.reach * ease(open));
    scene.layer.fill(0);
    socket(calling || homeward);
    drawFood(specks, scene, clock, colours.food, colours.paint.halo);
    drawJelly(jelly, scene, colours.paint);
    drawPops(pops, scene, clock, colours.food, colours.paint.halo);
    renderer.draw(scene.tiles, scene.inks, colours.seam);
  };

  canvas.addEventListener(
    "pointermove",
    (e) => {
      const seconds = (e.timeStamp - pointer.at) / 1000;
      if (seconds > 0 && seconds < 0.2) {
        pointer.vx = (e.clientX - pointer.x) / seconds;
        pointer.vy = (e.clientY - pointer.y) / seconds;
        pointer.moved = true;
      }
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.at = e.timeStamp;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (touches(jelly, e.clientX, e.clientY)) {
        poke(jelly, e.clientX, e.clientY);
        return;
      }
      if (!still) {
        sprinkle(specks, e.clientX, e.clientY);
      }
      swirl(scene.fluid, e.clientX / GRID, e.clientY / GRID, 7, spin * 30);
      spin = -spin;
    },
    { signal },
  );
  nest.addEventListener("click", leave, { signal });
  nest.addEventListener("pointerenter", () => (calling = true), { signal });
  nest.addEventListener("pointerleave", () => (calling = false), { signal });
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        leave();
      }
    },
    { signal },
  );
  globalThis.addEventListener(
    "resize",
    () => {
      scene = build();
      jelly.x = Math.min(Math.max(jelly.x, 0), innerWidth);
      jelly.y = Math.min(Math.max(jelly.y, 0), innerHeight);
      if (!still) {
        stir();
      }
    },
    { signal },
  );

  if (!still) {
    stir();
  }
  nest.focus({ preventScroll: true });
  raf = requestAnimationFrame(frame);
};
