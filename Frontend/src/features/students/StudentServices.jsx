import { useState } from "react";
import { Search, UsersRound, GraduationCap, FileCheck2 } from "lucide-react";
import { useRecords, write } from "./records.js";
import { Button } from "@/components/ui/button.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const base = "/api/v1/student-services";
export function ActionForm({ title, children, submit, onSave }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <details className="management rounded-xl border bg-card p-4">
      <summary className="cursor-pointer font-semibold">{title}</summary>
      <form
        className="grid gap-3 mt-3 max-w-2xl"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          setBusy(true);
          setMessage("");
          try {
            const feedback = await onSave(Object.fromEntries(new FormData(form)));
            setMessage(feedback || "Saved.");
            form.reset();
          } catch (error) {
            setMessage(error.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {children}
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : submit || title}
        </Button>
        {message && (
          <p role="status" className="break-words">
            {message}
          </p>
        )}
      </form>
    </details>
  );
}
export function ServicePolicyForm({ token, onSaved }) {
  const [revision, refresh] = useState(0);
  const policy = useRecords(base + "/policy", token, revision);
  if (policy.error) return <p role="alert">{policy.error}</p>;
  if (!policy.data) return null;
  return (
    <ActionForm
      key={revision}
      title="School service policies"
      onSave={async (f) => {
        await write(
          token,
          base + "/policy",
          {
            loan_limit: Number(f.limit),
            loan_days: Number(f.days),
            transfer_library_clearance: !!f.clearance,
            separate_promotion_approval: !!f.approval,
          },
          "PUT",
        );
        refresh((v) => v + 1);
        onSaved?.();
      }}
    >
      <label>
        Maximum books per student{" "}
        <input
          type="number"
          required
          name="limit"
          min="1"
          max="20"
          defaultValue={policy.data.loan_limit}
        />
      </label>
      <label>
        Loan period in days{" "}
        <input
          type="number"
          required
          name="days"
          min="1"
          max="180"
          defaultValue={policy.data.loan_days}
        />
      </label>
      <label>
        <input type="checkbox" name="clearance" defaultChecked={policy.data.transfer_library_clearance} />{" "}
        Require library clearance for transfer certificates
      </label>
      <label>
        <input type="checkbox" name="approval" defaultChecked={policy.data.separate_promotion_approval} />{" "}
        Require separate Principal approval for progression
      </label>
    </ActionForm>
  );
}
export function LibraryPage({ token, isAdmin, limits = [] }) {
  const [q, setQ] = useState("");
  const [revision, refresh] = useState(0);
  const list = useRecords(base + "/library?q=" + encodeURIComponent(q), token, revision);
  const changed = () => refresh((v) => v + 1);
  const canCatalogue = !limits.includes("library.catalogue");
  const canIssue = !limits.includes("library.issue");
  const canReturn = !limits.includes("library.return");
  return (
    <main className="management space-y-3">
      <PageHeader title="Library" />
      {isAdmin && <ServicePolicyForm token={token} onSaved={changed} />}
      {canCatalogue && (
        <ActionForm
          title="Register library copy"
          onSave={async (f) => {
            await write(token, base + "/library/copies", { ...f, referenceOnly: !!f.referenceOnly });
            changed();
          }}
        >
          {["title", "author", "accession"].map((field) => (
            <label key={field}>
              {field} <input required name={field} maxLength="200" />
            </label>
          ))}
          <label>
            <input type="checkbox" name="referenceOnly" /> Reference only
          </label>
        </ActionForm>
      )}
      <label>
        Search titles or accession numbers{" "}
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {list.error && <p role="alert">{list.error}</p>}
      {list.data?.copies.length === 0 && <p>No copies found.</p>}
      {list.data?.copies.map((copy) => (
        <article key={copy.id} className="rounded-lg border bg-card p-3">
          <b>{copy.title}</b> · {copy.author} · {copy.accession}
          {copy.loanId ? (
            canReturn ? (
              <ActionForm
                title={"Return from " + (copy.borrowerName || "student") + " · due " + copy.dueOn}
                submit="Confirm return"
                onSave={async () => {
                  await write(token, base + "/library/copies/" + encodeURIComponent(copy.id) + "/return", {});
                  changed();
                }}
              />
            ) : (
              <p>On loan to {copy.borrowerName || "student"} · due {copy.dueOn}</p>
            )
          ) : copy.referenceOnly ? (
            <p>Reference only</p>
          ) : canIssue ? (
            <ActionForm
              title="Issue copy"
              onSave={async (f) => {
                const res = await write(token, base + "/library/loans", {
                  copyId: copy.id,
                  admissionNumber: f.admissionNumber,
                });
                changed();
                return "Due " + (res?.loan?.dueOn ?? res?.dueOn ?? "");
              }}
            >
              <label>
                Student admission number <input required name="admissionNumber" />
              </label>
            </ActionForm>
          ) : (
            <p>Available for circulation</p>
          )}
        </article>
      ))}
    </main>
  );
}

