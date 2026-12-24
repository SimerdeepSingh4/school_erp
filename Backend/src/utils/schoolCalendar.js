import { SchoolCalendarEvent } from "../models/index.js";
import { AppError } from "../middleware/requestContext.js";

export async function findSchoolHoliday({ schoolId, sessionId, date }, options = {}) {
  return SchoolCalendarEvent.findOne({
    schoolId,
    sessionId,
    kind: "holiday",
    eventDate: { $lte: date },
    $or: [
      { endDate: { $gte: date } },
      { endDate: null, eventDate: date },
    ],
  }, null, options).lean();
}

export async function assertSchoolWorkingDay({ schoolId, sessionId, date }, options = {}) {
  const holiday = await findSchoolHoliday({ schoolId, sessionId, date }, options);
  if (holiday) throw new AppError(409, "SCHOOL_HOLIDAY", `${date} is a school holiday. No classes or attendance are scheduled.`);
  return true;
}
