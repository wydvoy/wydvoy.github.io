import assert from "node:assert/strict";
import { test } from "node:test";
import { ageAt } from "./age.ts";

process.env.TZ = "Europe/Berlin";
const born = new Date(2005, 1, 26);

test("counts whole years, the fraction and the days left", () => {
  const age = ageAt(born, new Date(2026, 10, 26, 12));
  assert.equal(age.years, 21);
  assert.equal(age.daysToNext, 92);
  assert.ok(age.exact > 21.74 && age.exact < 21.76, String(age.exact));
  assert.equal(age.isBirthday, false);
});

test("turns over at midnight on the birthday", () => {
  const before = ageAt(born, new Date(2027, 1, 25, 23, 59));
  const after = ageAt(born, new Date(2027, 1, 26, 0, 1));
  assert.equal(before.years, 21);
  assert.equal(before.daysToNext, 1);
  assert.equal(after.years, 22);
  assert.equal(after.isBirthday, true);
  assert.ok(after.exact >= 22 && after.exact < 22.001);
});

test("days left don't change during a summer-time day", () => {
  const justAfterMidnight = ageAt(born, new Date(2026, 5, 1, 0, 30));
  const noon = ageAt(born, new Date(2026, 5, 1, 12));
  assert.equal(justAfterMidnight.daysToNext, 270);
  assert.equal(noon.daysToNext, 270);
});
