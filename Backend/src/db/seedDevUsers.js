  import bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";
import config from "../config/config.js";
import { closeMongo, nextId, runMongoMigrations, withMongoTransaction } from "../config/db.js";
import { assertValidPassword } from "../controllers/auth.controller.js";
import {
  AcademicSession,
  AppUser,
  AuthCredential,
  GuardianLink,
  RoleGrant,
  School,
  SchoolClass,
  Section,
  StaffIdentity,
  Student,
  StudentAccess,
  StudentEnrolment,
  StudentPlacement,
} from "../models/index.js";

const ROLE_ACCOUNTS = [
  { role: "admin", email: "admin@school.com", fullName: "Demo Admin" },
  { role: "principal", email: "principal@school.com", fullName: "Demo Principal" },
  { role: "admissions", email: "admissions@school.com", fullName: "Demo Admissions" },
  { role: "registrar", email: "registrar@school.com", fullName: "Demo Registrar" },
  { role: "teacher", email: "teacher@school.com", fullName: "Demo Teacher", jobTitle: "Class Teacher" },
  { role: "accounts", email: "accounts@school.com", fullName: "Demo Accounts" },
  { role: "hr", email: "hr@school.com", fullName: "Demo HR Manager", jobTitle: "HR Manager" },
  { role: "librarian", email: "librarian@school.com", fullName: "Demo Librarian" },
  { role: "parent", email: "parent@school.com", fullName: "Demo Parent" },
  { role: "student", email: "student@school.com", fullName: "Demo Student" },
];

