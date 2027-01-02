import { lazy, Suspense, useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ModuleNavigation } from "@/components/layout/ModuleNavigation.jsx";
import { useWorkspaceStore } from "@/stores/workspaceStore.js";
import { BookOpen, Building2, Bus, CalendarCheck2, ClipboardCheck, GraduationCap, LayoutDashboard, Landmark, Megaphone, Package, Settings, Sparkles, Stethoscope, UsersRound } from "lucide-react";
import { fetchSchoolSettings } from "@/api/admin.api.js";
import { loadSchoolSetup } from "@/api/setup.api.js";
import { AppShell } from "@/components/layout/AppShell.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { DataState, Panel } from "@/components/ui/workspace.jsx";
import { Management } from "@/features/students/Management.jsx";
import { StudentOverview } from "@/features/students/StudentOverview.jsx";
import { StudentsPage,LibraryPage } from "@/features/students/StudentServices.jsx";
import { FeesPage } from "@/features/fees/FeesPage.jsx";
import { AdmissionPortalPage } from "@/features/admissions/AdmissionPortalPage.jsx";
import { AdmissionsPage } from "@/features/admissions/AdmissionsPage.jsx";
import { AdminAttendancePage } from "@/features/attendance/AdminAttendancePage.jsx";
import { AttendanceReportsPage } from "@/features/attendance/AttendanceReportsPage.jsx";
import { AttendancePage } from "@/features/attendance/AttendancePage.jsx";
import { AttendancePortalPage } from "@/features/attendance/AttendancePortalPage.jsx";
import { AttendanceAccountLinksPage } from "@/features/attendance/AttendanceAccountLinksPage.jsx";
import { LeaveRequestsPage } from "@/features/leaves/LeaveRequestsPage.jsx";
import { TeacherLeavePage } from "@/features/leaves/TeacherLeavePage.jsx";
import { TeacherAttendancePage } from "@/features/attendance/TeacherAttendancePage.jsx";
import { AcademicPublicationsPage } from "@/features/academics/AcademicPublicationsPage.jsx";
import { ResultsPage } from "@/features/assessment/ResultsPage.jsx";
const ExamsPage = lazy(() => import("@/features/assessment/ExamsPage.jsx"));
import { TimetablePage } from "@/features/timetable/TimetablePage.jsx";
import { TeacherSubstitutionsPage } from "@/features/timetable/TeacherSubstitutionsPage.jsx";
import { MyClassStudentsPage } from "@/features/class-teacher/MyClassStudentsPage.jsx";
import { ParentCommunicationPage } from "@/features/class-teacher/ParentCommunicationPage.jsx";
import { ParentPortalPage } from "@/features/parent/ParentPortalPage.jsx";
import { SalarySlipsPage } from "@/features/payroll/SalarySlipsPage.jsx";
import { PayrollBatchPage } from "@/features/payroll/PayrollBatchPage.jsx";
import { HrLifecyclePage } from "@/features/hr/HrLifecyclePage.jsx";
import { ExpensesPage } from "@/features/finance/ExpensesPage.jsx";
import { ScholarshipsPage } from "@/features/finance/ScholarshipsPage.jsx";
import { AccountingPage } from "@/features/finance/AccountingPage.jsx";
import { InventoryPage } from "@/features/inventory/InventoryPage.jsx";
import { TransportPage } from "@/features/transport/TransportPage.jsx";
import { FrontOfficePage } from "@/features/front-office/FrontOfficePage.jsx";
import { InfirmaryPage } from "@/features/infirmary/InfirmaryPage.jsx";
import { DocumentDesignerPage } from "@/features/documents/DocumentDesignerPage.jsx";
import { AIIntelligencePage } from "@/features/ai/AIIntelligencePage.jsx";
import { TeacherClassesPage } from "@/features/school-setup/TeacherClassesPage.jsx";
import { TeacherDashboard } from "./TeacherDashboard.jsx";
import { AdminOverview } from "./AdminOverview.jsx";
import { PrincipalOverview } from "./PrincipalOverview.jsx";
import { PrincipalTeachingOversightPage } from "./PrincipalTeachingOversightPage.jsx";
import { SchoolSettings } from "./SchoolSettings.jsx";
import { AdminExportsPanel } from "./AdminExportsPanel.jsx";
import { AdminCommunicationsPanel } from "./AdminCommunicationsPanel.jsx";
import { AdminSecurityPanel } from "./AdminSecurityPanel.jsx";
import { AdminAuthorizationPolicyPanel } from "./AdminAuthorizationPolicyPanel.jsx";
import { AdminCustomRolesPanel } from "./AdminCustomRolesPanel.jsx";
import { AnnouncementsPage } from "@/features/operations/AnnouncementsPage.jsx";
import { SchoolCalendarPage } from "@/features/operations/SchoolCalendarPage.jsx";
import { SubstitutionsPage } from "@/features/operations/SubstitutionsPage.jsx";
import { ConductPtmPage } from "@/features/operations/ConductPtmPage.jsx";
import { StaffDirectory } from "./StaffDirectory.jsx";

const SchoolSetupPage = lazy(async () => ({ default: (await import("@/features/school-setup/SchoolSetupPage.jsx")).SchoolSetupPage }));

