import { randomUUID } from "node:crypto";
import { buffer } from "node:stream/consumers";
import { finished } from "node:stream/promises";
import mongoose from "mongoose";
import { SignJWT, jwtVerify } from "jose";
import config from "../config/config.js";
import { connectMongo } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";

async function bucket() {
  return new mongoose.mongo.GridFSBucket(await connectMongo(), { bucketName: "uploads" });
}

export async function uploadObject(key, bytes, { contentType = "application/octet-stream" } = {}) {
  const store = await bucket();
  const stream = store.openUploadStream(key, { metadata: { contentType } });
  const done = finished(stream);  
  stream.end(bytes);
  await done;
  return { key };
}

async function findFile(store, key) {
  return store.find({ filename: key }).sort({  uploadDate: -1 }).limit(1).next();
}

export async function downloadObject(key) {
  const store = await bucket();
  const file = await findFile(store, key);
  if (!file) throw new AppError(404, "OBJECT_NOT_FOUND", "File unavailable.");
  return { bytes: await buffer(store.openDownloadStream(file._id)), contentType: file.metadata?.contentType };
}

export async function deleteObject(key) {
  const store = await bucket();
  const file = await findFile(store, key);
  if (file) await store.delete(file._id);
}

export async function objectExists(key) {
  return Boolean(await findFile(await bucket(), key));
}

const signingKey = new TextEncoder().encode(config.JWT_SECRET || randomUUID());
export async function getPresignedObjectUrl(key, expiresInSeconds = 300) {
  const token = await new SignJWT({ key }).setProtectedHeader({ alg: "HS256" })
    .setAudience("erp-file-download").setExpirationTime(Math.floor(Date.now()/1000) + expiresInSeconds).sign(signingKey);
  return "/api/v1/storage/download/" + token;
}

export async function serveSignedDownload(req, res) {
  let payload;
  try {
    ({ payload } = await jwtVerify(req.params.token, signingKey, { algorithms: ["HS256"], audience: "erp-file-download" }));
  } catch {
    throw new AppError(403, "INVALID_DOWNLOAD", "Download link is invalid or expired.");
  }
  const { bytes } = await downloadObject(payload.key);
  res.set({ "Cache-Control": "private, no-store", "Content-Disposition": "attachment", "X-Content-Type-Options": "nosniff" }).type("application/octet-stream").send(bytes);
}

export async function checkStorageReady(timeoutMs = 3000) {
  const db = await connectMongo();
  await db.collection("uploads.files").findOne({}, { projection: { _id: 1 }, maxTimeMS: timeoutMs });
}
