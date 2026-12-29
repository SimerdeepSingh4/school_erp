import { AppError } from "../middleware/requestContext.js";
import {
  AcademicSession,
  AttendanceMark,
  DocumentTemplate,
  ExamMark,
  ExamResult,
  ExamResultSubject,
  School,
  SchoolClass,
  Section,
  Student,
  StudentEnrolment,
  StudentPlacement,
  Subject,
} from "../models/index.js";
import {
  DEFAULT_DOCUMENT_TEMPLATES,
  DEFAULT_GRADING_SCALE,
} from "../models/DocumentTemplate.js";
import { resolvePortalStudentScope } from "../utils/portalScope.js";

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const IMAGE_DATA_URL = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const MAX_DATA_URL_LENGTH = 1_400_000;
const VALID_DOC_TYPES = ["report_card", "transfer", "bonafide", "id_card"];
const VALID_CANVAS_KEYS = [
  "studentName",
  "admissionNumber",
  "classSection",
  "dob",
  "guardianName",
  "motherName",
  "guardianPhone",
  "bloodGroup",
  "address",
  "sessionName",
  "issueDate",
  "certNumber",
  "barcode",
  "schoolLogo",
  "principalSignature",
  "attendanceSummary",
  "overallPercent",
  "overallGrade",
  "backTitle",
  "backContent",
  "customText",
];

function cleanString(value, maxLen = 240) {
  if (value === undefined || value === null) return "";
  return String(value).trim().slice(0, maxLen);
}

function cleanColor(value, fallback) {
  const s = cleanString(value, 16);
  return HEX_COLOR.test(s) ? s : fallback;
}

function cleanImageDataUrl(value, fieldLabel) {
  if (!value) return "";
  const s = String(value).trim();
  if (!s) return "";
  if (s.length > MAX_DATA_URL_LENGTH) {
    throw new AppError(400, "IMAGE_TOO_LARGE", `${fieldLabel} must be smaller than ~250 KB.`);
  }
  if (!IMAGE_DATA_URL.test(s)) {
    throw new AppError(400, "INVALID_IMAGE", `${fieldLabel} must be a PNG, JPEG, WebP, or SVG image.`);
  }
  return s;
}

function mergeTemplates(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    report_card: { ...DEFAULT_DOCUMENT_TEMPLATES.report_card, ...(src.report_card || {}) },
    transfer: { ...DEFAULT_DOCUMENT_TEMPLATES.transfer, ...(src.transfer || {}) },
    bonafide: { ...DEFAULT_DOCUMENT_TEMPLATES.bonafide, ...(src.bonafide || {}) },
    id_card: { ...DEFAULT_DOCUMENT_TEMPLATES.id_card, ...(src.id_card || {}) },
  };
}

function buildConfigResponse(doc, school) {
  const branding = doc?.branding || {};
  return {
    schoolId: school?.id || doc?.schoolId || "",
    branding: {
      schoolName: branding.schoolName || school?.name || "School",
      tagline: branding.tagline || "",
      address: branding.address || "",
      phone: branding.phone || "",
      email: branding.email || "",
      website: branding.website || "",
      affiliationCode: branding.affiliationCode || school?.code || "",
      logoDataUrl: branding.logoDataUrl || "",
      primaryColor: branding.primaryColor || "#141533",
      accentColor: branding.accentColor || "#5c6bff",
      principalName: branding.principalName || "Principal",
      principalTitle: branding.principalTitle || "Principal",
      principalSignatureDataUrl: branding.principalSignatureDataUrl || "",
      controllerSignatureDataUrl: branding.controllerSignatureDataUrl || "",
      controllerTitle: branding.controllerTitle || "Controller of Examinations",
      classTeacherTitle: branding.classTeacherTitle || "Class Teacher",
      stampText: branding.stampText || "OFFICIAL SCHOOL SEAL",
    },
    gradingScale:
      Array.isArray(doc?.gradingScale) && doc.gradingScale.length
        ? doc.gradingScale
        : DEFAULT_GRADING_SCALE,
    templates: mergeTemplates(doc?.templates),
    updatedAt: doc?.updatedAt || null,
  };
}