function Certificate({ row }) {
  const s = row.snapshot;
  return (
    <details className="rounded border p-3">
      <summary>
        {row.kind} certificate #{row.id} · {new Date(row.issued_at).toLocaleDateString()}
      </summary>
      <article className="issued-certificate my-3">
        <h2>
          {s.school} · {row.kind} certificate
        </h2>
        <p>
          Issued to {s.full_name} · {s.admission_number}
        </p>
        <p>
          {s.session} · {s.class} · {s.section} · {s.status}
        </p>
        {s.outcome && (
          <p>
            Released outcome · {s.outcome.decision} · version {s.outcome.version}
          </p>
        )}
        <p>
          Issue #{row.id} · {new Date(row.issued_at).toLocaleDateString()}
        </p>
      </article>
      <Button
        onClick={(e) => {
          const article = e.currentTarget.previousElementSibling;
          article.setAttribute("data-print", "true");
          try {
            window.print();
          } finally {
            article.removeAttribute("data-print");
          }
        }}
      >
        Print issued copy
      </Button>
    </details>
  );
}
function StudentDetails({ student, token, options, changed, revision, permissions = [], limits = [] }) {
  const [issueKey, setIssueKey] = useState(() => crypto.randomUUID());
  const history = useRecords("/api/v1/students/" + student.studentId + "/placements", token, revision);
  const records = useRecords(base + "/students/" + student.studentId + "/records", token, revision);
  const recordsPath = base + "/students/" + student.studentId;
  const isRegistrar = permissions.includes("students.manage");
  const isPrincipal = permissions.includes("principal.overview");
  const isReadOnly = !isPrincipal && !isRegistrar;
  const canTransfer = isPrincipal && !limits.includes("students.transfer");
  const canWithdraw = isPrincipal && !limits.includes("students.withdraw");
  const canAccess = isPrincipal && !limits.includes("students.access");
  const canIssueCertificate = isRegistrar && !limits.includes("students.certificates");
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border-b-4 border-[#B8860B] bg-[#057878] p-4 text-white shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#FCE883] text-sm font-extrabold text-[#142020]">
              {student.name?.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "ST"}
            </span>
            <div className="min-w-0">
              <p className="text-[10.5px] font-bold tracking-wider text-[#FCE883] uppercase">Selected student</p>
              <h2 className="mt-0.5 truncate text-base font-bold text-white" title={student.name}>{student.name}</h2>
            </div>
          </div>
          <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${student.status === "active" ? "bg-[#FCE883] text-[#142020]" : "bg-[#B0435F] text-white"}`}>
            <span className={`size-1.5 rounded-full ${student.status === "active" ? "bg-[#057878]" : "bg-white"}`} />
            {student.status === "active" ? "Active" : "Inactive"}
          </span>
        </div>
      </div>

      <dl className="grid grid-cols-[minmax(0,1.65fr)_minmax(0,0.65fr)] gap-2.5 rounded-2xl border border-[#d5e0e0] bg-white p-3.5 text-sm shadow-xs">
        <div className="rounded-xl border border-[#d5e0e0] bg-[#f4f9f9] px-3 py-2">
          <dt className="text-[10.5px] font-bold tracking-wide text-[#057878] uppercase">Enrollment no.</dt>
          <dd className="mt-0.5 text-[13px] font-bold whitespace-nowrap tabular-nums text-[#142020]">{student.admissionNumber}</dd>
        </div>
        <div className="rounded-xl border border-[#d5e0e0] bg-[#f4f9f9] px-3 py-2">
          <dt className="text-[10.5px] font-bold tracking-wide text-[#8F6800] uppercase">Roll no.</dt>
          <dd className="mt-0.5 text-[13px] font-bold tabular-nums text-[#142020]">{student.rollNumber || "—"}</dd>
        </div>
        <div className="col-span-2 rounded-xl border border-[#d5e0e0] bg-[#f4f9f9] px-3 py-2">
          <dt className="text-[10.5px] font-bold tracking-wide text-[#1E4D6B] uppercase">Placement</dt>
          <dd className="mt-0.5 font-bold text-[#142020]">{student.session} · {student.class} {student.section}</dd>
        </div>
      </dl>

      {isReadOnly && (
        <p className="rounded-xl border border-[#1E4D6B]/25 bg-[#e8f0f6] px-3 py-2 text-xs font-semibold text-[#1E4D6B]">
          Read-only access. Student details and records cannot be changed from this account.
        </p>
      )}
      {(records.error || history.error) && <DataState kind="error">{records.error || history.error}</DataState>}
      <section className="overflow-hidden rounded-2xl border border-[#d5e0e0] bg-white shadow-xs">
        <h3 className="border-b-2 border-[#B8860B] bg-[#057878] px-3.5 py-2 text-[11px] font-bold tracking-wider text-white uppercase">
          Placement history
        </h3>
        {!history.data && !history.error ? <DataState kind="loading">Loading placement history…</DataState> : history.data?.placements?.length ? (
          <div className="divide-y divide-[#eef3f3]">
            {history.data.placements.map((p, index) => {
              const rawReason = String(p.reason || p.endReason || "Placement");
              const prettyReason = rawReason.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase());
              return (
                <div key={p.placementId ?? p.id ?? `${p.startsOn ?? ""}-${p.class ?? ""}-${p.section ?? ""}-${index}`} className="px-3.5 py-2.5 text-xs">
                  <p className="font-bold text-[#057878]">{[p.class, p.section].filter(Boolean).join(" ") || "Current placement"}</p>
                  <p className="mt-0.5 text-[#4c5e5e]">{p.startsOn} – {p.endsBefore || "Open"} · <span className="font-semibold text-[#8F6800]">{prettyReason}</span></p>
                </div>
              );
            })}
          </div>
        ) : history.data && <DataState>No placement history.</DataState>}
      </section>
      {student.status === "active" && (canTransfer || canWithdraw) && (
        <ActionForm
          title={canTransfer && canWithdraw ? "Transfer or withdraw" : canTransfer ? "Transfer student" : "Withdraw student"}
          onSave={async (f) => {
            const action = f.kind === "withdraw" ? "withdraw" : "transfer";
            const destSection = action === "transfer" && f.sectionId
              ? options?.sections?.find((s) => s.id === f.sectionId)
              : null;
            await write(
              token,
              "/api/v1/students/" + student.studentId + "/placement",
              {
                action,
                effectiveDate: f.date,
                reason: f.reason,
                placementId: student.placementId,
                ...(action === "transfer" && f.sectionId
                  ? { sectionId: f.sectionId, ...(destSection?.classId ? { classId: destSection.classId } : {}) }
                  : {}),
              },
              "PATCH",
            );
            changed();
          }}
        >
          <label>
            Action{" "}
            <select name="kind" defaultValue={canTransfer ? "transfer" : "withdraw"}>
              {canTransfer && <option value="transfer">Transfer</option>}
              {canWithdraw && <option value="withdraw">Withdraw</option>}
            </select>
          </label>
          {canTransfer && (
            <label>
              Destination for transfer{" "}
              <select name="sectionId">
                <option value="">Select section</option>
                {options?.sections
                  ?.filter((s) => s.academicSessionId === student.sessionId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {options.classes.find((c) => c.id === s.classId)?.name} · {s.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            Effective date <input type="date" name="date" required />
          </label>
          <label>
            Reason <input required name="reason" />
          </label>
        </ActionForm>
      )}
      {canAccess && (
        <ActionForm
          title="Verify guardian and issue invitation"
          onSave={async (f) => {
            const r = await write(token, recordsPath + "/guardians", { ...f, verified: !!f.verified });
            changed();
            return (
              "Give the verified guardian this private code for /activate within seven days. " + r.invitation
            );
          }}
        >
          <label>
            Email <input required type="email" name="email" />
          </label>
          <label>
            Relationship <input required name="relationship" />
          </label>
          <label>
            Access expires <input required type="date" name="expiresOn" />
          </label>
          <label>
            <input required type="checkbox" name="verified" /> Identity, contact and relationship verified
          </label>
        </ActionForm>
      )}
      {records.data?.guardians.map((g, index) => (
        <div key={g.id ?? g.email ?? index}>
          {g.email} · {g.relationship} ·{" "}
          {g.revoked_at
            ? "Revoked"
            : g.activated_at
              ? "Activated"
              : new Date(g.invitation_expires) < new Date()
                ? "Invitation expired"
                : "Awaiting activation"}{" "}
          · {g.access_scope} · expires {g.expires_on}
          {canAccess && !g.revoked_at && (
            <ActionForm
              title="Revoke guardian access"
              onSave={async () => {
                await write(token, base + "/guardian-links/" + g.id + "/revoke", {});
                changed();
              }}
            />
          )}
        </div>
      ))}
      {canIssueCertificate && (
        <ActionForm
          title="Issue certificate"
          onSave={async (f) => {
            await write(token, recordsPath + "/certificates", { kind: f.kind, issueKey });
            setIssueKey(crypto.randomUUID());
            changed();
          }}
        >
          <label>
            Certificate{" "}
            <select name="kind">
              <option>bonafide</option>
              <option>transfer</option>
              <option>academic</option>
            </select>
          </label>
        </ActionForm>
      )}
      {records.data?.certificates.map((row, index) => (
        <Certificate key={row.id ?? row.certificateNumber ?? index} row={row} />
      ))}
      {canAccess && (
        <>
          <ActionForm
            title="Invite student to the student portal"
            onSave={async (f) => {
              const result = await write(token, recordsPath + "/access", {
                email: f.email,
                verified: !!f.verified,
              });
              return "Private code for /activate, valid for seven days. " + result.invitation;
            }}
          >
            <label>
              Student email <input type="email" required name="email" />
            </label>
            <label>
              <input type="checkbox" required name="verified" /> I verified the student and their email. This
              replaces the previous student access link.
            </label>
          </ActionForm>
          <ActionForm
            title="Revoke student portal access"
            onSave={async () => {
              await write(token, recordsPath + "/access", {}, "DELETE");
            }}
          />
        </>
      )}
      <h3>Library history</h3>
      {records.data?.loans.length === 0 && <p>No loans recorded.</p>}
      {records.data?.loans.map((l, i) => (
        <p key={i}>
          {l.title} · {l.accession} · due {l.due_on} · {l.returned_at ? "Returned" : "On loan"}
        </p>
      ))}
    </div>
  );
}
export function StudentsPage({ token, onChanged, permissions = [], limits = [], initialStudent }) {
  const [term, setTerm] = useState(initialStudent?.admissionNumber || "");
  const [linkedId, setLinkedId] = useState(initialStudent?.id);
  const [id, setId] = useState("");
  const [statusTab, setStatusTab] = useState("all");
  const [revision, setRevision] = useState(0);
  const listQuery = linkedId ? "studentId=" + encodeURIComponent(linkedId) : "q=" + encodeURIComponent(term);
  const list = useRecords("/api/v1/students?" + listQuery, token, revision);
  function search(value) {
    setLinkedId(undefined);
    setTerm(value);
  }
  const canLoadManagementOptions = permissions.some((permission) => ["principal.overview", "admissions.manage", "students.manage"].includes(permission));
  const options = useRecords(
    canLoadManagementOptions ? "/api/v1/admissions/options" : "",
    token,
  );
  const allRows = list.data?.students || [];
  const activeCount = allRows.filter((record) => record.status === "active").length;
  const withdrawnCount = allRows.filter((record) => record.status === "withdrawn" || record.status === "transferred").length;
  const alumniCount = allRows.filter((record) => record.status === "graduated" || record.status === "alumni").length;
  const rows = allRows.filter((record) => {
    if (statusTab === "active") return record.status === "active";
    if (statusTab === "withdrawn") return record.status === "withdrawn" || record.status === "transferred";
    if (statusTab === "alumni") return record.status === "graduated" || record.status === "alumni";
    return true;
  });
  const student = rows.find((s) => s.studentId === id) || rows[0];
  const canImportPreview = permissions.includes("principal.overview") && !limits.includes("students.import_preview");
  return (
    <main className="management space-y-5">
      <PageHeader title="Student directory" />
      <div className="grid gap-3.5 sm:grid-cols-3">
        <div className="flex items-center gap-3.5 rounded-2xl bg-[#057878] p-4 text-white shadow-xs">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20 text-white"><UsersRound size={20} /></span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">Students</p>
            <p className="mt-0.5 text-2xl leading-tight font-extrabold tabular-nums">{rows.length}</p>
            <p className="text-xs text-white/80">matching directory records</p>
          </div>
        </div>
        <div className="flex items-center gap-3.5 rounded-2xl bg-[#1B6B4F] p-4 text-white shadow-xs">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20 text-white"><GraduationCap size={20} /></span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">Active</p>
            <p className="mt-0.5 text-2xl leading-tight font-extrabold tabular-nums">{activeCount}</p>
            <p className="text-xs text-white/80">current placements</p>
          </div>
        </div>
        <div className="flex items-center gap-3.5 rounded-2xl bg-[#B8860B] p-4 text-white shadow-xs">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20 text-white"><FileCheck2 size={20} /></span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">Selection</p>
            <p className="mt-0.5 text-2xl leading-tight font-extrabold tabular-nums">{student ? "1" : "0"}</p>
            <p className="text-xs text-white/80">record preview open</p>
          </div>
        </div>
      </div>
      {(list.error || options.error) && <DataState kind="error">{list.error || options.error}</DataState>}
      <WorkspaceColumns
        label="Student record details"
        detail={student ? (
          <StudentDetails
            key={student.studentId}
            token={token}
            student={student}
            options={options.data}
            revision={revision}
            permissions={permissions}
            limits={limits}
            changed={() => {
              setRevision((v) => v + 1);
              onChanged?.();
            }}
          />
        ) : !list.data && !list.error ? <DataState kind="loading">Loading student record…</DataState>
          : <DataState>{linkedId ? "Student record unavailable." : "Select a student to view placement and service records."}</DataState>}
      >
        <Panel
          title="Student roster"
          description={list.data ? `Showing ${rows.length} matching student${rows.length === 1 ? "" : "s"}` : "Loading student records"}
        >
          <div className="space-y-3 border-b border-[#d5e0e0] bg-[#f8fbfb] p-3.5">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Student archive status">
              {[
                { id: "all", label: `All (${allRows.length})` },
                { id: "active", label: `Active (${activeCount})` },
                { id: "withdrawn", label: `Withdrawn / TC (${withdrawnCount})` },
                { id: "alumni", label: `Alumni (${alumniCount})` },
              ].map((tabItem) => (
                <button
                  key={tabItem.id}
                  type="button"
                  role="tab"
                  aria-selected={statusTab === tabItem.id}
                  onClick={() => {
                    setStatusTab(tabItem.id);
                    setId("");
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                    statusTab === tabItem.id
                      ? "bg-[#057878] text-white shadow-2xs"
                      : "border border-[#d5e0e0] bg-white text-[#4c5e5e] hover:bg-[#e4f2f2] hover:text-[#057878]"
                  }`}
                >
                  {tabItem.label}
                </button>
              ))}
            </div>
            <label className="workspace-search min-w-44" htmlFor="student-directory-search">
              <Search size={16} aria-hidden="true" className="shrink-0 text-[#057878]" />
              <input
                id="student-directory-search"
                type="search"
                aria-label="Search students"
                placeholder="Name or admission number"
                value={term}
                onChange={(event) => search(event.target.value)}
                className="h-full min-w-0 w-full bg-transparent text-sm outline-none"
              />
            </label>
          </div>
          <WorkspaceTable
            caption="School students"
            columns={[{ label: "Student" }, { label: "Session" }, { label: "Class" }, { label: "Status" }]}
            empty={term ? "No students match this search." : "No student records available."}
            emptyAction={term || linkedId ? <Button type="button" size="sm" variant="outline" onClick={() => search("")}>Clear search</Button> : null}
          >
            {rows.map((record) => {
              const selected = student?.studentId === record.studentId;
              return (
                <tr key={record.studentId} className={selected ? "bg-accent" : "hover:bg-muted"}>
                  <td>
                    <button
                      type="button"
                      data-row-select
                      aria-pressed={selected}
                      onClick={() => setId(record.studentId)}
                      className="flex min-h-11 items-center gap-2.5 rounded text-left focus-visible:outline-2 focus-visible:outline-ring md:min-h-7"
                    >
                      <span className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ${selected ? "bg-rail text-rail-foreground" : "bg-accent text-accent-foreground"}`} aria-hidden="true">
                        {record.name?.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-semibold text-primary">{record.name}</span>
                        <span className="block text-xs text-muted-foreground tabular-nums">{record.admissionNumber}</span>
                      </span>
                    </button>
                  </td>
                  <td className="text-xs">{record.session}</td>
                  <td className="whitespace-nowrap text-xs font-semibold">{record.class} {record.section}</td>
                  <td><StatusPill tone={record.status === "active" ? "success" : record.status === "graduated" || record.status === "alumni" ? "info" : "warning"}>{record.status === "active" ? "Active" : record.status === "graduated" || record.status === "alumni" ? "Alumni" : record.status === "transferred" ? "Transferred" : "Withdrawn / TC"}</StatusPill></td>
                </tr>
              );
            })}
          </WorkspaceTable>
        </Panel>
        {canImportPreview && (
          <ActionForm
            title="Validate student import"
            submit="Check rows"
            onSave={async (f) => {
              const importRows = f.lines
                .split(/\r?\n/)
                .filter(Boolean)
                .map((line) => {
                  const [admissionNumber, name, sessionId, sectionId] = line.split("\t").map((value) => value.trim());
                  return { admissionNumber, name, sessionId, sectionId };
                });
              const result = await write(token, "/api/v1/students/import-preview", { rows: importRows });
              return result.rows
                .map((row, index) => "Row " + (index + 1) + " · " + (row.issues.join(", ") || "Valid"))
                .join(" | ");
            }}
          >
            <label>
              Paste tab-separated admission number, name, session ID and section ID{" "}
              <textarea required name="lines" />
            </label>
          </ActionForm>
        )}
      </WorkspaceColumns>
    </main>
  );
}
