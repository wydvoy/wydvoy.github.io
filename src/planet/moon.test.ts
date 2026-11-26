import assert from "node:assert/strict";
import { test } from "node:test";
import { moonAt } from "./moon.ts";

test("finds a real new moon and full moon", () => {
  const dark = moonAt(new Date(Date.UTC(2024, 0, 11, 11, 57)));
  assert.equal(dark.name, "new moon");
  assert.ok(dark.lit < 0.01, String(dark.lit));
  const full = moonAt(new Date(Date.UTC(2024, 0, 25, 17, 54)));
  assert.equal(full.name, "full moon");
  assert.ok(full.lit > 0.99, String(full.lit));
});
