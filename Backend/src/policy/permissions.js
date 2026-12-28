/**
 * Central permission catalog and compatibility mapping.
 *
 * The current application stores role names in RoleGrant. These mappings let
 * the policy resolver make permission decisions without breaking existing
 * accounts while custom role storage is introduced.
 */

export const POLICY_PERMISSION_CATALOG = [
  { key: "school.admin.manage", label: "Manage school administration" },
  { key: "principal.overview", label: "View Principal oversight" },
  { key: "portal.student", label: "Use the student portal" },
  { key: "portal.parent", label: "Use the parent portal" },
  { key: "identity.account.manage", label: "Manage school user accounts" },
  { key: "roles.manage", label: "Manage school roles and permissions" },
  { key: "school.settings.manage", label: "Manage school settings" },
  { key: "school.structure.manage", label: "Manage academic structure" },
  { key: "school.operations.manage", label: "Manage school operations" },
  { key: "school.calendar.manage", label: "Manage school calendar and holidays" },
  { key: "school.announcements.manage", label: "Create and manage announcements" },
  { key: "staff.manage", label: "Manage staff records" },
  { key: "staff.assignments.manage", label: "Manage staff assignments" },
  { key: "students.view", label: "View permitted student records" },
  { key: "students.manage", label: "Manage student records" },
  { key: "admissions.manage", label: "Manage admissions" },
  { key: "attendance.manage", label: "Manage attendance" },
  { key: "attendance.correct", label: "Correct past attendance" },
  { key: "attendance.permissions.manage", label: "Grant attendance permissions" },
  { key: "attendance.review", label: "Review staff attendance" },
  { key: "attendance.staff.mark", label: "Mark staff attendance" },
  { key: "attendance.self", label: "View own attendance" },
  { key: "leave.request_own", label: "Submit own leave requests" },
  { key: "leave.review", label: "Review leave requests" },
  { key: "leave.staff.review", label: "Review all staff leave requests (HR)" },
  { key: "teaching.manage", label: "Manage assigned teaching work" },
  { key: "classroom.communication.manage", label: "Communicate with parents and classes" },
  { key: "discipline.manage", label: "Manage discipline and PTM records" },
  { key: "exams.manage", label: "Manage examinations" },
  { key: "exams.schedule.manage", label: "Create exam schedules and seating plans" },
  { key: "results.manage", label: "Enter and manage results" },
  { key: "results.review", label: "Review examination results" },
  { key: "results.publish", label: "Publish results" },
  { key: "timetable.manage", label: "Manage timetable and lessons" },
  { key: "fees.view", label: "View permitted finance records" },
  { key: "fees.collect", label: "Collect fees and issue receipts" },
  { key: "fees.configure", label: "Configure fee heads and structures" },
  { key: "fees.assign", label: "Assign fees to classes and students" },
  { key: "fees.clear", label: "Clear and bounce fee payments" },
  { key: "fees.refund", label: "Process fee refunds" },
  { key: "fees.manage", label: "Manage fees and collections" },
  { key: "finance.post", label: "Post approved financial transactions" },
  { key: "finance.expenses.manage", label: "Create and manage expenses" },
  { key: "finance.approve", label: "Approve financial requests" },
  { key: "payroll.view", label: "View permitted payroll records" },
  { key: "payroll.view_basic", label: "View basic payroll totals" },
  { key: "payroll.prepare", label: "Prepare payroll" },
  { key: "payroll.approve", label: "Approve payroll" },
  { key: "payroll.disburse", label: "Disburse approved payroll" },
  { key: "payroll.view_own", label: "View own salary slips" },
  { key: "payroll.manage", label: "Manage payroll" },
  { key: "library.manage", label: "Manage library" },
  { key: "inventory.manage", label: "Manage inventory and assets" },
  { key: "transport.manage", label: "Manage transport operations" },
  { key: "transport.routes.manage", label: "Manage transport routes and stops" },
  { key: "transport.vehicles.manage", label: "Manage buses and vehicles" },
  { key: "transport.assignments.manage", label: "Assign students and staff to transport" },
  { key: "transport.attendance.manage", label: "Manage transport attendance" },
  { key: "transport.incidents.manage", label: "Manage transport incidents and safety" },
  { key: "transport.reports.view", label: "View transport reports" },
  { key: "transport.driver.portal", label: "Use the Driver Portal" },
  { key: "transport.conductor.portal", label: "Use the Conductor Portal" },
  { key: "front_office.view", label: "View Front Office dashboard" },
  { key: "front_office.visitors.manage", label: "Manage visitors & gate sign-in/out" },
  { key: "front_office.gate_passes.manage", label: "Issue & manage student gate passes" },
  { key: "front_office.complaints.manage", label: "Manage complaints, grievances & helpdesk tickets" },
  { key: "infirmary.view", label: "View student health profiles & infirmary logs" },
  { key: "infirmary.profiles.manage", label: "Update student medical profiles & vaccinations" },
  { key: "infirmary.visits.manage", label: "Log nurse visits & emergency medical incidents" },
  { key: "ai.use", label: "Use AI Intelligence assistants" },
  { key: "ai.manage", label: "Manage AI settings, usage, and early warnings" },
  { key: "reports.export", label: "Export school data" },
  { key: "reports.view", label: "View school reports" },
  { key: "audit.view", label: "View audit history" },
];

