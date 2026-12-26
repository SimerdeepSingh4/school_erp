import { nextId } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AcademicSession,
  AttendanceMark,
  AuditEvent,
  GuardianLink,
  LeaveRequest,
  ParentMessage,
  PTMMeeting,
  SchoolClass,
  Section,
  StaffIdentity,
  Student,
  StudentEnrolment,
  StudentPlacement,
  StudentRemark,
  TeacherAssignment,
} from "../models/index.js";
import {
  MESSAGE_CATEGORIES,
  PTM_STATUSES,
  REMARK_CATEGORIES,
} from "../models/ClassTeacherPortal.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function todayIsoIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function assertDate(value, field) {
  const str = String(value ?? "").trim();
  if (!DATE_RE.test(str)) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} must be in YYYY-MM-DD format.`);
  }
  return str;
}

function assertTime(value, field) {
  const str = String(value ?? "").trim();
  if (!TIME_RE.test(str)) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} must be in HH:MM format.`);
  }
  return str;
}

async function getClassTeacherScope(actor, requestedSessionId = "", requestedSectionId = "") {
  const schoolId = actor.schoolId;
  const staff = await StaffIdentity.findOne({
    schoolId,
    appUserId: actor.appUserId,
    isActive: true,
  }).lean();

  if (!staff) {
    throw new AppError(403, "CLASS_TEACHER_REQUIRED", "An active staff profile is required.");
  }

  const today = todayIsoIST();
  const assignments = await TeacherAssignment.find({
    schoolId,
    staffIdentityId: staff.id,
    isActive: true,
    subjectId: null,
  }).lean();

  const active = assignments.filter((a) => {
    if (!a.academicSessionId || !a.classId || !a.sectionId) return false;
    if (requestedSessionId && a.academicSessionId !== requestedSessionId) return false;
    if (!requestedSessionId) {
      if (a.startsOn && a.startsOn > today) return false;
      if (a.endsOn && a.endsOn < today) return false;
    }
    return true;
  });

  if (!active.length) {
    throw new AppError(
      403,
      "CLASS_TEACHER_REQUIRED",
      "Only an assigned Class Teacher can access this feature.",
    );
  }

  if (requestedSectionId) {
    const filtered = active.filter((a) => a.sectionId === requestedSectionId);
    if (!filtered.length) {
      throw new AppError(403, "FORBIDDEN", "You are not the assigned Class Teacher for this section.");
    }
    return { staff, assignments: filtered, allAssignments: active };
  }

  return { staff, assignments: active, allAssignments: active };
}

async function verifyStudentInScope(schoolId, assignments, studentId) {
  const scopePairs = assignments.map((a) => ({
    sessionId: a.academicSessionId,
    classId: a.classId,
    sectionId: a.sectionId,
  }));

  const enrolment = await StudentEnrolment.findOne({
    schoolId,
    studentId,
    status: "active",
    $or: scopePairs.map((p) => ({
      academicSessionId: p.sessionId,
      classId: p.classId,
      sectionId: p.sectionId,
    })),
  }).lean();

  if (!enrolment) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Student is not actively enrolled in your assigned class and section.",
    );
  }

  const placement = await StudentPlacement.findOne({
    schoolId,
    enrolmentId: enrolment.id,
    endsBefore: null,
  }).lean();

  const student = await Student.findOne({ schoolId, id: studentId }).lean();
  if (!student) {
    throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");
  }

  return { student, enrolment, placement };
}

async function getScopeLookups(schoolId, assignments) {
  const sessionIds = [...new Set(assignments.map((a) => a.academicSessionId))];
  const classIds = [...new Set(assignments.map((a) => a.classId))];
  const sectionIds = [...new Set(assignments.map((a) => a.sectionId))];

  const [sessions, classes, sections] = await Promise.all([
    AcademicSession.find({ schoolId, id: { $in: sessionIds } }).lean(),
    SchoolClass.find({ schoolId, id: { $in: classIds } }).lean(),
    Section.find({ schoolId, id: { $in: sectionIds } }).lean(),
  ]);

  return {
    sessionById: new Map(sessions.map((s) => [s.id, s])),
    classById: new Map(classes.map((c) => [c.id, c])),
    sectionById: new Map(sections.map((s) => [s.id, s])),
  };
}

