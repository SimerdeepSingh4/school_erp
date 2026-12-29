import test from "node:test";
import assert from "node:assert/strict";
import { attachApprovedLeaveToRoster } from "../src/controllers/attendance.controller.js";

test("attendance roster attaches only the matching approved leave to each student", () => {
  const roster = [ 
    { studentId: "student-1", enrolmentId: "enrolment-1" },
    { studentId: "student-2", enrolmentId: "enrolment-2" },
  ];

  const result = attachApprovedLeaveToRoster(roster, [
    {
      id: "leave-1",
      studentId: "student-2",
      startDate: "2026-12-23",
      endDate: "2026-12-24",
      leaveType: "medical",
      reason: "Doctor appointment",
    },
  ]);

  assert.equal(result[0].approvedLeave, null);
  assert.deepEqual(result[1].approvedLeave, {
    id: "leave-1",
    startDate: "2026-12-23",
    endDate: "2026-12-24",
    leaveType: "medical",
    reason: "Doctor appointment",
  });
});
