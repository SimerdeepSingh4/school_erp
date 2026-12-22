import { AppError } from "../../middleware/requestContext.js";

export const GOOGLE_HOLIDAY_PRESETS = {
  india: {
    id: "india",
    label: "India Public Holidays (Google Calendar)",
    url: "https://calendar.google.com/calendar/ical/en.indian%23holiday%40group.v.calendar.google.com/public/basic.ics",
  },
  us: {
    id: "us",
    label: "United States Holidays (Google Calendar)",
    url: "https://calendar.google.com/calendar/ical/en.usa%23holiday%40group.v.calendar.google.com/public/basic.ics",
  },
  uk: {
    id: "uk",
    label: "United Kingdom Holidays (Google Calendar)",
    url: "https://calendar.google.com/calendar/ical/en.uk%23holiday%40group.v.calendar.google.com/public/basic.ics",
  },
};

const MAX_ICS_BYTES = 2 * 1024 * 1024;

function unfoldIcsLines(raw) {
  return String(raw ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n[ \t]/g, "");
}

function unescapeIcsText(val) {
  return String(val ?? "")
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function parseIcsDate(raw) {
  const m = String(raw ?? "").match(/(\d{4})(\d{2})(\d{2})/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function addDaysIso(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Parse VEVENT entries from an iCalendar (.ics) string.
 * Pure, dependency-free RFC 5545 parser suited for Google Calendar holiday feeds.
 */
export function parseIcsHolidays(icsText) {
  const lines = unfoldIcsLines(icsText).split("\n");
  const events = [];
  let current = null;

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (current?.title && current?.eventDate) {
        // RFC 5545 all-day DTEND is exclusive; subtract 1 day for inclusive endDate
        let endDate = null;
        if (current.rawEndDate && current.isAllDay) {
          const inclusiveEnd = addDaysIso(current.rawEndDate, -1);
          if (inclusiveEnd > current.eventDate) endDate = inclusiveEnd;
        } else if (current.rawEndDate && current.rawEndDate > current.eventDate) {
          endDate = current.rawEndDate;
        }
        events.push({
          title: current.title.slice(0, 160),
          eventDate: current.eventDate,
          endDate,
          description: (current.description || "").split("\n")[0].slice(0, 400),
          uid: current.uid || `${current.eventDate}::${current.title}`,
        });
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const keyPart = line.slice(0, colon);
    const value = line.slice(colon + 1);
    const key = keyPart.split(";")[0].toUpperCase();

    if (key === "SUMMARY") {
      current.title = unescapeIcsText(value);
    } else if (key === "DESCRIPTION") {
      current.description = unescapeIcsText(value);
    } else if (key === "UID") {
      current.uid = value.trim();
    } else if (key === "DTSTART") {
      current.eventDate = parseIcsDate(value);
      current.isAllDay = /VALUE=DATE/i.test(keyPart) || /^\d{8}$/.test(value.trim());
    } else if (key === "DTEND") {
      current.rawEndDate = parseIcsDate(value);
    }
  }

  return events.sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.title.localeCompare(b.title));
}

export function resolveHolidayFeedUrl({ source = "india", customUrl = "" }) {
  if (customUrl && customUrl.trim()) {
    let parsed;
    try {
      parsed = new URL(customUrl.trim());
    } catch {
      throw new AppError(400, "INVALID_URL", "Enter a valid Google Calendar .ics URL.");
    }
    if (parsed.protocol !== "https:" || parsed.hostname !== "calendar.google.com") {
      throw new AppError(
        400,
        "INVALID_URL",
        "Only public https://calendar.google.com/... .ics URLs are allowed.",
      );
    }
    return parsed.toString();
  }
  const preset = GOOGLE_HOLIDAY_PRESETS[source] ?? GOOGLE_HOLIDAY_PRESETS.india;
  return preset.url;
}

export async function fetchGoogleHolidays({ source = "india", customUrl = "" }) {
  const url = resolveHolidayFeedUrl({ source, customUrl });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "text/calendar, text/plain;q=0.9, */*;q=0.1" },
    });
    if (!response.ok) {
      throw new AppError(502, "HOLIDAY_FETCH_FAILED", `Google Calendar returned HTTP ${response.status}.`);
    }
    const text = await response.text();
    if (text.length > MAX_ICS_BYTES) {
      throw new AppError(502, "HOLIDAY_FEED_TOO_LARGE", "The calendar feed is too large to import.");
    }
    if (!text.includes("BEGIN:VCALENDAR")) {
      throw new AppError(400, "INVALID_ICS", "The provided URL did not return a valid iCalendar (.ics) file.");
    }
    return parseIcsHolidays(text);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      502,
      "HOLIDAY_FETCH_FAILED",
      err?.name === "AbortError"
        ? "Timed out fetching holidays from Google Calendar."
        : "Could not reach Google Calendar right now. Check your internet connection.",
    );
  } finally {
    clearTimeout(timer);
  }
}

export function expandHolidayDates(events) {
  const list = [];
  for (const ev of events) {
    if (!ev?.eventDate) continue;
    const end = ev.endDate && ev.endDate >= ev.eventDate ? ev.endDate : ev.eventDate;
    let cursor = ev.eventDate;
    let guard = 0;
    while (cursor <= end && guard < 120) {
      list.push({ date: cursor, title: ev.title, eventId: ev.id });
      cursor = addDaysIso(cursor, 1);
      guard += 1;
    }
  }
  return list;
}

export function deriveExamRangeEvents(exams, { sectionId = null } = {}) {
  const derived = [];
  for (const exam of exams) {
    const paperDates = (exam.publishedSheet ?? [])
      .filter((r) => !r.kind && r.date && (!sectionId || r.sectionId === sectionId))
      .map((r) => r.date)
      .sort();
    if (!paperDates.length) continue;
    const firstDate = paperDates[0];
    const lastDate = paperDates.at(-1);
    derived.push({
      id: `exam-range-${exam.id}`,
      schoolId: exam.schoolId,
      sessionId: exam.sessionId,
      title: exam.title,
      kind: "exam",
      eventDate: firstDate,
      endDate: lastDate !== firstDate ? lastDate : null,
      startsAt: null,
      endsAt: null,
      description:
        lastDate !== firstDate
          ? `Published exam schedule (${firstDate} to ${lastDate}). Managed under Exams → Date sheet.`
          : `Published exam on ${firstDate}. Managed under Exams → Date sheet.`,
      visibleToStudents: true,
      readOnly: true,
      source: "exam_schedule",
      event_date: firstDate,
      end_date: lastDate !== firstDate ? lastDate : null,
      starts_at: null,
      ends_at: null,
      visible_to_students: true,
    });
  }
  return derived;
}