function validateGradingScale(input) {
  if (!Array.isArray(input) || !input.length) {
    throw new AppError(400, "INVALID_GRADING_SCALE", "Add at least one grading band.");
  }
  if (input.length > 20) {
    throw new AppError(400, "INVALID_GRADING_SCALE", "Grading scale can have at most 20 bands.");
  }
  return input
    .map((band) => {
      const grade = cleanString(band?.grade, 12);
      const minPercent = Number(band?.minPercent);
      const maxPercent = Number(band?.maxPercent);
      const gradePoint =
        band?.gradePoint === "" || band?.gradePoint === null || band?.gradePoint === undefined
          ? null
          : Number(band.gradePoint);
      if (!grade) {
        throw new AppError(400, "INVALID_GRADING_SCALE", "Every grading band needs a grade label.");
      }
      if (
        !Number.isFinite(minPercent) ||
        !Number.isFinite(maxPercent) ||
        minPercent < 0 ||
        maxPercent > 100 ||
        minPercent > maxPercent
      ) {
        throw new AppError(
          400,
          "INVALID_GRADING_SCALE",
          `Invalid percentage range for grade "${grade}".`,
        );
      }
      if (gradePoint !== null && (!Number.isFinite(gradePoint) || gradePoint < 0 || gradePoint > 100)) {
        throw new AppError(400, "INVALID_GRADING_SCALE", `Invalid grade point for "${grade}".`);
      }
      return {
        grade,
        minPercent,
        maxPercent,
        gradePoint,
        remark: cleanString(band?.remark, 60),
      };
    })
    .sort((a, b) => b.minPercent - a.minPercent);
}

function cleanCanvasFields(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).map((f, idx) => {
    const key = VALID_CANVAS_KEYS.includes(f?.key) ? f.key : "studentName";
    const clamp = (v, min, max, fallback) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 10) / 10)) : fallback;
    };
    return {
      id: cleanString(f?.id, 48) || `field-${idx}-${key}`,
      key,
      label: cleanString(f?.label, 48) || key,
      customText: cleanString(f?.customText, 120),
      x: clamp(f?.x, 0, 96, 10),
      y: clamp(f?.y, 0, 96, 10 + (idx % 6) * 10),
      width: clamp(f?.width, 6, 95, key === "barcode" ? 45 : key === "schoolLogo" ? 18 : 50),
      fontSize: clamp(f?.fontSize, 6, 48, 12),
      color: cleanColor(f?.color, "#141533"),
      bold: Boolean(f?.bold),
      align: ["left", "center", "right"].includes(f?.align) ? f.align : "left",
      visible: f?.visible !== false,
      showLabel: Boolean(f?.showLabel),
    };
  });
}

