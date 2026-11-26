export type Rgb = readonly [number, number, number];

export const CELL_WIDTH = 6;
export const CELL_HEIGHT = 10;

export const GLYPHS = " .:*-|/\\~_()'{},;=+#";
const glyph = (g: string): number => GLYPHS.indexOf(g);
export const BLANK = glyph(" ");
export const DOT = glyph(".");
export const COLON = glyph(":");
export const STAR = glyph("*");
export const DASH = glyph("-");
export const BAR = glyph("|");
export const SLASH = glyph("/");
export const BACKSLASH = glyph("\\");
export const TILDE = glyph("~");
export const LOW = glyph("_");
export const OPEN = glyph("(");
export const CLOSE = glyph(")");
export const TICK = glyph("'");
export const CURL_OPEN = glyph("{");
export const CURL_CLOSE = glyph("}");
export const COMMA = glyph(",");
export const SEMICOLON = glyph(";");
export const EQUALS = glyph("=");
export const PLUS = glyph("+");
export const HASH = glyph("#");

// A line glyph that follows the direction (dx, dy), with y pointing down the screen.
export const lineFor = (dx: number, dy: number): number => {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ay < ax * 0.41) {
    return DASH;
  }
  if (ax < ay * 0.41) {
    return BAR;
  }
  return dx > 0 === dy > 0 ? BACKSLASH : SLASH;
};
