export const version = "006_phase6_auth_indexes";

async function ensureIndex(db, collection, keys, options) {
  try {
    await db.collection(collection).createIndex(keys, options);
  } catch (err) {
    if (err?.code === 85 || err?.code === 86) {
      return;
    }
    throw err;
  }
}

export async function up(db) {
  await ensureIndex(db, "auth_credentials", { id: 1 }, { unique: true, name: "uq_auth_credentials_id" });
  await ensureIndex(db, "auth_credentials", { subject: 1 }, { unique: true, name: "uq_auth_credentials_subject" });
  await ensureIndex(db, "auth_credentials", { email: 1 }, { unique: true, name: "uq_auth_credentials_email" });

  await ensureIndex(db, "auth_sessions", { id: 1 }, { unique: true, name: "uq_auth_sessions_id" });
  await ensureIndex(db, "auth_sessions", { tokenHash: 1 }, { unique: true, name: "uq_auth_sessions_token_hash" });
  await ensureIndex(db, "auth_sessions", { subject: 1, revokedAt: 1 }, { name: "idx_auth_sessions_subject" });

  await ensureIndex(db, "auth_action_tokens", { id: 1 }, { unique: true, name: "uq_auth_action_tokens_id" });
  await ensureIndex(db, "auth_action_tokens", { tokenHash: 1 }, { unique: true, name: "uq_auth_action_tokens_hash" });
}