export async function listClassTeacherStudents(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = typeof req.query?.academicSessionId === "string" ? req.query.academicSessionId.trim() : "";
  const sectionId = typeof req.query?.sectionId === "string" ? req.query.sectionId.trim() : "";
  const q = typeof req.query?.q === "string" ? req.query.q.trim().toLowerCase() : "";

  const { assignments, allAssignments } = await getClassTeacherScope(req.actor, sessionId, sectionId);
  const lookups = await getScopeLookups(schoolId, allAssignments);

  const placements = await StudentPlacement.find({
    schoolId,
    endsBefore: null,
    $or: assignments.map((a) => ({
      sessionId: a.academicSessionId,
      classId: a.classId,
      sectionId: a.sectionId,
    })),
  }).lean();

  const enrolmentIds = [...new Set(placements.map((p) => p.enrolmentId))];
  const enrolments = enrolmentIds.length
    ? await StudentEnrolment.find({ schoolId, id: { $in: enrolmentIds }, status: "active" }).lean()
    : [];
  const enrolmentById = new Map(enrolments.map((e) => [e.id, e]));

  const studentIds = [...new Set(enrolments.map((e) => e.studentId))];
  const [students, marks, pendingLeaves] = await Promise.all([
    studentIds.length ? Student.find({ schoolId, id: { $in: studentIds } }).lean() : [],
    studentIds.length
      ? AttendanceMark.find({
          schoolId,
          studentId: { $in: studentIds },
          sessionId: { $in: [...new Set(assignments.map((a) => a.academicSessionId))] },
        }).lean()
      : [],
    studentIds.length
      ? LeaveRequest.find({
          schoolId,
          applicantType: { $ne: "teacher" },
          studentId: { $in: studentIds },
          status: "pending",
        }).lean()
      : [],
  ]);

  const studentById = new Map(students.map((s) => [s.id, s]));
  const pendingLeavesByStudent = new Map();
  for (const lv of pendingLeaves) {
    pendingLeavesByStudent.set(lv.studentId, (pendingLeavesByStudent.get(lv.studentId) ?? 0) + 1);
  }
  const marksByStudent = new Map();
  for (const m of marks) {
    if (!marksByStudent.has(m.studentId)) marksByStudent.set(m.studentId, []);
    marksByStudent.get(m.studentId).push(m);
  }

  const ordered = placements
    .map((p) => {
      const enr = enrolmentById.get(p.enrolmentId);
      const stu = enr ? studentById.get(enr.studentId) : null;
      if (!enr || !stu) return null;
      return { placement: p, enrolment: enr, student: stu };
    })
    .filter(Boolean)
    .sort(
      (a, b) =>
        a.student.fullName.localeCompare(b.student.fullName) ||
        a.student.admissionNumber.localeCompare(b.student.admissionNumber),
    );

  const rollBySection = new Map();
  let rows = ordered.map(({ placement, enrolment, student }) => {
    const nextRoll = (rollBySection.get(placement.sectionId) ?? 0) + 1;
    rollBySection.set(placement.sectionId, nextRoll);
    const stuMarks = marksByStudent.get(student.id) ?? [];
    const totalDays = stuMarks.length;
    const presentDays = stuMarks.filter((m) => m.mark === "present" || m.mark === "late").length;
    const attendancePercentage = totalDays ? Math.round((presentDays / totalDays) * 100) : null;

    return {
      studentId: student.id,
      enrolmentId: enrolment.id,
      placementId: placement.id,
      sessionId: placement.sessionId,
      classId: placement.classId,
      sectionId: placement.sectionId,
      className: lookups.classById.get(placement.classId)?.name ?? "",
      sectionName: lookups.sectionById.get(placement.sectionId)?.name ?? "",
      fullName: student.fullName,
      admissionNumber: student.admissionNumber,
      rollNumber: placement.rollNumber ?? String(nextRoll),
      photoUrl: student.photoUrl ?? null,
      guardianName: student.guardianName || student.fatherName || student.motherName || "",
      guardianPhone: student.guardianPhone || student.fatherPhone || student.motherPhone || "",
      guardianEmail: student.guardianEmail || "",
      attendancePercentage,
      totalMarkedDays: totalDays,
      pendingLeaveCount: pendingLeavesByStudent.get(student.id) ?? 0,
    };
  });

  if (q) {
    rows = rows.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.admissionNumber.toLowerCase().includes(q) ||
        String(r.rollNumber).toLowerCase().includes(q),
    );
  }

  const assignedSections = allAssignments.map((a) => ({
    sessionId: a.academicSessionId,
    sessionName: lookups.sessionById.get(a.academicSessionId)?.name ?? "",
    classId: a.classId,
    className: lookups.classById.get(a.classId)?.name ?? "",
    sectionId: a.sectionId,
    sectionName: lookups.sectionById.get(a.sectionId)?.name ?? "",
  }));

  return res.set("Cache-Control", "no-store").json({
    students: rows,
    assignedSections,
  });
}

