import bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";
import config from "../config/config.js";
import { closeMongo, nextId, runMongoMigrations, withMongoTransaction } from "../config/db.js";
import { assertValidPassword } from "../controllers/auth.controller.js";
import { School, AppUser, RoleGrant, AuthCredential } from "../models/index.js";

const ROLE_ACCOUNTS = [
  { role: "admin", email: "admin@school.com", fullName: "Demo Admin" },
  {
    role: "admissions",
    email: "admissions@school.com",
    fullName: "Demo Admissions",
  },
  { role: "teacher", email: "teacher@school.com", fullName: "Demo Teacher" },
  {
    role: "accounts",
    email: "accounts@school.com",
    fullName: "Demo Accounts",
  },
];

try {
  if (config.NODE_ENV === "production") throw Error("Use seed:dev on a development database.");
  const password = process.env.DEV_SEED_PASSWORD;
  assertValidPassword(password);
  const passwordHash = await bcrypt.hash(password, config.BCRYPT_COST);
  await runMongoMigrations();
  await withMongoTransaction(async session => {
    let school = await School.findOne({code: "SCH001"}).session(session);
    if (!school) [school] = await School.create([{ id: await nextId("schools", session), code: "SCH001", name: "School ERP Demo" }], {session});
    for (const {role,email,fullName} of ROLE_ACCOUNTS) {
      let user = await AppUser.findOne({schoolId: school.id, email}).session(session);
      if (!user) [user] = await AppUser.create([{id: await nextId("app_users", session), schoolId: school.id, neonAuthUserId: randomUUID(), email, fullName}], {session});
      if (!await AuthCredential.exists({subject:user.neonAuthUserId}).session(session)) {
        await AuthCredential.create([{id:await nextId("auth_credentials", session),subject:user.neonAuthUserId,email,passwordHash,emailVerified:true}],{session});
      }
      const grant = {schoolId: school.id, appUserId: user.id, role};
      if (!await RoleGrant.exists(grant).session(session)) await RoleGrant.create([{...grant,id:await nextId("role_grants",session),grantedBy:user.id}],{session});
    }
  });
  console.log("Development accounts are ready.");
} finally {
  await closeMongo();
}