const pages = {
  "student-overview": { label: "Overview", group: "student-overview", roles: ["student"] },
  overview: { label: "School overview", breadcrumb: "Overview", group: "overview", roles: ["admin"] },
  "principal-overview": { label: "Overview", breadcrumb: "Overview", group: "overview", roles: ["principal"] },
  operations: { label: "School operations", breadcrumb: "Operations", group: "overview", roles: ["admin"] },
  staff: { label: "Staff directory", group: "people", roles: ["admin", "principal", "hr"] },
  "hr-lifecycle": { label: "HR lifecycle & shifts", group: "people", roles: ["admin", "principal", "hr"] },
  "admin-admissions": { label: "Admissions", group: "people", roles: ["principal", "admissions", "registrar"] },
  admissions: { label: "Admission portal", group: "people", roles: ["admissions"] },
  management:{label:"Academic operations",group:"management",roles:["admin","principal","academic_coordinator"]},
  students: { label:"Student directory", group:"students", roles:["admin","principal","teacher","accounts","admissions","registrar","librarian"] },
  library: { label:"Library", group:"library", roles:["librarian"] },
  setup: { label: "School setup", group: "academics", roles: ["admin", "principal", "academic_coordinator"] },
  subjects: { label: "Subjects", group: "academics", roles: ["principal", "academic_coordinator"] },
  "admin-attendance": { label: "Attendance management", group: "academics", roles: ["admin", "principal"] },
  "attendance-reports": { label: "Attendance reports", group: "academics", roles: ["admin", "principal"] },
  leaves: { label: "Leave requests", group: "academics", roles: ["teacher", "class_teacher", "subject_teacher", "principal", "hr"] },
  "student-leaves": { label: "Student leave requests", group: "academics", roles: ["teacher", "class_teacher", "subject_teacher"] },
  "my-attendance": { label: "My attendance", group: "academics", roles: ["teacher", "class_teacher", "subject_teacher"] },
  "teacher-attendance": { label: "Teacher attendance", group: "academics", roles: ["principal", "admin"] },
  "attendance-links": { label: "Parent access", group: "people", roles: ["principal"] },
  teaching: { label: "My classes", group: "academics", roles: ["teacher", "class_teacher", "subject_teacher"] },
  "teacher-dashboard": { label: "Teacher dashboard", group: "academics", roles: ["teacher", "class_teacher", "subject_teacher"] },
  attendance: { label: "Attendance", group: "academics", roles: ["teacher", "class_teacher", "subject_teacher"] },
  "academic-content": { label: "Assignments", group: "academics", roles: ["teacher", "class_teacher", "subject_teacher", "student"] },
  "academic-notices": { label: "Academic notices", group: "academics", roles: ["teacher", "class_teacher", "subject_teacher", "student"] },
  exams: { label: "Exams", group: "academics", roles: ["principal", "admin", "teacher", "class_teacher", "subject_teacher", "examination_controller", "accounts", "registrar", "admissions", "librarian", "student"] },
  results: { label: "Results & marks", group: "academics", roles: ["principal", "teacher", "class_teacher", "subject_teacher", "student"] },
  timetable: { label: "My timetable", group: "academics", roles: ["teacher", "class_teacher", "subject_teacher", "student"] },
  "teacher-substitutions": { label: "My Substitution Schedule", group: "academics", roles: ["teacher", "class_teacher", "subject_teacher"] },
  "class-students": { label: "My Class Students", group: "academics", roles: ["teacher", "class_teacher", "subject_teacher"] },
  "parent-communication": { label: "Parent Communication", group: "academics", roles: ["teacher", "class_teacher", "subject_teacher"] },
  "parent-portal": { label: "Messages & PTM", group: "academics", roles: ["parent"] },
  "my-salary-slips": { label: "My Salary Slips", group: "finance", roles: ["teacher", "class_teacher", "subject_teacher"] },
  "salary-slips": { label: "Salary Slips", group: "finance", roles: ["principal", "admin", "hr"] },
  "payroll-runs": { label: "Payroll batch runs", group: "finance", roles: ["principal", "admin", "hr", "accounts"] },
  "admin-timetable": { label: "Timetable & lessons", group: "academics", roles: ["principal", "academic_coordinator"] },
  substitutions: { label: "Substitutions", group: "academics", roles: ["principal", "academic_coordinator"] },
  "teaching-oversight": { label: "Teaching oversight", group: "academics", roles: ["principal"] },
  calendar: { label: "School calendar", group: "academics", roles: ["principal", "admin", "teacher", "class_teacher", "subject_teacher", "accounts", "registrar", "admissions", "librarian", "parent", "student"] },
  announcements: { label: "Announcements", group: "academics", roles: ["principal", "admin", "teacher", "class_teacher", "subject_teacher", "parent", "student"] },
  conduct: { label: "Discipline & PTM", group: "academics", roles: ["principal", "teacher", "class_teacher", "subject_teacher"] },
  "portal-attendance": { label: "Attendance", group: "academics", roles: ["parent", "student"] },
  finance: { label: "Finance overview", breadcrumb: "Overview", group: "finance", roles: ["accounts", "principal", "admin"] },
  "finance/collect": { label: "Collect fees & receipts", breadcrumb: "Collect fees", group: "finance", roles: ["accounts"] },
  "finance/structures": { label: "Fee structures & heads", breadcrumb: "Fee structures", group: "finance", roles: ["accounts", "principal", "admin"] },
  "finance/students": { label: "Student fee ledgers", breadcrumb: "Student ledgers", group: "finance", roles: ["accounts", "principal", "admin"] },
  "finance/dues": { label: "Outstanding dues", breadcrumb: "Outstanding dues", group: "finance", roles: ["accounts", "principal", "admin"] },
  "finance/verification": { label: "Online payment verification", breadcrumb: "Payment verification", group: "finance", roles: ["accounts", "principal", "admin"] },
  "finance/settings": { label: "Fee settings & concessions", breadcrumb: "Fee settings", group: "finance", roles: ["principal", "admin"] },
  "finance/reports": { label: "Collection reports", breadcrumb: "Reports", group: "finance", roles: ["accounts", "principal", "admin"] },
  "finance/controls": { label: "Requests & audit", breadcrumb: "Requests & audit", group: "finance", roles: ["accounts", "principal", "admin"] },
  "finance/expenses": { label: "Expenses & ledger", breadcrumb: "Expenses", group: "finance", roles: ["accounts", "principal", "admin"] },
  "finance/scholarships": { label: "Scholarships & aid", breadcrumb: "Scholarships", group: "finance", roles: ["accounts", "principal", "admin", "admissions", "registrar"] },
  "finance/accounting": { label: "Accounting & reconciliation", breadcrumb: "Accounting", group: "finance", roles: ["accounts", "principal", "admin"] },
  rooms: { label: "Labs & rooms", group: "campus", roles: ["admin"] },
  "document-designer": { label: "Document & ID Designer", breadcrumb: "Documents & IDs", group: "academics", roles: ["admin", "principal", "academic_coordinator", "examination_controller", "registrar", "admissions"] },
  inventory: { label: "Inventory & Assets", group: "inventory", roles: ["admin", "principal", "accounts", "teacher", "class_teacher", "subject_teacher", "librarian"] },
  transport: { label: "Transport", group: "transport", roles: ["admin", "principal", "transport_manager"] },
  "front-office": { label: "Front Office", group: "front-office", roles: ["principal", "admin"] },
  infirmary: { label: "Infirmary", group: "infirmary", roles: ["principal", "admin"] },
  ai: { label: "AI Intelligence", group: "ai", roles: ["admin", "principal", "teacher", "class_teacher", "subject_teacher", "accounts", "student", "parent"] },
  settings: { label: "School profile", breadcrumb: "School profile", group: "admin", roles: ["admin"] },
  users: { label: "Users & access", breadcrumb: "Users & access", group: "admin", roles: ["admin"] },
  audit: { label: "Audit history", breadcrumb: "Audit history", group: "admin", roles: ["admin"] },
  exports: { label: "Data exports & backup", breadcrumb: "Data exports", group: "admin", roles: ["admin"] },
  communications: { label: "Communication settings", breadcrumb: "Communications", group: "admin", roles: ["admin"] },
  security: { label: "Security & sessions", breadcrumb: "Security & sessions", group: "admin", roles: ["admin"] },
  "authorization-policy": { label: "Authorization policy", breadcrumb: "Authorization policy", group: "admin", roles: ["admin"] },
  "custom-roles": { label: "Custom roles", breadcrumb: "Custom roles", group: "admin", roles: ["admin"] },
};

