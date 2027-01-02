import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { write } from "@/features/students/records.js";
import { cn } from "@/lib/utils.js";

function StatusBadge({ mark }) {
  if (mark === "present") {
    return (
      <span className="inline-flex items-center rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#047857]">
        Present
      </span>
    );
  }
  if (mark === "absent") {
    return (
      <span className="inline-flex items-center rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-0.5 text-[11px] font-bold text-[#DC2626]">
        Absent
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-bold text-[#B45309]">
      Unmarked
    </span>
  );
}

function categoryPillClass(cat) {
  if (cat === "Homework") return "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]";
  if (cat === "Behaviour") return "border-[#DDD6FE] bg-[#F3E8FF] text-[#6D28D9]";
  if (cat === "Reminder") return "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]";
  return "border-[#BFDBFE] bg-[#EFF6FF] text-[#0B63F6]";
}

function formatNoteDate(iso) {
  if (!iso) return "";
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(
    new Date(y, m - 1, d),
  );
}

function readStoredNotes(storageKey) {
  try {
    const raw = window.localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function TeacherRoster({ token, records, session, onOpenQuickAttendance }) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const initialDate =
    today < session.startDate ? session.startDate : today > session.endDate ? session.endDate : today;
  const storageKey = `school_erp_section_notes_${session?.id || "default"}`;

  const [section, setSection] = useState(records[0]?.id || "");
  const [dateFilter, setDateFilter] = useState("");
  const [activeTab, setActiveTab] = useState("notes");
  const [notes, setNotes] = useState(() => readStoredNotes(storageKey));

  const [result, setResult] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [addNoteOpen, setAddNoteOpen] = useState(false);
  const [noteDate, setNoteDate] = useState(initialDate);
  const [noteCat, setNoteCat] = useState("Lesson update");
  const [noteBody, setNoteBody] = useState("");

  const [progressionStudent, setProgressionStudent] = useState(null);
  const [progDecision, setProgDecision] = useState("promote");
  const [progEvidence, setProgEvidence] = useState("");
  const [progSaving, setProgSaving] = useState(false);
  const [progError, setProgError] = useState("");
  const [progSuccess, setProgSuccess] = useState("");

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(notes));
    } catch {
      // Ignore storage quota errors
    }
  }, [notes, storageKey]);

  useEffect(() => {
    if (!section || !initialDate || activeTab !== "roster") return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => setLoading(true), 0);
    apiRequest(
      "/api/v1/teacher/sections/" +
        section +
        "/roster?" +
        new URLSearchParams({ academicSessionId: session.id, date: dateFilter || initialDate }),
      { token, signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult(data);
          setError("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(e.message);
          setResult(null);
        }
      })
      .finally(() => {
        clearTimeout(timer);
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [activeTab, dateFilter, initialDate, section, session.id, token, refresh]);

  const currentRecord = records.find((r) => r.id === section) ?? records[0];
  const visibleNotes = notes
    .filter((n) => n.sectionId === section && (!dateFilter || n.date === dateFilter))
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

  function handleAddNote(e) {
    e.preventDefault();
    const body = noteBody.trim();
    if (!body || !section) return;
    setNotes((prev) => [
      { id: `note-${Date.now()}`, sectionId: section, date: noteDate || initialDate, cat: noteCat, body },
      ...prev,
    ]);
    setNoteBody("");
    setDateFilter("");
    setActiveTab("notes");
    setAddNoteOpen(false);
  }

  function handleDeleteNote(id) {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  }

  async function submitProgression(e) {
    e.preventDefault();
    if (!progressionStudent || !progEvidence.trim()) return;
    setProgSaving(true);
    setProgError("");
    try {
      await write(token, "/api/v1/progression/recommendations", {
        decision: progDecision,
        evidence: progEvidence.trim(),
        enrolmentId: progressionStudent.enrolmentId,
      });
      setProgSuccess(`Submitted ${progDecision} recommendation for ${progressionStudent.displayName}.`);
      setProgressionStudent(null);
      setProgEvidence("");
      setRefresh((v) => v + 1);
    } catch (err) {
      setProgError(err.message || "Could not submit recommendation.");
    } finally {
      setProgSaving(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-[#DCE8F8] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
      {/* Blue Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[#0B63F6] to-[#1372F2] px-5 py-4 text-white">
        <div>
          <h2 className="text-base font-extrabold text-white">Section notes &amp; roster</h2>
          <p className="mt-0.5 text-xs text-white/88">
            {currentRecord
              ? `${currentRecord.name} · ${currentRecord.isClassTeacher ? "Class Teacher" : "Subject"}`
              : "Select a section"}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Notes or roster view"
          className="inline-flex rounded-full border border-white/25 bg-white/18 p-[3px]"
        >
          {[
            { id: "notes", label: "Notes" },
            { id: "roster", label: "Roster" },
          ].map(({ id, label }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={cn(
                  "h-7 rounded-full px-3 text-xs font-semibold transition-all",
                  active ? "bg-white text-[#0B63F6] shadow-[0_1px_3px_rgba(15,35,66,0.1)]" : "text-white/88 hover:text-white",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <select
            value={section}
            onChange={(e) => {
              setResult(null);
              setSection(e.target.value);
              setProgSuccess("");
            }}
            aria-label="Select section"
            className="h-9 min-w-[210px] rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[12.5px] font-medium text-[#0F2342] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
          >
            {records.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.isClassTeacher ? " (Class Teacher)" : ""}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
            className="h-9 w-[152px] rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[12.5px] text-[#0F2342] tabular-nums focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
          />

          <button
            type="button"
            onClick={() => setDateFilter("")}
            className="rounded-md px-1.5 py-1 text-xs font-semibold text-[#0B63F6] hover:bg-[#EFF6FF]"
          >
            All dates
          </button>
        </div>

        {activeTab === "notes" ? (
          <button
            type="button"
            onClick={() => {
              setNoteDate(dateFilter || initialDate);
              setNoteBody("");
              setAddNoteOpen(true);
            }}
            className="inline-flex h-8.5 items-center justify-center gap-1 rounded-full bg-[#0B63F6] px-4 text-xs font-bold whitespace-nowrap text-white shadow-[0_4px_12px_rgba(11,99,246,0.22)] transition-colors hover:bg-[#0850CA]"
          >
            <Plus size={14} aria-hidden="true" />
            Add note
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpenQuickAttendance?.(section)}
            className="inline-flex h-8.5 items-center justify-center rounded-full bg-[#0B63F6] px-4 text-xs font-bold whitespace-nowrap text-white shadow-[0_4px_12px_rgba(11,99,246,0.22)] transition-colors hover:bg-[#0850CA]"
          >
            Mark section attendance
          </button>
        )}
      </div>

      {/* Content */}
      <div className="p-4 sm:p-5">
        {progSuccess && (
          <p
            role="status"
            className="mb-3 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 text-xs font-semibold text-[#047857]"
          >
            {progSuccess}
          </p>
        )}

        {activeTab === "notes" ? (
          visibleNotes.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 py-8 text-center">
              <p className="text-[13px] font-bold text-[#0F2342]">
                No notes recorded for {currentRecord?.name || "this section"}
                {dateFilter ? ` on ${formatNoteDate(dateFilter)}` : ""}.
              </p>
              <div className="flex gap-2">
                {dateFilter && (
                  <button
                    type="button"
                    onClick={() => setDateFilter("")}
                    className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                  >
                    Show all dates
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setNoteDate(dateFilter || initialDate);
                    setNoteBody("");
                    setAddNoteOpen(true);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-[#0B63F6] px-3.5 text-xs font-bold text-white hover:bg-[#0850CA]"
                >
                  <Plus size={13} /> Add first note
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {visibleNotes.map((n) => (
                <article
                  key={n.id}
                  className="flex flex-col gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-bold text-[#475569] tabular-nums">
                        {formatNoteDate(n.date)}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                          categoryPillClass(n.cat),
                        )}
                      >
                        {n.cat}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete note"
                      onClick={() => handleDeleteNote(n.id)}
                      className="grid size-6 place-items-center rounded-md text-[#94A3B8] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#0F2342]">{n.body}</p>
                </article>
              ))}
            </div>
          )
        ) : error ? (
          <p role="alert" className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#DC2626]">
            {error}
          </p>
        ) : loading && !result ? (
          <p className="py-8 text-center text-xs text-[#64748B]">Loading section roster…</p>
        ) : !result || result.students.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#64748B]">No students were enrolled on this date.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
            <table className="w-full border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="bg-[#F4F7FB] text-[11px] font-bold tracking-[0.04em] uppercase text-[#64748B]">
                  <th className="border-b border-[#E2E8F0] px-3.5 py-2.5 whitespace-nowrap">Roll</th>
                  <th className="border-b border-[#E2E8F0] px-3.5 py-2.5 whitespace-nowrap">Student Name</th>
                  <th className="border-b border-[#E2E8F0] px-3.5 py-2.5 whitespace-nowrap">Admission No.</th>
                  <th className="border-b border-[#E2E8F0] px-3.5 py-2.5 whitespace-nowrap">Today&apos;s Status</th>
                  <th className="border-b border-[#E2E8F0] px-3.5 py-2.5 text-right whitespace-nowrap">Quick Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {result.students.map((s, idx) => (
                  <tr key={s.placementId} className="hover:bg-[#F8FAFD]">
                    <td className="px-3.5 py-2.5 text-[#64748B] tabular-nums">{idx + 1}</td>
                    <td className="px-3.5 py-2.5 font-semibold text-[#0F2342]">{s.displayName}</td>
                    <td className="px-3.5 py-2.5 font-mono text-[11.5px] text-[#475569]">{s.admissionNumber}</td>
                    <td className="px-3.5 py-2.5">
                      <StatusBadge mark={s.mark} />
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenQuickAttendance?.(section)}
                        className="rounded-md px-2 py-0.5 text-xs font-semibold text-[#0B63F6] hover:bg-[#EFF6FF]"
                      >
                        Update
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProgressionStudent(s);
                          setProgDecision("promote");
                          setProgEvidence("");
                          setProgError("");
                        }}
                        className="ml-1 rounded-md px-2 py-0.5 text-xs font-semibold text-[#475569] hover:bg-[#F1F5F9]"
                      >
                        Recommend
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Note Modal */}
      {addNoteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add section note"
          onClick={() => setAddNoteOpen(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#08254F]/45 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-[480px] flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]"
          >
            <header className="flex items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-3.5">
              <h3 className="text-[15.5px] font-extrabold text-[#08254F]">Add section note</h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setAddNoteOpen(false)}
                className="grid size-7.5 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F2342]"
              >
                <X size={16} />
              </button>
            </header>

            <form onSubmit={handleAddNote}>
              <div className="space-y-3.5 p-5">
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#475569]">
                  Section
                  <select
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                    className="h-9.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-medium text-[#0F2342] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                  >
                    {records.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#475569]">
                    Date
                    <input
                      type="date"
                      required
                      value={noteDate}
                      onChange={(e) => setNoteDate(e.target.value)}
                      className="h-9.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[13px] text-[#0F2342] tabular-nums focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#475569]">
                    Category
                    <select
                      value={noteCat}
                      onChange={(e) => setNoteCat(e.target.value)}
                      className="h-9.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-medium text-[#0F2342] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                    >
                      <option value="Lesson update">Lesson update</option>
                      <option value="Homework">Homework</option>
                      <option value="Behaviour">Behaviour</option>
                      <option value="Reminder">Reminder</option>
                    </select>
                  </label>
                </div>

                <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#475569]">
                  Note *
                  <textarea
                    required
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Write lesson observation, homework, or reminder…"
                    className="min-h-[88px] rounded-[10px] border border-[#E2E8F0] bg-white px-3 py-2.5 text-[13px] text-[#0F2342] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                  />
                </label>
              </div>

              <footer className="flex justify-end gap-2 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
                <button
                  type="button"
                  onClick={() => setAddNoteOpen(false)}
                  className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex h-8 items-center rounded-full bg-[#0B63F6] px-4 text-xs font-bold text-white hover:bg-[#0850CA]"
                >
                  Save note
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* Progression Recommendation Modal */}
      {progressionStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Submit progression recommendation"
          onClick={() => setProgressionStudent(null)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#08254F]/45 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-[460px] flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]"
          >
            <header className="flex items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-3.5">
              <div>
                <h3 className="text-[15px] font-extrabold text-[#08254F]">Progression recommendation</h3>
                <p className="text-xs text-[#64748B]">
                  {progressionStudent.displayName} · {progressionStudent.admissionNumber}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setProgressionStudent(null)}
                className="grid size-7.5 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F2342]"
              >
                <X size={16} />
              </button>
            </header>

            <form onSubmit={submitProgression}>
              <div className="space-y-3.5 p-5">
                {progError && (
                  <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#DC2626]">
                    {progError}
                  </p>
                )}
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#475569]">
                  Recommendation
                  <select
                    value={progDecision}
                    onChange={(e) => setProgDecision(e.target.value)}
                    className="h-9.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-medium text-[#0F2342] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                  >
                    <option value="promote">Promote</option>
                    <option value="retain">Retain</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#475569]">
                  Assessment evidence *
                  <textarea
                    required
                    value={progEvidence}
                    onChange={(e) => setProgEvidence(e.target.value)}
                    placeholder="Summarize assessment results, attendance, and learning progress…"
                    className="min-h-[88px] rounded-[10px] border border-[#E2E8F0] bg-white px-3 py-2.5 text-[13px] text-[#0F2342] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                  />
                </label>
              </div>
              <footer className="flex justify-end gap-2 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
                <button
                  type="button"
                  onClick={() => setProgressionStudent(null)}
                  className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={progSaving}
                  className="inline-flex h-8 items-center rounded-full bg-[#0B63F6] px-4 text-xs font-bold text-white hover:bg-[#0850CA] disabled:opacity-50"
                >
                  {progSaving ? "Submitting…" : "Submit recommendation"}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