// Kept for the current Admin role-matrix API. These keys must remain readable
// until that client is migrated to the policy catalog.
export const PERMISSION_CATALOG = [
  { key: "view_overview", label: "View overview dashboards" },
  { key: "manage_staff", label: "Manage staff directory" },
  { key: "manage_admissions", label: "Manage admissions & inquiries" },
  { key: "manage_students", label: "Manage student records & archive" },
  { key: "manage_attendance", label: "Mark & manage attendance" },
  { key: "manage_leaves", label: "Review student leave requests" },
  { key: "manage_timetable", label: "Manage timetable & lessons" },
  { key: "manage_exams", label: "Manage exams & date sheets" },
  { key: "manage_results", label: "Enter & release results" },
  { key: "manage_fees", label: "Collect & manage fees" },
  { key: "manage_payroll", label: "View & manage payroll" },
  { key: "manage_library", label: "Manage library titles & loans" },
  { key: "export_data", label: "Export school data & backups" },
];

export const BUILT_IN_ROLE_KEYS = [
  "admin",
  "principal",
  "teacher",
  "class_teacher",
  "subject_teacher",
  "examination_controller",
  "academic_coordinator",
  "admissions",
  "registrar",
  "accounts",
  "hr",
  "librarian",
  "transport_manager",
  "driver",
  "conductor",
  "parent",
  "student",
];

export const BUILT_IN_ROLE_LABELS = {
  admin: "School Administrator",
  principal: "Principal",
  teacher: "Teacher",
  class_teacher: "Class Teacher",
  subject_teacher: "Subject Teacher",
  examination_controller: "Examination Controller",
  academic_coordinator: "Academic Coordinator",
  admissions: "Admissions Officer",
  registrar: "Registrar",
  accounts: "Accountant",
  hr: "HR Manager",
  librarian: "Librarian",
  transport_manager: "Transport Manager",
  driver: "Driver",
  conductor: "Conductor",
  parent: "Parent or Guardian",
  student: "Student",
};

export const TRANSPORT_PERMISSIONS = [
  "transport.manage",
  "transport.routes.manage",
  "transport.vehicles.manage",
  "transport.assignments.manage",
  "transport.attendance.manage",
  "transport.incidents.manage",
  "transport.reports.view",
];

export const CONFIGURABLE_ROLES = [
  "principal",
  "teacher",
  "class_teacher",
  "subject_teacher",
  "examination_controller",
  "academic_coordinator",
  "admissions",
  "registrar",
  "accounts",
  "hr",
  "librarian",
  "transport_manager",
  "driver",
  "conductor",
  "student",
  "parent",
];

