import { Files } from "files-sdk";
import { neon } from "files-sdk/neon";
import config from "../config/config.js";

const files = new Files({
  adapter: neon({
    bucket: config.STORAGE_BUCKET,
    endpoint: config.AWS_ENDPOINT_URL_S3,
    region: config.AWS_REGION,
    accessKeyId: config.AWS_ACCESS_KEY_ID,
    secretAccessKey: config.AWS_SECRET_ACCESS_KEY,
  }),
});

/**
 * Upload an object to the configured Neon Object Storage bucket.
 * @param {string} key
 * @param {Buffer|Uint8Array|string} body
 * @param {{ contentType?: string, cacheControl?: string }} [options]
 */
export function uploadObject(key, body, options = {}) {
  return files.upload(key, body, {
    contentType: options.contentType || "application/octet-stream",
    ...(options.cacheControl ? { cacheControl: options.cacheControl } : {}),
  });
}

/**
 * Download an object from Neon Object Storage as a Buffer.
 * @param {string} key
 * @returns {Promise<{ bytes: Buffer, contentType: string | undefined }>}
 */
export async function downloadObject(key) {
  const file = await files.download(key);
  const bytes = Buffer.from(await file.arrayBuffer());
  return {
    bytes,
    contentType: file.type || undefined,
  };
}

/**
 * Mint a presigned GET URL for a private Neon Object Storage object.
 * @param {string} key
 * @param {number} [expiresInSeconds]
 */
export function getPresignedObjectUrl(key, expiresInSeconds = 3600) {
  return files.url(key, { expiresIn: expiresInSeconds });
}

/**
 * Check whether an object exists in Neon Object Storage.
 * @param {string} key
 */
export function objectExists(key) {
  return files.exists(key);
}

/**
 * Delete an object from Neon Object Storage.
 * @param {string} key
 */
export function deleteObject(key) {
  return files.delete(key);
}

/**
 * Probe Neon Object Storage bucket connectivity with a bounded timeout.
 * @param {number} [timeoutMs]
 */
export async function checkStorageReady(timeoutMs = 3000) {
  await files.list({ limit: 1, timeout: timeoutMs });
}

export default files;
