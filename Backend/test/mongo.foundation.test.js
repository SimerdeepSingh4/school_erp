import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, test } from "node:test";
import config from "../src/config/config.js";
import {
  checkMongoReady,
  closeMongo,
  getMongoDb,
  nextId,
  runMongoMigrations,
  seedCounter,
  withMongoTransaction,
} from "../src/config/db.js";

describe("MongoDB Atlas foundation, validators, partial indexes, and transactions", () => {
  const createdSchoolIds = [];
  const createdCopyIds = [];

  before(async () => {
    assert.ok(config.MONGODB_URI, "MONGODB_URI or MONGO_URI must be configured.");
    await checkMongoReady(5000);
    await runMongoMigrations();
    // Idempotent second run must apply zero new migrations.
    const secondRun = await runMongoMigrations();
    assert.deepEqual(secondRun, []);
  });

  after(async () => {
    try {
      const db = await getMongoDb();
      if (createdCopyIds.length > 0) {
        await db.collection("library_loans").deleteMany({ copyId: { $in: createdCopyIds } });
      }
      if (createdSchoolIds.length > 0) {
        await db.collection("academic_sessions").deleteMany({ schoolId: { $in: createdSchoolIds } });
        await db.collection("schools").deleteMany({ id: { $in: createdSchoolIds } });
      }
    } finally {
      await closeMongo();
    }
  });

  test("enforces $jsonSchema validators and partial unique indexes", async () => {
    const db = await getMongoDb();
    const suffix = crypto.randomUUID().slice(0, 8).toUpperCase();

    // Missing required fields fails schema validation.
    await assert.rejects(
      () => db.collection("schools").insertOne({ code: `BAD_${suffix}` }),
      (err) => err.code === 121,
    );

    const schoolId = await nextId("schools");
    createdSchoolIds.push(schoolId);
    await db.collection("schools").insertOne({
      id: schoolId,
      code: `MNG_${suffix}`,
      name: `Mongo Test School ${suffix}`,
      createdAt: new Date(),
    });

    // Partial unique index allows only one current academic session per school.
    const s1 = await nextId("academic_sessions");
    const s2 = await nextId("academic_sessions");
    await db.collection("academic_sessions").insertOne({
      id: s1,
      schoolId,
      name: `2026-27-${suffix}`,
      startDate: "2026-04-01",
      endDate: "2027-03-31",
      isCurrent: true,
      status: "active",
    });
    await assert.rejects(
      () =>
        db.collection("academic_sessions").insertOne({
          id: s2,
          schoolId,
          name: `2027-28-${suffix}`,
          startDate: "2027-04-01",
          endDate: "2028-03-31",
          isCurrent: true,
          status: "upcoming",
        }),
      (err) => err.code === 11000,
    );

    // Partial unique index enforces one open loan (returnedAt: null) per copy.
    const copyId = await nextId("library_copies");
    createdCopyIds.push(copyId);
    const l1 = await nextId("library_loans");
    const l2 = await nextId("library_loans");
    await db.collection("library_loans").insertOne({
      id: l1,
      schoolId,
      copyId,
      studentId: "1",
      dueOn: "2026-12-30",
      returnedAt: null,
    });
    await assert.rejects(
      () =>
        db.collection("library_loans").insertOne({
          id: l2,
          schoolId,
          copyId,
          studentId: "2",
          dueOn: "2026-12-30",
          returnedAt: null,
        }),
      (err) => err.code === 11000,
    );
  });

  test("rolls back multi-document writes on forced transaction error and advances seeded counters", async () => {
    const db = await getMongoDb();
    const suffix = crypto.randomUUID().slice(0, 8).toUpperCase();
    const schoolId = await nextId("schools");
    createdSchoolIds.push(schoolId);

    await assert.rejects(
      () =>
        withMongoTransaction(async (session, txDb) => {
          await txDb.collection("schools").insertOne(
            {
              id: schoolId,
              code: `TX_${suffix}`,
              name: `Rollback School ${suffix}`,
              createdAt: new Date(),
            },
            { session },
          );
          throw new Error("Forced rollback");
        }),
      /Forced rollback/,
    );

    const found = await db.collection("schools").findOne({ id: schoolId });
    assert.equal(found, null);

    const counterKey = `test_counter_${suffix}`;
    await seedCounter(counterKey, 500);
    const allocated = await nextId(counterKey);
    assert.equal(allocated, "501");
    await db.collection("counters").deleteOne({ _id: counterKey });
  });
});
