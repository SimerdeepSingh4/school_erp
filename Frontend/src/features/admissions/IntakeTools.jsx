import { useEffect, useRef, useState } from "react";
import { apiRequest } from "@/api/client.js";
import { AdmissionFormFields } from "./AdmissionFormFields.jsx";
import { Button } from "@/components/ui/button.jsx";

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
  return (
    <details className="rounded-lg border p-3">
      <summary>Application history</summary>
      <p>Channel · {application.channel === "walk_in" ? "Walk-in" : "Online"}</p>
      {application.testAt && <p>Test · {new Date(application.testAt).toLocaleString()}</p>}
      {application.missingItems && <p>Missing · {application.missingItems}</p>}
      {data && (
        <>
          {canReview && data.matches && (
            <>
              <h3>Possible duplicate records</h3>
              {data.matches.length ? (
                data.matches.map((m) => (
                  <p key={m.reference}>
                    {m.kind} · {m.reference}
                  </p>
                ))
              ) : (
                <p>No matching name and birth date.</p>
              )}
            </>
          )}
          <h3>Decisions</h3>
          {data.history.map((h, i) => (
            <p key={i}>
              {new Date(h.created_at).toLocaleString()} · {h.actor || "Public applicant"} ·{" "}
              {h.metadata.previous} {h.metadata.status || "Status access issued"} {h.metadata.reason}
            </p>
          ))}
        </>
      )}
      {canIssueCode && (
        <>
          <label className="block">
            <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} /> I
            verified the applicant’s contact in person.
          </label>
          <Button type="button" disabled={!verified} onClick={issue}>
            Issue private status code
          </Button>
        </>
      )}
      {code && (
        <p>
          Give this code to the verified contact. Valid for seven days. <code>{code}</code>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
