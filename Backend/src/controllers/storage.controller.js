import { randomUUID } from "node:crypto";
import config from "../config/config.js";
import { connectMongo, nextId } from "../config/db.js";
import { deleteObject, getPresignedObjectUrl, uploadObject } from "../integrations/storage.js";
import { AppError } from "../middleware/requestContext.js";
import { StoredObject } from "../models/index.js";

export async function createObjectMetadata(req, res) {
  const objectKey = typeof req.body?.objectKey === "string" ? req.body.objectKey.trim() : "";
  const contentType =
    typeof req.body?.contentType === "string" && req.body.contentType.trim()
      ? req.body.contentType.trim()
      : "text/plain";
  const contentBase64 = typeof req.body?.contentBase64 === "string" ? req.body.contentBase64 : "";
  if (!objectKey) {
    throw new AppError(400, "VALIDATION_ERROR", "objectKey is required.");
  }

  const bodyBuffer = Buffer.from(contentBase64, "base64");
  const uploaded = await uploadObject("school/" + req.actor.schoolId + "/" + randomUUID(), bodyBuffer, { contentType });

  await connectMongo();
  const id = await nextId("stored_objects");
  const doc = await StoredObject.create({
    id,
    schoolId: req.actor.schoolId,
    objectKey: uploaded?.key || objectKey,
    bucket: config.STORAGE_BUCKET,
    contentType,
    sizeBytes: bodyBuffer.length,
    etag: uploaded?.etag || null,
    uploadedBy: req.actor.appUserId,
  });

  res.status(201).json({
    object: {
      id: doc.id,
      school_id: doc.schoolId,
      object_key: doc.objectKey,
      bucket: doc.bucket,
      content_type: doc.contentType,
      size_bytes: doc.sizeBytes,
      etag: doc.etag,
    },
  });
}

export async function getObjectPresign(req, res) {
  await connectMongo();
  const doc = await StoredObject.findOne({
    id: req.params.objectId,
    schoolId: req.actor.schoolId,
  }).lean();
  if (!doc) {
    throw new AppError(404, "OBJECT_NOT_FOUND", "Stored object metadata not found.");
  }
  const url = await getPresignedObjectUrl(doc.objectKey, 300);
  res.json({
    object: {
      id: doc.id,
      school_id: doc.schoolId,
      object_key: doc.objectKey,
      content_type: doc.contentType,
      size_bytes: doc.sizeBytes,
    },
    presignedUrl: url,
  });
}

export async function removeObjectMetadata(req, res) {
  await connectMongo();
  const doc = await StoredObject.findOneAndDelete({
    id: req.params.objectId,
    schoolId: req.actor.schoolId,
  }).lean();
  if (!doc) {
    throw new AppError(404, "OBJECT_NOT_FOUND", "Stored object metadata not found.");
  }
  await deleteObject(doc.objectKey);
  res.sendStatus(204);
}
