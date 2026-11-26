import assert from "node:assert/strict";
import { test } from "node:test";
import { carry, createFluid, project } from "./fluid.ts";

const divergence = (vx: Float32Array, vy: Float32Array, width: number, height: number): number => {
  let total = 0;
  for (let j = 1; j < height - 1; j += 1) {
    for (let i = 1; i < width - 1; i += 1) {
      const k = j * width + i;
      total += Math.abs(0.5 * (vx[k + 1] - vx[k - 1] + vy[k + width] - vy[k - width]));
    }
  }
  return total;
};

test("projection removes most of a smooth divergence", () => {
  const fluid = createFluid(64, 48);
  for (let j = 0; j < 48; j += 1) {
    for (let i = 0; i < 64; i += 1) {
      fluid.vx[j * 64 + i] = Math.sin((2 * Math.PI * i) / 16);
      fluid.vy[j * 64 + i] = Math.cos((2 * Math.PI * j) / 12);
    }
  }
  const before = divergence(fluid.vx, fluid.vy, 64, 48);
  project(fluid, 60);
  const after = divergence(fluid.vx, fluid.vy, 64, 48);
  assert.ok(after < before * 0.2, `${after} vs ${before}`);
});

test("carry moves a field downstream with the flow", () => {
  const fluid = createFluid(20, 4);
  fluid.vx.fill(2);
  const field = new Float32Array(20 * 4);
  for (let j = 0; j < 4; j += 1) {
    field[j * 20 + 5] = 1;
  }
  carry(fluid, field, new Float32Array(field.length), 20, 4, 1, 1, 1, 0.5);
  assert.equal(field[1 * 20 + 6], 1);
  assert.equal(field[1 * 20 + 5], 0);
});
