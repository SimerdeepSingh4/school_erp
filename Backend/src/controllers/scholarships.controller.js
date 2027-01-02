import { randomUUID } from "node:crypto";
import { AppError } from "../middleware/requestContext.js";
import {
  ScholarshipAward,
  ScholarshipTier,
  SchoolClass,
  Section,
  Student,
  StudentPlacement,
} from "../models/index.js";

const TIER_TYPES = ["merit", "need", "sports", "sibling", "staff_ward", "sponsored", "government", "other"];
const AWARD_STATUSES = ["active", "pending_renewal", "renewed", "suspended", "expired"];

function cleanStr(v, max = 200) {
  return v === undefined || v === null ? "" : String(v).trim().slice(0, max);
}

function cleanNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : fallback;
}

export async function getScholarshipSummary(req, res) {
  const schoolId = req.actor.schoolId;
  const [tiers, awards] = await Promise.all([
    ScholarshipTier.find({ schoolId }).lean(),
    ScholarshipAward.find({ schoolId }).lean(),
  ]);

  const activeTiers = tiers.filter((t) => t.isActive);
  const totalBudget = activeTiers.reduce((s, t) => s + (Number(t.annualBudget) || 0), 0);
  const activeAwards = awards.filter((a) => ["active", "renewed"].includes(a.status));
  const committedAmount = activeAwards.reduce((s, a) => s + (Number(a.annualAwardAmount) || 0), 0);
  const pendingRenewals = awards.filter((a) => a.status === "pending_renewal").length;

  const utilizationByTier = new Map();
  for (const a of activeAwards) {
    utilizationByTier.set(a.tierId, (utilizationByTier.get(a.tierId) || 0) + (Number(a.annualAwardAmount) || 0));
  }

  res.json({
    kpis: {
      activeTiers: activeTiers.length,
      awardedStudents: activeAwards.length,
      committedAmount,
      totalBudget,
      pendingRenewals,
    },
    tiers: tiers.map((t) => ({
      ...t,
      utilizedAmount: utilizationByTier.get(t.id) || 0,
    })),
    awards,
  });
}

export async function listScholarshipTiers(req, res) {
  const tiers = await ScholarshipTier.find({ schoolId: req.actor.schoolId }).sort({ createdAt: -1 }).lean();
  res.json({ tiers });
}

export async function createScholarshipTier(req, res) {
  const schoolId = req.actor.schoolId;
  const b = req.body ?? {};
  const name = cleanStr(b.name, 120);
  const code = cleanStr(b.code, 24).toUpperCase() || `SCH-${randomUUID().slice(0, 6).toUpperCase()}`;
  const type = TIER_TYPES.includes(b.type) ? b.type : "merit";
  const discountType = b.discountType === "fixed" ? "fixed" : "percentage";
  const discountValue = cleanNum(b.discountValue);

  if (!name) throw new AppError(400, "VALIDATION_ERROR", "Scholarship tier name is required.");
  if (discountValue <= 0) throw new AppError(400, "VALIDATION_ERROR", "Enter a positive discount value.");
  if (discountType === "percentage" && discountValue > 100) {
    throw new AppError(400, "VALIDATION_ERROR", "Percentage discount cannot exceed 100%.");
  }

  const rc = b.renewalCriteria || {};
  const tier = await ScholarshipTier.create({
    id: randomUUID(),
    schoolId,
    name,
    code,
    type,
    description: cleanStr(b.description, 400),
    discountType,
    discountValue,
    maxAnnualAmount: cleanNum(b.maxAnnualAmount),
    sponsorName: cleanStr(b.sponsorName, 120),
    sponsorContact: cleanStr(b.sponsorContact, 120),
    annualBudget: cleanNum(b.annualBudget),
    applicableTo: cleanStr(b.applicableTo, 120) || "Tuition Fee",
    renewalCriteria: {
      minAttendancePercent: Math.min(100, cleanNum(rc.minAttendancePercent, 75)),
      minExamPercent: Math.min(100, cleanNum(rc.minExamPercent, 60)),
      requireNoDisciplinaryAction: rc.requireNoDisciplinaryAction !== false,
      reviewFrequency: ["annual", "semi_annual", "termly"].includes(rc.reviewFrequency)
        ? rc.reviewFrequency
        : "annual",
    },
    isActive: b.isActive !== false,
    createdBy: req.actor.appUserId,
  });

  res.status(201).json({ tier });
}

