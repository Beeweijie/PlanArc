import { test } from "node:test";
import assert from "node:assert/strict";
import { ageOn } from "../src/shared/format.js";

test("age is counted in completed calendar years on the chosen date", () => {
  assert.equal(ageOn("1985-05-27", "2025-05-26"), 39);
  assert.equal(ageOn("1985-05-27", "2025-05-27"), 40);
  assert.equal(ageOn("1985-05-27", "1985-05-27"), 0);
  assert.equal(ageOn("1985-05-27", "1984-05-27"), null);
  assert.equal(ageOn(null, "2025-05-27"), null);
  assert.equal(ageOn("1985-05-27", null), null);
});

test("leap-day birthdays follow the planner's anniversary convention", () => {
  assert.equal(ageOn("2000-02-29", "2024-02-28"), 23);
  assert.equal(ageOn("2000-02-29", "2024-02-29"), 24);
  assert.equal(ageOn("2000-02-29", "2025-02-28"), 25);
  assert.equal(ageOn("2000-02-29", "2100-02-28"), 100);
});
