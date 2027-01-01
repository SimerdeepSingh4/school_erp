import crypto from "node:crypto";
import { AppError } from "../middleware/requestContext.js";
import { connectMongo, nextId, withMongoTransaction } from "../config/db.js";
import { deleteObject, downloadObject, uploadObject } from "../integrations/storage.js";
import { AcademicSubmission, Student, StudentEnrolment, StudentPlacement } from "../models/index.js";
import { resolvePortalStudentScope } from "../utils/portalScope.js";

const ID = /^[1-9]\d*$/;
const TYPES = new Set(["assignment", "homework", "notice"]);
const AUDIENCES = new Set(["class", "section", "subject"]);
const ATTACHMENT_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_RUBRIC_CRITERIA = 20;

function positiveId(value, field) {
  const text = String(value ?? "");
  if (!ID.test(text)) throw new AppError(400, "VALIDATION_ERROR", `Valid ${field} is required.`);
  return text;
}

function safeFileName(raw) {
  const name = String(raw ?? "document").split(/[\\/]/).pop().replace(/[\r\n\0"]/g, "").trim();
  return (name || "document").slice(0, 160);
}

function attachmentFromRequest(req) {
  const contentType = String(req.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const fileName = safeFileName(decodeURIComponent(String(req.get("x-file-name") ?? "document")));
  if (!ATTACHMENT_TYPES.has(contentType) || !bytes.length || bytes.length > MAX_ATTACHMENT_BYTES) {
    throw new AppError(400, "INVALID_ATTACHMENT", "Upload a PDF, JPG, PNG, or WebP file no larger than 10 MB.");
  }
  return { fileName, contentType, bytes };
}

function validateRubric(input, maxMarks, { required = false } = {}) {
  if (input === undefined || input === null) {
    if (required) throw new AppError(400, "INVALID_RUBRIC", `A rubric must contain 1 to ${MAX_RUBRIC_CRITERIA} criteria.`);
    return [];
  }
  if (!Array.isArray(input) || input.length > MAX_RUBRIC_CRITERIA || (required && input.length === 0)) {
    throw new AppError(400, "INVALID_RUBRIC", `A rubric must contain 1 to ${MAX_RUBRIC_CRITERIA} criteria.`);
  }
  const criteria = input.map((item, index) => {
    const title = typeof item?.title === "string" ? item.title.trim() : "";
    const description = typeof item?.description === "string" ? item.description.trim() : "";
    const points = Number(item?.maxMarks);
    if (!title || title.length > 100 || description.length > 300 || !Number.isInteger(points) || points < 1 || points > 100000) {
      throw new AppError(400, "INVALID_RUBRIC_CRITERION", `Criterion ${index + 1} needs a title, a valid description, and a whole-number point value.`);
    }
    const id = typeof item?.id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(item.id) ? item.id : `criterion-${index + 1}`;
    return { id, title, description, maxMarks: points };
  });
  if (new Set(criteria.map((item) => item.id)).size !== criteria.length) {
    throw new AppError(400, "DUPLICATE_RUBRIC_CRITERION", "Each rubric criterion must have a unique identifier.");
  }
  if (criteria.length && criteria.reduce((sum, item) => sum + item.maxMarks, 0) !== maxMarks) {
    throw new AppError(400, "RUBRIC_TOTAL_MISMATCH", "Rubric criterion points must add up to the assignment maximum marks.");
  }
  return criteria;
}

function validateRubricTemplatePayload(input) {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 80) throw new AppError(400, "INVALID_RUBRIC_TEMPLATE", "Template name must contain 1 to 80 characters.");
  const criteria = validateRubric(input?.criteria, Number(input?.maxMarks), { required: true });
  return { name, criteria, maxMarks: criteria.reduce((sum, item) => sum + item.maxMarks, 0) };
}

export async function listTeacherRubricTemplates(req, res) {
  const db = await connectMongo();
  const items = await db.collection("academic_rubric_templates")
    .find({ schoolId: req.actor.schoolId, ownerId: req.actor.appUserId }, { projection: { _id: 0, schoolId: 0, ownerId: 0 } })
    .sort({ updatedAt: -1, id: -1 }).limit(100).toArray();
  res.json({ items });
}

export async function createTeacherRubricTemplate(req, res) {
  const { schoolId, appUserId: ownerId } = req.actor;
  const template = validateRubricTemplatePayload(req.body);
  const item = { id: await nextId("academic_rubric_templates"), schoolId, ownerId, ...template, createdAt: new Date(), updatedAt: new Date() };
  await (await connectMongo()).collection("academic_rubric_templates").insertOne(item);
  res.status(201).json({ item: { id: item.id, name: item.name, criteria: item.criteria, maxMarks: item.maxMarks, createdAt: item.createdAt, updatedAt: item.updatedAt } });
}

export async function updateTeacherRubricTemplate(req, res) {
  const { schoolId, appUserId: ownerId } = req.actor;
  const id = positiveId(req.params.templateId, "templateId");
  const template = validateRubricTemplatePayload(req.body);
  const item = await (await connectMongo()).collection("academic_rubric_templates").findOneAndUpdate(
    { schoolId, ownerId, id }, { $set: { ...template, updatedAt: new Date() } },
    { returnDocument: "after", projection: { _id: 0, schoolId: 0, ownerId: 0 } },
  );
  if (!item) throw new AppError(404, "RUBRIC_TEMPLATE_NOT_FOUND", "Rubric template not found.");
  res.json({ item });
}

export async function deleteTeacherRubricTemplate(req, res) {
  const result = await (await connectMongo()).collection("academic_rubric_templates").deleteOne({
    schoolId: req.actor.schoolId, ownerId: req.actor.appUserId, id: positiveId(req.params.templateId, "templateId"),
  });
  if (!result.deletedCount) throw new AppError(404, "RUBRIC_TEMPLATE_NOT_FOUND", "Rubric template not found.");
  res.status(204).send();
}

async function assertPublicationAssignment({ schoolId, appUserId, academicSessionId, classId, sectionId, subjectId }) {
  const db = await connectMongo();
  const [term, staff] = await Promise.all([
    db.collection("academic_sessions").findOne({ schoolId, id: academicSessionId, status: { $ne: "closed" } }),
    db.collection("staff_identities").findOne({ schoolId, appUserId, isActive: true }),
  ]);
  const assignment = term && staff && await db.collection("teacher_assignments").findOne({
    schoolId, staffIdentityId: staff.id, academicSessionId, classId, subjectId: subjectId || null, isActive: true,
    ...(sectionId ? { sectionId } : {}),
  });
  if (!assignment) throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "You are not assigned to this academic audience.");
  return { term, staff };
}

export function validateAcademicPublicationPayload(input) {
  const fields = [];
  const type = input?.type;
  const audienceType = input?.audienceType;
  const title = typeof input?.title === "string" ? input.title.trim() : "";
  const body = typeof input?.body === "string" ? input.body.trim() : "";
  if (!TYPES.has(type)) fields.push({ field: "type", message: "Choose assignment or notice." });
  if (!AUDIENCES.has(audienceType)) fields.push({ field: "audienceType", message: "Choose a supported audience." });
  if (!title || title.length > 160) fields.push({ field: "title", message: "Title must contain 1 to 160 characters." });
  if (!body || body.length > 10000) fields.push({ field: "body", message: "Content must contain 1 to 10000 characters." });
  const publicationDate = typeof input?.publicationDate === "string" ? input.publicationDate : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publicationDate) || Number.isNaN(Date.parse(`${publicationDate}T00:00:00Z`)) || new Date(`${publicationDate}T00:00:00Z`).toISOString().slice(0, 10) !== publicationDate) {
    fields.push({ field: "publicationDate", message: "Use a valid YYYY-MM-DD date." });
  }
  let dueDate = input?.dueDate || null;
  if (dueDate && (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(Date.parse(`${dueDate}T00:00:00Z`)) || new Date(`${dueDate}T00:00:00Z`).toISOString().slice(0, 10) !== dueDate)) {
    fields.push({ field: "dueDate", message: "Use a valid YYYY-MM-DD due date." });
  }
  if (dueDate && publicationDate && dueDate < publicationDate) fields.push({ field: "dueDate", message: "Due date cannot be before the publication date." });
  let maxMarks = input?.maxMarks === "" || input?.maxMarks === null || input?.maxMarks === undefined ? null : Number(input.maxMarks);
  if (type === "assignment" || type === "homework") {
    if (!Number.isInteger(maxMarks) || maxMarks < 1 || maxMarks > 100000) fields.push({ field: "maxMarks", message: "Maximum marks must be a whole number from 1 to 100000." });
  } else {
    maxMarks = null;
  }
  let rubric = [];
  if (type === "assignment" || type === "homework") {
    rubric = validateRubric(input?.rubric, maxMarks);
  }
  if (fields.length) throw new AppError(400, "VALIDATION_ERROR", "Invalid academic publication details.", fields);
  let attachment = null;
  if (input?.attachment !== undefined && input?.attachment !== null) {
    if (typeof input.attachment !== "object" || typeof input.attachment.objectKey !== "string" || typeof input.attachment.fileName !== "string" || !ATTACHMENT_TYPES.has(input.attachment.contentType) || !Number.isSafeInteger(input.attachment.sizeBytes) || input.attachment.sizeBytes < 1 || input.attachment.sizeBytes > MAX_ATTACHMENT_BYTES) {
      fields.push({ field: "attachment", message: "Upload a valid PDF, JPG, PNG, or WebP file no larger than 10 MB." });
    } else {
      attachment = { objectKey: input.attachment.objectKey, fileName: safeFileName(input.attachment.fileName), contentType: input.attachment.contentType, sizeBytes: input.attachment.sizeBytes };
    }
  }
  if (fields.length) throw new AppError(400, "VALIDATION_ERROR", "Invalid academic publication details.", fields);
  return {
    type, audienceType, title, body, publicationDate, dueDate, maxMarks, rubric,
    academicSessionId: positiveId(input.academicSessionId, "academicSessionId"),
    classId: positiveId(input.classId, "classId"),
    sectionId: audienceType === "class" ? null : positiveId(input.sectionId, "sectionId"),
    subjectId: audienceType === "subject" ? positiveId(input.subjectId, "subjectId") : null,
    attachment,
  };
}


