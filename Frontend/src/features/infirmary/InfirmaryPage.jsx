import { useCallback, useEffect, useState } from "react";
import { HeartPulse, RefreshCw, Syringe } from "lucide-react";
import {
  addVaccinationRecord,
  createInfirmaryVisit,
  fetchHealthProfiles,
  fetchInfirmaryLookups,
  fetchInfirmarySummary,
  fetchInfirmaryVisits,
  markVisitParentNotified,
  saveHealthProfile,
} from "@/api/infirmary.api.js";
import { ModuleNavigation } from "@/components/layout/ModuleNavigation.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const inputCls = "h-9 rounded-md border border-input bg-background px-2.5 text-sm outline-none focus-visible:outline-2 focus-visible:outline-ring";

const VISIT_TONE = {
  routine: "info",
  illness: "warning",
  injury: "warning",
  emergency: "error",
};

function fmtTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function InfirmaryPage({ token, permissions = [] }) {
  const perms = new Set(Array.isArray(permissions) ? permissions : []);
  const canManageProfiles = perms.has("infirmary.profiles.manage") || perms.has("principal.overview") || perms.has("school.admin.manage");
  const canManageVisits = perms.has("infirmary.visits.manage") || perms.has("principal.overview") || perms.has("school.admin.manage");

  const tabs = [
    { id: "visits", label: "Nurse visits & emergencies", icon: HeartPulse },
    { id: "profiles", label: "Health profiles & vaccinations", icon: Syringe },
  ];

  const [tab, setTab] = useState("visits");
  const [summary, setSummary] = useState(null);
  const [students, setStudents] = useState([]);
  const [visits, setVisits] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [visitFilter, setVisitFilter] = useState("");
  const [profileSearch, setProfileSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [visitForm, setVisitForm] = useState({
    studentId: "",
    visitType: "routine",
    symptoms: "",
    temperatureF: "",
    actionTaken: "",
    medicationGiven: "",
    parentNotified: false,
    sentHome: false,
    referredToHospital: false,
    hospitalName: "",
  });

  const [profileForm, setProfileForm] = useState({
    studentId: "",
    bloodGroup: "",
    allergies: "",
    chronicConditions: "",
    medications: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    emergencyContactRelation: "",
    doctorName: "",
    doctorPhone: "",
  });

  const [vaxForm, setVaxForm] = useState({
    studentId: "",
    name: "",
    date: "",
    nextDueDate: "",
    notes: "",
  });

  const loadAll = useCallback(async (signal) => {
    setLoading(true);
    setError("");
    try {
      const [sumRes, lookRes, visRes, profRes] = await Promise.all([
        fetchInfirmarySummary(token, signal),
        fetchInfirmaryLookups(token, signal),
        fetchInfirmaryVisits(token, visitFilter, signal),
        fetchHealthProfiles(token, profileSearch, signal),
      ]);
      if (signal?.aborted) return;
      setSummary(sumRes.summary);
      setStudents(lookRes.students ?? []);
      setVisits(visRes.items ?? []);
      setProfiles(profRes.items ?? []);
    } catch (err) {
      if (!signal?.aborted) setError(err.message || "Could not load infirmary records.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [token, visitFilter, profileSearch]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      loadAll(controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadAll]);

  async function runAction(fn, okMsg) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      setNotice(okMsg);
      await loadAll();
    } catch (err) {
      setError(err.message || "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogVisit(event) {
    event.preventDefault();
    await runAction(async () => {
      await createInfirmaryVisit(token, visitForm);
      setVisitForm({
        studentId: "",
        visitType: "routine",
        symptoms: "",
        temperatureF: "",
        actionTaken: "",
        medicationGiven: "",
        parentNotified: false,
        sentHome: false,
        referredToHospital: false,
        hospitalName: "",
      });
    }, "Infirmary visit recorded.");
  }

  async function handleSaveProfile(event) {
    event.preventDefault();
    if (!profileForm.studentId) return;
    await runAction(async () => {
      await saveHealthProfile(token, profileForm.studentId, profileForm);
    }, "Student health profile saved.");
  }

  async function handleAddVax(event) {
    event.preventDefault();
    if (!vaxForm.studentId) return;
    await runAction(async () => {
      await addVaccinationRecord(token, vaxForm.studentId, vaxForm);
      setVaxForm({ studentId: "", name: "", date: "", nextDueDate: "", notes: "" });
    }, "Vaccination record added.");
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Infirmary & Health Records"
        context="Track allergies, blood groups, vaccinations, nurse visits, and emergency medical incidents"
        actions={
          <Button type="button" variant="outline" size="sm" onClick={() => loadAll()} disabled={loading}>
            <RefreshCw size={14} aria-hidden="true" /> Refresh
          </Button>
        }
      />

      {summary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Visits today</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{summary.visitsToday}</p>
            <p className="text-xs text-muted-foreground">Logged in infirmary</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Emergencies (month)</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{summary.emergenciesThisMonth}</p>
            <p className="text-xs text-muted-foreground">Urgent incidents</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Health profiles</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{summary.profilesCount}</p>
            <p className="text-xs text-muted-foreground">Students on record</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Allergy alerts</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{summary.allergyProfiles}</p>
            <p className="text-xs text-muted-foreground">Flagged profiles</p>
          </div>
        </div>
      )}

      <ModuleNavigation label="Infirmary sections" items={tabs} current={tab} onSelect={setTab} />

      {error && <DataState kind="error">{error}</DataState>}
      {notice && (
        <p role="status" className="rounded-md bg-success-surface p-3 text-sm font-medium text-success">
          {notice}
        </p>
      )}

      {tab === "visits" && (
        <div className="space-y-4">
          {canManageVisits && (
            <Panel title="Log nurse visit / emergency incident">
              <form onSubmit={handleLogVisit} className="grid gap-3 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <label className="grid gap-1 font-semibold">
                  Student
                  <select className={`${inputCls} font-normal`} required value={visitForm.studentId} onChange={(e) => setVisitForm({ ...visitForm, studentId: e.target.value })}>
                    <option value="">Select student</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>{s.fullName} ({s.admissionNumber})</option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 font-semibold">
                  Visit type
                  <select className={`${inputCls} font-normal`} value={visitForm.visitType} onChange={(e) => setVisitForm({ ...visitForm, visitType: e.target.value })}>
                    <option value="routine">Routine</option>
                    <option value="illness">Illness</option>
                    <option value="injury">Injury</option>
                    <option value="emergency">Emergency</option>
                  </select>
                </label>
                <label className="grid gap-1 font-semibold">
                  Temperature (°F)
                  <input type="number" step="0.1" min={90} max={112} className={`${inputCls} font-normal`} value={visitForm.temperatureF} onChange={(e) => setVisitForm({ ...visitForm, temperatureF: e.target.value })} placeholder="98.6" />
                </label>
                <label className="grid gap-1 font-semibold">
                  Medication given
                  <input className={`${inputCls} font-normal`} value={visitForm.medicationGiven} onChange={(e) => setVisitForm({ ...visitForm, medicationGiven: e.target.value })} />
                </label>
                <label className="grid gap-1 font-semibold sm:col-span-2">
                  Symptoms / reason
                  <input className={`${inputCls} font-normal`} required value={visitForm.symptoms} onChange={(e) => setVisitForm({ ...visitForm, symptoms: e.target.value })} />
                </label>
                <label className="grid gap-1 font-semibold sm:col-span-2">
                  Action taken
                  <input className={`${inputCls} font-normal`} value={visitForm.actionTaken} onChange={(e) => setVisitForm({ ...visitForm, actionTaken: e.target.value })} />
                </label>
                <label className="flex items-center gap-2 font-medium">
                  <input type="checkbox" checked={visitForm.parentNotified} onChange={(e) => setVisitForm({ ...visitForm, parentNotified: e.target.checked })} />
                  Parent notified
                </label>
                <label className="flex items-center gap-2 font-medium">
                  <input type="checkbox" checked={visitForm.sentHome} onChange={(e) => setVisitForm({ ...visitForm, sentHome: e.target.checked })} />
                  Sent home
                </label>
                <label className="flex items-center gap-2 font-medium">
                  <input type="checkbox" checked={visitForm.referredToHospital} onChange={(e) => setVisitForm({ ...visitForm, referredToHospital: e.target.checked })} />
                  Referred to hospital
                </label>
                <div className="flex justify-end">
                  <Button type="submit" disabled={busy}>Log visit</Button>
                </div>
              </form>
            </Panel>
          )}

          <Panel
            title="Visit & emergency log"
            action={
              <select className={inputCls} aria-label="Filter visits by type" value={visitFilter} onChange={(e) => setVisitFilter(e.target.value)}>
                <option value="">All types</option>
                <option value="routine">Routine</option>
                <option value="illness">Illness</option>
                <option value="injury">Injury</option>
                <option value="emergency">Emergency</option>
              </select>
            }
          >
            {loading ? (
              <DataState kind="loading">Loading infirmary visits…</DataState>
            ) : (
              <WorkspaceTable
                caption="Infirmary visits"
                columns={[{ label: "Visit #" }, { label: "Student" }, { label: "Type" }, { label: "Symptoms & action" }, { label: "Status" }, { label: "Actions" }]}
                empty="No infirmary visits logged."
              >
                {visits.map((v) => (
                  <tr key={v.id}>
                    <td className="font-mono text-xs">{v.visitNumber}<p className="text-muted-foreground">{fmtTime(v.visitAt)}</p></td>
                    <td className="font-semibold">{v.studentName}<p className="text-xs font-normal text-muted-foreground">{v.admissionNumber}</p></td>
                    <td><StatusPill tone={VISIT_TONE[v.visitType] ?? "muted"}>{v.visitType}</StatusPill></td>
                    <td>
                      <p>{v.symptoms}{v.temperatureF ? ` (${v.temperatureF}°F)` : ""}</p>
                      <p className="text-xs text-muted-foreground">{v.actionTaken || v.medicationGiven || "—"}</p>
                    </td>
                    <td className="text-xs">
                      {v.parentNotified ? <StatusPill tone="success">Parent notified</StatusPill> : <StatusPill tone="warning">Not notified</StatusPill>}
                      {v.sentHome && <p className="mt-1 text-warning">Sent home</p>}
                      {v.referredToHospital && <p className="mt-1 font-semibold text-destructive">Hospital referral</p>}
                    </td>
                    <td>
                      {canManageVisits && !v.parentNotified && (
                        <Button size="xs" variant="outline" disabled={busy} onClick={() => runAction(() => markVisitParentNotified(token, v.id), "Marked parent as notified.")}>
                          Mark notified
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </WorkspaceTable>
            )}
          </Panel>
        </div>
      )}

      {tab === "profiles" && (
        <div className="space-y-4">
          {canManageProfiles && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Update student health profile" description="Comma-separate multiple allergies or conditions.">
                <form onSubmit={handleSaveProfile} className="grid gap-3 p-4 text-sm sm:grid-cols-2">
                  <label className="grid gap-1 font-semibold sm:col-span-2">
                    Student
                    <select className={`${inputCls} font-normal`} required value={profileForm.studentId} onChange={(e) => setProfileForm({ ...profileForm, studentId: e.target.value })}>
                      <option value="">Select student</option>
                      {students.map((s) => (
                        <option key={s.id} value={s.id}>{s.fullName} ({s.admissionNumber})</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 font-semibold">
                    Blood group
                    <select className={`${inputCls} font-normal`} value={profileForm.bloodGroup} onChange={(e) => setProfileForm({ ...profileForm, bloodGroup: e.target.value })}>
                      <option value="">Unknown</option>
                      {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((bg) => (
                        <option key={bg} value={bg}>{bg}</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 font-semibold">
                    Allergies
                    <input className={`${inputCls} font-normal`} value={profileForm.allergies} onChange={(e) => setProfileForm({ ...profileForm, allergies: e.target.value })} placeholder="Peanuts, Penicillin" />
                  </label>
                  <label className="grid gap-1 font-semibold">
                    Chronic conditions
                    <input className={`${inputCls} font-normal`} value={profileForm.chronicConditions} onChange={(e) => setProfileForm({ ...profileForm, chronicConditions: e.target.value })} placeholder="Asthma" />
                  </label>
                  <label className="grid gap-1 font-semibold">
                    Medications
                    <input className={`${inputCls} font-normal`} value={profileForm.medications} onChange={(e) => setProfileForm({ ...profileForm, medications: e.target.value })} />
                  </label>
                  <label className="grid gap-1 font-semibold">
                    Emergency contact
                    <input className={`${inputCls} font-normal`} value={profileForm.emergencyContactName} onChange={(e) => setProfileForm({ ...profileForm, emergencyContactName: e.target.value })} />
                  </label>
                  <label className="grid gap-1 font-semibold">
                    Emergency phone
                    <input className={`${inputCls} font-normal`} value={profileForm.emergencyContactPhone} onChange={(e) => setProfileForm({ ...profileForm, emergencyContactPhone: e.target.value })} />
                  </label>
                  <div className="flex justify-end sm:col-span-2">
                    <Button type="submit" disabled={busy}>Save health profile</Button>
                  </div>
                </form>
              </Panel>

              <Panel title="Add vaccination record">
                <form onSubmit={handleAddVax} className="grid gap-3 p-4 text-sm sm:grid-cols-2">
                  <label className="grid gap-1 font-semibold sm:col-span-2">
                    Student
                    <select className={`${inputCls} font-normal`} required value={vaxForm.studentId} onChange={(e) => setVaxForm({ ...vaxForm, studentId: e.target.value })}>
                      <option value="">Select student</option>
                      {students.map((s) => (
                        <option key={s.id} value={s.id}>{s.fullName} ({s.admissionNumber})</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 font-semibold sm:col-span-2">
                    Vaccine name
                    <input className={`${inputCls} font-normal`} required value={vaxForm.name} onChange={(e) => setVaxForm({ ...vaxForm, name: e.target.value })} placeholder="Tetanus Booster" />
                  </label>
                  <label className="grid gap-1 font-semibold">
                    Date given
                    <input type="date" className={`${inputCls} font-normal`} value={vaxForm.date} onChange={(e) => setVaxForm({ ...vaxForm, date: e.target.value })} />
                  </label>
                  <label className="grid gap-1 font-semibold">
                    Next due date
                    <input type="date" className={`${inputCls} font-normal`} value={vaxForm.nextDueDate} onChange={(e) => setVaxForm({ ...vaxForm, nextDueDate: e.target.value })} />
                  </label>
                  <div className="flex justify-end sm:col-span-2">
                    <Button type="submit" variant="outline" disabled={busy}>Add vaccination</Button>
                  </div>
                </form>
              </Panel>
            </div>
          )}

          <Panel
            title="Student health profiles"
            action={
              <input
                type="search"
                aria-label="Search health profiles"
                className={inputCls}
                placeholder="Search student or allergy…"
                value={profileSearch}
                onChange={(e) => setProfileSearch(e.target.value)}
              />
            }
          >
            {loading ? (
              <DataState kind="loading">Loading health profiles…</DataState>
            ) : (
              <WorkspaceTable
                caption="Student health profiles"
                columns={[{ label: "Student" }, { label: "Blood group" }, { label: "Allergies & conditions" }, { label: "Vaccinations", numeric: true }, { label: "Emergency contact" }]}
                empty="No health profiles recorded yet."
              >
                {profiles.map((p) => (
                  <tr key={p.id}>
                    <td className="font-semibold">{p.studentName}<p className="text-xs font-normal text-muted-foreground">{p.admissionNumber}</p></td>
                    <td>{p.bloodGroup ? <StatusPill tone="info">{p.bloodGroup}</StatusPill> : "—"}</td>
                    <td className="text-xs">
                      {p.allergies.length > 0 && <p className="font-semibold text-destructive">Allergies: {p.allergies.join(", ")}</p>}
                      {p.chronicConditions.length > 0 && <p className="text-warning">Conditions: {p.chronicConditions.join(", ")}</p>}
                      {!p.allergies.length && !p.chronicConditions.length && "—"}
                    </td>
                    <td className="text-right tabular-nums">{p.vaccinations?.length ?? 0}</td>
                    <td className="text-xs">{p.emergencyContactName || "—"}<p className="text-muted-foreground">{p.emergencyContactPhone || ""}</p></td>
                  </tr>
                ))}
              </WorkspaceTable>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
