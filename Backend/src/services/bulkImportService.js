import { nextId } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AppUser,
  AuditEvent,
  FeeHead,
  LibraryCopy,
  LibraryTitle,
  StaffIdentity,
  Student,
} from "../models/index.js";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_GENDERS = new Set(["male", "female", "other", "prefer-not-to-say"]);
const MAX_ROWS = 2000;

export const IMPORT_DATASETS = {
  students: {
    id: "students",
    label: "Students",
    requiredHeaders: [
      "admissionNumber",
      "fullName",
      "dateOfBirth",
      "gender",
      "guardianName",
      "guardianRelationship",
      "guardianPhone",
      "address",
    ],
    optionalHeaders: ["email", "mobile"],
    sampleRow: {
      admissionNumber: "ADM-2026-001",
      fullName: "Aarav Sharma",
      dateOfBirth: "2014-05-12",
      gender: "male",
      guardianName: "Rajesh Sharma",
      guardianRelationship: "Father",
      guardianPhone: "9876543210",
      address: "12 Park Road, New Delhi",
      email: "aarav.sharma@example.com",
      mobile: "9876543210",
    },
  },
  staff: {
    id: "staff",
    label: "Staff directory",
    requiredHeaders: ["employeeCode", "fullName", "email"],
    optionalHeaders: ["jobTitle", "department", "phone"],
    sampleRow: {
      employeeCode: "EMP-101",
      fullName: "Priya Nair",
      email: "priya.nair@school.edu",
      jobTitle: "Mathematics Teacher",
      department: "Mathematics",
      phone: "9876501234",
    },
  },
  fee_heads: {
    id: "fee_heads",
    label: "Fee heads",
    requiredHeaders: ["name"],
    optionalHeaders: ["isActive"],
    sampleRow: {
      name: "Tuition Fee",
      isActive: "true",
    },
  },
  library_titles: {
    id: "library_titles",
    label: "Library catalog",
    requiredHeaders: ["title", "author"],
    optionalHeaders: ["accession"],
    sampleRow: {
      title: "Introduction to Physics",
      author: "H.C. Verma",
      accession: "LIB-0001",
    },
  },
};

