import assert from "node:assert/strict";
import { test } from "node:test";
import { createFluid } from "./fluid.ts";
import { createJelly, poke, squeezeAt, stepJelly } from "./jelly.ts";

test("a pulse closes fully and opens back up without a jump", () => {
  assert.equal(squeezeAt(0), 0);
  assert.ok(Math.abs(squeezeAt(0.3) - 1) < 1e-9);
  assert.ok(squeezeAt(0.999) < 0.001);
});

test("swims toward its goal, flees a poke and keeps its tentacles finite", () => {
  const fluid = createFluid(80, 50);
  const jelly = createJelly(150, 300, 100, 1);
  for (let i = 0; i < 60 * 8; i += 1) {
    stepJelly(jelly, 1 / 60, { x: 800, y: 300, urge: 0.6 }, fluid, 12, { width: 960, height: 600 });
  }
  assert.ok(Math.hypot(800 - jelly.x, 300 - jelly.y) < 325, `${jelly.x}, ${jelly.y}`);
  const squeeze = jelly.squeeze;
  poke(jelly, jelly.x + 50, jelly.y);
  assert.ok(Math.abs(squeezeAt(jelly.beat) - squeeze) < 1e-6);
  const before = jelly.x;
  for (let i = 0; i < 60; i += 1) {
    stepJelly(jelly, 1 / 60, { x: 800, y: 300, urge: 0.6 }, fluid, 12, { width: 960, height: 600 });
  }
  assert.ok(jelly.x < before, "fled away from the poke on its right");
  for (const tentacle of [...jelly.fringe, ...jelly.arms]) {
    assert.ok(tentacle.x.every(Number.isFinite) && tentacle.y.every(Number.isFinite));
  }
});

test("without walls it can swim off the left edge", () => {
  const fluid = createFluid(40, 20);
  const jelly = createJelly(200, 200, 46, 1);
  jelly.heading = Math.PI;
  for (let i = 0; i < 60 * 12; i += 1) {
    stepJelly(jelly, 1 / 60, { x: -800, y: 200, urge: 1 }, fluid, 24);
  }
  assert.ok(jelly.x < -100, `stuck at x=${jelly.x.toFixed(0)}`);
});
