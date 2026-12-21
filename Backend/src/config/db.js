import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import mongoose from "mongoose";
import config from "./config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mongoMigrationsDir = path.resolve(__dirname, "../db/migrations");

let connectPromise = null;

/**
 * Connect Mongoose to the configured MongoDB replica set (idempotent).
 */
export async function connectMongo() {
  const uri = config.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI (or MONGO_URI) is not configured.");
  }
  if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    return mongoose.connection.db;
  }
  if (!connectPromise) {
    const options = {
      serverSelectionTimeoutMS: 5000,
      maxPoolSize: 10,
      ...(config.MONGODB_DB_NAME ? { dbName: config.MONGODB_DB_NAME } : {}),
    };
    connectPromise = mongoose
      .connect(uri, options)
      .then(() => {
        console.log("Connected to MongoDB");
        return mongoose.connection.db;
      })
      .finally(() => {
        connectPromise = null;
      });
  }
  return connectPromise;
}

export default async function connectToDB() {
  await connectMongo();
}

/**
 * Return the connected native MongoDB Db instance.
 */
export async function getMongoDb() {
  return connectMongo();
}

/**
 * Probe MongoDB readiness with a bounded ping.
 * @param {number} timeoutMs
 */
export async function checkMongoReady(timeoutMs = 5000) {
  let timer;
  try {
    const db = await Promise.race([
      connectMongo(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("MongoDB connection timeout")), timeoutMs);
      }),
    ]);
    await db.command({ ping: 1 });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Run a callback inside a multi-document MongoDB transaction.
 * @template T
 * @param {(session: import("mongoose").ClientSession, db: import("mongodb").Db) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withMongoTransaction(fn) {
  const db = await connectMongo();
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session, db);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

/**
 * Allocate the next monotonic string ID for a collection.
 * @param {string} collectionName
 * @param {import("mongoose").ClientSession | null} session
 * @returns {Promise<string>}
 */
export async function nextId(collectionName, session = null) {
  const db = await connectMongo();
  const doc = await db.collection("counters").findOneAndUpdate(
    { _id: collectionName },
    { $inc: { seq: 1 } },
    {
      upsert: true,
      returnDocument: "after",
      ...(session ? { session } : {}),
    },
  );
  return String(doc.seq);
}

/**
 * Allocate `count` monotonic string IDs for a collection in a single roundtrip.
 * @param {string} collectionName
 * @param {number} count
 * @param {import("mongoose").ClientSession | null} session
 * @returns {Promise<string[]>}
 */
export async function nextIds(collectionName, count, session = null) {
  if (count <= 0) return [];
  const db = await connectMongo();
  const doc = await db.collection("counters").findOneAndUpdate(
    { _id: collectionName },
    { $inc: { seq: count } },
    {
      upsert: true,
      returnDocument: "after",
      ...(session ? { session } : {}),
    },
  );
  const start = doc.seq - count + 1;
  return Array.from({ length: count }, (_, idx) => String(start + idx));
}

/**
 * Ensure a collection's counter is at least `minValue` (used by importers).
 * @param {string} collectionName
 * @param {number|string} minValue
 * @param {import("mongoose").ClientSession | null} session
 */
export async function seedCounter(collectionName, minValue, session = null) {
  const db = await connectMongo();
  const numeric = Number(minValue);
  if (!Number.isSafeInteger(numeric) || numeric < 0) {
    throw new Error(`Invalid counter seed value for ${collectionName}: ${minValue}`);
  }
  await db.collection("counters").updateOne(
    { _id: collectionName },
    { $max: { seq: numeric } },
    {
      upsert: true,
      ...(session ? { session } : {}),
    },
  );
}

/**
 * Apply pending versioned MongoDB validator/index migrations.
 * @returns {Promise<string[]>}
 */
export async function runMongoMigrations() {
  const db = await connectMongo();
  const entries = await fs.readdir(mongoMigrationsDir, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".js"))
    .map((entry) => entry.name)
    .sort();

  const appliedDocs = await db.collection("schema_migrations").find({}).toArray();
  const applied = new Set(appliedDocs.map((doc) => doc._id));
  const executed = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const mod = await import(pathToFileURL(path.join(mongoMigrationsDir, file)).href);
    await mod.up(db);
    await db.collection("schema_migrations").updateOne(
      { _id: file },
      { $setOnInsert: { appliedAt: new Date() } },
      { upsert: true },
    );
    executed.push(file);
  }
  return executed;
}

/**
 * Close the Mongoose connection cleanly on shutdown.
 */
export async function closeMongo() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
