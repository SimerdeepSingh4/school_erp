import crypto from "node:crypto";
import { nextId, nextIds, withMongoTransaction } from "../config/db.js";
import { downloadObject, uploadObject } from "../integrations/storage.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AppUser,
  AuditEvent,
  ExpenseCategory,
  ExpensePayment,
  FeePayment,
  SalarySlip,
  SchoolExpense,
  StaffIdentity,
} from "../models/index.js";
import { buildTextPdf } from "../utils/simplePdf.js";
import { getSchoolAuthorizationPolicy } from "../policy/schoolAuthorizationPolicy.js";
import { assertScope } from "../policy/authorize.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PAYMENT_MODES = new Set(["cash", "bank_transfer", "upi", "cheque", "card", "other"]);
const ALLOWED_ATTACHMENT_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

const DEFAULT_EXPENSE_CATEGORIES = [
  { name: "Teacher Salary", categoryType: "salary", description: "Monthly teaching staff salaries" },
  { name: "Staff Salary", categoryType: "salary", description: "Non-teaching and administrative staff salaries" },
  { name: "Electricity Bill", categoryType: "utility", description: "Campus electricity charges" },
  { name: "Water Bill", categoryType: "utility", description: "Water supply and utility charges" },
  { name: "Internet & Telephone", categoryType: "utility", description: "Broadband, leased line, and telephone bills" },
  { name: "School Rent", categoryType: "admin", description: "Building or campus lease/rent" },
  { name: "Building Maintenance", categoryType: "maintenance", description: "Civil repairs, painting, and plumbing" },
  { name: "Furniture & Equipment", categoryType: "maintenance", description: "Classroom furniture and fixtures" },
  { name: "Stationery & Office Supplies", categoryType: "admin", description: "Office stationery and consumables" },
  { name: "Computer & IT Maintenance", categoryType: "maintenance", description: "Hardware, networking, and software upkeep" },
  { name: "Transport & Fuel", categoryType: "transport", description: "Bus diesel, fuel, and transport operations" },
  { name: "Vehicle Maintenance", categoryType: "transport", description: "School vehicle servicing, tyres, and insurance" },
  { name: "Cleaning & Housekeeping", categoryType: "admin", description: "Sanitation and housekeeping supplies" },
  { name: "Security Expenses", categoryType: "admin", description: "Campus security and surveillance" },
  { name: "School Events & Functions", categoryType: "events", description: "Annual day, celebrations, and functions" },
  { name: "Sports & Activities", categoryType: "events", description: "Sports equipment and competitions" },
  { name: "Examination Expenses", categoryType: "academic", description: "Question papers, answer sheets, and exam logistics" },
  { name: "Teaching Materials", categoryType: "academic", description: "Charts, kits, and classroom aids" },
  { name: "Laboratory Expenses", categoryType: "academic", description: "Science and computer lab consumables" },
  { name: "Library Expenses", categoryType: "academic", description: "Books, periodicals, and binding" },
  { name: "Advertisement & Marketing", categoryType: "admin", description: "Admission campaigns and publicity" },
  { name: "Printing & Stationery", categoryType: "admin", description: "Circulars, forms, and printed registers" },
  { name: "Staff Welfare", categoryType: "operational", description: "Staff refreshments and welfare activities" },
  { name: "Miscellaneous Expenses", categoryType: "operational", description: "Other approved institutional expenses" },
];

function todayIsoIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function round2(n) {
  return Math.round(Number(n || 0) * 100) / 100;
}

