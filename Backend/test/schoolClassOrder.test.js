import assert from "node:assert/strict";
import { test } from "node:test";
import { compareSchoolClasses } from "../src/utils/schoolClassOrder.js";

test("sorts school classes by grade rather than creation order or text order", () => {
  const classes = [
    { name: "Class 10", sortOrder: 1 },
    { name: "Class 2", sortOrder: 1 },
    { name: "UKG", sortOrder: 1 },
    { name: "Class 1", sortOrder: 1 },
    { name: "LKG", sortOrder: 1 },
    { name: "Class 12", sortOrder: 1 },
  ];

  assert.deepEqual(
    classes.sort(compareSchoolClasses).map(({ name }) => name),
    ["LKG", "UKG", "Class 1", "Class 2", "Class 10", "Class 12"],
  );
});
