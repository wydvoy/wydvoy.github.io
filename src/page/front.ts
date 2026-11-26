const CELL_WIDTH = 6;
const CELL_HEIGHT = 10;
// wide enough that the random fringe doesn't visibly repeat across a desktop screen
const TILE_COLUMNS = 160;

export const scatter = (c: number, r: number): number => {
  let h = Math.imul(c + 1, 0x27d4eb2d) ^ Math.imul(r + 1, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

export type Front = Readonly<{ image: string; height: number }>;

// mask with a fringe of sky-sized cells, so a moving edge reads as cells flipping, not a clean wipe
export const front = (body: number, fringe: number, down: boolean): Front => {
  const rows = Math.max(1, Math.round(fringe / CELL_HEIGHT));
  const band = rows * CELL_HEIGHT;
  let cells = "";
  for (let r = 0; r < rows; r += 1) {
    const depth = (r + 0.5) / rows;
    const y = (down ? r : rows - 1 - r) * CELL_HEIGHT;
    for (let c = 0; c < TILE_COLUMNS; c += 1) {
      if (scatter(c, r) > depth) {
        cells += `<rect x="${c * CELL_WIDTH}" y="${y}" width="${CELL_WIDTH}" height="${CELL_HEIGHT}"/>`;
      }
    }
  }
  const fringeAt = down ? body : 0;
  const bodyAt = down ? 0 : band;
  // The tile is twice the fringe's height so the dense first row never wraps onto the far edge.
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${body + band}">` +
    `<pattern id="d" width="${TILE_COLUMNS * CELL_WIDTH}" height="${band * 2}" y="${fringeAt}" patternUnits="userSpaceOnUse">${cells}</pattern>` +
    `<rect y="${bodyAt}" width="100%" height="${body}"/>` +
    `<rect y="${fringeAt}" width="100%" height="${band}" fill="url(#d)"/></svg>`;
  return { image: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`, height: body + band };
};
