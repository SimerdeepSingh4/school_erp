import { ActionForm } from "@/features/students/StudentServices.jsx";
import { write } from "@/features/students/records.js";
import { IntakeTools, ReviewRecord } from "./IntakeTools.jsx";
import { DocumentChecklist } from "./DocumentChecklist.jsx";
import { InquiriesPanel } from "./InquiriesPanel.jsx";
import { SeatAvailabilityPanel } from "./SeatAvailabilityPanel.jsx";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Clock, Copy, ExternalLink, GraduationCap, MessageSquare, Plus, Search, UserCheck, UsersRound } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { AdmissionFormFields } from "./AdmissionFormFields.jsx";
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
import { Button } from "@/components/ui/button.jsx";
import { buttonVariants } from "@/components/ui/button-variants.js";
import { ModalDialog } from "@/components/ui/ModalDialog.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, StatusPill } from "@/components/ui/workspace.jsx";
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

function formatShortDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(value));
}

function getInitials(name) {
  return String(name || "A")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("") || "A";
}

function copyText(value) {
  if (!value || !navigator?.clipboard?.writeText) return;
  navigator.clipboard.writeText(value).catch(() => {});
}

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

  const initials = getInitials(application.studentName);
  const channelLabel = application.channel === "walk_in" ? "Walk-in" : application.channel === "online" ? "Online" : "";

  return (
    <div className="space-y-5">
      {/* 1. Top Applicant Hero Card */}
      <div className="relative overflow-hidden rounded-[18px] border border-[#E2E8F0] bg-white shadow-xs">
        <div className="flex flex-col gap-4 px-6 py-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="grid size-[52px] shrink-0 place-items-center rounded-full bg-[#F08A16] text-[1.05rem] font-extrabold text-white shadow-[0_6px_16px_-4px_rgba(15,23,42,0.18)]">
                {initials}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-[1.32rem] font-extrabold leading-tight tracking-tight text-[#15264B] wrap-break-word">
                    {application.studentName}
                  </h2>
                  <StatusBadge status={application.status} />
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[0.79rem] tabular-nums text-[#64748B]">
                  <button
                    type="button"
                    onClick={() => copyText(application.applicationReference)}
                    title="Copy reference ID"
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[0.75rem] font-semibold text-[#15264B] transition-colors hover:border-[#1769E8]/40 hover:bg-[#EAF2FF] hover:text-[#1769E8]"
                  >
                    {application.applicationReference}
                    <Copy size={11} aria-hidden="true" />
                  </button>
                  <span>·</span>
                  <span>Submitted {formatDate(application.submittedAt)}</span>
                  {channelLabel && (
                    <>
                      <span>·</span>
                      <span>{channelLabel}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {isEnrolled && onOpenStudent && application.convertedStudentId && (
              <Button
                type="button"
                className="h-[38px] rounded-[10px] border-0 bg-[#1769E8] px-4 text-[0.84rem] font-semibold text-white shadow-xs hover:bg-[#1254BD]"
                onClick={() => onOpenStudent({ id: application.convertedStudentId, admissionNumber: application.admissionNumber })}
              >
                <ExternalLink size={15} aria-hidden="true" />
                Open student record
              </Button>
            )}
          </div>

          {isEnrolled ? (
            <div className="flex items-center gap-2.5 rounded-[10px] border border-[#1B6B4F]/30 bg-[#e6f5ef] px-3.5 py-2.5 text-[0.815rem] font-medium tabular-nums text-[#1B6B4F]">
              <CheckCircle2 size={17} aria-hidden="true" className="shrink-0" />
              <span>
                <strong>Applicant enrolled</strong>
                {placement ? ` — Enrolled in ${placement}` : ""}
                {application.admissionNumber ? ` · Admission No: ${application.admissionNumber}` : ""}
                {` · Student ID #${application.convertedStudentId} · Enrolment ID #${application.convertedEnrolmentId}`}
              </span>
            </div>
          ) : application.status === "approved" ? (
            <div className="flex items-center gap-2.5 rounded-[10px] border border-[#0B1F49]/25 bg-[#EEF4FF] px-3.5 py-2.5 text-[0.815rem] font-medium text-[#0B1F49]">
              <CheckCircle2 size={17} aria-hidden="true" className="shrink-0" />
              <span>
                <strong>Application approved</strong> · Ready for final enrolment and section assignment.
              </span>
            </div>
          ) : !isRejected ? (
            <div className="flex items-center gap-2.5 rounded-[10px] border border-[#8f4700]/25 bg-[#fff4d6] px-3.5 py-2.5 text-[0.815rem] font-medium text-[#8f4700]">
              <Clock size={17} aria-hidden="true" className="shrink-0" />
              <span>
                <strong>{statusLabel(application.status)}</strong> · Verify required documents and review to proceed.
              </span>
            </div>
          ) : null}
        </div>
      </div>

      {feedback?.message && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={cn(
            "rounded-xl border px-3.5 py-2.5 text-sm font-semibold",
            feedback.kind === "error"
              ? "border-[#B0435F] bg-[#FCEBEF] text-[#8F2D3E]"
              : "border-[#1769E8] bg-[#EAF2FF] text-[#1769E8]",
          )}
        >
          {feedback.message}
        </p>
      )}

      {/* 2. Two Equal Side-by-Side Detail Cards */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="overflow-hidden rounded-[18px] border border-[#E2E8F0] bg-white shadow-xs">
          <div className="flex items-center gap-2.5 border-b border-[#EEF2F6] px-5 py-4">
            <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-[#EAF2FF] text-[#1769E8]">
              <GraduationCap size={16} />
            </span>
            <h3 className="text-[0.93rem] font-bold tracking-tight text-[#15264B]">
              Student &amp; academic details
            </h3>
          </div>
          <dl className="grid grid-cols-2 gap-x-5 gap-y-4 px-5 py-5">
            <div className="flex flex-col gap-0.5">
              <dt className="text-[0.71rem] font-semibold tracking-wider uppercase text-[#64748B]">Applying class</dt>
              <dd className="text-[0.87rem] font-semibold text-[#15264B]">{application.applyingClass || "—"}</dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-[0.71rem] font-semibold tracking-wider uppercase text-[#64748B]">Academic session</dt>
              <dd className="text-[0.87rem] font-semibold tabular-nums text-[#15264B]">{application.academicSession || "—"}</dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-[0.71rem] font-semibold tracking-wider uppercase text-[#64748B]">Date of birth</dt>
              <dd className="text-[0.87rem] font-semibold tabular-nums text-[#15264B]">{application.dateOfBirth || "—"}</dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-[0.71rem] font-semibold tracking-wider uppercase text-[#64748B]">Gender</dt>
              <dd className="text-[0.87rem] font-semibold text-[#15264B]">{statusLabel(application.gender) || "—"}</dd>
            </div>
            <div className="col-span-2 flex flex-col gap-0.5">
              <dt className="text-[0.71rem] font-semibold tracking-wider uppercase text-[#64748B]">Student contact</dt>
              <dd className={cn("text-[0.87rem] font-semibold text-[#15264B]", !application.studentMobile && !application.studentEmail && "font-normal text-[#64748B]/65")}>
                {[application.studentMobile, application.studentEmail].filter(Boolean).join(" · ") || "—"}
              </dd>
            </div>
          </dl>
        </div>

        <div className="overflow-hidden rounded-[18px] border border-[#E2E8F0] bg-white shadow-xs">
          <div className="flex items-center gap-2.5 border-b border-[#EEF2F6] px-5 py-4">
            <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-[#fff4d6] text-[#8f4700]">
              <UsersRound size={16} />
            </span>
            <h3 className="text-[0.93rem] font-bold tracking-tight text-[#15264B]">
              Parents, guardian &amp; address
            </h3>
          </div>
          <dl className="flex flex-col gap-3 px-5 py-5 text-[0.84rem]">
            <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-2.5">
              <dt className="text-[0.79rem] font-medium text-[#64748B]">Parents</dt>
              <dd className={cn("font-semibold text-[#15264B] wrap-break-word", !application.fatherName && !application.motherName && "font-normal text-[#64748B]/65")}>
                {[
                  application.fatherName && `Father: ${application.fatherName}${application.fatherPhone ? ` · ${application.fatherPhone}` : ""}`,
                  application.motherName && `Mother: ${application.motherName}${application.motherPhone ? ` · ${application.motherPhone}` : ""}`,
                ].filter(Boolean).join("; ") || "—"}
              </dd>
            </div>
            <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-2.5">
              <dt className="text-[0.79rem] font-medium text-[#64748B]">Guardian</dt>
              <dd className="flex flex-wrap items-center gap-1.5 font-semibold text-[#15264B] wrap-break-word">
                <span>{application.guardianName}</span>
                {application.guardianRelationship ? (
                  <span className="rounded-full border border-[#F08A16]/30 bg-[#F08A16]/12 px-2 py-0.5 text-[0.69rem] font-bold text-[#C97A00]">
                    {application.guardianRelationship}
                  </span>
                ) : null}
              </dd>
            </div>
            <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-2.5">
              <dt className="text-[0.79rem] font-medium text-[#64748B]">Phone</dt>
              <dd>
                {application.guardianPhone ? (
                  <button
                    type="button"
                    onClick={() => copyText(application.guardianPhone)}
                    className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 -mx-1.5 font-semibold tabular-nums text-[#1769E8] transition-colors hover:bg-[#EAF2FF]"
                  >
                    {application.guardianPhone}
                    <Copy size={11} aria-hidden="true" />
                  </button>
                ) : (
                  <span className="text-[#64748B]/65">—</span>
                )}
              </dd>
            </div>
            <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-2.5">
              <dt className="text-[0.79rem] font-medium text-[#64748B]">Email</dt>
              <dd className="min-w-0">
                {application.guardianEmail ? (
                  <button
                    type="button"
                    onClick={() => copyText(application.guardianEmail)}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 -mx-1.5 font-semibold break-all text-[#1769E8] transition-colors hover:bg-[#EAF2FF]"
                  >
                    <span className="truncate">{application.guardianEmail}</span>
                    <Copy size={11} aria-hidden="true" className="shrink-0" />
                  </button>
                ) : (
                  <span className="text-[#64748B]/65">—</span>
                )}
              </dd>
            </div>
            <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-2.5">
              <dt className="text-[0.79rem] font-medium text-[#64748B]">Address</dt>
              <dd className={cn("font-semibold text-[#15264B] wrap-break-word", !application.address && "font-normal text-[#64748B]/65")}>
                {application.address || "—"}
              </dd>
            </div>
            {application.permanentAddress && (
              <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-2.5">
                <dt className="text-[0.79rem] font-medium text-[#64748B]">Permanent</dt>
                <dd className="font-semibold text-[#15264B] wrap-break-word">{application.permanentAddress}</dd>
              </div>
            )}
            {application.previousSchool && (
              <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-2.5">
                <dt className="text-[0.79rem] font-medium text-[#64748B]">Prev. school</dt>
                <dd className="font-semibold text-[#15264B] wrap-break-word">{application.previousSchool}</dd>
              </div>
            )}
            {application.notes && (
              <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-2.5">
                <dt className="text-[0.79rem] font-medium text-[#64748B]">Notes</dt>
                <dd className="font-semibold text-[#15264B] wrap-break-word">{application.notes}</dd>
              </div>
            )}
          </dl>
        </div>
      </div>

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
      <DocumentChecklist
        key={`docs-${application.id}`}
        token={token}
        applicationId={application.id}
        canReview={canDecide}
      />
      <ReviewRecord
        key={`${application.id}-${canReview}-${canIssueCode}`}
        canReview={canReview}
        canIssueCode={canIssueCode}
        token={token}
        application={application}
      />
      {canDecide && !isEnrolled && application.status !== "withdrawn" && (
        <section
          aria-labelledby="review-decision-heading"
          className="space-y-3 rounded-[18px] border border-[#E2E8F0] bg-white p-[18px] shadow-xs"
        >
          <h3
            id="review-decision-heading"
            className="text-xs font-bold tracking-wider uppercase text-[#64748B]"
          >
            Review &amp; status
          </h3>
          <label className="grid gap-1 text-xs font-semibold text-[#15264B]">
            Decision reason or missing items
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-sm font-normal outline-none focus:border-[#1769E8] focus:bg-white focus:ring-2 focus:ring-[#1769E8]/15"
            />
          </label>
          {canReview && (
            <label className="grid gap-1 text-xs font-semibold text-[#15264B]">
              Test or interview time
              <input
                type="datetime-local"
                value={testAt}
                onChange={(event) => setTestAt(event.target.value)}
                className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-sm font-normal outline-none focus:border-[#1769E8] focus:bg-white focus:ring-2 focus:ring-[#1769E8]/15"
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
        <section
          aria-labelledby="enrol-applicant-heading"
          className="space-y-3 rounded-[18px] border border-[#E2E8F0] bg-white p-[18px] shadow-xs"
        >
          <h3
            id="enrol-applicant-heading"
            className="text-xs font-bold tracking-wider uppercase text-[#64748B]"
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
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInBusy, setWalkInBusy] = useState(false);
  const [walkInError, setWalkInError] = useState("");
  const walkInKey = useRef(crypto.randomUUID());

  async function handleWalkInSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    setWalkInBusy(true);
    setWalkInError("");
    try {
      const result = await apiRequest("/api/v1/admissions/walk-in", {
        token,
        method: "POST",
        body: JSON.stringify({ ...fields, submissionKey: walkInKey.current }),
      });
      walkInKey.current = crypto.randomUUID();
      form.reset();
      setWalkInOpen(false);
      if (result.application) {
        openApplication(result.application);
        setQuery("");
        setStatusFilter("all");
        setChannel("");
        setIntake("");
        setMissing(false);
      }
      setAttempt((value) => value + 1);
      setFeedback({
        kind: "success",
        message: `Walk-in recorded · ${result.application?.applicationReference ?? ""}`,
      });
    } catch (err) {
      setWalkInError(err.message || "Could not record walk-in application.");
    } finally {
      setWalkInBusy(false);
    }
  }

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
  const enrolledCount = applications.filter((item) => item.status === "enrolled").length;
  const hasActiveFilters = Boolean(query || statusFilter !== "all" || missing || channel || intake);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admissions"
        context={`${applications.length} total · ${pendingCount} awaiting decision or enrolment`}
        description="Manage admissions, applications, and enrollment details."
        actions={
          <>
            <a
              href={`${import.meta.env.BASE_URL}admission`}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                buttonVariants({ variant: "default" }),
                "h-9.5 gap-1.5 rounded-full bg-[#1769E8] px-4 text-[0.84rem] font-bold text-white shadow-xs hover:bg-[#1255C2]",
              )}
            >
              <ExternalLink size={15} aria-hidden="true" />
              Public form
            </a>
            {canIntake && (
              <Button
                type="button"
                onClick={() => {
                  setWalkInError("");
                  setWalkInOpen(true);
                }}
                className="h-9.5 gap-1.5 rounded-full bg-[#08A66C] px-4 text-[0.84rem] font-bold text-white shadow-xs hover:bg-[#068A59]"
              >
                <Plus size={16} aria-hidden="true" />
                Record walk-in
              </Button>
            )}
          </>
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

      {/* Tab Bar + Inline KPI Chips Strip (single horizontal row on wide screens) */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div
          className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border/60 bg-muted p-1"
          role="tablist"
          aria-label="Admissions workspace sections"
        >
          {[
            { id: "applications", label: "Applications", icon: UserCheck, count: applications.length },
            { id: "inquiries", label: "Inquiries CRM", icon: MessageSquare },
            { id: "seats", label: "Seats & waitlist", icon: UsersRound },
          ].map(({ id: tabId, label, icon: Icon, count }) => {
            const active = crmTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCrmTab(tabId)}
                className={cn(
                  "inline-flex h-[36px] shrink-0 items-center gap-2 rounded-xl px-4 text-[0.835rem] font-bold whitespace-nowrap transition-all duration-150",
                  active
                    ? "bg-[#1769E8] text-white shadow-xs"
                    : "text-[#0B1F49] hover:bg-[#EAF2FF] hover:text-[#1769E8]",
                )}
              >
                <Icon size={15} aria-hidden="true" />
                {label}
                {typeof count === "number" && (
                  <span
                    className={cn(
                      "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[0.72rem] font-extrabold tabular-nums",
                      active ? "bg-white/25 text-white" : "bg-[#EAF2FF] text-[#1769E8]",
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5" aria-label="Admissions metrics">
          <div className="inline-flex h-[36px] items-center gap-2 rounded-full bg-[#0B1F49] px-4 text-[0.78rem] font-semibold text-white shadow-2xs">
            <span aria-hidden="true" className="size-[7px] rounded-full bg-[#93C5FD]" />
            Total Applications
            <span className="text-[0.84rem] font-extrabold tabular-nums">{applications.length}</span>
          </div>
          <div className="inline-flex h-[36px] items-center gap-2 rounded-full bg-[#F08A16] px-4 text-[0.78rem] font-semibold text-white shadow-2xs">
            <span aria-hidden="true" className="size-[7px] rounded-full bg-white" />
            Awaiting Decision / Enrolment
            <span className="text-[0.84rem] font-extrabold tabular-nums">{pendingCount}</span>
          </div>
          <div className="inline-flex h-[36px] items-center gap-2 rounded-full bg-[#08A66C] px-4 text-[0.78rem] font-semibold text-white shadow-2xs">
            <span aria-hidden="true" className="size-[7px] rounded-full bg-white" />
            Enrolled
            <span className="text-[0.84rem] font-extrabold tabular-nums">{enrolledCount}</span>
          </div>
        </div>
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
          {isAdmin && (
            <IntakeTools
              canIntake={false}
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

          {/* Master-Detail Workspace Grid */}
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(290px,340px)_minmax(0,1fr)]">
            {/* LEFT PANE: Applications Queue */}
            <aside
              aria-label="Applications queue"
              className="flex min-h-0 max-h-[460px] flex-col overflow-hidden rounded-2xl border border-[#CBD5E1] border-t-4 border-t-[#1769E8] bg-white shadow-[0_3px_14px_rgba(11,31,73,0.06)] lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100dvh-5.5rem)]"
            >
              <div className="flex shrink-0 flex-col gap-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 pt-4 pb-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[0.95rem] font-extrabold tracking-tight text-[#0B1F49]">
                    Applications queue
                  </h2>
                  <span className="shrink-0 rounded-full bg-[#1769E8] px-2.5 py-0.5 text-[0.72rem] font-bold tabular-nums text-white shadow-2xs">
                    {visible.length} of {applications.length}
                  </span>
                </div>

                <label className="relative flex w-full items-center">
                  <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-3 text-[#64748B]" />
                  <input
                    type="search"
                    aria-label="Search applications"
                    placeholder="Reference, student, guardian, or phone"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    className="h-9 w-full rounded-xl border border-[#CBD5E1] bg-white pr-3 pl-8.5 text-[0.8rem] font-medium text-[#15264B] shadow-2xs outline-none transition-colors placeholder:font-normal placeholder:text-[#94A3B8] hover:border-[#94A3B8] focus:border-[#1769E8] focus:ring-3 focus:ring-[#1769E8]/15"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <SelectField
                    size="compact"
                    aria-label="Filter by application status"
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                    className="h-9 rounded-xl border-[#CBD5E1] bg-white text-[0.79rem] font-medium text-[#15264B] hover:border-[#1769E8]/60"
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

                  <SelectField
                    size="compact"
                    aria-label="Application channel"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value)}
                    className="h-9 rounded-xl border-[#CBD5E1] bg-white text-[0.79rem] font-medium text-[#15264B] hover:border-[#873BE8]/60"
                  >
                    <option value="">All channels</option>
                    <option value="walk_in">Walk-in</option>
                    <option value="online">Online</option>
                  </SelectField>

                  <SelectField
                    size="compact"
                    aria-label="Intake session"
                    value={intake}
                    onChange={(e) => setIntake(e.target.value)}
                    className="h-9 rounded-xl border-[#CBD5E1] bg-white text-[0.79rem] font-medium text-[#15264B] hover:border-[#08A66C]/60"
                  >
                    <option value="">All intakes</option>
                    {[...new Set(applications.map((a) => a.academicSession).filter(Boolean))].map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </SelectField>

                  <button
                    type="button"
                    aria-pressed={missing}
                    onClick={() => setMissing((v) => !v)}
                    className={cn(
                      "inline-flex h-9 w-full min-w-0 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[0.79rem] font-semibold shadow-2xs transition-colors",
                      missing
                        ? "border-[#F08A16] bg-[#F08A16] text-white"
                        : "border-[#CBD5E1] bg-white text-[#C25E00] hover:border-[#F08A16]/70 hover:bg-[#FFF7ED]",
                    )}
                  >
                    <AlertCircle size={13} aria-hidden="true" className="shrink-0" />
                    <span className="truncate">Missing items</span>
                  </button>
                </div>

                {hasActiveFilters && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        setStatusFilter("all");
                        setMissing(false);
                        setChannel("");
                        setIntake("");
                      }}
                      className="rounded-md px-2 py-0.5 text-[0.74rem] font-semibold text-[#1769E8] hover:bg-[#EAF2FF]"
                    >
                      Reset filters
                    </button>
                  </div>
                )}
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-2.5 overflow-x-hidden overflow-y-auto p-3">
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
                ) : !visible.length ? (
                  <div className="flex flex-col items-center gap-2.5 px-4 py-10 text-center text-[0.83rem] text-[#64748B]">
                    <Search size={24} className="text-[#CBD5E1]" aria-hidden="true" />
                    <p>
                      {applications.length
                        ? "No applications match the active filters."
                        : "No applications submitted yet."}
                    </p>
                    {applications.length > 0 && hasActiveFilters && (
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
                    )}
                  </div>
                ) : (
                  visible.map((application) => {
                    const isSelected = selectedApplication?.id === application.id;
                    const rowInitials = getInitials(application.studentName);
                    return (
                      <button
                        key={application.id}
                        type="button"
                        data-row-select
                        aria-pressed={isSelected}
                        disabled={Boolean(busyAction)}
                        onClick={() => openApplication(application)}
                        className={cn(
                          "relative flex w-full min-w-0 flex-col gap-2.5 overflow-hidden rounded-xl border px-3 py-3 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1769E8]",
                          isSelected
                            ? "border-[#1769E8]/45 bg-[#EAF2FF]/65 shadow-[0_2px_10px_-4px_rgba(23,105,232,0.22)]"
                            : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1] hover:bg-[#F8FAFC]",
                        )}
                      >
                        {isSelected && (
                          <span
                            aria-hidden="true"
                            className="absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-r bg-[#1769E8]"
                          />
                        )}
                        <div className="flex w-full min-w-0 items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <span
                              className={cn(
                                "grid size-8 shrink-0 place-items-center rounded-full text-[0.74rem] font-extrabold text-white",
                                isSelected ? "bg-[#1769E8]" : "bg-[#F08A16]",
                              )}
                            >
                              {rowInitials}
                            </span>
                            <span className="truncate text-[0.86rem] font-bold text-[#15264B]">
                              {application.studentName}
                            </span>
                          </div>
                          <div className="shrink-0">
                            <StatusBadge status={application.status} />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[0.71rem] tabular-nums text-[#64748B]">
                          <span className="font-mono font-semibold text-[#15264B]">
                            {application.applicationReference}
                          </span>
                          <span>·</span>
                          <span className="rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-[0.69rem] font-semibold text-[#0B1F49]">
                            {application.applyingClass}
                          </span>
                          <span>·</span>
                          <span>{formatShortDate(application.submittedAt)}</span>
                        </div>

                        <div className="flex min-w-0 items-center justify-between gap-2 border-t border-dashed border-[#E2E8F0] pt-2 text-[0.73rem] text-[#64748B]">
                          <span className="truncate">
                            {application.guardianName} ·{" "}
                            <span className="tabular-nums">{application.guardianPhone}</span>
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* RIGHT PANE: Applicant Detail Workspace */}
            <section
              aria-label="Applicant details and actions"
              className="min-w-0"
            >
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
            </section>
          </div>
        </>
      )}

      {walkInOpen && (
        <ModalDialog
          title="Record walk-in application"
          description="Fill in student, parent, and primary guardian details to create a new admission record."
          className="w-[min(60rem,calc(100%-2rem))]"
          onClose={() => !walkInBusy && setWalkInOpen(false)}
        >
          <form className="space-y-4" onSubmit={handleWalkInSubmit}>
            {walkInError && (
              <p role="alert" className="rounded-lg border border-[#B0435F]/40 bg-[#fcebef] px-3 py-2 text-xs font-medium text-[#8f2d3e]">
                {walkInError}
              </p>
            )}
            <AdmissionFormFields walkIn intakes={options?.intakes ?? []} disabled={walkInBusy} />
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button
                type="button"
                variant="outline"
                disabled={walkInBusy}
                onClick={() => setWalkInOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={walkInBusy}>
                {walkInBusy ? "Saving…" : "Save application"}
              </Button>
            </div>
          </form>
        </ModalDialog>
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