export async function getStudentQuickView(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = String(req.params.studentId ?? "").trim();
  const { assignments } = await getClassTeacherScope(req.actor);
  const { student, enrolment, placement } = await verifyStudentInScope(schoolId, assignments, studentId);
  const lookups = await getScopeLookups(schoolId, assignments);

  const [guardianLinks, marks, remarks] = await Promise.all([
    GuardianLink.find({ schoolId, studentId, revokedAt: null }).lean(),
    AttendanceMark.find({
      schoolId,
      studentId,
      sessionId: enrolment.academicSessionId,
    })
      .sort({ schoolDate: -1 })
      .lean(),
    StudentRemark.find({ schoolId, studentId }).sort({ remarkDate: -1, createdAt: -1 }).lean(),
  ]);

  const totalWorkingDays = marks.length;
  const presentDays = marks.filter((m) => m.mark === "present").length;
  const absentDays = marks.filter((m) => m.mark === "absent").length;
  const lateDays = marks.filter((m) => m.mark === "late").length;
  const excusedDays = marks.filter((m) => m.mark === "excused").length;
  const attendedDays = presentDays + lateDays;
  const percentage = totalWorkingDays ? Math.round((attendedDays / totalWorkingDays) * 100) : null;

  const monthlyMap = new Map();
  for (const m of marks) {
    const month = String(m.schoolDate ?? "").slice(0, 7);
    if (!month) continue;
    if (!monthlyMap.has(month)) {
      monthlyMap.set(month, { month, total: 0, present: 0, absent: 0, late: 0 });
    }
    const bucket = monthlyMap.get(month);
    bucket.total += 1;
    if (m.mark === "present") bucket.present += 1;
    else if (m.mark === "absent") bucket.absent += 1;
    else if (m.mark === "late") bucket.late += 1;
  }

  const monthlyTrend = [...monthlyMap.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({
      ...m,
      percentage: m.total ? Math.round(((m.present + m.late) / m.total) * 100) : 0,
    }));

  const medicalFields = {};
  if (student.bloodGroup) medicalFields.bloodGroup = student.bloodGroup;
  if (student.medicalConditions) medicalFields.medicalConditions = student.medicalConditions;
  if (student.allergies) medicalFields.allergies = student.allergies;
  if (student.notes) medicalFields.medicalNotes = student.notes;
  if (student.emergencyContactName) medicalFields.emergencyContactName = student.emergencyContactName;
  if (student.emergencyContactPhone) medicalFields.emergencyContactPhone = student.emergencyContactPhone;
  if (student.emergencyInstructions) medicalFields.emergencyInstructions = student.emergencyInstructions;

  return res.set("Cache-Control", "no-store").json({
    basic: {
      studentId: student.id,
      fullName: student.fullName,
      photoUrl: student.photoUrl ?? null,
      admissionNumber: student.admissionNumber,
      classId: enrolment.classId,
      className: lookups.classById.get(enrolment.classId)?.name ?? "",
      sectionId: enrolment.sectionId,
      sectionName: lookups.sectionById.get(enrolment.sectionId)?.name ?? "",
      sessionId: enrolment.academicSessionId,
      sessionName: lookups.sessionById.get(enrolment.academicSessionId)?.name ?? "",
      rollNumber: placement?.rollNumber ?? null,
      dateOfBirth: student.dateOfBirth,
      gender: student.gender,
    },
    guardian: {
      fatherName: student.fatherName || null,
      fatherPhone: student.fatherPhone || null,
      motherName: student.motherName || null,
      motherPhone: student.motherPhone || null,
      primaryGuardianName: student.guardianName || null,
      primaryContactNumber: student.guardianPhone || null,
      alternateContactNumber: student.mobile || student.fatherPhone || student.motherPhone || null,
      parentEmail: student.guardianEmail || student.email || null,
      relationship: student.guardianRelationship || null,
      links: guardianLinks.map((l) => ({
        id: l.id,
        email: l.email,
        relationship: l.relationship,
        activated: Boolean(l.activatedAt),
      })),
    },
    medical: medicalFields,
    attendance: {
      totalWorkingDays,
      presentDays,
      absentDays,
      lateDays,
      excusedDays,
      percentage,
      monthlyTrend,
      recentHistory: marks.slice(0, 15).map((m) => ({
        id: m.id,
        date: m.schoolDate,
        mark: m.mark,
        note: m.note || "",
      })),
    },
    remarks,
  });
}

export async function listStudentRemarks(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = String(req.params.studentId ?? "").trim();
  const { assignments } = await getClassTeacherScope(req.actor);
  await verifyStudentInScope(schoolId, assignments, studentId);

  const remarks = await StudentRemark.find({ schoolId, studentId })
    .sort({ remarkDate: -1, createdAt: -1 })
    .lean();

  return res.set("Cache-Control", "no-store").json({ remarks });
}

export async function createStudentRemark(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = String(req.params.studentId ?? "").trim();
  const { assignments } = await getClassTeacherScope(req.actor);
  const { enrolment } = await verifyStudentInScope(schoolId, assignments, studentId);

  const category = String(req.body?.category ?? "").trim();
  if (!REMARK_CATEGORIES.includes(category)) {
    throw new AppError(400, "VALIDATION_ERROR", "Select a valid remark category.");
  }

  const title = String(req.body?.title ?? "").trim();
  const description = String(req.body?.description ?? "").trim();
  if (!title || title.length > 200) {
    throw new AppError(400, "VALIDATION_ERROR", "Title must be 1 to 200 characters.");
  }
  if (!description || description.length > 2000) {
    throw new AppError(400, "VALIDATION_ERROR", "Detailed observation must be 1 to 2000 characters.");
  }

  const remarkDate = req.body?.remarkDate ? assertDate(req.body.remarkDate, "remarkDate") : todayIsoIST();
  const priority = req.body?.priority === "important" ? "important" : "normal";
  const visibility = req.body?.visibility === "parent" ? "parent" : "internal";
  const followUpRequired = Boolean(req.body?.followUpRequired);
  const followUpDate = followUpRequired
    ? assertDate(req.body?.followUpDate, "followUpDate")
    : null;
  const followUpStatus = followUpRequired ? "pending" : "none";

  const id = await nextId("student_remarks");
  const now = new Date();

  const [created] = await StudentRemark.create([
    {
      id,
      schoolId,
      studentId,
      classId: enrolment.classId,
      sectionId: enrolment.sectionId,
      sessionId: enrolment.academicSessionId,
      category,
      title,
      description,
      remarkDate,
      priority,
      visibility,
      followUpRequired,
      followUpDate,
      followUpStatus,
      createdBy: req.actor.appUserId,
      createdByName: req.actor.fullName || "Class Teacher",
      updatedBy: req.actor.appUserId,
      updatedByName: req.actor.fullName || "Class Teacher",
      createdAt: now,
      updatedAt: now,
    },
  ]);

  return res.status(201).json({ remark: created.toObject() });
}