function assertDate(raw, field) {
  const value = String(raw ?? "").trim();
  if (!DATE_RE.test(value)) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} must be in YYYY-MM-DD format.`);
  }
  return value;
}

function deriveFinancialYear(dateStr) {
  const [y, m] = dateStr.split("-").map(Number);
  if (!y || !m) return "";
  return m >= 4 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

function sanitizeFileName(raw) {
  const base = String(raw ?? "document")
    .split(/[/\\]/)
    .pop()
    .replace(/[\r\n"]/g, "")
    .trim();
  return (base || "document").slice(0, 160);
}

function parseAttachment(item, defaultKind = "invoice") {
  if (!item) return null;
  if (typeof item !== "object") {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid attachment payload.");
  }
  const contentType = String(item.contentType ?? "").trim().toLowerCase();
  if (!ALLOWED_ATTACHMENT_TYPES.has(contentType)) {
    throw new AppError(400, "VALIDATION_ERROR", "Only PDF, JPG, PNG, or WebP files are allowed.");
  }
  const rawBase64 = String(item.contentBase64 ?? "").trim();
  const cleaned = rawBase64.includes(",") ? rawBase64.split(",").pop() : rawBase64;
  const bytes = Buffer.from(cleaned, "base64");
  if (!bytes.length || bytes.length > MAX_ATTACHMENT_BYTES) {
    throw new AppError(400, "VALIDATION_ERROR", "Attachment must be between 1 byte and 2 MB.");
  }
  const kind = ["invoice", "receipt", "supporting"].includes(item.kind) ? item.kind : defaultKind;
  return {
    kind,
    fileName: sanitizeFileName(item.fileName),
    contentType,
    bytes,
  };
}

async function ensureDefaultCategories(schoolId, actorUserId) {
  const existingCount = await ExpenseCategory.countDocuments({ schoolId });
  if (existingCount > 0) return;

  const ids = await nextIds("expense_categories", DEFAULT_EXPENSE_CATEGORIES.length);
  const now = new Date();
  await ExpenseCategory.insertMany(
    DEFAULT_EXPENSE_CATEGORIES.map((cat, idx) => ({
      id: ids[idx],
      schoolId,
      name: cat.name,
      categoryType: cat.categoryType,
      description: cat.description,
      isActive: true,
      createdBy: actorUserId,
      createdAt: now,
      updatedAt: now,
    })),
    { ordered: false },
  ).catch(() => {});
}

function normalizeExpense(doc) {
  const finalAmount = Number(doc.finalAmount || doc.amount || 0);
  const approvalStatus = doc.status === "recorded" ? "pending_approval" : doc.status;
  let paidAmount = Number(doc.paidAmount ?? 0);
  let remainingAmount = doc.remainingAmount !== undefined && doc.remainingAmount !== null
    ? Number(doc.remainingAmount)
    : Math.max(0, round2(finalAmount - paidAmount));
  let paymentStatus =
    doc.paymentStatus ||
    (paidAmount <= 0 ? "unpaid" : remainingAmount <= 0 ? "paid" : "partially_paid");

  if (approvalStatus === "rejected" || approvalStatus === "cancelled") {
    paidAmount = 0;
    remainingAmount = finalAmount;
    paymentStatus = "unpaid";
  }

  return {
    ...doc,
    finalAmount,
    paidAmount,
    remainingAmount,
    approvalStatus,
    paymentStatus,
  };
}

function mapExpensePaymentStatusToSlip(expense) {
  if (expense.status === "cancelled" || expense.status === "rejected") return "hold";
  if (expense.paymentStatus === "paid") return "paid";
  if (expense.paymentStatus === "partially_paid") return "processing";
  return "pending";
}

export async function syncSalarySlipFromExpense(expense, mongoSession = null) {
  if (!expense || expense.expenseKind !== "salary" || !expense.staffIdentityId) return null;
  if (!expense.salaryMonth || !expense.financialYear) return null;

  const opts = mongoSession ? { session: mongoSession } : undefined;
  const staff = await StaffIdentity.findOne(
    { schoolId: expense.schoolId, id: expense.staffIdentityId },
    null,
    opts,
  ).lean();
  const user = staff
    ? await AppUser.findOne({ schoolId: expense.schoolId, id: staff.appUserId }, null, opts).lean()
    : null;

  const existing = await SalarySlip.findOne(
    {
      schoolId: expense.schoolId,
      staffIdentityId: expense.staffIdentityId,
      financialYear: expense.financialYear,
      salaryMonth: expense.salaryMonth,
    },
    null,
    opts,
  ).lean();

  const basicSalary = round2(expense.basicSalary ?? existing?.earnings?.basicSalary ?? 0);
  const allowances = round2(expense.allowances ?? 0);
  const deductions = round2(expense.deductions ?? 0);
  const grossEarnings = round2(basicSalary + allowances);
  const netSalary = round2(expense.finalAmount || expense.amount || Math.max(0, grossEarnings - deductions));
  const parsedYear = Number(String(expense.expenseDate || "").slice(0, 4));
  const salaryYear = Number.isFinite(parsedYear) && parsedYear > 2000 ? parsedYear : (existing?.salaryYear ?? null);
  const slipStatus = mapExpensePaymentStatusToSlip(expense);
  const now = new Date();

  const earnings = existing?.earnings
    ? {
        basicSalary,
        hra: Number(existing.earnings.hra ?? 0),
        da: Number(existing.earnings.da ?? 0),
        otherAllowances:
          allowances > 0
            ? Math.max(0, round2(allowances - Number(existing.earnings.hra ?? 0) - Number(existing.earnings.da ?? 0) - Number(existing.earnings.additionalEarnings ?? 0)))
            : Number(existing.earnings.otherAllowances ?? 0),
        additionalEarnings: Number(existing.earnings.additionalEarnings ?? 0),
      }
    : {
        basicSalary,
        hra: 0,
        da: 0,
        otherAllowances: allowances,
        additionalEarnings: 0,
      };

  const deductionBreakdown = existing?.deductions
    ? {
        providentFund: Number(existing.deductions.providentFund ?? 0),
        professionalTax: Number(existing.deductions.professionalTax ?? 0),
        tds: Number(existing.deductions.tds ?? 0),
        otherDeductions:
          deductions > 0
            ? Math.max(0, round2(deductions - Number(existing.deductions.providentFund ?? 0) - Number(existing.deductions.professionalTax ?? 0) - Number(existing.deductions.tds ?? 0)))
            : Number(existing.deductions.otherDeductions ?? 0),
      }
    : {
        providentFund: 0,
        professionalTax: 0,
        tds: 0,
        otherDeductions: deductions,
      };

  const fields = {
    appUserId: staff?.appUserId ?? existing?.appUserId ?? null,
    employeeCode: expense.employeeCode || staff?.employeeCode || existing?.employeeCode || "",
    employeeName: expense.staffName || user?.fullName || existing?.employeeName || "",
    designation: expense.designation || staff?.jobTitle || existing?.designation || "",
    department: expense.department || staff?.department || existing?.department || "",
    joiningDate: staff?.joiningDate ?? existing?.joiningDate ?? null,
    salaryYear,
    earnings,
    deductions: deductionBreakdown,
    grossEarnings,
    totalDeductions: deductions,
    netSalary,
    paymentDate: expense.paymentDate || existing?.paymentDate || null,
    paymentReference: expense.paymentReference || existing?.paymentReference || "",
    paymentStatus: slipStatus,
    updatedAt: now,
  };

  if (existing) {
    return SalarySlip.findOneAndUpdate(
      { schoolId: expense.schoolId, id: existing.id },
      { $set: fields },
      { ...(mongoSession ? { session: mongoSession } : {}), returnDocument: "after" },
    ).lean();
  }

  const slipId = await nextId("salary_slips", mongoSession);
  const [created] = await SalarySlip.create(
    [
      {
        id: slipId,
        schoolId: expense.schoolId,
        staffIdentityId: expense.staffIdentityId,
        salaryMonth: expense.salaryMonth,
        financialYear: expense.financialYear,
        ...fields,
        createdAt: now,
      },
    ],
    mongoSession ? { session: mongoSession } : undefined,
  );
  return created.toObject();
}

// ---------------------------------------------------------------------------
// CATEGORIES
// ---------------------------------------------------------------------------

export async function listExpenseCategories(req, res) {
  const schoolId = req.actor.schoolId;
  await ensureDefaultCategories(schoolId, req.actor.appUserId);

  const includeInactive = req.query?.includeInactive === "true";
  const filter = { schoolId };
  if (!includeInactive) filter.isActive = true;

  const [categories, totals] = await Promise.all([
    ExpenseCategory.find(filter).sort({ name: 1 }).lean(),
    SchoolExpense.aggregate([
      { $match: { schoolId, status: { $ne: "cancelled" } } },
      {
        $group: {
          _id: "$categoryId",
          totalAmount: { $sum: { $ifNull: ["$finalAmount", "$amount"] } },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const totalByCat = new Map(totals.map((t) => [t._id, { totalAmount: round2(t.totalAmount), count: t.count }]));

  return res.set("Cache-Control", "no-store").json({
    categories: categories.map((c) => ({
      ...c,
      totalAmount: totalByCat.get(c.id)?.totalAmount ?? 0,
      expenseCount: totalByCat.get(c.id)?.count ?? 0,
    })),
  });
}

export async function createExpenseCategory(req, res) {
  const schoolId = req.actor.schoolId;
  const name = String(req.body?.name ?? "").trim();
  const description = String(req.body?.description ?? "").trim().slice(0, 300);
  const categoryType = ["salary", "utility", "maintenance", "transport", "academic", "events", "admin", "operational"].includes(req.body?.categoryType)
    ? req.body.categoryType
    : "operational";

  if (!name || name.length > 80) {
    throw new AppError(400, "VALIDATION_ERROR", "Category name must be 1 to 80 characters.");
  }

  const existing = await ExpenseCategory.findOne({
    schoolId,
    name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
  }).lean();
  if (existing) {
    throw new AppError(409, "DUPLICATE_CATEGORY", "An expense category with this name already exists.");
  }

  const id = await nextId("expense_categories");
  const now = new Date();
  const [created] = await ExpenseCategory.create([
    {
      id,
      schoolId,
      name,
      categoryType,
      description,
      isActive: true,
      createdBy: req.actor.appUserId,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  return res.status(201).json({ category: created.toObject() });
}

export async function updateExpenseCategory(req, res) {
  const schoolId = req.actor.schoolId;
  const categoryId = String(req.params.categoryId ?? "").trim();
  const existing = await ExpenseCategory.findOne({ schoolId, id: categoryId }).lean();
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Expense category not found.");
  }

  const updates = {
    updatedBy: req.actor.appUserId,
    updatedAt: new Date(),
  };

  if (req.body?.name !== undefined) {
    const name = String(req.body.name).trim();
    if (!name || name.length > 80) {
      throw new AppError(400, "VALIDATION_ERROR", "Category name must be 1 to 80 characters.");
    }
    const dup = await ExpenseCategory.findOne({
      schoolId,
      id: { $ne: categoryId },
      name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
    }).lean();
    if (dup) {
      throw new AppError(409, "DUPLICATE_CATEGORY", "Another category already uses this name.");
    }
    updates.name = name;
  }

  if (req.body?.description !== undefined) {
    updates.description = String(req.body.description).trim().slice(0, 300);
  }
  if (req.body?.categoryType !== undefined && ["salary", "utility", "maintenance", "transport", "academic", "events", "admin", "operational"].includes(req.body.categoryType)) {
    updates.categoryType = req.body.categoryType;
  }
  if (req.body?.isActive !== undefined) {
    updates.isActive = Boolean(req.body.isActive);
  }

  const updated = await ExpenseCategory.findOneAndUpdate(
    { schoolId, id: categoryId },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();

  if (updates.name && updates.name !== existing.name) {
    await SchoolExpense.updateMany(
      { schoolId, categoryId },
      { $set: { categoryName: updates.name } },
    );
  }

  return res.json({ category: updated });
}

// ---------------------------------------------------------------------------
// LIST & DASHBOARD
// ---------------------------------------------------------------------------

export async function listExpenses(req, res) {
  const schoolId = req.actor.schoolId;
  await ensureDefaultCategories(schoolId, req.actor.appUserId);

  const categoryId = typeof req.query?.categoryId === "string" ? req.query.categoryId.trim() : "";
  const status = typeof req.query?.status === "string" ? req.query.status.trim() : "";
  const paymentStatus = typeof req.query?.paymentStatus === "string" ? req.query.paymentStatus.trim() : "";
  const paymentMode = typeof req.query?.paymentMode === "string" ? req.query.paymentMode.trim() : "";
  const financialYear = typeof req.query?.financialYear === "string" ? req.query.financialYear.trim() : "";
  const sessionId = typeof req.query?.sessionId === "string" ? req.query.sessionId.trim() : "";
  const expenseKind = typeof req.query?.expenseKind === "string" ? req.query.expenseKind.trim() : "";
  const from = typeof req.query?.from === "string" && req.query.from.trim() ? assertDate(req.query.from, "from") : "";
  const to = typeof req.query?.to === "string" && req.query.to.trim() ? assertDate(req.query.to, "to") : "";
  const q = typeof req.query?.q === "string" ? req.query.q.trim().toLowerCase() : "";
  const sortBy = req.query?.sortBy === "amount" ? "amount" : "date";
  const sortDir = req.query?.sortDir === "asc" ? 1 : -1;
  const page = Math.max(1, Number(req.query?.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(req.query?.pageSize) || 25));

  const filter = { schoolId };
  if (categoryId) filter.categoryId = categoryId;
  if (status) {
    filter.status = status === "pending_approval" ? { $in: ["pending_approval", "recorded"] } : status;
  }
  if (["unpaid", "partially_paid", "paid"].includes(paymentStatus)) filter.paymentStatus = paymentStatus;
  if (PAYMENT_MODES.has(paymentMode)) filter.paymentMode = paymentMode;
  if (financialYear) filter.financialYear = financialYear;
  if (sessionId) filter.$or = [{ sessionId }, { sessionId: null }, { sessionId: "" }];
  if (["general", "salary"].includes(expenseKind)) filter.expenseKind = expenseKind;
  if (from || to) {
    filter.expenseDate = {};
    if (from) filter.expenseDate.$gte = from;
    if (to) filter.expenseDate.$lte = to;
  }

  const feeFilter = { schoolId, status: { $in: ["confirmed", "paid", "settled"] } };
  if (sessionId) feeFilter.sessionId = sessionId;

  const [allSchoolExpenses, filteredRows, categories, confirmedPayments, staffRows, salarySlips] = await Promise.all([
    SchoolExpense.find({ schoolId }).lean(),
    SchoolExpense.find(filter)
      .sort(sortBy === "amount" ? { finalAmount: sortDir, amount: sortDir, id: -1 } : { expenseDate: sortDir, createdAt: sortDir, id: -1 })
      .lean(),
    ExpenseCategory.find({ schoolId }).sort({ name: 1 }).lean(),
    FeePayment.find(feeFilter).select({ amount: 1, paymentDate: 1, sessionId: 1 }).lean(),
    StaffIdentity.find({ schoolId, isActive: true }).lean(),
    SalarySlip.find({ schoolId }).sort({ salaryYear: -1, createdAt: -1 }).lean(),
  ]);

  const userIds = [...new Set(staffRows.map((s) => s.appUserId).filter(Boolean))];
  const users = userIds.length ? await AppUser.find({ schoolId, id: { $in: userIds } }).lean() : [];
  const userById = new Map(users.map((u) => [u.id, u]));

  const staff = staffRows.map((s) => ({
    id: s.id,
    employeeCode: s.employeeCode,
    fullName: userById.get(s.appUserId)?.fullName || s.employeeCode,
    jobTitle: s.jobTitle || "",
    department: s.department || "",
  }));

  let matched = filteredRows.map(normalizeExpense);
  if (q) {
    matched = matched.filter(
      (r) =>
        r.id.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        (r.vendorName || "").toLowerCase().includes(q) ||
        (r.staffName || "").toLowerCase().includes(q) ||
        (r.invoiceNumber || "").toLowerCase().includes(q),
    );
  }

  const totalCount = matched.length;
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));
  const pagedExpenses = matched.slice((page - 1) * pageSize, page * pageSize);

  const today = todayIsoIST();
  const currentMonth = today.slice(0, 7);
  const normalizedAll = allSchoolExpenses.map(normalizeExpense);
  const activeAll = normalizedAll.filter((e) => !["cancelled", "rejected"].includes(e.status));

  const sumAmount = (arr) => round2(arr.reduce((s, e) => s + Number(e.finalAmount || e.amount || 0), 0));
  const sumPaid = (arr) => round2(arr.reduce((s, e) => s + Number(e.paidAmount || 0), 0));
  const sumRemaining = (arr) => round2(arr.reduce((s, e) => s + Number(e.remainingAmount || 0), 0));

  const totalExpenses = sumAmount(activeAll);
  const currentMonthExpenses = sumAmount(activeAll.filter((e) => String(e.expenseDate).startsWith(currentMonth)));
  const todaysExpenses = sumAmount(activeAll.filter((e) => e.expenseDate === today));
  const pendingApprovalTotal = sumAmount(normalizedAll.filter((e) => ["pending_approval", "recorded"].includes(e.status)));
  const approvedTotal = sumAmount(normalizedAll.filter((e) => e.status === "approved"));
  const paidTotal = sumPaid(activeAll);
  const unpaidTotal = sumRemaining(activeAll);
  const cancelledTotal = sumAmount(normalizedAll.filter((e) => e.status === "cancelled"));

  const salaryTotal = sumAmount(activeAll.filter((e) => e.expenseKind === "salary"));
  const operationalTotal = round2(totalExpenses - salaryTotal);

  const filteredPayments = confirmedPayments.filter((p) => {
    const d = p.paymentDate ? String(p.paymentDate).slice(0, 10) : "";
    if (from && d && d < from) return false;
    if (to && d && d > to) return false;
    return true;
  });
  // FeePayment.amount is stored in paise; convert to rupees for parity with SchoolExpense amounts.
  const totalIncome = round2(filteredPayments.reduce((s, p) => s + Number(p.amount || 0) / 100, 0));

  const byCategoryMap = new Map();
  const monthlyMap = new Map();
  for (const e of activeAll) {
    const catName = e.categoryName || "Other";
    byCategoryMap.set(catName, round2((byCategoryMap.get(catName) ?? 0) + Number(e.finalAmount || 0)));
    const monthKey = String(e.expenseDate || "").slice(0, 7);
    if (monthKey) {
      monthlyMap.set(monthKey, round2((monthlyMap.get(monthKey) ?? 0) + Number(e.finalAmount || 0)));
    }
  }

  const categoryBreakdown = [...byCategoryMap.entries()]
    .map(([categoryName, total]) => ({ categoryName, total }))
    .sort((a, b) => b.total - a.total);

  const monthlyTrend = [...monthlyMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([month, total]) => ({ month, total }));

  const financialYears = [...new Set(normalizedAll.map((e) => e.financialYear).filter(Boolean))].sort().reverse();
  const sortLatest = (a, b) =>
    String(b.expenseDate || "").localeCompare(String(a.expenseDate || "")) ||
    new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime() ||
    String(b.id || "").localeCompare(String(a.id || ""));
  const pendingApprovals = normalizedAll
    .filter((e) => ["pending_approval", "recorded"].includes(e.status))
    .sort(sortLatest);
  const salaryExpenses = normalizedAll
    .filter((e) => e.expenseKind === "salary")
    .sort(sortLatest);

  return res.set("Cache-Control", "no-store").json({
    expenses: pagedExpenses,
    pendingApprovals,
    salaryExpenses,
    pagination: { page, pageSize, total: totalCount, pageCount },
    categories,
    staff,
    salarySlips: salarySlips.map((s) => ({
      id: s.id,
      staffIdentityId: s.staffIdentityId,
      employeeCode: s.employeeCode,
      employeeName: s.employeeName,
      designation: s.designation,
      department: s.department,
      salaryMonth: s.salaryMonth,
      financialYear: s.financialYear,
      basicSalary: s.earnings?.basicSalary ?? 0,
      allowances: round2((s.earnings?.hra ?? 0) + (s.earnings?.da ?? 0) + (s.earnings?.otherAllowances ?? 0) + (s.earnings?.additionalEarnings ?? 0)),
      deductions: s.totalDeductions ?? 0,
      netSalary: s.netSalary ?? 0,
    })),
    financialYears,
    summary: {
      totalExpenses,
      currentMonthExpenses,
      todaysExpenses,
      pendingApprovalTotal,
      pendingApprovalCount: normalizedAll.filter((e) => ["pending_approval", "recorded"].includes(e.status)).length,
      approvedTotal,
      paidTotal,
      unpaidTotal,
      cancelledTotal,
      totalIncome,
      netBalance: round2(totalIncome - totalExpenses),
      salaryTotal,
      operationalTotal,
      categoryBreakdown,
      monthlyTrend,
    },
  });
}

// ---------------------------------------------------------------------------
// GET SINGLE EXPENSE DETAILS
// ---------------------------------------------------------------------------

export async function getExpenseDetails(req, res) {
  const schoolId = req.actor.schoolId;
  const expenseId = String(req.params.expenseId ?? "").trim();

  const [expense, payments] = await Promise.all([
    SchoolExpense.findOne({ schoolId, id: expenseId }).lean(),
    ExpensePayment.find({ schoolId, expenseId }).sort({ paymentDate: -1, createdAt: -1 }).lean(),
  ]);

  if (!expense) {
    throw new AppError(404, "NOT_FOUND", "Expense not found.");
  }

  return res.set("Cache-Control", "no-store").json({
    expense: normalizeExpense(expense),
    payments,
  });
}

// ---------------------------------------------------------------------------
// CREATE & EDIT EXPENSE
// ---------------------------------------------------------------------------

export async function createExpense(req, res) {
  const schoolId = req.actor.schoolId;
  const expenseKind = req.body?.expenseKind === "salary" ? "salary" : "general";
  const categoryId = String(req.body?.categoryId ?? "").trim();
  const title = String(req.body?.title ?? "").trim();
  const description = String(req.body?.description ?? "").trim().slice(0, 1000);
  const remarks = String(req.body?.remarks ?? "").trim().slice(0, 500);
  const department = String(req.body?.department ?? "").trim().slice(0, 120);
  const expenseDate = assertDate(req.body?.expenseDate || todayIsoIST(), "expenseDate");
  const financialYear = String(req.body?.financialYear ?? "").trim() || deriveFinancialYear(expenseDate);
  const sessionId = typeof req.body?.sessionId === "string" && req.body.sessionId.trim() ? req.body.sessionId.trim() : null;

  const vendorName = String(req.body?.vendorName ?? "").trim().slice(0, 160);
  const vendorPhone = String(req.body?.vendorPhone ?? "").trim().slice(0, 40);
  const vendorAddress = String(req.body?.vendorAddress ?? "").trim().slice(0, 300);
  const invoiceNumber = String(req.body?.invoiceNumber ?? "").trim().slice(0, 80);
  const gstNumber = String(req.body?.gstNumber ?? "").trim().slice(0, 40);

  const amount = Number(req.body?.amount);
  const taxAmount = Math.max(0, Number(req.body?.taxAmount ?? 0) || 0);
  const discountAmount = Math.max(0, Number(req.body?.discountAmount ?? 0) || 0);
  const finalAmount = round2(amount + taxAmount - discountAmount);

  if (!categoryId) {
    throw new AppError(400, "VALIDATION_ERROR", "Expense category is required.");
  }
  if (!title || title.length > 200) {
    throw new AppError(400, "VALIDATION_ERROR", "Expense title must be 1 to 200 characters.");
  }
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(finalAmount) || finalAmount <= 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Final expense amount must be greater than zero.");
  }

  const category = await ExpenseCategory.findOne({ schoolId, id: categoryId, isActive: true }).lean();
  if (!category) {
    throw new AppError(404, "CATEGORY_NOT_FOUND", "Active expense category not found.");
  }

  let salaryFields = {};
  if (expenseKind === "salary") {
    const staffIdentityId = String(req.body?.staffIdentityId ?? "").trim();
    const salaryMonth = String(req.body?.salaryMonth ?? "").trim();
    if (!staffIdentityId || !salaryMonth) {
      throw new AppError(400, "VALIDATION_ERROR", "Staff member and salary month are required for salary expenses.");
    }
    const staff = await StaffIdentity.findOne({ schoolId, id: staffIdentityId, isActive: true }).lean();
    if (!staff) {
      throw new AppError(404, "STAFF_NOT_FOUND", "Staff member not found.");
    }
    assertScope(req.actor, "employee", staffIdentityId);
    if (staff.department) assertScope(req.actor, "department", staff.department);
    assertScope(req.actor, "payroll_period", [financialYear, `${financialYear}:${salaryMonth}`]);
    const user = await AppUser.findOne({ schoolId, id: staff.appUserId }).lean();
    const duplicate = await SchoolExpense.findOne({
      schoolId,
      expenseKind: "salary",
      staffIdentityId,
      financialYear,
      salaryMonth,
      status: { $ne: "cancelled" },
    }).lean();
    if (duplicate) {
      throw new AppError(409, "DUPLICATE_SALARY_EXPENSE", `Salary expense already recorded for ${user?.fullName || staff.employeeCode} (${salaryMonth}, ${financialYear}).`);
    }
    salaryFields = {
      staffIdentityId: staff.id,
      employeeCode: staff.employeeCode,
      staffName: user?.fullName || staff.employeeCode,
      designation: String(req.body?.designation ?? staff.jobTitle ?? "").trim(),
      department: department || staff.department || "",
      salaryMonth,
      basicSalary: round2(req.body?.basicSalary ?? 0),
      allowances: round2(req.body?.allowances ?? 0),
      deductions: round2(req.body?.deductions ?? 0),
    };
  }

  const paymentMode = PAYMENT_MODES.has(req.body?.paymentMode) ? req.body.paymentMode : "cash";
  const paymentReference = String(req.body?.paymentReference ?? "").trim().slice(0, 120);
  const initialPaid = Math.max(0, round2(req.body?.initialPaidAmount ?? 0));
  if (initialPaid > finalAmount) {
    throw new AppError(400, "VALIDATION_ERROR", "Paid amount cannot exceed final expense amount.");
  }
  const paymentDate = initialPaid > 0
    ? assertDate(req.body?.paymentDate || expenseDate, "paymentDate")
    : null;

  const rawAttachments = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
  const parsedAttachments = rawAttachments.slice(0, 5).map((item) => parseAttachment(item));

  const submitStatus = req.body?.status === "draft" ? "draft" : "pending_approval";
  const id = await nextId("school_expenses");
  const now = new Date();

  const uploadedAttachments = [];
  for (const att of parsedAttachments) {
    const attId = crypto.randomUUID();
    const objectKey = `schools/${schoolId}/expenses/${id}-${attId}`;
    await uploadObject(objectKey, att.bytes, { contentType: att.contentType });
    uploadedAttachments.push({
      id: attId,
      kind: att.kind,
      objectKey,
      fileName: att.fileName,
      contentType: att.contentType,
      sizeBytes: att.bytes.length,
      uploadedBy: req.actor.appUserId,
      uploadedAt: now,
    });
  }

  const remainingAmount = round2(finalAmount - initialPaid);
  const paymentStatus = initialPaid <= 0 ? "unpaid" : remainingAmount <= 0 ? "paid" : "partially_paid";

  const created = await withMongoTransaction(async (session) => {
    const [expDoc] = await SchoolExpense.create(
      [
        {
          id,
          schoolId,
          sessionId,
          financialYear,
          department,
          expenseKind,
          categoryId: category.id,
          categoryName: category.name,
          title,
          description,
          remarks,
          vendorName: salaryFields.staffName || vendorName,
          vendorPhone,
          vendorAddress,
          invoiceNumber,
          gstNumber,
          ...salaryFields,
          amount: round2(amount),
          taxAmount: round2(taxAmount),
          discountAmount: round2(discountAmount),
          finalAmount,
          paidAmount: initialPaid,
          remainingAmount,
          expenseDate,
          paymentDate,
          paymentMode,
          paymentReference,
          paymentStatus,
          status: submitStatus,
          submittedAt: submitStatus === "pending_approval" ? now : null,
          recordedByUserId: req.actor.appUserId,
          recordedByName: req.actor.fullName || "Accounts",
          attachments: uploadedAttachments,
          activityLog: [
            {
              action: submitStatus === "draft" ? "created_draft" : "submitted_for_approval",
              actorUserId: req.actor.appUserId,
              actorName: req.actor.fullName || "Accounts",
              note: remarks || title,
              at: now,
            },
          ],
          createdAt: now,
          updatedAt: now,
        },
      ],
      { session },
    );

    if (initialPaid > 0) {
      const payId = await nextId("expense_payments", session);
      await ExpensePayment.create(
        [
          {
            id: payId,
            schoolId,
            expenseId: id,
            amount: initialPaid,
            paymentDate,
            paymentMode,
            paymentReference,
            remarks: "Initial payment recorded with expense",
            recordedByUserId: req.actor.appUserId,
            recordedByName: req.actor.fullName || "Accounts",
            createdAt: now,
          },
        ],
        { session },
      );
    }

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "expense.created",
          targetType: "school_expense",
          targetId: id,
          metadata: { title, finalAmount, categoryName: category.name, status: submitStatus },
          createdAt: now,
        },
      ],
      { session },
    );

    return expDoc.toObject();
  });

  return res.status(201).json({ expense: normalizeExpense(created) });
}

export async function updateExpense(req, res) {
  const schoolId = req.actor.schoolId;
  const expenseId = String(req.params.expenseId ?? "").trim();

  const existing = await SchoolExpense.findOne({ schoolId, id: expenseId }).lean();
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Expense not found.");
  }
  if (!["draft", "pending_approval", "recorded", "rejected"].includes(existing.status)) {
    throw new AppError(409, "INVALID_STATUS", "Approved or cancelled expenses cannot be edited directly.");
  }

  const now = new Date();
  const updates = {
    updatedByUserId: req.actor.appUserId,
    updatedByName: req.actor.fullName || "Accounts",
    updatedAt: now,
  };

  if (req.body?.title !== undefined) {
    const title = String(req.body.title).trim();
    if (!title || title.length > 200) {
      throw new AppError(400, "VALIDATION_ERROR", "Title must be 1 to 200 characters.");
    }
    updates.title = title;
  }
  if (req.body?.description !== undefined) updates.description = String(req.body.description).trim().slice(0, 1000);
  if (req.body?.remarks !== undefined) updates.remarks = String(req.body.remarks).trim().slice(0, 500);
  if (req.body?.vendorName !== undefined) updates.vendorName = String(req.body.vendorName).trim().slice(0, 160);
  if (req.body?.invoiceNumber !== undefined) updates.invoiceNumber = String(req.body.invoiceNumber).trim().slice(0, 80);
  if (req.body?.expenseDate !== undefined) updates.expenseDate = assertDate(req.body.expenseDate, "expenseDate");

  const nextAmount = req.body?.amount !== undefined ? Number(req.body.amount) : existing.amount;
  const nextTax = req.body?.taxAmount !== undefined ? Math.max(0, Number(req.body.taxAmount) || 0) : (existing.taxAmount ?? 0);
  const nextDiscount = req.body?.discountAmount !== undefined ? Math.max(0, Number(req.body.discountAmount) || 0) : (existing.discountAmount ?? 0);
  const nextFinal = round2(nextAmount + nextTax - nextDiscount);

  if (!Number.isFinite(nextFinal) || nextFinal <= 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Final amount must be greater than zero.");
  }
  if (nextFinal < (existing.paidAmount ?? 0)) {
    throw new AppError(400, "VALIDATION_ERROR", "Final amount cannot be less than already paid amount.");
  }
  updates.amount = round2(nextAmount);
  updates.taxAmount = round2(nextTax);
  updates.discountAmount = round2(nextDiscount);
  updates.finalAmount = nextFinal;
  updates.remainingAmount = round2(nextFinal - (existing.paidAmount ?? 0));
  updates.paymentStatus = (existing.paidAmount ?? 0) <= 0 ? "unpaid" : updates.remainingAmount <= 0 ? "paid" : "partially_paid";

  if (req.body?.submitForApproval) {
    updates.status = "pending_approval";
    updates.submittedAt = now;
  }

  const updated = await SchoolExpense.findOneAndUpdate(
    { schoolId, id: expenseId },
    {
      $set: updates,
      $push: {
        activityLog: {
          action: req.body?.submitForApproval ? "resubmitted_for_approval" : "updated",
          actorUserId: req.actor.appUserId,
          actorName: req.actor.fullName || "Accounts",
          note: "Expense details updated",
          at: now,
        },
      },
    },
    { returnDocument: "after" },
  ).lean();

  return res.json({ expense: normalizeExpense(updated) });
}

export async function submitExpenseForApproval(req, res) {
  const schoolId = req.actor.schoolId;
  const expenseId = String(req.params.expenseId ?? "").trim();
  const now = new Date();

  const updated = await SchoolExpense.findOneAndUpdate(
    { schoolId, id: expenseId, status: { $in: ["draft", "rejected"] } },
    {
      $set: { status: "pending_approval", submittedAt: now, updatedAt: now },
      $push: {
        activityLog: {
          action: "submitted_for_approval",
          actorUserId: req.actor.appUserId,
          actorName: req.actor.fullName || "Accounts",
          note: "Submitted for Principal/Admin approval",
          at: now,
        },
      },
    },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw new AppError(404, "NOT_FOUND", "Draft or rejected expense not found.");
  }

  return res.json({ expense: normalizeExpense(updated) });
}

// ---------------------------------------------------------------------------
// APPROVAL & CANCELLATION
// ---------------------------------------------------------------------------

export async function approveExpense(req, res) {
  const schoolId = req.actor.schoolId;
  const expenseId = String(req.params.expenseId ?? "").trim();
  const remarks = String(req.body?.remarks ?? "").trim().slice(0, 500);
  const now = new Date();
  const authorizationPolicy = await getSchoolAuthorizationPolicy(schoolId);

  const existing = await SchoolExpense.findOne({
    schoolId,
    id: expenseId,
    status: { $in: ["pending_approval", "recorded"] },
  }).lean();
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Pending expense not found or already processed.");
  }
  if (existing.expenseKind === "salary") {
    assertScope(req.actor, "employee", existing.staffIdentityId);
    if (existing.department) assertScope(req.actor, "department", existing.department);
    assertScope(req.actor, "payroll_period", [existing.financialYear, `${existing.financialYear}:${existing.salaryMonth}`]);
    if (authorizationPolicy.payroll.principalApprovalRequired && !req.actor.roles.includes("principal")) {
      throw new AppError(403, "PRINCIPAL_PAYROLL_APPROVAL_REQUIRED", "Principal approval is required for payroll.");
    }
    if (!req.actor.roles.some((role) => ["principal", "admin"].includes(role)) && !authorizationPolicy.payroll.accountantCanProcess) {
      throw new AppError(403, "PAYROLL_PROCESSING_FORBIDDEN", "Accountant payroll processing is disabled by school policy.");
    }
  }

  const finalAmount = round2(existing.finalAmount || existing.amount || 0);
  const existingPaid = round2(existing.paidAmount ?? 0);
  const existingRemaining = Math.max(0, round2(finalAmount - existingPaid));
  const existingPaymentStatus = existingPaid <= 0
    ? "unpaid"
    : existingRemaining <= 0
      ? "paid"
      : "partially_paid";
  const updated = await SchoolExpense.findOneAndUpdate(
    { schoolId, id: expenseId, status: { $in: ["pending_approval", "recorded"] } },
    {
      $set: {
        status: "approved",
        paymentStatus: existingPaymentStatus,
        paidAmount: existingPaid,
        remainingAmount: existingRemaining,
        approvedByUserId: req.actor.appUserId,
        approvedByName: req.actor.fullName || "Principal",
        approvalRemarks: remarks,
        approvedAt: now,
        updatedAt: now,
      },
      $push: {
        activityLog: {
          action: "approved",
          actorUserId: req.actor.appUserId,
          actorName: req.actor.fullName || "Principal",
          note: remarks || "Expense approved",
          at: now,
        },
      },
    },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw new AppError(404, "NOT_FOUND", "Pending expense not found or already processed.");
  }

  if (updated.expenseKind === "salary") {
    await syncSalarySlipFromExpense(updated);
  }

  const auditId = await nextId("audit_events");
  await AuditEvent.create([
    {
      id: auditId,
      schoolId,
      actorUserId: req.actor.appUserId,
      action: "expense.approved",
      targetType: "school_expense",
      targetId: expenseId,
      metadata: { finalAmount: updated.finalAmount ?? updated.amount, title: updated.title, remarks },
      createdAt: now,
    },
  ]);

  return res.json({ expense: normalizeExpense(updated) });
}

export async function rejectExpense(req, res) {
  const schoolId = req.actor.schoolId;
  const expenseId = String(req.params.expenseId ?? "").trim();
  const reason = String(req.body?.reason ?? "").trim().slice(0, 500);
  if (!reason) {
    throw new AppError(400, "VALIDATION_ERROR", "Rejection remarks are required.");
  }

  const now = new Date();
  const existing = await SchoolExpense.findOne({
    schoolId,
    id: expenseId,
    status: { $in: ["pending_approval", "recorded"] },
  }).lean();
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Pending expense not found or already processed.");
  }

  const finalAmount = round2(existing.finalAmount || existing.amount || 0);
  const updated = await SchoolExpense.findOneAndUpdate(
    { schoolId, id: expenseId, status: { $in: ["pending_approval", "recorded"] } },
    {
      $set: {
        status: "rejected",
        paymentStatus: "unpaid",
        paidAmount: 0,
        remainingAmount: finalAmount,
        paymentDate: null,
        rejectedByUserId: req.actor.appUserId,
        rejectedByName: req.actor.fullName || "Principal",
        rejectedReason: reason,
        rejectedAt: now,
        updatedAt: now,
      },
      $push: {
        activityLog: {
          action: "rejected",
          actorUserId: req.actor.appUserId,
          actorName: req.actor.fullName || "Principal",
          note: reason,
          at: now,
        },
      },
    },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw new AppError(404, "NOT_FOUND", "Pending expense not found or already processed.");
  }

  const auditId = await nextId("audit_events");
  await AuditEvent.create([
    {
      id: auditId,
      schoolId,
      actorUserId: req.actor.appUserId,
      action: "expense.rejected",
      targetType: "school_expense",
      targetId: expenseId,
      metadata: { reason },
      createdAt: now,
    },
  ]);

  return res.json({ expense: normalizeExpense(updated) });
}

export async function cancelExpense(req, res) {
  const schoolId = req.actor.schoolId;
  const expenseId = String(req.params.expenseId ?? "").trim();
  const reason = String(req.body?.reason ?? "").trim().slice(0, 300);
  if (!reason) {
    throw new AppError(400, "VALIDATION_ERROR", "Cancellation reason is required.");
  }

  const now = new Date();
  const updated = await SchoolExpense.findOneAndUpdate(
    { schoolId, id: expenseId, status: { $ne: "cancelled" } },
    {
      $set: {
        status: "cancelled",
        cancelledByUserId: req.actor.appUserId,
        cancelledReason: reason,
        cancelledAt: now,
        updatedAt: now,
      },
      $push: {
        activityLog: {
          action: "cancelled",
          actorUserId: req.actor.appUserId,
          actorName: req.actor.fullName || "Accounts",
          note: reason,
          at: now,
        },
      },
    },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw new AppError(404, "NOT_FOUND", "Expense not found or already cancelled.");
  }

  if (updated.expenseKind === "salary") {
    await syncSalarySlipFromExpense(updated);
  }

  const auditId = await nextId("audit_events");
  await AuditEvent.create([
    {
      id: auditId,
      schoolId,
      actorUserId: req.actor.appUserId,
      action: "expense.cancelled",
      targetType: "school_expense",
      targetId: expenseId,
      metadata: { reason },
      createdAt: now,
    },
  ]);

  return res.json({ expense: normalizeExpense(updated) });
}

// ---------------------------------------------------------------------------
// PAYMENTS (INSTALLMENTS) & ATTACHMENTS
// ---------------------------------------------------------------------------

export async function listExpensePayments(req, res) {
  const schoolId = req.actor.schoolId;
  const expenseId = String(req.params.expenseId ?? "").trim();
  const payments = await ExpensePayment.find({ schoolId, expenseId })
    .sort({ paymentDate: -1, createdAt: -1 })
    .lean();
  return res.set("Cache-Control", "no-store").json({ payments });
}

export async function recordExpensePayment(req, res) {
  const schoolId = req.actor.schoolId;
  const expenseId = String(req.params.expenseId ?? "").trim();
  const amount = round2(req.body?.amount);
  const paymentDate = assertDate(req.body?.paymentDate || todayIsoIST(), "paymentDate");
  const paymentMode = PAYMENT_MODES.has(req.body?.paymentMode) ? req.body.paymentMode : "cash";
  const paymentReference = String(req.body?.paymentReference ?? "").trim().slice(0, 120);
  const remarks = String(req.body?.remarks ?? "").trim().slice(0, 500);
  const parsedReceipt = req.body?.receipt ? parseAttachment(req.body.receipt, "receipt") : null;

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Payment amount must be greater than zero.");
  }

  const result = await withMongoTransaction(async (session) => {
    const expense = await SchoolExpense.findOne({ schoolId, id: expenseId }, null, { session }).lean();
    if (!expense) {
      throw new AppError(404, "NOT_FOUND", "Expense not found.");
    }
    if (["cancelled", "rejected"].includes(expense.status)) {
      throw new AppError(409, "INVALID_STATUS", "Cannot record payment for a cancelled or rejected expense.");
    }

    const finalAmount = Number(expense.finalAmount || expense.amount || 0);
    const currentPaid = Number(expense.paidAmount ?? 0);
    const currentRemaining = round2(finalAmount - currentPaid);
    if (amount > currentRemaining) {
      throw new AppError(
        400,
        "OVERPAYMENT",
        `Payment amount exceeds remaining balance (${currentRemaining}).`,
      );
    }

    const payId = await nextId("expense_payments", session);
    const now = new Date();
    let receiptObjectKey = null;
    if (parsedReceipt) {
      receiptObjectKey = `schools/${schoolId}/expense-payments/${payId}-${crypto.randomUUID()}`;
      await uploadObject(receiptObjectKey, parsedReceipt.bytes, {
        contentType: parsedReceipt.contentType,
      });
    }

    const [paymentDoc] = await ExpensePayment.create(
      [
        {
          id: payId,
          schoolId,
          expenseId,
          amount,
          paymentDate,
          paymentMode,
          paymentReference,
          remarks,
          receiptObjectKey,
          receiptFileName: parsedReceipt?.fileName ?? null,
          receiptContentType: parsedReceipt?.contentType ?? null,
          recordedByUserId: req.actor.appUserId,
          recordedByName: req.actor.fullName || "Accounts",
          createdAt: now,
        },
      ],
      { session },
    );

    const newPaid = round2(currentPaid + amount);
    const newRemaining = Math.max(0, round2(finalAmount - newPaid));
    const newPaymentStatus = newRemaining <= 0 ? "paid" : "partially_paid";

    const updatedExpense = await SchoolExpense.findOneAndUpdate(
      { schoolId, id: expenseId },
      {
        $set: {
          paidAmount: newPaid,
          remainingAmount: newRemaining,
          paymentStatus: newPaymentStatus,
          paymentDate,
          paymentMode,
          paymentReference: paymentReference || expense.paymentReference,
          updatedAt: now,
        },
        $push: {
          activityLog: {
            action: newPaymentStatus === "paid" ? "fully_paid" : "partial_payment_recorded",
            actorUserId: req.actor.appUserId,
            actorName: req.actor.fullName || "Accounts",
            note: `Paid ${amount} via ${paymentMode}${paymentReference ? ` (Ref: ${paymentReference})` : ""}`,
            at: now,
          },
        },
      },
      { session, returnDocument: "after" },
    ).lean();

    if (updatedExpense?.expenseKind === "salary" && updatedExpense.status === "approved") {
      await syncSalarySlipFromExpense(updatedExpense, session);
    }

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "expense.payment_recorded",
          targetType: "expense_payment",
          targetId: payId,
          metadata: { expenseId, amount, paymentMode, newPaymentStatus },
          createdAt: now,
        },
      ],
      { session },
    );

    return { payment: paymentDoc.toObject(), expense: normalizeExpense(updatedExpense) };
  });

  return res.status(201).json(result);
}

export async function downloadExpenseAttachment(req, res) {
  const schoolId = req.actor.schoolId;
  const expenseId = String(req.params.expenseId ?? "").trim();
  const attachmentId = String(req.params.attachmentId ?? "").trim();

  const expense = await SchoolExpense.findOne({ schoolId, id: expenseId }).lean();
  if (!expense) {
    throw new AppError(404, "NOT_FOUND", "Expense not found.");
  }
  const attachment = (expense.attachments ?? []).find((a) => a.id === attachmentId);
  if (!attachment) {
    throw new AppError(404, "NOT_FOUND", "Attachment not found.");
  }

  const { bytes } = await downloadObject(attachment.objectKey);
  const fileName = sanitizeFileName(attachment.fileName);
  res.setHeader("Content-Type", attachment.contentType || "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).send(bytes);
}

// ---------------------------------------------------------------------------
// LEDGER & REPORTS
// ---------------------------------------------------------------------------

export async function getExpenseLedger(req, res) {
  const schoolId = req.actor.schoolId;
  const categoryId = typeof req.query?.categoryId === "string" ? req.query.categoryId.trim() : "";
  const financialYear = typeof req.query?.financialYear === "string" ? req.query.financialYear.trim() : "";
  const vendor = typeof req.query?.vendor === "string" ? req.query.vendor.trim().toLowerCase() : "";
  const expenseKind = typeof req.query?.expenseKind === "string" ? req.query.expenseKind.trim() : "";
  const from = typeof req.query?.from === "string" && req.query.from.trim() ? assertDate(req.query.from, "from") : "";
  const to = typeof req.query?.to === "string" && req.query.to.trim() ? assertDate(req.query.to, "to") : "";

  const filter = { schoolId, status: { $nin: ["cancelled", "rejected"] } };
  if (categoryId) filter.categoryId = categoryId;
  if (financialYear) filter.financialYear = financialYear;
  if (["general", "salary"].includes(expenseKind)) filter.expenseKind = expenseKind;
  if (from || to) {
    filter.expenseDate = {};
    if (from) filter.expenseDate.$gte = from;
    if (to) filter.expenseDate.$lte = to;
  }

  const rows = await SchoolExpense.find(filter).sort({ expenseDate: -1, id: -1 }).lean();
  let ledgerRows = rows.map(normalizeExpense);
  if (vendor) {
    ledgerRows = ledgerRows.filter((r) => (r.vendorName || "").toLowerCase().includes(vendor));
  }

  const entries = ledgerRows.map((e) => ({
    transactionId: e.id,
    transactionDate: e.expenseDate,
    financialYear: e.financialYear,
    categoryName: e.categoryName,
    vendorName: e.vendorName || e.staffName || "—",
    description: e.title,
    debitAmount: e.finalAmount,
    paymentAmount: e.paidAmount,
    balance: e.remainingAmount,
    paymentMode: e.paymentMode,
    referenceNumber: e.paymentReference || e.invoiceNumber || "—",
    approvalStatus: e.approvalStatus,
    paymentStatus: e.paymentStatus,
  }));

  const totals = {
    totalDebit: round2(entries.reduce((s, r) => s + r.debitAmount, 0)),
    totalPaid: round2(entries.reduce((s, r) => s + r.paymentAmount, 0)),
    totalBalance: round2(entries.reduce((s, r) => s + r.balance, 0)),
  };

  return res.set("Cache-Control", "no-store").json({ entries, totals });
}

export async function getExpenseReports(req, res) {
  const schoolId = req.actor.schoolId;
  const reportType = String(req.query?.type ?? "monthly").trim();
  const from = typeof req.query?.from === "string" && req.query.from.trim() ? assertDate(req.query.from, "from") : "";
  const to = typeof req.query?.to === "string" && req.query.to.trim() ? assertDate(req.query.to, "to") : "";
  const financialYear = typeof req.query?.financialYear === "string" ? req.query.financialYear.trim() : "";
  const categoryId = typeof req.query?.categoryId === "string" ? req.query.categoryId.trim() : "";

  const filter = { schoolId };
  if (financialYear) filter.financialYear = financialYear;
  if (categoryId) filter.categoryId = categoryId;
  if (from || to) {
    filter.expenseDate = {};
    if (from) filter.expenseDate.$gte = from;
    if (to) filter.expenseDate.$lte = to;
  }

  const [expensesRaw, paymentsRaw, feePayments] = await Promise.all([
    SchoolExpense.find(filter).sort({ expenseDate: -1 }).lean(),
    ExpensePayment.find({ schoolId }).sort({ paymentDate: -1 }).lean(),
    FeePayment.find({ schoolId, status: { $in: ["confirmed", "paid", "settled"] } }).select({ amount: 1, paymentDate: 1 }).lean(),
  ]);

  const expenses = expensesRaw.map(normalizeExpense);
  const active = expenses.filter((e) => !["cancelled", "rejected"].includes(e.status));

  let rows = [];
  if (reportType === "daily") {
    const map = new Map();
    for (const e of active) {
      if (!map.has(e.expenseDate)) map.set(e.expenseDate, { label: e.expenseDate, count: 0, totalAmount: 0, paidAmount: 0 });
      const b = map.get(e.expenseDate);
      b.count += 1;
      b.totalAmount = round2(b.totalAmount + e.finalAmount);
      b.paidAmount = round2(b.paidAmount + e.paidAmount);
    }
    rows = [...map.values()];
  } else if (reportType === "monthly") {
    const map = new Map();
    for (const e of active) {
      const m = String(e.expenseDate).slice(0, 7);
      if (!map.has(m)) map.set(m, { label: m, count: 0, totalAmount: 0, paidAmount: 0 });
      const b = map.get(m);
      b.count += 1;
      b.totalAmount = round2(b.totalAmount + e.finalAmount);
      b.paidAmount = round2(b.paidAmount + e.paidAmount);
    }
    rows = [...map.values()];
  } else if (reportType === "annual") {
    const map = new Map();
    for (const e of active) {
      const fy = e.financialYear || deriveFinancialYear(e.expenseDate);
      if (!map.has(fy)) map.set(fy, { label: fy, count: 0, totalAmount: 0, paidAmount: 0 });
      const b = map.get(fy);
      b.count += 1;
      b.totalAmount = round2(b.totalAmount + e.finalAmount);
      b.paidAmount = round2(b.paidAmount + e.paidAmount);
    }
    rows = [...map.values()];
  } else if (reportType === "category") {
    const map = new Map();
    for (const e of active) {
      const k = e.categoryName || "Other";
      if (!map.has(k)) map.set(k, { label: k, count: 0, totalAmount: 0, paidAmount: 0 });
      const b = map.get(k);
      b.count += 1;
      b.totalAmount = round2(b.totalAmount + e.finalAmount);
      b.paidAmount = round2(b.paidAmount + e.paidAmount);
    }
    rows = [...map.values()].sort((a, b) => b.totalAmount - a.totalAmount);
  } else if (reportType === "vendor") {
    const map = new Map();
    for (const e of active) {
      const k = e.vendorName || "Unspecified";
      if (!map.has(k)) map.set(k, { label: k, count: 0, totalAmount: 0, paidAmount: 0 });
      const b = map.get(k);
      b.count += 1;
      b.totalAmount = round2(b.totalAmount + e.finalAmount);
      b.paidAmount = round2(b.paidAmount + e.paidAmount);
    }
    rows = [...map.values()].sort((a, b) => b.totalAmount - a.totalAmount);
  } else if (reportType === "teacher_salary" || reportType === "staff_salary") {
    const targetCat = reportType === "teacher_salary" ? "Teacher Salary" : "Staff Salary";
    rows = active
      .filter((e) => e.expenseKind === "salary" || e.categoryName === targetCat)
      .map((e) => ({
        label: `${e.staffName || e.vendorName || e.title} (${e.salaryMonth || e.expenseDate})`,
        count: 1,
        totalAmount: e.finalAmount,
        paidAmount: e.paidAmount,
      }));
  } else if (reportType === "paid") {
    rows = active.filter((e) => e.paymentStatus === "paid").map((e) => ({
      label: `${e.expenseDate} · ${e.title}`,
      count: 1,
      totalAmount: e.finalAmount,
      paidAmount: e.paidAmount,
    }));
  } else if (reportType === "unpaid") {
    rows = active.filter((e) => e.paymentStatus !== "paid").map((e) => ({
      label: `${e.expenseDate} · ${e.title}`,
      count: 1,
      totalAmount: e.finalAmount,
      paidAmount: e.paidAmount,
    }));
  } else if (reportType === "pending_approval") {
    rows = expenses.filter((e) => ["pending_approval", "recorded"].includes(e.status)).map((e) => ({
      label: `${e.expenseDate} · ${e.title} (${e.categoryName})`,
      count: 1,
      totalAmount: e.finalAmount,
      paidAmount: e.paidAmount,
    }));
  } else if (reportType === "transactions") {
    rows = paymentsRaw
      .filter((p) => (!from || p.paymentDate >= from) && (!to || p.paymentDate <= to))
      .map((p) => ({
        label: `${p.paymentDate} · ${p.expenseId} (${p.paymentMode}${p.paymentReference ? ` · ${p.paymentReference}` : ""})`,
        count: 1,
        totalAmount: p.amount,
        paidAmount: p.amount,
      }));
  } else if (reportType === "expense_vs_income") {
    const matchingFeePayments = feePayments.filter((p) => {
      const d = p.paymentDate ? String(p.paymentDate).slice(0, 10) : "";
      return (!from || !d || d >= from) && (!to || !d || d <= to);
    });
    const totalInc = round2(
      matchingFeePayments.reduce((s, p) => s + Number(p.amount || 0) / 100, 0),
    );
    const totalExp = round2(active.reduce((s, e) => s + e.finalAmount, 0));
    rows = [
      { label: "Total Fee Income", count: matchingFeePayments.length, totalAmount: totalInc, paidAmount: totalInc },
      { label: "Total Active Expenses", count: active.length, totalAmount: totalExp, paidAmount: round2(active.reduce((s, e) => s + e.paidAmount, 0)) },
      { label: "Net Balance", count: 1, totalAmount: round2(totalInc - totalExp), paidAmount: round2(totalInc - totalExp) },
    ];
  }

  return res.set("Cache-Control", "no-store").json({ reportType, rows });
}

export async function downloadExpenseReportPdf(req, res) {
  let payload;
  await getExpenseReports(req, {
    set: () => ({
      json: (data) => {
        payload = data;
      },
    }),
  });

  const lines = [
    `SCHOOL EXPENSE REPORT - ${String(payload?.reportType || "summary").toUpperCase()}`,
    `Generated: ${todayIsoIST()}`,
    "----------------------------------------------------------------------",
    ...(payload?.rows ?? []).slice(0, 44).map(
      (r) => `${r.label}  |  Items: ${r.count}  |  Amount: ${r.totalAmount}  |  Paid: ${r.paidAmount}`,
    ),
  ];

  const pdfBuffer = buildTextPdf(lines);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="expense-report-${payload?.reportType || "summary"}.pdf"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).send(pdfBuffer);
}
