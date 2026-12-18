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
    if (entry.isActive === false || entry.id === ignoreId || Number(entry.dayOfWeek) !== Number(candidate.dayOfWeek) || !overlaps(entry, candidate)) continue;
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

/**
 * Swap two lessons within the same section, validating conflicts for both slots.
 */
export function swapTimetableEntries(entries, sourceId, targetId, { sectionId } = {}) {
  if (sourceId === targetId) return { entries, error: null };
  const source = entries.find((entry) => entry.id === sourceId);
  const target = entries.find((entry) => entry.id === targetId);
  if (!source || !target) return { entries, error: { message: "Timetable entry could not be found." } };
  if (source.locked || target.locked) {
    return { entries, error: { message: "Unlock both lessons before swapping them." } };
  }
  const nextSource = {
    ...source,
    dayOfWeek: target.dayOfWeek,
    periodId: target.periodId,
    startsAt: target.startsAt,
    endsAt: target.endsAt,
    isDraft: true,
  };
  const nextTarget = {
    ...target,
    dayOfWeek: source.dayOfWeek,
    periodId: source.periodId,
    startsAt: source.startsAt,
    endsAt: source.endsAt,
    isDraft: true,
  };
  const remaining = entries.filter((entry) => entry.id !== sourceId && entry.id !== targetId);
  const sourceConflict = timetableConflict(remaining, nextSource, { sectionId });
  if (sourceConflict) return { entries, error: sourceConflict };
  const targetConflict = timetableConflict([...remaining, nextSource], nextTarget, { sectionId });
  if (targetConflict) return { entries, error: targetConflict };
  return {
    entries: entries.map((entry) => {
      if (entry.id === sourceId) return nextSource;
      if (entry.id === targetId) return nextTarget;
      return entry;
    }),
    error: null,
  };
}

/**
 * Constraint-based auto-generator (TimetableMaster style):
 * Preserves locked entries and fills remaining free slots using eligible teachers,
 * avoiding teacher/room conflicts, respecting daily teacher limits, and balancing
 * subjects evenly across Monday–Saturday without back-to-back repeats when possible.
 */
export function autoGenerateTimetable({
  periods,
  existingEntries,
  externalEntries = [],
  candidates = [],
  sectionId,
  maxTeacherPeriodsPerDay = null,
  makeId = () => crypto.randomUUID(),
}) {
  if (!periods.length || !candidates.length) {
    return { entries: existingEntries, added: 0 };
  }

  const lockedOrKept = existingEntries.filter((entry) => entry.locked);
  const generated = [...lockedOrKept];
  let added = 0;

  // Track weekly subject counts so subjects are distributed evenly across the week
  const subjectWeekCount = new Map();
  for (const entry of generated) {
    subjectWeekCount.set(entry.subjectId, (subjectWeekCount.get(entry.subjectId) ?? 0) + 1);
  }

  const occupiedSlotKeys = new Set(
    generated.map((entry) => `${entry.dayOfWeek}:${entry.periodId || `${entry.startsAt}-${entry.endsAt}`}`),
  );

  for (let pIdx = 0; pIdx < periods.length; pIdx += 1) {
    const period = periods[pIdx];
    const prevPeriod = pIdx > 0 ? periods[pIdx - 1] : null;
    for (const day of timetableWeekdays) {
      const slotKey = `${day.id}:${period.id}`;
      const timeKey = `${day.id}:${period.startsAt}-${period.endsAt}`;
      if (occupiedSlotKeys.has(slotKey) || occupiedSlotKeys.has(timeKey)) continue;

      const dayEntries = generated.filter((entry) => entry.dayOfWeek === day.id);
      const prevEntry = prevPeriod
        ? dayEntries.find((entry) => entry.periodId === prevPeriod.id || (entry.startsAt === prevPeriod.startsAt && entry.endsAt === prevPeriod.endsAt))
        : null;

      // Score candidates: prefer least-scheduled subjects this week, avoid same subject twice on same day or back-to-back
      const scored = [];
      for (const candidate of candidates) {
        const allCombined = [...externalEntries, ...generated];
        const draftEntry = {
          id: "probe",
          sectionId,
          dayOfWeek: day.id,
          periodId: period.id,
          startsAt: period.startsAt,
          endsAt: period.endsAt,
          staffIdentityId: candidate.teacherId,
          subjectId: candidate.subjectId,
          roomId: candidate.roomId ?? null,
        };
        if (timetableConflict(allCombined, draftEntry, { sectionId })) continue;

        if (maxTeacherPeriodsPerDay) {
          const teacherToday = allCombined.filter(
            (entry) => entry.isActive !== false && Number(entry.dayOfWeek) === Number(day.id) && entry.staffIdentityId === candidate.teacherId,
          ).length;
          if (teacherToday >= maxTeacherPeriodsPerDay) continue;
        }

        const sameSubjectToday = dayEntries.filter((entry) => entry.subjectId === candidate.subjectId).length;
        const isBackToBack = prevEntry?.subjectId === candidate.subjectId ? 1 : 0;
        const weekCount = subjectWeekCount.get(candidate.subjectId) ?? 0;
        const score = isBackToBack * 100 + sameSubjectToday * 25 + weekCount * 5;
        scored.push({ candidate, score });
      }

      if (!scored.length) continue;
      scored.sort((a, b) => a.score - b.score);
      const chosen = scored[0].candidate;

      const newEntry = {
        id: makeId(),
        sectionId,
        dayOfWeek: day.id,
        periodId: period.id,
        startsAt: period.startsAt,
        endsAt: period.endsAt,
        staffIdentityId: chosen.teacherId,
        teacherName: chosen.teacherName,
        subjectId: chosen.subjectId,
        subjectName: chosen.subjectName,
        roomId: chosen.roomId ?? null,
        isDraft: true,
        status: "draft",
        locked: false,
      };

      generated.push(newEntry);
      occupiedSlotKeys.add(slotKey);
      subjectWeekCount.set(chosen.subjectId, (subjectWeekCount.get(chosen.subjectId) ?? 0) + 1);
      added += 1;
    }
  }

  return { entries: generated, added };
}

export function buildTimetableCsv({ title, periods, getCellText }) {
  const escape = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
  const header = ["Period", "Timing", ...timetableWeekdays.map((d) => d.name)].map(escape).join(",");
  const rows = periods.map((period) => {
    const cells = timetableWeekdays.map((day) => escape(getCellText(day, period)));
    return [escape(period.name), escape(`${period.startsAt}-${period.endsAt}`), ...cells].join(",");
  });
  return [escape(title), header, ...rows].join("\n");
}