export const STAFF_SELF_SERVICE_PERMISSIONS = [
  "attendance.self",
  "leave.request_own",
  "payroll.view_own",
];

export const DEFAULT_ROLE_PERMISSIONS = {
  principal: [
    "view_overview",
    "manage_staff",
    "manage_admissions",
    "manage_students",
    "manage_attendance",
    "manage_leaves",
    "manage_timetable",
    "manage_exams",
    "manage_results",
    "manage_fees",
    "school.operations.manage",
    "school.calendar.manage",
    "school.announcements.manage",
    "inventory.manage",
    "transport.manage",
    "front_office.view",
    "front_office.visitors.manage",
    "front_office.gate_passes.manage",
    "front_office.complaints.manage",
    "infirmary.view",
    "infirmary.profiles.manage",
    "infirmary.visits.manage",
    "attendance.staff.mark",
    ...STAFF_SELF_SERVICE_PERMISSIONS,
  ],
  teacher: ["manage_attendance", "manage_leaves", "manage_timetable", "manage_exams", "manage_results", ...STAFF_SELF_SERVICE_PERMISSIONS],
  class_teacher: ["manage_attendance", "manage_leaves", "manage_timetable", "manage_exams", "manage_results", ...STAFF_SELF_SERVICE_PERMISSIONS],
  subject_teacher: ["manage_attendance", "manage_leaves", "manage_timetable", "manage_exams", "manage_results", ...STAFF_SELF_SERVICE_PERMISSIONS],
  examination_controller: ["view_overview", "manage_exams", "manage_results", "results.review", "results.publish", ...STAFF_SELF_SERVICE_PERMISSIONS],
  academic_coordinator: ["view_overview", "manage_timetable", "manage_exams", "manage_results", "manage_students", "school.structure.manage", ...STAFF_SELF_SERVICE_PERMISSIONS],
  admissions: ["manage_admissions", ...STAFF_SELF_SERVICE_PERMISSIONS],
  registrar: ["manage_admissions", "manage_students", ...STAFF_SELF_SERVICE_PERMISSIONS],
  accounts: ["view_overview", "manage_fees", "finance.post", "finance.expenses.manage", ...STAFF_SELF_SERVICE_PERMISSIONS],
  hr: ["view_overview", "manage_staff", "manage_leaves", "leave.staff.review", "manage_payroll", "identity.account.manage", "attendance.staff.mark", ...STAFF_SELF_SERVICE_PERMISSIONS],
  librarian: ["manage_library", "inventory.manage", ...STAFF_SELF_SERVICE_PERMISSIONS],
  transport_manager: [...TRANSPORT_PERMISSIONS, ...STAFF_SELF_SERVICE_PERMISSIONS],
  driver: ["transport.driver.portal", "transport.attendance.manage", "transport.incidents.manage", ...STAFF_SELF_SERVICE_PERMISSIONS],
  conductor: ["transport.conductor.portal", "transport.attendance.manage", "transport.incidents.manage", ...STAFF_SELF_SERVICE_PERMISSIONS],
  student: ["view_overview"],
  parent: ["view_overview"],
};

const policyPermissionKeys = new Set(POLICY_PERMISSION_CATALOG.map(({ key }) => key));

const legacyToPolicy = {
  view_overview: "students.view",
  manage_staff: "staff.manage",
  manage_admissions: "admissions.manage",
  manage_students: "students.manage",
  manage_attendance: "attendance.manage",
  manage_leaves: "leave.review",
  manage_timetable: "timetable.manage",
  manage_exams: "exams.manage",
  manage_results: "results.manage",
  manage_fees: "fees.manage",
  manage_payroll: "payroll.manage",
  manage_library: "library.manage",
  export_data: "reports.export",
};

