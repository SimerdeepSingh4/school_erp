import { AppUser, AuditEvent, RoleGrant, StaffIdentity, TeacherAttendance, TeacherAttendanceAudit } from "../models/index.js";
import { nextId, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";

const allowedMarks = new Set(["present", "absent", "half_day", "leave"]);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const todayInSchool = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const cleanDate = (value) => {
  const parsed = typeof value === "string" && datePattern.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new AppError(400, "INVALID_DATE", "Choose a valid attendance date.");
  }
  return value;
};
const cleanText = (value, field, max = 500) => {
  if (value == null || value === "") return "";
  if (typeof value !== "string" || value.trim().length > max) throw new AppError(400, "INVALID_FIELD", `${field} must be ${max} characters or fewer.`);
  return value.trim();
};
const serialize = (row) => ({ ...row, day: new Date(`${row.date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }) });

async function writeAudit({ schoolId, attendanceId, teacherId, action, previousStatus, newStatus, performedBy, role, remarks, session }) {
  const timestamp = new Date();
  const id = await nextId("teacher_attendance_audit", session);
  await TeacherAttendanceAudit.create([{ id, schoolId, attendanceId, teacherId, action, previousStatus: previousStatus ?? null, newStatus, performedBy, performedByRole: role, remarks: remarks ?? "", timestamp }], { session });
  await AuditEvent.create([{ id: await nextId("audit_events", session), schoolId, actorUserId: performedBy, action: `teacher_attendance.${action}`, targetType: "teacher_attendance", targetId: attendanceId, metadata: { teacherId, previousStatus: previousStatus ?? null, newStatus, remarks: remarks ?? "" } }], { session });
}
function readRange(query) {
  const filter = {};
  if (query.date) filter.date = cleanDate(query.date);
  if (query.month) {
    if (typeof query.month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(query.month)) throw new AppError(400, "INVALID_MONTH", "Choose a valid month.");
    filter.date = { $gte: `${query.month}-01`, $lte: `${query.month}-31` };
  } else if (query.from || query.to) {
    if (query.from) filter.date = { ...(filter.date ?? {}), $gte: cleanDate(query.from) };
    if (query.to) filter.date = { ...(filter.date ?? {}), $lte: cleanDate(query.to) };
  }
  if (query.year) {
    if (typeof query.year !== "string" || !/^\d{4}$/.test(query.year)) throw new AppError(400, "INVALID_YEAR", "Choose a valid year.");
    filter.date = { $gte: `${query.year}-01-01`, $lte: `${query.year}-12-31` };
  }
  if (query.status && ["pending", "approved", "rejected"].includes(query.status)) filter.approvalStatus = query.status;
  if (query.attendanceStatus && allowedMarks.has(query.attendanceStatus)) filter.attendanceStatus = query.attendanceStatus;
  return filter;
}
function summary(rows, datePrefix) {
  const matched = datePrefix ? rows.filter((row) => row.date.startsWith(datePrefix)) : rows;
  const count = (key, value) => matched.filter((row) => row[key] === value).length;
  const total = matched.filter((row) => row.approvalStatus === "approved").length;
  const presentUnits = matched.filter((row) => row.approvalStatus === "approved").reduce((sum, row) => sum + (row.attendanceStatus === "present" ? 1 : row.attendanceStatus === "half_day" ? 0.5 : 0), 0);
  return { totalWorkingDays: matched.length, presentDays: count("attendanceStatus", "present"), absentDays: count("attendanceStatus", "absent"), halfDays: count("attendanceStatus", "half_day"), leaveDays: count("attendanceStatus", "leave"), pendingApprovals: count("approvalStatus", "pending"), approvedAttendance: count("approvalStatus", "approved"), rejectedAttendance: count("approvalStatus", "rejected"), attendancePercentage: total ? Math.round((presentUnits / total) * 100) : 0 };
}

export async function getOwnTeacherAttendance(req, res) {
  const filters = readRange(req.query);
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  const staff = await StaffIdentity.findOne({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, isActive: true }).lean();
  const user = await AppUser.findOne({ schoolId: req.actor.schoolId, id: req.actor.appUserId }).select("fullName").lean();

  if (!staff) {
    return res.json({
      profileLinked: false,
      teacher: { id: null, fullName: user?.fullName ?? req.actor.fullName ?? "Staff", employeeCode: null, department: null, joiningDate: null },
      items: [],
      page,
      limit,
      total: 0,
      pages: 0,
      summary: summary([], typeof req.query.month === "string" ? req.query.month : undefined),
    });
  }

  const [rows, total] = await Promise.all([
    TeacherAttendance.find({ schoolId: req.actor.schoolId, teacherId: staff.id, ...filters }).sort({ date: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    TeacherAttendance.countDocuments({ schoolId: req.actor.schoolId, teacherId: staff.id, ...filters }),
  ]);
  const all = await TeacherAttendance.find({ schoolId: req.actor.schoolId, teacherId: staff.id }).select("date attendanceStatus approvalStatus").lean();
  return res.json({
    profileLinked: true,
    teacher: { id: staff.id, fullName: user?.fullName ?? req.actor.fullName ?? "Staff", employeeCode: staff.employeeCode, department: staff.department, joiningDate: staff.joiningDate },
    items: rows.map(serialize),
    page,
    limit,
    total,
    pages: Math.ceil(total / limit),
    summary: summary(all, typeof req.query.month === "string" ? req.query.month : undefined),
  });
}

export async function submitOwnTeacherAttendance(req, res) {
  const { schoolId, appUserId, roles } = req.actor;
  const staff = await StaffIdentity.findOne({ schoolId, appUserId, isActive: true }).lean();
  if (!staff) {
    throw new AppError(404, "STAFF_PROFILE_NOT_LINKED", "Your account is not linked to an active staff profile.");
  }

  const date = cleanDate(req.body?.date || todayInSchool());
  if (date > todayInSchool()) {
    throw new AppError(400, "FUTURE_DATE_NOT_ALLOWED", "You cannot mark attendance for a future date.");
  }

  const attendanceStatus = String(req.body?.attendanceStatus || "").trim();
  if (!allowedMarks.has(attendanceStatus)) {
    throw new AppError(400, "INVALID_ATTENDANCE_STATUS", "Choose present, absent, half day, or leave.");
  }

  const remarks = cleanText(req.body?.teacherRemarks ?? req.body?.remarks ?? "", "Remarks");
  const actorRole = roles.includes("teacher") ? "teacher" : roles[0] || "staff";
  const now = new Date();
  let createdNew = false;

  const item = await withMongoTransaction(async (session) => {
    const existing = await TeacherAttendance.findOne({ schoolId, teacherId: staff.id, date }).session(session).lean();
    if (existing) {
      if (existing.approvalStatus === "approved") {
        throw new AppError(409, "ATTENDANCE_ALREADY_APPROVED", `Attendance for ${date} is already approved and cannot be changed.`);
      }
      const updated = await TeacherAttendance.findOneAndUpdate(
        { _id: existing._id, revision: existing.revision },
        {
          $set: {
            attendanceStatus,
            approvalStatus: "pending",
            teacherRemarks: remarks,
            submittedAt: now,
            rejectedBy: null,
            rejectedAt: null,
            updatedAt: now,
          },
          $inc: { revision: 1 },
        },
        { session, returnDocument: "after" },
      ).lean();
      if (!updated) {
        throw new AppError(409, "ATTENDANCE_CONFLICT", "Attendance changed while submitting. Reload and try again.");
      }
      await writeAudit({
        schoolId,
        attendanceId: existing.id,
        teacherId: staff.id,
        action: existing.approvalStatus === "rejected" ? "resubmitted" : "updated",
        previousStatus: existing.attendanceStatus,
        newStatus: attendanceStatus,
        performedBy: appUserId,
        role: actorRole,
        remarks,
        session,
      });
      return updated;
    }

    createdNew = true;
    const id = await nextId("teacher_attendance", session);
    const [created] = await TeacherAttendance.create([{
      id,
      schoolId,
      teacherId: staff.id,
      date,
      attendanceStatus,
      approvalStatus: "pending",
      teacherRemarks: remarks,
      principalRemarks: "",
      submittedAt: now,
      createdAt: now,
      updatedAt: now,
    }], { session });
    await writeAudit({
      schoolId,
      attendanceId: id,
      teacherId: staff.id,
      action: "submitted",
      newStatus: attendanceStatus,
      performedBy: appUserId,
      role: actorRole,
      remarks,
      session,
    });
    return created.toObject();
  });

  return res.status(createdNew ? 201 : 200).json({ item: serialize(item) });
}

async function resolveMarkerDepartmentScope(actor) {
  const roles = actor.roles ?? [];
  const permissions = actor.permissions ?? [];
  const isSchoolWide =
    roles.some((r) => ["admin", "principal", "hr"].includes(r)) ||
    permissions.some((p) => ["school.admin.manage", "principal.overview", "staff.manage"].includes(p));
  if (isSchoolWide) return { isSchoolWide: true, isTransportOnly: false, department: null };
  if (roles.includes("transport_manager")) {
    return { isSchoolWide: false, isTransportOnly: true, department: "transport" };
  }
  const ownProfile = await StaffIdentity.findOne({ schoolId: actor.schoolId, appUserId: actor.appUserId, isActive: true }).select("department").lean();
  return {
    isSchoolWide: false,
    isTransportOnly: false,
    department: ownProfile?.department ? String(ownProfile.department).trim().toLowerCase() : null,
  };
}

function isStaffInMarkerScope(scope, staff, staffRoles = []) {
  if (scope.isSchoolWide) return true;
  if (scope.isTransportOnly) {
    return /transport/i.test(staff?.department || "") || staffRoles.some((r) => ["driver", "conductor", "transport_manager"].includes(r));
  }
  if (scope.department) {
    return String(staff?.department || "").trim().toLowerCase() === scope.department;
  }
  return true;
}

export async function markStaffAttendance(req, res) {
  const { schoolId, appUserId, roles } = req.actor;
  const date = cleanDate(req.body?.date || todayInSchool());
  const entries = Array.isArray(req.body?.entries)
    ? req.body.entries
    : [{
        teacherId: req.body?.teacherId || req.body?.staffIdentityId,
        attendanceStatus: req.body?.attendanceStatus,
        remarks: req.body?.remarks ?? req.body?.teacherRemarks ?? "",
      }];

  if (!entries.length) {
    throw new AppError(400, "VALIDATION_ERROR", "Select at least one staff member to mark attendance.");
  }

  const staffIds = [...new Set(entries.map((e) => String(e?.teacherId || "").trim()).filter(Boolean))];
  if (!staffIds.length) {
    throw new AppError(400, "VALIDATION_ERROR", "Valid staff member ID is required.");
  }

  const staffRows = await StaffIdentity.find({ schoolId, id: { $in: staffIds }, isActive: true }).lean();
  const staffMap = new Map(staffRows.map((s) => [s.id, s]));
  const markerScope = await resolveMarkerDepartmentScope(req.actor);
  const targetUserIds = [...new Set(staffRows.map((s) => s.appUserId).filter(Boolean))];
  const targetGrants = !markerScope.isSchoolWide && targetUserIds.length
    ? await RoleGrant.find({ schoolId, appUserId: { $in: targetUserIds } }).select("appUserId role").lean()
    : [];
  const targetRolesByUser = new Map();
  for (const g of targetGrants) {
    const list = targetRolesByUser.get(g.appUserId) ?? [];
    list.push(g.role);
    targetRolesByUser.set(g.appUserId, list);
  }
  const isAdmin = roles.includes("admin");
  const actorRole = roles.includes("principal") ? "principal" : roles.includes("admin") ? "admin" : roles.includes("hr") ? "hr" : "staff_attendance_marker";
  const now = new Date();
  const saved = [];

  await withMongoTransaction(async (session) => {
    for (const entry of entries) {
      const staffId = String(entry?.teacherId || "").trim();
      const staff = staffMap.get(staffId);
      if (!staff) {
        throw new AppError(404, "STAFF_NOT_FOUND", `Active staff profile not found for ID ${staffId}.`);
      }
      if (!isAdmin && staff.appUserId === appUserId) {
        if (entries.length > 1) continue;
        throw new AppError(403, "SELF_MARKING_FORBIDDEN", "You cannot mark your own attendance.");
      }
      if (!isStaffInMarkerScope(markerScope, staff, targetRolesByUser.get(staff.appUserId) ?? [])) {
        throw new AppError(403, "DEPARTMENT_SCOPE_DENIED", "You can only mark attendance for staff in your department.");
      }
      const attendanceStatus = String(entry?.attendanceStatus || "").trim();
      if (!allowedMarks.has(attendanceStatus)) {
        throw new AppError(400, "INVALID_ATTENDANCE_STATUS", "Choose present, absent, half day, or leave.");
      }
      const remarks = cleanText(entry?.remarks ?? "", "Remarks");
      const existing = await TeacherAttendance.findOne({ schoolId, teacherId: staff.id, date }).session(session).lean();

      if (existing) {
        if (existing.approvalStatus === "approved" && !isAdmin) {
          if (entries.length > 1) continue;
          throw new AppError(409, "ATTENDANCE_ALREADY_APPROVED", `Attendance for ${date} is already approved and fixed.`);
        }
        const isPastDate = date < todayInSchool();
        const isStatusChanged = existing.attendanceStatus !== attendanceStatus;
        if ((isPastDate || isStatusChanged) && !remarks) {
          throw new AppError(
            400,
            "REASON_REQUIRED",
            `Provide a reason when ${isStatusChanged ? "changing" : "editing a past-date"} attendance record for ${date}.`,
          );
        }
        const updated = await TeacherAttendance.findOneAndUpdate(
          { _id: existing._id },
          {
            $set: {
              attendanceStatus,
              approvalStatus: "approved",
              teacherRemarks: existing.teacherRemarks || "",
              principalRemarks: remarks ? `Marked by ${actorRole}: ${remarks}` : `Marked by ${actorRole}`,
              approvedBy: appUserId,
              approvedAt: now,
              rejectedBy: null,
              rejectedAt: null,
              updatedAt: now,
            },
            $inc: { revision: 1 },
          },
          { session, returnDocument: "after" },
        ).lean();
        await writeAudit({
          schoolId,
          attendanceId: existing.id,
          teacherId: staff.id,
          action: "marked_by_staff",
          previousStatus: existing.attendanceStatus,
          newStatus: attendanceStatus,
          performedBy: appUserId,
          role: actorRole,
          remarks,
          session,
        });
        saved.push(serialize(updated));
      } else {
        const id = await nextId("teacher_attendance", session);
        const [created] = await TeacherAttendance.create([{
          id,
          schoolId,
          teacherId: staff.id,
          date,
          attendanceStatus,
          approvalStatus: "approved",
          teacherRemarks: "",
          principalRemarks: remarks ? `Marked by ${actorRole}: ${remarks}` : `Marked by ${actorRole}`,
          submittedAt: now,
          approvedBy: appUserId,
          approvedAt: now,
          createdAt: now,
          updatedAt: now,
        }], { session });
        await writeAudit({
          schoolId,
          attendanceId: id,
          teacherId: staff.id,
          action: "marked_by_staff",
          newStatus: attendanceStatus,
          performedBy: appUserId,
          role: actorRole,
          remarks,
          session,
        });
        saved.push(serialize(created.toObject()));
      }
    }
  });

  return res.status(200).json({ items: saved, count: saved.length });
}

async function principalRows(req) {
  const filters = readRange(req.query);
  if (req.query.teacherId) filters.teacherId = String(req.query.teacherId);
  const [rows, staffRows, userRows] = await Promise.all([
    TeacherAttendance.find({ schoolId: req.actor.schoolId, ...filters }).sort({ date: -1, submittedAt: -1 }).limit(500).lean(),
    StaffIdentity.find({ schoolId: req.actor.schoolId }).lean(),
    AppUser.find({ schoolId: req.actor.schoolId }).select("id fullName email").lean(),
  ]);
  const staffById = new Map(staffRows.map((staff) => [staff.id, staff]));
  const userById = new Map(userRows.map((user) => [user.id, user]));
  return rows.map((row) => ({ ...serialize(row), teacher: userById.get(staffById.get(row.teacherId)?.appUserId)?.fullName ?? "Teacher", email: userById.get(staffById.get(row.teacherId)?.appUserId)?.email ?? "", employeeCode: staffById.get(row.teacherId)?.employeeCode ?? "", department: staffById.get(row.teacherId)?.department ?? "" }));
}

export async function listPrincipalTeacherAttendance(req, res) {
  let items = await principalRows(req);
  const allForSummary = await principalRows({ ...req, query: { ...req.query, status: "", attendanceStatus: "", teacherId: "" } });
  if (req.query.search) {
    const term = String(req.query.search).trim().toLowerCase();
    items = items.filter((row) => `${row.teacher} ${row.employeeCode} ${row.department}`.toLowerCase().includes(term));
  }
  if (req.query.department) items = items.filter((row) => row.department.toLowerCase() === String(req.query.department).toLowerCase());
  const stats = summary(allForSummary, typeof req.query.month === "string" ? req.query.month : undefined);
  const allStaff = await StaffIdentity.find({ schoolId: req.actor.schoolId, isActive: true }).lean();
  const staffUserIds = [...new Set(allStaff.map((s) => s.appUserId).filter(Boolean))];
  const [users, roleGrants] = await Promise.all([
    staffUserIds.length ? AppUser.find({ schoolId: req.actor.schoolId, isActive: true, id: { $in: staffUserIds } }).select("id fullName email").lean() : [],
    staffUserIds.length ? RoleGrant.find({ schoolId: req.actor.schoolId, appUserId: { $in: staffUserIds } }).select("appUserId role").lean() : [],
  ]);
  const userById = new Map(users.map((user) => [user.id, user]));
  const rolesByUser = new Map();
  for (const grant of roleGrants) {
    const list = rolesByUser.get(grant.appUserId) ?? [];
    list.push(grant.role);
    rolesByUser.set(grant.appUserId, list);
  }
  const markerScope = await resolveMarkerDepartmentScope(req.actor);
  const teachers = allStaff.flatMap((staff) => {
    const user = userById.get(staff.appUserId);
    if (!user) return [];
    const userRoles = rolesByUser.get(staff.appUserId) ?? [];
    if (userRoles.length > 0 && userRoles.every((r) => r === "student" || r === "parent")) return [];
    if (!isStaffInMarkerScope(markerScope, staff, userRoles)) return [];
    return [{ id: staff.id, fullName: user.fullName, email: user.email, employeeCode: staff.employeeCode, department: staff.department ?? "", joiningDate: staff.joiningDate ?? null, roles: userRoles, isCurrentUser: staff.appUserId === req.actor.appUserId }];
  }).sort((a, b) => a.fullName.localeCompare(b.fullName));
  if (!markerScope.isSchoolWide) {
    const allowedStaffIds = new Set(teachers.map((t) => t.id));
    items = items.filter((row) => allowedStaffIds.has(row.teacherId));
  }
  const staffCount = teachers.length;
  const todayRows = await TeacherAttendance.find({ schoolId: req.actor.schoolId, date: todayInSchool() }).select("attendanceStatus approvalStatus").lean();
  const byDate = new Map();
  for (const row of allForSummary) {
    const counts = byDate.get(row.date) ?? { date: row.date, present: 0, absent: 0, pending: 0, rejected: 0, halfDay: 0, leave: 0, leaveDetails: [] };
    if (row.approvalStatus === "pending") counts.pending += 1;
    if (row.approvalStatus === "rejected") counts.rejected += 1;
    if (row.approvalStatus === "approved" && row.attendanceStatus === "present") counts.present += 1;
    if (row.approvalStatus === "approved" && row.attendanceStatus === "absent") counts.absent += 1;
    if (row.approvalStatus === "approved" && row.attendanceStatus === "half_day") counts.halfDay += 1;
    if (row.attendanceStatus === "leave") counts.leave += 1;
    if (row.attendanceStatus === "leave") counts.leaveDetails.push({ teacher: row.teacher, employeeCode: row.employeeCode, reason: row.teacherRemarks || "No reason provided", approvalStatus: row.approvalStatus, principalRemarks: row.principalRemarks || "" });
    byDate.set(row.date, counts);
  }
  const dailySummary = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
  return res.json({ items, teachers, dailySummary, summary: { ...stats, totalTeachers: staffCount, presentDays: todayRows.filter((row) => row.attendanceStatus === "present" && row.approvalStatus === "approved").length, absentDays: todayRows.filter((row) => row.attendanceStatus === "absent" && row.approvalStatus === "approved").length, halfDays: todayRows.filter((row) => row.attendanceStatus === "half_day" && row.approvalStatus === "approved").length, leaveDays: todayRows.filter((row) => row.attendanceStatus === "leave" && row.approvalStatus === "approved").length } });
}
async function resolveRecord(req) {
  const record = await TeacherAttendance.findOne({ schoolId: req.actor.schoolId, id: String(req.params.id) }).lean();
  if (!record) throw new AppError(404, "ATTENDANCE_NOT_FOUND", "Attendance record not found.");
  return record;
}
export async function decideTeacherAttendance(req, res) {
  const decision = req.params.decision;
  if (!["approve", "reject"].includes(decision)) throw new AppError(400, "INVALID_DECISION", "Choose approve or reject.");
  const remarks = cleanText(req.body?.remarks, "Principal remarks");
  if (decision === "reject" && !remarks) throw new AppError(400, "REJECTION_REMARKS_REQUIRED", "A rejection reason is required.");
  const result = await withMongoTransaction(async (session) => {
    const current = await TeacherAttendance.findOne({ schoolId: req.actor.schoolId, id: String(req.params.id) }).session(session).lean();
    if (!current) throw new AppError(404, "ATTENDANCE_NOT_FOUND", "Attendance record not found.");
    const ownStaffRecord = await StaffIdentity.findOne({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId }).session(session).select("id").lean();
    if (ownStaffRecord?.id === current.teacherId) throw new AppError(403, "SELF_APPROVAL_FORBIDDEN", "You cannot approve or reject your own attendance.");
    if (current.approvalStatus !== "pending") throw new AppError(409, "ATTENDANCE_ALREADY_REVIEWED", "Only pending attendance can be reviewed.");
    const now = new Date();
    const update = decision === "approve"
      ? { approvalStatus: "approved", approvedBy: req.actor.appUserId, approvedAt: now, principalRemarks: remarks }
      : { approvalStatus: "rejected", rejectedBy: req.actor.appUserId, rejectedAt: now, principalRemarks: remarks };
    const item = await TeacherAttendance.findOneAndUpdate({ _id: current._id, revision: current.revision, approvalStatus: "pending" }, { $set: { ...update, updatedAt: now }, $inc: { revision: 1 } }, { session, returnDocument: "after" }).lean();
    if (!item) throw new AppError(409, "ATTENDANCE_CONFLICT", "Attendance changed while reviewing. Reload and try again.");
    await writeAudit({ schoolId: req.actor.schoolId, attendanceId: current.id, teacherId: current.teacherId, action: decision === "approve" ? "approved" : "rejected", previousStatus: current.attendanceStatus, newStatus: current.attendanceStatus, performedBy: req.actor.appUserId, role: "principal", remarks, session });
    return item;
  });
  return res.json({ item: serialize(result) });
}

export async function bulkApproveTeacherAttendance(req, res) {
  const ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.map(String))] : [];
  if (!ids.length || ids.length > 100) throw new AppError(400, "INVALID_ATTENDANCE_IDS", "Select between 1 and 100 pending records.");
  const items = await withMongoTransaction(async (session) => {
    const rows = await TeacherAttendance.find({ schoolId: req.actor.schoolId, id: { $in: ids }, approvalStatus: "pending" }).session(session).lean();
    if (rows.length !== ids.length) throw new AppError(409, "ATTENDANCE_REVIEW_CONFLICT", "Some selected records are no longer pending. Refresh the list.");
    const ownStaffRecord = await StaffIdentity.findOne({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId }).session(session).select("id").lean();
    if (ownStaffRecord && rows.some((row) => row.teacherId === ownStaffRecord.id)) throw new AppError(403, "SELF_APPROVAL_FORBIDDEN", "You cannot approve your own attendance.");
    const now = new Date();
    const changed = [];
    for (const row of rows) {
      const item = await TeacherAttendance.findOneAndUpdate({ _id: row._id, revision: row.revision, approvalStatus: "pending" }, { $set: { approvalStatus: "approved", approvedBy: req.actor.appUserId, approvedAt: now, updatedAt: now }, $inc: { revision: 1 } }, { session, returnDocument: "after" }).lean();
      if (!item) throw new AppError(409, "ATTENDANCE_REVIEW_CONFLICT", "Attendance changed during bulk approval. Refresh the list.");
      await writeAudit({ schoolId: req.actor.schoolId, attendanceId: row.id, teacherId: row.teacherId, action: "approved", previousStatus: row.attendanceStatus, newStatus: row.attendanceStatus, performedBy: req.actor.appUserId, role: "principal", remarks: "Bulk approved", session });
      changed.push(serialize(item));
    }
    return changed;
  });
  return res.json({ items });
}

export async function getTeacherAttendanceAudit(req, res) {
  const row = await resolveRecord(req);
  const audit = await TeacherAttendanceAudit.find({ schoolId: req.actor.schoolId, attendanceId: row.id }).sort({ timestamp: 1 }).lean();
  return res.json({ item: serialize(row), audit });
}