const schoolDay = () => new Intl.DateTimeFormat("en-CA", {timeZone: "Asia/Kolkata"}).format(new Date());
const fields = { _id: 0, schoolId: 0, ownerId: 0, version: 0 };

function publicPublication(item, submission = undefined) {
  const result = { ...item };
  if (item?.attachment) result.attachment = { fileName: item.attachment.fileName, contentType: item.attachment.contentType, sizeBytes: item.attachment.sizeBytes };
  if (submission !== undefined) result.submission = submission;
  return result;
}

export async function teacherPublications(req, res) {
  const db = await connectMongo();
  const filter = {schoolId: req.actor.schoolId, ownerId: req.actor.appUserId};
  if (req.query.status) filter.status = String(req.query.status);
  const items = await db.collection("academic_publications").find(filter, {projection: fields})
    .sort({updatedAt: -1}).limit(200).toArray();
  res.json({items});
}

export async function uploadPublicationAttachment(req, res) {
  const academicSessionId = positiveId(req.get("x-academic-session-id"), "academicSessionId");
  const classId = positiveId(req.get("x-class-id"), "classId");
  const sectionId = req.get("x-section-id") ? positiveId(req.get("x-section-id"), "sectionId") : null;
  const subjectId = req.get("x-subject-id") ? positiveId(req.get("x-subject-id"), "subjectId") : null;
  await assertPublicationAssignment({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, academicSessionId, classId, sectionId, subjectId });
  const file = attachmentFromRequest(req);
  const objectKey = `schools/${req.actor.schoolId}/academic-publications/${req.actor.appUserId}/${crypto.randomUUID()}`;
  await uploadObject(objectKey, file.bytes, { contentType: file.contentType });
  res.status(201).json({ attachment: { objectKey, fileName: file.fileName, contentType: file.contentType, sizeBytes: file.bytes.length } });
}

