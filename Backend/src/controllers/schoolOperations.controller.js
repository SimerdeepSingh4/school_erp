import { nextId } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  GuardianLink,
  IncidentRecord,
  PtmRecord,
  SchoolAnnouncement,
  SchoolClass,
  Section,
  StaffIdentity,
  Student,
  StudentAccess,
  StudentEnrolment,
  StudentPlacement,
  TeacherAssignment,
} from "../models/index.js";

const AUDIENCES = new Set(["all", "staff", "teachers", "students", "parents", "class"]);
const PRIORITIES = new Set(["normal", "important", "urgent"]);
const INCIDENT_CATEGORIES = new Set(["discipline", "attendance", "academic", "achievement", "other"]);
const INCIDENT_SEVERITIES = new Set(["info", "warning", "serious"]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ---------- Lookup ----------

export async function getOperationsLookup(req, res) {
  const { schoolId } = req.actor;
  const [classes, sections, students, enrolments, placements] = await Promise.all([
    SchoolClass.find({ schoolId }).sort({ sortOrder: 1, name: 1 }).lean(),
    Section.find({ schoolId }).sort({ name: 1 }).lean(),
    Student.find({ schoolId }).sort({ fullName: 1 }).select("id fullName admissionNumber status").lean(),
    StudentEnrolment.find({ schoolId, status: "active" }).select("id studentId").lean(),
    StudentPlacement.find({ schoolId, endsBefore: null }).select("enrolmentId classId sectionId").lean(),
  ]);

  const placementByEnrolment = new Map(placements.map((p) => [p.enrolmentId, p]));
  const enrolmentByStudent = new Map(enrolments.map((e) => [e.studentId, e.id]));

  res.set("Cache-Control", "no-store").json({
    classes: classes.map((c) => ({ id: c.id, name: c.name })),
    sections: sections.map((s) => ({ id: s.id, name: s.name, classId: s.classId })),
    students: students.map((s) => {
      const enrolId = enrolmentByStudent.get(s.id);
      const place = enrolId ? placementByEnrolment.get(enrolId) : null;
      return {
        id: s.id,
        fullName: s.fullName,
        admissionNumber: s.admissionNumber,
        classId: place?.classId ?? null,
        sectionId: place?.sectionId ?? null,
      };
    }),
  });
}

// ---------- Announcements / Broadcasts ----------

export async function listAnnouncements(req, res) {
  const { schoolId, appUserId, authUserId, roles, permissions = [] } = req.actor;
  const isManager = roles.includes("principal")
    || roles.includes("admin")
    || permissions.some((p) => ["principal.overview", "school.admin.manage", "school.operations.manage", "school.announcements.manage"].includes(p));

  const filter = { schoolId };
  if (!isManager) {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const allowedAudiences = ["all"];
    const userClassIds = new Set();

    const isTeacher = roles.some((r) => ["teacher", "class_teacher", "subject_teacher"].includes(r));
    if (isTeacher) {
      allowedAudiences.push("staff", "teachers");
      const staff = await StaffIdentity.findOne({ schoolId, appUserId, isActive: true }).select("id").lean();
      if (staff) {
        const assignments = await TeacherAssignment.find({ schoolId, staffIdentityId: staff.id, isActive: true }).select("classId").lean();
        for (const a of assignments) if (a.classId) userClassIds.add(a.classId);
      }
    }
    if (roles.some((r) => ["admissions", "registrar", "accounts", "librarian", "hr", "examination_controller", "academic_coordinator", "transport_manager", "driver", "conductor"].includes(r))) {
      allowedAudiences.push("staff");
    }
    if (roles.includes("parent")) {
      allowedAudiences.push("parents");
      const gFilter = { schoolId, activatedAt: { $ne: null }, revokedAt: null, expiresOn: { $gte: today } };
      if (authUserId) gFilter.authSubject = authUserId;
      const links = authUserId ? await GuardianLink.find(gFilter).select("studentId").lean() : [];
      const stuIds = links.map((l) => l.studentId).filter(Boolean);
      if (stuIds.length) {
        const enrs = await StudentEnrolment.find({ schoolId, studentId: { $in: stuIds }, status: "active" }).select("classId").lean();
        for (const e of enrs) if (e.classId) userClassIds.add(e.classId);
      }
    }
    if (roles.includes("student")) {
      allowedAudiences.push("students");
      const access = await StudentAccess.findOne({ schoolId, appUserId, revokedAt: null }).select("studentId").lean();
      if (access?.studentId) {
        const enrs = await StudentEnrolment.find({ schoolId, studentId: access.studentId, status: "active" }).select("classId").lean();
        for (const e of enrs) if (e.classId) userClassIds.add(e.classId);
      }
    }

    const audienceOr = [{ audience: { $in: allowedAudiences } }];
    if (userClassIds.size > 0) {
      audienceOr.push({ audience: "class", classId: { $in: [...userClassIds] } });
    }
    filter.$and = [
      { $or: audienceOr },
      { $or: [{ expiresOn: null }, { expiresOn: "" }, { expiresOn: { $gte: today } }] },
    ];
  }

  const rows = await SchoolAnnouncement.find(filter).sort({ publishedAt: -1 }).limit(100).lean();
  const classIds = [...new Set(rows.map((r) => r.classId).filter(Boolean))];
  const classes = classIds.length ? await SchoolClass.find({ schoolId, id: { $in: classIds } }).lean() : [];
  const classMap = new Map(classes.map((c) => [c.id, c.name]));

  res.set("Cache-Control", "no-store").json({
    announcements: rows.map((r) => ({
      ...r,
      className: r.classId ? classMap.get(r.classId) || null : null,
    })),
  });
}

export async function createAnnouncement(req, res) {
  const { schoolId, appUserId, fullName } = req.actor;
  const title = String(req.body?.title ?? "").trim();
  const body = String(req.body?.body ?? "").trim();
  if (!title || !body) {
    throw new AppError(400, "VALIDATION_ERROR", "Title and message are required.");
  }

  const audience = AUDIENCES.has(req.body?.audience) ? req.body.audience : "all";
  const priority = PRIORITIES.has(req.body?.priority) ? req.body.priority : "normal";
  const classId = audience === "class" && req.body?.classId ? String(req.body.classId).trim() : null;
  if (audience === "class" && !classId) {
    throw new AppError(400, "VALIDATION_ERROR", "Select a target class for class-specific announcements.");
  }

  const expiresRaw = String(req.body?.expiresOn ?? "").trim();
  const expiresOn = expiresRaw && ISO_DATE_RE.test(expiresRaw) ? expiresRaw : null;

  const now = new Date();
  const [created] = await SchoolAnnouncement.create([
    {
      id: await nextId("school_announcements"),
      schoolId,
      title: title.slice(0, 160),
      body: body.slice(0, 2000),
      audience,
      classId,
      priority,
      expiresOn,
      publishedByUserId: appUserId,
      publishedByName: fullName || "Principal",
      publishedAt: now,
      updatedAt: now,
    },
  ]);

  let className = null;
  if (classId) {
    const cls = await SchoolClass.findOne({ schoolId, id: classId }).select("name").lean();
    className = cls?.name ?? null;
  }

  res.status(201).json({ announcement: { ...created.toObject(), className } });
}

export async function deleteAnnouncement(req, res) {
  const { schoolId } = req.actor;
  const id = String(req.params.id ?? "").trim();
  const deleted = await SchoolAnnouncement.findOneAndDelete({ schoolId, id }).lean();
  if (!deleted) {
    throw new AppError(404, "NOT_FOUND", "Announcement not found.");
  }
  res.status(200).json({ deleted: true, id });
}

// ---------- Discipline / Incident Records ----------

export async function listIncidents(req, res) {
  const { schoolId } = req.actor;
  const filter = { schoolId };
  if (req.query?.studentId) filter.studentId = String(req.query.studentId).trim();
  if (INCIDENT_CATEGORIES.has(req.query?.category)) filter.category = req.query.category;

  const rows = await IncidentRecord.find(filter).sort({ incidentDate: -1, createdAt: -1 }).limit(150).lean();
  const studentIds = [...new Set(rows.map((r) => r.studentId))];
  const classIds = [...new Set(rows.map((r) => r.classId).filter(Boolean))];
  const sectionIds = [...new Set(rows.map((r) => r.sectionId).filter(Boolean))];

  const [students, classes, sections] = await Promise.all([
    studentIds.length ? Student.find({ schoolId, id: { $in: studentIds } }).select("id fullName admissionNumber").lean() : [],
    classIds.length ? SchoolClass.find({ schoolId, id: { $in: classIds } }).select("id name").lean() : [],
    sectionIds.length ? Section.find({ schoolId, id: { $in: sectionIds } }).select("id name").lean() : [],
  ]);

  const studentMap = new Map(students.map((s) => [s.id, s]));
  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const sectionMap = new Map(sections.map((s) => [s.id, s.name]));

  res.set("Cache-Control", "no-store").json({
    incidents: rows.map((r) => {
      const stu = studentMap.get(r.studentId);
      return {
        ...r,
        studentName: stu?.fullName ?? `Student #${r.studentId}`,
        admissionNumber: stu?.admissionNumber ?? "",
        className: r.classId ? classMap.get(r.classId) || "" : "",
        sectionName: r.sectionId ? sectionMap.get(r.sectionId) || "" : "",
      };
    }),
  });
}

export async function createIncident(req, res) {
  const { schoolId, appUserId, fullName } = req.actor;
  const studentId = String(req.body?.studentId ?? "").trim();
  const description = String(req.body?.description ?? "").trim();
  const incidentDate = String(req.body?.incidentDate ?? "").trim();
  if (!studentId || !description || !ISO_DATE_RE.test(incidentDate)) {
    throw new AppError(400, "VALIDATION_ERROR", "Student, valid date (YYYY-MM-DD), and description are required.");
  }

  const student = await Student.findOne({ schoolId, id: studentId }).lean();
  if (!student) {
    throw new AppError(404, "NOT_FOUND", "Student not found.");
  }

  const category = INCIDENT_CATEGORIES.has(req.body?.category) ? req.body.category : "discipline";
  const severity = INCIDENT_SEVERITIES.has(req.body?.severity) ? req.body.severity : "info";
  const actionTaken = String(req.body?.actionTaken ?? "").trim().slice(0, 500);

  const [created] = await IncidentRecord.create([
    {
      id: await nextId("incident_records"),
      schoolId,
      studentId,
      classId: req.body?.classId ? String(req.body.classId) : null,
      sectionId: req.body?.sectionId ? String(req.body.sectionId) : null,
      incidentDate,
      category,
      severity,
      description: description.slice(0, 1000),
      actionTaken,
      recordedByUserId: appUserId,
      recordedByName: fullName || "Staff",
      createdAt: new Date(),
    },
  ]);

  res.status(201).json({
    incident: {
      ...created.toObject(),
      studentName: student.fullName,
      admissionNumber: student.admissionNumber,
    },
  });
}

export async function deleteIncident(req, res) {
  const { schoolId } = req.actor;
  const id = String(req.params.id ?? "").trim();
  const deleted = await IncidentRecord.findOneAndDelete({ schoolId, id }).lean();
  if (!deleted) {
    throw new AppError(404, "NOT_FOUND", "Incident record not found.");
  }
  res.status(200).json({ deleted: true, id });
}

// ---------- PTM Records ----------

export async function listPtmRecords(req, res) {
  const { schoolId } = req.actor;
  const filter = { schoolId };
  if (req.query?.studentId) filter.studentId = String(req.query.studentId).trim();

  const rows = await PtmRecord.find(filter).sort({ meetingDate: -1, createdAt: -1 }).limit(150).lean();
  const studentIds = [...new Set(rows.map((r) => r.studentId))];
  const students = studentIds.length
    ? await Student.find({ schoolId, id: { $in: studentIds } }).select("id fullName admissionNumber").lean()
    : [];
  const studentMap = new Map(students.map((s) => [s.id, s]));

  res.set("Cache-Control", "no-store").json({
    records: rows.map((r) => {
      const stu = studentMap.get(r.studentId);
      return {
        ...r,
        studentName: stu?.fullName ?? `Student #${r.studentId}`,
        admissionNumber: stu?.admissionNumber ?? "",
      };
    }),
  });
}

export async function createPtmRecord(req, res) {
  const { schoolId, appUserId, fullName } = req.actor;
  const studentId = String(req.body?.studentId ?? "").trim();
  const parentName = String(req.body?.parentName ?? "").trim();
  const summary = String(req.body?.summary ?? "").trim();
  const meetingDate = String(req.body?.meetingDate ?? "").trim();
  if (!studentId || !parentName || !summary || !ISO_DATE_RE.test(meetingDate)) {
    throw new AppError(400, "VALIDATION_ERROR", "Student, parent name, valid date (YYYY-MM-DD), and summary are required.");
  }

  const student = await Student.findOne({ schoolId, id: studentId }).lean();
  if (!student) {
    throw new AppError(404, "NOT_FOUND", "Student not found.");
  }

  const nextMeetingRaw = String(req.body?.nextMeetingDate ?? "").trim();
  const nextMeetingDate = nextMeetingRaw && ISO_DATE_RE.test(nextMeetingRaw) ? nextMeetingRaw : null;

  const [created] = await PtmRecord.create([
    {
      id: await nextId("ptm_records"),
      schoolId,
      studentId,
      classId: req.body?.classId ? String(req.body.classId) : null,
      sectionId: req.body?.sectionId ? String(req.body.sectionId) : null,
      meetingDate,
      parentName: parentName.slice(0, 120),
      summary: summary.slice(0, 1500),
      followUpAction: String(req.body?.followUpAction ?? "").trim().slice(0, 500),
      nextMeetingDate,
      recordedByUserId: appUserId,
      recordedByName: fullName || "Staff",
      createdAt: new Date(),
    },
  ]);

  res.status(201).json({
    record: {
      ...created.toObject(),
      studentName: student.fullName,
      admissionNumber: student.admissionNumber,
    },
  });
}

export async function deletePtmRecord(req, res) {
  const { schoolId } = req.actor;
  const id = String(req.params.id ?? "").trim();
  const deleted = await PtmRecord.findOneAndDelete({ schoolId, id }).lean();
  if (!deleted) {
    throw new AppError(404, "NOT_FOUND", "PTM record not found.");
  }
  res.status(200).json({ deleted: true, id });
}