export async function updateStudentRemark(req, res) {
  const schoolId = req.actor.schoolId;
  const remarkId = String(req.params.remarkId ?? "").trim();
  const { assignments } = await getClassTeacherScope(req.actor);

  const existing = await StudentRemark.findOne({ schoolId, id: remarkId }).lean();
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Remark not found.");
  }

  await verifyStudentInScope(schoolId, assignments, existing.studentId);

  if (existing.createdBy !== req.actor.appUserId) {
    throw new AppError(403, "FORBIDDEN", "You can only edit remarks you created.");
  }

  const updates = {
    updatedBy: req.actor.appUserId,
    updatedByName: req.actor.fullName || "Class Teacher",
    updatedAt: new Date(),
  };

  if (req.body?.category !== undefined) {
    const category = String(req.body.category).trim();
    if (!REMARK_CATEGORIES.includes(category)) {
      throw new AppError(400, "VALIDATION_ERROR", "Select a valid remark category.");
    }
    updates.category = category;
  }
  if (req.body?.title !== undefined) {
    const title = String(req.body.title).trim();
    if (!title || title.length > 200) {
      throw new AppError(400, "VALIDATION_ERROR", "Title must be 1 to 200 characters.");
    }
    updates.title = title;
  }
  if (req.body?.description !== undefined) {
    const description = String(req.body.description).trim();
    if (!description || description.length > 2000) {
      throw new AppError(400, "VALIDATION_ERROR", "Detailed observation must be 1 to 2000 characters.");
    }
    updates.description = description;
  }
  if (req.body?.remarkDate !== undefined) {
    updates.remarkDate = assertDate(req.body.remarkDate, "remarkDate");
  }
  if (req.body?.priority !== undefined) {
    updates.priority = req.body.priority === "important" ? "important" : "normal";
  }
  if (req.body?.visibility !== undefined) {
    updates.visibility = req.body.visibility === "parent" ? "parent" : "internal";
  }
  if (req.body?.followUpRequired !== undefined) {
    updates.followUpRequired = Boolean(req.body.followUpRequired);
    if (!updates.followUpRequired) {
      updates.followUpDate = null;
      updates.followUpStatus = "none";
    } else if (req.body?.followUpDate) {
      updates.followUpDate = assertDate(req.body.followUpDate, "followUpDate");
      if (!req.body?.followUpStatus) updates.followUpStatus = "pending";
    }
  }
  if (req.body?.followUpStatus !== undefined && ["none", "pending", "completed"].includes(req.body.followUpStatus)) {
    updates.followUpStatus = req.body.followUpStatus;
  }

  const updated = await StudentRemark.findOneAndUpdate(
    { schoolId, id: remarkId },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();

  return res.json({ remark: updated });
}

export async function listClassTeacherMessages(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = typeof req.params?.studentId === "string"
    ? req.params.studentId.trim()
    : typeof req.query?.studentId === "string"
      ? req.query.studentId.trim()
      : "";

  const { assignments } = await getClassTeacherScope(req.actor);

  const filter = {
    schoolId,
    $or: assignments.map((a) => ({
      sessionId: a.academicSessionId,
      classId: a.classId,
      sectionId: a.sectionId,
    })),
  };

  if (studentId) {
    await verifyStudentInScope(schoolId, assignments, studentId);
    filter.studentId = studentId;
  }

  const messages = await ParentMessage.find(filter)
    .sort({ createdAt: -1, id: -1 })
    .limit(200)
    .lean();

  const studentIds = [...new Set(messages.map((m) => m.studentId))];
  const students = studentIds.length
    ? await Student.find({ schoolId, id: { $in: studentIds } }).lean()
    : [];
  const studentById = new Map(students.map((s) => [s.id, s]));

  return res.set("Cache-Control", "no-store").json({
    messages: messages.map((m) => ({
      ...m,
      studentName: studentById.get(m.studentId)?.fullName ?? "",
      admissionNumber: studentById.get(m.studentId)?.admissionNumber ?? "",
    })),
  });
}

