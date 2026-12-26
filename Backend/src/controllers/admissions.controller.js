import crypto from "node:crypto";
import bcrypt from "bcrypt";
import {
  AcademicSession,
  AdmissionApplication,
  AdmissionIntake,
  AppUser,
  AuditEvent,
  AuthCredential,
  RoleGrant,
  School,
  SchoolClass,
  Section,
  Student,
  StudentAccess,
  StudentEnrolment,
  StudentPlacement,
} from "../models/index.js";
import { nextId, withMongoTransaction } from "../config/db.js";
import config from "../config/config.js";
import { AppError } from "../middleware/requestContext.js";
import { getSchoolAuthorizationPolicy } from "../policy/schoolAuthorizationPolicy.js";
import { assertScope } from "../policy/authorize.js";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_GENDERS = new Set(["male", "female", "other", "prefer-not-to-say"]);
const ALLOWED_STATUS_UPDATES = new Set([
  "submitted",
  "under_review",
  "documents_pending",
  "test_scheduled",
  "waitlisted",
  "approved",
  "rejected",
  "withdrawn",
]);

function assertNonEmpty(raw, field) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} is required.`, [
      { field, message: "Must be a non-empty string." },
    ]);
  }
  return value;
}

function assertDate(raw, field) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!ISO_DATE_RE.test(value)) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}.`, [
      { field, message: "Must be YYYY-MM-DD." },
    ]);
  }
  return value;
}

