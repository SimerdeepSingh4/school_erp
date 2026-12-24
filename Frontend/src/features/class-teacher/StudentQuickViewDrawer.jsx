import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mail, Phone, ShieldAlert, User, X } from "lucide-react";
import { fetchStudentQuickView } from "@/api/classTeacher.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, StatusPill } from "@/components/ui/workspace.jsx";

function markTone(mark) {
  if (mark === "present") return "success";
  if (mark === "absent") return "error";
  if (mark === "late") return "warning";
  return "muted";
}

function InfoRow({ label, value }) {
  if (!value) return null;
  return (
    <div className="flex justify-between gap-3 py-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

export function StudentQuickViewDrawer({ token, studentId, onClose, onMessageStudent }) {
  useEffect(() => {
    if (!studentId) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [studentId, onClose]);

  const query = useQuery({
    queryKey: ["student-quick-view", token, studentId],
    enabled: Boolean(token && studentId),
    queryFn: ({ signal }) => fetchStudentQuickView(token, studentId, signal),
  });

  if (!studentId) return null;

  const data = query.data;
  const medicalEntries = data?.medical ? Object.entries(data.medical).filter(([, v]) => Boolean(v)) : [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" role="dialog" aria-modal="true" aria-label="Student quick-view">
      <div className="flex h-full w-full max-w-2xl flex-col bg-card text-card-foreground shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold">
              {data?.basic?.fullName || "Student Profile Quick-View"}
            </h2>
            {data?.basic && (
              <p className="text-xs text-muted-foreground">
                {data.basic.admissionNumber} · {[data.basic.className, data.basic.sectionName].filter(Boolean).join(" · ")}
                {data.basic.rollNumber ? ` · Roll ${data.basic.rollNumber}` : ""}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {onMessageStudent && data?.basic && (
              <Button type="button" size="sm" variant="outline" onClick={() => onMessageStudent(data.basic.studentId)}>
                Message parent
              </Button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close student quick-view"
              className="rounded-lg p-1.5 hover:bg-muted"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {query.isError ? (
            <DataState kind="error" onRetry={query.refetch}>
              {query.error?.message || "Could not load student quick-view."}
            </DataState>
          ) : query.isPending ? (
            <DataState kind="loading">Loading student profile…</DataState>
          ) : (
            <>
              {/* A. Basic Information */}
              <section className="rounded-xl border border-border p-4">
                <div className="mb-3 flex items-center gap-3">
                  {data.basic.photoUrl ? (
                    <img
                      src={data.basic.photoUrl}
                      alt={data.basic.fullName}
                      className="size-12 rounded-full border object-cover"
                    />
                  ) : (
                    <span className="grid size-12 place-items-center rounded-full bg-accent text-accent-foreground">
                      <User size={20} />
                    </span>
                  )}
                  <div>
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      A. Basic Information
                    </h3>
                    <p className="font-semibold">{data.basic.fullName}</p>
                  </div>
                </div>
                <div className="divide-y divide-border/60">
                  <InfoRow label="Admission number" value={data.basic.admissionNumber} />
                  <InfoRow label="Class & section" value={[data.basic.className, data.basic.sectionName].filter(Boolean).join(" · ")} />
                  <InfoRow label="Roll number" value={data.basic.rollNumber || "—"} />
                  <InfoRow label="Date of birth" value={data.basic.dateOfBirth} />
                  <InfoRow label="Gender" value={data.basic.gender} />
                </div>
              </section>

              {/* B. Parent / Guardian Information */}
              <section className="rounded-xl border border-border p-4">
                <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  B. Parent / Guardian Information
                </h3>
                <div className="divide-y divide-border/60">
                  <InfoRow label="Father name" value={data.guardian.fatherName} />
                  <InfoRow label="Mother name" value={data.guardian.motherName} />
                  <InfoRow label="Primary guardian" value={data.guardian.primaryGuardianName} />
                  <InfoRow label="Relationship" value={data.guardian.relationship} />
                  <InfoRow label="Primary contact" value={data.guardian.primaryContactNumber} />
                  <InfoRow label="Alternate contact" value={data.guardian.alternateContactNumber} />
                  <InfoRow label="Parent email" value={data.guardian.parentEmail} />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {data.guardian.primaryContactNumber && (
                    <a
                      href={`tel:${data.guardian.primaryContactNumber}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
                    >
                      <Phone size={13} /> Call guardian
                    </a>
                  )}
                  {data.guardian.parentEmail && (
                    <a
                      href={`mailto:${data.guardian.parentEmail}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
                    >
                      <Mail size={13} /> Email guardian
                    </a>
                  )}
                </div>
              </section>

              {/* C. Medical and Emergency Information */}
              <section className="rounded-xl border border-border p-4">
                <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  <ShieldAlert size={14} /> C. Medical & Emergency Information
                </h3>
                {!medicalEntries.length ? (
                  <p className="text-sm text-muted-foreground">
                    No medical or emergency details are recorded for this student.
                  </p>
                ) : (
                  <div className="divide-y divide-border/60">
                    <InfoRow label="Blood group" value={data.medical.bloodGroup} />
                    <InfoRow label="Known medical conditions" value={data.medical.medicalConditions} />
                    <InfoRow label="Allergies" value={data.medical.allergies} />
                    <InfoRow label="Important medical notes" value={data.medical.medicalNotes} />
                    <InfoRow label="Emergency contact" value={data.medical.emergencyContactName} />
                    <InfoRow label="Emergency phone" value={data.medical.emergencyContactPhone} />
                    <InfoRow label="Emergency instructions" value={data.medical.emergencyInstructions} />
                  </div>
                )}
              </section>

              {/* D. Attendance Overview */}
              <section className="rounded-xl border border-border p-4">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  D. Attendance Overview
                </h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  <div className="rounded-lg bg-muted/50 p-2.5 text-center">
                    <p className="text-[11px] text-muted-foreground">Working days</p>
                    <p className="text-lg font-bold tabular-nums">{data.attendance.totalWorkingDays}</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-2.5 text-center">
                    <p className="text-[11px] text-muted-foreground">Present</p>
                    <p className="text-lg font-bold tabular-nums text-success">{data.attendance.presentDays}</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-2.5 text-center">
                    <p className="text-[11px] text-muted-foreground">Absent</p>
                    <p className="text-lg font-bold tabular-nums text-destructive">{data.attendance.absentDays}</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-2.5 text-center">
                    <p className="text-[11px] text-muted-foreground">Late</p>
                    <p className="text-lg font-bold tabular-nums text-warning">{data.attendance.lateDays}</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-2.5 text-center">
                    <p className="text-[11px] text-muted-foreground">Attendance %</p>
                    <p className="text-lg font-bold tabular-nums">
                      {data.attendance.percentage === null ? "—" : `${data.attendance.percentage}%`}
                    </p>
                  </div>
                </div>

                {data.attendance.monthlyTrend?.length > 0 && (
                  <div className="mt-3">
                    <p className="mb-1.5 text-xs font-semibold text-muted-foreground">Monthly trend</p>
                    <div className="flex flex-wrap gap-2">
                      {data.attendance.monthlyTrend.map((m) => (
                        <div key={m.month} className="rounded-md border border-border px-2.5 py-1 text-xs">
                          <span className="font-semibold">{m.month}</span>:{" "}
                          <span className="tabular-nums">{m.percentage}%</span>{" "}
                          <span className="text-muted-foreground">({m.present + m.late}/{m.total})</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {data.attendance.recentHistory?.length > 0 && (
                  <div className="mt-3">
                    <p className="mb-1.5 text-xs font-semibold text-muted-foreground">Recent attendance</p>
                    <div className="flex flex-wrap gap-1.5">
                      {data.attendance.recentHistory.map((item) => (
                        <span key={item.id} className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-xs">
                          <span className="tabular-nums">{item.date}</span>
                          <StatusPill tone={markTone(item.mark)}>{item.mark}</StatusPill>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* E. Teacher Remarks */}
              <section className="rounded-xl border border-border p-4">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  E. Teacher Remarks
                </h3>
                {!data.remarks?.length ? (
                  <p className="text-sm text-muted-foreground">No remarks recorded yet.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {data.remarks.map((remark) => (
                      <li key={remark.id} className="rounded-lg border border-border/80 p-3 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold">{remark.title}</span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusPill tone={remark.priority === "important" ? "warning" : "muted"}>
                              {remark.category}
                            </StatusPill>
                            <StatusPill tone={remark.visibility === "parent" ? "info" : "muted"}>
                              {remark.visibility === "parent" ? "Parent-visible" : "Internal"}
                            </StatusPill>
                            {remark.followUpRequired && (
                              <StatusPill tone={remark.followUpStatus === "completed" ? "success" : "warning"}>
                                Follow-up: {remark.followUpStatus}
                              </StatusPill>
                            )}
                          </div>
                        </div>
                        <p className="mt-1 text-xs text-foreground">{remark.description}</p>
                        <p className="mt-1.5 text-[11px] text-muted-foreground">
                          {remark.remarkDate} · By {remark.createdByName || "Class Teacher"}
                          {remark.followUpDate ? ` · Follow-up due ${remark.followUpDate}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