export async function sendParentMessage(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = String(req.body?.studentId ?? "").trim();
  if (!studentId) {
    throw new AppError(400, "VALIDATION_ERROR", "studentId is required.");
  }

  const { assignments } = await getClassTeacherScope(req.actor);
  const { student, enrolment } = await verifyStudentInScope(schoolId, assignments, studentId);

  const category = String(req.body?.category ?? "").trim();
  if (!MESSAGE_CATEGORIES.includes(category)) {
    throw new AppError(400, "VALIDATION_ERROR", "Select a valid message category.");
  }

  const message = String(req.body?.message ?? "").trim();
  if (!message || message.length > 2000) {
    throw new AppError(400, "VALIDATION_ERROR", "Message must be 1 to 2000 characters.");
  }

  const links = await GuardianLink.find({ schoolId, studentId, revokedAt: null }).lean();
  const requestedGuardianId = typeof req.body?.recipientGuardianId === "string"
    ? req.body.recipientGuardianId.trim()
    : "";
  const selectedLink = requestedGuardianId
    ? links.find((l) => l.id === requestedGuardianId)
    : links[0] ?? null;

  const recipientEmail = selectedLink?.email || student.guardianEmail || student.email || null;
  const recipientPhone = student.guardianPhone || student.fatherPhone || student.motherPhone || null;
  const recipientName = student.guardianName || student.fatherName || student.motherName || "Parent / Guardian";

  if (!recipientEmail && !recipientPhone && !selectedLink) {
    throw new AppError(400, "NO_GUARDIAN_CONTACT", "No verified parent/guardian contact is linked to this student.");
  }

  const id = await nextId("parent_messages");
  const now = new Date();

  const [created] = await ParentMessage.create([
    {
      id,
      schoolId,
      studentId,
      classId: enrolment.classId,
      sectionId: enrolment.sectionId,
      sessionId: enrolment.academicSessionId,
      senderUserId: req.actor.appUserId,
      senderName: req.actor.fullName || "Class Teacher",
      senderRole: "class_teacher",
      recipientGuardianId: selectedLink?.id ?? null,
      recipientName,
      recipientEmail,
      recipientPhone,
      category,
      message,
      channel: "in_app",
      status: "sent",
      sentAt: now,
      createdAt: now,
    },
  ]);

  return res.status(201).json({
    message: {
      ...created.toObject(),
      studentName: student.fullName,
      admissionNumber: student.admissionNumber,
    },
  });
}

export async function listClassTeacherPtms(req, res) {
  const schoolId = req.actor.schoolId;
  const { staff, assignments } = await getClassTeacherScope(req.actor);

  const meetings = await PTMMeeting.find({
    schoolId,
    teacherId: staff.id,
  })
    .sort({ meetingDate: 1, startTime: 1 })
    .lean();

  const studentIds = [...new Set(meetings.map((m) => m.studentId))];
  const students = studentIds.length
    ? await Student.find({ schoolId, id: { $in: studentIds } }).lean()
    : [];
  const studentById = new Map(students.map((s) => [s.id, s]));
  const lookups = await getScopeLookups(schoolId, assignments);

  return res.set("Cache-Control", "no-store").json({
    meetings: meetings.map((m) => ({
      ...m,
      studentName: studentById.get(m.studentId)?.fullName ?? "",
      admissionNumber: studentById.get(m.studentId)?.admissionNumber ?? "",
      className: lookups.classById.get(m.classId)?.name ?? "",
      sectionName: lookups.sectionById.get(m.sectionId)?.name ?? "",
    })),
  });
}

