import { nextId, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AdminConfig,
  AppUser,
  AuditEvent,
  LeavePolicy,
  LeaveRequest,
  PayrollBatch,
  SalarySlip,
  SalaryStructure,
  SchoolCalendarEvent,
  StaffIdentity,
  TeacherAttendance,
} from "../models/index.js";

const MONTH_NAMES = [
  "", "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

function financialYearFor(year, month) {
  return month >= 4 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

function isSundayIso(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.getUTCDay() === 0;
}

function expandDateRange(startIso, endIso) {
  const out = [];
  if (!startIso) return out;
  const start = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso || startIso}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return out;
  const cursor = new Date(start);
  let guard = 0;
  while (cursor <= end && guard < 366) {
    out.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }
  return out;
}

function buildHolidaySet(holidayEvents = [], monthPrefix) {
  const set = new Set();
  for (const ev of holidayEvents) {
    for (const d of expandDateRange(ev.eventDate, ev.endDate)) {
      if (d.startsWith(monthPrefix)) set.add(d);
    }
  }
  return set;
}

function computeWorkingDaysInMonth(year, month, holidaySet) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  let working = 0;
  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = `${prefix}-${String(day).padStart(2, "0")}`;
    if (!isSundayIso(iso) && !holidaySet.has(iso)) working += 1;
  }
  return Math.max(1, working);
}

function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function computeDeductions({ basicSalary, grossEarnings, structure, lopDeduction, otherDeductions }) {
  const pfEnabled = structure?.pfEnabled !== false;
  const pfRate = Number(structure?.pfEmployeeRate ?? 12);
  const pfCap = Number(structure?.pfWageCap ?? 15000);
  const pfBase = pfCap > 0 ? Math.min(basicSalary, pfCap) : basicSalary;
  const providentFund = pfEnabled ? round2((pfBase * pfRate) / 100) : 0;

  const esiEnabled = structure?.esiEnabled !== false;
  const esiRate = Number(structure?.esiEmployeeRate ?? 0.75);
  const esiCeiling = Number(structure?.esiGrossCeiling ?? 21000);
  const esi = esiEnabled && grossEarnings > 0 && (esiCeiling === 0 || grossEarnings <= esiCeiling)
    ? round2((grossEarnings * esiRate) / 100)
    : 0;

  const professionalTax = round2(structure?.professionalTax ?? 0);
  const tds = round2(structure?.tdsMonthly ?? 0);
  const totalDeductions = round2(providentFund + esi + professionalTax + tds + lopDeduction + otherDeductions);
  return { providentFund, esi, professionalTax, tds, lopDeduction, otherDeductions, totalDeductions };
}

async function writeAudit(schoolId, actorUserId, action, targetType, targetId, metadata = {}) {
  try {
    await AuditEvent.create({
      id: await nextId("audit_events"),
      schoolId,
      actorUserId,
      action,
      targetType,
      targetId: String(targetId),
      metadata,
      createdAt: new Date(),
    });
  } catch {
    // Non-blocking audit write
  }
}

// ---------- Salary Structures ----------
export async function listSalaryStructures(req, res) {
  const { schoolId } = req.actor;
  const [structures, staff, users] = await Promise.all([
    SalaryStructure.find({ schoolId }).lean(),
    StaffIdentity.find({ schoolId, isActive: true }).sort({ employeeCode: 1 }).lean(),
    AppUser.find({ schoolId }).select("id fullName email").lean(),
  ]);
  const userMap = new Map(users.map((u) => [u.id, u]));
  const structByStaff = new Map(structures.map((s) => [s.staffIdentityId, s]));
  res.set("Cache-Control", "no-store").json({
    employees: staff.map((s) => ({
      staffIdentityId: s.id,
      employeeCode: s.employeeCode,
      fullName: userMap.get(s.appUserId)?.fullName || s.employeeCode,
      email: userMap.get(s.appUserId)?.email || "",
      jobTitle: s.jobTitle || "",
      department: s.department || "",
      structure: structByStaff.get(s.id) ?? null,
    })),
  });
}