export async function savePublication(req, res) {
  const {schoolId, appUserId: ownerId, fullName} = req.actor;
  const publish = req.path.endsWith("/publish");
  const id = req.params.id && positiveId(req.params.id, "publicationId");
  const payload = publish ? null : validateAcademicPublicationPayload(req.body);
  const item = await withMongoTransaction(async (session, db) => {
    const options = {session};
    const publications = db.collection("academic_publications");
    const current = id && await publications.findOne({schoolId, ownerId, id, status: "draft"}, options);
    if (id && !current) throw new AppError(404, "DRAFT_NOT_FOUND", "Editable draft not found.");
    if (current && payload && JSON.stringify(current.rubric || []) !== JSON.stringify(payload.rubric || [])) {
      const submittedCount = await db.collection("academic_submissions").countDocuments({ schoolId, publicationId: id }, options);
      if (submittedCount) throw new AppError(409, "RUBRIC_LOCKED", "The rubric cannot change after students have submitted work.");
    }
    const data = payload || current;
    const {academicSessionId, classId, sectionId, subjectId} = data;
    const term = await db.collection("academic_sessions").findOne({schoolId, id: academicSessionId, status: {$ne: "closed"}}, options);
    const staff = await db.collection("staff_identities").findOne({schoolId, appUserId: ownerId, isActive: true}, options);
    const assignment = term && staff && await db.collection("teacher_assignments").findOneAndUpdate({
      schoolId, staffIdentityId: staff.id, academicSessionId, classId, subjectId, isActive: true,
      ...(sectionId && {sectionId}),
      $and: [{$or: [{startsOn: null}, {startsOn: {$lte: schoolDay()}}]}, {$or: [{endsOn: null}, {endsOn: {$gte: schoolDay()}}]}],
    }, {$inc: {publicationRevision: 1}}, options);
    if (!assignment) throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "You are not assigned to publish for this audience.");
    if (data.publicationDate < term.startDate || data.publicationDate > term.endDate) throw new AppError(400, "DATE_OUTSIDE_SESSION", "Publication date falls outside the session.");
    const names = [];
    for (const [collection, key] of [["classes", classId], ["sections", sectionId], ["subjects", subjectId]]) {
      if (key) names.push((await db.collection(collection).findOne({schoolId, id:key}, options))?.name ?? "");
    }
    const updatedAt = new Date();
    const publicationId = id || await nextId("academic_publications", session);
    const version = (current?.version || 0) + 1;
    if (payload?.attachment) {
      const prefix = `schools/${schoolId}/academic-publications/${ownerId}/`;
      if (typeof payload.attachment.objectKey !== "string" || !payload.attachment.objectKey.startsWith(prefix)) {
        throw new AppError(400, "INVALID_ATTACHMENT", "Upload the attachment again before saving.");
      }
    }
    const changes = {...payload, audienceLabel:names.join(" · "), status:publish ? "published" : "draft", updatedAt, publishedAt:publish ? updatedAt : null, version};
    if (current) await publications.updateOne({_id: current._id}, {$set:changes}, options);
    else await publications.insertOne({schoolId, ownerId, id:publicationId, ...changes}, options);
    const snapshot = await publications.findOne({schoolId, id:publicationId}, {session, projection:fields});
    await db.collection("academic_publication_history").insertOne({schoolId, ownerId, publicationId, version, eventType: publish ? "published" : "draft_saved", occurredAt:updatedAt, actorName:fullName, snapshot}, options);
    return snapshot;
  });
  res.status(id ? 200 : 201).json({item});
}