const sections = [
  { id: "student-overview", label: "Overview", icon: LayoutDashboard },
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "people", label: "People", icon: UsersRound },
  {id:"management",label:"Operations",icon:LayoutDashboard},
  { id: "students", label:"Students", icon:UsersRound },
  { id: "library", label:"Library", icon:BookOpen },
  { id: "academics", label: "Academics", icon: BookOpen },
  { id: "finance", label: "Finance", icon: Landmark },
  { id: "campus", label: "Campus", icon: GraduationCap },
  { id: "inventory", label: "Inventory & Assets", icon: Package },
  { id: "transport", label: "Transport", icon: Bus },
  { id: "front-office", label: "Front Office", icon: Building2 },
  { id: "infirmary", label: "Infirmary", icon: Stethoscope },
  { id: "ai", label: "AI Intelligence", icon: Sparkles },
  { id: "admin", label: "Admin", icon: Settings },
];

  const pagePermissions = {
  "student-overview": ["portal.student"], overview: ["school.admin.manage"], "principal-overview": ["principal.overview"],
  operations: ["school.admin.manage"], staff: ["staff.manage"], "hr-lifecycle": ["staff.manage", "school.admin.manage", "principal.overview"], "admin-admissions": ["admissions.manage"], admissions: ["admissions.manage"],
  management: ["school.structure.manage"], students: ["students.view", "students.manage"], library: ["library.manage"], setup: ["school.structure.manage"],
  subjects: ["school.structure.manage"], "admin-attendance": ["attendance.manage", "attendance.correct"], "attendance-reports": ["attendance.manage", "attendance.correct"],
  "leaves": ["leave.review", "leave.request_own"], "student-leaves": ["leave.review"], "my-attendance": ["attendance.self", "teaching.manage"],
  "teacher-attendance": ["attendance.staff.mark", "attendance.review"], "attendance-links": ["students.manage"], teaching: ["teaching.manage"],
  "teacher-dashboard": ["teaching.manage"], attendance: ["attendance.manage", "teaching.manage"], "academic-content": ["teaching.manage", "portal.student"],
  "academic-notices": ["teaching.manage", "portal.student"], exams: ["exams.manage", "portal.student"], results: ["results.manage", "portal.student"],
  timetable: ["timetable.manage", "teaching.manage", "portal.student"], "teacher-substitutions": ["teaching.manage"], "class-students": ["teaching.manage"],
  "parent-communication": ["teaching.manage"], "parent-portal": ["portal.parent"], "my-salary-slips": ["payroll.view_own"],
  "salary-slips": ["payroll.view", "payroll.manage", "payroll.prepare", "payroll.approve", "payroll.disburse"], "payroll-runs": ["payroll.manage", "payroll.prepare", "payroll.approve", "payroll.disburse", "school.admin.manage", "principal.overview"], "admin-timetable": ["timetable.manage", "school.structure.manage"], substitutions: ["timetable.manage", "school.structure.manage"],
  "teaching-oversight": ["principal.overview"],
  calendar: ["school.calendar.manage", "school.operations.manage", "students.view", "teaching.manage", "portal.student", "portal.parent"], announcements: ["school.announcements.manage", "school.operations.manage", "principal.overview", "school.admin.manage", "teaching.manage", "portal.student", "portal.parent"], conduct: ["teaching.manage", "discipline.manage", "principal.overview"],
  "portal-attendance": ["portal.student", "portal.parent"], finance: ["fees.view", "fees.manage", "fees.collect", "finance.post"], "finance/collect": ["fees.collect", "fees.manage"],
  "finance/structures": ["fees.configure", "fees.manage"], "finance/students": ["fees.view", "fees.manage", "fees.collect"], "finance/dues": ["fees.view", "fees.manage", "fees.collect"],
  "finance/verification": ["fees.clear", "fees.manage"], "finance/settings": ["fees.configure", "school.admin.manage", "principal.overview"], "finance/reports": ["fees.view", "fees.manage", "reports.view"],
  "finance/controls": ["fees.manage", "finance.approve"], "finance/expenses": ["finance.expenses.manage", "finance.post", "fees.manage"],
  "finance/scholarships": ["fees.view", "fees.manage", "finance.post", "principal.overview", "school.admin.manage", "admissions.manage", "students.manage"],
  "finance/accounting": ["fees.view", "fees.manage", "finance.post", "principal.overview", "school.admin.manage"], rooms: ["school.admin.manage"], inventory: ["inventory.manage"],
  settings: ["school.admin.manage"], users: ["school.admin.manage"], audit: ["audit.view"], exports: ["reports.export"],
  communications: ["school.admin.manage"], security: ["school.admin.manage"], "authorization-policy": ["school.admin.manage"], "custom-roles": ["school.admin.manage", "roles.manage"],
  transport: ["transport.manage", "transport.routes.manage", "transport.vehicles.manage", "transport.assignments.manage", "transport.attendance.manage", "transport.incidents.manage", "transport.reports.view"],
  "front-office": ["front_office.view", "front_office.visitors.manage", "front_office.gate_passes.manage", "front_office.complaints.manage"],
  infirmary: ["infirmary.view", "infirmary.profiles.manage", "infirmary.visits.manage"],
  "document-designer": ["school.admin.manage", "principal.overview", "school.structure.manage", "manage_exams", "manage_results", "students.manage", "admissions.manage"],
  ai: ["ai.use"],
};