export async function updateScholarshipTier(req, res) {
  const schoolId = req.actor.schoolId;
  const b = req.body ?? {};
  const existing = await ScholarshipTier.findOne({ schoolId, id: req.params.id }).lean();
  if (!existing) throw new AppError(404, "TIER_NOT_FOUND", "Scholarship tier not found.");

  const updates = { updatedAt: new Date() };
  if (b.name !== undefined) updates.name = cleanStr(b.name, 120) || existing.name;
  if (b.type !== undefined && TIER_TYPES.includes(b.type)) updates.type = b.type;
  if (b.description !== undefined) updates.description = cleanStr(b.description, 400);
  if (b.discountType !== undefined) updates.discountType = b.discountType === "fixed" ? "fixed" : "percentage";
  if (b.discountValue !== undefined) {
    const val = cleanNum(b.discountValue);
    const dtype = updates.discountType || existing.discountType;
    if (dtype === "percentage" && val > 100) {
      throw new AppError(400, "VALIDATION_ERROR", "Percentage discount cannot exceed 100%.");
    }
    updates.discountValue = val;
  }
  if (b.maxAnnualAmount !== undefined) updates.maxAnnualAmount = cleanNum(b.maxAnnualAmount);
  if (b.sponsorName !== undefined) updates.sponsorName = cleanStr(b.sponsorName, 120);
  if (b.sponsorContact !== undefined) updates.sponsorContact = cleanStr(b.sponsorContact, 120);
  if (b.annualBudget !== undefined) updates.annualBudget = cleanNum(b.annualBudget);
  if (b.applicableTo !== undefined) updates.applicableTo = cleanStr(b.applicableTo, 120);
  if (b.isActive !== undefined) updates.isActive = Boolean(b.isActive);
  if (b.renewalCriteria && typeof b.renewalCriteria === "object") {
    updates.renewalCriteria = {
      ...existing.renewalCriteria,
      minAttendancePercent: Math.min(100, cleanNum(b.renewalCriteria.minAttendancePercent, existing.renewalCriteria?.minAttendancePercent ?? 75)),
      minExamPercent: Math.min(100, cleanNum(b.renewalCriteria.minExamPercent, existing.renewalCriteria?.minExamPercent ?? 60)),
      requireNoDisciplinaryAction: b.renewalCriteria.requireNoDisciplinaryAction !== false,
      reviewFrequency: ["annual", "semi_annual", "termly"].includes(b.renewalCriteria.reviewFrequency)
        ? b.renewalCriteria.reviewFrequency
        : existing.renewalCriteria?.reviewFrequency || "annual",
    };
  }

  const tier = await ScholarshipTier.findOneAndUpdate(
    { schoolId, id: req.params.id },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();

  res.json({ tier });
}

export async function deleteScholarshipTier(req, res) {
  const schoolId = req.actor.schoolId;
  const activeCount = await ScholarshipAward.countDocuments({
    schoolId,
    tierId: req.params.id,
    status: { $in: ["active", "renewed", "pending_renewal"] },
  });
  if (activeCount > 0) {
    throw new AppError(409, "TIER_IN_USE", "Cannot delete a tier with active or pending student awards.");
  }
  const deleted = await ScholarshipTier.findOneAndDelete({ schoolId, id: req.params.id }).lean();
  if (!deleted) throw new AppError(404, "TIER_NOT_FOUND", "Scholarship tier not found.");
  res.json({ deleted: true });
}

export async function listScholarshipStudents(req, res) {
  const schoolId = req.actor.schoolId;
  const q = cleanStr(req.query.q, 80).toLowerCase();
  const [students, placements, classes, sections] = await Promise.all([
    Student.find({ schoolId }).limit(200).lean(),
    StudentPlacement.find({ schoolId, endsBefore: null }).lean(),
    SchoolClass.find({ schoolId }).lean(),
    Section.find({ schoolId }).lean(),
  ]);
  const placementMap = new Map(placements.map((p) => [p.studentId, p]));
  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const sectionMap = new Map(sections.map((s) => [s.id, s.name]));

  const list = students
    .map((s) => {
      const p = placementMap.get(s.id);
      return {
        id: s.id,
        fullName: s.fullName,
        admissionNumber: s.admissionNumber,
        className: p ? classMap.get(p.classId) || "" : "",
        sectionName: p ? sectionMap.get(p.sectionId) || "" : "",
      };
    })
    .filter(
      (s) =>
        !q ||
        s.fullName.toLowerCase().includes(q) ||
        s.admissionNumber.toLowerCase().includes(q),
    )
    .sort((a, b) => a.fullName.localeCompare(b.fullName));

  res.json({ students: list });
}

export async function createScholarshipAward(req, res) {
  const schoolId = req.actor.schoolId;
  const b = req.body ?? {};
  const tierId = cleanStr(b.tierId, 80);
  const studentId = cleanStr(b.studentId, 80);
  const validFrom = cleanStr(b.validFrom, 20) || new Date().toISOString().slice(0, 10);
  const validTo = cleanStr(b.validTo, 20);
  const annualAwardAmount = cleanNum(b.annualAwardAmount);

  if (!tierId || !studentId || !validTo) {
    throw new AppError(400, "VALIDATION_ERROR", "Select a scholarship tier, student, and validity end date.");
  }
  if (annualAwardAmount <= 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Enter a positive annual award amount.");
  }

  const [tier, student, placement] = await Promise.all([
    ScholarshipTier.findOne({ schoolId, id: tierId }).lean(),
    Student.findOne({ schoolId, id: studentId }).lean(),
    StudentPlacement.findOne({ schoolId, studentId, endsBefore: null }).lean(),
  ]);
  if (!tier) throw new AppError(404, "TIER_NOT_FOUND", "Scholarship tier not found.");
  if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");
  const sessionId = cleanStr(b.sessionId, 80) || placement?.sessionId || "";
  const duplicateAward = await ScholarshipAward.exists({
    schoolId,
    studentId: student.id,
    tierId: tier.id,
    sessionId,
    status: { $in: ["active", "renewed"] },
  });
  if (duplicateAward) {
    throw new AppError(409, "SCHOLARSHIP_ALREADY_AWARDED", "This student already has an active or renewed award for this scholarship tier in the selected session. Review the existing award instead of granting it again.");
  }

  const [klass, section] = placement
    ? await Promise.all([
        SchoolClass.findOne({ schoolId, id: placement.classId }).lean(),
        Section.findOne({ schoolId, id: placement.sectionId }).lean(),
      ])
    : [null, null];

  if (tier.annualBudget > 0) {
    const existingAwards = await ScholarshipAward.find({
      schoolId,
      tierId,
      status: { $in: ["active", "renewed"] },
    }).lean();
    const used = existingAwards.reduce((s, a) => s + (Number(a.annualAwardAmount) || 0), 0);
    if (used + annualAwardAmount > tier.annualBudget) {
      throw new AppError(
        409,
        "BUDGET_EXCEEDED",
        `Award exceeds remaining budget for "${tier.name}" (₹${Math.max(0, tier.annualBudget - used).toLocaleString("en-IN")} left).`,
      );
    }
  }

  const award = await ScholarshipAward.create({
    id: randomUUID(),
    schoolId,
    sessionId,
    tierId: tier.id,
    tierName: tier.name,
    tierType: tier.type,
    studentId: student.id,
    studentName: student.fullName,
    admissionNumber: student.admissionNumber,
    className: klass?.name || "",
    sectionName: section?.name || "",
    discountType: tier.discountType,
    discountValue: tier.discountValue,
    annualAwardAmount,
    sponsorName: cleanStr(b.sponsorName, 120) || tier.sponsorName || "",
    status: "active",
    validFrom,
    validTo,
    renewalNotes: cleanStr(b.renewalNotes, 300),
    createdBy: req.actor.appUserId,
  });

  res.status(201).json({ award });
}

export async function updateScholarshipAward(req, res) {
  const schoolId = req.actor.schoolId;
  const b = req.body ?? {};
  const existing = await ScholarshipAward.findOne({ schoolId, id: req.params.id }).lean();
  if (!existing) throw new AppError(404, "AWARD_NOT_FOUND", "Scholarship award not found.");

  const updates = { updatedAt: new Date() };
  if (b.status !== undefined) {
    if (!AWARD_STATUSES.includes(b.status)) {
      throw new AppError(400, "INVALID_STATUS", "Choose a valid scholarship status.");
    }
    if (["active", "renewed"].includes(b.status)) {
      const duplicate = await ScholarshipAward.exists({
        schoolId,
        studentId: existing.studentId,
        tierId: existing.tierId,
        sessionId: existing.sessionId || "",
        id: { $ne: existing.id },
        status: { $in: ["active", "renewed"] },
      });
      if (duplicate) {
        throw new AppError(409, "SCHOLARSHIP_ALREADY_AWARDED", "Another active or renewed award already exists for this student, tier, and session. Resolve the duplicate before renewing this award.");
      }
    }
    updates.status = b.status;
    updates.lastReviewedAt = new Date();
    updates.lastReviewedBy = req.actor.appUserId;
  }
  if (b.renewalNotes !== undefined) updates.renewalNotes = cleanStr(b.renewalNotes, 300);
  if (b.attendanceCheck !== undefined && b.attendanceCheck !== "") {
    updates.attendanceCheck = Math.min(100, cleanNum(b.attendanceCheck));
  }
  if (b.examPercentCheck !== undefined && b.examPercentCheck !== "") {
    updates.examPercentCheck = Math.min(100, cleanNum(b.examPercentCheck));
  }
  if (b.validTo !== undefined) updates.validTo = cleanStr(b.validTo, 20) || existing.validTo;

  const award = await ScholarshipAward.findOneAndUpdate(
    { schoolId, id: req.params.id },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();

  res.json({ award });
}
