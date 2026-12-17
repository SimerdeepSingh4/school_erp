export const version = "007_timetable_weekly_builder";

async function ensureIndex(db, collection, keys, options) {
  try {
    await db.collection(collection).createIndex(keys, options);
  } catch (error) {
    if (error?.code === 85 || error?.code === 86) return;
    throw error;
  }
}

export async function up(db) {
  await ensureIndex(db, "timetable_periods", { id: 1 }, { unique: true, name: "uq_timetable_periods_id" });
  await ensureIndex(
    db,
    "timetable_periods",
    { schoolId: 1, sessionId: 1, sortOrder: 1 },
    { unique: true, partialFilterExpression: { isActive: true }, name: "uq_timetable_periods_session_order" },
  );
  await ensureIndex(
    db,
    "timetable_periods",
    { schoolId: 1, sessionId: 1, id: 1 },
    { unique: true, name: "uq_timetable_periods_session_id" },
  );
  await ensureIndex(db, "timetable_drafts", { id: 1 }, { unique: true, name: "uq_timetable_drafts_id" });
  await ensureIndex(
    db,
    "timetable_drafts",
    { schoolId: 1, sessionId: 1, sectionId: 1 },
    { unique: true, name: "uq_timetable_drafts_section" },
  );
  await ensureIndex(
    db,
    "timetable_entries",
    { schoolId: 1, sessionId: 1, sectionId: 1, periodId: 1, dayOfWeek: 1, startsAt: 1 },
    { name: "idx_timetable_period_grid" },
  );
}