function useSetupData(token, enabled, teacherView) {
  const queryClient = useQueryClient();
  const queryKey = ["school-setup", token, Boolean(teacherView)];
  const { data, error, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) => loadSchoolSetup(token, teacherView, signal),
    enabled: Boolean(enabled && token),
  });

  return {
    data: data ?? null,
    setData: (updater) => queryClient.setQueryData(queryKey, updater),
    error: error?.message ?? "",
    retry: () => { refetch(); },
  };
}

const ADMIN_SIDEBAR_PAGES = new Set([
  "overview",
  "rooms",
  "document-designer",
  "settings",
  "users",
  "audit",
  "exports",
  "communications",
  "security",
  "authorization-policy",
  "custom-roles",
]);

function getSearchEntries(allowed, adminData, teacherData, { includeAdminRecords = true } = {}) {
  const entries = allowed.map(([page, config]) => ({
    id: page, title: config.label, context: sections.find(({ id }) => id === config.group)?.label, destination: { page },
  }));
  if (adminData && includeAdminRecords) {
    entries.push(...[
      { id: "sessions", title: "Academic sessions", tab: "sessions" },
      { id: "assignments", title: "Teacher assignments", tab: "assignments" },
    ].map(({ id, title, tab }) => ({ id, title, context: "School setup", destination: { page: "setup", tab } })));
    const classNames = new Map(adminData.classes.map((record) => [record.id, record.name]));
    const sessionNames = new Map(adminData.sessions.map((record) => [record.id, record.name]));
    entries.push(
      ...adminData.classes.map((record) => ({
        id: "class-" + record.id, title: record.name, context: "Classes & sections", record: true,
        destination: { page: "setup", tab: "classes", classId: record.id },
      })),
      ...adminData.sections.map((record) => ({
        id: "section-" + record.id, title: classNames.get(record.classId) + " · " + record.name,
        context: sessionNames.get(record.sessionId), record: true,
        destination: { page: "setup", tab: "classes", classId: record.classId, sessionId: record.sessionId },
      })),
      ...adminData.staff.map((record) => ({
        id: "staff-" + record.id, title: record.name, context: "Staff directory",
        keywords: record.employeeCode + " " + record.email, record: true, destination: { page: "staff", staffId: record.id },
      })),
    );
  } else if (teacherData) {
    const assigned = new Map(teacherData.assignments.map((record) => [record.sectionId, record]));
    entries.push(...Array.from(assigned.values(), (record) => ({
      id: "assigned-" + record.sectionId, title: record.className + " · " + record.sectionName,
      context: "My classes", record: true, destination: { page: "teaching", sessionId: record.academicSessionId },
    })));
  }
  return entries;
}

