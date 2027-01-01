import { nextId } from "../../config/db.js";
import { AppError } from "../../middleware/requestContext.js";
import { AIConversation, AIMessage } from "../../models/index.js";

export async function listUserConversations(actor, { assistantType = "", q = "" } = {}) {
  const filter = { schoolId: actor.schoolId, userId: actor.appUserId, status: "active" };
  if (assistantType) filter.assistantType = String(assistantType).trim();
  let rows = await AIConversation.find(filter).sort({ lastMessageAt: -1 }).limit(100).lean();
  if (q && q.trim()) {
    const term = q.trim().toLowerCase();
    rows = rows.filter((c) => c.title.toLowerCase().includes(term));
  }
  return rows;
}

export async function createConversation(actor, { assistantType = "school", title = "New conversation" } = {}) {
  const id = await nextId("ai_conversations");
  const now = new Date();
  const [created] = await AIConversation.create([{
    id,
    schoolId: actor.schoolId,
    userId: actor.appUserId,
    userRole: actor.roles?.[0] || "member",
    assistantType,
    title: String(title || "New conversation").trim().slice(0, 120) || "New conversation",
    status: "active",
    lastMessageAt: now,
    createdAt: now,
    updatedAt: now,
  }]);
  return created.toObject();
}

export async function getOwnedConversation(actor, conversationId) {
  const conv = await AIConversation.findOne({
    schoolId: actor.schoolId,
    id: conversationId,
    userId: actor.appUserId,
  }).lean();
  if (!conv) {
    throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found.");
  }
  return conv;
}

export async function renameOwnedConversation(actor, conversationId, title) {
  const cleanTitle = String(title ?? "").trim().slice(0, 120);
  if (!cleanTitle) throw new AppError(400, "VALIDATION_ERROR", "Conversation title is required.");
  const updated = await AIConversation.findOneAndUpdate(
    { schoolId: actor.schoolId, id: conversationId, userId: actor.appUserId },
    { $set: { title: cleanTitle, updatedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found.");
  return updated;
}

export async function deleteOwnedConversation(actor, conversationId) {
  const deleted = await AIConversation.findOneAndDelete({
    schoolId: actor.schoolId,
    id: conversationId,
    userId: actor.appUserId,
  }).lean();
  if (!deleted) throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found.");
  await AIMessage.deleteMany({ schoolId: actor.schoolId, conversationId, userId: actor.appUserId });
  return { ok: true };
}

export async function getConversationMessages(actor, conversationId) {
  await getOwnedConversation(actor, conversationId);
  return AIMessage.find({
    schoolId: actor.schoolId,
    conversationId,
    userId: actor.appUserId,
  })
    .sort({ createdAt: -1 })
    .limit(200)
    .lean()
    .then((messages) => messages.reverse());
}

export async function appendMessage({
  schoolId,
  conversationId,
  userId,
  role,
  content,
  assistantType,
  tokenUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
  provider = "openai",
  model = "",
}) {
  const id = await nextId("ai_messages");
  const now = new Date();
  const [msg] = await AIMessage.create([{
    id,
    schoolId,
    conversationId,
    userId,
    role,
    content,
    assistantType,
    tokenUsage,
    provider,
    model,
    createdAt: now,
  }]);
  await AIConversation.updateOne(
    { schoolId, id: conversationId, userId },
    { $set: { lastMessageAt: now, updatedAt: now } },
  );
  return msg.toObject();
}
