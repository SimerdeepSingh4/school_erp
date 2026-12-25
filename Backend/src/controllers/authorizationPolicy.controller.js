import { AuditEvent, SchoolAuthorizationPolicy } from "../models/index.js";
import { AppError } from "../middleware/requestContext.js";
import { nextId } from "../config/db.js";
import { DEFAULT_AUTHORIZATION_POLICY } from "../policy/schoolAuthorizationPolicy.js";

const BOOLEAN_FIELDS = Object.fromEntries(Object.entries(DEFAULT_AUTHORIZATION_POLICY).flatMap(([group, fields]) =>
  Object.keys(fields).map((field) => [`${group}.${field}`, true])));

function normalizePolicy(input = {}, existing = DEFAULT_AUTHORIZATION_POLICY) {
  const policy = {};
  for (const [group, fields] of Object.entries(DEFAULT_AUTHORIZATION_POLICY)) {
    policy[group] = {};
    for (const field of Object.keys(fields)) {
      const value = input?.[group]?.[field];
      const fallback = existing?.[group]?.[field] ?? fields[field];
      if (value !== undefined && typeof value !== "boolean") {
        throw new AppError(400, "VALIDATION_ERROR", `${group}.${field} must be a boolean.`, [
          { field: `${group}.${field}`, message: "Choose enabled or disabled." },
        ]);
      }
      policy[group][field] = value === undefined ? fallback : value;
    }
  }
  return policy;
}

export async function getAuthorizationPolicy(req, res) {
  const existing = await SchoolAuthorizationPolicy.findOne({ schoolId: req.actor.schoolId }).lean();
  const policy = normalizePolicy(existing, DEFAULT_AUTHORIZATION_POLICY);
  res.set("Cache-Control", "no-store").json({ policy });
}

export async function updateAuthorizationPolicy(req, res) {
  const { schoolId, appUserId } = req.actor;
  const existing = await SchoolAuthorizationPolicy.findOne({ schoolId }).lean();
  const policy = normalizePolicy(req.body?.policy ?? req.body, existing ?? DEFAULT_AUTHORIZATION_POLICY);
  const now = new Date();
  await SchoolAuthorizationPolicy.findOneAndUpdate(
    { schoolId },
    { $set: { ...policy, updatedBy: appUserId, updatedAt: now } },
    { upsert: true, returnDocument: "after" },
  );
  await AuditEvent.create({
    id: await nextId("audit_events"),
    schoolId,
    actorUserId: appUserId,
    action: "authorization.policy.updated",
    targetType: "school_authorization_policy",
    targetId: schoolId,
    metadata: { policy },
    createdAt: now,
  });
  res.status(200).json({ policy });
}

export function authorizationPolicyFieldNames() {
  return Object.keys(BOOLEAN_FIELDS);
}
