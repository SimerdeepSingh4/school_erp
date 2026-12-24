function addDays(date, amount) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

export async function up(db) {
  const collection = db.collection("school_calendar_events");
  const ranges = await collection.find({ kind: "holiday", endDate: { $type: "string" } }).toArray();

  for (const event of ranges) {
    if (!event.eventDate || !event.endDate || event.endDate <= event.eventDate) continue;

    const daily = [];
    let cursor = addDays(event.eventDate, 1);
    while (cursor <= event.endDate) {
      daily.push({
        ...event,
        _id: undefined,
        id: `${event.id}-${cursor}`,
        eventDate: cursor,
        endDate: null,
      });
      cursor = addDays(cursor, 1);
    }

    await collection.updateOne({ _id: event._id }, { $set: { endDate: null } });
    if (daily.length) {
      await collection.insertMany(daily.map(({ _id, ...row }) => row), { ordered: false });
    }
  }
}
