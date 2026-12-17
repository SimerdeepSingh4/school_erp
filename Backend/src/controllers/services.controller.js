import {
  AcademicSession,
  AttendanceMark,
  ClassRegister,
  AuditEvent,
  ExamResult,
  LibraryCopy,
  LibraryLoan,
  LibraryTitle,
  School,
  SchoolCalendarEvent,
  SchoolClass,
  SchoolServicePolicy,
  Section,
  Student,
  StudentCertificate,
  StudentEnrolment,
  StudentPlacement,
} from "../models/index.js";
import { nextId, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function assertNonEmpty(raw, field) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} is required.`, [
      { field, message: "Must be a non-empty string." },
    ]);
  }
  return value;
}

export async function getPolicy(req, res) {
  const policy = await SchoolServicePolicy.findOne({ schoolId: req.actor.schoolId }).lean();
  res.json(
    policy ?? {
      schoolId: req.actor.schoolId,
      loanLimit: 2,
      loanDays: 14,
      transferLibraryClearance: true,
      separatePromotionApproval: false,
    },
  );
}

export async function updatePolicy(req, res) {
  const b = req.body ?? {};
  const loanLimit = Number(b.loanLimit ?? b.loan_limit);
  const loanDays = Number(b.loanDays ?? b.loan_days);
  const transferLibraryClearance =
    b.transferLibraryClearance ?? b.transfer_library_clearance ?? true;
  const separatePromotionApproval =
    b.separatePromotionApproval ?? b.separate_promotion_approval ?? false;

  if (
    !Number.isInteger(loanLimit) ||
    loanLimit < 1 ||
    loanLimit > 20 ||
    !Number.isInteger(loanDays) ||
    loanDays < 1 ||
    loanDays > 180 ||
    typeof transferLibraryClearance !== "boolean" ||
    typeof separatePromotionApproval !== "boolean"
  ) {
    throw new AppError(400, "INVALID_POLICY", "Check policy limits and approval settings.");
  }

  const saved = await SchoolServicePolicy.findOneAndUpdate(
    { schoolId: req.actor.schoolId },
    {
      $set: {
        loanLimit,
        loanDays,
        transferLibraryClearance,
        separatePromotionApproval,
      },
    },
    { upsert: true, returnDocument: "after" },
  ).lean();

  res.json({ saved: true, policy: saved });
}

export async function listLibraryCopies(req, res) {
  const schoolId = req.actor.schoolId;
  const q = String(req.query?.q ?? "").trim();

  const titles = await LibraryTitle.find({ schoolId }).lean();
  const titleMap = new Map(titles.map((t) => [t.id, t]));
  const copies = await LibraryCopy.find({ schoolId }).sort({ accession: 1 }).limit(100).lean();
  const copyIds = copies.map((c) => c.id);
  const openLoans = copyIds.length
    ? await LibraryLoan.find({ schoolId, copyId: { $in: copyIds }, returnedAt: null }).lean()
    : [];
  const loanByCopy = new Map(openLoans.map((l) => [l.copyId, l]));
  const studentIds = openLoans.map((l) => l.studentId);
  const students = studentIds.length
    ? await Student.find({ schoolId, id: { $in: studentIds } }).lean()
    : [];
  const stuMap = new Map(students.map((s) => [s.id, s]));

  const rows = copies
    .map((c) => {
      const t = titleMap.get(c.titleId);
      const loan = loanByCopy.get(c.id);
      const stu = loan ? stuMap.get(loan.studentId) : null;
      return {
        id: c.id,
        accession: c.accession,
        title: t?.title ?? null,
        author: t?.author ?? null,
        referenceOnly: c.referenceOnly,
        loanId: loan?.id ?? null,
        dueOn: loan?.dueOn ?? null,
        borrowerName: stu?.fullName ?? null,
        admissionNumber: stu?.admissionNumber ?? null,
      };
    })
    .filter((r) => {
      if (!q) return true;
      const needle = q.toLowerCase();
      return (
        (r.title && r.title.toLowerCase().includes(needle)) ||
        (r.accession && r.accession.toLowerCase().includes(needle))
      );
    });

  res.json({ copies: rows });
}

export async function createLibraryCopy(req, res) {
  const schoolId = req.actor.schoolId;
  const titleText = assertNonEmpty(req.body?.title, "title");
  const authorText = assertNonEmpty(req.body?.author, "author");
  const accession = assertNonEmpty(req.body?.accession, "accession");
  const referenceOnly = req.body?.referenceOnly === true;

  const created = await withMongoTransaction(async (session) => {
    let titleDoc = await LibraryTitle.findOne(
      { schoolId, title: titleText, author: authorText },
      null,
      { session },
    ).lean();
    if (!titleDoc) {
      const titleId = await nextId("library_titles", session);
      const [createdTitle] = await LibraryTitle.create(
        [{ id: titleId, schoolId, title: titleText, author: authorText, createdAt: new Date() }],
        { session },
      );
      titleDoc = createdTitle.toObject();
    }

    const existingCopy = await LibraryCopy.findOne({ schoolId, accession }, null, {
      session,
    }).lean();
    if (existingCopy) {
      throw new AppError(409, "WORKFLOW_CONFLICT", "This accession number already exists.");
    }

    const copyId = await nextId("library_copies", session);
    const [copy] = await LibraryCopy.create(
      [
        {
          id: copyId,
          schoolId,
          titleId: titleDoc.id,
          accession,
          referenceOnly,
          createdAt: new Date(),
        },
      ],
      { session },
    );

    return { title: titleDoc, copy: copy.toObject() };
  });

  res.status(201).json({ saved: true, ...created });
}

export async function issueLibraryLoan(req, res) {
  const schoolId = req.actor.schoolId;
  const copyId = assertNonEmpty(String(req.body?.copyId ?? ""), "copyId");
  const studentId = assertNonEmpty(String(req.body?.studentId ?? ""), "studentId");

  const loan = await withMongoTransaction(async (session) => {
    const copy = await LibraryCopy.findOneAndUpdate(
      { id: copyId, schoolId },
      { $inc: { loanLockVersion: 1 } },
      { session, returnDocument: "after" },
    ).lean();
    if (!copy) throw new AppError(404, "COPY_NOT_FOUND", "Library copy not found.");
    if (copy.referenceOnly) {
      throw new AppError(409, "REFERENCE_ONLY", "Reference copies cannot be loaned.");
    }

    const student = await Student.findOne({ id: studentId, schoolId }, null, { session }).lean();
    if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");

    const openLoan = await LibraryLoan.findOne({ schoolId, copyId, returnedAt: null }, null, {
      session,
    }).lean();
    if (openLoan) {
      throw new AppError(409, "COPY_ALREADY_LOANED", "Copy is already loaned out.");
    }

    const policy = (await SchoolServicePolicy.findOne({ schoolId }, null, { session }).lean()) ?? {
      loanLimit: 2,
      loanDays: 14,
    };

    const studentOpenCount = await LibraryLoan.countDocuments(
      { schoolId, studentId, returnedAt: null },
      { session },
    );
    if (studentOpenCount >= policy.loanLimit) {
      throw new AppError(
        409,
        "LOAN_LIMIT_REACHED",
        `Student has reached the loan limit (${policy.loanLimit}).`,
      );
    }

    const now = new Date();
    const dueDate = new Date(now.getTime() + policy.loanDays * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const loanId = await nextId("library_loans", session);
    const [createdLoan] = await LibraryLoan.create(
      [
        {
          id: loanId,
          schoolId,
          copyId,
          studentId,
          issuedBy: req.actor.appUserId,
          issuedAt: now,
          dueOn: dueDate,
          createdAt: now,
        },
      ],
      { session },
    );

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "library.loan_issued",
          targetType: "library_loan",
          targetId: loanId,
          metadata: { copyId, studentId, dueOn: dueDate },
          createdAt: now,
        },
      ],
      { session },
    );

    return createdLoan.toObject();
  });

  res.status(201).json({ loan });
}

export async function returnLibraryLoan(req, res) {
  const schoolId = req.actor.schoolId;
  const copyId = assertNonEmpty(String(req.params?.copyId ?? req.body?.copyId ?? ""), "copyId");

  const loan = await LibraryLoan.findOneAndUpdate(
    { schoolId, copyId, returnedAt: null },
    { $set: { returnedAt: new Date(), returnedBy: req.actor.appUserId } },
    { returnDocument: "after" },
  ).lean();

  if (!loan) {
    throw new AppError(404, "OPEN_LOAN_NOT_FOUND", "No open loan found for this copy.");
  }

  res.json({ loan });
}

export async function issueCertificate(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = assertNonEmpty(String(req.params?.id ?? ""), "studentId");
  const kind = assertNonEmpty(req.body?.kind, "kind");
  const issueKey = assertNonEmpty(req.body?.issueKey, "issueKey");
  if (!["academic", "bonafide", "transfer"].includes(kind)) {
    throw new AppError(400, "INVALID_ISSUE", "Invalid certificate kind.");
  }

  const existing = await StudentCertificate.findOne({ schoolId, issueKey }).lean();
  if (existing) {
    return res.status(200).json({ certificate: existing, deduplicated: true });
  }

  const cert = await withMongoTransaction(async (session) => {
    const existingInTx = await StudentCertificate.findOne({ schoolId, issueKey }, null, {
      session,
    }).lean();
    if (existingInTx) {
      return { certificate: existingInTx, deduplicated: true };
    }

    const student = await Student.findOne({ id: studentId, schoolId }, null, { session }).lean();
    if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");

    const policy = (await SchoolServicePolicy.findOne({ schoolId }, null, { session }).lean()) ?? {
      transferLibraryClearance: true,
    };

    if (kind === "transfer" && policy.transferLibraryClearance) {
      const openLoans = await LibraryLoan.countDocuments(
        { schoolId, studentId, returnedAt: null },
        { session },
      );
      if (openLoans > 0) {
        throw new AppError(
          409,
          "LIBRARY_CLEARANCE_REQUIRED",
          "Return all open library loans before issuing a transfer certificate.",
        );
      }
    }

    const school = await School.findOne({ id: schoolId }, null, { session }).lean();
    const enrolment = await StudentEnrolment.findOne({ schoolId, studentId }, null, {
      session,
      sort: { enrolledAt: -1 },
    }).lean();
    const placement = enrolment
      ? await StudentPlacement.findOne({ schoolId, enrolmentId: enrolment.id }, null, {
          session,
          sort: { startsOn: -1, id: -1 },
        }).lean()
      : null;

    const acadSession = placement
      ? await AcademicSession.findOne({ schoolId, id: placement.sessionId }, null, {
          session,
        }).lean()
      : null;
    const cls = placement
      ? await SchoolClass.findOne({ schoolId, id: placement.classId }, null, { session }).lean()
      : null;
    const sec = placement
      ? await Section.findOne({ schoolId, id: placement.sectionId }, null, { session }).lean()
      : null;

    const certId = await nextId("student_certificates", session);
    const certificateNumber = `CERT-${new Date().getUTCFullYear()}-${String(certId).padStart(5, "0")}`;
    const now = new Date();

    const snapshot = {
      studentId: student.id,
      fullName: student.fullName,
      admissionNumber: student.admissionNumber,
      dateOfBirth: student.dateOfBirth,
      guardianName: student.guardianName,
      schoolName: school?.name ?? null,
      sessionName: acadSession?.name ?? null,
      className: cls?.name ?? null,
      sectionName: sec?.name ?? null,
      issuedAt: now.toISOString(),
    };

    const [created] = await StudentCertificate.create(
      [
        {
          id: certId,
          schoolId,
          studentId,
          kind,
          issueKey,
          certificateNumber,
          snapshot,
          issuedBy: req.actor.appUserId,
          issuedAt: now,
        },
      ],
      { session },
    );

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "certificate.issued",
          targetType: "student_certificate",
          targetId: certId,
          metadata: { studentId, kind, certificateNumber },
          createdAt: now,
        },
      ],
      { session },
    );

    return { certificate: created.toObject(), deduplicated: false };
  });

  res.status(cert.deduplicated ? 200 : 201).json(cert);
}

export async function listStudentCertificates(req, res) {
  const studentId = assertNonEmpty(String(req.params?.id ?? ""), "studentId");
  const certificates = await StudentCertificate.find({
    schoolId: req.actor.schoolId,
    studentId,
  })
    .sort({ issuedAt: -1 })
    .lean();
  res.json({ certificates });
}

export async function listCalendarEvents(req, res) {
  const filter = { schoolId: req.actor.schoolId };
  if (req.query?.sessionId) filter.sessionId = String(req.query.sessionId).trim();
  const events = await SchoolCalendarEvent.find(filter)
    .sort({ eventDate: 1, startsAt: 1, id: 1 })
    .lean();
  res.json({ events:events.map(e=>({...e,event_date:e.eventDate,starts_at:e.startsAt,ends_at:e.endsAt,visible_to_students:e.visibleToStudents})) });
}

export async function createCalendarEvent(req, res) {
  const schoolId = req.actor.schoolId;
  const { sessionId, title, date, kind, startsAt, endsAt, sectionId, teacherId, roomId } =
    req.body ?? {};
  if (
    !ISO_DATE_RE.test(String(date ?? "")) ||
    typeof title !== "string" ||
    !title.trim() ||
    !["period", "event", "notice"].includes(kind)
  ) {
    throw new AppError(400, "INVALID_EVENT", "Enter a title, event type and valid date.");
  }

  const event = await withMongoTransaction(async (session) => {
    const sess = await AcademicSession.findOne(
      { id: String(sessionId ?? ""), schoolId, status: { $ne: "closed" } },
      null,
      { session },
    ).lean();
    if (!sess) {
      throw new AppError(409, "INVALID_SESSION", "Event date must be within a writable session.");
    }

    const id = await nextId("school_calendar_events", session);
    const [created] = await SchoolCalendarEvent.create(
      [
        {
          id,
          schoolId,
          sessionId: sess.id,
          title: title.trim(),
          kind,
          eventDate: date,
          startsAt: startsAt ?? null,
          endsAt: endsAt ?? null,
          sectionId: sectionId ?? null,
          teacherId: teacherId ?? null,
          roomId: roomId ?? null,
          visibleToStudents: req.body?.visibleToStudents !== false,
          createdBy: req.actor.appUserId,
          createdAt: new Date(),
        },
      ],
      { session },
    );
    return created.toObject();
  });

  res.status(201).json({ event });
}

export async function getManagementDashboard(req, res) {
  const schoolId = req.actor.schoolId;
  const [
    totalStudents,
    activeEnrolments,
    openLibraryLoans,
    issuedCertificates,
    releasedResults,
    attendanceMarksCount,
  ] = await Promise.all([
    Student.countDocuments({ schoolId }),
    StudentEnrolment.countDocuments({ schoolId, status: "active" }),
    LibraryLoan.countDocuments({ schoolId, returnedAt: null }),
    StudentCertificate.countDocuments({ schoolId }),
    ExamResult.countDocuments({ schoolId, status: "released" }),
    AttendanceMark.countDocuments({ schoolId }),
  ]);

  res.json({
    summary: {
      totalStudents,
      activeEnrolments,
      openLibraryLoans,
      issuedCertificates,
      releasedResults,
      attendanceMarksCount,
    },
  });
}

function classOrderRank(name, sortOrder) {
  const normalized = String(name ?? "").trim().toLowerCase();
  if (normalized === "nursery" || normalized === "pre-nursery" || normalized === "prenursery") return 0;
  if (normalized === "lkg") return 1;
  if (normalized === "ukg") return 2;
  const match = normalized.match(/^(?:class|grade|std)?\s*(\d{1,2})$/);
  if (match) return 10 + Number(match[1]);
  return 1000 + (Number.isFinite(sortOrder) ? sortOrder : 9999);
}

export async function sectionReport(req,res) {
  const schoolId = req.actor.schoolId;
  const sessionId = assertNonEmpty(req.query.sessionId,"sessionId");
  const date = req.query.date;
  if(typeof date !== "string" || !ISO_DATE_RE.test(date)) throw new AppError(400,"INVALID_DATE","Choose a report date.");
  const [sections,classes,registers,marks,placements] = await Promise.all([
    Section.find({schoolId,academicSessionId:sessionId}).sort({sortOrder:1,name:1}).lean(),
    SchoolClass.find({schoolId},"id name sortOrder").lean(), ClassRegister.find({schoolId,sessionId,schoolDate:date}).lean(),
    AttendanceMark.find({schoolId,sessionId,schoolDate:date},"registerId placementId mark").lean(),
    StudentPlacement.find({schoolId,sessionId,startsOn:{$lte:date},$or:[{endsBefore:null},{endsBefore:{$gt:date}}]},"id sectionId").lean(),
  ]);
  const classById = new Map(classes.map(c=>[c.id,c]));
  const sortedSections = [...sections].sort((a, b) => {
    const classA = classById.get(a.classId);
    const classB = classById.get(b.classId);
    const rankA = classOrderRank(classA?.name, classA?.sortOrder);
    const rankB = classOrderRank(classB?.name, classB?.sortOrder);
    if (rankA !== rankB) return rankA - rankB;
    const classCmp = String(classA?.name ?? "").localeCompare(String(classB?.name ?? ""), undefined, { numeric: true, sensitivity: "base" });
    if (classCmp !== 0) return classCmp;
    const secOrderA = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
    const secOrderB = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
    if (secOrderA !== secOrderB) return secOrderA - secOrderB;
    return String(a.name ?? "").localeCompare(String(b.name ?? ""), undefined, { numeric: true, sensitivity: "base" });
  });
  const registerBySection = new Map(registers.map(r=>[r.sectionId,r]));
  const byPlacement = new Map(marks.map(m=>[m.placementId,m]));
  const totals = new Map();
  for (const p of placements) {
    const total = totals.get(p.sectionId) || {present:0,absent:0,late:0,excused:0,unmarked:0};
    const mark = byPlacement.get(p.id);
    total[mark && mark.registerId===registerBySection.get(p.sectionId)?.id ? mark.mark : "unmarked"]++;
    totals.set(p.sectionId,total);
  }
  res.json({sections:sortedSections.map(s=>({id:s.id,section_id:s.id,classId:s.classId,class:classById.get(s.classId)?.name,section:s.name,
    revision:registerBySection.get(s.id)?.revision ?? null,present:0,absent:0,unmarked:0,...totals.get(s.id)}))});
}

export async function removeCalendarEvent(req,res) {
  const result = await SchoolCalendarEvent.deleteOne({schoolId:req.actor.schoolId,id:req.params.id});
  if(!result.deletedCount) throw new AppError(404,"EVENT_NOT_FOUND","Calendar event not found.");
  res.sendStatus(204);
}