export async function createClassTeacherPtm(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = String(req.body?.studentId ?? "").trim();
  if (!studentId) {
    throw new AppError(400, "VALIDATION_ERROR", "studentId is required.");
  }

  const { staff, assignments } = await getClassTeacherScope(req.actor);
  const { student, enrolment } = await verifyStudentInScope(schoolId, assignments, studentId);

  const meetingDate = assertDate(req.body?.meetingDate, "meetingDate");
  const startTime = assertTime(req.body?.startTime, "startTime");
  const endTime = assertTime(req.body?.endTime, "endTime");

  if (endTime <= startTime) {
    throw new AppError(400, "VALIDATION_ERROR", "End time must be after start time.");
  }

  const meetingMode = req.body?.meetingMode === "online" ? "online" : "in-person";
  const location = String(req.body?.location ?? "").trim().slice(0, 300);
  const meetingLink = String(req.body?.meetingLink ?? "").trim().slice(0, 500);
  const agenda = String(req.body?.agenda ?? "").trim().slice(0, 1000);

  if (meetingMode === "online" && !meetingLink) {
    throw new AppError(400, "VALIDATION_ERROR", "Online meeting link or details are required.");
  }
  if (meetingMode === "in-person" && !location) {
    throw new AppError(400, "VALIDATION_ERROR", "Meeting location is required for in-person PTMs.");
  }

  const overlap = await PTMMeeting.findOne({
    schoolId,
    teacherId: staff.id,
    meetingDate,
    status: { $in: ["Scheduled", "Confirmed", "Rescheduled"] },
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
  }).lean();

  if (overlap) {
    throw new AppError(
      409,
      "PTM_OVERLAP",
      `You already have a PTM scheduled on ${meetingDate} from ${overlap.startTime} to ${overlap.endTime}.`,
    );
  }

  const links = await GuardianLink.find({ schoolId, studentId, revokedAt: null }).lean();
  const requestedGuardianId = typeof req.body?.guardianId === "string" ? req.body.guardianId.trim() : "";
  const selectedLink = requestedGuardianId ? links.find((l) => l.id === requestedGuardianId) : links[0] ?? null;

  const guardianName = student.guardianName || student.fatherName || student.motherName || "Parent / Guardian";
  const guardianEmail = selectedLink?.email || student.guardianEmail || student.email || null;
  const guardianPhone = student.guardianPhone || student.fatherPhone || student.motherPhone || null;

  const id = await nextId("ptm_meetings");
  const now = new Date();

  const [created] = await PTMMeeting.create([
    {
      id,
      schoolId,
      studentId,
      classId: enrolment.classId,
      sectionId: enrolment.sectionId,
      sessionId: enrolment.academicSessionId,
      teacherId: staff.id,
      teacherUserId: req.actor.appUserId,
      teacherName: req.actor.fullName || "Class Teacher",
      guardianId: selectedLink?.id ?? "primary",
      guardianName,
      guardianEmail,
      guardianPhone,
      meetingDate,
      startTime,
      endTime,
      meetingMode,
      location,
      meetingLink,
      agenda,
      status: "Scheduled",
      createdAt: now,
      updatedAt: now,
    },
  ]);

  // Notify parent via in-app message inbox
  const msgId = await nextId("parent_messages");
  await ParentMessage.create([
    {
      id: msgId,
      schoolId,
      studentId,
      classId: enrolment.classId,
      sectionId: enrolment.sectionId,
      sessionId: enrolment.academicSessionId,
      senderUserId: req.actor.appUserId,
      senderName: req.actor.fullName || "Class Teacher",
      senderRole: "class_teacher",
      recipientGuardianId: selectedLink?.id ?? null,
      recipientName: guardianName,
      recipientEmail: guardianEmail,
      recipientPhone: guardianPhone,
      category: "Meeting Request",
      message: `PTM scheduled for ${student.fullName} on ${meetingDate} (${startTime}–${endTime}, ${meetingMode}).${agenda ? ` Agenda: ${agenda}` : ""}`,
      channel: "in_app",
      status: "sent",
      sentAt: now,
      createdAt: now,
    },
  ]);

  return res.status(201).json({
    meeting: {
      ...created.toObject(),
      studentName: student.fullName,
      admissionNumber: student.admissionNumber,
    },
  });
}

export async function updateClassTeacherPtm(req, res) {
  const schoolId = req.actor.schoolId;
  const meetingId = String(req.params.meetingId ?? "").trim();
  const { staff } = await getClassTeacherScope(req.actor);

  const existing = await PTMMeeting.findOne({ schoolId, id: meetingId, teacherId: staff.id }).lean();
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "PTM meeting not found.");
  }

  const nextDate = req.body?.meetingDate ? assertDate(req.body.meetingDate, "meetingDate") : existing.meetingDate;
  const nextStart = req.body?.startTime ? assertTime(req.body.startTime, "startTime") : existing.startTime;
  const nextEnd = req.body?.endTime ? assertTime(req.body.endTime, "endTime") : existing.endTime;

  if (nextEnd <= nextStart) {
    throw new AppError(400, "VALIDATION_ERROR", "End time must be after start time.");
  }

  const nextStatus = req.body?.status && PTM_STATUSES.includes(req.body.status)
    ? req.body.status
    : existing.status;

  if (["Scheduled", "Confirmed", "Rescheduled"].includes(nextStatus)) {
    const overlap = await PTMMeeting.findOne({
      schoolId,
      teacherId: staff.id,
      id: { $ne: meetingId },
      meetingDate: nextDate,
      status: { $in: ["Scheduled", "Confirmed", "Rescheduled"] },
      startTime: { $lt: nextEnd },
      endTime: { $gt: nextStart },
    }).lean();

    if (overlap) {
      throw new AppError(
        409,
        "PTM_OVERLAP",
        `Overlaps with another PTM on ${nextDate} (${overlap.startTime}–${overlap.endTime}).`,
      );
    }
  }

  const now = new Date();
  const updates = {
    meetingDate: nextDate,
    startTime: nextStart,
    endTime: nextEnd,
    status: nextStatus,
    rescheduleRequested: nextStatus === "Rescheduled" ? false : existing.rescheduleRequested,
    updatedAt: now,
  };
  if (req.body?.meetingMode !== undefined) {
    updates.meetingMode = req.body.meetingMode === "online" ? "online" : "in-person";
  }
  if (req.body?.location !== undefined) updates.location = String(req.body.location).trim().slice(0, 300);
  if (req.body?.meetingLink !== undefined) updates.meetingLink = String(req.body.meetingLink).trim().slice(0, 500);
  if (req.body?.agenda !== undefined) updates.agenda = String(req.body.agenda).trim().slice(0, 1000);

  const updated = await PTMMeeting.findOneAndUpdate(
    { schoolId, id: meetingId, teacherId: staff.id },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();

  if (nextStatus === "Rescheduled" || nextStatus === "Cancelled") {
    const student = await Student.findOne({ schoolId, id: existing.studentId }).lean();
    const msgId = await nextId("parent_messages");
    await ParentMessage.create([
      {
        id: msgId,
        schoolId,
        studentId: existing.studentId,
        classId: existing.classId,
        sectionId: existing.sectionId,
        sessionId: existing.sessionId,
        senderUserId: req.actor.appUserId,
        senderName: req.actor.fullName || "Class Teacher",
        senderRole: "class_teacher",
        recipientGuardianId: existing.guardianId !== "primary" ? existing.guardianId : null,
        recipientName: existing.guardianName,
        recipientEmail: existing.guardianEmail,
        recipientPhone: existing.guardianPhone,
        category: "Meeting Request",
        message:
          nextStatus === "Cancelled"
            ? `PTM for ${student?.fullName ?? "Student"} on ${existing.meetingDate} (${existing.startTime}–${existing.endTime}) has been cancelled.`
            : `PTM for ${student?.fullName ?? "Student"} has been rescheduled to ${nextDate} (${nextStart}–${nextEnd}).`,
        channel: "in_app",
        status: "sent",
        sentAt: now,
        createdAt: now,
      },
    ]);
  }

  return res.json({ meeting: updated });
}

