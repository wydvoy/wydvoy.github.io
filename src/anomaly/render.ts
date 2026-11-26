const VERTEX = `#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

// tiles: rgb fill + alpha (0 = not revealed yet); inks: rgb glyph colour + glyph index in alpha
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D tiles;
uniform sampler2D inks;
uniform sampler2D atlas;
uniform vec2 cell;
uniform float scale;
uniform float height;
uniform float glyphs;
uniform vec4 seam;
out vec4 colour;
void main() {
  vec2 at = vec2(gl_FragCoord.x, height - gl_FragCoord.y) / (cell * scale);
  ivec2 c = ivec2(at);
  vec2 inside = fract(at);
  vec4 tile = texelFetch(tiles, c, 0);
  vec4 ink = texelFetch(inks, c, 0);
  float glyph = floor(ink.a * 255.0 + 0.5);
  float cover = texture(atlas, vec2((glyph + inside.x) / glyphs, inside.y)).a;
  vec3 rgb = mix(tile.rgb, ink.rgb, cover);
  float edge = float(inside.x * cell.x * scale < 1.0 || inside.y * cell.y * scale < 1.0);
  rgb = mix(rgb, seam.rgb, edge * seam.a);
  colour = vec4(rgb * tile.a, tile.a);
}`;

const FONT = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

const drawAtlas = (glyphs: string, width: number, height: number): HTMLCanvasElement => {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const canvas = document.createElement("canvas");
  canvas.width = w * glyphs.length;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.font = `bold ${Math.floor(Math.min(h * 0.8, (w * 0.95) / 0.62))}px ${FONT}`;
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    [...glyphs].forEach((glyph, i) => {
      ctx.fillText(glyph, i * w + w / 2, h / 2);
    });
  }
  return canvas;
};

const compile = (gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null => {
  const shader = gl.createShader(type);
  if (!shader) {
    return null;
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(shader));
    return null;
  }
  return shader;
};

export type Renderer = Readonly<{
  resize: (
    width: number,
    height: number,
    scale: number,
    cellWidth: number,
    cellHeight: number,
    columns: number,
    rows: number,
  ) => void;
  draw: (tiles: Uint8Array, inks: Uint8Array, seam: readonly number[]) => void;
  dispose: () => void;
}>;

export const createRenderer = (canvas: HTMLCanvasElement, glyphs: string): Renderer | undefined => {
  const gl = canvas.getContext("webgl2", { antialias: false, depth: false, premultipliedAlpha: true });
  if (!gl) {
    return undefined;
  }
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) {
    return undefined;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(program));
    return undefined;
  }
  gl.useProgram(program);

  const texture = (unit: number, filter: number): WebGLTexture | null => {
    const made = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return made;
  };
  const tilesTexture = texture(0, gl.NEAREST);
  const inksTexture = texture(1, gl.NEAREST);
  const atlasTexture = texture(2, gl.LINEAR);
  const uniform = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name);
  gl.uniform1i(uniform("tiles"), 0);
  gl.uniform1i(uniform("inks"), 1);
  gl.uniform1i(uniform("atlas"), 2);
  gl.uniform1f(uniform("glyphs"), glyphs.length);
  const seamAt = uniform("seam");
  const grid = { columns: 0, rows: 0 };

  return {
    resize: (width, height, scale, cellWidth, cellHeight, columns, rows) => {
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniform("cell"), cellWidth, cellHeight);
      gl.uniform1f(uniform("scale"), scale);
      gl.uniform1f(uniform("height"), canvas.height);
      for (const [unit, made] of [
        [0, tilesTexture],
        [1, inksTexture],
      ] as const) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, made);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, columns, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        drawAtlas(glyphs, cellWidth * scale, cellHeight * scale),
      );
      grid.columns = columns;
      grid.rows = rows;
    },
    draw: (tiles, inks, seam) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tilesTexture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, grid.columns, grid.rows, gl.RGBA, gl.UNSIGNED_BYTE, tiles);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, inksTexture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, grid.columns, grid.rows, gl.RGBA, gl.UNSIGNED_BYTE, inks);
      gl.uniform4f(seamAt, seam[0], seam[1], seam[2], seam[3]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose: () => {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
};
