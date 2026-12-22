import test from "node:test";
import assert from "node:assert/strict";
import {
  deriveExamRangeEvents,
  expandHolidayDates,
  parseIcsHolidays,
  resolveHolidayFeedUrl,
} from "../src/modules/exams/calendarSync.js";

test("parseIcsHolidays handles unfolded lines, escaped text, and exclusive all-day DTEND", () => {
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    "DTSTART;VALUE=DATE:20260815",
    "DTEND;VALUE=DATE:20260816",
    "SUMMARY:Independence Day",
    "DESCRIPTION:Public holiday\\, India",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "DTSTART;VALUE=DATE:20261020",
    "DTEND;VALUE=DATE:20261023",
    "SUMMARY:Diwali",
    "  Break",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const parsed = parseIcsHolidays(ics);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].title, "Independence Day");
  assert.equal(parsed[0].eventDate, "2026-08-15");
  assert.equal(parsed[0].endDate, null);
  assert.equal(parsed[0].description, "Public holiday, India");
  assert.equal(parsed[1].title, "Diwali Break");
  assert.equal(parsed[1].eventDate, "2026-10-20");
  assert.equal(parsed[1].endDate, "2026-10-22");
});

test("resolveHolidayFeedUrl only permits https://calendar.google.com custom URLs", () => {
  assert.match(resolveHolidayFeedUrl({ source: "india" }), /^https:\/\/calendar\.google\.com\//);
  assert.throws(() => resolveHolidayFeedUrl({ customUrl: "http://localhost:3000/secret.ics" }));
  assert.throws(() => resolveHolidayFeedUrl({ customUrl: "https://evil.example.com/feed.ics" }));
});

test("expandHolidayDates expands multi-day ranges inclusively", () => {
  const dates = expandHolidayDates([
    { id: "h1", title: "Winter Break", eventDate: "2026-12-25", endDate: "2026-12-27" },
  ]);
  assert.deepEqual(
    dates.map((d) => d.date),
    ["2026-12-25", "2026-12-26", "2026-12-27"],
  );
});

test("deriveExamRangeEvents computes start-to-end date ignoring leave rows and scoping by section", () => {
  const exams = [
    {
      id: "e1",
      schoolId: "s1",
      sessionId: "y1",
      title: "Half-Yearly Exam",
      publishedSheet: [
        { sectionId: "sec1", date: "2026-09-10" },
        { sectionId: "sec1", date: "2026-09-14" },
        { sectionId: "sec2", date: "2026-09-18" },
        { sectionId: "sec1", date: "2026-09-25", kind: "Holiday" },
      ],
    },
  ];
  const all = deriveExamRangeEvents(exams);
  assert.equal(all[0].eventDate, "2026-09-10");
  assert.equal(all[0].endDate, "2026-09-18");
  assert.equal(all[0].readOnly, true);

  const sec1Only = deriveExamRangeEvents(exams, { sectionId: "sec1" });
  assert.equal(sec1Only[0].eventDate, "2026-09-10");
  assert.equal(sec1Only[0].endDate, "2026-09-14");
});