export function getImportTemplateCsv(dataset) {
  const def = IMPORT_DATASETS[dataset];
  if (!def) throw new AppError(400, "VALIDATION_ERROR", "Unsupported import dataset.");
  const headers = [...def.requiredHeaders, ...def.optionalHeaders];
  const cell = (v) => {
    const str = String(v ?? "");
    return /[",\r\n]/.test(str) ? `"${str.replaceAll('"', '""')}"` : str;
  };
  return [
    headers.map(cell).join(","),
    headers.map((h) => cell(def.sampleRow[h] ?? "")).join(","),
  ].join("\n");
}

/**
 * RFC-4180 compliant CSV parser (handles quoted commas, escaped quotes, CRLF/LF).
 */
export function parseCsv(text) {
  const input = String(text ?? "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== "")) rows.push(row);

  if (rows.length === 0) return { headers: [], records: [] };
  const headers = rows[0].map((h) => h.trim());
  const records = rows.slice(1).map((values, idx) => {
    const data = {};
    headers.forEach((h, colIdx) => {
      if (h) data[h.toLowerCase()] = values[colIdx] ?? "";
    });
    return { rowNumber: idx + 2, data };
  });
  return { headers, records };
}

function getField(data, name) {
  return String(data[name.toLowerCase()] ?? "").trim();
}

function validateRow(dataset, data, rowNumber) {
  const errors = [];
  const addErr = (field, message) => errors.push({ row: rowNumber, field, message });

  if (dataset === "students") {
    const admissionNumber = getField(data, "admissionNumber");
    const fullName = getField(data, "fullName");
    const dateOfBirth = getField(data, "dateOfBirth");
    const gender = getField(data, "gender").toLowerCase();
    const guardianName = getField(data, "guardianName");
    const guardianRelationship = getField(data, "guardianRelationship");
    const guardianPhone = getField(data, "guardianPhone");
    const address = getField(data, "address");
    const email = getField(data, "email").toLowerCase();
    const mobile = getField(data, "mobile");

    if (!admissionNumber) addErr("admissionNumber", "Admission number is required.");
    if (!fullName) addErr("fullName", "Full name is required.");
    if (!ISO_DATE_RE.test(dateOfBirth)) addErr("dateOfBirth", "Use YYYY-MM-DD format.");
    if (!VALID_GENDERS.has(gender)) addErr("gender", "Use male, female, other, or prefer-not-to-say.");
    if (!guardianName) addErr("guardianName", "Guardian name is required.");
    if (!guardianRelationship) addErr("guardianRelationship", "Guardian relationship is required.");
    if (!guardianPhone) addErr("guardianPhone", "Guardian phone is required.");
    if (!address) addErr("address", "Address is required.");
    if (email && !EMAIL_RE.test(email)) addErr("email", "Invalid email format.");

    return {
      errors,
      record: errors.length
        ? null
        : { admissionNumber, fullName, dateOfBirth, gender, guardianName, guardianRelationship, guardianPhone, address, email: email || null, mobile: mobile || null },
    };
  }

  if (dataset === "staff") {
    const employeeCode = getField(data, "employeeCode");
    const fullName = getField(data, "fullName");
    const email = getField(data, "email").toLowerCase();
    const jobTitle = getField(data, "jobTitle");
    const department = getField(data, "department");
    const phone = getField(data, "phone");

    if (!employeeCode) addErr("employeeCode", "Employee code is required.");
    if (!fullName) addErr("fullName", "Full name is required.");
    if (!email || !EMAIL_RE.test(email)) addErr("email", "Valid email is required.");

    return {
      errors,
      record: errors.length
        ? null
        : { employeeCode, fullName, email, jobTitle: jobTitle || null, department: department || null, phone: phone || null },
    };
  }

  if (dataset === "fee_heads") {
    const name = getField(data, "name");
    const rawActive = getField(data, "isActive").toLowerCase();
    if (!name) addErr("name", "Fee head name is required.");
    const isActive = rawActive === "" ? true : ["true", "1", "yes", "active"].includes(rawActive);

    return {
      errors,
      record: errors.length ? null : { name: name.slice(0, 80), isActive },
    };
  }

  if (dataset === "library_titles") {
    const title = getField(data, "title");
    const author = getField(data, "author");
    const accession = getField(data, "accession");
    if (!title) addErr("title", "Book title is required.");
    if (!author) addErr("author", "Author is required.");

    return {
      errors,
      record: errors.length ? null : { title, author, accession: accession || null },
    };
  }

  throw new AppError(400, "VALIDATION_ERROR", "Unsupported import dataset.");
}

export function validateCsvForDataset(dataset, csvText) {
  const def = IMPORT_DATASETS[dataset];
  if (!def) throw new AppError(400, "VALIDATION_ERROR", "Unsupported import dataset.");
  if (typeof csvText !== "string" || !csvText.trim()) {
    throw new AppError(400, "VALIDATION_ERROR", "Paste or upload a CSV file with at least one data row.");
  }
  const { headers, records } = parseCsv(csvText);
  if (!headers.length) {
    throw new AppError(400, "VALIDATION_ERROR", "CSV file is missing a header row.");
  }
  if (records.length > MAX_ROWS) {
    throw new AppError(400, "VALIDATION_ERROR", `CSV exceeds the maximum limit of ${MAX_ROWS} rows per import.`);
  }
  const headerSet = new Set(headers.map((h) => h.toLowerCase()));
  const missingHeaders = def.requiredHeaders.filter((h) => !headerSet.has(h.toLowerCase()));
  if (missingHeaders.length) {
    throw new AppError(400, "MISSING_HEADERS", `Missing required CSV columns: ${missingHeaders.join(", ")}.`);
  }

  const valid = [];
  const errors = [];
  for (const { rowNumber, data } of records) {
    const result = validateRow(dataset, data, rowNumber);
    if (result.errors.length) {
      errors.push(...result.errors);
    } else {
      valid.push({ rowNumber, record: result.record });
    }
  }
  return { totalRows: records.length, valid, errors };
}

export function previewImport({ dataset, csvText }) {
  const { totalRows, valid, errors } = validateCsvForDataset(dataset, csvText);
  return {
    dataset,
    totalRows,
    validCount: valid.length,
    errorCount: errors.length,
    errors: errors.slice(0, 100),
    sample: valid.slice(0, 10).map((item) => item.record),
  };
}

export async function commitImport({ schoolId, actorUserId, dataset, csvText }) {
  const { totalRows, valid, errors } = validateCsvForDataset(dataset, csvText);
  let importedCount = 0;
  let skippedCount = 0;
  const runtimeErrors = [...errors];
  const now = new Date();

  for (const { rowNumber, record } of valid) {
    try {
      if (dataset === "students") {
        const exists = await Student.exists({ schoolId, admissionNumber: record.admissionNumber });
        if (exists) {
          skippedCount += 1;
          runtimeErrors.push({ row: rowNumber, field: "admissionNumber", message: `Duplicate admission number "${record.admissionNumber}" skipped.` });
          continue;
        }
        await Student.create({
          id: await nextId("students"),
          schoolId,
          ...record,
          createdAt: now,
          updatedAt: now,
        });
        importedCount += 1;
      } else if (dataset === "staff") {
        const [emailExists, codeExists] = await Promise.all([
          AppUser.exists({ schoolId, email: record.email }),
          StaffIdentity.exists({ schoolId, employeeCode: record.employeeCode }),
        ]);
        if (emailExists || codeExists) {
          skippedCount += 1;
          runtimeErrors.push({
            row: rowNumber,
            field: emailExists ? "email" : "employeeCode",
            message: emailExists ? `Email "${record.email}" already exists.` : `Employee code "${record.employeeCode}" already exists.`,
          });
          continue;
        }
        const userId = await nextId("app_users");
        await AppUser.create({
          id: userId,
          schoolId,
          neonAuthUserId: `imported:${schoolId}:${userId}`,
          email: record.email,
          fullName: record.fullName,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        });
        await StaffIdentity.create({
          id: await nextId("staff_identities"),
          schoolId,
          appUserId: userId,
          employeeCode: record.employeeCode,
          jobTitle: record.jobTitle,
          department: record.department,
          phone: record.phone,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        });
        importedCount += 1;
      } else if (dataset === "fee_heads") {
        const exists = await FeeHead.exists({ schoolId, name: record.name }).collation({ locale: "en", strength: 2 });
        if (exists) {
          skippedCount += 1;
          runtimeErrors.push({ row: rowNumber, field: "name", message: `Fee head "${record.name}" already exists.` });
          continue;
        }
        await FeeHead.create({
          id: await nextId("fee_heads"),
          schoolId,
          name: record.name,
          isActive: record.isActive,
          createdAt: now,
          updatedAt: now,
        });
        importedCount += 1;
      } else if (dataset === "library_titles") {
        let titleDoc = await LibraryTitle.findOne({ schoolId, title: record.title, author: record.author }).lean();
        if (!titleDoc) {
          const created = await LibraryTitle.create({
            id: await nextId("library_titles"),
            schoolId,
            title: record.title,
            author: record.author,
            createdAt: now,
          });
          titleDoc = created.toObject();
          importedCount += 1;
        } else if (!record.accession) {
          skippedCount += 1;
          runtimeErrors.push({ row: rowNumber, field: "title", message: `"${record.title}" by ${record.author} already exists.` });
          continue;
        }
        if (record.accession) {
          const copyExists = await LibraryCopy.exists({ schoolId, accession: record.accession });
          if (copyExists) {
            skippedCount += 1;
            runtimeErrors.push({ row: rowNumber, field: "accession", message: `Accession "${record.accession}" already exists.` });
          } else {
            await LibraryCopy.create({
              id: await nextId("library_copies"),
              schoolId,
              titleId: titleDoc.id,
              accession: record.accession,
              referenceOnly: false,
              createdAt: now,
            });
          }
        }
      }
    } catch (err) {
      skippedCount += 1;
      runtimeErrors.push({ row: rowNumber, field: "row", message: err?.message || "Insert failed." });
    }
  }

  try {
    await AuditEvent.create({
      id: await nextId("audit_events"),
      schoolId,
      actorUserId,
      action: "admin.data_imported",
      targetType: "bulk_import",
      targetId: dataset,
      metadata: { totalRows, importedCount, skippedCount, errorCount: runtimeErrors.length },
      createdAt: now,
    });
  } catch (err) {
    console.error("[bulkImport] audit write failed:", err?.message || err);
  }

  return {
    dataset,
    totalRows,
    importedCount,
    skippedCount,
    errorCount: runtimeErrors.length,
    errors: runtimeErrors.slice(0, 100),
  };
}