try {
  if (config.NODE_ENV === "production") throw Error("Use seed:dev on a development database.");
  const password = process.env.DEV_SEED_PASSWORD;
  assertValidPassword(password);
  const passwordHash = await bcrypt.hash(password, config.BCRYPT_COST);
  await runMongoMigrations();

  await withMongoTransaction(async (session) => {
    let school = await School.findOne({ code: "SCH001" }).session(session);
    if (!school) {
      [school] = await School.create(
        [{ id: await nextId("schools", session), code: "SCH001", name: "School ERP Demo" }],
        { session },
      );
    }

    const usersByRole = new Map();
    for (const { role, email, fullName, jobTitle } of ROLE_ACCOUNTS) {
      let user = await AppUser.findOne({ schoolId: school.id, email }).session(session);
      if (!user) {
        [user] = await AppUser.create(
          [
            {
              id: await nextId("app_users", session),
              schoolId: school.id,
              neonAuthUserId: randomUUID(),
              email,
              fullName,
              isActive: true,
            },
          ],
          { session },
        );
      }
      usersByRole.set(role, user);

      await AuthCredential.updateOne(
        { subject: user.neonAuthUserId },
        {
          $setOnInsert: { id: await nextId("auth_credentials", session) },
          $set: {
            email,
            passwordHash,
            emailVerified: true,
            failedAttempts: 0,
            lockedUntil: null,
            passwordUpdatedAt: new Date(),
            updatedAt: new Date(),
          },
        },
        { upsert: true, session },
      );

      const grant = { schoolId: school.id, appUserId: user.id, role };
      if (!(await RoleGrant.exists(grant).session(session))) {
        await RoleGrant.create(
          [{ ...grant, id: await nextId("role_grants", session), grantedBy: user.id }],
          { session },
        );
      }

      if (jobTitle) {
        const existingStaff = await StaffIdentity.findOne({
          schoolId: school.id,
          appUserId: user.id,
        }).session(session);
        if (!existingStaff) {
          const staffId = await nextId("staff_identities", session);
          await StaffIdentity.create(
            [
              {
                id: staffId,
                schoolId: school.id,
                appUserId: user.id,
                employeeCode: `EMP-${staffId}`,
                jobTitle,
                isActive: true,
              },
            ],
            { session },
          );
        }
      }
    }

    // Ensure demo student & guardian links exist for student@school.com and parent@school.com
    const adminUser = usersByRole.get("admin");
    const studentUser = usersByRole.get("student");
    const parentUser = usersByRole.get("parent");

    let demoStudent = await Student.findOne({
      schoolId: school.id,
      admissionNumber: "ADM-DEMO-001",
    }).session(session);

    if (!demoStudent) {
      let acadSession = await AcademicSession.findOne({
        schoolId: school.id,
        isCurrent: true,
      }).session(session);
      if (!acadSession) {
        const year = new Date().getUTCFullYear();
        [acadSession] = await AcademicSession.create(
          [
            {
              id: await nextId("academic_sessions", session),
              schoolId: school.id,
              name: `${year}-${year + 1}`,
              startDate: `${year}-01-01`,
              endDate: `${year}-12-31`,
              isCurrent: true,
              status: "active",
            },
          ],
          { session },
        );
      }

      let demoClass = await SchoolClass.findOne({ schoolId: school.id, code: "DEMO1" }).session(
        session,
      );
      if (!demoClass) {
        [demoClass] = await SchoolClass.create(
          [
            {
              id: await nextId("classes", session),
              schoolId: school.id,
              name: "Grade 1",
              code: "DEMO1",
              sortOrder: 1,
            },
          ],
          { session },
        );
      }

      let demoSection = await Section.findOne({
        schoolId: school.id,
        academicSessionId: acadSession.id,
        classId: demoClass.id,
        code: "A",
      }).session(session);
      if (!demoSection) {
        [demoSection] = await Section.create(
          [
            {
              id: await nextId("sections", session),
              schoolId: school.id,
              academicSessionId: acadSession.id,
              classId: demoClass.id,
              name: "Section A",
              code: "A",
              sortOrder: 1,
              capacity: 30,
            },
          ],
          { session },
        );
      }

      [demoStudent] = await Student.create(
        [
          {
            id: await nextId("students", session),
            schoolId: school.id,
            admissionNumber: "ADM-DEMO-001",
            fullName: studentUser.fullName,
            dateOfBirth: "2015-01-01",
            gender: "prefer-not-to-say",
            guardianName: parentUser.fullName,
            guardianRelationship: "Parent",
            guardianEmail: parentUser.email,
            guardianPhone: "+910000000000",
            address: "Demo Campus",
          },
        ],
        { session },
      );

      const enrId = await nextId("student_enrolments", session);
      await StudentEnrolment.create(
        [
          {
            id: enrId,
            schoolId: school.id,
            studentId: demoStudent.id,
            academicSessionId: acadSession.id,
            classId: demoClass.id,
            sectionId: demoSection.id,
            status: "active",
          },
        ],
        { session },
      );

      await StudentPlacement.create(
        [
          {
            id: await nextId("student_placements", session),
            schoolId: school.id,
            enrolmentId: enrId,
            sessionId: acadSession.id,
            classId: demoClass.id,
            sectionId: demoSection.id,
            startsOn: acadSession.startDate,
            endsBefore: null,
            reason: "initial_enrolment",
            actorId: adminUser.id,
          },
        ],
        { session },
      );
    }

    await StudentAccess.updateOne(
      { schoolId: school.id, studentId: demoStudent.id },
      {
        $set: {
          email: studentUser.email,
          authSubject: studentUser.neonAuthUserId,
          verifiedBy: adminUser.id,
          activatedAt: new Date(),
          revokedAt: null,
        },
      },
      { upsert: true, session },
    );

    const existingGuardian = await GuardianLink.findOne({
      schoolId: school.id,
      studentId: demoStudent.id,
      email: parentUser.email,
    }).session(session);
    const linkId = existingGuardian ? existingGuardian.id : await nextId("guardian_links", session);
    await GuardianLink.updateOne(
      { schoolId: school.id, studentId: demoStudent.id, email: parentUser.email },
      {
        $setOnInsert: { id: linkId },
        $set: {
          relationship: "Parent",
          verifiedBy: adminUser.id,
          verifiedAt: new Date(),
          expiresOn: `${new Date().getUTCFullYear() + 2}-12-31`,
          revokedAt: null,
          accessScope: "academic_summary",
          activatedAt: new Date(),
          authSubject: parentUser.neonAuthUserId,
        },
      },
      { upsert: true, session },
    );
  });

  console.log(
    `Seeded ${ROLE_ACCOUNTS.length} role accounts in MongoDB:`,
    ROLE_ACCOUNTS.map((a) => `${a.role} -> ${a.email}`).join(", "),
  );
} finally {
  await closeMongo();
}
