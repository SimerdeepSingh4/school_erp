import { AppError } from "../middleware/requestContext.js";
import { AppUser, SalarySlip, School, SchoolExpense, StaffIdentity } from "../models/index.js";
import { syncSalarySlipFromExpense } from "./expenses.controller.js";
import { buildTextPdf } from "../utils/simplePdf.js";

function maskSensitive(value, visibleDigits = 4) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (raw.length <= visibleDigits) return "X".repeat(raw.length);
  return `${"X".repeat(Math.max(4, raw.length - visibleDigits))}${raw.slice(-visibleDigits)}`;
}

function serializeSalarySlip(doc, { staff, user, school } = {}) {
  const earnings = {
    basicSalary: Number(doc.earnings?.basicSalary ?? 0),
    hra: Number(doc.earnings?.hra ?? 0),
    da: Number(doc.earnings?.da ?? 0),
    otherAllowances: Number(doc.earnings?.otherAllowances ?? 0),
    additionalEarnings: Number(doc.earnings?.additionalEarnings ?? 0),
  };
  const totalAllowances =
    earnings.hra + earnings.da + earnings.otherAllowances + earnings.additionalEarnings;

  const deductions = {
    providentFund: Number(doc.deductions?.providentFund ?? 0),
    esi: Number(doc.deductions?.esi ?? 0),
    professionalTax: Number(doc.deductions?.professionalTax ?? 0),
    tds: Number(doc.deductions?.tds ?? 0),
    lopDeduction: Number(doc.deductions?.lopDeduction ?? 0),
    otherDeductions: Number(doc.deductions?.otherDeductions ?? 0),
  };

  return {
    id: doc.id,
    batchId: doc.batchId || null,
    source: doc.source || "expense",
    salaryMonth: doc.salaryMonth,
    salaryYear: doc.salaryYear ?? null,
    financialYear: doc.financialYear,
    employeeCode: doc.employeeCode || staff?.employeeCode || "",
    employeeName: doc.employeeName || user?.fullName || "",
    designation: doc.designation || staff?.jobTitle || "",
    department: doc.department || staff?.department || "",
    joiningDate: doc.joiningDate || staff?.joiningDate || null,
    bankName: doc.bankName || "",
    bankAccountMasked: maskSensitive(doc.bankAccountNumber, 4),
    ifscCode: doc.ifscCode || "",
    workingDays: doc.workingDays ?? null,
    paidDays: doc.paidDays ?? null,
    lopDays: Number(doc.lopDays ?? 0),
    arrears: Number(doc.arrears ?? 0),
    earnings,
    totalAllowances,
    deductions,
    grossEarnings: Number(doc.grossEarnings ?? 0),
    totalDeductions: Number(doc.totalDeductions ?? 0),
    netSalary: Number(doc.netSalary ?? 0),
    amountInWords: doc.amountInWords || "",
    paymentDate: doc.paymentDate || null,
    paymentReferenceMasked: maskSensitive(doc.paymentReference, 4),
    paymentStatus: doc.paymentStatus || "pending",
    school: school
      ? {
          name: school.name || "",
          code: school.code || "",
          logoUrl: school.logoUrl ?? null,
          address: school.address ?? "",
          phone: school.phone ?? "",
          email: school.email ?? "",
        }
      : null,
    createdAt: doc.createdAt,
  };
}