function optionalText(raw, field, max = 200) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (value.length > max) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} must be ${max} characters or fewer.`, [
      { field, message: `Maximum ${max} characters.` },
    ]);
  }
  return value || null;
}

function computeSubmissionHash(payload) {
  const normalized = JSON.stringify({
    studentName: payload.studentName,
    dateOfBirth: payload.dateOfBirth,
    gender: payload.gender,
    applyingClass: payload.applyingClass,
    academicSession: payload.academicSession,
    guardianName: payload.guardianName,
    guardianRelationship: payload.guardianRelationship,
    guardianEmail: payload.guardianEmail ?? null,
    guardianPhone: payload.guardianPhone,
    address: payload.address,
    studentMobile: payload.studentMobile ?? null,
    studentEmail: payload.studentEmail ?? null,
    fatherName: payload.fatherName ?? null,
    fatherPhone: payload.fatherPhone ?? null,
    fatherOccupation: payload.fatherOccupation ?? null,
    motherName: payload.motherName ?? null,
    motherPhone: payload.motherPhone ?? null,
    motherOccupation: payload.motherOccupation ?? null,
    permanentAddress: payload.permanentAddress ?? null,
    guardianOccupation: payload.guardianOccupation ?? null,
    category: payload.category ?? null,
    religion: payload.religion ?? null,
    caste: payload.caste ?? null,
    bloodGroup: payload.bloodGroup ?? null,
    previousSchool: payload.previousSchool ?? null,
  });
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

function resolveSchoolId(req) {
  const schoolId = req.actor?.schoolId ?? req.body?.schoolId ?? req.query?.schoolId;
  return assertNonEmpty(schoolId ? String(schoolId) : "", "schoolId");
}

export async function listOptions(req, res) {
  const schoolId = resolveSchoolId(req);
  const [sessions, classes, intakes, sections] = await Promise.all([
    AcademicSession.find({ schoolId, status: { $ne: "closed" } })
      .sort({ startDate: -1 })
      .lean(),
    SchoolClass.find({ schoolId }).sort({ sortOrder: 1, id: 1 }).lean(),
    AdmissionIntake.find({ schoolId, isOpen: true }).lean(),
    Section.find({schoolId}, "id academicSessionId classId name -_id").sort({sortOrder:1,name:1}).lean(),
  ]);

  res.json({ sessions, classes, intakes, sections });
}

export async function listIntakes(req, res) {
  const schoolId = req.actor.schoolId;
  const [intakes, sessions, classes] = await Promise.all([
    AdmissionIntake.find({ schoolId }).lean(),
    AcademicSession.find({ schoolId }).lean(),
    SchoolClass.find({ schoolId }).lean(),
  ]);
  const sessionMap = new Map(sessions.map((s) => [s.id, s]));
  const classMap = new Map(classes.map((c) => [c.id, c]));

  res.json({
    intakes: intakes.map((row) => ({
      ...row,
      session_id: row.sessionId,
      class_id: row.classId,
      session: sessionMap.get(row.sessionId)?.name ?? row.sessionId,
      class: classMap.get(row.classId)?.name ?? row.classId,
      opens_on: row.opensOn,
      closes_on: row.closesOn,
      is_open: row.isOpen,
      required_documents: row.requiredDocuments,
      payment_required: row.paymentRequired,
      principal_required: row.principalRequired,
      test_required: row.testRequired,
    })),
  });
}

export async function upsertIntake(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = assertNonEmpty(String(req.body?.sessionId ?? ""), "sessionId");
  const classId = assertNonEmpty(String(req.body?.classId ?? ""), "classId");
  const opensOn = assertDate(req.body?.opensOn, "opensOn");
  const closesOn = assertDate(req.body?.closesOn, "closesOn");
  const isOpen =
    req.body?.isOpen !== undefined
      ? Boolean(req.body.isOpen)
      : req.body?.open !== undefined
        ? Boolean(req.body.open)
        : true;
  const requiredDocuments =
    typeof req.body?.requiredDocuments === "string"
      ? req.body.requiredDocuments
      : typeof req.body?.documents === "string"
        ? req.body.documents
        : "";
  const paymentRequired = Boolean(req.body?.paymentRequired ?? req.body?.payment);
  const principalRequired = Boolean(req.body?.principalRequired ?? req.body?.principal);
  const testRequired = Boolean(req.body?.testRequired ?? req.body?.test);

  const intake = await AdmissionIntake.findOneAndUpdate(
    { schoolId, sessionId, classId },
    {
      $set: {
        opensOn,
        closesOn,
        isOpen,
        requiredDocuments,
        paymentRequired,
        principalRequired,
        testRequired,
      },
    },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();

  res.json(intake);
}

async function openIntakes(schoolCode) {
  const code = typeof schoolCode === "string" ? schoolCode.trim() : "";
  if (!code) return [];
  const school = await School.findOne({ code }).collation({ locale:"en", strength:2 }).lean();
  if (!school) return [];
  const schoolId = school.id;
  const today = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Kolkata"}).format(new Date());
  const [policies, terms, classes] = await Promise.all([
    AdmissionIntake.find({schoolId,isOpen:true,opensOn:{$lte:today},closesOn:{$gte:today}}).lean(),
    AcademicSession.find({schoolId,status:{$ne:"closed"}}).sort({startDate:1}).lean(),
    SchoolClass.find({schoolId}).sort({sortOrder:1,name:1}).lean(),
  ]);
  const termsById = new Map(terms.map(t=>[t.id,t]));
  const classesById = new Map(classes.map(c=>[c.id,c]));
  return policies.filter(p=>termsById.has(p.sessionId) && classesById.has(p.classId)).map(p=>({
    ...p,session:termsById.get(p.sessionId).name,class:classesById.get(p.classId).name,
  }));
}

export async function publicIntakes(req,res) {
  const choices = await openIntakes(req.body?.schoolCode);
  res.json({intakes: choices.map(p=>({session:p.session,class:p.class,required_documents:p.requiredDocuments,
    payment_required:p.paymentRequired,test_required:p.testRequired}))});
}

export async function submitApplication(req, res) {
  const publicForm = req.path === "/public/applications" || !req.actor;
  let intake;
  if (publicForm) {
    const choices = await openIntakes(req.body?.schoolCode);
    intake = choices.find(p=>p.session === req.body?.academicSession && p.class === req.body?.applyingClass);
    if (!intake) throw new AppError(409, "INTAKE_CLOSED", "This class and session are not open for applications.");
  }
  const schoolId = intake?.schoolId ?? resolveSchoolId(req);
  const respond = (application, deduplicated) => {
    if (publicForm) {
      const { id, applicationReference, status } = application;
      return res.status(201).json({application:{id,applicationReference,status}});
    }
    return res.status(deduplicated ? 200 : 201).json({application,deduplicated});
  };
  const channel = req.actor ? (req.body?.channel === "online" ? "online" : "walk_in") : "online";
  const studentName = assertNonEmpty(req.body?.studentName, "studentName");
  const dateOfBirth = assertDate(req.body?.dateOfBirth, "dateOfBirth");
  const gender = assertNonEmpty(req.body?.gender, "gender");
  if (!ALLOWED_GENDERS.has(gender)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid gender.", [
      { field: "gender", message: "Must be male, female, other, or prefer-not-to-say." },
    ]);
  }
  const applyingClass = assertNonEmpty(req.body?.applyingClass, "applyingClass");
  const academicSession = assertNonEmpty(req.body?.academicSession, "academicSession");
  const guardianName = assertNonEmpty(req.body?.guardianName, "guardianName");
  const guardianRelationship = assertNonEmpty(
    req.body?.guardianRelationship,
    "guardianRelationship",
  );
  const guardianPhone = assertNonEmpty(req.body?.guardianPhone, "guardianPhone");
  const address = assertNonEmpty(req.body?.address, "address");
  const guardianEmail = req.body?.guardianEmail
    ? String(req.body.guardianEmail).trim().toLowerCase()
    : null;
  const notes = req.body?.notes ? String(req.body.notes).trim() : null;
  const studentEmail = optionalText(req.body?.studentEmail, "studentEmail", 254)?.toLowerCase() ?? null;
  if (studentEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(studentEmail)) {
    throw new AppError(400, "VALIDATION_ERROR", "Enter a valid student email address.", [{ field: "studentEmail", message: "Enter a valid email address." }]);
  }
  const studentMobile = optionalText(req.body?.studentMobile, "studentMobile", 40);
  const fatherName = optionalText(req.body?.fatherName, "fatherName");
  const fatherPhone = optionalText(req.body?.fatherPhone, "fatherPhone", 40);
  const fatherOccupation = optionalText(req.body?.fatherOccupation, "fatherOccupation");
  const motherName = optionalText(req.body?.motherName, "motherName");
  const motherPhone = optionalText(req.body?.motherPhone, "motherPhone", 40);
  const motherOccupation = optionalText(req.body?.motherOccupation, "motherOccupation");
  const guardianOccupation = optionalText(req.body?.guardianOccupation, "guardianOccupation");
  const permanentAddress = optionalText(req.body?.permanentAddress, "permanentAddress", 1000);
  const category = optionalText(req.body?.category, "category");
  const religion = optionalText(req.body?.religion, "religion");
  const caste = optionalText(req.body?.caste, "caste");
  const bloodGroup = optionalText(req.body?.bloodGroup, "bloodGroup", 20);
  const previousSchool = optionalText(req.body?.previousSchool, "previousSchool", 500);

  const submissionKey = req.body?.submissionKey ? String(req.body.submissionKey).trim() : null;
  const submissionHash = computeSubmissionHash({
    studentName,
    dateOfBirth,
    gender,
    applyingClass,
    academicSession,
    guardianName,
    guardianRelationship,
    guardianEmail,
    guardianPhone,
    address,
    studentMobile, studentEmail, fatherName, fatherPhone, fatherOccupation,
    motherName, motherPhone, motherOccupation, guardianOccupation, permanentAddress,
    category, religion, caste, bloodGroup, previousSchool,
  });

  if (submissionKey) {
    const existing = await AdmissionApplication.findOne({
      schoolId,
      channel,
      submissionKey,
    }).lean();
    if (existing) {
      if (existing.submissionHash !== submissionHash) {
        throw new AppError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Submission key already exists with a different payload.",
        );
      }
      return respond(existing, true);
    }
  }

  const created = await withMongoTransaction(async (session) => {
    if (submissionKey) {
      const existingInTx = await AdmissionApplication.findOne(
        { schoolId, channel, submissionKey },
        null,
        { session },
      ).lean();
      if (existingInTx) {
        if (existingInTx.submissionHash !== submissionHash) {
          throw new AppError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "Submission key already exists with a different payload.",
          );
        }
        return { application: existingInTx, deduplicated: true };
      }
    }

    const id = await nextId("admission_applications", session);
    const year = new Date().getUTCFullYear();
    const applicationReference = `APP-${year}-${String(id).padStart(5, "0")}`;
    const now = new Date();

    const [doc] = await AdmissionApplication.create(
      [
        {
          id,
          schoolId,
          applicationReference,
          status: "submitted",
          channel,
          submissionKey,
          submissionHash,
          studentName,
          dateOfBirth,
          gender,
          applyingClass,
          academicSession,
          guardianName,
          guardianRelationship,
          guardianEmail,
          guardianPhone,
          address,
          studentMobile, studentEmail, fatherName, fatherPhone, fatherOccupation,
          motherName, motherPhone, motherOccupation, guardianOccupation, permanentAddress,
          category, religion, caste, bloodGroup, previousSchool,
          notes,
          intakeSessionId: intake?.sessionId ?? (req.body?.intakeSessionId ? String(req.body.intakeSessionId).trim() : null),
          intakeClassId: intake?.classId ?? (req.body?.intakeClassId ? String(req.body.intakeClassId).trim() : null),
          receivedBy: req.actor?.appUserId ?? null,
          submittedAt: now,
          updatedAt: now,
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
          actorUserId: req.actor?.appUserId ?? null,
          action: "admission_application.submitted",
          targetType: "admission_application",
          targetId: id,
          metadata: { applicationReference, channel, applyingClass, academicSession },
          createdAt: now,
        },
      ],
      { session },
    );

    return { application: doc.toObject(), deduplicated: false };
  });

  respond(created.application, created.deduplicated);
}

export async function listApplications(req, res) {
  const filter = { schoolId: req.actor.schoolId };
  if (req.query?.status) filter.status = String(req.query.status).trim();
  if (req.query?.channel) filter.channel = String(req.query.channel).trim();
  if (req.query?.q) {
    const q = String(req.query.q).trim();
    filter.$or = [
      { studentName: { $regex: q, $options: "i" } },
      { applicationReference: { $regex: q, $options: "i" } },
      { guardianName: { $regex: q, $options: "i" } },
    ];
  }

  const items = await AdmissionApplication.find(filter).sort({ submittedAt: -1, id: -1 }).lean();
  res.json({ applications: items, items });
}

export async function getApplication(req, res) {
  const applicationId = assertNonEmpty(String(req.params.applicationId ?? ""), "applicationId");
  const app = await AdmissionApplication.findOne({
    id: applicationId,
    schoolId: req.actor.schoolId,
  }).lean();
  if (!app) {
    throw new AppError(404, "APPLICATION_NOT_FOUND", "Admission application not found.");
  }
  res.json({ ...app, application: app });
}

export async function getApplicationReview(req, res) {
  const applicationId = assertNonEmpty(String(req.params.applicationId ?? ""), "applicationId");
  const schoolId = req.actor.schoolId;
  const application = await AdmissionApplication.findOne({ id: applicationId, schoolId }).lean();
  if (!application) {
    throw new AppError(404, "APPLICATION_NOT_FOUND", "Admission application not found.");
  }

  const [matches, events] = await Promise.all([
    AdmissionApplication.find({
      schoolId,
      id: { $ne: applicationId },
      studentName: application.studentName,
      dateOfBirth: application.dateOfBirth,
    })
      .select("applicationReference studentName dateOfBirth status submittedAt")
      .sort({ submittedAt: -1, id: -1 })
      .lean(),
    AuditEvent.find({ schoolId, targetType: "admission_application", targetId: applicationId })
      .sort({ createdAt: 1, id: 1 })
      .lean(),
  ]);

  res.json({
    matches: matches.map((match) => ({
      kind: "Same name and birth date",
      reference: match.applicationReference,
      status: match.status,
      submittedAt: match.submittedAt,
    })),
    history: events.map((event) => ({
      created_at: event.createdAt,
      actor: event.actorUserId || "Public applicant",
      metadata: {
        previous: event.metadata?.previous ?? "",
        status: event.metadata?.status ?? event.action,
        reason: event.metadata?.reason ?? "",
      },
    })),
  });
}

export async function deleteApplication(req, res) {
  const schoolId = req.actor.schoolId;
  const applicationId = assertNonEmpty(String(req.params.applicationId ?? ""), "applicationId");

  await withMongoTransaction(async (session) => {
    const app = await AdmissionApplication.findOne({ id: applicationId, schoolId }, null, {
      session,
    }).lean();
    if (!app) {
      throw new AppError(404, "APPLICATION_NOT_FOUND", "Admission application not found.");
    }
    if (app.status === "enrolled" || app.convertedStudentId) {
      throw new AppError(
        409,
        "ALREADY_ENROLLED",
        "Enrolled applications cannot be deleted.",
      );
    }

    await AdmissionApplication.deleteOne({ id: applicationId, schoolId }, { session });

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "admission_application.deleted",
          targetType: "admission_application",
          targetId: applicationId,
          metadata: {
            applicationReference: app.applicationReference,
            studentName: app.studentName,
          },
          createdAt: new Date(),
        },
      ],
      { session },
    );
  });

  res.json({ deleted: true, id: applicationId });
}

export async function updateApplicationStatus(req, res) {
  const schoolId = req.actor.schoolId;
  const applicationId = assertNonEmpty(String(req.params.applicationId ?? ""), "applicationId");
  const status = assertNonEmpty(req.body?.status, "status");
  if (!ALLOWED_STATUS_UPDATES.has(status)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid application status.");
  }

  const updated = await withMongoTransaction(async (session) => {
    const app = await AdmissionApplication.findOne({ id: applicationId, schoolId }, null, {
      session,
    });
    if (!app) {
      throw new AppError(404, "APPLICATION_NOT_FOUND", "Admission application not found.");
    }
    if (app.status === "enrolled") {
      throw new AppError(
        409,
        "ALREADY_ENROLLED",
        "Enrolled application status cannot be modified.",
      );
    }

    const intake =
      app.intakeSessionId && app.intakeClassId
        ? await AdmissionIntake.findOne(
            { schoolId, sessionId: app.intakeSessionId, classId: app.intakeClassId },
            null,
            { session },
          ).lean()
        : null;

    if (req.body?.markTestCompleted) {
      app.testCompletedBy = req.actor.appUserId;
      app.testCompletedAt = new Date();
    }

    if (status === "approved") {
      if (intake?.principalRequired && !req.actor.roles.includes("principal")) {
        throw new AppError(
          403,
          "PRINCIPAL_APPROVAL_REQUIRED",
          "Principal role is required to approve this intake.",
        );
      }
      if (intake?.testRequired && !app.testCompletedAt) {
        throw new AppError(
          409,
          "TEST_REQUIRED",
          "Admission test completion is required before approval.",
        );
      }
      app.approvedBy = req.actor.appUserId;
      app.approvedAt = new Date();
    }

    if (req.body?.missingItems !== undefined) {
      app.missingItems = req.body.missingItems ? String(req.body.missingItems) : null;
    }
    if (req.body?.notes !== undefined) {
      app.notes = req.body.notes ? String(req.body.notes) : null;
    }

    app.status = status;
    app.updatedAt = new Date();
    await app.save({ session });

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "admission_application.status_updated",
          targetType: "admission_application",
          targetId: app.id,
          metadata: { status },
          createdAt: new Date(),
        },
      ],
      { session },
    );

    return app.toObject();
  });

  res.json({ ...updated, application: updated });
}

export async function enrolApplication(req, res) {
  const schoolId = req.actor.schoolId;
  const authorizationPolicy = await getSchoolAuthorizationPolicy(schoolId);
  if (!authorizationPolicy.admissions.admissionsStaffCanConfirmEnrollment && !req.actor.roles.includes("principal")) {
    throw new AppError(403, "PRINCIPAL_APPROVAL_REQUIRED", "Principal approval is required before enrolment confirmation.");
  }
  const applicationId = assertNonEmpty(String(req.params.applicationId ?? ""), "applicationId");
  const academicSessionId = assertNonEmpty(
    String(req.body?.academicSessionId ?? ""),
    "academicSessionId",
  );
  const classId = assertNonEmpty(String(req.body?.classId ?? ""), "classId");
  const sectionId = assertNonEmpty(String(req.body?.sectionId ?? ""), "sectionId");
  assertScope(req.actor, "academic_session", academicSessionId);
  assertScope(req.actor, "class", classId);
  assertScope(req.actor, "section", sectionId);
  const startsOn = req.body?.startsOn
    ? assertDate(req.body.startsOn, "startsOn")
    : (req.body?.admissionDate ? assertDate(req.body.admissionDate, "admissionDate") : new Date().toISOString().slice(0, 10));
  const admissionDate = req.body?.admissionDate
    ? assertDate(req.body.admissionDate, "admissionDate")
    : startsOn;
  const customPortalEmail = req.body?.portalEmail ? String(req.body.portalEmail).trim().toLowerCase() : "";
  const portalPassword = req.body?.portalPassword
    ? String(req.body.portalPassword)
    : `School@${crypto.randomBytes(3).toString("hex")}`;
  const passwordHash = await bcrypt.hash(portalPassword, config.BCRYPT_COST);

  const result = await withMongoTransaction(async (session) => {
    const app = await AdmissionApplication.findOne({ id: applicationId, schoolId }, null, {
      session,
    });
    if (!app) {
      throw new AppError(404, "APPLICATION_NOT_FOUND", "Admission application not found.");
    }
    if (app.status === "enrolled" || app.convertedStudentId) {
      throw new AppError(
        409,
        "ALREADY_ENROLLED",
        "Admission application has already been converted to an enrolment.",
      );
    }
    if (app.status !== "approved") {
      throw new AppError(
        409,
        "APPLICATION_NOT_APPROVED",
        "Only approved applications can be enrolled.",
      );
    }

    // Lock section document in this transaction so concurrent last-seat enrolments serialize.
    const section = await Section.findOneAndUpdate(
      { id: sectionId, schoolId, academicSessionId, classId },
      { $inc: { occupancyLockVersion: 1 } },
      { session, returnDocument: "after" },
    ).lean();
    if (!section) {
      throw new AppError(
        404,
        "SECTION_NOT_FOUND",
        "Target section not found for the given academicSessionId and classId.",
      );
    }

    const intake = await AdmissionIntake.findOne(
      { schoolId, sessionId: academicSessionId, classId },
      null,
      { session },
    ).lean();
    if (intake) {
      if (!intake.isOpen) {
        throw new AppError(409, "INTAKE_CLOSED", "Admission intake for this class is closed.");
      }
      if (intake.paymentRequired && !req.body?.paymentVerified) {
        throw new AppError(409, "PAYMENT_REQUIRED", "Verified intake payment is required.");
      }
      if (intake.testRequired && !app.testCompletedAt) {
        throw new AppError(
          409,
          "TEST_REQUIRED",
          "Admission test must be completed before enrolment.",
        );
      }
    }

    if (section.capacity !== null && section.capacity !== undefined) {
      const activeCount = await StudentPlacement.countDocuments(
        {
          schoolId,
          sessionId: academicSessionId,
          classId,
          sectionId,
          endsBefore: null,
        },
        { session },
      );
      if (activeCount >= section.capacity) {
        throw new AppError(
          409,
          "SECTION_FULL",
          `Section ${section.name} has reached capacity (${section.capacity}).`,
        );
      }
    }

    const now = new Date();
    const studentId = await nextId("students", session);
    const enrolmentId = await nextId("student_enrolments", session);
    const placementId = await nextId("student_placements", session);
    const admissionNumber = req.body?.admissionNumber
      ? assertNonEmpty(req.body.admissionNumber, "admissionNumber")
      : `ADM-${String(studentId).padStart(5, "0")}`;

    const [student] = await Student.create(
      [
        {
          id: studentId,
          schoolId,
          applicationId: app.id,
          admissionNumber,
          fullName: app.studentName,
          mobile: app.studentMobile ?? null,
          email: app.studentEmail ?? null,
          dateOfBirth: app.dateOfBirth,
          gender: app.gender,
          guardianName: app.guardianName,
          guardianRelationship: app.guardianRelationship,
          guardianEmail: app.guardianEmail,
          guardianPhone: app.guardianPhone,
          address: app.address,
          permanentAddress: app.permanentAddress ?? null,
          fatherName: app.fatherName ?? null,
          fatherPhone: app.fatherPhone ?? null,
          fatherOccupation: app.fatherOccupation ?? null,
          motherName: app.motherName ?? null,
          motherPhone: app.motherPhone ?? null,
          motherOccupation: app.motherOccupation ?? null,
          guardianOccupation: app.guardianOccupation ?? null,
          category: app.category ?? null,
          religion: app.religion ?? null,
          caste: app.caste ?? null,
          bloodGroup: app.bloodGroup ?? null,
          previousSchool: app.previousSchool ?? null,
          admissionDate,
          notes: app.notes,
          createdAt: now,
          updatedAt: now,
        },
      ],
      { session },
    );

    const [enrolment] = await StudentEnrolment.create(
      [
        {
          id: enrolmentId,
          schoolId,
          studentId,
          applicationId: app.id,
          academicSessionId,
          classId,
          sectionId,
          status: "active",
          withdrawnAt: null,
          enrolledAt: now,
          updatedAt: now,
        },
      ],
      { session },
    );

    const [placement] = await StudentPlacement.create(
      [
        {
          id: placementId,
          schoolId,
          enrolmentId,
          sessionId: academicSessionId,
          classId,
          sectionId,
          startsOn,
          endsBefore: null,
          reason: "initial_enrolment",
          endedReason: null,
          actorId: req.actor.appUserId,
        },
      ],
      { session },
    );

    app.status = "enrolled";
    app.academicSessionId = academicSessionId;
    app.classId = classId;
    app.sectionId = sectionId;
    app.convertedStudentId = studentId;
    app.convertedEnrolmentId = enrolmentId;
    app.updatedAt = now;
    await app.save({ session });

    const nameSlug = String(app.studentName || "student")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ".")
      .replace(/^\.+|\.+$/g, "") || "student";
    let portalEmail = customPortalEmail || `${nameSlug}.${studentId}@school.com`;
    const emailTaken = await AuthCredential.exists({ email: portalEmail }).session(session);
    if (emailTaken) {
      portalEmail = `${nameSlug}.${studentId}.${crypto.randomBytes(2).toString("hex")}@school.com`;
    }
    const authSubject = `student:${studentId}`;
    const [credId, appUserId, grantId] = await Promise.all([
      nextId("auth_credentials", session),
      nextId("app_users", session),
      nextId("role_grants", session),
    ]);
    await AuthCredential.create(
      [{ id: credId, subject: authSubject, email: portalEmail, passwordHash, emailVerified: true, createdAt: now, updatedAt: now }],
      { session },
    );
    await AppUser.create(
      [{ id: appUserId, schoolId, neonAuthUserId: authSubject, email: portalEmail, fullName: app.studentName, isActive: true, createdAt: now, updatedAt: now }],
      { session },
    );
    await RoleGrant.create(
      [{ id: grantId, schoolId, appUserId, role: "student", createdAt: now }],
      { session },
    );
    await StudentAccess.findOneAndUpdate(
      { schoolId, studentId },
      { $set: { email: portalEmail, authSubject, verifiedBy: req.actor.appUserId, activatedAt: now, revokedAt: null } },
      { upsert: true, session },
    );

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "admission_application.enrolled",
          targetType: "admission_application",
          targetId: app.id,
          metadata: {
            studentId,
            enrolmentId,
            placementId,
            academicSessionId,
            classId,
            sectionId,
            startsOn,
            admissionDate,
            portalEmail,
          },
          createdAt: now,
        },
      ],
      { session },
    );

    return {
      application: app.toObject(),
      student: student.toObject(),
      enrolment: enrolment.toObject(),
      placement: placement.toObject(),
      portalCredentials: {
        email: portalEmail,
        password: portalPassword,
      },
    };
  });

  res.status(201).json(result);
}

const statusCodeDigest = (code) => crypto.createHash("sha256").update(code).digest("hex");

export async function lookupPublicStatus(req, res) {
  const { reference, accessCode } = req.body || {};
  if (typeof reference !== "string" || typeof accessCode !== "string") {
    throw new AppError(400, "INVALID_LOOKUP", "Enter the reference and private access code.");
  }
  const application = await AdmissionApplication.findOne(
    {
      applicationReference: reference.trim(),
      statusTokenHash: statusCodeDigest(accessCode.trim()),
      statusTokenExpires: { $gt: new Date() },
    },
    "applicationReference status",
  ).lean();
  if (!application) {
    throw new AppError(
      404,
      "LOOKUP_UNAVAILABLE",
      "Check the reference and access code with the school.",
    );
  }
  res
    .set("Cache-Control", "no-store")
    .json({ reference: application.applicationReference, status: application.status });
}

export async function issueStatusAccess(req, res) {
  const { schoolId, appUserId } = req.actor;
  const id = req.params.id;
  if (!/^[1-9]\d{0,17}$/.test(id)) throw new AppError(400, "INVALID_ID", "Invalid application ID.");
  if (req.body?.verified !== true) {
    throw new AppError(
      400,
      "VERIFY_CONTACT",
      "Verify the applicant contact before issuing a code.",
    );
  }
  const code = crypto.randomBytes(24).toString("base64url");
  await withMongoTransaction(async (session) => {
    const result = await AdmissionApplication.updateOne(
      { schoolId, id },
      {
        $set: {
          statusTokenHash: statusCodeDigest(code),
          statusTokenExpires: new Date(Date.now() + 7 * 86400000),
        },
      },
      { session },
    );
    if (!result.matchedCount)
      throw new AppError(404, "APPLICATION_NOT_FOUND", "Application not found.");
    await AuditEvent.create(
      [
        {
          id: await nextId("audit_events", session),
          schoolId,
          actorUserId: appUserId,
          targetId: id,
          targetType: "admission_application",
          action: "admission.status_access_issued",
        },
      ],
      { session },
    );
  });
  res.set("Cache-Control", "no-store").json({ code });
}
