import { useEffect, useRef, useState } from "react";
import { ChevronDown, Clock } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { AdmissionFormFields } from "./AdmissionFormFields.jsx";
import { Button } from "@/components/ui/button.jsx";
import { cn } from "@/lib/utils.js";

const base = "/api/v1/admissions";
export function IntakeTools({ token, options, isAdmin, canIntake, onSaved }) {
  const [feedback, setFeedback] = useState("");
  const [intakes, setIntakes] = useState([]);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(crypto.randomUUID());
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(base + "/intakes", { token, signal: controller.signal })
      .then((data) => setIntakes(data.intakes))
      .catch((error) => {
        if (!controller.signal.aborted) setFeedback(error.message);
      });
    return () => controller.abort();
  }, [token, revision]);
  async function save(event, walkIn) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const payload = walkIn
      ? { ...fields, submissionKey: key.current }
      : {
          ...fields,
          open: !!fields.open,
          test: !!fields.test,
          payment: !!fields.payment,
          principal: !!fields.principal,
        };
    setBusy(true);
    try {
      const result = await apiRequest(base + (walkIn ? "/walk-in" : "/intakes"), {
        token,
        method: walkIn ? "POST" : "PUT",
        body: JSON.stringify(payload),
      });
      if (walkIn) {
        key.current = crypto.randomUUID();
        form.reset();
      }
      onSaved(walkIn ? result.application : null);
      if (!walkIn) setRevision((value) => value + 1);
      setFeedback(
        walkIn ? "Walk-in recorded · " + result.application.applicationReference : "Intake policy saved.",
      );
    } catch (error) {
      setFeedback(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="management space-y-3 overflow-hidden rounded-2xl border border-[#E2E8F0] border-t-[3px] border-t-[#1769E8] bg-white p-4 shadow-xs">
      {canIntake && (
        <details className="group rounded-xl border border-[#E2E8F0] bg-[#f4f9f9]/60">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm font-extrabold text-[#1769E8] transition-colors hover:bg-[#EAF2FF]">
            <span>Record walk-in application</span>
            <span className="rounded-full bg-[#1769E8] px-2.5 py-0.5 text-[11px] font-bold text-white group-open:bg-[#F08A16]">
              New Entry
            </span>
          </summary>
          <form className="space-y-4 border-t border-[#E2E8F0] bg-white p-4" onSubmit={(e) => save(e, true)}>
            <AdmissionFormFields walkIn intakes={intakes} disabled={busy} />
            <div className="flex justify-end border-t border-[#e5eded] pt-3">
              <Button
                type="submit"
                disabled={busy}
                className="h-10 rounded-full border-0 bg-[#1769E8] px-6 font-bold text-white shadow-xs hover:bg-[#F08A16]"
              >
                {busy ? "Recording…" : "Record application"}
              </Button>
            </div>
          </form>
        </details>
      )}
      {isAdmin && (
        <details>
          <summary>Manage admission intakes</summary>
          <p className="my-2 text-sm">
            After the first intake is configured, applications are accepted only for open classes within their
            intake dates.
          </p>
          <div className="flex gap-2 flex-wrap">
            {intakes.map((row) => (
              <Button
                key={row.session_id + "-" + row.class_id}
                variant="outline"
                onClick={() => setSelected(row)}
              >
                {row.session} · {row.class} · {row.is_open ? "Open" : "Closed"}
              </Button>
            ))}
            <Button variant="outline" onClick={() => setSelected(null)}>
              New intake
            </Button>
          </div>
          <form
            key={selected ? selected.session_id + "-" + selected.class_id : "new"}
            className="grid gap-3 mt-3 sm:grid-cols-2"
            onSubmit={(e) => save(e, false)}
          >
            <label>
              Session{" "}
              <select required name="sessionId" defaultValue={selected?.session_id}>
                {options?.sessions
                  .filter((s) => s.status !== "closed")
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Eligible class{" "}
              <select required name="classId" defaultValue={selected?.class_id}>
                {options?.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Opens on <input required type="date" name="opensOn" defaultValue={selected?.opens_on} />
            </label>
            <label>
              Closes on <input required type="date" name="closesOn" defaultValue={selected?.closes_on} />
            </label>
            <label>
              Required documents{" "}
              <input name="documents" maxLength={1000} defaultValue={selected?.required_documents} />
            </label>
            {[
              ["open", "Accept applications", selected?.is_open ?? true],
              ["principal", "Separate Principal approval", selected?.principal_required],
              ["test", "Admissions test required", selected?.test_required],
              ["payment", "Verified payment required", selected?.payment_required],
            ].map(([name, label, value]) => (
              <label key={name}>
                <input type="checkbox" name={name} defaultChecked={value} /> {label}
              </label>
            ))}
            <p className="text-sm">
              Required payments and protected documents block enrolment until verification is available.
            </p>
            <Button type="submit" disabled={busy}>
              Save intake policy
            </Button>
          </form>
        </details>
      )}
      {feedback && <p role="status">{feedback}</p>}
    </section>
  );
}

export function ReviewRecord({ token, application, canReview, canIssueCode }) {
  const [data, setData] = useState(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [verified, setVerified] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(base + "/applications/" + application.id + "/review", { token, signal: controller.signal })
      .then(setData)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [token, application.id, application.updatedAt]);
  async function issue() {
    try {
      const r = await apiRequest(base + "/applications/" + application.id + "/status-access", {
        token,
        method: "POST",
        body: JSON.stringify({ verified }),
      });
      setCode(r.code);
    } catch (e) {
      setError(e.message);
    }
  }
  const eventCount = data?.history?.length ?? 0;
  return (
    <section className="overflow-hidden rounded-[18px] border border-[#d5e0e0] bg-white shadow-xs">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-[#f6f9f9]"
      >
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-[#e8f0f6] text-[#1E4D6B]">
            <Clock size={16} />
          </span>
          <h3 className="text-[0.93rem] font-bold tracking-tight text-[#142020]">Application history</h3>
          {data && (
            <span className="rounded-full bg-[#eef3f3] px-2.5 py-0.5 text-[0.74rem] font-semibold tabular-nums text-[#4c5e5e]">
              {eventCount} {eventCount === 1 ? "event" : "events"}
            </span>
          )}
        </div>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={cn("shrink-0 text-[#4c5e5e] transition-transform duration-200", open && "rotate-180")}
        />
      </button>
      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-[240ms] ease-[cubic-bezier(0.2,0.8,0.2,1)]",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">
          <div className="space-y-3 border-t border-[#e8efef] px-[18px] py-4 text-sm">
            <div className="flex flex-wrap gap-2 text-xs text-[#4c5e5e]">
              <span className="rounded-full border border-[#d5e0e0] bg-[#f4f7f7] px-2.5 py-0.5 font-medium">
                Channel · {application.channel === "walk_in" ? "Walk-in" : "Online"}
              </span>
              {application.testAt && (
                <span className="rounded-full border border-[#1E4D6B]/25 bg-[#e8f0f6] px-2.5 py-0.5 font-medium text-[#1E4D6B]">
                  Test · {new Date(application.testAt).toLocaleString()}
                </span>
              )}
              {application.missingItems && (
                <span className="rounded-full border border-[#8f4700]/25 bg-[#fff4d6] px-2.5 py-0.5 font-medium text-[#8f4700]">
                  Missing · {application.missingItems}
                </span>
              )}
            </div>
            {data && (
              <>
                {canReview && data.matches && (
                  <div className="rounded-xl border border-[#d5e0e0] bg-[#f6f9f9] p-3 text-xs">
                    <h4 className="font-bold text-[#142020]">Possible duplicate records</h4>
                    {data.matches.length ? (
                      <ul className="mt-1 space-y-1 text-[#4c5e5e]">
                        {data.matches.map((m) => (
                          <li key={m.reference}>
                            {m.kind} · <span className="font-mono font-semibold">{m.reference}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-[#4c5e5e]">No matching name and birth date.</p>
                    )}
                  </div>
                )}
                {data.history.length > 0 && (
                  <div className="relative space-y-3 pl-5 before:absolute before:top-2 before:bottom-2 before:left-[4px] before:w-[2px] before:bg-[#d5e0e0]">
                    {data.history.map((h, i) => (
                      <div key={i} className="relative">
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 -left-[20px] size-2.5 rounded-full border-2 border-white bg-[#057878] ring-2 ring-[#057878]/20"
                        />
                        <p className="text-[0.83rem] font-semibold text-[#142020]">
                          {h.metadata.previous ? `${h.metadata.previous} → ` : ""}
                          {h.metadata.status || "Status access issued"}
                          {h.metadata.reason ? ` · ${h.metadata.reason}` : ""}
                        </p>
                        <p className="text-[0.74rem] tabular-nums text-[#4c5e5e]">
                          {new Date(h.created_at).toLocaleString()} · {h.actor || "Public applicant"}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
            {canIssueCode && (
              <div className="flex flex-wrap items-center gap-3 border-t border-[#eef3f3] pt-3 text-xs">
                <label className="flex items-center gap-2 font-medium text-[#142020]">
                  <input type="checkbox" className="accent-[#057878]" checked={verified} onChange={(e) => setVerified(e.target.checked)} />
                  I verified the applicant’s contact in person.
                </label>
                <Button type="button" size="sm" variant="outline" disabled={!verified} onClick={issue}>
                  Issue private status code
                </Button>
              </div>
            )}
            {code && (
              <p className="rounded-lg border border-[#057878]/25 bg-[#e4f2f2] px-3 py-2 text-xs text-[#057878]">
                Give this code to the verified contact. Valid for seven days. <code className="font-mono font-bold">{code}</code>
              </p>
            )}
            {error && <p role="alert" className="text-xs font-medium text-[#8f2d3e]">{error}</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