function formatMoney(amount) {
  return `INR ${Number(amount ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function sendSlipPdf(res, slip) {
  const schoolLine = [slip.school?.name, slip.school?.code ? `(${slip.school.code})` : ""]
    .filter(Boolean)
    .join(" ");
  const contactLine = [slip.school?.address, slip.school?.phone, slip.school?.email]
    .filter(Boolean)
    .join(" | ");

  const lines = [
    schoolLine || "School ERP - Official Salary Slip",
    ...(contactLine ? [contactLine] : []),
    `SALARY SLIP - ${slip.salaryMonth} (FY ${slip.financialYear})`,
    "----------------------------------------------------------------------",
    `Employee Name : ${slip.employeeName}   |   Employee ID : ${slip.employeeCode}`,
    `Designation   : ${slip.designation || "-"}   |   Department : ${slip.department || "-"}`,
    `Joining Date  : ${slip.joiningDate || "-"}   |   Bank Account: ${slip.bankName ? `${slip.bankName} ` : ""}${slip.bankAccountMasked || "-"}${slip.ifscCode ? ` (${slip.ifscCode})` : ""}`,
    ...(slip.workingDays ? [`Working Days  : ${slip.workingDays}   |   Paid Days : ${slip.paidDays ?? slip.workingDays}   |   LOP Days : ${slip.lopDays || 0}`] : []),
    "----------------------------------------------------------------------",
    "EARNINGS",
    `  Basic Salary        : ${formatMoney(slip.earnings.basicSalary)}`,
    `  HRA                 : ${formatMoney(slip.earnings.hra)}`,
    `  DA                  : ${formatMoney(slip.earnings.da)}`,
    `  Other Allowances    : ${formatMoney(slip.earnings.otherAllowances)}`,
    `  Arrears / Extra     : ${formatMoney(slip.earnings.additionalEarnings || slip.arrears || 0)}`,
    `  Gross Earnings      : ${formatMoney(slip.grossEarnings)}`,
    "----------------------------------------------------------------------",
    "DEDUCTIONS",
    `  Provident Fund (PF) : ${formatMoney(slip.deductions.providentFund)}`,
    `  ESI                 : ${formatMoney(slip.deductions.esi || 0)}`,
    `  Professional Tax    : ${formatMoney(slip.deductions.professionalTax)}`,
    `  TDS                 : ${formatMoney(slip.deductions.tds)}`,
    `  LOP Deduction       : ${formatMoney(slip.deductions.lopDeduction || 0)}`,
    `  Other Deductions    : ${formatMoney(slip.deductions.otherDeductions)}`,
    `  Total Deductions    : ${formatMoney(slip.totalDeductions)}`,
    "----------------------------------------------------------------------",
    `NET PAYABLE SALARY    : ${formatMoney(slip.netSalary)}`,
    ...(slip.amountInWords ? [`Amount in Words       : ${slip.amountInWords}`] : []),
    `Payment Status        : ${String(slip.paymentStatus).toUpperCase()}`,
    `Payment Date          : ${slip.paymentDate || "-"}`,
    `Payment Reference     : ${slip.paymentReferenceMasked || "-"}`,
  ];

  const pdfBuffer = buildTextPdf(lines);
  const safeCode = String(slip.employeeCode || "emp").replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeMonth = String(slip.salaryMonth || "slip").replace(/[^a-zA-Z0-9_-]/g, "_");

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="salary-slip-${safeCode}-${safeMonth}.pdf"`,
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).send(pdfBuffer);
}

async function resolveTeacherStaff(actor) {
  const staff = await StaffIdentity.findOne({
    schoolId: actor.schoolId,
    appUserId: actor.appUserId,
    isActive: true,
  }).lean();
  if (!staff) {
    throw new AppError(403, "STAFF_IDENTITY_REQUIRED", "An active staff profile is required.");
  }
  return staff;
}

export async function listMySalarySlips(req, res) {
  const schoolId = req.actor.schoolId;
  const staff = await StaffIdentity.findOne({
    schoolId,
    appUserId: req.actor.appUserId,
    isActive: true,
  }).lean();
  if (!staff) {
    return res.set("Cache-Control", "no-store").json({
      slips: [],
      filters: { months: [], financialYears: [] },
    });
  }

  // Backfill any already-approved salary expenses for this teacher into SalarySlip.
  const approvedExpenses = await SchoolExpense.find({
    schoolId,
    expenseKind: "salary",
    staffIdentityId: staff.id,
    status: "approved",
  }).lean();
  for (const exp of approvedExpenses) {
    await syncSalarySlipFromExpense(exp);
  }

  const filter = { schoolId, staffIdentityId: staff.id };
  const salaryMonth = typeof req.query?.salaryMonth === "string" ? req.query.salaryMonth.trim() : "";
  const financialYear = typeof req.query?.financialYear === "string" ? req.query.financialYear.trim() : "";
  if (salaryMonth) filter.salaryMonth = salaryMonth;
  if (financialYear) filter.financialYear = financialYear;

  const [rows, allForFilters, user, school] = await Promise.all([
    SalarySlip.find(filter).sort({ salaryYear: -1, createdAt: -1, id: -1 }).lean(),
    SalarySlip.find({ schoolId, staffIdentityId: staff.id })
      .select({ salaryMonth: 1, financialYear: 1 })
      .lean(),
    AppUser.findOne({ schoolId, id: req.actor.appUserId }).lean(),
    School.findOne({ id: schoolId }).lean(),
  ]);

  const months = [...new Set(allForFilters.map((r) => r.salaryMonth).filter(Boolean))];
  const financialYears = [...new Set(allForFilters.map((r) => r.financialYear).filter(Boolean))];

  return res.set("Cache-Control", "no-store").json({
    slips: rows.map((doc) => serializeSalarySlip(doc, { staff, user, school })),
    filters: { months, financialYears },
  });
}

export async function getMySalarySlip(req, res) {
  const schoolId = req.actor.schoolId;
  const slipId = String(req.params.slipId ?? "").trim();
  const staff = await resolveTeacherStaff(req.actor);

  const doc = await SalarySlip.findOne({
    schoolId,
    id: slipId,
    staffIdentityId: staff.id,
  }).lean();

  if (!doc) {
    throw new AppError(404, "NOT_FOUND", "Salary slip not found.");
  }

  const [user, school] = await Promise.all([
    AppUser.findOne({ schoolId, id: req.actor.appUserId }).lean(),
    School.findOne({ id: schoolId }).lean(),
  ]);

  return res.set("Cache-Control", "no-store").json({
    slip: serializeSalarySlip(doc, { staff, user, school }),
  });
}

