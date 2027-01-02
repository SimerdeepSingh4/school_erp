import { ActionForm } from "@/features/students/StudentServices.jsx";
import { write } from "@/features/students/records.js";
import { Button } from "@/components/ui/button.jsx";
import { useEffect, useState } from "react";
import { apiRequest } from "@/api/client.js";
export function TeacherRoster({ token, records, session }) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const initial =
    today < session.startDate ? session.startDate : today > session.endDate ? session.endDate : today;
  const [section, setSection] = useState(records[0]?.id || "");
  const [date, setDate] = useState(initial);
  const [result, setResult] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    if (section && date)
      apiRequest(
        "/api/v1/teacher/sections/" +
          section +
          "/roster?" +
          new URLSearchParams({ academicSessionId: session.id, date }),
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
        });
    return () => controller.abort();
  }, [date, section, session.id, token, refresh]);
  return (
    <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#F08A16] bg-[#1769E8] px-5 py-3 text-white">
        <h2 className="text-base font-bold">Section roster</h2>
        <Button
          variant="outline"
          size="sm"
          className="rounded-full border-0 bg-white px-3.5 font-bold text-[#1769E8] hover:bg-[#EAF2FF]"
          onClick={() => {
            setResult(null);
            setRefresh((v) => v + 1);
          }}
        >
          Reload register
        </Button>
      </div>
      <div className="grid gap-3 p-4">
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-[#1769E8]">
            Section
            <select
              value={section}
              onChange={(e) => {
                setResult(null);
                setSection(e.target.value);
              }}
              className="h-9 min-w-[180px] rounded-lg border border-input bg-white px-3 text-sm font-semibold text-[#15264B]"
            >
              {records.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-[#1769E8]">
            Roster date
            <input
              type="date"
              min={session.startDate}
              max={session.endDate}
              value={date}
              onChange={(e) => {
                setResult(null);
                setDate(e.target.value);
              }}
              className="h-9 rounded-lg border border-input bg-white px-3 text-sm font-semibold text-[#15264B]"
            />
          </label>
        </div>
        {error && <p role="alert" className="rounded-xl border border-[#E5484D] bg-[#fcebef] px-3.5 py-2 text-sm font-semibold text-[#E5484D]">{error}</p>}
        {result &&
          (result.students.length ? (
            <Register
              key={section + date + result.revision}
              token={token}
              result={result}
              reload={() => setRefresh((v) => v + 1)}
            />
          ) : (
            <p className="rounded-xl bg-[#f4f7f7] p-4 text-sm text-[#64748B]">No students were enrolled on this date.</p>
          ))}
      </div>
    </section>
  );
}

function Register({ token, result, reload }) {
  const [key] = useState(() => crypto.randomUUID());
  return (
    <>
      <ActionForm
        title="Daily attendance"
        submit="Save attendance"
        onSave={async (fields) => {
          const marks = result.students
            .filter((s) => fields[s.placementId] && fields[s.placementId] !== s.mark)
            .map((s) => ({ placementId: s.placementId, mark: fields[s.placementId] }));
          if (!marks.length) throw Error("Select at least one changed mark.");
          await write(token, "/api/v1/academics/register", {
            sessionId: result.session.id,
            sectionId: result.section.id,
            date: result.date,
            revision: result.revision,
            operationId: key,
            marks,
            reason: fields.reason,
          });
          reload();
        }}
      >
        {result.students.map((s) => (
          <label key={s.placementId}>
            {s.displayName} · {s.admissionNumber}{" "}
            <select name={s.placementId} defaultValue={s.mark || ""}>
              <option value="" disabled={!!s.mark}>
                Unmarked
              </option>
              <option>present</option>
              <option>absent</option>
            </select>
          </label>
        ))}
        {!!result.revision && (
          <label>
            Correction reason <input required name="reason" />
          </label>
        )}
      </ActionForm>
      {result.students.map((s) => (
        <div key={s.placementId}>
          {s.displayName} · {s.admissionNumber} · {s.mark || "Unmarked"}
          <ActionForm
            title="Submit progression recommendation"
            onSave={async (f) => {
              await write(token, "/api/v1/progression/recommendations", { ...f, enrolmentId: s.enrolmentId });
            }}
          >
            <label>
              Recommendation{" "}
              <select name="decision">
                <option>promote</option>
                <option>retain</option>
              </select>
            </label>
            <label>
              Assessment evidence <textarea required name="evidence" />
            </label>
          </ActionForm>
        </div>
      ))}
    </>
  );
}
