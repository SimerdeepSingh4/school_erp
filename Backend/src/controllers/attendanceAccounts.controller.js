import { connectMongo, nextId, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import { AppUser, AuditEvent, GuardianLink, RoleGrant, Student } from "../models/index.js";

export async function attendanceAccounts(req, res) {
  const schoolId = req.actor.schoolId;
  const db = await connectMongo();
  const [users, grants, pupils, links] = await Promise.all([
    AppUser.find({schoolId}, "id fullName email isActive").sort({fullName:1}).lean(),
    RoleGrant.find({schoolId}, "appUserId role").lean(),
    Student.find({schoolId}, "id fullName admissionNumber").sort({fullName:1}).lean(),
    db.collection("attendance_account_links").find({schoolId}).toArray(),
  ]);
  const roles = new Map();
  for (const g of grants) {
    if (!roles.has(g.appUserId)) roles.set(g.appUserId, []);
    roles.get(g.appUserId).push(g.role);
  }
  const schoolAccounts = users.map(u=>({id:u.id,name:u.fullName,email:u.email,isActive:u.isActive,roles:roles.get(u.id) || []}));
  const accountsById = new Map(schoolAccounts.map(u=>[u.id,u]));
  const students = pupils.map(s=>({id:s.id,name:s.fullName,admissionNumber:s.admissionNumber}));
  const names = new Map(students.map(s=>[s.id,s.name]));
  const studentLinks = new Map(links.filter(l=>l.role==="student" && l.isVerified).map(l=>[l.accountId,l.studentId]));
  res.json({
    schoolAccounts, students, accounts:schoolAccounts.filter(u=>u.isActive && u.roles.includes("parent")),
    studentAccounts:schoolAccounts.filter(u=>u.isActive && u.roles.includes("student")).map(u=>({
      ...u,studentId:studentLinks.get(u.id),studentName:names.get(studentLinks.get(u.id)),
    })),
    links:links.filter(l=>l.role==="parent").map(l=>({
      id:l._id,accountId:l.accountId,studentId:l.studentId,relationship:l.relationship,isVerified:l.isVerified,
      accountName:accountsById.get(l.accountId)?.name,accountEmail:accountsById.get(l.accountId)?.email,studentName:names.get(l.studentId),
    })),
  });
}

export async function changeAttendanceLink(req,res) {
  const {schoolId,appUserId} = req.actor;
  const remove = req.method === "DELETE";
  const role = req.path.includes("student-account") ? "student" : "parent";
  const {accountId,studentId,relationship,verified} = remove ? req.params : req.body || {};
  if (![accountId,studentId].every(id=>typeof id === "string" && /^[1-9]\d*$/.test(id))) throw new AppError(400,"INVALID_LINK","Choose an account and a student.");
  if(role==="parent" && (typeof verified!=="boolean" || typeof relationship!=="string" || !relationship.trim() || relationship.length>80)) throw new AppError(400,"INVALID_LINK","Enter the relationship and verification status.");
  await withMongoTransaction(async(session,db)=>{
    const links = db.collection("attendance_account_links");
    const key = role==="student" ? [schoolId,role,accountId] : [schoolId,role,accountId,studentId];
    const _id = key.join("/");
    const existing = await links.findOne({_id,schoolId},{session});
    if(remove || verified===false) {
      if(existing?.studentId!==studentId) throw new AppError(404,"LINK_NOT_FOUND","Attendance link not found.");
      await links.updateOne({_id},{$set:{isVerified:false,updatedAt:new Date(),updatedBy:appUserId}},{session});
      if (role === "parent") {
        const account = await AppUser.findOne({ id: accountId, schoolId }).session(session).lean();
        if (account?.email) {
          await GuardianLink.updateOne(
            { schoolId, studentId, email: account.email.toLowerCase() },
            { $set: { revokedAt: new Date() } },
            { session },
          );
        }
      }
    } else {
      const account = await AppUser.findOne({id:accountId,schoolId,isActive:true}).session(session).lean();
      const grant = await RoleGrant.exists({schoolId,appUserId:accountId,role}).session(session);
      const student = await Student.exists({id:studentId,schoolId}).session(session);
      if(!account || !student || !grant) throw new AppError(409,"INVALID_LINK","Select an active school account with the required role and a student in this school.");
      if(existing?.isVerified && existing.studentId!==studentId) throw new AppError(409,"ACCOUNT_ALREADY_LINKED","Unlink the existing student first.");
      const now = new Date();
      await links.updateOne({_id},{$set:{schoolId,role,accountId,studentId,relationship:role==="parent"?relationship.trim():null,isVerified:true,updatedBy:appUserId,updatedAt:now}},{upsert:true,session});
      if (role === "parent" && account.email) {
        const email = account.email.toLowerCase();
        const existingGuardian = await GuardianLink.findOne({ schoolId, studentId, email }).session(session).lean();
        if (existingGuardian) {
          await GuardianLink.updateOne(
            { id: existingGuardian.id },
            {
              $set: {
                relationship: relationship.trim(),
                verifiedBy: appUserId,
                verifiedAt: now,
                expiresOn: existingGuardian.expiresOn || "2099-12-31",
                revokedAt: null,
                accessScope: "full",
                activatedAt: existingGuardian.activatedAt || now,
                authSubject: account.neonAuthUserId || existingGuardian.authSubject || null,
              },
            },
            { session },
          );
        } else {
          await GuardianLink.create(
            [
              {
                id: await nextId("guardian_links", session),
                schoolId,
                studentId,
                email,
                relationship: relationship.trim(),
                verifiedBy: appUserId,
                verifiedAt: now,
                expiresOn: "2099-12-31",
                revokedAt: null,
                accessScope: "full",
                activatedAt: now,
                authSubject: account.neonAuthUserId || null,
              },
            ],
            { session },
          );
        }
      }
    }
    await AuditEvent.create([{id:await nextId("audit_events",session),schoolId,actorUserId:appUserId,targetType:"attendance_account_link",targetId:_id,action:remove || verified===false?"attendance.link_revoked":"attendance.link_verified",metadata:{studentId,accountId}}],{session});
  });
  res.json({saved:true});
}