export async function upsertSalaryStructure(req, res) {
  const { schoolId, appUserId } = req.actor;
  const staffIdentityId = String(req.params.staffId || req.body?.staffIdentityId || "").trim();
  const staff = await StaffIdentity.findOne({ schoolId, id: staffIdentityId }).lean();
  if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", "Employee not found.");

  const basicSalary = Math.max(0, Number(req.body?.basicSalary ?? 0));
  const hra = Math.max(0, Number(req.body?.hra ?? 0));
  const da = Math.max(0, Number(req.body?.da ?? 0));
  const otherAllowances = Math.max(0, Number(req.body?.otherAllowances ?? 0));
  const now = new Date();
  const existing = await SalaryStructure.findOne({ schoolId, staffIdentityId }).lean();

  const doc = await SalaryStructure.findOneAndUpdate(
    { schoolId, staffIdentityId },
    {
      $setOnInsert: { id: existing?.id || await nextId("salary_structures"), createdAt: now },
      $set: {
        effectiveFrom: /^\d{4}-\d{2}-\d{2}$/.test(req.body?.effectiveFrom) ? req.body.effectiveFrom : now.toISOString().slice(0, 10),
        basicSalary,
        hra,
        da,
        otherAllowances,
        pfEnabled: req.body?.pfEnabled !== false,
        pfEmployeeRate: Math.min(25, Math.max(0, Number(req.body?.pfEmployeeRate ?? 12))),
        pfWageCap: Math.max(0, Number(req.body?.pfWageCap ?? 15000)),
        esiEnabled: req.body?.esiEnabled !== false,
        esiEmployeeRate: Math.min(10, Math.max(0, Number(req.body?.esiEmployeeRate ?? 0.75))),
        esiGrossCeiling: Math.max(0, Number(req.body?.esiGrossCeiling ?? 21000)),
        professionalTax: Math.max(0, Number(req.body?.professionalTax ?? 200)),
        tdsMonthly: Math.max(0, Number(req.body?.tdsMonthly ?? 0)),
        bankName: String(req.body?.bankName || "").trim(),
        bankAccountNumber: String(req.body?.bankAccountNumber || "").trim(),
        ifscCode: String(req.body?.ifscCode || "").trim().toUpperCase(),
        panNumber: String(req.body?.panNumber || "").trim().toUpperCase(),
        uanNumber: String(req.body?.uanNumber || "").trim(),
        esiNumber: String(req.body?.esiNumber || "").trim(),
        isActive: req.body?.isActive !== false,
        updatedBy: appUserId,
        updatedAt: now,
      },
    },
    { upsert: true, returnDocument: "after" },
  ).lean();

  await writeAudit(schoolId, appUserId, "payroll.structure_saved", "salary_structure", doc.id, { staffIdentityId, basicSalary });
  res.json({ structure: doc });
}

// ---------- Payroll Batch Runs ----------
export async function listPayrollBatches(req, res) {
  const batches = await PayrollBatch.find({ schoolId: req.actor.schoolId }).sort({ year: -1, month: -1 }).lean();
  res.set("Cache-Control", "no-store").json({ batches });
}