function sanitizeKonvaDesign(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.elements)) return null;
  return {
    bgColor: cleanColor(raw.bgColor, "#ffffff"),
    bgImage: raw.bgImage ? cleanImageDataUrl(raw.bgImage, "Canvas background image") : "",
    width: Math.min(2000, Math.max(200, Number(raw.width) || 640)),
    height: Math.min(2000, Math.max(200, Number(raw.height) || 905)),
    elements: raw.elements.slice(0, 120).map((el, idx) => ({
      id: cleanString(el?.id, 64) || `el-${idx}`,
      kind: ["text", "field", "rect", "circle", "line", "star", "image", "barcode", "photo"].includes(el?.kind)
        ? el.kind
        : "text",
      fieldKey: el?.fieldKey ? cleanString(el.fieldKey, 40) : "",
      label: cleanString(el?.label, 80),
      text: cleanString(el?.text, 1200),
      x: Number.isFinite(Number(el?.x)) ? Math.round(Number(el.x) * 10) / 10 : 40,
      y: Number.isFinite(Number(el?.y)) ? Math.round(Number(el.y) * 10) / 10 : 40,
      width: Math.max(4, Number.isFinite(Number(el?.width)) ? Math.round(Number(el.width) * 10) / 10 : 120),
      height: Math.max(2, Number.isFinite(Number(el?.height)) ? Math.round(Number(el.height) * 10) / 10 : 32),
      rotation: Number.isFinite(Number(el?.rotation)) ? Math.round(Number(el.rotation) * 10) / 10 : 0,
      fill: cleanString(el?.fill, 32) || "#141533",
      stroke: cleanString(el?.stroke, 32) || "",
      strokeWidth: Math.max(0, Math.min(24, Number(el?.strokeWidth) || 0)),
      cornerRadius: Math.max(0, Math.min(200, Number(el?.cornerRadius) || 0)),
      fontSize: Math.max(6, Math.min(120, Number(el?.fontSize) || 18)),
      fontFamily: cleanString(el?.fontFamily, 60) || "Source Sans 3, Arial, sans-serif",
      fontStyle: cleanString(el?.fontStyle, 24) || "normal",
      align: ["left", "center", "right"].includes(el?.align) ? el.align : "left",
      opacity: Number.isFinite(Number(el?.opacity)) ? Math.min(1, Math.max(0.05, Number(el.opacity))) : 1,
      showLabel: Boolean(el?.showLabel),
      src: el?.src ? cleanImageDataUrl(el.src, "Canvas image element") : "",
    })),
  };
}

function sanitizeCustomFields(raw, prev = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    useCustomTemplate: Boolean(src.useCustomTemplate),
    backgroundDataUrl: cleanImageDataUrl(src.backgroundDataUrl, "Custom template background"),
    canvasFields: cleanCanvasFields(src.canvasFields),
    enableBackSide: Boolean(src.enableBackSide),
    backBackgroundDataUrl: cleanImageDataUrl(src.backBackgroundDataUrl, "Back-side template background"),
    backCanvasFields: cleanCanvasFields(src.backCanvasFields),
    backTitle: cleanString(src.backTitle, 100),
    backContent: cleanString(src.backContent, 1200),
    showBackRules: src.showBackRules !== false,
    stylePreset: cleanString(src.stylePreset, 32) || "classic",
    konvaFront: src.konvaFront !== undefined ? sanitizeKonvaDesign(src.konvaFront) : prev?.konvaFront || null,
    konvaBack: src.konvaBack !== undefined ? sanitizeKonvaDesign(src.konvaBack) : prev?.konvaBack || null,
    status: prev?.status === "approved" && src.status !== "draft" ? "approved" : src.status === "approved" ? "approved" : "draft",
    approvedAt: src.status === "draft" ? null : prev?.approvedAt || null,
    approvedBy: src.status === "draft" ? null : prev?.approvedBy || null,
  };
}