export async function unpublishPublication(req, res) {
  const { schoolId, appUserId: ownerId, fullName } = req.actor;
  const id = positiveId(req.params.id, "publicationId");
  const item = await withMongoTransaction(async (session, db) => {
    const options = { session };
    const publications = db.collection("academic_publications");
    const current = await publications.findOne({ schoolId, ownerId, id, status: "published" }, options);
    if (!current) throw new AppError(404, "PUBLICATION_NOT_FOUND", "Published academic content not found.");
    const updatedAt = new Date();
    const version = (current.version || 0) + 1;
    await publications.updateOne({ _id: current._id }, { $set: { status: "draft", publishedAt: null, updatedAt, version } }, options);
    const snapshot = await publications.findOne({ _id: current._id }, { ...options, projection: fields });
    await db.collection("academic_publication_history").insertOne({ schoolId, ownerId, publicationId: id, version, eventType: "unpublished", occurredAt: updatedAt, actorName: fullName, snapshot }, options);
    return snapshot;
  });
  res.json({ item });
}

export async function deletePublication(req, res) {
  const { schoolId, appUserId: ownerId, fullName } = req.actor;
  const id = positiveId(req.params.id, "publicationId");
  let attachmentKey = null;
  await withMongoTransaction(async (session, db) => {
    const options = { session };
    const publications = db.collection("academic_publications");
    const current = await publications.findOne({ schoolId, ownerId, id }, options);
    if (!current) throw new AppError(404, "PUBLICATION_NOT_FOUND", "Academic content not found.");
    attachmentKey = current.attachment?.objectKey || null;
    const updatedAt = new Date();
    await db.collection("academic_publication_history").insertOne({ schoolId, ownerId, publicationId: id, version: (current.version || 0) + 1, eventType: "deleted", occurredAt: updatedAt, actorName: fullName, snapshot: { ...current, status: "deleted" } }, options);
    await publications.deleteOne({ _id: current._id }, options);
  });
  if (attachmentKey) await deleteObject(attachmentKey);
  res.status(204).send();
}

