import assert from "node:assert/strict";
import { test } from "node:test";
import { findCurrentSession } from "../src/features/school-setup/useLocalDate.js";

const first = { id: "first", startDate: "2026-04-01", endDate: "2027-03-31" };
const second = { id: "second", startDate: "2027-04-01", endDate: "2028-03-31" };

test("switches sessions at the start date and includes the end date", () => {
  assert.equal(findCurrentSession([first, second], "2027-03-31"), first);
  assert.equal(findCurrentSession([first, second], "2027-04-01"), second);
  assert.equal(findCurrentSession([first, second], "2028-04-01"), null);
});

test("uses the latest start date when session dates overlap", () => {
  const overlapping = { ...second, startDate: "2027-03-01" };
  assert.equal(
    findCurrentSession([overlapping, first], "2027-03-10"),
    overlapping,
  );
  assert.equal(
    findCurrentSession([first, overlapping], "2027-03-10"),
    overlapping,
  );
});