export async function getClassTeacherFollowUps(req, res) {
  const schoolId = req.actor.schoolId;
  const { staff, assignments } = await getClassTeacherScope(req.actor);
  const today = todayIsoIST();

  const scopeOr = assignments.map((a) => ({
    sessionId: a.academicSessionId,
    classId: a.classId,
    sectionId: a.sectionId,
  }));

  const [remarks, meetings, messagesCount, pendingStudentLeaveCount] = await Promise.all([
    StudentRemark.find({
      schoolId,
      $or: scopeOr,
    })
      .sort({ followUpDate: 1, createdAt: -1 })
      .lean(),
    PTMMeeting.find({
      schoolId,
      teacherId: staff.id,
      status: { $in: ["Scheduled", "Confirmed", "Rescheduled"] },
    })
      .sort({ meetingDate: 1, startTime: 1 })
      .lean(),
    ParentMessage.countDocuments({ schoolId, $or: scopeOr }),
    LeaveRequest.countDocuments({
      schoolId,
      applicantType: { $ne: "teacher" },
      status: "pending",
      $or: scopeOr,
    }),
  ]);

  const studentIds = [
    ...new Set([
      ...remarks.map((r) => r.studentId),
      ...meetings.map((m) => m.studentId),
    ]),
  ];
  const students = studentIds.length
    ? await Student.find({ schoolId, id: { $in: studentIds } }).lean()
    : [];
  const studentById = new Map(students.map((s) => [s.id, s]));

  const decorateRemark = (r) => ({
    ...r,
    studentName: studentById.get(r.studentId)?.fullName ?? "",
    admissionNumber: studentById.get(r.studentId)?.admissionNumber ?? "",
  });

  const pendingFollowUps = remarks
    .filter((r) => r.followUpRequired && r.followUpStatus === "pending" && (!r.followUpDate || r.followUpDate >= today))
    .map(decorateRemark);

  const overdueFollowUps = remarks
    .filter((r) => r.followUpRequired && r.followUpStatus === "pending" && r.followUpDate && r.followUpDate < today)
    .map(decorateRemark);

  const importantRemarks = remarks
    .filter((r) => r.priority === "important")
    .slice(0, 20)
    .map(decorateRemark);

  const upcomingPtms = meetings
    .filter((m) => m.meetingDate >= today)
    .map((m) => ({
      ...m,
      studentName: studentById.get(m.studentId)?.fullName ?? "",
      admissionNumber: studentById.get(m.studentId)?.admissionNumber ?? "",
    }));

  const parentResponses = meetings
    .filter((m) => m.respondedAt || m.rescheduleRequested || m.status === "Confirmed")
    .map((m) => ({
      ...m,
      studentName: studentById.get(m.studentId)?.fullName ?? "",
    }));

  return res.set("Cache-Control", "no-store").json({
    summary: {
      pendingFollowUpCount: pendingFollowUps.length,
      overdueFollowUpCount: overdueFollowUps.length,
      upcomingPtmCount: upcomingPtms.length,
      importantRemarkCount: importantRemarks.length,
      parentMessageCount: messagesCount,
      pendingStudentLeaveCount,
    },
    pendingFollowUps,
    overdueFollowUps,
    importantRemarks,
    upcomingPtms,
    parentResponses,
  });
}

// ---------------------------------------------------------------------------
// PARENT PORTAL ENDPOINTS (Strictly scoped to linked children)
// ---------------------------------------------------------------------------

