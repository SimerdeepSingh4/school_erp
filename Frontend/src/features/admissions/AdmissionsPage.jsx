import { ActionForm } from "@/features/students/StudentServices.jsx";
import { write } from "@/features/students/records.js";
import { IntakeTools, ReviewRecord } from "./IntakeTools.jsx";
import { DocumentChecklist } from "./DocumentChecklist.jsx";
import { InquiriesPanel } from "./InquiriesPanel.jsx";
import { SeatAvailabilityPanel } from "./SeatAvailabilityPanel.jsx";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, MessageSquare, Search, UserCheck, UsersRound } from "lucide-react";
import {
  approveAdmissionApplication,
  deleteAdmissionApplication,
  getAdmissionApplication,
  listAdmissionApplications,
  listAdmissionOptions,
  updateAdmissionApplicationStatus,
} from "@/api/admissions.api.js";
import { ModuleNavigation } from "@/components/layout/ModuleNavigation.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";
import { Button } from "@/components/ui/button.jsx";
import { buttonVariants } from "@/components/ui/button-variants.js";
import { ModalDialog } from "@/components/ui/ModalDialog.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { cn } from "@/lib/utils.js";

const peopleTabs = [
  { id: "staff", label: "Staff directory", icon: UsersRound },
  { id: "admin-admissions", label: "Admissions", icon: UserCheck },
];

const STATUS_TONES = {
  submitted: "info",
  under_review: "warning",
  documents_pending: "warning",
  approved: "accent",
  enrolled: "success",
  rejected: "error",
};

