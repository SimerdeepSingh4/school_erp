import { AppError } from "../middleware/requestContext.js";
import { connectMongo, nextId, withMongoTransaction } from "../config/db.js";

const ID = /^[1-9]\d*$/;
const TYPES = new Set(["homework", "notice"]);
const AUDIENCES = new Set(["class", "section", "subject"]);

function positiveId(value, field) {
  const text = String(value ?? "");
  if (!ID.test(text)) throw new AppError(400, "VALIDATION_ERROR", `Valid ${field} is required.`);
  return text;
}

export function validateAcademicPublicationPayload(input) {
  const fields = [];
  const type = input?.type;
  const audienceType = input?.audienceType;
  const title = typeof input?.title === "string" ? input.title.trim() : "";
  const body = typeof input?.body === "string" ? input.body.trim() : "";
  if (!TYPES.has(type)) fields.push({ field: "type", message: "Choose homework or notice." });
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
  if (fields.length) throw new AppError(400, "VALIDATION_ERROR", "Invalid academic publication details.", fields);
  return {
    type, audienceType, title, body, publicationDate, dueDate,
    academicSessionId: positiveId(input.academicSessionId, "academicSessionId"),
    classId: positiveId(input.classId, "classId"),
    sectionId: audienceType === "class" ? null : positiveId(input.sectionId, "sectionId"),
    subjectId: audienceType === "subject" ? positiveId(input.subjectId, "subjectId") : null,
  };
}


const schoolDay = () => new Intl.DateTimeFormat("en-CA", {timeZone: "Asia/Kolkata"}).format(new Date());
const fields = { _id: 0, schoolId: 0, ownerId: 0, version: 0 };

export async function teacherPublications(req, res) {
  const db = await connectMongo();
  const filter = {schoolId: req.actor.schoolId, ownerId: req.actor.appUserId};
  if (req.query.status) filter.status = String(req.query.status);
  const items = await db.collection("academic_publications").find(filter, {projection: fields})
    .sort({updatedAt: -1}).limit(200).toArray();
  res.json({items});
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
    const changes = {...payload, audienceLabel:names.join(" · "), status:publish ? "published" : "draft", updatedAt, publishedAt:publish ? updatedAt : null, version};
    if (current) await publications.updateOne({_id: current._id}, {$set:changes}, options);
    else await publications.insertOne({schoolId, ownerId, id:publicationId, ...changes}, options);
    const snapshot = await publications.findOne({schoolId, id:publicationId}, {session, projection:fields});
    await db.collection("academic_publication_history").insertOne({schoolId, ownerId, publicationId, version, eventType: publish ? "published" : "draft_saved", occurredAt:updatedAt, actorName:fullName, snapshot}, options);
    return snapshot;
  });
  res.status(id ? 200 : 201).json({item});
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
  res.json(id ? {item:items[0]} : {items});
}