async function getParentLinkedStudents(actor) {
  const schoolId = actor.schoolId;
  const today = todayIsoIST();
  const subject = actor.authUserId || actor.authSubject || null;

  const filter = {
    schoolId,
    activatedAt: { $ne: null },
    revokedAt: null,
    expiresOn: { $gte: today },
  };
  if (subject) {
    filter.authSubject = subject;
  } else if (actor.email) {
    filter.email = String(actor.email).toLowerCase().trim();
  } else {
    return { links: [], studentIds: [] };
  }

  const links = await GuardianLink.find(filter).lean();

  const studentIds = [...new Set(links.map((l) => l.studentId))];
  return { links, studentIds };
}

export async function listParentMessages(req, res) {
  const schoolId = req.actor.schoolId;
  const { studentIds } = await getParentLinkedStudents(req.actor);

  if (!studentIds.length) {
    return res.set("Cache-Control", "no-store").json({ messages: [], remarks: [] });
  }

  const [messages, remarks, students] = await Promise.all([
    ParentMessage.find({ schoolId, studentId: { $in: studentIds } })
      .sort({ createdAt: -1 })
      .lean(),
    StudentRemark.find({
      schoolId,
      studentId: { $in: studentIds },
      visibility: "parent",
    })
      .sort({ remarkDate: -1, createdAt: -1 })
      .lean(),
    Student.find({ schoolId, id: { $in: studentIds } }).lean(),
  ]);

  const studentById = new Map(students.map((s) => [s.id, s]));

  return res.set("Cache-Control", "no-store").json({
    messages: messages.map((m) => ({
      ...m,
      studentName: studentById.get(m.studentId)?.fullName ?? "",
      admissionNumber: studentById.get(m.studentId)?.admissionNumber ?? "",
    })),
    remarks: remarks.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      studentName: studentById.get(r.studentId)?.fullName ?? "",
      category: r.category,
      title: r.title,
      description: r.description,
      remarkDate: r.remarkDate,
      priority: r.priority,
      followUpRequired: r.followUpRequired,
      followUpDate: r.followUpDate,
      createdByName: r.createdByName,
      createdAt: r.createdAt,
    })),
  });
}

export async function listParentPtms(req, res) {
  const schoolId = req.actor.schoolId;
  const { studentIds } = await getParentLinkedStudents(req.actor);

  if (!studentIds.length) {
    return res.set("Cache-Control", "no-store").json({ meetings: [] });
  }

  const [meetings, students] = await Promise.all([
    PTMMeeting.find({ schoolId, studentId: { $in: studentIds } })
      .sort({ meetingDate: 1, startTime: 1 })
      .lean(),
    Student.find({ schoolId, id: { $in: studentIds } }).lean(),
  ]);

  const studentById = new Map(students.map((s) => [s.id, s]));

  return res.set("Cache-Control", "no-store").json({
    meetings: meetings.map((m) => ({
      ...m,
      studentName: studentById.get(m.studentId)?.fullName ?? "",
      admissionNumber: studentById.get(m.studentId)?.admissionNumber ?? "",
    })),
  });
}

export async function respondParentPtm(req, res) {
  const schoolId = req.actor.schoolId;
  const meetingId = String(req.params.meetingId ?? "").trim();
  const { studentIds } = await getParentLinkedStudents(req.actor);

  if (!studentIds.length) {
    throw new AppError(403, "FORBIDDEN", "No linked student records found for this parent account.");
  }

  const meeting = await PTMMeeting.findOne({
    schoolId,
    id: meetingId,
    studentId: { $in: studentIds },
  }).lean();

  if (!meeting) {
    throw new AppError(404, "NOT_FOUND", "PTM meeting not found.");
  }

  if (["Completed", "Cancelled"].includes(meeting.status)) {
    throw new AppError(409, "INVALID_STATUS", "This meeting can no longer be updated.");
  }

  const action = String(req.body?.action ?? "").trim();
  const note = String(req.body?.note ?? "").trim().slice(0, 500);
  const now = new Date();

  let updates;
  if (action === "confirm") {
    updates = {
      status: "Confirmed",
      rescheduleRequested: false,
      parentResponseNote: note,
      respondedAt: now,
      updatedAt: now,
    };
  } else if (action === "request_reschedule") {
    if (!note) {
      throw new AppError(400, "VALIDATION_ERROR", "Please provide a reason or preferred time for rescheduling.");
    }
    updates = {
      rescheduleRequested: true,
      rescheduleReason: note,
      parentResponseNote: note,
      respondedAt: now,
      updatedAt: now,
    };
  } else {
    throw new AppError(400, "VALIDATION_ERROR", "Action must be confirm or request_reschedule.");
  }

  const updated = await PTMMeeting.findOneAndUpdate(
    { schoolId, id: meetingId },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();

  const auditId = await nextId("audit_events");
  await AuditEvent.create([
    {
      id: auditId,
      schoolId,
      actorUserId: req.actor.appUserId,
      action: `ptm.parent_${action}`,
      targetType: "ptm_meeting",
      targetId: meetingId,
      metadata: { studentId: meeting.studentId, note },
      createdAt: now,
    },
  ]);

  return res.json({ meeting: updated });
}