const tableColumns = [
  { label: "Reference" },
  { label: "Applicant" },
  { label: "Class" },
  { label: "Status" },
  { label: "Submitted" },
];

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function statusLabel(status) {
  return String(status || "")
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function StatusBadge({ status }) {
  return <StatusPill tone={STATUS_TONES[status] ?? "muted"}>{statusLabel(status)}</StatusPill>;
}

function ApplicantDetails({
  isAdmin,
  canReview,
  canDecide,
  canEnrol,
  canIssueCode,
  refresh,
  token,
  application,
  detailLoading,
  detailError,
  options,
  optionsError,
  busyAction,
  feedback,
  onStatusChange,
  onConfirmReject,
  onConfirmDelete,
  onEnrol,
  onOpenStudent,
}) {
  const [selectedSessionId, setSelectedSessionId] = useState(application?.intakeSessionId || "");
  const [selectedClassId, setSelectedClassId] = useState(application?.intakeClassId || "");
  const [selectedSectionId, setSelectedSectionId] = useState("");

  const sessions = options?.sessions ?? [];
  const classes = options?.classes ?? [];
  const allSections = options?.sections ?? [];

  const [reason, setReason] = useState("");
  const [testAt, setTestAt] = useState("");
  const [admissionDate, setAdmissionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const openSessions = sessions.filter((item) => item.status !== "closed");
  const effectiveSessionId = sessions.some((item) => item.id === selectedSessionId)
    ? selectedSessionId
    : (openSessions.find((item) => item.isCurrent)?.id ?? openSessions[0]?.id ?? sessions[0]?.id ?? "");

  const matchedClass =
    classes.find((item) => item.id === selectedClassId) ??
    classes.find(
      (item) =>
        item.name.toLowerCase() ===
        String(application?.applyingClass || "")
          .trim()
          .toLowerCase(),
    ) ??
    classes[0];
  const effectiveClassId = matchedClass?.id ?? "";

  const policy = options?.intakes?.find(
    (i) => i.session_id === effectiveSessionId && i.class_id === effectiveClassId,
  );
  const availableSections = allSections.filter(
    (item) => item.academicSessionId === effectiveSessionId && item.classId === effectiveClassId,
  );
  const effectiveSectionId = availableSections.some((item) => item.id === selectedSectionId)
    ? selectedSectionId
    : (availableSections[0]?.id ?? "");

  const selectedSession = sessions.find((item) => item.id === effectiveSessionId);
  const selectedSection = availableSections.find((item) => item.id === effectiveSectionId);
  const sectionFull =
    selectedSection &&
    selectedSection.capacity !== null &&
    selectedSection.enrolledCount >= selectedSection.capacity;

  if (detailLoading) {
    return <DataState kind="loading">Loading applicant details…</DataState>;
  }
  if (detailError) {
    return <DataState kind="error">{detailError}</DataState>;
  }
  if (!application) {
    return <DataState>Select an application to view its details.</DataState>;
  }

  const isEnrolled = application.status === "enrolled";
  const isRejected = application.status === "rejected";
  const placement = [
    sessions.find((item) => item.id === application.academicSessionId)?.name,
    classes.find((item) => item.id === application.classId)?.name,
    allSections.find((item) => item.id === application.sectionId)?.name,
  ].filter(Boolean).join(" · ");

  const initials = String(application.studentName || "A")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("") || "A";

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border-b-4 border-[#F08A16] bg-[#1769E8] p-4 text-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex shrink-0 items-center rounded-full bg-white/18 px-2.5 py-0.5 text-[11px] font-bold tracking-wide uppercase whitespace-nowrap text-[#EAF2FF]">
            {application.applicationReference}
          </span>
          <StatusBadge status={application.status} />
        </div>
        <div className="mt-3 flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#F08A16] text-sm font-extrabold text-white shadow-xs ring-2 ring-white/25">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold leading-snug text-white wrap-break-word">
              {application.studentName}
            </h2>
            <p className="mt-0.5 text-xs font-medium text-white/85">
              Submitted {formatDate(application.submittedAt)}
            </p>
          </div>
        </div>
      </div>

      {feedback?.message && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={cn(
            "rounded-xl border px-3.5 py-2.5 text-sm font-semibold",
            feedback.kind === "error"
              ? "border-[#E5484D] bg-[#FCEBEF] text-[#E5484D]"
              : "border-[#1769E8] bg-[#EAF2FF] text-[#1769E8]",
          )}
        >
          {feedback.message}
        </p>
      )}

      <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-xs">
        <div className="border-b-2 border-[#F08A16] bg-[#1769E8] px-4 py-2 text-[11px] font-bold tracking-wider uppercase text-white">
          Student & academic details
        </div>
        <dl className="grid grid-cols-1 gap-2.5 p-3.5 text-sm sm:grid-cols-2">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#f4f7f7] px-3 py-2">
            <dt className="text-[11px] font-bold uppercase tracking-wide text-[#1769E8]">Applying class</dt>
            <dd className="mt-0.5 font-bold text-[#15264B]">{application.applyingClass || "—"}</dd>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#f4f7f7] px-3 py-2">
            <dt className="text-[11px] font-bold uppercase tracking-wide text-[#C97A00]">Session text</dt>
            <dd className="mt-0.5 font-bold text-[#15264B]">{application.academicSession || "—"}</dd>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#f4f7f7] px-3 py-2">
            <dt className="text-[11px] font-bold uppercase tracking-wide text-[#E5484D]">Date of birth</dt>
            <dd className="mt-0.5 font-bold tabular-nums text-[#15264B]">{application.dateOfBirth || "—"}</dd>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#f4f7f7] px-3 py-2">
            <dt className="text-[11px] font-bold uppercase tracking-wide text-[#0B1F49]">Gender</dt>
            <dd className="mt-0.5 font-bold text-[#15264B]">{statusLabel(application.gender) || "—"}</dd>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#f4f7f7] px-3 py-2 sm:col-span-2">
            <dt className="text-[11px] font-bold uppercase tracking-wide text-[#C97A00]">Student contact</dt>
            <dd className="mt-0.5 font-semibold text-[#15264B]">
              {[application.studentMobile, application.studentEmail].filter(Boolean).join(" · ") || "—"}
            </dd>
          </div>
        </dl>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-xs">
        <div className="border-b-2 border-[#1769E8] bg-[#F08A16] px-4 py-2 text-[11px] font-bold tracking-wider uppercase text-white">
          Parents, guardian & address
        </div>
        <dl className="divide-y divide-[#F3F5FF] px-4 py-1 text-sm">
          <div className="grid grid-cols-[100px_minmax(0,1fr)] gap-2 py-2.5">
            <dt className="text-xs font-bold text-[#64748B]">Parents</dt>
            <dd className="font-semibold text-[#15264B]">{[
              application.fatherName && `Father: ${application.fatherName}${application.fatherPhone ? ` · ${application.fatherPhone}` : ""}`,
              application.motherName && `Mother: ${application.motherName}${application.motherPhone ? ` · ${application.motherPhone}` : ""}`,
            ].filter(Boolean).join("; ") || "—"}</dd>
          </div>
          <div className="grid grid-cols-[100px_minmax(0,1fr)] gap-2 py-2.5">
            <dt className="text-xs font-bold text-[#64748B]">Guardian</dt>
            <dd className="font-bold text-[#15264B] wrap-break-word">
              {application.guardianName}{" "}
              {application.guardianRelationship ? (
                <span className="ml-1 inline-flex rounded-full bg-[#F08A16]/15 px-2 py-0.5 text-[11px] font-bold text-[#C97A00]">
                  {application.guardianRelationship}
                </span>
              ) : null}
            </dd>
          </div>
          <div className="grid grid-cols-[100px_minmax(0,1fr)] gap-2 py-2.5">
            <dt className="text-xs font-bold text-[#64748B]">Phone</dt>
            <dd className="font-bold tabular-nums text-[#1769E8]">{application.guardianPhone || "—"}</dd>
          </div>
          <div className="grid grid-cols-[100px_minmax(0,1fr)] gap-2 py-2.5">
            <dt className="text-xs font-bold text-[#64748B]">Email</dt>
            <dd className="font-semibold break-all text-[#0B1F49]">{application.guardianEmail || "—"}</dd>
          </div>
          <div className="grid grid-cols-[100px_minmax(0,1fr)] gap-2 py-2.5">
            <dt className="text-xs font-bold text-[#64748B]">Address</dt>
            <dd className="font-medium text-[#15264B] wrap-break-word">{application.address || "—"}</dd>
          </div>
          {application.permanentAddress && (
            <div className="grid grid-cols-[100px_minmax(0,1fr)] gap-2 py-2.5">
              <dt className="text-xs font-bold text-[#64748B]">Permanent</dt>
              <dd className="font-medium text-[#15264B] wrap-break-word">{application.permanentAddress}</dd>
            </div>
          )}
          {application.previousSchool && (
            <div className="grid grid-cols-[100px_minmax(0,1fr)] gap-2 py-2.5">
              <dt className="text-xs font-bold text-[#64748B]">Prev. school</dt>
              <dd className="font-medium text-[#15264B] wrap-break-word">{application.previousSchool}</dd>
            </div>
          )}
          {application.notes && (
            <div className="grid grid-cols-[100px_minmax(0,1fr)] gap-2 py-2.5">
              <dt className="text-xs font-bold text-[#64748B]">Notes</dt>
              <dd className="font-medium text-[#15264B] wrap-break-word">{application.notes}</dd>
            </div>
          )}
        </dl>
      </div>

      {isEnrolled && (
        <div className="rounded-2xl border border-[#1769E8] bg-[#1769E8]/10 p-4 text-sm text-[#15264B] shadow-xs">
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#1769E8] text-white">
              <CheckCircle2 size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-extrabold text-[#1769E8]">Applicant enrolled</p>
              {application.admissionNumber && (
                <p className="mt-1 inline-flex rounded-full bg-[#EAF2FF] px-2.5 py-0.5 text-xs font-bold text-[#15264B]">
                  Admission No: {application.admissionNumber}
                </p>
              )}
              {placement && <p className="mt-1.5 text-xs font-semibold text-[#15264B]">Enrolled in {placement}</p>}
              <p className="mt-0.5 text-xs text-[#64748B]">
                Student ID #{application.convertedStudentId} · Enrolment ID #{application.convertedEnrolmentId}
              </p>
              {onOpenStudent && application.convertedStudentId && (
                <Button
                  type="button"
                  size="sm"
                  className="mt-3 rounded-full border-0 bg-[#1769E8] px-4 font-bold text-white hover:bg-[#F08A16]"
                  onClick={() => onOpenStudent({ id: application.convertedStudentId, admissionNumber: application.admissionNumber })}
                >
                  Open student record
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {canReview &&
        application.testAt &&
        !application.testCompletedAt &&
        !isEnrolled &&
        !isRejected &&
        application.status !== "withdrawn" && (
          <ActionForm
            title="Record completed test or interview"
            onSave={async (fields) => {
              await write(
                token,
                "/api/v1/admissions/applications/" + application.id + "/test-completion",
                fields,
              );
              refresh();
            }}
          >
            <label>
              Outcome <textarea name="reason" required />
            </label>
          </ActionForm>
        )}
      {application.testCompletedAt && (
        <p>Admissions test completed · {new Date(application.testCompletedAt).toLocaleDateString()}</p>
      )}
      <ReviewRecord
        key={`${application.id}-${canReview}-${canIssueCode}`}
        canReview={canReview}
        canIssueCode={canIssueCode}
        token={token}
        application={application}
      />
      <DocumentChecklist
        key={`docs-${application.id}`}
        token={token}
        applicationId={application.id}
        canReview={canDecide}
      />
      {canDecide && !isEnrolled && application.status !== "withdrawn" && (
        <section aria-labelledby="review-decision-heading" className="space-y-2 border-t border-border pt-3">
          <h3
            id="review-decision-heading"
            className="text-xs font-semibold tracking-wide uppercase text-muted-foreground"
          >
            Review & status
          </h3>
          <label className="block">
            Decision reason or missing items{" "}
            <input value={reason} onChange={(event) => setReason(event.target.value)} />
          </label>
          {canReview && (
            <label className="block">
              Test or interview time{" "}
              <input
                type="datetime-local"
                value={testAt}
                onChange={(event) => setTestAt(event.target.value)}
              />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            {[
              ...(canReview
                ? [
                    { id: "under_review", label: "Under review" },
                    { id: "documents_pending", label: "Docs pending" },
                    { id: "test_scheduled", label: "Schedule test" },
                  ]
                : []),
              { id: "waitlisted", label: "Waitlist" },
              { id: "withdrawn", label: "Withdraw application" },
              { id: "approved", label: "Approve" },
            ].map((item) => (
              <Button
                key={item.id}
                type="button"
                size="sm"
                variant={application.status === item.id ? "default" : "outline"}
                disabled={Boolean(busyAction) || application.status === item.id}
                onClick={() =>
                  onStatusChange(application.id, item.id, {
                    reason,
                    missingItems: reason,
                    testAt: testAt ? new Date(testAt).toISOString() : null,
                  })
                }
              >
                {busyAction === `status:${item.id}` ? "Saving…" : item.label}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={Boolean(busyAction) || isRejected}
              onClick={() => onConfirmReject({ ...application, reason })}
            >
              Reject
            </Button>
          </div>
        </section>
      )}

      {canEnrol && application.status === "approved" && (
        <section aria-labelledby="enrol-applicant-heading" className="space-y-3 border-t border-border pt-3">
          <h3
            id="enrol-applicant-heading"
            className="text-xs font-semibold tracking-wide uppercase text-muted-foreground"
          >
            Enrol in section
          </h3>
          {optionsError ? (
            <DataState kind="error">{optionsError}</DataState>
          ) : !options ? (
            <DataState kind="loading">Loading setup options…</DataState>
          ) : !sessions.length || !classes.length ? (
            <p className="text-xs text-muted-foreground">
              Add an active academic session, class, and section in School setup before enrolling.
            </p>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (!effectiveSessionId || !effectiveClassId || !effectiveSectionId) return;
                onEnrol(application.id, {
                  existingAdmissionNumber: new FormData(event.currentTarget).get("existingAdmissionNumber"),
                  duplicateReviewed: new FormData(event.currentTarget).has("duplicateReviewed"),
                  academicSessionId: effectiveSessionId,
                  classId: effectiveClassId,
                  sectionId: effectiveSectionId,
                  admissionDate: new FormData(event.currentTarget).get("admissionDate"),
                });
              }}
            >
              <label className="grid gap-1 text-xs font-semibold">
                Academic session
                <SelectField
                  size="compact"
                  aria-label="Enrolment academic session"
                  value={effectiveSessionId}
                  onChange={(event) => {
                    setSelectedSessionId(event.target.value);
                    setSelectedSectionId("");
                  }}
                >
                  {sessions.map((item) => (
                    <option key={item.id} value={item.id} disabled={item.status === "closed"}>
                      {item.name}
                      {item.status === "closed" ? " (Closed)" : item.isCurrent ? " (Current)" : ""}
                    </option>
                  ))}
                </SelectField>
              </label>

              <div className="grid gap-2 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-semibold">
                  Class
                  <SelectField
                    size="compact"
                    aria-label="Enrolment class"
                    value={effectiveClassId}
                    onChange={(event) => {
                      setSelectedClassId(event.target.value);
                      setSelectedSectionId("");
                    }}
                  >
                    {classes.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </SelectField>
                </label>

                <label className="grid gap-1 text-xs font-semibold">
                  Section
                  <SelectField
                    size="compact"
                    aria-label="Enrolment section"
                    value={effectiveSectionId}
                    disabled={!availableSections.length}
                    onChange={(event) => setSelectedSectionId(event.target.value)}
                  >
                    {!availableSections.length ? (
                      <option value="">No sections in session</option>
                    ) : (
                      availableSections.map((item) => {
                        const seatText =
                          item.capacity !== null ? ` (${item.enrolledCount}/${item.capacity})` : "";
                        return (
                          <option key={item.id} value={item.id}>
                            {item.name}
                            {seatText}
                          </option>
                        );
                      })
                    )}
                  </SelectField>
                </label>
              </div>

              {selectedSession?.status === "closed" && (
                <p className="text-xs font-medium text-destructive">
                  Cannot enrol into a closed academic session.
                </p>
              )}
              {sectionFull && (
                <p className="text-xs font-medium text-destructive">
                  Selected section is at seat capacity ({selectedSection.enrolledCount}/
                  {selectedSection.capacity}).
                </p>
              )}

              {policy && (
                <div className="text-sm">
                  <p>
                    Intake · {policy.opens_on} – {policy.closes_on} · {policy.is_open ? "Open" : "Closed"}
                  </p>
                  <p>Required documents · {policy.required_documents || "None"}</p>
                  <p>Payment · {policy.payment_required ? "Verification required" : "No fee required"}</p>
                  {policy.principal_required && <p>Separate Principal approval required</p>}
                  {policy.test_required && <p>Admissions test required</p>}
                  {(policy.payment_required || policy.required_documents) && (
                    <p>Confirmation is blocked until verification is available.</p>
                  )}
                </div>
              )}
              {canReview && (
                <>
                  <label>
                    Existing admission number for a verified match only{" "}
                    <input
                      className="w-full rounded border p-2"
                      name="existingAdmissionNumber"
                      placeholder="Leave blank for a new student"
                    />
                  </label>
                  <label>
                    <input type="checkbox" name="duplicateReviewed" /> I reviewed the matching records and
                    confirmed the identity choice.
                  </label>
                </>
              )}
              <label className="grid gap-1 text-xs font-semibold">
                Admission date
                <input type="date" name="admissionDate" required value={admissionDate} onChange={(event) => setAdmissionDate(event.target.value)} className="h-10 rounded border bg-background px-2 font-normal" />
              </label>
              <Button
                type="submit"
                className="w-full"
                disabled={
                  Boolean(busyAction) ||
                  !effectiveSessionId ||
                  !effectiveClassId ||
                  !effectiveSectionId ||
                  selectedSession?.status === "closed" ||
                  Boolean(
                    policy?.payment_required ||
                    policy?.required_documents ||
                    (policy?.test_required && !application.testCompletedAt) ||
                    sectionFull,
                  )
                }
              >
                {busyAction === "enrol" ? "Enrolling…" : "Confirm & enrol student"}
              </Button>
            </form>
          )}
        </section>
      )}
      {!canEnrol && application.status === "approved" && (
        <p className="rounded-lg border border-warning/30 bg-warning-surface px-3 py-2 text-xs font-medium text-warning">
          This account does not have admission enrolment permission.
        </p>
      )}

      {isAdmin && !isEnrolled && (
        <section className="border-t border-border pt-3">
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={Boolean(busyAction)}
            onClick={() => onConfirmDelete(application)}
          >
            Delete application
          </Button>
        </section>
      )}
    </div>
  );
}

export function AdmissionsPage({ token, onEnrolled, isAdmin = false, permissions = [], limits = [], onNavigate, onOpenStudent }) {
  const has = (permission) => permissions.includes(permission);
  const officer = has("admissions.manage") || has("principal.overview");
  const canDecide =
    (has("admissions.manage") || has("principal.overview") || has("students.manage")) &&
    !limits.includes("admissions.review");
  const canReview = officer && canDecide;
  const canIntake = officer && !limits.includes("admissions.intake");
  const [applications, setApplications] = useState([]);
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [options, setOptions] = useState(null);
  const [optionsError, setOptionsError] = useState("");
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [channel, setChannel] = useState("");
  const [intake, setIntake] = useState("");
  const [missing, setMissing] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [crmTab, setCrmTab] = useState("applications");
  const [busyAction, setBusyAction] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    listAdmissionApplications(token, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        const rows = result.applications ?? [];
        setApplications(rows);
        setSelectedApplication((current) => {
          if (!current) return rows[0] ?? null;
          return rows.find((item) => item.id === current.id) ?? rows[0] ?? null;
        });
        setError("");
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) {
          setError(requestError.message || "Could not load applications.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt, token]);

  useEffect(() => {
    let active = true;
    listAdmissionOptions(token)
      .then((result) => {
        if (active) {
          setOptions(result);
          setOptionsError("");
        }
      })
      .catch((requestError) => {
        if (active) setOptionsError(requestError.message || "Could not load setup options.");
      });
    return () => {
      active = false;
    };
  }, [token, attempt]);

  const detailRequest = useRef(null);
  useEffect(() => () => detailRequest.current?.abort(), [token]);

  const openApplication = async (application) => {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setSelectedApplication(application);
    setDetailError("");
    setFeedback(null);
    setDetailLoading(true);
    try {
      const result = await getAdmissionApplication(token, application.id, controller.signal);
      if (controller.signal.aborted) return;
      setSelectedApplication(result.application);
    } catch (requestError) {
      if (!controller.signal.aborted) setDetailError(requestError.message || "Could not load application.");
    } finally {
      if (!controller.signal.aborted) setDetailLoading(false);
    }
  };

  async function handleStatusChange(applicationId, status, details) {
    setBusyAction(`status:${status}`);
    setFeedback(null);
    try {
      const result = await updateAdmissionApplicationStatus(token, applicationId, status, {
        ...details,
        expectedStatus: selectedApplication?.status,
      });
      const updated = result.application;
      setSelectedApplication(updated);
      setApplications((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setRejectTarget(null);
      setFeedback({
        kind: "success",
        message: `Application marked ${statusLabel(updated.status).toLowerCase()}.`,
      });
    } catch (requestError) {
      setRejectTarget(null);
      setFeedback({
        kind: "error",
        message: requestError.message || "Could not update status.",
      });
    } finally {
      setBusyAction("");
    }
  }

  async function handleEnrol(applicationId, payload) {
    setBusyAction("enrol");
    setFeedback(null);
    try {
      const result = await approveAdmissionApplication(token, applicationId, payload);
      onEnrolled?.();
      const updated = { ...result.application, admissionNumber: result.student.admissionNumber };
      setSelectedApplication(updated);
      setApplications((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setAttempt((value) => value + 1);
      const creds = result.portalCredentials
        ? ` · Portal Login: ${result.portalCredentials.email} / ${result.portalCredentials.password}`
        : "";
      setFeedback({
        kind: "success",
        message: `Enrolled as ${result.student.admissionNumber}.${creds}`,
      });
    } catch (requestError) {
      setFeedback({
        kind: "error",
        message: requestError.message || "Could not enrol applicant.",
      });
    } finally {
      setBusyAction("");
    }
  }

  async function handleDelete(applicationId) {
    setBusyAction("delete");
    setFeedback(null);
    try {
      await deleteAdmissionApplication(token, applicationId);
      setApplications((current) => current.filter((item) => item.id !== applicationId));
      setSelectedApplication((current) => (current?.id === applicationId ? null : current));
      setDeleteTarget(null);
      setFeedback({
        kind: "success",
        message: "Application deleted.",
      });
    } catch (requestError) {
      setDeleteTarget(null);
      setFeedback({
        kind: "error",
        message: requestError.message || "Could not delete application.",
      });
    } finally {
      setBusyAction("");
    }
  }

  const search = query.trim().toLowerCase();
  const visible = applications.filter((item) => {
    const matchesSearch =
      !search ||
      `${item.applicationReference} ${item.studentName} ${item.guardianName} ${item.guardianPhone} ${item.applyingClass}`
        .toLowerCase()
        .includes(search);
    const matchesStatus = statusFilter === "all" || item.status === statusFilter;
    return (
      matchesSearch &&
      matchesStatus &&
      (!channel || item.channel === channel) &&
      (!intake || item.academicSession === intake) &&
      (!missing || item.missingItems || item.status === "documents_pending")
    );
  });

  const pendingCount = applications.filter(
    (item) => !["enrolled", "rejected", "withdrawn"].includes(item.status),
  ).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Admissions"
        context={`${applications.length} total · ${pendingCount} awaiting decision or enrolment`}
        actions={
          <a
            href={`${import.meta.env.BASE_URL}admission`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            Public form <ExternalLink size={15} aria-hidden="true" />
          </a>
        }
      />

      {isAdmin && onNavigate && (
        <ModuleNavigation
          label="People directory sections"
          items={peopleTabs}
          current="admin-admissions"
          onSelect={(page) => onNavigate({ page })}
        />
      )}

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Admissions workspace sections">
        {[
          { id: "applications", label: "Applications", icon: UserCheck },
          { id: "inquiries", label: "Inquiries CRM", icon: MessageSquare },
          { id: "seats", label: "Seats & waitlist", icon: UsersRound },
        ].map(({ id: tabId, label, icon: Icon }) => {
          const active = crmTab === tabId;
          return (
            <button
              key={tabId}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCrmTab(tabId)}
              className={cn(
                "inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3.5 text-sm font-semibold transition-colors",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon size={15} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      {crmTab === "inquiries" && (
        <InquiriesPanel
          token={token}
          canManage={officer}
          isPrincipal={has("principal.overview")}
          options={options}
        />
      )}

      {crmTab === "seats" && <SeatAvailabilityPanel token={token} />}

      {crmTab === "applications" && (
      <>
      {(canIntake || isAdmin) && (
        <IntakeTools
          canIntake={canIntake}
          token={token}
          options={options}
          isAdmin={isAdmin}
          onSaved={(application) => {
            if (application) {
              openApplication(application);
              setQuery("");
              setStatusFilter("all");
              setChannel("");
              setIntake("");
              setMissing(false);
            }
            setAttempt((value) => value + 1);
          }}
        />
      )}
      <WorkspaceColumns
        label="Applicant details and actions"
        detail={
          <ApplicantDetails
            isAdmin={isAdmin}
            canReview={canReview}
            canDecide={canDecide}
            canEnrol={officer && !limits.includes("admissions.enrol")}
            canIssueCode={officer && !limits.includes("admissions.status_code")}
            refresh={() => setAttempt((v) => v + 1)}
            key={selectedApplication?.id}
            token={token}
            application={selectedApplication}
            detailLoading={detailLoading}
            detailError={detailError}
            options={options}
            optionsError={optionsError}
            busyAction={busyAction}
            feedback={feedback}
            onStatusChange={handleStatusChange}
            onConfirmReject={(app) => setRejectTarget(app)}
            onConfirmDelete={(app) => setDeleteTarget(app)}
            onEnrol={handleEnrol}
            onOpenStudent={onOpenStudent}
          />
        }
      >
        <Panel title="Applications queue">
          <div className="space-y-2.5 border-b border-border bg-[#F8FAFC] p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-input bg-card px-3 focus-within:outline-2 focus-within:outline-ring">
                <Search size={15} aria-hidden="true" className="shrink-0 text-muted-foreground" />
                <input
                  type="search"
                  aria-label="Search applications"
                  placeholder="Reference, student, guardian, or phone"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="h-full min-w-0 w-full bg-transparent text-sm outline-none"
                />
              </label>
              <SelectField
                size="compact"
                aria-label="Filter by application status"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                wrapperClassName="w-full sm:w-44"
              >
                <option value="all">All statuses</option>
                <option value="submitted">Submitted</option>
                <option value="under_review">Under review</option>
                <option value="documents_pending">Documents pending</option>
                <option value="test_scheduled">Test scheduled</option>
                <option value="waitlisted">Waitlisted</option>
                <option value="withdrawn">Withdrawn</option>
                <option value="approved">Approved</option>
                <option value="enrolled">Enrolled</option>
                <option value="rejected">Rejected</option>
              </SelectField>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Application channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="h-9 rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none focus-visible:outline-2 focus-visible:outline-ring"
              >
                <option value="">All channels</option>
                <option value="walk_in">Walk-in</option>
                <option value="online">Online</option>
              </select>
              <select
                aria-label="Intake session"
                value={intake}
                onChange={(e) => setIntake(e.target.value)}
                className="h-9 rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none focus-visible:outline-2 focus-visible:outline-ring"
              >
                <option value="">All intakes</option>
                {[...new Set(applications.map((a) => a.academicSession))].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-[#EAF2FF]">
                <input
                  type="checkbox"
                  checked={missing}
                  onChange={(e) => setMissing(e.target.checked)}
                  className="size-3.5 accent-[#1769E8]"
                />
                Missing items
              </label>
            </div>
          </div>

          {loading ? (
            <DataState kind="loading">Loading applications…</DataState>
          ) : error ? (
            <DataState
              kind="error"
              onRetry={() => {
                setError("");
                setLoading(true);
                setAttempt((value) => value + 1);
              }}
            >
              {error}
            </DataState>
          ) : (
            <WorkspaceTable
              caption="Submitted admission applications"
              columns={tableColumns}
              empty={
                applications.length
                  ? "No applications match these filters."
                  : "No applications submitted yet."
              }
              emptyAction={
                applications.length > 0 &&
                (query || statusFilter !== "all" || missing || channel || intake) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQuery("");
                      setStatusFilter("all");
                      setMissing(false);
                      setChannel("");
                      setIntake("");
                    }}
                  >
                    Clear filters
                  </Button>
                ) : null
              }
            >
              {visible.length
                ? visible.map((application) => {
                    const isSelected = selectedApplication?.id === application.id;
                    return (
                      <tr key={application.id} className={isSelected ? "bg-accent" : "hover:bg-muted"}>
                        <td className="font-semibold whitespace-nowrap">
                          {application.applicationReference}
                        </td>
                        <td>
                          <button
                            type="button"
                            data-row-select
                            aria-pressed={isSelected}
                            disabled={Boolean(busyAction)}
                            onClick={() => openApplication(application)}
                            className="min-h-11 rounded text-left focus-visible:outline-2 focus-visible:outline-ring md:min-h-7"
                          >
                            <span className="block font-semibold text-primary">
                              {application.studentName}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {application.guardianName} · {application.guardianPhone}
                            </span>
                          </button>
                        </td>
                        <td className="whitespace-nowrap">{application.applyingClass}</td>
                        <td>
                          <StatusBadge status={application.status} />
                        </td>
                        <td className="whitespace-nowrap text-xs text-muted-foreground">
                          {formatDate(application.submittedAt)}
                        </td>
                      </tr>
                    );
                  })
                : null}
            </WorkspaceTable>
          )}
        </Panel>
      </WorkspaceColumns>
      </>
      )}

      {rejectTarget && (
        <ModalDialog
          title="Reject admission application"
          description={`${rejectTarget.studentName} (${rejectTarget.applicationReference})`}
          onClose={() => !busyAction && setRejectTarget(null)}
        >
          <p className="text-sm text-muted-foreground">
            Rejected applications cannot be enrolled into a section.
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              data-initial-focus
              disabled={Boolean(busyAction)}
              onClick={() => setRejectTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={Boolean(busyAction)}
              onClick={() => handleStatusChange(rejectTarget.id, "rejected", { reason: rejectTarget.reason })}
            >
              {busyAction === "status:rejected" ? "Rejecting…" : "Reject application"}
            </Button>
          </div>
        </ModalDialog>
      )}

      {deleteTarget && (
        <ModalDialog
          title="Delete admission application"
          description={`${deleteTarget.studentName} (${deleteTarget.applicationReference})`}
          onClose={() => !busyAction && setDeleteTarget(null)}
        >
          <p className="text-sm text-muted-foreground">
            This permanently removes the application record and cannot be undone.
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              data-initial-focus
              disabled={Boolean(busyAction)}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={Boolean(busyAction)}
              onClick={() => handleDelete(deleteTarget.id)}
            >
              {busyAction === "delete" ? "Deleting…" : "Delete application"}
            </Button>
          </div>
        </ModalDialog>
      )}
    </div>
  );
}
