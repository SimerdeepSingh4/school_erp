import {
  AcademicSession,
  AttendanceMark,
  ClassRegister,
  AuditEvent,
  ExamResult,
  GuardianLink,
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
import {
  deriveExamRangeEvents,
  fetchGoogleHolidays,
  GOOGLE_HOLIDAY_PRESETS,
} from "../modules/exams/calendarSync.js";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const addCalendarDays = (date, amount) => {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
};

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

  let copyFilter = { schoolId };
  let titleMap;
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rx = new RegExp(escaped, "i");
    const matchedTitles = await LibraryTitle.find({
      schoolId,
      $or: [{ title: rx }, { author: rx }],
    }).lean();
    titleMap = new Map(matchedTitles.map((t) => [t.id, t]));
    const matchedTitleIds = matchedTitles.map((t) => t.id);
    copyFilter = {
      schoolId,
      $or: [
        { accession: rx },
        ...(matchedTitleIds.length ? [{ titleId: { $in: matchedTitleIds } }] : []),
      ],
    };
  }

  const copies = await LibraryCopy.find(copyFilter).sort({ accession: 1 }).limit(100).lean();
  const missingTitleIds = q
    ? [...new Set(copies.map((c) => c.titleId).filter((id) => !titleMap.has(id)))]
    : null;
  if (!titleMap) {
    const titles = await LibraryTitle.find({ schoolId }).lean();
    titleMap = new Map(titles.map((t) => [t.id, t]));
  } else if (missingTitleIds.length) {
    const extraTitles = await LibraryTitle.find({ schoolId, id: { $in: missingTitleIds } }).lean();
    for (const t of extraTitles) titleMap.set(t.id, t);
  }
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

  const rows = copies.map((c) => {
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
  const rawStudentId = String(req.body?.studentId ?? "").trim();
  const rawAdmissionNumber = String(req.body?.admissionNumber ?? "").trim();
  if (!rawStudentId && !rawAdmissionNumber) {
    throw new AppError(400, "VALIDATION_ERROR", "Student ID or admission number is required.", [
      { field: "admissionNumber", message: "Enter a student admission number." },
    ]);
  }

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

    const student = await Student.findOne(
      rawStudentId ? { id: rawStudentId, schoolId } : { admissionNumber: rawAdmissionNumber, schoolId },
      null,
      { session },
    ).lean();
    if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");
    const studentId = student.id;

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

export async function listStudentRecords(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = assertNonEmpty(String(req.params?.studentId ?? ""), "studentId");
  const student = await Student.findOne({ schoolId, id: studentId }).select({ id: 1 }).lean();
  if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");

  const [guardians, certificates, loans] = await Promise.all([
    GuardianLink.find({ schoolId, studentId }).sort({ createdAt: -1, id: -1 }).lean(),
    StudentCertificate.find({ schoolId, studentId }).sort({ issuedAt: -1, id: -1 }).lean(),
    LibraryLoan.find({ schoolId, studentId }).sort({ issuedAt: -1, id: -1 }).lean(),
  ]);

  const copyIds = [...new Set(loans.map((loan) => loan.copyId).filter(Boolean))];
  const copies = copyIds.length
    ? await LibraryCopy.find({ schoolId, id: { $in: copyIds } }).lean()
    : [];
  const titleIds = [...new Set(copies.map((copy) => copy.titleId).filter(Boolean))];
  const titles = titleIds.length
    ? await LibraryTitle.find({ schoolId, id: { $in: titleIds } }).lean()
    : [];
  const copyById = new Map(copies.map((copy) => [copy.id, copy]));
  const titleById = new Map(titles.map((title) => [title.id, title]));

  res.json({
    guardians: guardians.map((guardian) => ({
      id: guardian.id,
      email: guardian.email,
      relationship: guardian.relationship,
      revoked_at: guardian.revokedAt,
      activated_at: guardian.activatedAt,
      invitation_expires: guardian.invitationExpires,
      access_scope: guardian.accessScope,
      expires_on: guardian.expiresOn,
    })),
    certificates: certificates.map((certificate) => ({
      ...certificate,
      issued_at: certificate.issuedAt,
    })),
    loans: loans.map((loan) => {
      const copy = copyById.get(loan.copyId);
      const title = titleById.get(copy?.titleId);
      return {
        id: loan.id,
        title: title?.title ?? "Unknown title",
        accession: copy?.accession ?? "—",
        due_on: loan.dueOn,
        returned_at: loan.returnedAt,
      };
    }),
  });
}

const CALENDAR_KINDS = ["holiday", "exam", "event", "ptm", "activity", "notice", "period"];

function formatCalendarEvent(e) {
  return {
    ...e,
    endDate: e.endDate ?? null,
    description: e.description ?? "",
    event_date: e.eventDate,
    end_date: e.endDate ?? null,
    starts_at: e.startsAt,
    ends_at: e.endsAt,
    visible_to_students: e.visibleToStudents,
  };
}

export async function listCalendarEvents(req, res) {
  const { schoolId, roles = [] } = req.actor;
  const isStaff = roles.some((r) => ["principal", "admin", "teacher", "class_teacher", "subject_teacher", "examination_controller", "accounts", "registrar", "admissions", "librarian"].includes(r));
  const sessions = await AcademicSession.find({ schoolId }).sort({ startDate: -1 }).lean();
  const requestedSessionId = typeof req.query?.sessionId === "string" ? req.query.sessionId.trim() : "";
  const activeSession = requestedSessionId
    ? sessions.find((s) => s.id === requestedSessionId)
    : (sessions.find((s) => s.isCurrent) ?? sessions[0]);

  const filter = { schoolId };
  if (activeSession) filter.sessionId = activeSession.id;
  else if (requestedSessionId) filter.sessionId = requestedSessionId;
  if (!isStaff) filter.visibleToStudents = true;

  const [storedEvents, publishedExams] = await Promise.all([
    SchoolCalendarEvent.find(filter)
      .sort({ eventDate: 1, startsAt: 1, id: 1 })
      .lean(),
    activeSession
      ? ExamResult.find({ schoolId, sessionId: activeSession.id, "publishedSheet.0": { $exists: true } })
          .select("+publishedSheet")
          .lean()
      : [],
  ]);

  const examEvents = deriveExamRangeEvents(publishedExams);
  const events = [...storedEvents.map(formatCalendarEvent), ...examEvents].sort(
    (a, b) => (a.eventDate || "").localeCompare(b.eventDate || "") || (a.startsAt || "").localeCompare(b.startsAt || ""),
  );

  res.set("Cache-Control", "no-store").json({
    session: activeSession ? { id: activeSession.id, name: activeSession.name, status: activeSession.status } : null,
    sessions: sessions.map((s) => ({ id: s.id, name: s.name, isCurrent: Boolean(s.isCurrent), status: s.status })),
    events,
  });
}

export async function previewGoogleHolidays(req, res) {
  const { schoolId } = req.actor;
  const source = typeof req.query?.source === "string" ? req.query.source.trim().toLowerCase() : "india";
  const customUrl = typeof req.query?.url === "string" ? req.query.url.trim() : "";
  const requestedSessionId = typeof req.query?.sessionId === "string" ? req.query.sessionId.trim() : "";

  const sessions = await AcademicSession.find({ schoolId }).sort({ startDate: -1 }).lean();
  const activeSession = requestedSessionId
    ? sessions.find((s) => s.id === requestedSessionId)
    : (sessions.find((s) => s.isCurrent) ?? sessions[0]);

  const [feedHolidays, existing] = await Promise.all([
    fetchGoogleHolidays({ source, customUrl }),
    SchoolCalendarEvent.find({
      schoolId,
      kind: "holiday",
      ...(activeSession ? { sessionId: activeSession.id } : {}),
    })
      .select("eventDate title")
      .lean(),
  ]);

  const existingKeys = new Set(existing.map((e) => `${e.eventDate}::${e.title.trim().toLowerCase()}`));
  const startBound = activeSession?.startDate || `${new Date().getFullYear()}-01-01`;
  const endBound = activeSession?.endDate || `${new Date().getFullYear() + 1}-12-31`;

  const holidays = feedHolidays
    .filter((h) => h.eventDate >= startBound && h.eventDate <= endBound)
    .map((h) => ({
      ...h,
      alreadyAdded: existingKeys.has(`${h.eventDate}::${h.title.trim().toLowerCase()}`),
    }));

  res.set("Cache-Control", "no-store").json({
    session: activeSession ? { id: activeSession.id, name: activeSession.name, startDate: activeSession.startDate, endDate: activeSession.endDate } : null,
    presets: Object.values(GOOGLE_HOLIDAY_PRESETS).map(({ id, label }) => ({ id, label })),
    holidays,
  });
}

export async function importGoogleHolidays(req, res) {
  const { schoolId, appUserId } = req.actor;
  const { sessionId, holidays = [] } = req.body ?? {};
  if (!Array.isArray(holidays) || !holidays.length) {
    throw new AppError(400, "VALIDATION_ERROR", "Select at least one holiday to import.");
  }
  if (holidays.length > 200) {
    throw new AppError(400, "VALIDATION_ERROR", "Import up to 200 holidays at a time.");
  }

  const result = await withMongoTransaction(async (session) => {
    const sess = sessionId
      ? await AcademicSession.findOne({ id: String(sessionId), schoolId, status: { $ne: "closed" } }, null, { session }).lean()
      : await AcademicSession.findOne({ schoolId, status: { $ne: "closed" } }, null, { session }).sort({ isCurrent: -1, startDate: -1 }).lean();
    if (!sess) {
      throw new AppError(409, "INVALID_SESSION", "Select an open academic session to import holidays.");
    }

    const existing = await SchoolCalendarEvent.find({ schoolId, sessionId: sess.id, kind: "holiday" })
      .select("eventDate title")
      .session(session)
      .lean();
    const seen = new Set(existing.map((e) => `${e.eventDate}::${e.title.trim().toLowerCase()}`));

    const toInsert = [];
    for (const h of holidays) {
      const title = typeof h?.title === "string" ? h.title.trim().slice(0, 160) : "";
      const eventDate = typeof h?.eventDate === "string" ? h.eventDate.trim() : "";
      const endDate = typeof h?.endDate === "string" && h.endDate.trim() ? h.endDate.trim() : null;
      if (!title || !ISO_DATE_RE.test(eventDate)) continue;
      if (endDate && (!ISO_DATE_RE.test(endDate) || endDate < eventDate)) continue;
      const key = `${eventDate}::${title.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      toInsert.push({
        schoolId,
        sessionId: sess.id,
        title,
        kind: "holiday",
        eventDate,
        endDate: endDate && endDate !== eventDate ? endDate : null,
        startsAt: null,
        endsAt: null,
        description: typeof h?.description === "string" ? h.description.trim().slice(0, 400) : "Imported from Google Calendar",
        sectionId: null,
        teacherId: null,
        roomId: null,
        visibleToStudents: true,
        createdBy: appUserId,
        createdAt: new Date(),
      });
    }

    if (!toInsert.length) return { importedCount: 0, skippedCount: holidays.length };
    for (const row of toInsert) {
      row.id = await nextId("school_calendar_events", session);
    }
    await SchoolCalendarEvent.insertMany(toInsert, { session });
    return { importedCount: toInsert.length, skippedCount: holidays.length - toInsert.length };
  });

  res.status(201).json(result);
}

export async function toggleSchoolHoliday(req, res) {
  const { schoolId, appUserId } = req.actor;
  const { sessionId, date, holiday, title } = req.body ?? {};
  if (!ISO_DATE_RE.test(String(date ?? "")) || typeof holiday !== "boolean") {
    throw new AppError(400, "INVALID_HOLIDAY", "Choose a valid date and holiday setting.");
  }

  const result = await withMongoTransaction(async (session) => {
    const academicSession = sessionId
      ? await AcademicSession.findOne({ id: String(sessionId), schoolId, status: { $ne: "closed" } }, null, { session }).lean()
      : await AcademicSession.findOne({ schoolId, status: { $ne: "closed" } }, null, { session }).sort({ isCurrent: -1, startDate: -1 }).lean();
    if (!academicSession || date < academicSession.startDate || date > academicSession.endDate) {
      throw new AppError(409, "INVALID_SESSION_DATE", "The date must be inside an open academic session.");
    }

    const matches = await SchoolCalendarEvent.find({
      schoolId,
      sessionId: academicSession.id,
      kind: "holiday",
      eventDate: { $lte: date },
      $or: [
        { endDate: { $gte: date } },
        { endDate: null, eventDate: date },
      ],
    }).session(session);

    if (holiday) {
      if (matches.length) return { holiday: true, changed: false };
      const id = await nextId("school_calendar_events", session);
      await SchoolCalendarEvent.create([{
        id,
        schoolId,
        sessionId: academicSession.id,
        title: typeof title === "string" && title.trim() ? title.trim().slice(0, 160) : "School holiday",
        kind: "holiday",
        eventDate: date,
        endDate: null,
        startsAt: null,
        endsAt: null,
        description: "Marked by school administration",
        sectionId: null,
        teacherId: null,
        roomId: null,
        visibleToStudents: true,
        createdBy: appUserId,
        createdAt: new Date(),
      }], { session });
      return { holiday: true, changed: true };
    }

    for (const event of matches) {
      const start = event.eventDate;
      const end = event.endDate || event.eventDate;
      if (start === date && end === date) {
        await SchoolCalendarEvent.deleteOne({ _id: event._id }, { session });
      } else if (start === date) {
        event.eventDate = addCalendarDays(date, 1);
        await event.save({ session });
      } else if (end === date) {
        event.endDate = start === addCalendarDays(date, -1) ? null : addCalendarDays(date, -1);
        await event.save({ session });
      } else {
        event.endDate = addCalendarDays(date, -1);
        await event.save({ session });
        const id = await nextId("school_calendar_events", session);
        await SchoolCalendarEvent.create([{
          id,
          schoolId,
          sessionId: academicSession.id,
          title: event.title,
          kind: "holiday",
          eventDate: addCalendarDays(date, 1),
          endDate: end,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
          description: event.description,
          sectionId: event.sectionId,
          teacherId: event.teacherId,
          roomId: event.roomId,
          visibleToStudents: event.visibleToStudents,
          createdBy: appUserId,
          createdAt: new Date(),
        }], { session });
      }
    }
    return { holiday: false, changed: matches.length > 0 };
  });
  res.json(result);
}

export async function resetSchoolHolidays(req, res) {
  const { schoolId } = req.actor;
  const requestedSessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
  const sessions = await AcademicSession.find({ schoolId, status: { $ne: "closed" } }).sort({ isCurrent: -1, startDate: -1 }).lean();
  const session = requestedSessionId ? sessions.find((item) => item.id === requestedSessionId) : sessions[0];
  if (!session) throw new AppError(409, "INVALID_SESSION", "Select an open academic session.");
  const result = await SchoolCalendarEvent.deleteMany({ schoolId, sessionId: session.id, kind: "holiday" });
  res.json({ sessionId: session.id, removedCount: result.deletedCount ?? 0 });
}

export async function createCalendarEvent(req, res) {
  const schoolId = req.actor.schoolId;
  const { sessionId, title, date, endDate, kind, startsAt, endsAt, description, sectionId, teacherId, roomId } =
    req.body ?? {};
  const cleanEnd = endDate && String(endDate).trim() ? String(endDate).trim() : null;
  if (
    !ISO_DATE_RE.test(String(date ?? "")) ||
    (cleanEnd && (!ISO_DATE_RE.test(cleanEnd) || cleanEnd < String(date))) ||
    typeof title !== "string" ||
    !title.trim() ||
    !CALENDAR_KINDS.includes(kind)
  ) {
    throw new AppError(400, "INVALID_EVENT", "Enter a title, valid event type, and valid date range.");
  }

  const event = await withMongoTransaction(async (session) => {
    const sess = sessionId
      ? await AcademicSession.findOne({ id: String(sessionId), schoolId, status: { $ne: "closed" } }, null, { session }).lean()
      : await AcademicSession.findOne({ schoolId, status: { $ne: "closed" } }, null, { session }).sort({ isCurrent: -1, startDate: -1 }).lean();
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
          title: title.trim().slice(0, 160),
          kind,
          eventDate: String(date),
          endDate: cleanEnd && cleanEnd !== String(date) ? cleanEnd : null,
          startsAt: startsAt ? String(startsAt).trim() : null,
          endsAt: endsAt ? String(endsAt).trim() : null,
          description: typeof description === "string" ? description.trim().slice(0, 1000) : "",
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
    return formatCalendarEvent(created.toObject());
  });

  res.status(201).json({ event });
}

export async function updateCalendarEvent(req, res) {
  const { schoolId } = req.actor;
  const doc = await SchoolCalendarEvent.findOne({ schoolId, id: req.params.id });
  if (!doc) throw new AppError(404, "EVENT_NOT_FOUND", "Calendar event not found.");

  const { title, date, endDate, kind, startsAt, endsAt, description, visibleToStudents } = req.body ?? {};
  if (title !== undefined) {
    if (typeof title !== "string" || !title.trim()) {
      throw new AppError(400, "INVALID_EVENT", "Title is required.");
    }
    doc.title = title.trim().slice(0, 160);
  }
  if (kind !== undefined) {
    if (!CALENDAR_KINDS.includes(kind)) {
      throw new AppError(400, "INVALID_EVENT", "Invalid event type.");
    }
    doc.kind = kind;
  }
  if (date !== undefined) {
    if (!ISO_DATE_RE.test(String(date))) {
      throw new AppError(400, "INVALID_EVENT", "Enter a valid start date.");
    }
    doc.eventDate = String(date);
  }
  if (endDate !== undefined) {
    const cleanEnd = endDate && String(endDate).trim() ? String(endDate).trim() : null;
    if (cleanEnd && (!ISO_DATE_RE.test(cleanEnd) || cleanEnd < doc.eventDate)) {
      throw new AppError(400, "INVALID_EVENT", "End date must be on or after the start date.");
    }
    doc.endDate = cleanEnd && cleanEnd !== doc.eventDate ? cleanEnd : null;
  } else if (doc.endDate && doc.endDate < doc.eventDate) {
    doc.endDate = null;
  }
  if (startsAt !== undefined) doc.startsAt = startsAt ? String(startsAt).trim() : null;
  if (endsAt !== undefined) doc.endsAt = endsAt ? String(endsAt).trim() : null;
  if (description !== undefined) {
    doc.description = typeof description === "string" ? description.trim().slice(0, 1000) : "";
  }
  if (visibleToStudents !== undefined) doc.visibleToStudents = Boolean(visibleToStudents);

  await doc.save();
  res.json({ event: formatCalendarEvent(doc.toObject()) });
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
