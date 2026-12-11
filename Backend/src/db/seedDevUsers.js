import config from "../config/config.js";
import { closePool, withTransaction } from "./client.js";

const ROLE_ACCOUNTS = [
  { role: "admin", email: "admin@school.test", fullName: "Demo Admin" },
  {
    role: "admissions",
    email: "admissions@school.test",
    fullName: "Demo Admissions",
  },
  { role: "teacher", email: "teacher@school.test", fullName: "Demo Teacher" },
  {
    role: "accounts",
    email: "accounts@school.test",
    fullName: "Demo Accounts",
  },
  { role: "parent", email: "parent@school.test", fullName: "Demo Parent" },
];

async function ensureNeonAuthUser({ email, password, fullName }) {
  const baseUrl = config.NEON_AUTH_BASE_URL.replace(/\/$/, "");
  const headers = {
    "content-type": "application/json",
    origin: config.CORS_ORIGIN,
  };

  const signUpRes = await fetch(`${baseUrl}/sign-up/email`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password, name: fullName }),
  });

  if (signUpRes.ok) {
    const body = await signUpRes.json();
    if (body?.user?.id) {
      return body.user.id;
    }
  }

  const signInRes = await fetch(`${baseUrl}/sign-in/email`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password }),
  });

  if (!signInRes.ok) {
    const errText = await signInRes.text();
    throw new Error(
      `Failed to provision Neon Auth user for ${email} (${signInRes.status}): ${errText}`
    );
  }

  const signInBody = await signInRes.json();
  if (!signInBody?.user?.id) {
    throw new Error(`Neon Auth did not return user.id for ${email}`);
  }
  return signInBody.user.id;
}

async function main() {
  const password = process.env.DEV_SEED_PASSWORD;
  if (!password || password.length < 8) {
    throw new Error(
      "Set DEV_SEED_PASSWORD (at least 8 characters) before running seed:dev."
    );
  }

  const provisioned = [];
  for (const account of ROLE_ACCOUNTS) {
    const authUserId = await ensureNeonAuthUser({
      email: account.email,
      password,
      fullName: account.fullName,
    });
    provisioned.push({ ...account, authUserId });
  }

  await withTransaction(async (client) => {
    const schoolRes = await client.query(
      `INSERT INTO schools (code, name)
       VALUES ($1, $2)
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      ["SCH001", "School ERP Demo"]
    );
    const schoolId = schoolRes.rows[0].id;

    for (const account of provisioned) {
      const userRes = await client.query(
        `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (neon_auth_user_id) DO UPDATE
           SET email = EXCLUDED.email,
               full_name = EXCLUDED.full_name,
               is_active = TRUE,
               updated_at = NOW()
         RETURNING id`,
        [schoolId, account.authUserId, account.email, account.fullName]
      );
      const appUserId = userRes.rows[0].id;

      await client.query(
        `INSERT INTO role_grants (school_id, app_user_id, role, granted_by)
         VALUES ($1, $2, $3, $2)
         ON CONFLICT (school_id, app_user_id, role) DO NOTHING`,
        [schoolId, appUserId, account.role]
      );
    }
  });

  console.log(
    "Provisioned dev role accounts:",
    provisioned.map((a) => `${a.role}:${a.email}`).join(", ")
  );
}

main()
  .catch((error) => {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  })
  .finally(() => closePool());
