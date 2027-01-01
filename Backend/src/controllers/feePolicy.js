import { connectMongo, nextId } from "../config/db.js";
import { AcademicSession, AuditEvent } from "../models/index.js";
import { AppError } from "../middleware/requestContext.js";

export const templates = {
  principal: ["approve", "lock", "auditAll", "permissions"],
  admin: ["configure", "assign", "concession", "auditAll"],
  accounts: ["collect", "clear", "assign", "concession", "refund", "cancel"],
};
export const delegable = ["configure", "assign", "collect", "clear", "concession", "refund", "cancel"];

const permissionCapabilities = {
  "fees.configure": ["configure"],
  "fees.assign": ["assign"],
  "fees.collect": ["collect"],
  "fees.clear": ["clear"],
  "fees.refund": ["refund"],
};

export function capabilities(roles, extra = {}, permissions = []) {
  const grantedByRole = roles.flatMap(role => templates[role]
    ? [...templates[role], ...(extra[role] ?? []).filter(key => delegable.includes(key))]
    : []);
  const grantedByPermission = permissions.flatMap(permission => permissionCapabilities[permission] ?? []);
  return [...new Set([...grantedByRole, ...grantedByPermission])];
}

export function requireCapability(keys, key) {
  if (!keys.includes(key)) throw new AppError(403, "FEE_ACCESS_DENIED", "You do not have permission for this finance action.");
}

export async function policy(actor, session) {
  const db = await connectMongo();
  const settings = await db.collection("fee_permissions").findOne({ _id: actor.schoolId }, { session });
  return capabilities(actor.roles, settings?.extra, actor.permissions);
}

export function permit(key) {
  return async (req, res, next) => {
    const defaults = capabilities(req.actor.roles, {}, req.actor.permissions);
    if (!defaults.includes(key)) requireCapability(await policy(req.actor), key);
    next();
  };
}

// Every writer touches the same session document as the lock action. A concurrent
// lock causes MongoDB to retry the transaction against the new state.
export async function guard(schoolId, sessionId, session, actor, key) {
  const db = await connectMongo();
  if (actor && !capabilities(actor.roles, {}, actor.permissions).includes(key)) {
    const settings = await db.collection("fee_permissions").findOneAndUpdate(
      { _id: schoolId }, { $inc: { revision: 1 } }, { session, returnDocument: "after" });
    requireCapability(capabilities(actor.roles, settings?.extra, actor.permissions), key);
  }
  if (!sessionId) return;
  const academic = await AcademicSession.findOne({ schoolId, id: sessionId }, "status", { session }).lean();
  if (!academic) throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
  const state = await db.collection("fee_sessions").findOneAndUpdate(
    { schoolId, sessionId }, { $inc: { revision: 1 } }, { session, upsert: true, returnDocument: "after" });
  if (academic.status === "closed" || state.locked) throw new AppError(409, "FINANCE_LOCKED", "This financial session is locked.");
}

export async function audit(session, req, action, targetType, targetId, metadata = {}) {
  const { schoolId, appUserId } = req.actor;
  await AuditEvent.create([{ id: await nextId("audit_events", session), schoolId, actorUserId: appUserId,
    action, targetType, targetId, metadata, createdAt: new Date() }], { session });
}
