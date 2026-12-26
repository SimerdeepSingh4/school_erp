import {
  AcademicSession,
  AssessmentRecommendation,
  AuditEvent,
  ProgressionExecution,
  ReleasedProgressionOutcome,
  SchoolClass,
  SchoolServicePolicy,
  Section,
  StaffIdentity,
  Student,
  StudentEnrolment,
  StudentPlacement,
  TeacherAssignment,
} from "../models/index.js";
import { nextId, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";

function assertNonEmpty(raw, field) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} is required.`, [
      { field, message: "Must be a non-empty string." },
    ]);
  }
  return value;
}

export async function submitRecommendation(req, res) {
  const schoolId = req.actor.schoolId;
  const enrolmentId = assertNonEmpty(String(req.body?.enrolmentId ?? ""), "enrolmentId");
  const decision = assertNonEmpty(req.body?.decision, "decision");
  const evidence = assertNonEmpty(req.body?.evidence, "evidence");
  if (!["promote", "retain"].includes(decision) || evidence.length > 1500) {
    throw new AppError(400, "INVALID_EVIDENCE", "Provide valid decision and evidence.");
  }

  const enrolment = await StudentEnrolment.findOne({
    id: enrolmentId,
    schoolId,
    status: "active",
  }).lean();
  if (!enrolment) {
    throw new AppError(403, "ASSIGNMENT_REQUIRED", "Active enrolment not found.");
  }

  const staff = await StaffIdentity.findOne({
    schoolId,
    appUserId: req.actor.appUserId,
    isActive: true,
  }).lean();
  if (!staff) {
    throw new AppError(403, "ASSIGNMENT_REQUIRED", "Active staff identity required.");
  }

  const assignment = await TeacherAssignment.findOne({
    schoolId,
    staffIdentityId: staff.id,
    academicSessionId: enrolment.academicSessionId,
    sectionId: enrolment.sectionId,
    isActive: true,
  }).lean();
  if (!assignment) {
    throw new AppError(
      403,
      "ASSIGNMENT_REQUIRED",
      "Teacher assignment to this section is required.",
    );
  }

  const id = await nextId("assessment_recommendations");
  const rec = await AssessmentRecommendation.create({
    id,
    schoolId,
    enrolmentId,
    decision,
    evidence,
    submittedBy: req.actor.appUserId,
    createdAt: new Date(),
  });

  res.status(201).json({ id: rec.id, recommendation: rec.toObject() });
}

export async function listRecommendations(req, res) {
  const schoolId = req.actor.schoolId;
  const recs = await AssessmentRecommendation.find({ schoolId }).sort({ id: -1 }).limit(200).lean();
  const enrolmentIds = recs.map((r) => r.enrolmentId);
  const enrolments = enrolmentIds.length
    ? await StudentEnrolment.find({ schoolId, id: { $in: enrolmentIds } }).lean()
    : [];
  const enrMap = new Map(enrolments.map((e) => [e.id, e]));
  const studentIds = enrolments.map((e) => e.studentId);
  const students = studentIds.length
    ? await Student.find({ schoolId, id: { $in: studentIds } }).lean()
    : [];
  const stuMap = new Map(students.map((s) => [s.id, s]));

  const filtered = recs.filter((r) => {
    if (!req.query?.sessionId) return true;
    const enr = enrMap.get(r.enrolmentId);
    return enr && enr.academicSessionId === String(req.query.sessionId).trim();
  });

  res.json({
    rows: filtered.map((r) => {
      const enr = enrMap.get(r.enrolmentId);
      const stu = enr ? stuMap.get(enr.studentId) : null;
      return {
        ...r,
        released_by: r.releasedBy ?? null,
        full_name: stu?.fullName ?? null,
        admission_number: stu?.admissionNumber ?? null,
      };
    }),
  });
}

export async function releaseRecommendation(req, res) {
  const schoolId = req.actor.schoolId;
  const recId = assertNonEmpty(String(req.params?.id ?? ""), "id");

  await withMongoTransaction(async (session) => {
    const rec = await AssessmentRecommendation.findOne({ id: recId, schoolId }, null, { session });
    if (!rec) throw new AppError(409, "PROGRESSION_CONFLICT", "Recommendation not found.");
    if (rec.releasedBy) return;
    if (rec.submittedBy === req.actor.appUserId) {
      throw new AppError(
        409,
        "PROGRESSION_CONFLICT",
        "An independent Principal must review the recommendation.",
      );
    }

    const latest = await ReleasedProgressionOutcome.findOne(
      { schoolId, enrolmentId: rec.enrolmentId },
      null,
      { session, sort: { version: -1 } },
    ).lean();
    const version = (latest?.version ?? 0) + 1;
    const outcomeId = await nextId("released_progression_outcomes", session);
    const now = new Date();

    await ReleasedProgressionOutcome.create(
      [
        {
          id: outcomeId,
          schoolId,
          enrolmentId: rec.enrolmentId,
          decision: rec.decision,
          version,
          recommendationId: rec.id,
          releasedAt: now,
        },
      ],
      { session },
    );

    rec.releasedBy = req.actor.appUserId;
    await rec.save({ session });

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "assessment.released",
          targetType: "recommendation",
          targetId: rec.id,
          metadata: { outcomeId, version, decision: rec.decision },
          createdAt: now,
        },
      ],
      { session },
    );
  });

  res.json({ released: true });
}

export async function executeProgression(req, res) {
  const schoolId = req.actor.schoolId;
  const { mode, sourceSessionId, rows, startsOn } = req.body ?? {};
  let { targetSessionId, targetClassId, targetSectionId } = req.body ?? {};
  const resolvedSectionId = String(targetSectionId ?? req.body?.sectionId ?? "").trim();

  if (mode === "preview") {
    const srcSessionId = assertNonEmpty(String(sourceSessionId ?? ""), "sourceSessionId");
    const afterId = Number(req.body?.afterId || 0);
    const destSection = resolvedSectionId
      ? await Section.findOne({ id: resolvedSectionId, schoolId }).lean()
      : null;
    if (resolvedSectionId && !destSection) {
      throw new AppError(404, "SECTION_NOT_FOUND", "Target section not found.");
    }
    const occupied = destSection
      ? await StudentPlacement.countDocuments({
          schoolId,
          sessionId: destSection.academicSessionId,
          classId: destSection.classId,
          sectionId: destSection.id,
          endsBefore: null,
        })
      : 0;
    const srcEnrolments = await StudentEnrolment.find({
      schoolId,
      academicSessionId: srcSessionId,
      status: "active",
    })
      .sort({ id: 1 })
      .lean();
    const paginated = afterId
      ? srcEnrolments.filter((e) => Number(e.id) > afterId || String(e.id) > String(afterId)).slice(0, 100)
      : srcEnrolments.slice(0, 100);
    const enrolmentIds = paginated.map((e) => e.id);
    const studentIds = [...new Set(paginated.map((e) => e.studentId))];
    const classIds = [...new Set(paginated.map((e) => e.classId))];
    const sectionIds = [...new Set(paginated.map((e) => e.sectionId))];
    const [outcomes, executions, students, classes, sections, policy] = await Promise.all([
      enrolmentIds.length
        ? ReleasedProgressionOutcome.find({ schoolId, enrolmentId: { $in: enrolmentIds } })
            .sort({ version: -1 })
            .lean()
        : [],
      enrolmentIds.length
        ? ProgressionExecution.find({ schoolId, enrolmentId: { $in: enrolmentIds } }).lean()
        : [],
      studentIds.length ? Student.find({ schoolId, id: { $in: studentIds } }).lean() : [],
      classIds.length ? SchoolClass.find({ schoolId, id: { $in: classIds } }).lean() : [],
      sectionIds.length ? Section.find({ schoolId, id: { $in: sectionIds } }).lean() : [],
      SchoolServicePolicy.findOne({ schoolId }).lean(),
    ]);
    const latestOutcomeByEnrolment = new Map();
    for (const o of outcomes) {
      if (!latestOutcomeByEnrolment.has(o.enrolmentId)) latestOutcomeByEnrolment.set(o.enrolmentId, o);
    }
    const executedSet = new Set(executions.map((e) => e.enrolmentId));
    const studentMap = new Map(students.map((s) => [s.id, s]));
    const classMap = new Map(classes.map((c) => [c.id, c]));
    const sectionMap = new Map(sections.map((s) => [s.id, s]));
    const previewRows = paginated.map((enr) => {
      const stu = studentMap.get(enr.studentId);
      const cls = classMap.get(enr.classId);
      const sec = sectionMap.get(enr.sectionId);
      const outcome = latestOutcomeByEnrolment.get(enr.id);
      const conflict = executedSet.has(enr.id)
        ? "Already progressed"
        : !outcome
          ? "No released outcome"
          : null;
      return {
        id: enr.id,
        student_id: enr.studentId,
        full_name: stu?.fullName ?? null,
        admission_number: stu?.admissionNumber ?? null,
        class: cls?.name ?? "",
        section: sec?.name ?? "",
        decision: outcome?.decision ?? null,
        version: outcome?.version ?? null,
        outcome_id: outcome?.id ?? null,
        conflict,
        approved_by: null,
        reviewed_section: null,
        reviewed_outcome: null,
      };
    });
    const separateApproval = Boolean(policy?.separatePromotionApproval);
    const canExecute = separateApproval
      ? req.actor.roles.includes("principal")
      : req.actor.roles.some((r) => ["admin", "principal"].includes(r));
    return res.json({
      occupied,
      capacity: destSection?.capacity ?? null,
      canApprove: false,
      canExecute,
      separateApproval,
      rows: previewRows,
      enrolments: srcEnrolments,
      outcomes,
    });
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    throw new AppError(400, "VALIDATION_ERROR", "rows must be a non-empty array.");
  }

  const tgtSectionId = assertNonEmpty(resolvedSectionId, "targetSectionId");
  if (!targetSessionId || !targetClassId) {
    const destSection = await Section.findOne({ id: tgtSectionId, schoolId }).lean();
    if (!destSection) throw new AppError(404, "SECTION_NOT_FOUND", "Target section not found.");
    targetSessionId = targetSessionId || destSection.academicSessionId;
    targetClassId = targetClassId || destSection.classId;
  }
  const tgtSessionId = assertNonEmpty(String(targetSessionId ?? ""), "targetSessionId");
  const tgtClassId = assertNonEmpty(String(targetClassId ?? ""), "targetClassId");
  const srcSessionId = assertNonEmpty(String(sourceSessionId ?? ""), "sourceSessionId");
  const effectiveDate =
    typeof startsOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(startsOn)
      ? startsOn
      : new Date().toISOString().slice(0, 10);

  const policy = await SchoolServicePolicy.findOne({ schoolId }).lean();
  if (policy?.separatePromotionApproval && !req.actor.roles.includes("principal")) {
    throw new AppError(
      403,
      "SEPARATE_APPROVAL_REQUIRED",
      "Principal approval is required to execute progression.",
    );
  }

  const executed = await withMongoTransaction(async (session) => {
    const tgtSession = await AcademicSession.findOne({ id: tgtSessionId, schoolId }, null, {
      session,
    }).lean();
    if (!tgtSession) throw new AppError(404, "SESSION_NOT_FOUND", "Target session not found.");

    const tgtSection = await Section.findOneAndUpdate(
      {
        id: tgtSectionId,
        schoolId,
        academicSessionId: tgtSessionId,
        classId: tgtClassId,
      },
      { $inc: { occupancyLockVersion: 1 } },
      { session, returnDocument: "after" },
    ).lean();
    if (!tgtSection) throw new AppError(404, "SECTION_NOT_FOUND", "Target section not found.");

    if (tgtSection.capacity !== null && tgtSection.capacity !== undefined) {
      const currentOccupancy = await StudentPlacement.countDocuments(
        {
          schoolId,
          sessionId: tgtSessionId,
          classId: tgtClassId,
          sectionId: tgtSectionId,
          endsBefore: null,
        },
        { session },
      );
      if (currentOccupancy + rows.length > tgtSection.capacity) {
        throw new AppError(
          409,
          "SECTION_FULL",
          `Target section capacity (${tgtSection.capacity}) exceeded.`,
        );
      }
    }

    const results = [];
    const now = new Date();
    for (const row of rows) {
      const enrolmentId = assertNonEmpty(String(row?.id ?? ""), "rows[].id");
      const outcomeId = assertNonEmpty(String(row?.outcomeId ?? ""), "rows[].outcomeId");

      const existingExec = await ProgressionExecution.findOne({ schoolId, enrolmentId }, null, {
        session,
      }).lean();
      if (existingExec) {
        throw new AppError(
          409,
          "ALREADY_PROGRESSED",
          `Enrolment ${enrolmentId} already progressed.`,
        );
      }

      const srcEnrolment = await StudentEnrolment.findOne(
        { id: enrolmentId, schoolId, academicSessionId: srcSessionId, status: "active" },
        null,
        { session },
      ).lean();
      if (!srcEnrolment) {
        throw new AppError(
          404,
          "ENROLMENT_NOT_FOUND",
          `Source enrolment ${enrolmentId} not found.`,
        );
      }

      const outcome = await ReleasedProgressionOutcome.findOne(
        { id: outcomeId, schoolId, enrolmentId },
        null,
        { session },
      ).lean();
      if (!outcome) {
        throw new AppError(409, "OUTCOME_REQUIRED", `Released outcome ${outcomeId} not found.`);
      }

      const newEnrolmentId = await nextId("student_enrolments", session);
      await StudentEnrolment.create(
        [
          {
            id: newEnrolmentId,
            schoolId,
            studentId: srcEnrolment.studentId,
            applicationId: null,
            academicSessionId: tgtSessionId,
            classId: tgtClassId,
            sectionId: tgtSectionId,
            status: "active",
            enrolledAt: now,
            updatedAt: now,
          },
        ],
        { session },
      );

      const newPlacementId = await nextId("student_placements", session);
      await StudentPlacement.create(
        [
          {
            id: newPlacementId,
            schoolId,
            enrolmentId: newEnrolmentId,
            sessionId: tgtSessionId,
            classId: tgtClassId,
            sectionId: tgtSectionId,
            startsOn: effectiveDate,
            endsBefore: null,
            reason: outcome.decision,
            actorId: req.actor.appUserId,
          },
        ],
        { session },
      );

      const execId = await nextId("progression_executions", session);
      const [execDoc] = await ProgressionExecution.create(
        [
          {
            id: execId,
            schoolId,
            sourceSessionId: srcSessionId,
            targetSessionId: tgtSessionId,
            targetClassId: tgtClassId,
            targetSectionId: tgtSectionId,
            enrolmentId,
            studentId: srcEnrolment.studentId,
            outcomeId,
            decision: outcome.decision,
            executedBy: req.actor.appUserId,
            createdAt: now,
          },
        ],
        { session },
      );
      results.push(execDoc.toObject());
    }

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "progression.executed",
          targetType: "academic_session",
          targetId: tgtSessionId,
          metadata: {
            count: results.length,
            targetClassId: tgtClassId,
            targetSectionId: tgtSectionId,
          },
          createdAt: now,
        },
      ],
      { session },
    );

    return results;
  });

  res.status(201).json({
    executed: executed.length,
    items: executed,
    rows: executed.map((e) => ({ id: e.enrolmentId, enrolmentId: e.enrolmentId })),
  });
}