export async function downloadMySalarySlipPdf(req, res) {
  const schoolId = req.actor.schoolId;
  const slipId = String(req.params.slipId ?? "").trim();
  const staff = await resolveTeacherStaff(req.actor);

  const doc = await SalarySlip.findOne({
    schoolId,
    id: slipId,
    staffIdentityId: staff.id,
  }).lean();

  if (!doc) {
    throw new AppError(404, "NOT_FOUND", "Salary slip not found.");
  }

  const [user, school] = await Promise.all([
    AppUser.findOne({ schoolId, id: req.actor.appUserId }).lean(),
    School.findOne({ id: schoolId }).lean(),
  ]);

  return sendSlipPdf(res, serializeSalarySlip(doc, { staff, user, school }));
}

export async function listAdminSalarySlips(req, res) {
  const schoolId = req.actor.schoolId;

  // Backfill any already-approved salary expenses in this school into SalarySlip.
  const approvedExpenses = await SchoolExpense.find({
    schoolId,
    expenseKind: "salary",
    status: "approved",
  }).lean();
  for (const exp of approvedExpenses) {
    await syncSalarySlipFromExpense(exp);
  }

  const filter = { schoolId };

  const salaryMonth = typeof req.query?.salaryMonth === "string" ? req.query.salaryMonth.trim() : "";
  const financialYear = typeof req.query?.financialYear === "string" ? req.query.financialYear.trim() : "";
  const paymentStatus = typeof req.query?.paymentStatus === "string" ? req.query.paymentStatus.trim() : "";
  const q = typeof req.query?.q === "string" ? req.query.q.trim().toLowerCase() : "";

  if (salaryMonth) filter.salaryMonth = salaryMonth;
  if (financialYear) filter.financialYear = financialYear;
  if (["paid", "pending", "processing", "hold"].includes(paymentStatus)) {
    filter.paymentStatus = paymentStatus;
  }

  const [rows, allForFilters, school] = await Promise.all([
    SalarySlip.find(filter).sort({ salaryYear: -1, createdAt: -1, id: -1 }).lean(),
    SalarySlip.find({ schoolId }).select({ salaryMonth: 1, financialYear: 1 }).lean(),
    School.findOne({ id: schoolId }).lean(),
  ]);

  const staffIds = [...new Set(rows.map((r) => r.staffIdentityId).filter(Boolean))];
  const staffRows = staffIds.length
    ? await StaffIdentity.find({ schoolId, id: { $in: staffIds } }).lean()
    : [];
  const userIds = [...new Set(staffRows.map((s) => s.appUserId).filter(Boolean))];
  const users = userIds.length ? await AppUser.find({ schoolId, id: { $in: userIds } }).lean() : [];

  const staffById = new Map(staffRows.map((s) => [s.id, s]));
  const userById = new Map(users.map((u) => [u.id, u]));

  let slips = rows.map((doc) => {
    const staff = staffById.get(doc.staffIdentityId);
    const user = staff ? userById.get(staff.appUserId) : null;
    return serializeSalarySlip(doc, { staff, user, school });
  });

  if (q) {
    slips = slips.filter(
      (s) =>
        s.employeeName.toLowerCase().includes(q) ||
        s.employeeCode.toLowerCase().includes(q),
    );
  }

  const months = [...new Set(allForFilters.map((r) => r.salaryMonth).filter(Boolean))];
  const financialYears = [...new Set(allForFilters.map((r) => r.financialYear).filter(Boolean))];

  return res.set("Cache-Control", "no-store").json({
    slips,
    filters: { months, financialYears },
  });
}

export async function getAdminSalarySlip(req, res) {
  const schoolId = req.actor.schoolId;
  const slipId = String(req.params.slipId ?? "").trim();

  const doc = await SalarySlip.findOne({ schoolId, id: slipId }).lean();
  if (!doc) {
    throw new AppError(404, "NOT_FOUND", "Salary slip not found.");
  }

  const [staff, school] = await Promise.all([
    StaffIdentity.findOne({ schoolId, id: doc.staffIdentityId }).lean(),
    School.findOne({ id: schoolId }).lean(),
  ]);
  const user = staff ? await AppUser.findOne({ schoolId, id: staff.appUserId }).lean() : null;

  return res.set("Cache-Control", "no-store").json({
    slip: serializeSalarySlip(doc, { staff, user, school }),
  });
}

export async function downloadAdminSalarySlipPdf(req, res) {
  const schoolId = req.actor.schoolId;
  const slipId = String(req.params.slipId ?? "").trim();

  const doc = await SalarySlip.findOne({ schoolId, id: slipId }).lean();
  if (!doc) {
    throw new AppError(404, "NOT_FOUND", "Salary slip not found.");
  }

  const [staff, school] = await Promise.all([
    StaffIdentity.findOne({ schoolId, id: doc.staffIdentityId }).lean(),
    School.findOne({ id: schoolId }).lean(),
  ]);
  const user = staff ? await AppUser.findOne({ schoolId, id: staff.appUserId }).lean() : null;

  return sendSlipPdf(res, serializeSalarySlip(doc, { staff, user, school }));
}