export function WorkspacePage({ user, token, initialSchool, onSignOut }) {
  const permissions = new Set(Array.isArray(user.permissions) ? user.permissions : []);
  const roleSet = new Set(Array.isArray(user.roles) ? user.roles : []);
  const hasPermission = (...required) => required.some((permission) => permissions.has(permission));
  const hasRole = (...required) => required.some((role) => roleSet.has(role));
  const isAdmin = hasPermission("school.admin.manage");
  const isPrincipal = hasPermission("principal.overview");
  const isManager = isAdmin || isPrincipal;
  const isTeacher = hasRole("teacher", "class_teacher", "subject_teacher") || (!isManager && hasPermission("teaching.manage"));
  const isHr = hasRole("hr") || (!isManager && !isTeacher && hasPermission("staff.manage", "identity.account.manage"));
  const isExamController = hasRole("examination_controller") || (!isManager && !isTeacher && hasPermission("exams.manage", "results.publish"));
  const isAcademicCoordinator = hasRole("academic_coordinator") || (!isManager && !isTeacher && hasPermission("school.structure.manage"));
  const isStudent = !isManager && !isTeacher && hasPermission("portal.student");
  const isParent = !isManager && !isTeacher && hasPermission("portal.parent");
  const isAccounts = hasRole("accounts") || (!isManager && !isTeacher && !isHr && hasPermission("fees.manage", "fees.collect", "fees.view", "finance.post"));
  const isTransportManager = hasRole("transport_manager") || hasPermission("transport.manage");
  const isTransportStaff = isTransportManager || hasPermission(
    "transport.routes.manage",
    "transport.vehicles.manage",
    "transport.assignments.manage",
    "transport.attendance.manage",
    "transport.incidents.manage",
    "transport.reports.view",
    "transport.driver.portal",
    "transport.conductor.portal",
  ) || hasRole("driver", "conductor");
  const teacher = useSetupData(token, isTeacher, true);
  const schoolToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Calcutta" }).format(new Date());
  const hasClassTeacherAssignment = (teacher.data?.assignments ?? []).some((assignment) =>
    assignment.isActive && !assignment.subjectId && (!assignment.startsOn || assignment.startsOn <= schoolToday)
      && (!assignment.endsOn || assignment.endsOn >= schoolToday));
  const teacherOnlyPages = new Set([
    "teacher-dashboard",
    "teaching",
    "my-attendance",
    "attendance",
    "teacher-substitutions",
    "class-students",
    "my-salary-slips",
    "student-leaves",
  ]);
  const managerOnlyPages = new Set([
    "admin-attendance",
    "attendance-reports",
    "teacher-attendance",
    "attendance-links",
    "teaching-oversight",
  ]);
  const portalOnlyPages = new Set([
    "student-overview",
    "parent-portal",
    "portal-attendance",
  ]);
  const allowed = Object.entries(pages).filter(([id, page]) => {
    if (isAdmin && !ADMIN_SIDEBAR_PAGES.has(id)) return false;
    if (id === "parent-communication") {
      if (teacher.data) return hasClassTeacherAssignment;
      return !teacher.error && isTeacher;
    }
    if (portalOnlyPages.has(id)) {
      if (id === "parent-portal") return isParent;
      if (id === "student-overview") return isStudent;
      return isStudent || isParent;
    }
    if (id === "student-leaves") return !isPrincipal && !isHr && hasPermission("teaching.manage", "leave.review");
    if (teacherOnlyPages.has(id)) {
      if (id === "my-salary-slips") return !isStudent && !isParent && hasPermission("payroll.view_own");
      if (id === "my-attendance") return !isStudent && !isParent && !isPrincipal && !isAdmin && hasPermission("attendance.self");
      return hasPermission("teaching.manage");
    }
    if (managerOnlyPages.has(id)) {
      if (id === "attendance-links" || id === "teaching-oversight") return isPrincipal;
      if (id === "teacher-attendance") return isManager || hasPermission("attendance.staff.mark", "attendance.review");
      return isManager || (!isTeacher && hasPermission(...(pagePermissions[id] ?? [])));
    }
    if (id === "admin-timetable" || id === "substitutions") {
      return isPrincipal || isAcademicCoordinator;
    }
    if (id === "timetable") {
      if (isPrincipal || isAcademicCoordinator) return false;
      return hasPermission("teaching.manage", "timetable.manage", "portal.student");
    }
    if (id === "finance/collect") {
      return isAccounts || (!isManager && hasPermission("fees.collect"));
    }
    if (id === "finance/settings") {
      return isManager || (!isAccounts && hasPermission("fees.configure"));
    }
    if (id === "inventory") {
      return hasPermission("inventory.manage") || hasRole("admin", "principal", "accounts", "teacher", "class_teacher", "subject_teacher", "librarian");
    }
    if (id === "transport") {
      return isManager || isTransportStaff;
    }
    if (id === "calendar") {
      return isManager || hasPermission(...pagePermissions.calendar) || hasRole("accounts", "registrar", "admissions", "librarian");
    }
    if (id === "students") {
      return hasPermission("students.view", "students.manage") || isTeacher || hasRole("accounts", "admissions", "registrar", "librarian");
    }
    const required = pagePermissions[id];
    if (required) return hasPermission(...required);
    return page.roles.some((role) => roleSet.has(role));
  });
  const defaultPage = isAdmin ? "overview" : isPrincipal ? "principal-overview" : isExamController ? "exams" : isAcademicCoordinator ? "management" : isTeacher ? "teacher-dashboard" : isAccounts ? "finance" : isHr ? "staff" : isTransportStaff ? "transport" : isStudent ? "student-overview" : isParent ? "parent-portal" : allowed[0]?.[0];
  const routerLocation = useLocation();
  const routerNavigate = useNavigate();
  const [searchParams] = useSearchParams();
  const cleanPath = routerLocation.pathname.replace(/^\/+|\/+$/g, "");
  const firstSegment = cleanPath.split("/")[0];
  const pathPage = allowed.some(([id]) => id === cleanPath) ? cleanPath : firstSegment;
  const isAllowedPath = Boolean(pathPage && allowed.some(([id]) => id === pathPage));
  const page = isAllowedPath ? pathPage : defaultPage;
  const [visitState, setVisitState] = useState({ visit: 0, extra: {} });
  const location = {
    page,
    visit: visitState.visit,
    tab: searchParams.get("tab") ?? visitState.extra.tab,
    classId: searchParams.get("classId") ?? visitState.extra.classId,
    create: searchParams.get("create") === "1" || Boolean(visitState.extra.create),
    student: visitState.extra.student,
  };
  const [school, setSchool] = useState(initialSchool ?? null);
  const [schoolError, setSchoolError] = useState("");
  const [schoolRetry, setSchoolRetry] = useState(0);
  const {
    requestedSession,
    staffFilters,
    staffId,
    attendanceSectionId,
    teacherTimetableSectionId,
    setupBusy,
    setRequestedSession,
    setStaffFilters,
    setStaffId,
    setAttendanceSectionId,
    setTeacherTimetableSectionId,
    setSetupBusy,
  } = useWorkspaceStore();

  useEffect(() => {
    if (!defaultPage) return;
    if (!isAllowedPath) {
      routerNavigate(`/${defaultPage}`, { replace: true });
    }
  }, [defaultPage, isAllowedPath, routerNavigate]);
  const admin = useSetupData(token, isManager || isHr || isExamController || isAcademicCoordinator, false);
  const sessionData = page === "teacher-dashboard" || page === "teaching" || page === "attendance" || page === "academic-content" || page === "academic-notices" || page === "parent-communication" || (page === "timetable" && isTeacher && !isPrincipal) || (["results", "exams"].includes(page) && isTeacher && !isPrincipal) ? teacher.data : admin.data;
  const sessions = sessionData?.sessions ?? [];
  const session = sessions.find(({ id }) => id === requestedSession) ?? sessions.find(({ isCurrent }) => isCurrent) ?? sessions[0];

  useEffect(() => {
    if (!isAdmin || initialSchool) return;
    const controller = new AbortController();
    fetchSchoolSettings(token, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setSchool(result.school); })
      .catch((error) => { if (!controller.signal.aborted) setSchoolError(error.message); });
    return () => controller.abort();
  }, [initialSchool, isAdmin, schoolRetry, token]);

  const navGroups = [
    { id: "grp-overview", label: "Overview", icon: LayoutDashboard, pageIds: ["overview", "principal-overview", "student-overview", "teacher-dashboard"] },
    { id: "grp-people", label: "Staff & HR", icon: UsersRound, pageIds: ["staff", "hr-lifecycle", "admin-admissions", "admissions", "attendance-links"] },
    { id: "grp-students", label: "Students", icon: GraduationCap, pageIds: ["students", "class-students"] },
    { id: "grp-attendance", label: "Attendance", icon: CalendarCheck2, pageIds: ["admin-attendance", "attendance-reports", "teacher-attendance", "my-attendance", "attendance", "leaves", "student-leaves", "portal-attendance"] },
    { id: "grp-academics", label: "Academics", icon: BookOpen, pageIds: ["management", "setup", "subjects", "teaching", "academic-content", "academic-notices", "teaching-oversight", "admin-timetable", "timetable", "substitutions", "teacher-substitutions", "document-designer"] },
    { id: "grp-exams", label: "Exams & Results", icon: ClipboardCheck, pageIds: ["exams", "results"] },
    { id: "grp-comms", label: "Communication", icon: Megaphone, pageIds: ["calendar", "announcements", "conduct", "parent-communication", "parent-portal"] },
    { id: "grp-finance", label: "Finance & Fees", icon: Landmark, pageIds: ["finance", "finance/collect", "finance/structures", "finance/students", "finance/dues", "finance/verification", "finance/settings", "finance/reports", "finance/controls", "finance/expenses", "finance/scholarships", "finance/accounting", "salary-slips", "my-salary-slips", "payroll-runs"] },
    { id: "grp-campus", label: "Operations", icon: Building2, pageIds: ["library", "inventory", "transport", "front-office", "infirmary", "rooms"] },
    { id: "grp-ai", label: "AI Intelligence", icon: Sparkles, pageIds: ["ai"] },
    { id: "grp-admin", label: "Administration", icon: Settings, pageIds: ["settings", "users", "audit", "exports", "communications", "security", "authorization-policy", "custom-roles"] },
  ];

  const allowedMap = new Map(allowed);
  const groupedSidebarItems = navGroups.flatMap((grp) => {
    const matched = grp.pageIds
      .filter((id) => allowedMap.has(id))
      .map((id) => ({
        id,
        label: pages[id]?.breadcrumb && grp.id === "grp-finance" ? pages[id].breadcrumb : (pages[id]?.label ?? id),
        icon: grp.icon,
        destination: { page: id },
      }));
    if (!matched.length) return [];
    if (matched.length === 1) return matched;
    return [{
      id: grp.id,
      label: grp.label,
      icon: grp.icon,
      children: matched,
    }];
  });

  const adminSidebarItems = [
    { id: "overview", label: "Overview", icon: LayoutDashboard, destination: { page: "overview" } },
    { id: "rooms", label: "Labs & rooms", icon: GraduationCap, destination: { page: "rooms" } },
    { id: "document-designer", label: "Documents & IDs", icon: BookOpen, destination: { page: "document-designer" } },
    {
      id: "grp-admin-settings",
      label: "Administration",
      icon: Settings,
      children: [
        ["settings", "School profile"],
        ["users", "Users & access"],
        ["audit", "Audit history"],
        ["exports", "Data exports"],
        ["communications", "Communications"],
        ["security", "Security & sessions"],
        ["authorization-policy", "Authorization policy"],
        ["custom-roles", "Custom roles"],
      ]
        .filter(([id]) => allowedMap.has(id))
        .map(([id, label]) => ({ id, label, icon: Settings, destination: { page: id } })),
    },
  ].filter((item) => (item.children ? item.children.length > 0 : allowedMap.has(item.id)));
  const sidebarItems = isAdmin ? adminSidebarItems : groupedSidebarItems;

  function navigate(destination) {
    if (!allowed.some(([id]) => id === destination.page)) return;
    if (destination.sessionId) setRequestedSession(destination.sessionId);
    if (destination.staffId) setStaffId(destination.staffId);
    if (destination.sectionId) setAttendanceSectionId(destination.sectionId);
    const params = new URLSearchParams();
    if (destination.tab) params.set("tab", destination.tab);
    if (destination.classId) params.set("classId", destination.classId);
    if (destination.create) params.set("create", "1");
    const search = params.toString();
    const targetPath = `/${destination.page}${search ? `?${search}` : ""}`;
    setVisitState((current) => ({ visit: current.visit + 1, extra: destination }));
    if (`${routerLocation.pathname}${routerLocation.search}` !== targetPath) {
      routerNavigate(targetPath);
    }
  }

  const quickActions = isAdmin ? [
    { id: "users", label: "Manage user roles", destination: { page: "users" } },
    { id: "custom-roles", label: "Custom roles", destination: { page: "custom-roles" } },
    { id: "settings", label: "School profile", destination: { page: "settings" } },
    { id: "audit", label: "Audit history", destination: { page: "audit" } },
  ].filter(({ destination }) => allowed.some(([id]) => id === destination.page)) : isPrincipal ? [
    { id: "admissions", label: "Admissions queue", destination: { page: "admin-admissions" } },
    { id: "subjects", label: "Subjects", destination: { page: "subjects" } },
    { id: "attendance", label: "Attendance management", destination: { page: "admin-attendance" } },
    { id: "parent-access", label: "Parent access", destination: { page: "attendance-links" } },
    { id: "exams", label: "Exams", destination: { page: "exams" } },
    { id: "results", label: "Results & marks", destination: { page: "results" } },
    { id: "timetable", label: "Timetable & lessons", destination: { page: "admin-timetable" } },
    { id: "teaching-oversight", label: "Teaching oversight", destination: { page: "teaching-oversight" } },
  ] : isAccounts ? [
    { id: "collect-fee", label: "Collect fees", destination: { page: "finance/collect" } },
    { id: "outstanding-dues", label: "Outstanding dues", destination: { page: "finance/dues" } },
    { id: "fee-reports", label: "Collection reports", destination: { page: "finance/reports" } },
  ] : [];
  const schoolName = !school?.name || school.name === "School ERP Demo" ? "School ERP" : school.name;
  const adminLoading = <Panel>{admin.error ? <DataState kind="error" onRetry={admin.retry}>{admin.error}</DataState> : <DataState kind="loading">Loading school records…</DataState>}</Panel>;
  let content;

  if (page === "student-overview") {
    content = <StudentOverview token={token} user={user} onNavigate={navigate} />;
  } else if (page === "principal-overview") {
    content = <PrincipalOverview token={token} schoolName={schoolName} user={user} onNavigate={navigate} />;
  } else if (page === "teaching-oversight") {
    content = <PrincipalTeachingOversightPage token={token} />;
  } else if (page === "overview" || page === "operations") {
    const canNavigate = (targetPage) => allowed.some(([id]) => id === targetPage);
    content = admin.data ? <AdminOverview token={token} data={admin.data} schoolName={schoolName} session={session} operations={page === "operations"} onNavigate={navigate} canNavigate={canNavigate} /> : adminLoading;
  } else if (page === "setup" || page === "rooms" || page === "subjects") {
    content = admin.data ? (
      <Suspense fallback={<Panel><DataState kind="loading">Loading school setup…</DataState></Panel>}>
        <SchoolSetupPage key={location.visit} token={token} schoolName={schoolName} data={admin.data} setData={admin.setData}
          sessionId={session?.id ?? ""} setSessionId={setRequestedSession} busy={setupBusy} setBusy={setSetupBusy}
          initialTab={page === "rooms" ? "rooms" : page === "subjects" ? "subjects" : location.tab} initialClassId={location.classId} create={location.create} campus={page === "rooms"} subjectsOnly={page === "subjects"} />
      </Suspense>
    ) : adminLoading;
  } else if (page === "staff") {
    content = admin.data ? <StaffDirectory key={location.visit} token={token} staff={admin.data.staff} assignments={admin.data.assignments}
      unlinkedCount={admin.data.accounts.length} canLinkStaff={isAdmin && admin.data.accounts.length > 0}
      canCreateStaff={isAdmin || isHr} showAdmissionsTab={isPrincipal || hasPermission("admissions.manage") || hasPermission("students.manage")}
      filters={staffFilters} onFilter={setStaffFilters} selectedId={staffId} onSelect={setStaffId} onNavigate={navigate}
      openCreate={Boolean((isAdmin || isHr) && location.create)}
      onStaffCreated={(created) => {
        if (created?.staff_id) setStaffId(String(created.staff_id));
        admin.retry();
      }}
      onStaffUpdated={admin.retry} /> : adminLoading;
  } else if (page === "management") {
    content=<Management key={session?.id} token={token} user={user} data={admin.data} session={session} refresh={admin.retry}/>;
  } else if (page === "students") {
    content=<StudentsPage token={token} permissions={user.permissions ?? []} limits={user.limits ?? []} initialStudent={location.student} onChanged={isManager?admin.retry:undefined}/>;
  } else if (page === "library") {
    content=<LibraryPage token={token} isAdmin={isAdmin} limits={user.limits ?? []}/>;
  } else if (page === "teacher-dashboard") {
    content = teacher.data ? <TeacherDashboard token={token} user={user} assignments={teacher.data.assignments} session={session} onNavigate={navigate} /> : (
      <Panel>{teacher.error ? <DataState kind="error" onRetry={teacher.retry}>{teacher.error}</DataState> : <DataState kind="loading">Loading teacher dashboard…</DataState>}</Panel>
    );
  } else if (page === "teaching") {
    content = teacher.data ? <TeacherClassesPage token={token} {...teacher.data} session={session} onOpenAttendance={(sectionId) => navigate({ page: "attendance", sectionId })} onOpenTimetable={(sectionId) => { setTeacherTimetableSectionId(sectionId); navigate({ page: "timetable" }); }} /> : (
      <Panel>{teacher.error ? <DataState kind="error" onRetry={teacher.retry}>{teacher.error}</DataState> : <DataState kind="loading">Loading assigned classes…</DataState>}</Panel>
    );
  } else if (page === "my-attendance") {
    content = <TeacherAttendancePage token={token} role="teacher" permissions={user.permissions ?? []} />;
  } else if (page === "teacher-attendance") {
    content = <TeacherAttendancePage token={token} permissions={user.permissions ?? []} />;
  } else if (page === "attendance") {
    content = teacher.data ? <AttendancePage token={token} {...teacher.data} session={session} initialSectionId={attendanceSectionId} /> : (
      <Panel>{teacher.error ? <DataState kind="error" onRetry={teacher.retry}>{teacher.error}</DataState> : <DataState kind="loading">Loading assigned classes…</DataState>}</Panel>
    );
  } else if (page === "timetable" || page === "admin-timetable") {
    if (isPrincipal || isAcademicCoordinator) content = admin.data ? <TimetablePage token={token} role="principal" data={admin.data} session={session} /> : adminLoading;
    else if (isTeacher) content = teacher.data ? <TimetablePage key={`${session?.id ?? ""}-${teacherTimetableSectionId}`} token={token} role="teacher" session={session} initialSectionId={teacherTimetableSectionId} /> : (
      <Panel>{teacher.error ? <DataState kind="error" onRetry={teacher.retry}>{teacher.error}</DataState> : <DataState kind="loading">Loading assigned classes…</DataState>}</Panel>
    );
    else content = <TimetablePage token={token} role="student" />;
  } else if (page === "academic-content") {
    content = isTeacher
      ? teacher.data ? <AcademicPublicationsPage key={`${session?.id ?? ""}-assignment`} token={token} teacher assignments={teacher.data.assignments} session={session} contentType="assignment" /> : (
        <Panel>{teacher.error ? <DataState kind="error" onRetry={teacher.retry}>{teacher.error}</DataState> : <DataState kind="loading">Loading assigned classes…</DataState>}</Panel>
      )
      : <AcademicPublicationsPage token={token} teacher={false} contentType="assignment" />;
  } else if (page === "academic-notices") {
    content = isTeacher
      ? teacher.data ? <AcademicPublicationsPage key={`${session?.id ?? ""}-notice`} token={token} teacher assignments={teacher.data.assignments} session={session} contentType="notice" /> : (
        <Panel>{teacher.error ? <DataState kind="error" onRetry={teacher.retry}>{teacher.error}</DataState> : <DataState kind="loading">Loading assigned classes…</DataState>}</Panel>
      )
      : <AcademicPublicationsPage token={token} teacher={false} contentType="notice" />;
  } else if (page === "exams") {
    const isOtherStaff = hasRole("admin", "accounts", "registrar", "admissions", "librarian");
    content = (isPrincipal || isExamController || isAcademicCoordinator) && !admin.data ? adminLoading : isTeacher && !isPrincipal && !teacher.data
      ? teacher.error ? <DataState kind="error" onRetry={teacher.retry}>{teacher.error}</DataState> : <DataState kind="loading">Loading sessions…</DataState>
      : <Suspense fallback={<DataState kind="loading">Loading exams…</DataState>}>
        <ExamsPage token={token} role={isPrincipal || isExamController || isAcademicCoordinator ? "principal" : isTeacher ? "teacher" : isOtherStaff ? "staff" : "student"}
          data={admin.data} session={session} school={schoolName} />
      </Suspense>;
  } else if (page === "results") {
    if (isPrincipal) content = admin.data ? <ResultsPage token={token} role="principal" data={admin.data} session={session} /> : adminLoading;
    else if (isTeacher) content = <ResultsPage token={token} role="teacher" session={session} assignments={teacher.data?.assignments ?? []} />;
    else content = <ResultsPage token={token} role="student" />;
  } else if (page === "portal-attendance") {
    content = <AttendancePortalPage token={token} role={isStudent ? "student" : "parent"} />;
  } else if (page === "admin-attendance") {
    content = admin.data ? <AdminAttendancePage key={session?.id ?? ""} token={token} data={admin.data} session={session} /> : adminLoading;
  } else if (page === "attendance-reports") {
    content = admin.data ? <AttendanceReportsPage key={session?.id ?? ""} token={token} data={admin.data} session={session} /> : adminLoading;
  } else if (page === "attendance-links") {
    content = <AttendanceAccountLinksPage token={token} canManageRecovery={isAdmin} />;
  } else if (page === "leaves") {
    const canReviewStaffLeaves = isHr || hasPermission("leave.staff.review");
    if (isPrincipal || isHr || canReviewStaffLeaves) {
      content = <LeaveRequestsPage token={token} isPrincipal={isPrincipal} canReviewStaffLeaves={canReviewStaffLeaves} />;
    } else {
      const leaveTab = location.tab === "students" ? "students" : "mine";
      content = (
        <div className="space-y-4">
          <ModuleNavigation
            label="Leave management"
            items={[
              { id: "mine", label: "My leave" },
              { id: "students", label: "Student leave requests" },
            ]}
            current={leaveTab}
            onSelect={(id) => navigate({ page: "leaves", tab: id })}
          />
          {leaveTab === "students" ? <LeaveRequestsPage token={token} /> : <TeacherLeavePage token={token} />}
        </div>
      );
    }
  } else if (page === "student-leaves") {
    content = <LeaveRequestsPage token={token} />;
  } else if (page === "calendar") {
    content = <SchoolCalendarPage token={token} session={session} canManage={isPrincipal || isAdmin || hasPermission("school.calendar.manage", "school.operations.manage")} />;
  } else if (page === "announcements") {
    content = <AnnouncementsPage token={token} canPublish={isManager || hasPermission("school.announcements.manage", "school.operations.manage")} />;
  } else if (page === "substitutions") {
    content = <SubstitutionsPage token={token} session={session} staff={admin.data?.staff ?? []} />;
  } else if (page === "teacher-substitutions") {
    content = <TeacherSubstitutionsPage token={token} session={session} />;
  } else if (page === "class-students") {
    content = <MyClassStudentsPage token={token} session={session} onNavigate={navigate} />;
  } else if (page === "parent-communication") {
    content = <ParentCommunicationPage token={token} session={session} initialTab={location.tab} initialStudentId={location.student} />;
  } else if (page === "parent-portal") {
    content = <ParentPortalPage token={token} />;
  } else if (page === "my-salary-slips") {
    content = <SalarySlipsPage token={token} mode="teacher" />;
  } else if (page === "salary-slips") {
    content = <SalarySlipsPage token={token} mode="admin" />;
  } else if (page === "payroll-runs") {
    content = <PayrollBatchPage token={token} user={user} />;
  } else if (page === "hr-lifecycle") {
    content = <HrLifecyclePage token={token} />;
  } else if (page === "inventory") {
    content = <InventoryPage token={token} permissions={user.permissions ?? []} />;
  } else if (page === "transport") {
    content = <TransportPage token={token} roles={user.roles} permissions={user.permissions ?? []} />;
  } else if (page === "front-office") {
    content = <FrontOfficePage token={token} permissions={user.permissions ?? []} />;
  } else if (page === "infirmary") {
    content = <InfirmaryPage token={token} permissions={user.permissions ?? []} />;
  } else if (page === "document-designer") {
    content = <DocumentDesignerPage token={token} workspaceSessionId={session?.id ?? ""} roles={user.roles} />;
  } else if (page === "ai") {
    content = <AIIntelligencePage token={token} roles={user.roles} />;
  } else if (page === "conduct") {
    content = <ConductPtmPage token={token} isPrincipal={isPrincipal} />;
  } else if (page === "settings" || page === "users" || page === "audit") {
    content = <SchoolSettings token={token} currentUserId={user.id} school={school} error={schoolError} tab={page} onSave={setSchool}
      onRetry={() => { setSchoolError(""); setSchoolRetry((value) => value + 1); }} onNavigate={navigate} />;
  } else if (page === "exports" || page === "communications" || page === "security" || page === "authorization-policy" || page === "custom-roles") {
    const adminControlPageIds = new Set(["settings", "users", "audit", "exports", "communications", "security", "authorization-policy", "custom-roles"]);
    const adminControlTabs = allowed.filter(([id]) => adminControlPageIds.has(id))
      .map(([id, config]) => ({ id, label: config.breadcrumb }));
    content = (
      <div className="space-y-4">
        <ModuleNavigation label="Admin controls" items={adminControlTabs} current={page} onSelect={(id) => navigate({ page: id })} />
        {page === "exports" && <AdminExportsPanel token={token} />}
        {page === "communications" && <AdminCommunicationsPanel token={token} />}
        {page === "security" && <AdminSecurityPanel token={token} />}
        {page === "authorization-policy" && <AdminAuthorizationPolicyPanel token={token} />}
        {page === "custom-roles" && <AdminCustomRolesPanel token={token} />}
      </div>
    );
  } else if (page === "finance" || (typeof page === "string" && page.startsWith("finance/"))) {
    const financeSection = page === "finance" ? "dashboard" : page.slice("finance/".length);
    const financeTabs = allowed.filter(([, config]) => config.group === "finance")
      .map(([id, config]) => ({ id, label: config.breadcrumb }));
    content = <div className="space-y-4">
      {isManager && !isPrincipal && <ModuleNavigation label="Finance" items={financeTabs} current={page}
        onSelect={(id) => navigate({ page: id })} />}
      {page === "finance/expenses" ? (
        <ExpensesPage token={token} session={session} canApprove={isPrincipal || isAdmin} />
      ) : page === "finance/scholarships" ? (
        <ScholarshipsPage token={token} roles={user.roles} />
      ) : page === "finance/accounting" ? (
        <AccountingPage token={token} />
      ) : (
        <FeesPage key={session?.id} workspaceSessionId={session?.id} token={token}
          section={financeSection} onNavigate={navigate} />
      )}
    </div>;
  } else if (page === "admin-admissions") {
    content = <AdmissionsPage permissions={user.permissions ?? []} limits={user.limits} token={token} onEnrolled={isManager?admin.retry:undefined} isAdmin={isAdmin} onNavigate={navigate}
      onOpenStudent={allowed.some(([id]) => id === "students") ? (student) => navigate({ page: "students", student }) : undefined} />;
  } else if (page === "admissions") {
    content = <AdmissionPortalPage />;
  } else {
    content = <div className="space-y-4"><PageHeader title="Workspace" /><Panel><DataState>Ask your school administrator to assign a workspace role.</DataState></Panel></div>;
  }

  return (
    <AppShell schoolName={schoolName} user={user} token={token} items={sidebarItems} group={sidebarItems.some((item) => item.id === page) ? page : pages[page]?.group} currentPage={page} title={pages[page]?.breadcrumb ?? pages[page]?.label ?? "Workspace"}
      searchEntries={getSearchEntries(allowed, admin.data, teacher.data, { includeAdminRecords: !isAdmin })} sessions={isManager || isTeacher ? sessions : null}
      sessionId={session?.id ?? ""} onSessionChange={setRequestedSession} quickActions={quickActions} busy={setupBusy} onNavigate={navigate} onSignOut={onSignOut}>
      {content}
    </AppShell>
  );
}