function sanitizeTemplates(input, existingTemplates = {}) {
  const src = input && typeof input === "object" ? input : {};
  const rc = src.report_card || {};
  const tc = src.transfer || {};
  const bc = src.bonafide || {};
  const id = src.id_card || {};
  return {
    report_card: {
      title: cleanString(rc.title, 100) || DEFAULT_DOCUMENT_TEMPLATES.report_card.title,
      subtitle: cleanString(rc.subtitle, 120),
      showLogo: rc.showLogo !== false,
      showAttendance: rc.showAttendance !== false,
      showGradingScale: rc.showGradingScale !== false,
      showGradePoint: rc.showGradePoint !== false,
      showRemarks: rc.showRemarks !== false,
      showResultStatus: rc.showResultStatus !== false,
      showWatermark: Boolean(rc.showWatermark),
      footerNote: cleanString(rc.footerNote, 240),
      ...sanitizeCustomFields(rc, existingTemplates?.report_card),
    },
    transfer: {
      title: cleanString(tc.title, 100) || DEFAULT_DOCUMENT_TEMPLATES.transfer.title,
      subtitle: cleanString(tc.subtitle, 120),
      numberPrefix: cleanString(tc.numberPrefix, 12) || "TC",
      bodyText: cleanString(tc.bodyText, 1200) || DEFAULT_DOCUMENT_TEMPLATES.transfer.bodyText,
      showLogo: tc.showLogo !== false,
      showWatermark: tc.showWatermark !== false,
      defaultConduct: cleanString(tc.defaultConduct, 40) || "Good",
      defaultReason: cleanString(tc.defaultReason, 160),
      footerNote: cleanString(tc.footerNote, 240),
      ...sanitizeCustomFields(tc, existingTemplates?.transfer),
    },
    bonafide: {
      title: cleanString(bc.title, 100) || DEFAULT_DOCUMENT_TEMPLATES.bonafide.title,
      subtitle: cleanString(bc.subtitle, 120),
      numberPrefix: cleanString(bc.numberPrefix, 12) || "BON",
      bodyText: cleanString(bc.bodyText, 1200) || DEFAULT_DOCUMENT_TEMPLATES.bonafide.bodyText,
      defaultPurpose: cleanString(bc.defaultPurpose, 160) || "official verification",
      showLogo: bc.showLogo !== false,
      showWatermark: bc.showWatermark !== false,
      footerNote: cleanString(bc.footerNote, 240),
      ...sanitizeCustomFields(bc, existingTemplates?.bonafide),
    },
    id_card: {
      orientation: id.orientation === "landscape" ? "landscape" : "portrait",
      title: cleanString(id.title, 60) || DEFAULT_DOCUMENT_TEMPLATES.id_card.title,
      validUpto: cleanString(id.validUpto, 40),
      emergencyContact: cleanString(id.emergencyContact, 40),
      showLogo: id.showLogo !== false,
      showDob: id.showDob !== false,
      showBloodGroup: id.showBloodGroup !== false,
      showGuardianPhone: id.showGuardianPhone !== false,
      showAddress: id.showAddress !== false,
      showSignature: id.showSignature !== false,
      showBarcode: id.showBarcode !== false,
      instructions: cleanString(id.instructions, 160),
      ...sanitizeCustomFields(id, existingTemplates?.id_card),
    },
  };
}

function resolveGrade(percent, gradingScale) {
  const num = Number(percent);
  if (!Number.isFinite(num)) return { grade: "—", gradePoint: null, remark: "" };
  const match = gradingScale.find((band) => num >= band.minPercent && num <= band.maxPercent);
  return match || { grade: "—", gradePoint: null, remark: "" };
}

export async function getDocumentTemplate(req, res) {
  const schoolId = req.actor.schoolId;
  const [school, doc] = await Promise.all([
    School.findOne({ id: schoolId }).lean(),
    DocumentTemplate.findOne({ schoolId }).lean(),
  ]);
  res.json(buildConfigResponse(doc, school));
}

