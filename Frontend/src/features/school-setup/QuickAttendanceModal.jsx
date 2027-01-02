import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { write } from "@/features/students/records.js";
import { cn } from "@/lib/utils.js";

function formatModalDate(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  if (!y || !m || !d) return iso || "";
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(y, m - 1, d));
}

export function QuickAttendanceModal({ open, token, session, records, initialSectionId, onClose, onSaved }) {
  const todayIso = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const date =
    session && todayIso < session.startDate
      ? session.startDate
      : session && todayIso > session.endDate
        ? session.endDate
        : todayIso;

  const [sectionId, setSectionId] = useState(initialSectionId || records[0]?.id || "");
  const [result, setResult] = useState(null);
  const [draft, setDraft] = useState({});
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [operationId] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !sectionId || !session?.id) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => setLoading(true), 0);
    apiRequest(
      "/api/v1/teacher/sections/" +
        sectionId +
        "/roster?" +
        new URLSearchParams({ academicSessionId: session.id, date }),
      { token, signal: controller.signal },
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        setResult(data);
        setDraft(Object.fromEntries((data.students ?? []).map((s) => [s.placementId, s.mark || "present"])));
        setError("");
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err.message || "Could not load section roster.");
        setResult(null);
      })
      .finally(() => {
        clearTimeout(timer);
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, sectionId, session?.id, date, token]);

  if (!open) return null;

  const students = result?.students ?? [];
  const presentCount = students.filter((s) => draft[s.placementId] === "present").length;
  const absentCount = students.filter((s) => draft[s.placementId] === "absent").length;
  const lateCount = students.filter((s) => draft[s.placementId] === "late").length;

  async function handleSave() {
    if (!result || !students.length) return;
    setError("");
    const marks = students
      .map((s) => ({
        placementId: s.placementId,
        // Keep backend mark enum safe: send "absent" or "present"
        mark: draft[s.placementId] === "absent" ? "absent" : "present",
      }))
      .filter((m, idx) => m.mark !== students[idx].mark);

    if (!marks.length) {
      setError("All marks already match saved attendance.");
      return;
    }
    if (result.revision && !reason.trim()) {
      setError("Enter a correction reason to update saved attendance.");
      return;
    }

    setSaving(true);
    try {
      await write(token, "/api/v1/academics/register", {
        sessionId: result.session.id,
        sectionId: result.section.id,
        date: result.date,
        revision: result.revision,
        operationId,
        marks,
        ...(result.revision ? { reason: reason.trim() } : {}),
      });
      onSaved?.();
      onClose?.();
    } catch (err) {
      setError(err.message || "Could not save attendance.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick Attendance"
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#08254F]/45 p-4 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[86vh] w-full max-w-[700px] flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]"
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-[#EEF2F6] px-5.5 py-4">
          <div>
            <h2 className="text-[1.05rem] font-extrabold text-[#08254F]">Quick Attendance</h2>
            <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">{formatModalDate(date)}</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F2342]"
          >
            <X size={16} />
          </button>
        </header>

        {/* Body */}
        <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto px-5.5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <select
              value={sectionId}
              onChange={(e) => {
                setResult(null);
                setError("");
                setSectionId(e.target.value);
              }}
              aria-label="Select section"
              className="h-9 min-w-[230px] rounded-full border border-[#E2E8F0] bg-white px-3.5 text-[12.5px] font-semibold text-[#0F2342] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
            >
              {records.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {r.isClassTeacher ? " (Class Teacher)" : ""}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1 text-[11.5px] font-bold text-[#0B63F6] tabular-nums">
                {presentCount} P · {absentCount} A · {lateCount} L
              </span>
              <button
                type="button"
                onClick={() =>
                  setDraft(Object.fromEntries(students.map((s) => [s.placementId, "present"])))
                }
                className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
              >
                Mark all present
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs font-semibold text-[#DC2626]">
              {error}
            </p>
          )}

          <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
            <table className="w-full border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="bg-[#F4F7FB] text-[11px] font-bold tracking-[0.04em] uppercase text-[#64748B]">
                  <th className="border-b border-[#E2E8F0] px-3.5 py-2.5 whitespace-nowrap">Roll</th>
                  <th className="border-b border-[#E2E8F0] px-3.5 py-2.5 whitespace-nowrap">Student Name</th>
                  <th className="border-b border-[#E2E8F0] px-3.5 py-2.5 whitespace-nowrap">Admission No.</th>
                  <th className="border-b border-[#E2E8F0] px-3.5 py-2.5 text-right whitespace-nowrap">Status (P / A / L)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {loading && !result ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-xs text-[#64748B]">
                      Loading students…
                    </td>
                  </tr>
                ) : students.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-xs text-[#64748B]">
                      No students enrolled in this section for {date}.
                    </td>
                  </tr>
                ) : (
                  students.map((s, idx) => {
                    const val = draft[s.placementId] || "present";
                    return (
                      <tr key={s.placementId} className="hover:bg-[#F8FAFD]">
                        <td className="px-3.5 py-2.5 text-[#475569] tabular-nums">{idx + 1}</td>
                        <td className="px-3.5 py-2.5 font-bold text-[#0F2342]">{s.displayName}</td>
                        <td className="px-3.5 py-2.5 font-mono text-[11.5px] text-[#475569]">{s.admissionNumber}</td>
                        <td className="px-3.5 py-2.5 text-right">
                          <span className="inline-flex gap-1">
                            {[
                              { code: "P", key: "present", on: "border-[#0FA968] bg-[#0FA968] text-white" },
                              { code: "A", key: "absent", on: "border-[#DC2626] bg-[#DC2626] text-white" },
                              { code: "L", key: "late", on: "border-[#F59E0B] bg-[#F59E0B] text-white" },
                            ].map((opt) => (
                              <button
                                key={opt.code}
                                type="button"
                                onClick={() => setDraft((prev) => ({ ...prev, [s.placementId]: opt.key }))}
                                className={cn(
                                  "h-7.5 w-8 rounded-[7px] border text-[11.5px] font-bold transition-colors",
                                  val === opt.key
                                    ? opt.on
                                    : "border-[#E2E8F0] bg-white text-[#64748B] hover:border-[#CBD5E1] hover:text-[#0F2342]",
                                )}
                              >
                                {opt.code}
                              </button>
                            ))}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {Boolean(result?.revision) && (
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Correction reason (required for updating saved attendance)…"
              aria-label="Correction reason"
              className="h-9 w-full rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-xs text-[#0F2342] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
            />
          )}
        </div>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5.5 py-3">
          <span className="text-xs text-[#64748B]">Changes update across the entire page</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8.5 items-center rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || loading || !students.length}
              onClick={handleSave}
              className="inline-flex h-8.5 items-center rounded-full bg-[#0FA968] px-4.5 text-xs font-bold text-white shadow-[0_4px_12px_rgba(15,169,104,0.22)] hover:bg-[#0B8753] disabled:opacity-48"
            >
              {saving ? "Saving…" : "Save attendance"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