// Boundary permissions used by legacy route declarations during migration.
// Custom roles can receive these capabilities directly without receiving the
// legacy role itself. Keep admin/principal boundaries strictly scoped so
// capability permissions (e.g. transport.manage) never bypass admin/principal checks.
const routeRolePermissions = {
  admin: ["school.admin.manage"],
  principal: ["principal.overview"],
  teacher: ["teaching.manage", "classroom.communication.manage", "discipline.manage"],
  class_teacher: ["teaching.manage", "classroom.communication.manage", "discipline.manage"],
  subject_teacher: ["teaching.manage", "classroom.communication.manage"],
  examination_controller: ["exams.manage", "results.publish"],
  academic_coordinator: ["timetable.manage", "exams.manage", "results.manage"],
  admissions: ["admissions.manage"],
  registrar: ["students.manage", "admissions.manage"],
  accounts: ["fees.manage", "finance.post", "payroll.manage"],
  hr: ["staff.manage", "payroll.manage"],
  librarian: ["library.manage", "inventory.manage"],
  transport_manager: ["transport.manage"],
  driver: ["transport.driver.portal"],
  conductor: ["transport.conductor.portal"],
  student: ["portal.student"],
  parent: ["portal.parent"],
};

export function permissionsForRouteRoles(roles = []) {
  return [...new Set(roles.flatMap((role) => routeRolePermissions[role] ?? []))];
}

export function isKnownPermission(permission) {
  return typeof permission === "string" && policyPermissionKeys.has(permission);
}

export function permissionsForRoles(roles = [], configured = {}) {
  const result = new Set();
  for (const role of roles) {
    const hasConfiguredPermissions = Object.prototype.hasOwnProperty.call(configured, role);
    const configuredPermissions = configured[role] ?? [];
    const source = hasConfiguredPermissions ? configuredPermissions : DEFAULT_ROLE_PERMISSIONS[role] ?? [];
    for (const permission of source) {
      const policyPermission = legacyToPolicy[permission] ?? permission;
      if (isKnownPermission(policyPermission)) result.add(policyPermission);
    }
  }
  if (roles.includes("admin") && !Object.prototype.hasOwnProperty.call(configured, "admin")) {
    for (const { key } of POLICY_PERMISSION_CATALOG) {
      if (key !== "principal.overview") result.add(key);
    }
  }
  if (roles.includes("principal") && !Object.prototype.hasOwnProperty.call(configured, "principal")) {
    result.add("principal.overview");
    result.add("transport.manage");
  }
  if (roles.includes("student")) {
    result.delete("students.view");
    result.add("portal.student");
  }
  if (roles.includes("parent")) {
    result.delete("students.view");
    result.add("portal.parent");
  }
  if (roles.includes("hr") && !Object.prototype.hasOwnProperty.call(configured, "hr")) {
    result.add("identity.account.manage");
  }
  if (roles.includes("transport_manager") && !Object.prototype.hasOwnProperty.call(configured, "transport_manager")) {
    result.add("transport.manage");
  }
  if (roles.includes("driver") && !Object.prototype.hasOwnProperty.call(configured, "driver")) {
    result.add("transport.driver.portal");
  }
  if (roles.includes("conductor") && !Object.prototype.hasOwnProperty.call(configured, "conductor")) {
    result.add("transport.conductor.portal");
  }
  if (roles.some((role) => ["admin", "principal", "teacher", "class_teacher", "subject_teacher", "student", "parent", "accounts"].includes(role))) {
    result.add("ai.use");
  }
  if (roles.includes("admin")) {
    result.add("ai.manage");
  }
  if (roles.some((role) => ["teacher", "class_teacher", "subject_teacher"].includes(role) && !Object.prototype.hasOwnProperty.call(configured, role))) {
    result.add("teaching.manage");
  }
  const hasStaffRole = roles.some((role) => role !== "student" && role !== "parent");
  if (hasStaffRole && !roles.includes("student") && !roles.includes("parent")) {
    for (const permission of STAFF_SELF_SERVICE_PERMISSIONS) result.add(permission);
  }
  return [...result];
}

export function addExplicitPermissions(permissions, explicit = []) {
  const result = new Set(permissions);
  for (const permission of explicit) {
    if (isKnownPermission(permission)) result.add(permission);
  }
  return [...result];
}