export async function updateDocumentTemplate(req, res) {
  const schoolId = req.actor.schoolId;
  const body = req.body ?? {};
  const b = body.branding ?? {};

  const branding = {
    schoolName: cleanString(b.schoolName, 140),
    tagline: cleanString(b.tagline, 160),
    address: cleanString(b.address, 280),
    phone: cleanString(b.phone, 40),
    email: cleanString(b.email, 120),
    website: cleanString(b.website, 160),
    affiliationCode: cleanString(b.affiliationCode, 60),
    logoDataUrl: cleanImageDataUrl(b.logoDataUrl, "School logo"),
    primaryColor: cleanColor(b.primaryColor, "#141533"),
    accentColor: cleanColor(b.accentColor, "#5c6bff"),
    principalName: cleanString(b.principalName, 100) || "Principal",
    principalTitle: cleanString(b.principalTitle, 60) || "Principal",
    principalSignatureDataUrl: cleanImageDataUrl(
      b.principalSignatureDataUrl,
      "Principal signature",
    ),
    controllerSignatureDataUrl: cleanImageDataUrl(
      b.controllerSignatureDataUrl,
      "Controller signature",
    ),
    controllerTitle: cleanString(b.controllerTitle, 80) || "Controller of Examinations",
    classTeacherTitle: cleanString(b.classTeacherTitle, 60) || "Class Teacher",
    stampText: cleanString(b.stampText, 60) || "OFFICIAL SCHOOL SEAL",
  };

  const existing = await DocumentTemplate.findOne({ schoolId }).lean();
  const gradingScale = validateGradingScale(body.gradingScale ?? DEFAULT_GRADING_SCALE);
  const templates = sanitizeTemplates(body.templates, existing?.templates);

  const [school, saved] = await Promise.all([
    School.findOne({ id: schoolId }).lean(),
    DocumentTemplate.findOneAndUpdate(
      { schoolId },
      {
        $set: {
          schoolId,
          branding,
          gradingScale,
          templates,
          updatedBy: req.actor.appUserId || null,
          updatedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    ).lean(),
  ]);

  res.json(buildConfigResponse(saved, school));
}

export async function approveDocumentTemplate(req, res) {
  const schoolId = req.actor.schoolId;
  const docType = cleanString(req.body?.docType, 32);
  if (!VALID_DOC_TYPES.includes(docType)) {
    throw new AppError(400, "INVALID_DOC_TYPE", "Choose a valid document type to approve.");
  }
  const [school, existing] = await Promise.all([
    School.findOne({ id: schoolId }).lean(),
    DocumentTemplate.findOne({ schoolId }).lean(),
  ]);
  const templates = mergeTemplates(existing?.templates);
  templates[docType] = {
    ...templates[docType],
    status: "approved",
    approvedAt: new Date().toISOString(),
    approvedBy: req.actor.appUserId || null,
  };
  const saved = await DocumentTemplate.findOneAndUpdate(
    { schoolId },
    {
      $set: {
        schoolId,
        templates,
        updatedBy: req.actor.appUserId || null,
        updatedAt: new Date(),
      },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  ).lean();
  res.json(buildConfigResponse(saved, school));
}

export async function getMyStudentIdCard(req, res) {
  const { access } = await resolvePortalStudentScope(req);
  const schoolId = access.schoolId;
  const [school, doc, student, placement] = await Promise.all([
    School.findOne({ id: schoolId }).lean(),
    DocumentTemplate.findOne({ schoolId }).lean(),
    Student.findOne({ schoolId, id: access.studentId }).lean(),
    StudentPlacement.findOne({ schoolId, studentId: access.studentId, endsBefore: null }).lean(),
  ]);
  if (!student) {
    throw new AppError(404, "STUDENT_NOT_FOUND", "Student record not found.");
  }
  const config = buildConfigResponse(doc, school);
  const approved = config.templates?.id_card?.status === "approved";
  if (!approved) {
    return res.set("Cache-Control", "no-store").json({ approved: false, template: null, student: null });
  }
  const [klass, section, session] = placement
    ? await Promise.all([
        SchoolClass.findOne({ schoolId, id: placement.classId }).lean(),
        Section.findOne({ schoolId, id: placement.sectionId }).lean(),
        AcademicSession.findOne({ schoolId, id: placement.sessionId }).lean(),
      ])
    : [null, null, null];

  return res.set("Cache-Control", "no-store").json({
    approved: true,
    template: config,
    student: {
      id: student.id,
      fullName: student.fullName,
      admissionNumber: student.admissionNumber,
      dateOfBirth: student.dateOfBirth,
      gender: student.gender,
      guardianName: student.fatherName || student.guardianName,
      motherName: student.motherName || "",
      guardianPhone: student.guardianPhone,
      address: student.address,
      bloodGroup: student.bloodGroup || "",
      className: klass?.name || "—",
      sectionName: section?.name || "—",
      sessionName: session?.name || "—",
    },
  });
}

export async function listDocumentBatchData(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = cleanString(req.query.sessionId, 80);
  const classId = cleanString(req.query.classId, 80);
  const sectionId = cleanString(req.query.sectionId, 80);
  const examId = cleanString(req.query.examId, 80);
  const limit = Math.min(200, Math.max(1, Number.parseInt(req.query.limit, 10) || 120));

  const [sessions, classes, sections, exams, school, templateDoc] = await Promise.all([
    AcademicSession.find({ schoolId }).sort({ startDate: -1 }).lean(),
    SchoolClass.find({ schoolId }).sort({ sortOrder: 1, name: 1 }).lean(),
    Section.find({ schoolId }).sort({ name: 1 }).lean(),
    sessionId
      ? ExamResult.find({ schoolId, sessionId }).sort({ createdAt: -1 }).lean()
      : ExamResult.find({ schoolId }).sort({ createdAt: -1 }).limit(30).lean(),
    School.findOne({ id: schoolId }).lean(),
    DocumentTemplate.findOne({ schoolId }).lean(),
  ]);

  const activeSessionId = sessionId || sessions[0]?.id || "";
  const activeSession = sessions.find((s) => s.id === activeSessionId) || null;
  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const sectionMap = new Map(sections.map((s) => [s.id, s.name]));
  const gradingScale =
    Array.isArray(templateDoc?.gradingScale) && templateDoc.gradingScale.length
      ? templateDoc.gradingScale
      : DEFAULT_GRADING_SCALE;

  const placementQuery = { schoolId, endsBefore: null };
  if (activeSessionId) placementQuery.sessionId = activeSessionId;
  if (classId) placementQuery.classId = classId;
  if (sectionId) placementQuery.sectionId = sectionId;

  const placements = await StudentPlacement.find(placementQuery).limit(limit).lean();
  const studentIds = placements.map((p) => p.studentId);

  const [students, enrolments, subjects] = await Promise.all([
    studentIds.length ? Student.find({ schoolId, id: { $in: studentIds } }).lean() : [],
    studentIds.length && activeSessionId
      ? StudentEnrolment.find({
          schoolId,
          academicSessionId: activeSessionId,
          studentId: { $in: studentIds },
        }).lean()
      : [],
    Subject.find({ schoolId }).lean(),
  ]);

  const studentMap = new Map(students.map((s) => [s.id, s]));
  const enrolmentMap = new Map(enrolments.map((e) => [e.studentId, e]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));

  // Optional exam marks lookup
  let activeExam = null;
  const resultSubjectsBySection = new Map();
  const marksByStudent = new Map();
  if (examId) {
    activeExam = await ExamResult.findOne({ schoolId, id: examId }).lean();
    if (activeExam) {
      const rsQuery = { schoolId, resultId: activeExam.id };
      if (classId) rsQuery.classId = classId;
      if (sectionId) rsQuery.sectionId = sectionId;
      const resultSubjects = await ExamResultSubject.find(rsQuery).lean();
      for (const rs of resultSubjects) {
        const list = resultSubjectsBySection.get(rs.sectionId) || [];
        list.push(rs);
        resultSubjectsBySection.set(rs.sectionId, list);
      }
      if (studentIds.length && resultSubjects.length) {
        const marks = await ExamMark.find({
          schoolId,
          resultId: activeExam.id,
          studentId: { $in: studentIds },
        }).lean();
        for (const m of marks) {
          const map = marksByStudent.get(m.studentId) || new Map();
          map.set(m.resultSubjectId, m);
          marksByStudent.set(m.studentId, map);
        }
      }
    }
  }

  // Attendance summary per student for the active session
  const attendanceByStudent = new Map();
  if (studentIds.length && activeSessionId) {
    const attRows = await AttendanceMark.aggregate([
      { $match: { schoolId, sessionId: activeSessionId, studentId: { $in: studentIds } } },
      { $group: { _id: { studentId: "$studentId", mark: "$mark" }, count: { $sum: 1 } } },
    ]);
    for (const row of attRows) {
      const sid = row._id.studentId;
      const entry = attendanceByStudent.get(sid) || { present: 0, absent: 0, late: 0, excused: 0, total: 0 };
      entry[row._id.mark] = (entry[row._id.mark] || 0) + row.count;
      entry.total += row.count;
      attendanceByStudent.set(sid, entry);
    }
  }

  const records = placements
    .map((p) => {
      const st = studentMap.get(p.studentId);
      if (!st) return null;
      const enrolment = enrolmentMap.get(p.studentId);
      const secSubjects = resultSubjectsBySection.get(p.sectionId) || [];
      const studentMarksMap = marksByStudent.get(p.studentId) || new Map();

      let totalObtained = 0;
      let totalMax = 0;
      let allPassed = secSubjects.length > 0;
      const subjectRows = secSubjects.map((rs) => {
        const mark = studentMarksMap.get(rs.id);
        const maxMarks = Number(rs.maxMarks) || 100;
        const passingMarks = Number(rs.passingMarks) || 33;
        const obtained = mark?.isAbsent ? 0 : mark?.marksObtained ?? null;
        const pct = obtained !== null ? Math.round((obtained / maxMarks) * 1000) / 10 : null;
        const gradeInfo = obtained !== null ? resolveGrade(pct, gradingScale) : { grade: "—", gradePoint: null, remark: "" };
        if (obtained !== null) {
          totalObtained += obtained;
          totalMax += maxMarks;
          if (obtained < passingMarks) allPassed = false;
        } else {
          allPassed = false;
        }
        return {
          subjectId: rs.subjectId,
          subjectName: subjectMap.get(rs.subjectId) || rs.subjectId,
          maxMarks,
          passingMarks,
          marksObtained: obtained,
          isAbsent: Boolean(mark?.isAbsent),
          percent: pct,
          grade: mark?.gradeValue || gradeInfo.grade,
          gradePoint: gradeInfo.gradePoint,
          remark: mark?.remarks || gradeInfo.remark,
        };
      });

      const overallPercent =
        totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : null;
      const overallGrade = resolveGrade(overallPercent, gradingScale);
      const att = attendanceByStudent.get(p.studentId) || { present: 0, absent: 0, late: 0, excused: 0, total: 0 };
      const presentCount = att.present + att.late + att.excused;

      return {
        id: st.id,
        fullName: st.fullName,
        admissionNumber: st.admissionNumber,
        dateOfBirth: st.dateOfBirth,
        gender: st.gender,
        guardianName: st.fatherName || st.guardianName,
        motherName: st.motherName || "",
        guardianPhone: st.guardianPhone,
        guardianRelationship: st.guardianRelationship,
        address: st.address,
        bloodGroup: st.bloodGroup || "",
        admissionDate: st.admissionDate || "",
        previousSchool: st.previousSchool || "",
        enrolmentStatus: enrolment?.status || "active",
        classId: p.classId,
        className: classMap.get(p.classId) || "—",
        sectionId: p.sectionId,
        sectionName: sectionMap.get(p.sectionId) || "—",
        sessionId: p.sessionId,
        sessionName: activeSession?.name || "—",
        attendance: {
          present: presentCount,
          absent: att.absent,
          total: att.total,
          percent: att.total > 0 ? Math.round((presentCount / att.total) * 1000) / 10 : null,
        },
        examResult: activeExam
          ? {
              examId: activeExam.id,
              examTitle: activeExam.title,
              examCode: activeExam.examCode,
              resultDate: activeExam.resultDate || "",
              subjects: subjectRows,
              totalObtained,
              totalMax,
              percent: overallPercent,
              grade: overallGrade.grade,
              gradePoint: overallGrade.gradePoint,
              remark: overallGrade.remark,
              resultStatus: totalMax > 0 ? (allPassed ? "PASS" : "NEEDS IMPROVEMENT") : "PENDING",
            }
          : null,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.fullName.localeCompare(b.fullName));

  res.json({
    filters: {
      sessions: sessions.map((s) => ({ id: s.id, name: s.name, status: s.status })),
      classes: classes.map((c) => ({ id: c.id, name: c.name })),
      sections: sections.map((s) => ({ id: s.id, classId: s.classId, name: s.name })),
      exams: exams.map((e) => ({ id: e.id, title: e.title, examCode: e.examCode, status: e.status })),
    },
    activeSessionId,
    template: buildConfigResponse(templateDoc, school),
    students: records,
  });
}
