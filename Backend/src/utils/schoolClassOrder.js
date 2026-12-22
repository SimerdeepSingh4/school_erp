const gradeOrder = new Map([
  ["nursery", 0],
  ["lkg", 1],
  ["ukg", 2],
  ...Array.from({ length: 12 }, (_, index) => [`class ${index + 1}`, index + 3]),
]);

function normalizedClassName(name) {
  return String(name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function classRank(name) {
  const normalized = normalizedClassName(name);
  if (gradeOrder.has(normalized)) return gradeOrder.get(normalized);

  const number = normalized.match(/^(?:class|grade)\s+(\d+)$/)?.[1];
  return number ? 2 + Number(number) : null;
}

export function compareSchoolClasses(left, right) {
  const leftRank = classRank(left?.name);
  const rightRank = classRank(right?.name);

  if (leftRank !== null && rightRank !== null && leftRank !== rightRank) {
    return leftRank - rightRank;
  }
  if (leftRank !== null && rightRank === null) return -1;
  if (leftRank === null && rightRank !== null) return 1;

  const sortOrderDifference = (left?.sortOrder ?? Number.MAX_SAFE_INTEGER) -
    (right?.sortOrder ?? Number.MAX_SAFE_INTEGER);
  return sortOrderDifference || normalizedClassName(left?.name).localeCompare(
    normalizedClassName(right?.name),
    undefined,
    { numeric: true },
  );
}
