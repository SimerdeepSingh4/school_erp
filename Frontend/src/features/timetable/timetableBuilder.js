export const timetableWeekdays = [
  { id: 1, name: "Monday" },
  { id: 2, name: "Tuesday" },
  { id: 3, name: "Wednesday" },
  { id: 4, name: "Thursday" },
  { id: 5, name: "Friday" },
  { id: 6, name: "Saturday" },
];

export function overlaps(left, right) {
  return left.startsAt < right.endsAt && left.endsAt > right.startsAt;
}

export function timetableConflict(entries, candidate, { ignoreId = null, sectionId } = {}) {
  for (const entry of entries) {
    if (entry.isActive === false || entry.id === ignoreId || entry.dayOfWeek !== candidate.dayOfWeek || !overlaps(entry, candidate)) continue;
    if (entry.sectionId === sectionId) return { code: "SECTION_BOOKING_CONFLICT", message: "This section already has a lesson at that time." };
    if (entry.staffIdentityId === candidate.staffIdentityId) return { code: "TEACHER_BOOKING_CONFLICT", message: "This teacher is already teaching another class at that time." };
    if (candidate.roomId && entry.roomId === candidate.roomId) return { code: "ROOM_BOOKING_CONFLICT", message: "This room is already in use at that time." };
  }
  return null;
}

export function moveTimetableEntry(entries, entryId, target, context) {
  const source = entries.find((entry) => entry.id === entryId);
  if (!source) return { entries, error: { message: "Timetable entry could not be found." } };
  const moved = { ...source, ...target };
  const conflict = timetableConflict(entries, moved, { ignoreId: entryId, sectionId: context.sectionId });
  if (conflict) return { entries, error: conflict };
  return { entries: entries.map((entry) => entry.id === entryId ? moved : entry), error: null };
}

export function copyTimetableDay(entries, sourceDay, targetDay, makeId = () => crypto.randomUUID()) {
  if (sourceDay === targetDay) return entries;
  const source = entries.filter((entry) => entry.dayOfWeek === sourceDay);
  return [
    ...entries.filter((entry) => entry.dayOfWeek !== targetDay),
    ...source.map((entry) => ({ ...entry, id: makeId(), dayOfWeek: targetDay, isDraft: true })),
  ];
}

export function copyTimetableWeek(sourceEntries, targetSectionId, makeId = () => crypto.randomUUID()) {
  return sourceEntries.map((entry) => ({
    ...entry,
    id: makeId(),
    sectionId: targetSectionId,
    isDraft: true,
  }));
}

export function timetableCompletion(periods, entries) {
  const total = periods.length * timetableWeekdays.length;
  const assigned = entries.length;
  const free = Math.max(0, total - assigned);
  return { total, assigned, free, percentage: total ? Math.round((assigned / total) * 100) : 0 };
}