export async function publicationHistory(req, res) {
  const db = await connectMongo();
  const filter = {schoolId:req.actor.schoolId, ownerId:req.actor.appUserId, publicationId:positiveId(req.params.id,"publicationId")};
  const history = await db.collection("academic_publication_history").find(filter, {projection:{_id:0,schoolId:0,ownerId:0,publicationId:0}}).sort({version:-1}).toArray();
  if (!history.length) throw new AppError(404, "PUBLICATION_NOT_FOUND", "Academic content not found.");
  res.json({history});
}

export async function studentPublications(req, res) {
  const db = await connectMongo();
  const access = await db.collection("student_access").findOne({authSubject:req.identity.subject, activatedAt:{$ne:null}, revokedAt:null});
  const id = req.params.id && positiveId(req.params.id,"publicationId");
  if (req.query.type && !TYPES.has(req.query.type)) throw new AppError(400, "VALIDATION_ERROR", "Invalid publication type.");
  let items = [];
  if (access) {
    const {schoolId,studentId} = access;
    const enrolments = await db.collection("student_enrolments").find({schoolId,studentId}).toArray();
    const placements = await db.collection("student_placements").find({schoolId,enrolmentId:{$in:enrolments.map(row=>row.id)}}).toArray();
    if (placements.length) items = await db.collection("academic_publications").find({
      schoolId,status:"published",publicationDate:{$lte:schoolDay()},...(id && {id}),...(req.query.type && {type:req.query.type}),
      $or:placements.map(p=>({academicSessionId:p.sessionId,classId:p.classId,
        publicationDate:{$gte:p.startsOn,...(p.endsBefore && {$lt:p.endsBefore})},
        $or:[{audienceType:"class"},{sectionId:p.sectionId}]})),
    },{projection:fields}).sort({publicationDate:-1,updatedAt:-1}).limit(200).toArray();
  }
  if (id && !items.length) throw new AppError(404, "PUBLICATION_NOT_FOUND", "Published academic content not found.");
  const submissions = access && items.length ? await AcademicSubmission.find({ schoolId: access.schoolId, publicationId: { $in: items.map((item) => item.id) }, studentId: access.studentId }).lean() : [];
  const submissionMap = new Map(submissions.map((submission) => [submission.publicationId, {
    submitted: true, id: submission.id, fileName: submission.fileName, contentType: submission.contentType, sizeBytes: submission.sizeBytes,
    submittedAt: submission.submittedAt, marks: submission.marks, feedback: submission.feedback, gradedAt: submission.gradedAt,
    rubricScores: submission.gradedAt ? submission.rubricScores || [] : [],
  }]));
  res.json(id ? {item:publicPublication(items[0], submissionMap.get(items[0]?.id) || null)} : {items:items.map((item) => publicPublication(item, submissionMap.get(item.id) || null))});
}

