const DAY = 864e5;
const SYNODIC_DAYS = 29.530588853;
// a known new moon to count from: 6 January 2000, 18:14 UTC
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

const NAMES = [
  [0.03, "new moon"],
  [0.22, "waxing crescent"],
  [0.28, "first quarter"],
  [0.47, "waxing gibbous"],
  [0.53, "full moon"],
  [0.72, "waning gibbous"],
  [0.78, "last quarter"],
  [0.97, "waning crescent"],
  [1, "new moon"],
] as const;

// phase runs 0 (new) to 0.5 (full) and back to 1; lit is the share of the disc in sunlight
export type Moon = Readonly<{ phase: number; lit: number; name: string }>;

export const moonAt = (date: Date): Moon => {
  const phase = ((((date.getTime() - NEW_MOON) / DAY / SYNODIC_DAYS) % 1) + 1) % 1;
  return {
    phase,
    lit: (1 - Math.cos(phase * Math.PI * 2)) / 2,
    name: NAMES.find(([until]) => phase < until)?.[1] ?? "new moon",
  };
};
