import { hex } from "../sky/cells.ts";
import type { Rgb } from "./glyphs.ts";
import type { Paint } from "./jelly.ts";

export type Variant = "sunset" | "night";

const PAINTS = {
  sunset: {
    tint: "#fff5f0",
    line: "#3b1d5e",
    organ: "#c2307f",
    strand: "#3b1d5e",
    glow: "#ffffff",
    halo: "#fff1e6",
    body: 3.6,
    glows: false,
  },
  night: {
    tint: "#a8dcff",
    line: "#dff9ff",
    organ: "#ff7ccf",
    strand: "#8fe9ff",
    glow: "#ffffff",
    halo: "#0a0c1c",
    body: 0.9,
    glows: true,
  },
} as const;

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

// at night the jelly glows brighter the fuller tonight's moon is (moonlight 0 to 1)
export const paintFor = (variant: Variant, moonlight: number): Paint => {
  const p = PAINTS[variant];
  const glow = hex(p.glow);
  const line = hex(p.line);
  return {
    tint: hex(p.tint),
    line: p.glows ? mix(line, glow, 0.4 * moonlight) : line,
    organ: hex(p.organ),
    strand: hex(p.strand),
    glow,
    halo: hex(p.halo),
    body: p.glows ? p.body * (0.6 + 0.8 * moonlight) : p.body,
    glows: p.glows,
  };
};
