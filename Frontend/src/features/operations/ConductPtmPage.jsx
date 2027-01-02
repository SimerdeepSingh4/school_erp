import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const todayIso = () => new Date().toISOString().slice(0, 10);
const SEVERITY_TONE = { info: "info", warning: "warning", serious: "error" };

export function ConductPtmPage({ token, isPrincipal }) {
  const [tab, setTab] = useState("incidents");
  const [students, setStudents] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [ptmRecords, setPtmRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [incidentForm, setIncidentForm] = useState({
    studentId: "",
    incidentDate: todayIso(),
    category: "discipline",
    severity: "info",
    description: "",
    actionTaken: "",
  });

  const [ptmForm, setPtmForm] = useState({
    studentId: "",
    meetingDate: todayIso(),
    parentName: "",
    summary: "",
    followUpAction: "",
    nextMeetingDate: "",
  });

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      apiRequest("/api/v1/operations/lookup", { token, signal: controller.signal }),
      apiRequest("/api/v1/operations/incidents", { token, signal: controller.signal }),
      apiRequest("/api/v1/operations/ptm", { token, signal: controller.signal }),
    ])
      .then(([lookupRes, incRes, ptmRes]) => {
        if (!controller.signal.aborted) {
          setStudents(lookupRes.students ?? []);
          setIncidents(incRes.incidents ?? []);
          setPtmRecords(ptmRes.records ?? []);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load records.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  async function handleAddIncident(event) {
    event.preventDefault();
    setBusyId("create");
    setError("");
    setNotice("");
    const stu = students.find((s) => s.id === incidentForm.studentId);
    try {
      const res = await apiRequest("/api/v1/operations/incidents", {
        method: "POST",
        token,
        body: JSON.stringify({
          ...incidentForm,
          classId: stu?.classId ?? null,
          sectionId: stu?.sectionId ?? null,
        }),
      });
      setIncidents((prev) => [res.incident, ...prev]);
      setIncidentForm({ studentId: "", incidentDate: todayIso(), category: "discipline", severity: "info", description: "", actionTaken: "" });
      setShowForm(false);
      setNotice("Incident / remark recorded.");
    } catch (err) {
      setError(err.message || "Could not save incident.");
    } finally {
      setBusyId("");
    }
  }

  async function handleAddPtm(event) {
    event.preventDefault();
    setBusyId("create");
    setError("");
    setNotice("");
    const stu = students.find((s) => s.id === ptmForm.studentId);
    try {
      const res = await apiRequest("/api/v1/operations/ptm", {
        method: "POST",
        token,
        body: JSON.stringify({
          ...ptmForm,
          classId: stu?.classId ?? null,
          sectionId: stu?.sectionId ?? null,
        }),
      });
      setPtmRecords((prev) => [res.record, ...prev]);
      setPtmForm({ studentId: "", meetingDate: todayIso(), parentName: "", summary: "", followUpAction: "", nextMeetingDate: "" });
      setShowForm(false);
      setNotice("PTM log saved.");
    } catch (err) {
      setError(err.message || "Could not save PTM log.");
    } finally {
      setBusyId("");
    }
  }

  async function handleDelete(kind, id) {
    setBusyId(id);
    setError("");
    try {
      await apiRequest(`/api/v1/operations/${kind}/${encodeURIComponent(id)}`, { method: "DELETE", token });
      if (kind === "incidents") setIncidents((prev) => prev.filter((r) => r.id !== id));
      else setPtmRecords((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(err.message || "Could not delete record.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Discipline & PTM records"
        context="Log student behavior remarks, achievements, and parent-teacher meetings"
      />

      <div className="flex gap-2" role="tablist">
        {[
          { id: "incidents", label: `Incidents & remarks (${incidents.length})` },
          { id: "ptm", label: `PTM logs (${ptmRecords.length})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => {
              setTab(item.id);
              setShowForm(false);
            }}
            className={`min-h-10 rounded-lg border px-3.5 text-sm font-semibold transition-colors ${
              tab === item.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:bg-muted"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && <DataState kind="error">{error}</DataState>}
      {notice && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{notice}</p>}

      {tab === "incidents" ? (
        <Panel
          title="Discipline & remark records"
          action={<Button type="button" size="sm" onClick={() => setShowForm((v) => !v)}><Plus size={14} /> {showForm ? "Close" : "Add remark"}</Button>}
        >
          {showForm && (
            <form onSubmit={handleAddIncident} className="grid gap-3 border-b border-border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="grid gap-1 text-xs font-semibold">Student *
                <select required value={incidentForm.studentId} onChange={(e) => setIncidentForm({ ...incidentForm, studentId: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal">
                  <option value="">Select student</option>
                  {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.admissionNumber})</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold">Date *
                <input type="date" required value={incidentForm.incidentDate} onChange={(e) => setIncidentForm({ ...incidentForm, incidentDate: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold">Category
                <select value={incidentForm.category} onChange={(e) => setIncidentForm({ ...incidentForm, category: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal">
                  <option value="discipline">Discipline</option>
                  <option value="attendance">Attendance</option>
                  <option value="academic">Academic</option>
                  <option value="achievement">Achievement</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold">Severity
                <select value={incidentForm.severity} onChange={(e) => setIncidentForm({ ...incidentForm, severity: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal">
                  <option value="info">Info</option>
                  <option value="warning">Warning</option>
                  <option value="serious">Serious</option>
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold sm:col-span-2">Description *
                <textarea required rows={2} maxLength={1000} value={incidentForm.description} onChange={(e) => setIncidentForm({ ...incidentForm, description: e.target.value })} className="rounded-md border bg-background px-2 py-1 font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold sm:col-span-2">Action taken (optional)
                <textarea rows={2} maxLength={500} value={incidentForm.actionTaken} onChange={(e) => setIncidentForm({ ...incidentForm, actionTaken: e.target.value })} className="rounded-md border bg-background px-2 py-1 font-normal" />
              </label>
              <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                <Button type="submit" size="sm" disabled={busyId === "create"}>{busyId === "create" ? "Saving…" : "Save remark"}</Button>
              </div>
            </form>
          )}
          {loading ? <DataState kind="loading">Loading remarks…</DataState> : (
            <div className="overflow-x-auto">
              <WorkspaceTable caption="Incident records" columns={[{ label: "Date" }, { label: "Student" }, { label: "Category" }, { label: "Severity" }, { label: "Details" }, { label: "Action" }]} empty="No remarks logged yet.">
                {incidents.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-xs">{r.incidentDate}</td>
                    <td><div className="font-semibold">{r.studentName}</div><div className="text-xs text-muted-foreground">{r.admissionNumber}</div></td>
                    <td className="capitalize text-xs">{r.category}</td>
                    <td><StatusPill tone={SEVERITY_TONE[r.severity] ?? "muted"}>{r.severity}</StatusPill></td>
                    <td className="max-w-xs text-xs">
                      <p>{r.description}</p>
                      {r.actionTaken && <p className="mt-0.5 text-muted-foreground">Action: {r.actionTaken}</p>}
                      <p className="mt-0.5 text-muted-foreground">By {r.recordedByName}</p>
                    </td>
                    <td>{isPrincipal && <Button type="button" size="sm" variant="outline" disabled={busyId === r.id} onClick={() => handleDelete("incidents", r.id)}><Trash2 size={13} /></Button>}</td>
                  </tr>
                ))}
              </WorkspaceTable>
            </div>
          )}
        </Panel>
      ) : (
        <Panel
          accent="orange"
          title="Parent-teacher meeting (PTM) logs"
          action={<Button type="button" size="sm" onClick={() => setShowForm((v) => !v)} className="bg-[#08A66C] hover:bg-[#068A59]"><Plus size={14} /> {showForm ? "Close" : "Log PTM"}</Button>}
        >
          {showForm && (
            <form onSubmit={handleAddPtm} className="grid gap-3 border-b border-border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="grid gap-1 text-xs font-semibold">Student *
                <select required value={ptmForm.studentId} onChange={(e) => setPtmForm({ ...ptmForm, studentId: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal">
                  <option value="">Select student</option>
                  {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.admissionNumber})</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold">Meeting date *
                <input type="date" required value={ptmForm.meetingDate} onChange={(e) => setPtmForm({ ...ptmForm, meetingDate: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold">Parent / Guardian name *
                <input required maxLength={120} value={ptmForm.parentName} onChange={(e) => setPtmForm({ ...ptmForm, parentName: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold">Next meeting (optional)
                <input type="date" value={ptmForm.nextMeetingDate} onChange={(e) => setPtmForm({ ...ptmForm, nextMeetingDate: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold sm:col-span-2">Discussion summary *
                <textarea required rows={2} maxLength={1500} value={ptmForm.summary} onChange={(e) => setPtmForm({ ...ptmForm, summary: e.target.value })} className="rounded-md border bg-background px-2 py-1 font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold sm:col-span-2">Follow-up action (optional)
                <textarea rows={2} maxLength={500} value={ptmForm.followUpAction} onChange={(e) => setPtmForm({ ...ptmForm, followUpAction: e.target.value })} className="rounded-md border bg-background px-2 py-1 font-normal" />
              </label>
              <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                <Button type="submit" size="sm" disabled={busyId === "create"}>{busyId === "create" ? "Saving…" : "Save PTM log"}</Button>
              </div>
            </form>
          )}
          {loading ? <DataState kind="loading">Loading PTM logs…</DataState> : (
            <div className="overflow-x-auto">
              <WorkspaceTable caption="PTM records" columns={[{ label: "Date" }, { label: "Student" }, { label: "Parent" }, { label: "Summary" }, { label: "Next meeting" }, { label: "Action" }]} empty="No PTM logs recorded yet.">
                {ptmRecords.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-xs">{r.meetingDate}</td>
                    <td><div className="font-semibold">{r.studentName}</div><div className="text-xs text-muted-foreground">{r.admissionNumber}</div></td>
                    <td className="text-xs">{r.parentName}</td>
                    <td className="max-w-xs text-xs">
                      <p>{r.summary}</p>
                      {r.followUpAction && <p className="mt-0.5 text-muted-foreground">Follow-up: {r.followUpAction}</p>}
                      <p className="mt-0.5 text-muted-foreground">By {r.recordedByName}</p>
                    </td>
                    <td className="whitespace-nowrap text-xs">{r.nextMeetingDate || "—"}</td>
                    <td>{isPrincipal && <Button type="button" size="sm" variant="outline" disabled={busyId === r.id} onClick={() => handleDelete("ptm", r.id)}><Trash2 size={13} /></Button>}</td>
                  </tr>
                ))}
              </WorkspaceTable>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