export async function downloadStudentPublicationAttachment(req, res) {
  const db = await connectMongo();
  const access = await db.collection("student_access").findOne({ authSubject: req.identity.subject, activatedAt: { $ne: null }, revokedAt: null });
  if (!access) throw new AppError(403, "STUDENT_ACCESS_REQUIRED", "An activated student account is required.");
  const enrolments = await db.collection("student_enrolments").find({ schoolId: access.schoolId, studentId: access.studentId }).toArray();
  const placements = await db.collection("student_placements").find({ schoolId: access.schoolId, enrolmentId: { $in: enrolments.map((row) => row.id) } }).toArray();
  if (!placements.length) throw new AppError(404, "ATTACHMENT_NOT_FOUND", "No attachment is available for this publication.");
  const id = positiveId(req.params.id, "publicationId");
  const publication = await db.collection("academic_publications").findOne({
    schoolId: access.schoolId, id, status: "published", publicationDate: { $lte: schoolDay() },
    $or: placements.map((placement) => ({
      academicSessionId: placement.sessionId, classId: placement.classId,
      publicationDate: { $gte: placement.startsOn, ...(placement.endsBefore && { $lt: placement.endsBefore }) },
      $or: [{ audienceType: "class" }, { sectionId: placement.sectionId }],
    })),
  });
  if (!publication?.attachment?.objectKey) throw new AppError(404, "ATTACHMENT_NOT_FOUND", "No attachment is available for this publication.");
  const { bytes } = await downloadObject(publication.attachment.objectKey);
  const fileName = safeFileName(publication.attachment.fileName);
  res.set({ "Content-Type": publication.attachment.contentType, "Content-Disposition": `attachment; filename="${fileName}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }).send(bytes);
}

function submissionResponse(submission, student) {
  if (!submission) return { submitted: false, marks: null, feedback: "", submission: null };
  return {
    submitted: true, id: submission.id, studentId: submission.studentId, studentName: student?.fullName ?? "Student",
    admissionNumber: student?.admissionNumber ?? "", fileName: submission.fileName, contentType: submission.contentType,
    sizeBytes: submission.sizeBytes, submittedAt: submission.submittedAt, marks: submission.marks,
    feedback: submission.feedback || "", gradedAt: submission.gradedAt, rubricScores: submission.rubricScores || [],
  };
}

async function teacherPublication(req) {
  const publication = await (await connectMongo()).collection("academic_publications").findOne({ schoolId: req.actor.schoolId, ownerId: req.actor.appUserId, id: positiveId(req.params.id, "publicationId") });
  if (!publication) throw new AppError(404, "PUBLICATION_NOT_FOUND", "Academic content not found.");
  return publication;
}

async function publicationPlacements(publication) {
  const placementFilter = { schoolId: publication.schoolId, sessionId: publication.academicSessionId, classId: publication.classId, endsBefore: null, ...(publication.sectionId && { sectionId: publication.sectionId }) };
  return StudentPlacement.find(placementFilter).lean();
}

export async function teacherPublicationDetail(req, res) {
  const publication = await teacherPublication(req);
  const placements = await publicationPlacements(publication);
  const enrolmentIds = placements.map((placement) => placement.enrolmentId);
  const [enrolments, students, submissions] = await Promise.all([
    StudentEnrolment.find({ schoolId: publication.schoolId, id: { $in: enrolmentIds }, status: "active" }).lean(),
    Student.find({ schoolId: publication.schoolId, id: { $in: (await StudentEnrolment.find({ schoolId: publication.schoolId, id: { $in: enrolmentIds }, status: "active" }).distinct("studentId")) } }).lean(),
    AcademicSubmission.find({ schoolId: publication.schoolId, publicationId: publication.id }).lean(),
  ]);
  const studentMap = new Map(students.map((student) => [student.id, student]));
  const submissionMap = new Map(submissions.map((submission) => [submission.studentId, submission]));
  const enrolmentMap = new Map(enrolments.map((enrolment) => [enrolment.id, enrolment]));
  const rows = placements.filter((placement) => enrolmentMap.has(placement.enrolmentId)).map((placement) => {
    const studentId = enrolmentMap.get(placement.enrolmentId)?.studentId;
    return {
    ...submissionResponse(submissionMap.get(studentId), studentMap.get(studentId)),
    studentId, enrolmentId: placement.enrolmentId, placementId: placement.id,
    studentName: studentMap.get(enrolmentMap.get(placement.enrolmentId)?.studentId)?.fullName ?? "Student",
    admissionNumber: studentMap.get(enrolmentMap.get(placement.enrolmentId)?.studentId)?.admissionNumber ?? "",
    };
  });
  res.json({ publication: publicPublication(publication), students: rows });
}

export async function uploadStudentPublicationSubmission(req, res) {
  const resolved = await resolvePortalStudentScope(req);
  const id = positiveId(req.params.id, "publicationId");
  const db = await connectMongo();
  const publication = await db.collection("academic_publications").findOne({ schoolId: resolved.access.schoolId, id, status: "published", type: { $in: ["assignment", "homework"] }, publicationDate: { $lte: schoolDay() } });
  const placement = resolved.placement;
  if (!publication || publication.academicSessionId !== placement.sessionId || publication.classId !== placement.classId || (publication.sectionId && publication.sectionId !== placement.sectionId)) {
    throw new AppError(404, "ASSIGNMENT_NOT_FOUND", "Assignment is not available for this student.");
  }
  const file = attachmentFromRequest(req);
  const existing = await AcademicSubmission.findOne({ schoolId: resolved.access.schoolId, publicationId: id, studentId: resolved.student.id }).lean();
  const objectKey = `schools/${resolved.access.schoolId}/academic-submissions/${resolved.student.id}/${id}-${crypto.randomUUID()}`;
  await uploadObject(objectKey, file.bytes, { contentType: file.contentType });
  const now = new Date();
  const submission = await AcademicSubmission.findOneAndUpdate(
    { schoolId: resolved.access.schoolId, publicationId: id, studentId: resolved.student.id },
    { $set: { objectKey, fileName: file.fileName, contentType: file.contentType, sizeBytes: file.bytes.length, submittedAt: now, marks: existing?.marks ?? null, feedback: existing?.feedback || "", gradedAt: existing?.gradedAt ?? null, gradedBy: existing?.gradedBy ?? null }, $setOnInsert: { id: await nextId("academic_submissions"), enrolmentId: resolved.enrolment.id, placementId: placement.id, schoolId: resolved.access.schoolId, publicationId: id, studentId: resolved.student.id } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  if (existing?.objectKey) await deleteObject(existing.objectKey);
  res.status(201).json({ submission: submissionResponse(submission, resolved.student) });
}

export async function downloadStudentPublicationSubmission(req, res) {
  const resolved = await resolvePortalStudentScope(req);
  const submission = await AcademicSubmission.findOne({ schoolId: resolved.access.schoolId, publicationId: positiveId(req.params.id, "publicationId"), studentId: resolved.student.id }).lean();
  if (!submission) throw new AppError(404, "SUBMISSION_NOT_FOUND", "Your completed assignment has not been uploaded.");
  const { bytes } = await downloadObject(submission.objectKey);
  const fileName = safeFileName(submission.fileName);
  res.set({ "Content-Type": submission.contentType, "Content-Disposition": `attachment; filename="${fileName}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }).send(bytes);
}

export async function gradePublicationSubmission(req, res) {
  const publication = await teacherPublication(req);
  if (!publication.maxMarks || !["assignment", "homework"].includes(publication.type)) throw new AppError(400, "NOT_ASSIGNMENT", "Only assignments can be graded.");
  const submissionId = positiveId(req.params.submissionId, "submissionId");
  let marks = Number(req.body?.marks);
  let rubricScores = [];
  if (Array.isArray(publication.rubric) && publication.rubric.length) {
    if (!Array.isArray(req.body?.rubricScores) || req.body.rubricScores.length !== publication.rubric.length) {
      throw new AppError(400, "INVALID_RUBRIC_SCORES", "Enter a score and feedback for every rubric criterion.");
    }
    const submittedById = new Map(req.body.rubricScores.map((score) => [String(score?.criterionId || ""), score]));
    rubricScores = publication.rubric.map((criterion) => {
      const score = submittedById.get(criterion.id);
      const points = Number(score?.marks);
      const criterionFeedback = typeof score?.feedback === "string" ? score.feedback.trim() : "";
      if (!score || !Number.isInteger(points) || points < 0 || points > criterion.maxMarks || criterionFeedback.length > 1000) {
        throw new AppError(400, "INVALID_RUBRIC_SCORE", `Enter a valid score from 0 to ${criterion.maxMarks} and feedback of at most 1000 characters for “${criterion.title}”.`);
      }
      return { criterionId: criterion.id, marks: points, feedback: criterionFeedback };
    });
    if (submittedById.size !== publication.rubric.length) throw new AppError(400, "INVALID_RUBRIC_SCORES", "Rubric scores contain an unknown or duplicate criterion.");
    const rubricTotal = rubricScores.reduce((sum, score) => sum + score.marks, 0);
    if (req.body?.marks !== undefined && Number(req.body.marks) !== rubricTotal) throw new AppError(400, "RUBRIC_TOTAL_MISMATCH", "Overall marks must equal the sum of criterion marks.");
    marks = rubricTotal;
  } else if (!Number.isInteger(marks) || marks < 0 || marks > publication.maxMarks) {
    throw new AppError(400, "INVALID_MARKS", `Marks must be a whole number from 0 to ${publication.maxMarks}.`);
  }
  const feedback = typeof req.body?.feedback === "string" ? req.body.feedback.trim() : "";
  if (feedback.length > 2000) throw new AppError(400, "INVALID_FEEDBACK", "Feedback must be 2000 characters or fewer.");
  const updated = await AcademicSubmission.findOneAndUpdate({ schoolId: publication.schoolId, publicationId: publication.id, id: submissionId }, { $set: { marks, feedback, rubricScores, gradedAt: new Date(), gradedBy: req.actor.appUserId } }, { returnDocument: "after" }).lean();
  if (!updated) throw new AppError(404, "SUBMISSION_NOT_FOUND", "Student submission not found.");
  const student = await Student.findOne({ schoolId: publication.schoolId, id: updated.studentId }).lean();
  res.json({ submission: submissionResponse(updated, student) });
}

export async function downloadTeacherSubmission(req, res) {
  const publication = await teacherPublication(req);
  const submission = await AcademicSubmission.findOne({ schoolId: publication.schoolId, publicationId: publication.id, id: positiveId(req.params.submissionId, "submissionId") }).lean();
  if (!submission) throw new AppError(404, "SUBMISSION_NOT_FOUND", "Student submission not found.");
  const { bytes } = await downloadObject(submission.objectKey);
  const fileName = safeFileName(submission.fileName);
  res.set({ "Content-Type": submission.contentType, "Content-Disposition": `attachment; filename="${fileName}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }).send(bytes);
}
