import crypto from "node:crypto";
import { nextId, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AppUser,
  AuditEvent,
  AuthSession,
  ExpenseCategory,
  FeeHead,
  FeeObligation,
  FeePayment,
  GuardianLink,
  RoleGrant,
  SchoolClass,
  SchoolExpense,
  Section,
  StaffIdentity,
  Student,
  StudentAccess,
  StudentEnrolment,
  StudentTransportAllocation,
  TransportAttendance,
  TransportFuelLog,
  TransportIncident,
  TransportMaintenance,
  TransportRequest,
  TransportRoute,
  TransportSettings,
  TransportStaffProfile,
  TransportTrackingEvent,
  TransportVehicle,
} from "../models/index.js";
import { buildTextPdf } from "../utils/simplePdf.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

function todayIsoIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function assertDate(raw, field) {
  const value = String(raw ?? "").trim();
  if (!DATE_RE.test(value)) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} must be in YYYY-MM-DD format.`);
  }
  return value;
}

const TRANSPORT_MANAGER_PERMS = [
  "school.admin.manage",
  "principal.overview",
  "transport.manage",
  "transport.routes.manage",
  "transport.vehicles.manage",
  "transport.assignments.manage",
];

const TRANSPORT_FINANCE_PERMS = [
  "school.admin.manage",
  "principal.overview",
  "transport.manage",
  "transport.reports.view",
  "fees.manage",
  "fees.view",
  "finance.post",
];

function isManagerRole(roles = [], permissions = []) {
  return roles.some((r) => ["admin", "principal", "transport_manager"].includes(r))
    || permissions.some((p) => TRANSPORT_MANAGER_PERMS.includes(p));
}

function isApproverRole(roles = [], permissions = []) {
  return roles.some((r) => ["admin", "principal"].includes(r))
    || permissions.some((p) => ["school.admin.manage", "principal.overview"].includes(p));
}

function isOpsRole(roles = [], permissions = []) {
  return roles.some((r) => ["driver", "conductor"].includes(r))
    || permissions.some((p) => ["transport.attendance.manage", "transport.incidents.manage"].includes(p));
}

function hasFinanceAccess(roles = [], permissions = []) {
  return roles.some((r) => ["admin", "principal", "accounts"].includes(r))
    || permissions.some((p) => TRANSPORT_FINANCE_PERMS.includes(p));
}

async function logAudit(actor, action, targetType, targetId, metadata = {}, session = null) {
  const id = await nextId("audit_events", session);
  await AuditEvent.create(
    [{ id, schoolId: actor.schoolId, actorUserId: actor.appUserId, action, targetType, targetId, metadata, createdAt: new Date() }],
    session ? { session } : undefined,
  );
}

async function getAssignedRouteIdsForUser(actor) {
  if (isManagerRole(actor.roles, actor.permissions) || hasFinanceAccess(actor.roles, actor.permissions)) return null;
  const staff = await StaffIdentity.findOne({ schoolId: actor.schoolId, appUserId: actor.appUserId, isActive: true }).lean();
  const profiles = await TransportStaffProfile.find({
    schoolId: actor.schoolId,
    isActive: true,
    $or: [
      { appUserId: actor.appUserId },
      ...(staff ? [{ staffIdentityId: staff.id }] : []),
    ],
  }).lean();
  const profileIds = profiles.map((p) => p.id);
  const routeIds = profiles.map((p) => p.assignedRouteId).filter(Boolean);
  const vehicleIds = profiles.map((p) => p.assignedVehicleId).filter(Boolean);
  const routeOr = [];
  if (profileIds.length) {
    routeOr.push({ driverId: { $in: profileIds } }, { conductorId: { $in: profileIds } });
  }
  if (vehicleIds.length) {
    routeOr.push({ vehicleId: { $in: vehicleIds } });
  }
  const directRoutes = routeOr.length
    ? await TransportRoute.find({ schoolId: actor.schoolId, $or: routeOr }).select("id").lean()
    : [];
  return [...new Set([...routeIds, ...directRoutes.map((r) => r.id)])];
}

async function getParentOrStudentIds(actor) {
  const schoolId = actor.schoolId;
  const ids = new Set();
  if (actor.roles.includes("student")) {
    const subject = actor.authUserId || actor.authSubject || null;
    if (subject) {
      const access = await StudentAccess.findOne({
        schoolId,
        authSubject: subject,
        activatedAt: { $ne: null },
        revokedAt: null,
      }).lean();
      if (access) ids.add(access.studentId);
    }
  }
  if (actor.roles.includes("parent")) {
    const subject = actor.authUserId || actor.authSubject || null;
    const today = todayIsoIST();
    const filter = {
      schoolId,
      activatedAt: { $ne: null },
      revokedAt: null,
      expiresOn: { $gte: today },
    };
    if (subject) {
      filter.authSubject = subject;
    } else if (actor.email) {
      filter.email = String(actor.email).toLowerCase().trim();
    } else {
      return [...ids];
    }
    const links = await GuardianLink.find(filter).lean();
    for (const l of links) ids.add(l.studentId);
  }
  return [...ids];
}

async function getOrCreateTransportExpenseCategory(schoolId, name, actorUserId, session = null) {
  const opts = session ? { session } : undefined;
  let cat = await ExpenseCategory.findOne({ schoolId, name }, null, opts).lean();
  if (cat) return cat;
  cat = await ExpenseCategory.findOne({ schoolId, name: "Transport & Fuel" }, null, opts).lean();
  if (cat) return cat;
  const id = await nextId("expense_categories", session);
  const now = new Date();
  const [created] = await ExpenseCategory.create(
    [{ id, schoolId, name, categoryType: "transport", description: "School transport expense", isActive: true, createdBy: actorUserId, createdAt: now, updatedAt: now }],
    opts,
  );
  return created.toObject();
}

// ---------------------------------------------------------------------------
// DASHBOARD
// ---------------------------------------------------------------------------

export async function getTransportDashboard(req, res) {
  const schoolId = req.actor.schoolId;
  const roles = req.actor.roles;
  const today = todayIsoIST();
  const currentMonth = today.slice(0, 7);
  const settings = (await TransportSettings.findOne({ schoolId }).lean()) || { documentExpiryAlertDays: 30 };
  const alertUntil = new Date(Date.now() + (settings.documentExpiryAlertDays || 30) * 86400000)
    .toISOString()
    .slice(0, 10);

  const [
    vehicles,
    profiles,
    routes,
    allocations,
    attendanceToday,
    fuelLogs,
    maintenance,
    requests,
    staffRows,
    students,
    enrolments,
    schoolClasses,
    sections,
    transportExpenses,
  ] = await Promise.all([
    TransportVehicle.find({ schoolId }).lean(),
    TransportStaffProfile.find({ schoolId, isActive: true }).lean(),
    TransportRoute.find({ schoolId }).lean(),
    StudentTransportAllocation.find({ schoolId, status: { $in: ["active", "approved"] } }).lean(),
    TransportAttendance.find({ schoolId, attendanceDate: today }).lean(),
    TransportFuelLog.find({ schoolId }).lean(),
    TransportMaintenance.find({ schoolId }).lean(),
    TransportRequest.find({ schoolId }).lean(),
    StaffIdentity.find({ schoolId, isActive: true }).lean(),
    Student.find({ schoolId }).select("id fullName admissionNumber guardianName guardianPhone").lean(),
    StudentEnrolment.find({ schoolId, status: "active" }).select("studentId academicSessionId classId sectionId rollNumber").lean(),
    SchoolClass.find({ schoolId }).select("id name code sortOrder").sort({ sortOrder: 1, name: 1 }).lean(),
    Section.find({ schoolId }).select("id academicSessionId classId name code sortOrder").sort({ sortOrder: 1, name: 1 }).lean(),
    SchoolExpense.find({ schoolId, categoryName: { $regex: "transport|vehicle|fuel", $options: "i" }, status: { $nin: ["cancelled", "rejected"] } }).lean(),
  ]);

  const classById = new Map(schoolClasses.map((c) => [c.id, c]));
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const enrolmentByStudent = new Map(enrolments.map((e) => [e.studentId, e]));
  const enrichedStudents = students.map((st) => {
    const enr = enrolmentByStudent.get(st.id);
    const cls = enr?.classId ? classById.get(enr.classId) : null;
    const sec = enr?.sectionId ? sectionById.get(enr.sectionId) : null;
    return {
      ...st,
      academicSessionId: enr?.academicSessionId || null,
      classId: enr?.classId || null,
      className: cls?.name || "",
      sectionId: enr?.sectionId || null,
      sectionName: sec?.name || "",
      rollNumber: enr?.rollNumber || "",
    };
  });

  const userIds = [...new Set(staffRows.map((s) => s.appUserId).filter(Boolean))];
  const users = userIds.length ? await AppUser.find({ schoolId, id: { $in: userIds } }).lean() : [];
  const userById = new Map(users.map((u) => [u.id, u]));

  const staff = staffRows.map((s) => ({
    id: s.id,
    appUserId: s.appUserId,
    employeeCode: s.employeeCode,
    fullName: userById.get(s.appUserId)?.fullName || s.employeeCode,
    phone: s.phone || "",
    jobTitle: s.jobTitle || "",
  }));

  const expiringVehicles = vehicles.filter((v) =>
    [v.insuranceExpiry, v.fitnessExpiry, v.permitExpiry, v.pollutionExpiry].some(
      (d) => d && d <= alertUntil,
    ),
  );
  const expiredDocs = vehicles.filter((v) =>
    [v.insuranceExpiry, v.fitnessExpiry, v.permitExpiry, v.pollutionExpiry].some(
      (d) => d && d < today,
    ),
  );

  const routeOccupancy = routes.map((r) => {
    const vehicle = vehicles.find((v) => v.id === r.vehicleId);
    const assigned = allocations.filter((a) => a.routeId === r.id).length;
    const capacity = vehicle?.seatingCapacity ?? 0;
    return { routeId: r.id, routeCode: r.routeCode, name: r.name, students: assigned, capacity };
  });

  const monthlyFuel = round2(
    fuelLogs
      .filter((f) => String(f.fuelDate).startsWith(currentMonth))
      .reduce((s, f) => s + Number(f.totalAmount || 0), 0),
  );
  const monthlyMaintenance = round2(
    maintenance
      .filter((m) => String(m.reportedDate).startsWith(currentMonth) && m.status !== "cancelled")
      .reduce((s, m) => s + Number(m.actualCost || m.estimatedCost || 0), 0),
  );
  const monthlyTransportExpenses = round2(
    transportExpenses
      .filter((e) => String(e.expenseDate).startsWith(currentMonth))
      .reduce((s, e) => s + Number(e.finalAmount || e.amount || 0), 0),
  );

  // Fee collection from existing Fees module (read-only)
  const permissions = req.actor.permissions ?? [];
  const showFinance = hasFinanceAccess(roles, permissions);
  let monthlyFeeCollection = 0;
  if (showFinance) {
    const transportHeads = await FeeHead.find({ schoolId, name: { $regex: "transport|bus", $options: "i" } }).select("id").lean();
    const transportHeadIds = new Set(transportHeads.map((h) => h.id));
    if (transportHeadIds.size > 0) {
      const payments = await FeePayment.find({
        schoolId,
        status: { $in: ["confirmed", "paid", "settled"] },
        paymentDate: { $gte: `${currentMonth}-01`, $lte: `${currentMonth}-31` },
      }).select("obligationId amount").lean();
      const obligationIds = [...new Set(payments.map((p) => p.obligationId).filter(Boolean))];
      const obligations = obligationIds.length
        ? await FeeObligation.find({ schoolId, id: { $in: obligationIds } })
          .select("id feeHeadId components")
          .lean()
        : [];
      const obligationById = new Map(obligations.map((o) => [o.id, o]));
      let totalPaise = 0;
      for (const p of payments) {
        const ob = obligationById.get(p.obligationId);
        if (!ob) continue;
        if (transportHeadIds.has(ob.feeHeadId)) {
          totalPaise += Number(p.amount || 0);
        } else if (Array.isArray(ob.components) && ob.components.length > 0) {
          const transportComponentPaise = ob.components
            .filter((c) => transportHeadIds.has(c?.feeHeadId))
            .reduce((s, c) => s + Number(c?.amount || 0), 0);
          if (transportComponentPaise > 0) {
            const compSum = ob.components.reduce((s, c) => s + Number(c?.amount || 0), 0);
            totalPaise += compSum > 0
              ? Math.min(Number(p.amount || 0), (Number(p.amount || 0) * transportComponentPaise) / compSum)
              : 0;
          }
        }
      }
      monthlyFeeCollection = round2(totalPaise / 100);
    }
  }

  return res.set("Cache-Control", "no-store").json({
    summary: {
      totalVehicles: vehicles.length,
      activeVehicles: vehicles.filter((v) => ["active", "available", "assigned"].includes(v.status)).length,
      availableVehicles: vehicles.filter((v) => v.status === "available").length,
      assignedVehicles: vehicles.filter((v) => v.status === "assigned").length,
      underMaintenance: vehicles.filter((v) => v.status === "under_maintenance").length,
      totalDrivers: profiles.filter((p) => p.roleType === "driver").length,
      totalConductors: profiles.filter((p) => p.roleType === "conductor").length,
      activeRoutes: routes.filter((r) => r.status === "active").length,
      totalTransportStudents: allocations.length,
      pendingRequests: requests.filter((r) => ["submitted", "under_review"].includes(r.status)).length,
      todaysPickupCount: attendanceToday.filter((a) => a.pickupStatus === "boarded").length,
      todaysDropCount: attendanceToday.filter((a) => a.dropStatus === "dropped").length,
      expiringDocuments: expiringVehicles.length,
      expiredDocuments: expiredDocs.length,
      pendingMaintenance: maintenance.filter((m) => !["completed", "cancelled", "rejected"].includes(m.status)).length,
      monthlyFeeCollection: showFinance ? monthlyFeeCollection : null,
      monthlyTransportExpenses: showFinance ? monthlyTransportExpenses : null,
      monthlyFuel: showFinance ? monthlyFuel : null,
      monthlyMaintenance: showFinance ? monthlyMaintenance : null,
    },
    charts: { routeOccupancy },
    expiringVehicles: expiringVehicles.map((v) => ({
      id: v.id,
      vehicleNumber: v.vehicleNumber,
      registrationNumber: v.registrationNumber,
      insuranceExpiry: v.insuranceExpiry,
      fitnessExpiry: v.fitnessExpiry,
      permitExpiry: v.permitExpiry,
      pollutionExpiry: v.pollutionExpiry,
    })),
    staff,
    students: isManagerRole(roles, permissions) || showFinance ? enrichedStudents : [],
    classes: isManagerRole(roles, permissions) || showFinance ? schoolClasses : [],
    sections: isManagerRole(roles, permissions) || showFinance ? sections : [],
    settings,
  });
}

// ---------------------------------------------------------------------------
// VEHICLES
// ---------------------------------------------------------------------------

export async function listVehicles(req, res) {
  const schoolId = req.actor.schoolId;
  const filter = { schoolId };
  if (req.query?.status) filter.status = String(req.query.status).trim();
  const q = typeof req.query?.q === "string" ? req.query.q.trim().toLowerCase() : "";
  let vehicles = await TransportVehicle.find(filter).sort({ vehicleNumber: 1 }).lean();
  if (q) {
    vehicles = vehicles.filter((v) =>
      v.vehicleNumber.toLowerCase().includes(q) ||
      v.registrationNumber.toLowerCase().includes(q) ||
      (v.model || "").toLowerCase().includes(q),
    );
  }
  return res.set("Cache-Control", "no-store").json({ vehicles });
}

export async function createVehicle(req, res) {
  const schoolId = req.actor.schoolId;
  const registrationNumber = String(req.body?.registrationNumber ?? "").trim().toUpperCase();
  const vehicleNumber = String(req.body?.vehicleNumber ?? registrationNumber).trim();
  const seatingCapacity = Math.max(1, Number(req.body?.seatingCapacity) || 0);
  if (!registrationNumber || !vehicleNumber || seatingCapacity < 1) {
    throw new AppError(400, "VALIDATION_ERROR", "Vehicle number, registration number, and positive capacity are required.");
  }

  const dup = await TransportVehicle.findOne({ schoolId, registrationNumber }).lean();
  if (dup) throw new AppError(409, "DUPLICATE_VEHICLE", "Registration number already exists in this school.");

  const id = await nextId("transport_vehicles");
  const now = new Date();
  const [created] = await TransportVehicle.create([{
    id,
    schoolId,
    vehicleNumber,
    registrationNumber,
    vehicleType: req.body?.vehicleType || "bus",
    model: String(req.body?.model ?? "").trim(),
    manufacturer: String(req.body?.manufacturer ?? "").trim(),
    seatingCapacity,
    fuelType: req.body?.fuelType || "diesel",
    currentOdometerKm: Math.max(0, Number(req.body?.currentOdometerKm ?? 0) || 0),
    purchaseDate: req.body?.purchaseDate || null,
    insuranceCompany: String(req.body?.insuranceCompany ?? "").trim(),
    insuranceExpiry: req.body?.insuranceExpiry || null,
    fitnessExpiry: req.body?.fitnessExpiry || null,
    permitExpiry: req.body?.permitExpiry || null,
    pollutionExpiry: req.body?.pollutionExpiry || null,
    gpsDeviceId: String(req.body?.gpsDeviceId ?? "").trim(),
    status: req.body?.status || "available",
    remarks: String(req.body?.remarks ?? "").trim(),
    history: [{ action: "created", actorName: req.actor.fullName || "Admin", note: `Added ${registrationNumber}`, at: now }],
    createdAt: now,
    updatedAt: now,
  }]);
  await logAudit(req.actor, "transport.vehicle_created", "transport_vehicle", id, { registrationNumber });
  return res.status(201).json({ vehicle: created.toObject() });
}

export async function updateVehicle(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const updates = { updatedAt: new Date() };
  for (const k of ["vehicleNumber", "vehicleType", "model", "manufacturer", "fuelType", "insuranceCompany", "insuranceExpiry", "fitnessExpiry", "permitExpiry", "pollutionExpiry", "gpsDeviceId", "remarks", "status"]) {
    if (req.body?.[k] !== undefined) updates[k] = req.body[k];
  }
  if (req.body?.seatingCapacity !== undefined) updates.seatingCapacity = Math.max(1, Number(req.body.seatingCapacity) || 1);
  if (req.body?.currentOdometerKm !== undefined) updates.currentOdometerKm = Math.max(0, Number(req.body.currentOdometerKm) || 0);

  const updated = await TransportVehicle.findOneAndUpdate(
    { schoolId, id },
    {
      $set: updates,
      $push: { history: { action: "updated", actorName: req.actor.fullName || "Admin", note: `Status: ${updates.status || "updated"}`, at: new Date() } },
    },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Vehicle not found.");
  return res.json({ vehicle: updated });
}

export async function deleteVehicle(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const activeRoute = await TransportRoute.findOne({ schoolId, vehicleId: id, status: "active" }).lean();
  if (activeRoute) {
    throw new AppError(409, "VEHICLE_IN_USE", `Unassign vehicle from active route ${activeRoute.routeCode} before deleting.`);
  }
  const deleted = await TransportVehicle.findOneAndDelete({ schoolId, id }).lean();
  if (!deleted) throw new AppError(404, "NOT_FOUND", "Vehicle not found.");
  await TransportStaffProfile.updateMany(
    { schoolId, assignedVehicleId: id },
    { $set: { assignedVehicleId: null, assignedVehicleNumber: "", availability: "available", updatedAt: new Date() } },
  );
  await logAudit(req.actor, "transport.vehicle_deleted", "transport_vehicle", id, { vehicleNumber: deleted.vehicleNumber });
  return res.json({ ok: true });
}

// ---------------------------------------------------------------------------
// DRIVERS & CONDUCTORS (Linked to existing StaffIdentity)
// ---------------------------------------------------------------------------

export async function listTransportStaff(req, res) {
  const schoolId = req.actor.schoolId;
  const roleType = req.query?.roleType === "conductor" ? "conductor" : req.query?.roleType === "driver" ? "driver" : null;
  const filter = { schoolId };
  if (roleType) filter.roleType = roleType;
  const profiles = await TransportStaffProfile.find(filter).sort({ fullName: 1 }).lean();
  const userIds = [...new Set(profiles.map((p) => p.appUserId).filter(Boolean))];
  const [users, grants] = userIds.length
    ? await Promise.all([
        AppUser.find({ schoolId, id: { $in: userIds } }).select("id email fullName isActive").lean(),
        RoleGrant.find({ schoolId, appUserId: { $in: userIds }, revokedAt: null }).select("appUserId role").lean(),
      ])
    : [[], []];
  const userById = new Map(users.map((u) => [u.id, u]));
  const rolesByUser = new Map();
  for (const g of grants) {
    if (!rolesByUser.has(g.appUserId)) rolesByUser.set(g.appUserId, new Set());
    rolesByUser.get(g.appUserId).add(g.role);
  }
  const enriched = profiles.map((p) => {
    const u = userById.get(p.appUserId);
    return {
      ...p,
      email: p.email || u?.email || "",
      accountActive: u ? Boolean(u.isActive) : false,
      portalRoleGranted: Boolean(rolesByUser.get(p.appUserId)?.has(p.roleType)),
    };
  });
  return res.set("Cache-Control", "no-store").json({ profiles: enriched });
}

export async function linkTransportStaff(req, res) {
  const schoolId = req.actor.schoolId;
  const staffIdentityId = String(req.body?.staffIdentityId ?? "").trim();
  const roleType = req.body?.roleType === "conductor" ? "conductor" : "driver";
  if (!staffIdentityId) throw new AppError(400, "VALIDATION_ERROR", "staffIdentityId is required.");

  const staff = await StaffIdentity.findOne({ schoolId, id: staffIdentityId, isActive: true }).lean();
  if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", "Active staff identity not found.");
  const user = await AppUser.findOne({ schoolId, id: staff.appUserId }).lean();

  const existing = await TransportStaffProfile.findOne({ schoolId, staffIdentityId, roleType }).lean();
  if (existing) throw new AppError(409, "ALREADY_LINKED", `This staff member is already registered as a ${roleType}.`);

  const id = await nextId("transport_staff_profiles");
  const now = new Date();
  const [created] = await TransportStaffProfile.create([{
    id,
    schoolId,
    staffIdentityId: staff.id,
    appUserId: staff.appUserId,
    employeeCode: staff.employeeCode,
    fullName: user?.fullName || staff.employeeCode,
    mobile: staff.phone || "",
    email: user?.email || "",
    address: staff.address || "",
    roleType,
    licenceNumber: String(req.body?.licenceNumber ?? "").trim(),
    licenceType: String(req.body?.licenceType ?? "HMV").trim(),
    licenceExpiry: req.body?.licenceExpiry || null,
    experienceYears: Math.max(0, Number(req.body?.experienceYears ?? 0) || 0),
    emergencyContact: String(req.body?.emergencyContact ?? "").trim(),
    verified: req.body?.verified !== false,
    availability: "available",
    history: [{ action: "linked", actorName: req.actor.fullName || "Admin", note: `Linked as ${roleType}`, at: now }],
    createdAt: now,
    updatedAt: now,
  }]);

  if (staff.appUserId) {
    const existingGrant = await RoleGrant.findOne({ schoolId, appUserId: staff.appUserId, role: roleType, revokedAt: null }).lean();
    if (!existingGrant) {
      const grantId = await nextId("role_grants");
      await RoleGrant.create([{ id: grantId, schoolId, appUserId: staff.appUserId, role: roleType, grantedBy: req.actor.appUserId, grantedAt: now }]);
    }
  }

  await logAudit(req.actor, `transport.${roleType}_linked`, "transport_staff_profile", id, { staffIdentityId, appUserId: staff.appUserId });
  return res.status(201).json({ profile: { ...created.toObject(), accountActive: Boolean(user?.isActive), portalRoleGranted: true } });
}

export async function toggleTransportStaffPortalAccess(req, res) {
  const schoolId = req.actor.schoolId;
  const profileId = String(req.params.id ?? "").trim();
  const active = Boolean(req.body?.active);
  const profile = await TransportStaffProfile.findOne({ schoolId, id: profileId }).lean();
  if (!profile) throw new AppError(404, "NOT_FOUND", "Transport staff profile not found.");
  if (!profile.appUserId) throw new AppError(400, "NO_USER_ACCOUNT", "Staff profile is not linked to an ERP user account.");

  const now = new Date();
  await AppUser.updateOne({ schoolId, id: profile.appUserId }, { $set: { isActive: active, updatedAt: now } });
  if (active) {
    const existingGrant = await RoleGrant.findOne({ schoolId, appUserId: profile.appUserId, role: profile.roleType, revokedAt: null }).lean();
    if (!existingGrant) {
      const grantId = await nextId("role_grants");
      await RoleGrant.create([{ id: grantId, schoolId, appUserId: profile.appUserId, role: profile.roleType, grantedBy: req.actor.appUserId, grantedAt: now }]);
    }
  } else {
    await AuthSession.updateMany({ schoolId, appUserId: profile.appUserId, revokedAt: null }, { $set: { revokedAt: now } });
  }
  await logAudit(req.actor, active ? "transport.portal_activated" : "transport.portal_suspended", "transport_staff_profile", profileId, { appUserId: profile.appUserId, roleType: profile.roleType });
  return res.json({ ok: true, accountActive: active });
}

export async function assignTransportStaffToVehicle(req, res) {
  const schoolId = req.actor.schoolId;
  const profileId = String(req.params.id ?? "").trim();
  const vehicleId = String(req.body?.vehicleId ?? "").trim();

  const profile = await TransportStaffProfile.findOne({ schoolId, id: profileId, isActive: true }).lean();
  if (!profile) throw new AppError(404, "NOT_FOUND", "Transport staff profile not found.");
  if (profile.roleType === "driver" && !profile.verified) {
    throw new AppError(400, "UNVERIFIED_DRIVER", "Driver must be verified before assigning to a vehicle.");
  }

  const vehicle = await TransportVehicle.findOne({ schoolId, id: vehicleId }).lean();
  if (!vehicle || ["inactive", "retired", "out_of_service", "under_maintenance"].includes(vehicle.status)) {
    throw new AppError(400, "VEHICLE_UNAVAILABLE", "Vehicle is not available for assignment.");
  }

  const now = new Date();
  await TransportStaffProfile.updateOne(
    { schoolId, id: profileId },
    {
      $set: { assignedVehicleId: vehicle.id, assignedVehicleNumber: vehicle.vehicleNumber, availability: "assigned", updatedAt: now },
      $push: { history: { action: "assigned_vehicle", actorName: req.actor.fullName || "Admin", note: `Assigned to ${vehicle.vehicleNumber}`, at: now } },
    },
  );

  const vehicleUpdate = profile.roleType === "driver"
    ? { assignedDriverId: profile.id, assignedDriverName: profile.fullName }
    : { assignedConductorId: profile.id, assignedConductorName: profile.fullName };

  await TransportVehicle.updateOne(
    { schoolId, id: vehicle.id },
    { $set: { ...vehicleUpdate, status: "assigned", updatedAt: now } },
  );

  return res.json({ ok: true });
}

export async function updateTransportStaff(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const updates = { updatedAt: new Date() };
  for (const k of ["licenceNumber", "licenceType", "licenceExpiry", "mobile", "emergencyContact", "availability"]) {
    if (req.body?.[k] !== undefined) updates[k] = req.body[k];
  }
  if (req.body?.experienceYears !== undefined) updates.experienceYears = Math.max(0, Number(req.body.experienceYears) || 0);
  if (req.body?.verified !== undefined) updates.verified = Boolean(req.body.verified);

  const updated = await TransportStaffProfile.findOneAndUpdate(
    { schoolId, id },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Transport staff profile not found.");
  return res.json({ profile: updated });
}

export async function deleteTransportStaff(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const deleted = await TransportStaffProfile.findOneAndDelete({ schoolId, id }).lean();
  if (!deleted) throw new AppError(404, "NOT_FOUND", "Transport staff profile not found.");
  const now = new Date();
  if (deleted.assignedVehicleId) {
    const clearFields = deleted.roleType === "driver"
      ? { assignedDriverId: null, assignedDriverName: "" }
      : { assignedConductorId: null, assignedConductorName: "" };
    await TransportVehicle.updateOne({ schoolId, id: deleted.assignedVehicleId }, { $set: { ...clearFields, updatedAt: now } });
  }
  const routeClear = deleted.roleType === "driver"
    ? { driverId: null, driverName: "" }
    : { conductorId: null, conductorName: "" };
  await TransportRoute.updateMany(
    { schoolId, ...(deleted.roleType === "driver" ? { driverId: id } : { conductorId: id }) },
    { $set: { ...routeClear, updatedAt: now } },
  );
  await logAudit(req.actor, "transport.staff_deleted", "transport_staff_profile", id, { roleType: deleted.roleType });
  return res.json({ ok: true });
}

// ---------------------------------------------------------------------------
// ROUTES & STOPS
// ---------------------------------------------------------------------------

export async function listRoutes(req, res) {
  const schoolId = req.actor.schoolId;
  const assignedRouteIds = await getAssignedRouteIdsForUser(req.actor);
  const filter = { schoolId };
  if (assignedRouteIds !== null) filter.id = { $in: assignedRouteIds };
  const routes = await TransportRoute.find(filter).sort({ routeCode: 1 }).lean();
  return res.set("Cache-Control", "no-store").json({ routes });
}

export async function createRoute(req, res) {
  const schoolId = req.actor.schoolId;
  const routeCode = String(req.body?.routeCode ?? "").trim().toUpperCase();
  const name = String(req.body?.name ?? "").trim();
  if (!routeCode || !name) throw new AppError(400, "VALIDATION_ERROR", "Route code and name are required.");

  const dup = await TransportRoute.findOne({ schoolId, routeCode }).lean();
  if (dup) throw new AppError(409, "DUPLICATE_ROUTE", "Route code already exists.");

  let vehicle = null;
  if (req.body?.vehicleId) {
    vehicle = await TransportVehicle.findOne({ schoolId, id: req.body.vehicleId }).lean();
    if (!vehicle || ["inactive", "retired", "out_of_service", "under_maintenance"].includes(vehicle.status)) {
      throw new AppError(400, "VEHICLE_UNAVAILABLE", "Selected vehicle cannot be assigned to an active route.");
    }
    const conflict = await TransportRoute.findOne({ schoolId, vehicleId: vehicle.id, status: "active" }).lean();
    if (conflict) throw new AppError(409, "VEHICLE_CONFLICT", `Vehicle is already assigned to route ${conflict.routeCode}.`);
  }

  let driver = null;
  if (req.body?.driverId) {
    driver = await TransportStaffProfile.findOne({ schoolId, id: req.body.driverId, roleType: "driver" }).lean();
    if (!driver) throw new AppError(404, "NOT_FOUND", "Driver profile not found.");
    const conflict = await TransportRoute.findOne({ schoolId, driverId: driver.id, status: "active" }).lean();
    if (conflict) throw new AppError(409, "DRIVER_CONFLICT", `Driver is already assigned to route ${conflict.routeCode}.`);
  }

  let conductor = null;
  if (req.body?.conductorId) {
    conductor = await TransportStaffProfile.findOne({ schoolId, id: req.body.conductorId, roleType: "conductor" }).lean();
  }

  const id = await nextId("transport_routes");
  const now = new Date();
  const [created] = await TransportRoute.create([{
    id,
    schoolId,
    sessionId: req.body?.sessionId || null,
    routeCode,
    name,
    startPoint: String(req.body?.startPoint ?? "").trim(),
    endPoint: String(req.body?.endPoint ?? "").trim(),
    description: String(req.body?.description ?? "").trim(),
    vehicleId: vehicle?.id || null,
    vehicleNumber: vehicle?.vehicleNumber || "",
    driverId: driver?.id || null,
    driverName: driver?.fullName || "",
    conductorId: conductor?.id || null,
    conductorName: conductor?.fullName || "",
    distanceKm: Math.max(0, Number(req.body?.distanceKm ?? 0) || 0),
    estimatedMinutes: Math.max(0, Number(req.body?.estimatedMinutes ?? 0) || 0),
    defaultMonthlyFee: Math.max(0, round2(req.body?.defaultMonthlyFee ?? 0)),
    status: req.body?.status || "active",
    stops: [],
    createdAt: now,
    updatedAt: now,
  }]);

  if (driver) await TransportStaffProfile.updateOne({ schoolId, id: driver.id }, { $set: { assignedRouteId: id, assignedRouteName: name, availability: "assigned" } });
  if (conductor) await TransportStaffProfile.updateOne({ schoolId, id: conductor.id }, { $set: { assignedRouteId: id, assignedRouteName: name, availability: "assigned" } });
  if (vehicle) await TransportVehicle.updateOne({ schoolId, id: vehicle.id }, { $set: { status: "assigned" } });

  await logAudit(req.actor, "transport.route_created", "transport_route", id, { routeCode, name });
  return res.status(201).json({ route: created.toObject() });
}

export async function addRouteStop(req, res) {
  const schoolId = req.actor.schoolId;
  const routeId = String(req.params.id ?? "").trim();
  const name = String(req.body?.name ?? "").trim();
  if (!name) throw new AppError(400, "VALIDATION_ERROR", "Stop name is required.");

  const route = await TransportRoute.findOne({ schoolId, id: routeId }).lean();
  if (!route) throw new AppError(404, "NOT_FOUND", "Route not found.");

  const stop = {
    id: crypto.randomUUID(),
    stopCode: String(req.body?.stopCode ?? `STP-${(route.stops?.length ?? 0) + 1}`).trim(),
    name,
    address: String(req.body?.address ?? "").trim(),
    sequence: Number(req.body?.sequence) || (route.stops?.length ?? 0) + 1,
    pickupTime: String(req.body?.pickupTime ?? "").trim(),
    dropTime: String(req.body?.dropTime ?? "").trim(),
    distanceFromSchoolKm: Math.max(0, Number(req.body?.distanceFromSchoolKm ?? 0) || 0),
    monthlyFee: Math.max(0, round2(req.body?.monthlyFee ?? route.defaultMonthlyFee ?? 0)),
    instructions: String(req.body?.instructions ?? "").trim(),
    isActive: true,
  };

  const nextStops = [...(route.stops ?? []), stop].sort((a, b) => a.sequence - b.sequence);
  const updated = await TransportRoute.findOneAndUpdate(
    { schoolId, id: routeId },
    { $set: { stops: nextStops, updatedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();

  return res.status(201).json({ route: updated, stop });
}

export async function updateRoute(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const existing = await TransportRoute.findOne({ schoolId, id }).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Route not found.");

  const updates = { updatedAt: new Date() };
  if (req.body?.name !== undefined) updates.name = String(req.body.name).trim();
  if (req.body?.routeCode !== undefined) updates.routeCode = String(req.body.routeCode).trim().toUpperCase();
  if (req.body?.status !== undefined) updates.status = String(req.body.status).trim();
  if (req.body?.defaultMonthlyFee !== undefined) updates.defaultMonthlyFee = Math.max(0, round2(req.body.defaultMonthlyFee));

  if (req.body?.vehicleId !== undefined) {
    if (!req.body.vehicleId) {
      updates.vehicleId = null;
      updates.vehicleNumber = "";
    } else {
      const vehicle = await TransportVehicle.findOne({ schoolId, id: req.body.vehicleId }).lean();
      if (!vehicle || ["inactive", "retired", "out_of_service", "under_maintenance"].includes(vehicle.status)) {
        throw new AppError(400, "VEHICLE_UNAVAILABLE", "Selected vehicle cannot be assigned.");
      }
      const conflict = await TransportRoute.findOne({ schoolId, vehicleId: vehicle.id, status: "active", id: { $ne: id } }).lean();
      if (conflict) throw new AppError(409, "VEHICLE_CONFLICT", `Vehicle is already assigned to route ${conflict.routeCode}.`);
      updates.vehicleId = vehicle.id;
      updates.vehicleNumber = vehicle.vehicleNumber;
    }
  }

  if (req.body?.driverId !== undefined) {
    if (!req.body.driverId) {
      updates.driverId = null;
      updates.driverName = "";
    } else {
      const driver = await TransportStaffProfile.findOne({ schoolId, id: req.body.driverId, roleType: "driver" }).lean();
      if (!driver) throw new AppError(404, "NOT_FOUND", "Driver profile not found.");
      const conflict = await TransportRoute.findOne({ schoolId, driverId: driver.id, status: "active", id: { $ne: id } }).lean();
      if (conflict) throw new AppError(409, "DRIVER_CONFLICT", `Driver is already assigned to route ${conflict.routeCode}.`);
      updates.driverId = driver.id;
      updates.driverName = driver.fullName;
    }
  }

  if (req.body?.conductorId !== undefined) {
    if (!req.body.conductorId) {
      updates.conductorId = null;
      updates.conductorName = "";
    } else {
      const conductor = await TransportStaffProfile.findOne({ schoolId, id: req.body.conductorId, roleType: "conductor" }).lean();
      if (!conductor) throw new AppError(404, "NOT_FOUND", "Conductor profile not found.");
      updates.conductorId = conductor.id;
      updates.conductorName = conductor.fullName;
    }
  }

  const updated = await TransportRoute.findOneAndUpdate({ schoolId, id }, { $set: updates }, { returnDocument: "after" }).lean();
  return res.json({ route: updated });
}

export async function deleteRoute(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const activeCount = await StudentTransportAllocation.countDocuments({ schoolId, routeId: id, status: { $in: ["active", "approved"] } });
  if (activeCount > 0) {
    throw new AppError(409, "ROUTE_HAS_STUDENTS", `Cancel or reassign ${activeCount} active student allocation(s) before deleting this route.`);
  }
  const deleted = await TransportRoute.findOneAndDelete({ schoolId, id }).lean();
  if (!deleted) throw new AppError(404, "NOT_FOUND", "Route not found.");
  await logAudit(req.actor, "transport.route_deleted", "transport_route", id, { routeCode: deleted.routeCode });
  return res.json({ ok: true });
}

export async function updateRouteStop(req, res) {
  const schoolId = req.actor.schoolId;
  const routeId = String(req.params.id ?? "").trim();
  const stopId = String(req.params.stopId ?? "").trim();
  const route = await TransportRoute.findOne({ schoolId, id: routeId }).lean();
  if (!route) throw new AppError(404, "NOT_FOUND", "Route not found.");

  const nextStops = (route.stops ?? []).map((s) => {
    if (s.id !== stopId) return s;
    return {
      ...s,
      name: req.body?.name !== undefined ? String(req.body.name).trim() : s.name,
      pickupTime: req.body?.pickupTime !== undefined ? String(req.body.pickupTime).trim() : s.pickupTime,
      dropTime: req.body?.dropTime !== undefined ? String(req.body.dropTime).trim() : s.dropTime,
      monthlyFee: req.body?.monthlyFee !== undefined ? Math.max(0, round2(req.body.monthlyFee)) : s.monthlyFee,
      sequence: req.body?.sequence !== undefined ? Number(req.body.sequence) || s.sequence : s.sequence,
    };
  }).sort((a, b) => a.sequence - b.sequence);

  const updated = await TransportRoute.findOneAndUpdate(
    { schoolId, id: routeId },
    { $set: { stops: nextStops, updatedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  return res.json({ route: updated });
}

export async function deleteRouteStop(req, res) {
  const schoolId = req.actor.schoolId;
  const routeId = String(req.params.id ?? "").trim();
  const stopId = String(req.params.stopId ?? "").trim();

  const updated = await TransportRoute.findOneAndUpdate(
    { schoolId, id: routeId },
    { $pull: { stops: { id: stopId } }, $set: { updatedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Route not found.");
  return res.json({ route: updated });
}

// ---------------------------------------------------------------------------
// STUDENT ALLOCATIONS
// ---------------------------------------------------------------------------

export async function listAllocations(req, res) {
  const schoolId = req.actor.schoolId;
  const filter = { schoolId };
  if (isOpsRole(req.actor.roles, req.actor.permissions) && !isManagerRole(req.actor.roles, req.actor.permissions)) {
    const routeIds = await getAssignedRouteIdsForUser(req.actor);
    filter.routeId = { $in: routeIds };
  } else if (req.actor.roles.some((r) => ["parent", "student"].includes(r)) && !isManagerRole(req.actor.roles, req.actor.permissions) && !hasFinanceAccess(req.actor.roles, req.actor.permissions)) {
    const stuIds = await getParentOrStudentIds(req.actor);
    filter.studentId = { $in: stuIds };
  }
  if (req.query?.routeId) filter.routeId = String(req.query.routeId).trim();
  if (req.query?.status) filter.status = String(req.query.status).trim();
  if (req.query?.classId) filter.classId = String(req.query.classId).trim();
  if (req.query?.sectionId) filter.sectionId = String(req.query.sectionId).trim();

  const rawAllocations = await StudentTransportAllocation.find(filter).sort({ createdAt: -1 }).lean();
  const missingStudentIds = [...new Set(rawAllocations.filter((a) => !a.className || !a.sectionName).map((a) => a.studentId))];
  let allocations = rawAllocations;
  if (missingStudentIds.length) {
    const [enrols, classes, sections] = await Promise.all([
      StudentEnrolment.find({ schoolId, studentId: { $in: missingStudentIds }, status: "active" }).lean(),
      SchoolClass.find({ schoolId }).select("id name").lean(),
      Section.find({ schoolId }).select("id name").lean(),
    ]);
    const enrByStu = new Map(enrols.map((e) => [e.studentId, e]));
    const clsById = new Map(classes.map((c) => [c.id, c.name]));
    const secById = new Map(sections.map((s) => [s.id, s.name]));
    allocations = rawAllocations.map((a) => {
      const enr = enrByStu.get(a.studentId);
      const classId = a.classId || enr?.classId || null;
      const sectionId = a.sectionId || enr?.sectionId || null;
      return {
        ...a,
        classId,
        className: a.className || (classId ? clsById.get(classId) || "" : ""),
        sectionId,
        sectionName: a.sectionName || (sectionId ? secById.get(sectionId) || "" : ""),
      };
    });
  }
  return res.set("Cache-Control", "no-store").json({ allocations });
}

export async function createBulkAllocations(req, res) {
  const schoolId = req.actor.schoolId;
  const studentIds = [...new Set((Array.isArray(req.body?.studentIds) ? req.body.studentIds : []).map((id) => String(id ?? "").trim()).filter(Boolean))];
  const routeId = String(req.body?.routeId ?? "").trim();
  const stopId = String(req.body?.stopId ?? "").trim();
  if (!studentIds.length || !routeId || !stopId) {
    throw new AppError(400, "VALIDATION_ERROR", "Select at least one student, a route, and a stop.");
  }

  const route = await TransportRoute.findOne({ schoolId, id: routeId }).lean();
  if (!route) throw new AppError(404, "ROUTE_NOT_FOUND", "Route not found.");
  const stop = (route.stops ?? []).find((s) => s.id === stopId);
  if (!stop) throw new AppError(400, "INVALID_STOP", "Selected stop does not belong to this route.");

  const [students, enrolments, schoolClasses, sections, existingAllocs, vehicle] = await Promise.all([
    Student.find({ schoolId, id: { $in: studentIds } }).lean(),
    StudentEnrolment.find({ schoolId, studentId: { $in: studentIds }, status: "active" }).lean(),
    SchoolClass.find({ schoolId }).select("id name").lean(),
    Section.find({ schoolId }).select("id name").lean(),
    StudentTransportAllocation.find({ schoolId, studentId: { $in: studentIds }, status: { $in: ["active", "approved"] } }).lean(),
    route.vehicleId ? TransportVehicle.findOne({ schoolId, id: route.vehicleId }).lean() : Promise.resolve(null),
  ]);

  const studentById = new Map(students.map((s) => [s.id, s]));
  const enrByStu = new Map(enrolments.map((e) => [e.studentId, e]));
  const clsById = new Map(schoolClasses.map((c) => [c.id, c.name]));
  const secById = new Map(sections.map((s) => [s.id, s.name]));
  const activeByKey = new Set(existingAllocs.map((a) => `${a.studentId}::${a.sessionId || ""}`));

  let activeCount = await StudentTransportAllocation.countDocuments({ schoolId, routeId, status: { $in: ["active", "approved"] } });
  const capacity = vehicle?.seatingCapacity ?? null;
  const now = new Date();
  const status = isApproverRole(req.actor.roles, req.actor.permissions) ? "active" : "pending";
  const created = [];
  const skipped = [];

  for (const studentId of studentIds) {
    const student = studentById.get(studentId);
    if (!student) {
      skipped.push({ studentId, reason: "not_found" });
      continue;
    }
    const enr = enrByStu.get(studentId);
    const sessionId = req.body?.sessionId || enr?.academicSessionId || null;
    if (activeByKey.has(`${studentId}::${sessionId || ""}`)) {
      skipped.push({ studentId, studentName: student.fullName, reason: "already_allocated" });
      continue;
    }
    if (capacity !== null && activeCount >= capacity) {
      skipped.push({ studentId, studentName: student.fullName, reason: "capacity_full" });
      continue;
    }
    const id = await nextId("transport_allocations");
    const classId = enr?.classId || null;
    const sectionId = enr?.sectionId || null;
    const [doc] = await StudentTransportAllocation.create([{
      id,
      schoolId,
      sessionId,
      studentId: student.id,
      studentName: student.fullName,
      admissionNumber: student.admissionNumber,
      classId,
      className: classId ? clsById.get(classId) || "" : "",
      sectionId,
      sectionName: sectionId ? secById.get(sectionId) || "" : "",
      guardianName: student.guardianName || "",
      guardianPhone: student.guardianPhone || "",
      routeId: route.id,
      routeName: route.name,
      stopId: stop.id,
      stopName: stop.name,
      dropStopId: stop.id,
      dropStopName: stop.name,
      startDate: req.body?.startDate || todayIsoIST(),
      monthlyFee: round2(req.body?.monthlyFee ?? stop.monthlyFee ?? route.defaultMonthlyFee ?? 0),
      feeFrequency: req.body?.feeFrequency || "monthly",
      status,
      remarks: String(req.body?.remarks ?? "").trim(),
      createdAt: now,
      updatedAt: now,
    }]);
    created.push(doc.toObject());
    activeByKey.add(`${studentId}::${sessionId || ""}`);
    activeCount += 1;
  }

  await logAudit(req.actor, "transport.bulk_allocation_created", "transport_route", routeId, {
    stopId,
    createdCount: created.length,
    skippedCount: skipped.length,
  });

  return res.status(201).json({
    createdCount: created.length,
    skippedCount: skipped.length,
    allocations: created,
    skipped,
  });
}

export async function createAllocation(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = String(req.body?.studentId ?? "").trim();
  const routeId = String(req.body?.routeId ?? "").trim();
  const stopId = String(req.body?.stopId ?? "").trim();
  if (!studentId || !routeId || !stopId) {
    throw new AppError(400, "VALIDATION_ERROR", "Student, route, and stop are required.");
  }

  const [student, route, enrolment] = await Promise.all([
    Student.findOne({ schoolId, id: studentId }).lean(),
    TransportRoute.findOne({ schoolId, id: routeId }).lean(),
    StudentEnrolment.findOne({ schoolId, studentId, status: "active" }).lean(),
  ]);
  if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");
  if (!route) throw new AppError(404, "ROUTE_NOT_FOUND", "Route not found.");
  const stop = (route.stops ?? []).find((s) => s.id === stopId);
  if (!stop) throw new AppError(400, "INVALID_STOP", "Selected stop does not belong to this route.");

  const sessionId = req.body?.sessionId || enrolment?.academicSessionId || null;
  const dup = await StudentTransportAllocation.findOne({
    schoolId,
    sessionId,
    studentId,
    status: { $in: ["active", "approved"] },
  }).lean();
  if (dup) throw new AppError(409, "DUPLICATE_ALLOCATION", "Student already has an active transport allocation for this session.");

  if (route.vehicleId) {
    const vehicle = await TransportVehicle.findOne({ schoolId, id: route.vehicleId }).lean();
    const activeCount = await StudentTransportAllocation.countDocuments({ schoolId, routeId, status: { $in: ["active", "approved"] } });
    if (vehicle && activeCount >= vehicle.seatingCapacity) {
      throw new AppError(409, "CAPACITY_FULL", `Vehicle ${vehicle.vehicleNumber} has reached seating capacity (${vehicle.seatingCapacity}).`);
    }
  }

  const [clsDoc, secDoc] = await Promise.all([
    enrolment?.classId ? SchoolClass.findOne({ schoolId, id: enrolment.classId }).select("name").lean() : Promise.resolve(null),
    enrolment?.sectionId ? Section.findOne({ schoolId, id: enrolment.sectionId }).select("name").lean() : Promise.resolve(null),
  ]);
  const id = await nextId("transport_allocations");
  const now = new Date();
  const [created] = await StudentTransportAllocation.create([{
    id,
    schoolId,
    sessionId,
    studentId: student.id,
    studentName: student.fullName,
    admissionNumber: student.admissionNumber,
    classId: enrolment?.classId || null,
    className: clsDoc?.name || "",
    sectionId: enrolment?.sectionId || null,
    sectionName: secDoc?.name || "",
    guardianName: student.guardianName || "",
    guardianPhone: student.guardianPhone || "",
    routeId: route.id,
    routeName: route.name,
    stopId: stop.id,
    stopName: stop.name,
    dropStopId: stop.id,
    dropStopName: stop.name,
    startDate: req.body?.startDate || todayIsoIST(),
    monthlyFee: round2(req.body?.monthlyFee ?? stop.monthlyFee ?? route.defaultMonthlyFee ?? 0),
    feeFrequency: req.body?.feeFrequency || "monthly",
    status: isApproverRole(req.actor.roles, req.actor.permissions) ? "active" : "pending",
    remarks: String(req.body?.remarks ?? "").trim(),
    createdAt: now,
    updatedAt: now,
  }]);

  await logAudit(req.actor, "transport.allocation_created", "transport_allocation", id, { studentId, routeId, stopId });
  return res.status(201).json({ allocation: created.toObject() });
}

export async function updateAllocationStatus(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const action = String(req.params.action ?? "").trim();
  const statusMap = { approve: "active", reject: "cancelled", cancel: "cancelled" };
  const nextStatus = statusMap[action];
  if (!nextStatus) throw new AppError(400, "VALIDATION_ERROR", "Invalid allocation action.");

  const updated = await StudentTransportAllocation.findOneAndUpdate(
    { schoolId, id },
    {
      $set: {
        status: nextStatus,
        ...(action === "approve" ? { approvedBy: req.actor.appUserId, approvedByName: req.actor.fullName || "Principal" } : {}),
        ...(action === "cancel" ? { endDate: todayIsoIST() } : {}),
        approvalRemarks: String(req.body?.remarks ?? "").trim(),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Allocation not found.");
  await logAudit(req.actor, `transport.allocation_${action}`, "transport_allocation", id, { nextStatus });
  return res.json({ allocation: updated });
}

export async function updateAllocation(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const existing = await StudentTransportAllocation.findOne({ schoolId, id }).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Allocation not found.");

  const updates = { updatedAt: new Date() };
  if (req.body?.routeId || req.body?.stopId) {
    const targetRouteId = String(req.body?.routeId || existing.routeId).trim();
    const route = await TransportRoute.findOne({ schoolId, id: targetRouteId }).lean();
    if (!route) throw new AppError(404, "ROUTE_NOT_FOUND", "Route not found.");
    const targetStopId = String(req.body?.stopId || existing.stopId).trim();
    const stop = (route.stops ?? []).find((s) => s.id === targetStopId);
    if (!stop) throw new AppError(400, "INVALID_STOP", "Selected stop does not belong to this route.");
    updates.routeId = route.id;
    updates.routeName = route.name;
    updates.stopId = stop.id;
    updates.stopName = stop.name;
    updates.dropStopId = stop.id;
    updates.dropStopName = stop.name;
    if (req.body?.monthlyFee === undefined) {
      updates.monthlyFee = round2(stop.monthlyFee ?? route.defaultMonthlyFee ?? existing.monthlyFee ?? 0);
    }
  }
  if (req.body?.monthlyFee !== undefined) updates.monthlyFee = Math.max(0, round2(req.body.monthlyFee));
  if (req.body?.status !== undefined) updates.status = String(req.body.status).trim();
  if (req.body?.remarks !== undefined) updates.remarks = String(req.body.remarks).trim();

  const updated = await StudentTransportAllocation.findOneAndUpdate(
    { schoolId, id },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();
  return res.json({ allocation: updated });
}

export async function deleteAllocation(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const deleted = await StudentTransportAllocation.findOneAndDelete({ schoolId, id }).lean();
  if (!deleted) throw new AppError(404, "NOT_FOUND", "Allocation not found.");
  await logAudit(req.actor, "transport.allocation_deleted", "transport_allocation", id, { studentId: deleted.studentId });
  return res.json({ ok: true });
}

// ---------------------------------------------------------------------------
// ATTENDANCE & PICKUP/DROP TRACKING
// ---------------------------------------------------------------------------

export async function listTransportAttendance(req, res) {
  const schoolId = req.actor.schoolId;
  const filter = { schoolId };
  if (req.query?.date) filter.attendanceDate = assertDate(req.query.date, "date");
  if (req.query?.routeId) filter.routeId = String(req.query.routeId).trim();

  if (isOpsRole(req.actor.roles, req.actor.permissions) && !isManagerRole(req.actor.roles, req.actor.permissions)) {
    const allowedRoutes = await getAssignedRouteIdsForUser(req.actor);
    filter.routeId = filter.routeId ? (allowedRoutes.includes(filter.routeId) ? filter.routeId : "__none__") : { $in: allowedRoutes };
  } else if (req.actor.roles.some((r) => ["parent", "student"].includes(r)) && !isManagerRole(req.actor.roles, req.actor.permissions)) {
    const stuIds = await getParentOrStudentIds(req.actor);
    filter.studentId = { $in: stuIds };
  }

  const attendance = await TransportAttendance.find(filter).sort({ attendanceDate: -1, studentName: 1 }).lean();
  return res.set("Cache-Control", "no-store").json({ attendance });
}

export async function markTransportAttendance(req, res) {
  const schoolId = req.actor.schoolId;
  const eventType = req.params.eventType === "drop" ? "drop" : "pickup";
  const studentId = String(req.body?.studentId ?? "").trim();
  const routeId = String(req.body?.routeId ?? "").trim();
  const attendanceDate = assertDate(req.body?.date || todayIsoIST(), "date");
  const status = String(req.body?.status ?? (eventType === "pickup" ? "boarded" : "dropped")).trim();

  if (!studentId || !routeId) throw new AppError(400, "VALIDATION_ERROR", "studentId and routeId are required.");

  if (isOpsRole(req.actor.roles, req.actor.permissions) && !isManagerRole(req.actor.roles, req.actor.permissions)) {
    const allowedRoutes = await getAssignedRouteIdsForUser(req.actor);
    if (!allowedRoutes.includes(routeId)) {
      throw new AppError(403, "FORBIDDEN", "You can only mark attendance for your assigned route.");
    }
  }

  const [student, route] = await Promise.all([
    Student.findOne({ schoolId, id: studentId }).lean(),
    TransportRoute.findOne({ schoolId, id: routeId }).lean(),
  ]);
  if (!student || !route) throw new AppError(404, "NOT_FOUND", "Student or route not found.");

  const now = new Date();
  const timeStr = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
  const existing = await TransportAttendance.findOne({ schoolId, studentId, attendanceDate }).lean();

  if (existing) {
    const setFields = {
      updatedAt: now,
      remarks: String(req.body?.remarks ?? existing.remarks ?? "").trim(),
      ...(eventType === "pickup" ? { pickupStatus: status, pickupTime: timeStr } : { dropStatus: status, dropTime: timeStr }),
    };
    const updated = await TransportAttendance.findOneAndUpdate(
      { schoolId, id: existing.id },
      { $set: setFields },
      { returnDocument: "after" },
    ).lean();
    return res.json({ attendance: updated });
  }

  const id = await nextId("transport_attendance");
  const [created] = await TransportAttendance.create([{
    id,
    schoolId,
    routeId: route.id,
    routeName: route.name,
    vehicleId: route.vehicleId || null,
    studentId: student.id,
    studentName: student.fullName,
    attendanceDate,
    pickupStatus: eventType === "pickup" ? status : "pending",
    pickupTime: eventType === "pickup" ? timeStr : "",
    dropStatus: eventType === "drop" ? status : "pending",
    dropTime: eventType === "drop" ? timeStr : "",
    recordedByUserId: req.actor.appUserId,
    recordedByName: req.actor.fullName || "Conductor",
    remarks: String(req.body?.remarks ?? "").trim(),
    createdAt: now,
    updatedAt: now,
  }]);
  return res.status(201).json({ attendance: created.toObject() });
}

export async function listTrackingEvents(req, res) {
  const schoolId = req.actor.schoolId;
  const routeId = String(req.params.routeId ?? "").trim();
  if (!isManagerRole(req.actor.roles, req.actor.permissions)) {
    if (isOpsRole(req.actor.roles, req.actor.permissions)) {
      const allowedRoutes = await getAssignedRouteIdsForUser(req.actor);
      if (!allowedRoutes.includes(routeId)) {
        throw new AppError(403, "FORBIDDEN", "You can only view tracking for your assigned route.");
      }
    } else if (req.actor.roles.some((r) => ["parent", "student"].includes(r))) {
      const stuIds = await getParentOrStudentIds(req.actor);
      const hasAlloc = stuIds.length && await StudentTransportAllocation.exists({
        schoolId,
        studentId: { $in: stuIds },
        routeId,
        status: { $in: ["active", "approved"] },
      });
      if (!hasAlloc) {
        throw new AppError(403, "FORBIDDEN", "You can only view tracking for your assigned route.");
      }
    } else {
      throw new AppError(403, "FORBIDDEN", "You do not have permission to view tracking events for this route.");
    }
  }
  const events = await TransportTrackingEvent.find({ schoolId, routeId }).sort({ createdAt: -1 }).limit(100).lean();
  return res.set("Cache-Control", "no-store").json({ events });
}

export async function recordTrackingEvent(req, res) {
  const schoolId = req.actor.schoolId;
  const routeId = String(req.body?.routeId ?? "").trim();
  const eventState = String(req.body?.eventState ?? "on_route").trim();
  if (!routeId) throw new AppError(400, "VALIDATION_ERROR", "routeId is required.");

  if (!isManagerRole(req.actor.roles, req.actor.permissions)) {
    const allowedRoutes = await getAssignedRouteIdsForUser(req.actor);
    if (!allowedRoutes.includes(routeId)) {
      throw new AppError(403, "FORBIDDEN", "You can only record tracking events for your assigned route.");
    }
  }

  const route = await TransportRoute.findOne({ schoolId, id: routeId }).lean();
  if (!route) throw new AppError(404, "NOT_FOUND", "Route not found.");

  const id = await nextId("transport_tracking_events");
  const [created] = await TransportTrackingEvent.create([{
    id,
    schoolId,
    routeId,
    vehicleId: route.vehicleId || null,
    stopName: String(req.body?.stopName ?? "").trim(),
    serviceDate: todayIsoIST(),
    eventState,
    remarks: String(req.body?.remarks ?? "").trim(),
    recordedByUserId: req.actor.appUserId,
    recordedByName: req.actor.fullName || "Driver",
    createdAt: new Date(),
  }]);
  return res.status(201).json({ event: created.toObject() });
}

// ---------------------------------------------------------------------------
// FUEL & MAINTENANCE (Integrates once with existing SchoolExpense)
// ---------------------------------------------------------------------------

export async function listFuelLogs(req, res) {
  const schoolId = req.actor.schoolId;
  const fuelLogs = await TransportFuelLog.find({ schoolId }).sort({ fuelDate: -1, createdAt: -1 }).lean();
  return res.set("Cache-Control", "no-store").json({ fuelLogs });
}

export async function createFuelLog(req, res) {
  const schoolId = req.actor.schoolId;
  const vehicleId = String(req.body?.vehicleId ?? "").trim();
  const litres = Number(req.body?.litres);
  const ratePerLitre = Number(req.body?.ratePerLitre);
  if (!vehicleId || !Number.isFinite(litres) || litres <= 0 || !Number.isFinite(ratePerLitre) || ratePerLitre < 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Vehicle, positive litres, and valid rate are required.");
  }
  const totalAmount = round2(litres * ratePerLitre);
  const fuelDate = assertDate(req.body?.fuelDate || todayIsoIST(), "fuelDate");
  const odometerKm = Math.max(0, Number(req.body?.odometerKm ?? 0) || 0);
  const recordAsExpense = Boolean(req.body?.recordAsExpense);

  const created = await withMongoTransaction(async (session) => {
    const vehicle = await TransportVehicle.findOne({ schoolId, id: vehicleId }, null, { session }).lean();
    if (!vehicle) throw new AppError(404, "NOT_FOUND", "Vehicle not found.");

    const prevOdo = Number(vehicle.currentOdometerKm || 0);
    const regression = odometerKm > 0 && odometerKm < prevOdo;
    const distance = !regression && odometerKm > prevOdo ? odometerKm - prevOdo : 0;
    const mileage = distance > 0 ? round2(distance / litres) : null;

    let linkedExpenseId = null;
    const now = new Date();
    if (recordAsExpense && totalAmount > 0) {
      const cat = await getOrCreateTransportExpenseCategory(schoolId, "Transport & Fuel", req.actor.appUserId, session);
      const expId = await nextId("school_expenses", session);
      linkedExpenseId = expId;
      await SchoolExpense.create([{
        id: expId,
        schoolId,
        expenseKind: "general",
        categoryId: cat.id,
        categoryName: cat.name,
        title: `Fuel: ${vehicle.vehicleNumber} (${litres} L)`,
        vendorName: String(req.body?.fuelStation ?? "").trim(),
        invoiceNumber: String(req.body?.invoiceNumber ?? "").trim(),
        amount: totalAmount,
        finalAmount: totalAmount,
        paidAmount: 0,
        remainingAmount: totalAmount,
        expenseDate: fuelDate,
        paymentMode: req.body?.paymentMode || "cash",
        paymentStatus: "unpaid",
        status: "pending_approval",
        recordedByUserId: req.actor.appUserId,
        recordedByName: req.actor.fullName || "Transport Manager",
        createdAt: now,
        updatedAt: now,
      }], { session });
    }

    const id = await nextId("transport_fuel_logs", session);
    const [doc] = await TransportFuelLog.create([{
      id,
      schoolId,
      vehicleId,
      vehicleNumber: vehicle.vehicleNumber,
      fuelDate,
      fuelType: vehicle.fuelType || "diesel",
      litres,
      ratePerLitre,
      totalAmount,
      odometerKm,
      previousOdometerKm: prevOdo,
      mileageKmPerLitre: mileage,
      odometerRegressionWarning: regression,
      fuelStation: String(req.body?.fuelStation ?? "").trim(),
      invoiceNumber: String(req.body?.invoiceNumber ?? "").trim(),
      paymentMode: req.body?.paymentMode || "cash",
      linkedExpenseId,
      remarks: String(req.body?.remarks ?? "").trim(),
      recordedByUserId: req.actor.appUserId,
      recordedByName: req.actor.fullName || "Transport",
      createdAt: now,
    }], { session });

    if (odometerKm > prevOdo) {
      await TransportVehicle.updateOne({ schoolId, id: vehicleId }, { $set: { currentOdometerKm: odometerKm, updatedAt: now } }, { session });
    }
    return doc.toObject();
  });

  return res.status(201).json({ fuelLog: created });
}

export async function updateFuelLog(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const existing = await TransportFuelLog.findOne({ schoolId, id }).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Fuel log not found.");

  const litres = req.body?.litres !== undefined ? Number(req.body.litres) : existing.litres;
  const ratePerLitre = req.body?.ratePerLitre !== undefined ? Number(req.body.ratePerLitre) : existing.ratePerLitre;
  if (!Number.isFinite(litres) || litres <= 0 || !Number.isFinite(ratePerLitre) || ratePerLitre < 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Positive litres and valid rate are required.");
  }

  const updates = {
    litres,
    ratePerLitre,
    totalAmount: round2(litres * ratePerLitre),
  };
  if (req.body?.odometerKm !== undefined) updates.odometerKm = Math.max(0, Number(req.body.odometerKm) || 0);
  if (req.body?.fuelStation !== undefined) updates.fuelStation = String(req.body.fuelStation).trim();
  if (req.body?.remarks !== undefined) updates.remarks = String(req.body.remarks).trim();

  const updated = await TransportFuelLog.findOneAndUpdate(
    { schoolId, id },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();
  return res.json({ fuelLog: updated });
}

export async function deleteFuelLog(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const deleted = await TransportFuelLog.findOneAndDelete({ schoolId, id }).lean();
  if (!deleted) throw new AppError(404, "NOT_FOUND", "Fuel log not found.");
  await logAudit(req.actor, "transport.fuel_deleted", "transport_fuel_log", id, { vehicleNumber: deleted.vehicleNumber });
  return res.json({ ok: true });
}

export async function listMaintenance(req, res) {
  const schoolId = req.actor.schoolId;
  const records = await TransportMaintenance.find({ schoolId }).sort({ reportedDate: -1, createdAt: -1 }).lean();
  return res.set("Cache-Control", "no-store").json({ maintenance: records });
}

export async function createMaintenance(req, res) {
  const schoolId = req.actor.schoolId;
  const vehicleId = String(req.body?.vehicleId ?? "").trim();
  const description = String(req.body?.description ?? "").trim();
  if (!vehicleId || !description) throw new AppError(400, "VALIDATION_ERROR", "Vehicle and description are required.");

  const vehicle = await TransportVehicle.findOne({ schoolId, id: vehicleId }).lean();
  if (!vehicle) throw new AppError(404, "NOT_FOUND", "Vehicle not found.");

  const safetyCritical = Boolean(req.body?.safetyCritical);
  const now = new Date();
  if (safetyCritical) {
    await TransportVehicle.updateOne({ schoolId, id: vehicleId }, { $set: { status: "under_maintenance", updatedAt: now } });
  }

  const id = await nextId("transport_maintenance");
  const [created] = await TransportMaintenance.create([{
    id,
    schoolId,
    vehicleId,
    vehicleNumber: vehicle.vehicleNumber,
    issueCategory: req.body?.issueCategory || "routine_service",
    description,
    reportedDate: req.body?.reportedDate || todayIsoIST(),
    vendorName: String(req.body?.vendorName ?? "").trim(),
    estimatedCost: Math.max(0, round2(req.body?.estimatedCost ?? 0)),
    safetyCritical,
    status: "reported",
    recordedByUserId: req.actor.appUserId,
    recordedByName: req.actor.fullName || "Transport",
    createdAt: now,
    updatedAt: now,
  }]);
  return res.status(201).json({ maintenance: created.toObject() });
}

export async function completeMaintenance(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const recordAsExpense = Boolean(req.body?.recordAsExpense);

  const updated = await withMongoTransaction(async (session) => {
    const rec = await TransportMaintenance.findOne({ schoolId, id }, null, { session }).lean();
    if (!rec) throw new AppError(404, "NOT_FOUND", "Maintenance record not found.");
    const actualCost = round2(req.body?.actualCost ?? rec.estimatedCost ?? 0);
    const now = new Date();
    const today = todayIsoIST();
    let linkedExpenseId = rec.linkedExpenseId;

    if (recordAsExpense && !linkedExpenseId && actualCost > 0) {
      const cat = await getOrCreateTransportExpenseCategory(schoolId, "Vehicle Maintenance", req.actor.appUserId, session);
      const expId = await nextId("school_expenses", session);
      linkedExpenseId = expId;
      await SchoolExpense.create([{
        id: expId,
        schoolId,
        expenseKind: "general",
        categoryId: cat.id,
        categoryName: cat.name,
        title: `Vehicle Maintenance: ${rec.vehicleNumber} (${rec.issueCategory})`,
        vendorName: rec.vendorName || "",
        amount: actualCost,
        finalAmount: actualCost,
        paidAmount: 0,
        remainingAmount: actualCost,
        expenseDate: today,
        paymentStatus: "unpaid",
        status: "pending_approval",
        recordedByUserId: req.actor.appUserId,
        recordedByName: req.actor.fullName || "Transport",
        createdAt: now,
        updatedAt: now,
      }], { session });
    }

    await TransportVehicle.updateOne(
      { schoolId, id: rec.vehicleId, status: "under_maintenance" },
      { $set: { status: "available", updatedAt: now } },
      { session },
    );

    return TransportMaintenance.findOneAndUpdate(
      { schoolId, id },
      { $set: { status: "completed", actualCost, completionDate: today, linkedExpenseId, updatedAt: now } },
      { session, returnDocument: "after" },
    ).lean();
  });

  return res.json({ maintenance: updated });
}

export async function updateMaintenance(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const updates = { updatedAt: new Date() };
  for (const k of ["issueCategory", "description", "vendorName", "status"]) {
    if (req.body?.[k] !== undefined) updates[k] = String(req.body[k]).trim();
  }
  if (req.body?.estimatedCost !== undefined) updates.estimatedCost = Math.max(0, round2(req.body.estimatedCost));
  if (req.body?.safetyCritical !== undefined) updates.safetyCritical = Boolean(req.body.safetyCritical);

  const updated = await TransportMaintenance.findOneAndUpdate(
    { schoolId, id },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Maintenance record not found.");
  return res.json({ maintenance: updated });
}

export async function deleteMaintenance(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const deleted = await TransportMaintenance.findOneAndDelete({ schoolId, id }).lean();
  if (!deleted) throw new AppError(404, "NOT_FOUND", "Maintenance record not found.");
  await logAudit(req.actor, "transport.maintenance_deleted", "transport_maintenance", id, { vehicleNumber: deleted.vehicleNumber });
  return res.json({ ok: true });
}

// ---------------------------------------------------------------------------
// TRANSPORT EXPENSES (Read-only view over existing SchoolExpense)
// ---------------------------------------------------------------------------

export async function listTransportExpenses(req, res) {
  const schoolId = req.actor.schoolId;
  const expenses = await SchoolExpense.find({
    schoolId,
    categoryName: { $regex: "transport|vehicle|fuel", $options: "i" },
  }).sort({ expenseDate: -1, createdAt: -1 }).lean();
  return res.set("Cache-Control", "no-store").json({ expenses });
}

// ---------------------------------------------------------------------------
// REQUESTS, SAFETY/INCIDENTS, SETTINGS & REPORTS
// ---------------------------------------------------------------------------

export async function listRequests(req, res) {
  const schoolId = req.actor.schoolId;
  const filter = { schoolId };
  if (req.actor.roles.some((r) => ["parent", "student"].includes(r)) && !isManagerRole(req.actor.roles, req.actor.permissions)) {
    const stuIds = await getParentOrStudentIds(req.actor);
    filter.studentId = { $in: stuIds };
  }
  const requests = await TransportRequest.find(filter).sort({ createdAt: -1 }).lean();
  return res.set("Cache-Control", "no-store").json({ requests });
}

export async function createRequest(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = String(req.body?.studentId ?? "").trim();
  if (!studentId) throw new AppError(400, "VALIDATION_ERROR", "studentId is required.");

  if (req.actor.roles.includes("parent") && !isManagerRole(req.actor.roles, req.actor.permissions)) {
    const stuIds = await getParentOrStudentIds(req.actor);
    if (!stuIds.includes(studentId)) {
      throw new AppError(403, "FORBIDDEN", "You can only submit requests for your linked children.");
    }
  }

  const student = await Student.findOne({ schoolId, id: studentId }).lean();
  if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");

  const route = req.body?.requestedRouteId
    ? await TransportRoute.findOne({ schoolId, id: req.body.requestedRouteId }).lean()
    : null;

  const id = await nextId("transport_requests");
  const now = new Date();
  const [created] = await TransportRequest.create([{
    id,
    schoolId,
    studentId,
    studentName: student.fullName,
    requestedByUserId: req.actor.appUserId,
    requestedByName: req.actor.fullName || "Parent",
    requestType: req.body?.requestType || "new_allocation",
    requestedRouteId: route?.id || null,
    requestedRouteName: route?.name || "",
    requestedStopName: String(req.body?.requestedStopName ?? "").trim(),
    effectiveDate: req.body?.effectiveDate || todayIsoIST(),
    reason: String(req.body?.reason ?? "").trim(),
    status: "submitted",
    createdAt: now,
    updatedAt: now,
  }]);
  return res.status(201).json({ request: created.toObject() });
}

export async function reviewRequest(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const action = req.params.action;
  const statusMap = { approve: "approved", reject: "rejected", cancel: "cancelled" };
  const nextStatus = statusMap[action];
  if (!nextStatus) throw new AppError(400, "VALIDATION_ERROR", "Invalid action.");

  const updated = await TransportRequest.findOneAndUpdate(
    { schoolId, id },
    {
      $set: {
        status: nextStatus,
        reviewedBy: req.actor.appUserId,
        reviewedByName: req.actor.fullName || "Principal",
        approvalRemarks: String(req.body?.remarks ?? "").trim(),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Transport request not found.");
  return res.json({ request: updated });
}

export async function deleteRequest(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const existing = await TransportRequest.findOne({ schoolId, id }).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Transport request not found.");
  if (!isManagerRole(req.actor.roles, req.actor.permissions) && existing.requestedByUserId !== req.actor.appUserId) {
    throw new AppError(403, "FORBIDDEN", "You can only delete your own transport request.");
  }
  await TransportRequest.deleteOne({ schoolId, id });
  return res.json({ ok: true });
}

export async function listIncidents(req, res) {
  const schoolId = req.actor.schoolId;
  const filter = { schoolId };
  if (!isManagerRole(req.actor.roles, req.actor.permissions)) {
    const allowedRoutes = await getAssignedRouteIdsForUser(req.actor);
    filter.$or = [
      { reportedByUserId: req.actor.appUserId },
      ...(allowedRoutes?.length ? [{ routeId: { $in: allowedRoutes } }] : []),
    ];
  }
  const incidents = await TransportIncident.find(filter).sort({ incidentDate: -1, createdAt: -1 }).lean();
  return res.set("Cache-Control", "no-store").json({ incidents });
}

export async function createIncident(req, res) {
  const schoolId = req.actor.schoolId;
  const description = String(req.body?.description ?? "").trim();
  if (!description) throw new AppError(400, "VALIDATION_ERROR", "Incident description is required.");

  const vehicle = req.body?.vehicleId ? await TransportVehicle.findOne({ schoolId, id: req.body.vehicleId }).lean() : null;
  const route = req.body?.routeId ? await TransportRoute.findOne({ schoolId, id: req.body.routeId }).lean() : null;
  if (route && !isManagerRole(req.actor.roles, req.actor.permissions)) {
    const allowedRoutes = await getAssignedRouteIdsForUser(req.actor);
    if (!allowedRoutes.includes(route.id)) {
      throw new AppError(403, "FORBIDDEN", "You can only report incidents for your assigned route.");
    }
  }

  const id = await nextId("transport_incidents");
  const now = new Date();
  const [created] = await TransportIncident.create([{
    id,
    schoolId,
    incidentDate: req.body?.incidentDate || todayIsoIST(),
    incidentType: req.body?.incidentType || "safety_checklist",
    vehicleId: vehicle?.id || null,
    vehicleNumber: vehicle?.vehicleNumber || "",
    routeId: route?.id || null,
    routeName: route?.name || "",
    description,
    actionTaken: String(req.body?.actionTaken ?? "").trim(),
    checklist: req.body?.checklist || undefined,
    status: "open",
    reportedByUserId: req.actor.appUserId,
    reportedByName: req.actor.fullName || "Staff",
    createdAt: now,
    updatedAt: now,
  }]);
  return res.status(201).json({ incident: created.toObject() });
}

export async function resolveIncident(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const updated = await TransportIncident.findOneAndUpdate(
    { schoolId, id },
    {
      $set: {
        status: req.body?.status || "resolved",
        resolvedBy: req.actor.appUserId,
        resolutionNotes: String(req.body?.resolutionNotes ?? "").trim(),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Incident not found.");
  return res.json({ incident: updated });
}

export async function deleteIncident(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const existing = await TransportIncident.findOne({ schoolId, id }).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Incident not found.");
  if (!isManagerRole(req.actor.roles, req.actor.permissions)) {
    if (existing.reportedByUserId !== req.actor.appUserId || existing.status !== "open") {
      throw new AppError(403, "FORBIDDEN", "You can only delete your own open incident reports.");
    }
  }
  await TransportIncident.deleteOne({ schoolId, id });
  return res.json({ ok: true });
}

export async function getTransportSettings(req, res) {
  const schoolId = req.actor.schoolId;
  const settings = (await TransportSettings.findOne({ schoolId }).lean()) || {
    schoolId,
    enabled: true,
    allocationApprovalRequired: true,
    routeChangeApprovalRequired: true,
    defaultFeeFrequency: "monthly",
    documentExpiryAlertDays: 30,
    gpsProviderEnabled: false,
    gpsProviderName: "",
    emergencyContacts: "",
  };
  return res.set("Cache-Control", "no-store").json({ settings });
}

export async function updateTransportSettings(req, res) {
  const schoolId = req.actor.schoolId;
  const allowed = {};
  for (const k of ["enabled", "allocationApprovalRequired", "routeChangeApprovalRequired", "defaultFeeFrequency", "documentExpiryAlertDays", "gpsProviderEnabled", "gpsProviderName", "emergencyContacts"]) {
    if (req.body?.[k] !== undefined) allowed[k] = req.body[k];
  }
  const settings = await TransportSettings.findOneAndUpdate(
    { schoolId },
    { $set: { ...allowed, schoolId, updatedBy: req.actor.appUserId, updatedAt: new Date() } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  return res.json({ settings });
}

export async function getTransportReport(req, res) {
  const schoolId = req.actor.schoolId;
  const type = String(req.params.type ?? req.query?.type ?? "vehicles").trim();
  const today = todayIsoIST();
  let rows;

  if (["vehicles", "active_vehicles", "capacity", "document_expiry"].includes(type)) {
    const vehicles = await TransportVehicle.find({ schoolId }).sort({ vehicleNumber: 1 }).lean();
    const list = type === "active_vehicles" ? vehicles.filter((v) => ["active", "available", "assigned"].includes(v.status)) : vehicles;
    rows = list.map((v) => ({
      col1: `${v.vehicleNumber} (${v.registrationNumber})`,
      col2: `${v.vehicleType} · Cap ${v.seatingCapacity}`,
      col3: type === "document_expiry" ? `Ins: ${v.insuranceExpiry || "—"} | Fit: ${v.fitnessExpiry || "—"}` : v.status,
      col4: v.assignedDriverName || "Unassigned",
    }));
  } else if (["drivers", "conductors", "licence_expiry"].includes(type)) {
    const filter = { schoolId };
    if (type === "drivers") filter.roleType = "driver";
    if (type === "conductors") filter.roleType = "conductor";
    const profiles = await TransportStaffProfile.find(filter).sort({ fullName: 1 }).lean();
    rows = profiles.map((p) => ({
      col1: `${p.fullName} (${p.employeeCode})`,
      col2: p.roleType,
      col3: type === "licence_expiry" ? (p.licenceExpiry || "—") : p.availability,
      col4: p.assignedVehicleNumber || p.assignedRouteName || "Unassigned",
    }));
  } else if (["routes", "students", "cancelled_allocations"].includes(type)) {
    const filter = { schoolId };
    if (type === "cancelled_allocations") filter.status = "cancelled";
    else filter.status = { $in: ["active", "approved"] };
    const allocs = await StudentTransportAllocation.find(filter).sort({ routeName: 1, studentName: 1 }).lean();
    rows = allocs.map((a) => ({
      col1: `${a.studentName} (${a.admissionNumber})`,
      col2: `${a.routeName} · ${a.stopName}`,
      col3: a.status,
      col4: a.monthlyFee,
    }));
  } else if (["attendance", "pickup", "drop", "missed_pickup"].includes(type)) {
    const filter = { schoolId };
    if (type === "missed_pickup") filter.pickupStatus = "missed_pickup";
    const list = await TransportAttendance.find(filter).sort({ attendanceDate: -1 }).limit(200).lean();
    rows = list.map((a) => ({
      col1: `${a.attendanceDate} · ${a.studentName}`,
      col2: a.routeName,
      col3: `Pickup: ${a.pickupStatus}`,
      col4: `Drop: ${a.dropStatus}`,
    }));
  } else if (["fuel", "maintenance", "expenses"].includes(type)) {
    if (type === "fuel") {
      const logs = await TransportFuelLog.find({ schoolId }).sort({ fuelDate: -1 }).lean();
      rows = logs.map((f) => ({ col1: `${f.fuelDate} · ${f.vehicleNumber}`, col2: `${f.litres} L`, col3: f.mileageKmPerLitre ? `${f.mileageKmPerLitre} km/L` : "—", col4: f.totalAmount }));
    } else if (type === "maintenance") {
      const maints = await TransportMaintenance.find({ schoolId }).sort({ reportedDate: -1 }).lean();
      rows = maints.map((m) => ({ col1: `${m.reportedDate} · ${m.vehicleNumber}`, col2: m.issueCategory, col3: m.status, col4: m.actualCost || m.estimatedCost }));
    } else {
      const exps = await SchoolExpense.find({ schoolId, categoryName: { $regex: "transport|vehicle|fuel", $options: "i" } }).sort({ expenseDate: -1 }).lean();
      rows = exps.map((e) => ({ col1: `${e.expenseDate} · ${e.title}`, col2: e.categoryName, col3: e.status, col4: e.finalAmount || e.amount }));
    }
  } else if (type === "incidents") {
    const incs = await TransportIncident.find({ schoolId }).sort({ incidentDate: -1 }).lean();
    rows = incs.map((i) => ({ col1: `${i.incidentDate} · ${i.incidentType}`, col2: i.vehicleNumber || i.routeName, col3: i.status, col4: i.description }));
  } else {
    const reqs = await TransportRequest.find({ schoolId }).sort({ createdAt: -1 }).lean();
    rows = reqs.map((r) => ({ col1: `${r.studentName} (${r.requestType})`, col2: r.requestedRouteName || "—", col3: r.status, col4: r.reason }));
  }

  return res.set("Cache-Control", "no-store").json({ type, generatedOn: today, rows });
}

export async function exportTransportReportPdf(req, res) {
  let payload;
  await getTransportReport(req, { set: () => ({ json: (d) => { payload = d; } }) });
  const lines = [
    `TRANSPORT REPORT - ${String(payload?.type || "report").toUpperCase()}`,
    `Generated: ${todayIsoIST()}`,
    "----------------------------------------------------------------------",
    ...(payload?.rows ?? []).slice(0, 44).map((r) => `${r.col1} | ${r.col2} | ${r.col3} | ${r.col4}`),
  ];
  const pdf = buildTextPdf(lines);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="transport-${payload?.type || "report"}.pdf"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).send(pdf);
}

// ---------------------------------------------------------------------------
// DEDICATED DRIVER & CONDUCTOR PORTALS (Strictly scoped to authenticated user)
// ---------------------------------------------------------------------------

async function resolveTransportStaffContext(actor, preferredRole = "driver") {
  const schoolId = actor.schoolId;
  const staff = await StaffIdentity.findOne({ schoolId, appUserId: actor.appUserId, isActive: true }).lean();
  const profiles = await TransportStaffProfile.find({
    schoolId,
    isActive: true,
    $or: [
      { appUserId: actor.appUserId },
      ...(staff ? [{ staffIdentityId: staff.id }] : []),
    ],
  }).lean();
  const profile = profiles.find((p) => p.roleType === preferredRole) || profiles[0] || null;

  if (!profile) {
    return { staff, profile: null, vehicle: null, route: null };
  }

  const routeFilter = profile.roleType === "driver"
    ? { schoolId, driverId: profile.id, status: "active" }
    : { schoolId, conductorId: profile.id, status: "active" };

  let route = await TransportRoute.findOne(routeFilter).lean();
  let vehicle = profile.assignedVehicleId
    ? await TransportVehicle.findOne({ schoolId, id: profile.assignedVehicleId }).lean()
    : null;

  if (!vehicle && route?.vehicleId) {
    vehicle = await TransportVehicle.findOne({ schoolId, id: route.vehicleId }).lean();
  }
  if (!route && vehicle) {
    route = await TransportRoute.findOne({ schoolId, vehicleId: vehicle.id, status: "active" }).lean();
  }

  return { staff, profile, vehicle, route };
}

export async function getDriverDashboard(req, res) {
  const schoolId = req.actor.schoolId;
  const today = todayIsoIST();
  const ctx = await resolveTransportStaffContext(req.actor, "driver");
  if (!ctx.profile) {
    return res.set("Cache-Control", "no-store").json({ linked: false, profile: null, vehicle: null, route: null, summary: {}, students: [], notifications: [] });
  }

  const routeId = ctx.route?.id || null;
  const vehicleId = ctx.vehicle?.id || null;

  const [allocations, attendanceToday, checklistsToday, openMaintenance, recentEvents, incidents] = await Promise.all([
    routeId ? StudentTransportAllocation.find({ schoolId, routeId, status: { $in: ["active", "approved"] } }).sort({ stopName: 1, studentName: 1 }).lean() : Promise.resolve([]),
    routeId ? TransportAttendance.find({ schoolId, routeId, attendanceDate: today }).lean() : Promise.resolve([]),
    vehicleId ? TransportIncident.find({ schoolId, vehicleId, incidentDate: today, incidentType: "safety_checklist" }).lean() : Promise.resolve([]),
    vehicleId ? TransportMaintenance.find({ schoolId, vehicleId, status: { $nin: ["completed", "cancelled", "rejected"] } }).lean() : Promise.resolve([]),
    routeId ? TransportTrackingEvent.find({ schoolId, routeId, serviceDate: today }).sort({ createdAt: -1 }).limit(10).lean() : Promise.resolve([]),
    TransportIncident.find({ schoolId, $or: [{ reportedByUserId: req.actor.appUserId }, ...(vehicleId ? [{ vehicleId }] : [])] }).sort({ createdAt: -1 }).limit(10).lean(),
  ]);

  const attByStudent = new Map(attendanceToday.map((a) => [a.studentId, a]));
  const students = allocations.map((a) => {
    const att = attByStudent.get(a.studentId);
    return {
      id: a.studentId,
      allocationId: a.id,
      studentName: a.studentName,
      admissionNumber: a.admissionNumber,
      className: a.className || "",
      sectionName: a.sectionName || "",
      stopId: a.stopId,
      stopName: a.stopName,
      dropStopName: a.dropStopName || a.stopName,
      pickupStatus: att?.pickupStatus || "pending",
      pickupTime: att?.pickupTime || "",
      dropStatus: att?.dropStatus || "pending",
      dropTime: att?.dropTime || "",
    };
  });

  return res.set("Cache-Control", "no-store").json({
    linked: true,
    today,
    profile: ctx.profile,
    staff: ctx.staff,
    vehicle: ctx.vehicle,
    route: ctx.route,
    summary: {
      totalStops: ctx.route?.stops?.length ?? 0,
      totalStudents: students.length,
      boardedCount: students.filter((s) => s.pickupStatus === "boarded").length,
      droppedCount: students.filter((s) => ["dropped", "parent_handover", "authorized_pickup"].includes(s.dropStatus)).length,
      checklistCompletedToday: checklistsToday.length > 0,
      pendingMaintenanceCount: openMaintenance.length,
      activeRouteState: recentEvents[0]?.eventState || "not_started",
    },
    students,
    recentEvents,
    incidents,
  });
}

export async function getDriverStudents(req, res) {
  const data = await getDriverDashboard(req, { set: () => ({ json: (d) => d }) });
  return res.set("Cache-Control", "no-store").json({ students: data.students ?? [], route: data.route ?? null });
}

async function markDriverEvent(req, res, eventType) {
  const schoolId = req.actor.schoolId;
  const ctx = await resolveTransportStaffContext(req.actor, "driver");
  if (!ctx.profile || !ctx.route) {
    throw new AppError(400, "NO_ASSIGNED_ROUTE", "You do not have an active assigned route.");
  }
  const studentId = String(req.body?.studentId ?? "").trim();
  const status = String(req.body?.status ?? (eventType === "pickup" ? "boarded" : "dropped")).trim();
  if (!studentId) throw new AppError(400, "VALIDATION_ERROR", "studentId is required.");

  const alloc = await StudentTransportAllocation.findOne({
    schoolId,
    routeId: ctx.route.id,
    studentId,
    status: { $in: ["active", "approved"] },
  }).lean();
  if (!alloc) {
    throw new AppError(403, "FORBIDDEN", "Student is not allocated to your assigned route.");
  }

  req.body = { ...req.body, routeId: ctx.route.id, date: req.body?.date || todayIsoIST(), status };
  req.params = { ...req.params, eventType };
  return markTransportAttendance(req, res);
}

export async function submitDriverPickup(req, res) {
  return markDriverEvent(req, res, "pickup");
}

export async function submitDriverDrop(req, res) {
  return markDriverEvent(req, res, "drop");
}

export async function submitDriverChecklist(req, res) {
  const schoolId = req.actor.schoolId;
  const ctx = await resolveTransportStaffContext(req.actor, "driver");
  if (!ctx.profile || !ctx.vehicle) {
    throw new AppError(400, "NO_ASSIGNED_VEHICLE", "You do not have an active assigned vehicle.");
  }

  const checklist = req.body?.checklist && typeof req.body.checklist === "object" ? req.body.checklist : {};
  const failedItems = Object.entries(checklist).filter(([, ok]) => ok === false).map(([k]) => k);
  const safetyCriticalFailed = Boolean(req.body?.safetyCriticalFailed) || failedItems.some((k) => ["brakes", "tyres", "headlights", "emergencyExit", "documentsValid"].includes(k));
  const today = todayIsoIST();
  const now = new Date();
  const id = await nextId("transport_incidents");

  const [created] = await TransportIncident.create([{
    id,
    schoolId,
    incidentDate: today,
    incidentType: "safety_checklist",
    vehicleId: ctx.vehicle.id,
    vehicleNumber: ctx.vehicle.vehicleNumber,
    routeId: ctx.route?.id || null,
    routeName: ctx.route?.name || "",
    description: String(req.body?.remarks ?? "").trim() || (failedItems.length ? `Failed items: ${failedItems.join(", ")}` : "Pre-trip safety checklist passed"),
    checklist,
    status: failedItems.length ? "open" : "resolved",
    reportedByUserId: req.actor.appUserId,
    reportedByName: ctx.profile.fullName || req.actor.fullName || "Driver",
    createdAt: now,
    updatedAt: now,
  }]);

  if (safetyCriticalFailed) {
    const maintId = await nextId("transport_maintenance");
    await TransportMaintenance.create([{
      id: maintId,
      schoolId,
      vehicleId: ctx.vehicle.id,
      vehicleNumber: ctx.vehicle.vehicleNumber,
      issueCategory: "brake",
      description: `Pre-trip safety checklist failure: ${failedItems.join(", ") || "Safety critical item"}`,
      reportedDate: today,
      safetyCritical: true,
      status: "reported",
      recordedByUserId: req.actor.appUserId,
      recordedByName: ctx.profile.fullName || "Driver",
      createdAt: now,
      updatedAt: now,
    }]);
    await TransportVehicle.updateOne({ schoolId, id: ctx.vehicle.id }, { $set: { status: "under_maintenance", updatedAt: now } });
  }

  await logAudit(req.actor, "transport.driver_checklist_submitted", "transport_incident", id, { vehicleId: ctx.vehicle.id, failedItems, safetyCriticalFailed });
  return res.status(201).json({ checklist: created.toObject(), safetyCriticalFailed });
}

export async function submitDriverFuelEntry(req, res) {
  const ctx = await resolveTransportStaffContext(req.actor, "driver");
  if (!ctx.profile || !ctx.vehicle) {
    throw new AppError(400, "NO_ASSIGNED_VEHICLE", "You do not have an active assigned vehicle.");
  }
  // Drivers cannot inject SchoolExpense rows directly; finance/managers review and record expenses.
  req.body = { ...req.body, vehicleId: ctx.vehicle.id, recordAsExpense: false };
  return createFuelLog(req, res);
}

export async function submitDriverMaintenanceRequest(req, res) {
  const ctx = await resolveTransportStaffContext(req.actor, "driver");
  if (!ctx.profile || !ctx.vehicle) {
    throw new AppError(400, "NO_ASSIGNED_VEHICLE", "You do not have an active assigned vehicle.");
  }
  req.body = { ...req.body, vehicleId: ctx.vehicle.id };
  return createMaintenance(req, res);
}

export async function submitDriverIncident(req, res) {
  const ctx = await resolveTransportStaffContext(req.actor, "driver");
  if (!ctx.profile) throw new AppError(400, "NO_DRIVER_PROFILE", "Driver profile not linked.");
  req.body = { ...req.body, vehicleId: ctx.vehicle?.id || null, routeId: ctx.route?.id || null };
  return createIncident(req, res);
}

export async function submitDriverEmergency(req, res) {
  const ctx = await resolveTransportStaffContext(req.actor, "driver");
  if (!ctx.profile) throw new AppError(400, "NO_DRIVER_PROFILE", "Driver profile not linked.");
  req.body = {
    ...req.body,
    incidentType: "emergency",
    vehicleId: ctx.vehicle?.id || null,
    routeId: ctx.route?.id || null,
    description: String(req.body?.description ?? "DRIVER EMERGENCY ALERT triggered from Driver Portal").trim(),
  };
  return createIncident(req, res);
}

export async function getDriverHistory(req, res) {
  const schoolId = req.actor.schoolId;
  const ctx = await resolveTransportStaffContext(req.actor, "driver");
  if (!ctx.profile) {
    return res.set("Cache-Control", "no-store").json({ checklists: [], fuelLogs: [], maintenance: [], incidents: [], assignmentHistory: [] });
  }
  const [incidents, fuelLogs, maintenance] = await Promise.all([
    TransportIncident.find({ schoolId, reportedByUserId: req.actor.appUserId }).sort({ createdAt: -1 }).limit(50).lean(),
    TransportFuelLog.find({ schoolId, recordedByUserId: req.actor.appUserId }).sort({ fuelDate: -1 }).limit(50).lean(),
    TransportMaintenance.find({ schoolId, recordedByUserId: req.actor.appUserId }).sort({ reportedDate: -1 }).limit(50).lean(),
  ]);
  return res.set("Cache-Control", "no-store").json({
    checklists: incidents.filter((i) => i.incidentType === "safety_checklist"),
    incidents: incidents.filter((i) => i.incidentType !== "safety_checklist"),
    fuelLogs,
    maintenance,
    assignmentHistory: ctx.profile.history ?? [],
  });
}

// ---------------------------------------------------------------------------
// CONDUCTOR PORTAL
// ---------------------------------------------------------------------------

export async function getConductorDashboard(req, res) {
  const schoolId = req.actor.schoolId;
  const today = todayIsoIST();
  const ctx = await resolveTransportStaffContext(req.actor, "conductor");
  if (!ctx.profile) {
    return res.set("Cache-Control", "no-store").json({ linked: false, profile: null, vehicle: null, route: null, summary: {}, students: [], stops: [] });
  }

  const routeId = ctx.route?.id || null;
  const [allocations, attendanceToday, exceptionsToday] = await Promise.all([
    routeId ? StudentTransportAllocation.find({ schoolId, routeId, status: { $in: ["active", "approved"] } }).sort({ stopName: 1, studentName: 1 }).lean() : Promise.resolve([]),
    routeId ? TransportAttendance.find({ schoolId, routeId, attendanceDate: today }).lean() : Promise.resolve([]),
    routeId ? TransportIncident.find({ schoolId, routeId, incidentDate: today, incidentType: { $ne: "safety_checklist" } }).lean() : Promise.resolve([]),
  ]);

  const attByStudent = new Map(attendanceToday.map((a) => [a.studentId, a]));
  const students = allocations.map((a) => {
    const att = attByStudent.get(a.studentId);
    return {
      id: a.studentId,
      allocationId: a.id,
      studentName: a.studentName,
      admissionNumber: a.admissionNumber,
      className: a.className || "",
      sectionName: a.sectionName || "",
      guardianName: a.guardianName || "",
      guardianPhone: a.guardianPhone || "",
      stopId: a.stopId,
      stopName: a.stopName,
      dropStopName: a.dropStopName || a.stopName,
      pickupStatus: att?.pickupStatus || "pending",
      pickupTime: att?.pickupTime || "",
      dropStatus: att?.dropStatus || "pending",
      dropTime: att?.dropTime || "",
    };
  });

  const stops = (ctx.route?.stops ?? []).map((stop) => ({
    ...stop,
    students: students.filter((s) => s.stopId === stop.id),
  }));

  return res.set("Cache-Control", "no-store").json({
    linked: true,
    today,
    profile: ctx.profile,
    staff: ctx.staff,
    vehicle: ctx.vehicle,
    route: ctx.route,
    summary: {
      totalStops: stops.length,
      totalStudents: students.length,
      boardedCount: students.filter((s) => s.pickupStatus === "boarded").length,
      pendingPickupCount: students.filter((s) => s.pickupStatus === "pending").length,
      droppedCount: students.filter((s) => ["dropped", "parent_handover", "authorized_pickup"].includes(s.dropStatus)).length,
      pendingDropCount: students.filter((s) => s.dropStatus === "pending").length,
      unresolvedExceptions: exceptionsToday.filter((e) => e.status !== "resolved").length,
    },
    stops,
    students,
    exceptions: exceptionsToday,
  });
}

export async function getConductorStudents(req, res) {
  const data = await getConductorDashboard(req, { set: () => ({ json: (d) => d }) });
  const stopId = req.params?.stopId ? String(req.params.stopId).trim() : null;
  const students = stopId ? (data.students ?? []).filter((s) => s.stopId === stopId) : (data.students ?? []);
  return res.set("Cache-Control", "no-store").json({ students, stops: data.stops ?? [], route: data.route ?? null });
}

async function markConductorEvent(req, res, eventType) {
  const schoolId = req.actor.schoolId;
  const ctx = await resolveTransportStaffContext(req.actor, "conductor");
  if (!ctx.profile || !ctx.route) {
    throw new AppError(400, "NO_ASSIGNED_ROUTE", "You do not have an active assigned route.");
  }
  const studentId = String(req.body?.studentId ?? "").trim();
  const status = String(req.body?.status ?? (eventType === "pickup" ? "boarded" : "dropped")).trim();
  if (!studentId) throw new AppError(400, "VALIDATION_ERROR", "studentId is required.");

  const alloc = await StudentTransportAllocation.findOne({
    schoolId,
    routeId: ctx.route.id,
    studentId,
    status: { $in: ["active", "approved"] },
  }).lean();
  if (!alloc) {
    throw new AppError(403, "FORBIDDEN", "Student is not allocated to your assigned route.");
  }

  req.body = { ...req.body, routeId: ctx.route.id, date: req.body?.date || todayIsoIST(), status };
  req.params = { ...req.params, eventType };
  return markTransportAttendance(req, res);
}

export async function submitConductorPickup(req, res) {
  return markConductorEvent(req, res, "pickup");
}

export async function submitConductorDrop(req, res) {
  return markConductorEvent(req, res, "drop");
}

export async function submitConductorException(req, res) {
  const ctx = await resolveTransportStaffContext(req.actor, "conductor");
  if (!ctx.profile) throw new AppError(400, "NO_CONDUCTOR_PROFILE", "Conductor profile not linked.");
  req.body = {
    ...req.body,
    incidentType: req.body?.incidentType || "missing_at_stop",
    vehicleId: ctx.vehicle?.id || null,
    routeId: ctx.route?.id || null,
  };
  return createIncident(req, res);
}

export async function submitConductorIncident(req, res) {
  return submitConductorException(req, res);
}

export async function submitConductorEmergency(req, res) {
  const ctx = await resolveTransportStaffContext(req.actor, "conductor");
  if (!ctx.profile) throw new AppError(400, "NO_CONDUCTOR_PROFILE", "Conductor profile not linked.");
  req.body = {
    ...req.body,
    incidentType: "emergency",
    vehicleId: ctx.vehicle?.id || null,
    routeId: ctx.route?.id || null,
    description: String(req.body?.description ?? "CONDUCTOR EMERGENCY ALERT triggered from Conductor Portal").trim(),
  };
  return createIncident(req, res);
}

export async function getConductorHistory(req, res) {
  const schoolId = req.actor.schoolId;
  const ctx = await resolveTransportStaffContext(req.actor, "conductor");
  if (!ctx.profile) {
    return res.set("Cache-Control", "no-store").json({ attendance: [], incidents: [], assignmentHistory: [] });
  }
  const [attendance, incidents] = await Promise.all([
    TransportAttendance.find({ schoolId, $or: [{ recordedByUserId: req.actor.appUserId }, ...(ctx.route ? [{ routeId: ctx.route.id }] : [])] }).sort({ attendanceDate: -1 }).limit(100).lean(),
    TransportIncident.find({ schoolId, reportedByUserId: req.actor.appUserId }).sort({ createdAt: -1 }).limit(50).lean(),
  ]);
  return res.set("Cache-Control", "no-store").json({
    attendance,
    incidents,
    assignmentHistory: ctx.profile.history ?? [],
  });
}