export async function generatePayrollBatch(req, res) {
  const { schoolId, appUserId } = req.actor;
  const month = Number(req.body?.month);
  const year = Number(req.body?.year);
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000) {
    throw new AppError(400, "VALIDATION_ERROR", "Provide a valid month (1-12) and year.");
  }

  const existingBatch = await PayrollBatch.findOne({ schoolId, year, month }).lean();
  if (existingBatch && existingBatch.status !== "draft") {
    throw new AppError(409, "BATCH_LOCKED", `Payroll batch for ${MONTH_NAMES[month]} ${year} is already ${existingBatch.status}.`);
  }

  const monthStr = `${year}-${String(month).padStart(2, "0")}`;
  const monthStart = `${monthStr}-01`;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthEnd = `${monthStr}-${String(daysInMonth).padStart(2, "0")}`;
  const salaryMonth = `${MONTH_NAMES[month]} ${year}`;
  const financialYear = financialYearFor(year, month);

  const [staffList, users, structures, attendanceRows, holidayEvents, leavePolicies, approvedLeaves] = await Promise.all([
    StaffIdentity.find({ schoolId, isActive: true }).lean(),
    AppUser.find({ schoolId }).select("id fullName email").lean(),
    SalaryStructure.find({ schoolId, isActive: true }).lean(),
    TeacherAttendance.find({
      schoolId,
      date: { $gte: monthStart, $lte: monthEnd },
      approvalStatus: "approved",
      attendanceStatus: { $in: ["absent", "half_day"] },
    }).lean(),
    SchoolCalendarEvent.find({
      schoolId,
      kind: "holiday",
      eventDate: { $lte: monthEnd },
      $or: [{ endDate: null }, { endDate: { $gte: monthStart } }, { eventDate: { $gte: monthStart } }],
    }).select("eventDate endDate").lean(),
    LeavePolicy.find({ schoolId, isActive: true }).select("code name isPaid").lean(),
    LeaveRequest.find({
      schoolId,
      applicantType: "teacher",
      status: "approved",
      startDate: { $lte: monthEnd },
      endDate: { $gte: monthStart },
    }).select("applicantUserId leaveType startDate endDate").lean(),
  ]);

  const holidaySet = buildHolidaySet(holidayEvents, monthStr);
  const autoWorkingDays = computeWorkingDaysInMonth(year, month, holidaySet);
  const workingDays = req.body?.workingDays != null && req.body?.workingDays !== ""
    ? Math.min(31, Math.max(1, Number(req.body.workingDays)))
    : autoWorkingDays;

  const userMap = new Map(users.map((u) => [u.id, u]));
  const structMap = new Map(structures.map((s) => [s.staffIdentityId, s]));
  const staffIdByKey = new Map();
  for (const s of staffList) {
    staffIdByKey.set(s.id, s.id);
    if (s.appUserId) staffIdByKey.set(s.appUserId, s.id);
  }

  const unpaidCodes = new Set(
    leavePolicies
      .filter((p) => p.isPaid === false)
      .flatMap((p) => [String(p.code || "").toLowerCase(), String(p.name || "").toLowerCase()])
      .filter(Boolean),
  );
  unpaidCodes.add("unpaid");
  unpaidCodes.add("lwp");

  // Track LOP per (staffId, date) so Sundays, holidays, and duplicate rows are never double-counted.
  const lopDatesByStaff = new Map();
  const recordLopDate = (staffId, iso, weight) => {
    if (!staffId || !iso || !iso.startsWith(monthStr)) return;
    if (isSundayIso(iso) || holidaySet.has(iso)) return;
    let map = lopDatesByStaff.get(staffId);
    if (!map) {
      map = new Map();
      lopDatesByStaff.set(staffId, map);
    }
    map.set(iso, Math.max(map.get(iso) ?? 0, weight));
  };

  for (const row of attendanceRows) {
    const staffId = staffIdByKey.get(row.teacherId);
    if (!staffId) continue;
    recordLopDate(staffId, row.date, row.attendanceStatus === "half_day" ? 0.5 : 1);
  }

  for (const leave of approvedLeaves) {
    const typeKey = String(leave.leaveType || "").trim().toLowerCase();
    if (!unpaidCodes.has(typeKey)) continue;
    const staffId = staffIdByKey.get(leave.applicantUserId);
    if (!staffId) continue;
    for (const d of expandDateRange(leave.startDate, leave.endDate)) {
      recordLopDate(staffId, d, 1);
    }
  }

  const lopByStaff = new Map();
  for (const [staffId, dateMap] of lopDatesByStaff.entries()) {
    let total = 0;
    for (const weight of dateMap.values()) total += weight;
    lopByStaff.set(staffId, round2(total));
  }

  const eligibleStaff = staffList.filter((s) => structMap.has(s.id));
  if (!eligibleStaff.length) {
    throw new AppError(400, "NO_SALARY_STRUCTURES", "Configure at least one employee salary structure before generating a payroll batch.");
  }

  const now = new Date();
  let batch;
  await withMongoTransaction(async (session) => {
    const batchId = existingBatch?.id || await nextId("payroll_batches", session);
    let totalGross = 0;
    let totalDeductions = 0;
    let totalNet = 0;
    let totalLop = 0;
    let totalArrears = 0;

    if (existingBatch) {
      await SalarySlip.deleteMany({ schoolId, batchId: existingBatch.id }, { session });
    }

    for (const s of eligibleStaff) {
      const st = structMap.get(s.id);
      const user = userMap.get(s.appUserId);
      const lopDays = Math.min(workingDays, Number(lopByStaff.get(s.id) ?? 0));
      const paidDays = Math.max(0, workingDays - lopDays);
      const earnings = {
        basicSalary: round2(st.basicSalary),
        hra: round2(st.hra),
        da: round2(st.da),
        otherAllowances: round2(st.otherAllowances),
        additionalEarnings: 0,
      };
      const grossEarnings = round2(earnings.basicSalary + earnings.hra + earnings.da + earnings.otherAllowances);
      const lopDeduction = round2((grossEarnings / workingDays) * lopDays);
      const ded = computeDeductions({
        basicSalary: earnings.basicSalary,
        grossEarnings,
        structure: st,
        lopDeduction,
        otherDeductions: 0,
      });
      const netSalary = Math.max(0, round2(grossEarnings - ded.totalDeductions));

      totalGross += grossEarnings;
      totalDeductions += ded.totalDeductions;
      totalNet += netSalary;
      totalLop += lopDeduction;

      await SalarySlip.create([{
        id: await nextId("salary_slips", session),
        schoolId,
        batchId,
        source: "batch",
        staffIdentityId: s.id,
        appUserId: s.appUserId,
        employeeCode: s.employeeCode,
        employeeName: user?.fullName || s.employeeCode,
        designation: s.jobTitle || "",
        department: s.department || "",
        joiningDate: s.joiningDate || null,
        salaryMonth,
        salaryYear: year,
        financialYear,
        bankName: st.bankName || "",
        bankAccountNumber: st.bankAccountNumber || "",
        ifscCode: st.ifscCode || "",
        workingDays,
        paidDays,
        lopDays,
        arrears: 0,
        earnings,
        deductions: {
          providentFund: ded.providentFund,
          esi: ded.esi,
          professionalTax: ded.professionalTax,
          tds: ded.tds,
          lopDeduction: ded.lopDeduction,
          otherDeductions: 0,
        },
        grossEarnings,
        totalDeductions: ded.totalDeductions,
        netSalary,
        amountInWords: "",
        paymentStatus: "processing",
        createdAt: now,
        updatedAt: now,
      }], { session });
    }

    batch = await PayrollBatch.findOneAndUpdate(
      { schoolId, id: batchId },
      {
        $setOnInsert: { id: batchId, createdBy: appUserId, createdAt: now },
        $set: {
          month,
          year,
          salaryMonth,
          financialYear,
          workingDays,
          status: "draft",
          totalEmployees: eligibleStaff.length,
          totalGross: round2(totalGross),
          totalDeductions: round2(totalDeductions),
          totalNet: round2(totalNet),
          totalLop: round2(totalLop),
          totalArrears: round2(totalArrears),
          notes: String(req.body?.notes || "").trim(),
          updatedAt: now,
        },
      },
      { upsert: true, returnDocument: "after", session },
    ).lean();
  });

  await writeAudit(schoolId, appUserId, "payroll.batch_generated", "payroll_batch", batch.id, { salaryMonth, employees: batch.totalEmployees });
  res.status(201).json({ batch });
}

