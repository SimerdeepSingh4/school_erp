import { nextId } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AuditEvent,
  InfirmaryVisit,
  Student,
  StudentHealthProfile,
} from "../models/index.js";

const VISIT_TYPES = new Set(["routine", "illness", "injury", "emergency"]);
const BLOOD_GROUPS = new Set(["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]);

function cleanText(raw, field, max = 300, required = false) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (required && !value) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} is required.`);
  }
  return value.slice(0, max);
}

function cleanList(raw) {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((v) => String(v ?? "").trim()).filter(Boolean))].slice(0, 30);
  }
  if (typeof raw === "string") {
    return [...new Set(raw.split(",").map((v) => v.trim()).filter(Boolean))].slice(0, 30);
  }
  return [];
}

async function writeAudit(schoolId, actorUserId, action, targetType, targetId, metadata = {}) {
  try {
    await AuditEvent.create({
      id: await nextId("audit_events"),
      schoolId,
      actorUserId,
      action,
      targetType,
      targetId,
      metadata,
      createdAt: new Date(),
    });
  } catch (err) {
    console.error("[infirmary] audit write failed:", err?.message || err);
  }
}

export async function getInfirmarySummary(req, res) {
  const { schoolId } = req.actor;
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [visitsToday, emergenciesThisMonth, profilesCount, allergyProfiles] = await Promise.all([
    InfirmaryVisit.countDocuments({ schoolId, visitAt: { $gte: startOfDay } }),
    InfirmaryVisit.countDocuments({ schoolId, visitType: "emergency", visitAt: { $gte: startOfMonth } }),
    StudentHealthProfile.countDocuments({ schoolId }),
    StudentHealthProfile.countDocuments({ schoolId, "allergies.0": { $exists: true } }),
  ]);

  res.set("Cache-Control", "no-store").json({
    summary: { visitsToday, emergenciesThisMonth, profilesCount, allergyProfiles },
  });
}

export async function getInfirmaryLookups(req, res) {
  const { schoolId } = req.actor;
  const students = await Student.find({ schoolId })
    .select("id fullName admissionNumber bloodGroup guardianName guardianPhone")
    .sort({ fullName: 1 })
    .limit(500)
    .lean();
  res.set("Cache-Control", "no-store").json({ students });
}

// ---------- Health Profiles & Vaccinations ----------

export async function listHealthProfiles(req, res) {
  const { schoolId } = req.actor;
  const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

  const [profiles, students] = await Promise.all([
    StudentHealthProfile.find({ schoolId }).sort({ updatedAt: -1 }).limit(300).lean(),
    Student.find({ schoolId }).select("id fullName admissionNumber").lean(),
  ]);
  const studentById = new Map(students.map((s) => [s.id, s]));

  let items = profiles.map((p) => {
    const s = studentById.get(p.studentId);
    return {
      ...p,
      studentName: s?.fullName ?? "Unknown student",
      admissionNumber: s?.admissionNumber ?? "",
    };
  });

  if (q) {
    items = items.filter((p) =>
      `${p.studentName} ${p.admissionNumber} ${p.bloodGroup} ${p.allergies.join(" ")} ${p.chronicConditions.join(" ")}`
        .toLowerCase()
        .includes(q),
    );
  }
  res.set("Cache-Control", "no-store").json({ items });
}

export async function upsertHealthProfile(req, res) {
  const { schoolId, appUserId } = req.actor;
  const studentId = String(req.params.studentId ?? "").trim();
  const student = await Student.findOne({ schoolId, id: studentId }).lean();
  if (!student) {
    throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");
  }

  const bloodGroup = BLOOD_GROUPS.has(String(req.body?.bloodGroup ?? "").trim())
    ? String(req.body?.bloodGroup ?? "").trim()
    : "";
  const heightRaw = req.body?.heightCm;
  const weightRaw = req.body?.weightKg;
  const heightCm = heightRaw === "" || heightRaw == null ? null : Number(heightRaw);
  const weightKg = weightRaw === "" || weightRaw == null ? null : Number(weightRaw);
  if (heightCm !== null && (!Number.isFinite(heightCm) || heightCm <= 0 || heightCm > 260)) {
    throw new AppError(400, "VALIDATION_ERROR", "Enter a valid height in cm.");
  }
  if (weightKg !== null && (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250)) {
    throw new AppError(400, "VALIDATION_ERROR", "Enter a valid weight in kg.");
  }

  const existing = await StudentHealthProfile.findOne({ schoolId, studentId }).lean();
  const id = existing?.id || (await nextId("infirmary_health_profiles"));
  const now = new Date();

  const update = {
    bloodGroup,
    heightCm,
    weightKg,
    allergies: cleanList(req.body?.allergies),
    chronicConditions: cleanList(req.body?.chronicConditions),
    medications: cleanText(req.body?.medications, "Medications", 400),
    dietaryNotes: cleanText(req.body?.dietaryNotes, "Dietary notes", 400),
    emergencyContactName: cleanText(req.body?.emergencyContactName, "Emergency contact name", 120),
    emergencyContactPhone: cleanText(req.body?.emergencyContactPhone, "Emergency contact phone", 32),
    emergencyContactRelation: cleanText(req.body?.emergencyContactRelation, "Emergency contact relation", 60),
    doctorName: cleanText(req.body?.doctorName, "Doctor name", 120),
    doctorPhone: cleanText(req.body?.doctorPhone, "Doctor phone", 32),
    updatedBy: appUserId,
    updatedAt: now,
  };

  const profile = await StudentHealthProfile.findOneAndUpdate(
    { schoolId, studentId },
    { $set: update, $setOnInsert: { id, createdAt: now, vaccinations: [] } },
    { upsert: true, returnDocument: "after" },
  ).lean();

  await writeAudit(schoolId, appUserId, "infirmary.profile_updated", "health_profile", id, {
    studentId,
    bloodGroup,
    allergyCount: update.allergies.length,
  });
  res.status(200).json({ profile });
}

export async function addVaccination(req, res) {
  const { schoolId, appUserId } = req.actor;
  const studentId = String(req.params.studentId ?? "").trim();
  const student = await Student.findOne({ schoolId, id: studentId }).lean();
  if (!student) {
    throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");
  }

  const name = cleanText(req.body?.name, "Vaccine name", 120, true);
  const date = cleanText(req.body?.date, "Date", 20);
  const nextDueDate = cleanText(req.body?.nextDueDate, "Next due date", 20);
  const notes = cleanText(req.body?.notes, "Notes", 200);

  const existing = await StudentHealthProfile.findOne({ schoolId, studentId }).lean();
  const id = existing?.id || (await nextId("infirmary_health_profiles"));
  const now = new Date();

  const profile = await StudentHealthProfile.findOneAndUpdate(
    { schoolId, studentId },
    {
      $setOnInsert: { id, createdAt: now, bloodGroup: student.bloodGroup || "" },
      $push: { vaccinations: { name, date, nextDueDate, notes } },
      $set: { updatedBy: appUserId, updatedAt: now },
    },
    { upsert: true, returnDocument: "after" },
  ).lean();

  await writeAudit(schoolId, appUserId, "infirmary.vaccination_added", "health_profile", id, {
    studentId,
    vaccine: name,
  });
  res.status(201).json({ profile });
}

// ---------- Nurse Visits & Emergency Logs ----------

export async function listVisits(req, res) {
  const { schoolId } = req.actor;
  const visitType = typeof req.query.visitType === "string" ? req.query.visitType.trim() : "";
  const filter = { schoolId };
  if (VISIT_TYPES.has(visitType)) filter.visitType = visitType;

  const items = await InfirmaryVisit.find(filter).sort({ visitAt: -1 }).limit(200).lean();
  res.set("Cache-Control", "no-store").json({ items });
}

export async function createVisit(req, res) {
  const { schoolId, appUserId, fullName } = req.actor;
  const studentId = cleanText(req.body?.studentId, "Student", 64, true);
  const symptoms = cleanText(req.body?.symptoms, "Symptoms / reason", 400, true);
  const visitType = VISIT_TYPES.has(req.body?.visitType) ? req.body.visitType : "routine";
  const actionTaken = cleanText(req.body?.actionTaken, "Action taken", 400);
  const medicationGiven = cleanText(req.body?.medicationGiven, "Medication given", 240);
  const hospitalName = cleanText(req.body?.hospitalName, "Hospital name", 160);
  const remarks = cleanText(req.body?.remarks, "Remarks", 400);
  const parentNotified = Boolean(req.body?.parentNotified);
  const sentHome = Boolean(req.body?.sentHome);
  const referredToHospital = Boolean(req.body?.referredToHospital);

  const tempRaw = req.body?.temperatureF;
  const temperatureF = tempRaw === "" || tempRaw == null ? null : Number(tempRaw);
  if (temperatureF !== null && (!Number.isFinite(temperatureF) || temperatureF < 90 || temperatureF > 112)) {
    throw new AppError(400, "VALIDATION_ERROR", "Enter a valid temperature in °F (90–112).");
  }

  const student = await Student.findOne({ schoolId, id: studentId }).lean();
  if (!student) {
    throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");
  }

  const id = await nextId("infirmary_visits");
  const now = new Date();
  const visitNumber = `INF-${now.getUTCFullYear()}-${String(id).padStart(5, "0")}`;

  const doc = await InfirmaryVisit.create({
    id,
    schoolId,
    visitNumber,
    studentId,
    studentName: student.fullName,
    admissionNumber: student.admissionNumber || "",
    visitAt: now,
    visitType,
    symptoms,
    temperatureF,
    actionTaken,
    medicationGiven,
    parentNotified,
    parentNotifiedAt: parentNotified ? now : null,
    sentHome,
    referredToHospital,
    hospitalName,
    attendedByUserId: appUserId,
    attendedByName: fullName || "",
    remarks,
    createdAt: now,
    updatedAt: now,
  });

  await writeAudit(schoolId, appUserId, "infirmary.visit_logged", "infirmary_visit", id, {
    visitNumber,
    studentId,
    visitType,
    sentHome,
    referredToHospital,
  });
  res.status(201).json({ visit: doc.toObject() });
}

export async function markParentNotified(req, res) {
  const { schoolId, appUserId } = req.actor;
  const id = String(req.params.id ?? "").trim();
  const now = new Date();

  const updated = await InfirmaryVisit.findOneAndUpdate(
    { schoolId, id },
    { $set: { parentNotified: true, parentNotifiedAt: now, updatedAt: now } },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw new AppError(404, "NOT_FOUND", "Infirmary visit not found.");
  }
  await writeAudit(schoolId, appUserId, "infirmary.parent_notified", "infirmary_visit", id);
  res.json({ visit: updated });
}