export async function getPayrollBatch(req, res) {
  const { schoolId } = req.actor;
  const batch = await PayrollBatch.findOne({ schoolId, id: req.params.batchId }).lean();
  if (!batch) throw new AppError(404, "BATCH_NOT_FOUND", "Payroll batch not found.");
  const slips = await SalarySlip.find({ schoolId, batchId: batch.id }).sort({ employeeName: 1 }).lean();
  res.set("Cache-Control", "no-store").json({ batch, slips });
}

export async function updatePayrollBatchItem(req, res) {
  const { schoolId, appUserId } = req.actor;
  const batch = await PayrollBatch.findOne({ schoolId, id: req.params.batchId }).lean();
  if (!batch) throw new AppError(404, "BATCH_NOT_FOUND", "Payroll batch not found.");
  if (batch.status !== "draft") throw new AppError(409, "BATCH_NOT_EDITABLE", "Only draft payroll batches can be edited.");

  const slip = await SalarySlip.findOne({ schoolId, id: req.params.slipId, batchId: batch.id }).lean();
  if (!slip) throw new AppError(404, "SLIP_NOT_FOUND", "Salary slip not found in batch.");

  const structure = await SalaryStructure.findOne({ schoolId, staffIdentityId: slip.staffIdentityId }).lean();
  const arrears = Math.max(0, Number(req.body?.arrears ?? slip.arrears ?? 0));
  const lopDays = Math.min(batch.workingDays || 26, Math.max(0, Number(req.body?.lopDays ?? slip.lopDays ?? 0)));
  const otherDeductions = Math.max(0, Number(req.body?.otherDeductions ?? slip.deductions?.otherDeductions ?? 0));
  const baseGross = Number(slip.earnings?.basicSalary || 0) + Number(slip.earnings?.hra || 0) + Number(slip.earnings?.da || 0) + Number(slip.earnings?.otherAllowances || 0);
  const grossEarnings = round2(baseGross + arrears);
  const lopDeduction = round2((baseGross / (batch.workingDays || 26)) * lopDays);
  const ded = computeDeductions({
    basicSalary: Number(slip.earnings?.basicSalary || 0),
    grossEarnings,
    structure,
    lopDeduction,
    otherDeductions,
  });
  const netSalary = Math.max(0, round2(grossEarnings - ded.totalDeductions));

  const updatedSlip = await SalarySlip.findOneAndUpdate(
    { schoolId, id: slip.id },
    {
      $set: {
        arrears,
        lopDays,
        paidDays: Math.max(0, (batch.workingDays || 26) - lopDays),
        "earnings.additionalEarnings": arrears,
        grossEarnings,
        deductions: {
          providentFund: ded.providentFund,
          esi: ded.esi,
          professionalTax: ded.professionalTax,
          tds: ded.tds,
          lopDeduction: ded.lopDeduction,
          otherDeductions: ded.otherDeductions,
        },
        totalDeductions: ded.totalDeductions,
        netSalary,
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  ).lean();

  const allSlips = await SalarySlip.find({ schoolId, batchId: batch.id }).lean();
  const totals = allSlips.reduce((acc, s) => ({
    totalGross: acc.totalGross + Number(s.grossEarnings || 0),
    totalDeductions: acc.totalDeductions + Number(s.totalDeductions || 0),
    totalNet: acc.totalNet + Number(s.netSalary || 0),
    totalLop: acc.totalLop + Number(s.deductions?.lopDeduction || 0),
    totalArrears: acc.totalArrears + Number(s.arrears || 0),
  }), { totalGross: 0, totalDeductions: 0, totalNet: 0, totalLop: 0, totalArrears: 0 });
  const updatedBatch = await PayrollBatch.findOneAndUpdate(
    { schoolId, id: batch.id },
    {
      $set: {
        totalGross: round2(totals.totalGross),
        totalDeductions: round2(totals.totalDeductions),
        totalNet: round2(totals.totalNet),
        totalLop: round2(totals.totalLop),
        totalArrears: round2(totals.totalArrears),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  ).lean();

  await writeAudit(schoolId, appUserId, "payroll.batch_item_adjusted", "salary_slip", slip.id, { arrears, lopDays, otherDeductions });
  res.json({ batch: updatedBatch, slip: updatedSlip });
}

export async function transitionPayrollBatch(req, res) {
  const { schoolId, appUserId, roles } = req.actor;
  const action = req.params.action;
  const batch = await PayrollBatch.findOne({ schoolId, id: req.params.batchId }).lean();
  if (!batch) throw new AppError(404, "BATCH_NOT_FOUND", "Payroll batch not found.");
  const now = new Date();

  let patch;
  if (action === "submit") {
    if (batch.status !== "draft") throw new AppError(409, "INVALID_TRANSITION", "Only draft batches can be submitted.");
    patch = { status: "pending_approval", submittedBy: appUserId, submittedAt: now, updatedAt: now };
  } else if (action === "approve") {
    if (batch.status !== "pending_approval") throw new AppError(409, "INVALID_TRANSITION", "Batch must be pending approval.");
    if (!roles.some((r) => ["admin", "principal"].includes(r))) {
      throw new AppError(403, "FORBIDDEN", "Only Principal or Administrator can approve payroll batches.");
    }
    patch = { status: "approved", approvedBy: appUserId, approvedAt: now, updatedAt: now };
  } else if (action === "disburse") {
    if (batch.status !== "approved") throw new AppError(409, "INVALID_TRANSITION", "Batch must be approved before disbursement.");
    const paymentDate = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.paymentDate) ? req.body.paymentDate : now.toISOString().slice(0, 10);
    const refPrefix = String(req.body?.paymentReferencePrefix || `NEFT-${batch.year}${String(batch.month).padStart(2, "0")}`).trim();
    patch = { status: "disbursed", disbursedBy: appUserId, disbursedAt: now, paymentDate, paymentReferencePrefix: refPrefix, updatedAt: now };
    await SalarySlip.updateMany(
      { schoolId, batchId: batch.id },
      { $set: { paymentStatus: "paid", paymentDate, paymentReference: refPrefix, updatedAt: now } },
    );
  } else if (action === "lock") {
    if (batch.status !== "disbursed") throw new AppError(409, "INVALID_TRANSITION", "Only disbursed batches can be locked.");
    patch = { status: "locked", updatedAt: now };
  } else {
    throw new AppError(400, "INVALID_ACTION", "Unsupported payroll batch action.");
  }

  const updated = await PayrollBatch.findOneAndUpdate({ schoolId, id: batch.id }, { $set: patch }, { returnDocument: "after" }).lean();
  await writeAudit(schoolId, appUserId, `payroll.batch_${action}`, "payroll_batch", batch.id, { status: updated.status });
  res.json({ batch: updated });
}

export async function exportPayrollNeftCsv(req, res) {
  const { schoolId, appUserId } = req.actor;
  const batch = await PayrollBatch.findOne({ schoolId, id: req.params.batchId }).lean();
  if (!batch) throw new AppError(404, "BATCH_NOT_FOUND", "Payroll batch not found.");
  const slips = await SalarySlip.find({ schoolId, batchId: batch.id }).sort({ employeeCode: 1 }).lean();

  const headers = ["Employee Code", "Beneficiary Name", "Bank Name", "Account Number", "IFSC Code", "Amount (INR)", "Payment Date", "Narration"];
  const rows = slips.map((s) => [
    s.employeeCode,
    s.employeeName,
    s.bankName || "",
    s.bankAccountNumber || "",
    s.ifscCode || "",
    Number(s.netSalary || 0).toFixed(2),
    batch.paymentDate || new Date().toISOString().slice(0, 10),
    `Salary ${batch.salaryMonth}`,
  ]);
  const csv = "\uFEFF" + [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\r\n");
  await writeAudit(schoolId, appUserId, "payroll.neft_exported", "payroll_batch", batch.id, { rows: slips.length });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="neft-advice-${batch.year}-${String(batch.month).padStart(2, "0")}.csv"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(200).send(csv);
}

export async function dispatchPayrollEmails(req, res) {
  const { schoolId, appUserId } = req.actor;
  const batch = await PayrollBatch.findOne({ schoolId, id: req.params.batchId }).lean();
  if (!batch) throw new AppError(404, "BATCH_NOT_FOUND", "Payroll batch not found.");
  if (!["approved", "disbursed", "locked"].includes(batch.status)) {
    throw new AppError(409, "BATCH_NOT_APPROVED", "Approve the payroll batch before dispatching payslip emails.");
  }
  const configDoc = await AdminConfig.findOne({ schoolId }).select("communication").lean();
  const smtpReady = Boolean(configDoc?.communication?.smtp?.enabled && configDoc?.communication?.smtp?.host && configDoc?.communication?.smtp?.hasPassword);
  const slipsCount = await SalarySlip.countDocuments({ schoolId, batchId: batch.id });
  const now = new Date();

  if (!smtpReady) {
    const summary = {
      sent: 0,
      skipped: slipsCount,
      failed: 0,
      reason: "SMTP gateway is not configured in Admin → Communications. Configure SMTP credentials to deliver payslips by email.",
      lastRunAt: now,
    };
    await SalarySlip.updateMany({ schoolId, batchId: batch.id }, { $set: { emailStatus: "skipped_no_smtp", updatedAt: now } });
    await PayrollBatch.updateOne({ schoolId, id: batch.id }, { $set: { emailDispatchSummary: summary, updatedAt: now } });
    await writeAudit(schoolId, appUserId, "payroll.email_dispatch_skipped", "payroll_batch", batch.id, summary);
    return res.status(200).json({ summary });
  }

  // Real SMTP sender integration hook point (never fake delivery)
  const summary = {
    sent: 0,
    skipped: slipsCount,
    failed: 0,
    reason: "SMTP credentials are stored as flags only; wire a live mail transport (e.g. nodemailer) to send emails.",
    lastRunAt: now,
  };
  await SalarySlip.updateMany({ schoolId, batchId: batch.id }, { $set: { emailStatus: "queued_transport_missing", updatedAt: now } });
  await PayrollBatch.updateOne({ schoolId, id: batch.id }, { $set: { emailDispatchSummary: summary, updatedAt: now } });
  return res.status(200).json({ summary });
}
