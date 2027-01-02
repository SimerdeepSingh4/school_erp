import { useEffect, useState } from "react";
import { Award, CalendarClock, CheckCircle2, Clock, FileCheck2, FolderOpen, MapPin, Upload } from "lucide-react";
import {
  acknowledgeAppraisal,
  createAppraisal,
  createLifecycleTask,
  deleteEmployeeDocument,
  downloadEmployeeDocument,
  fetchAppraisals,
  fetchEmployeeDocuments,
  fetchHrEmployees,
  fetchLeaveBalances,
  fetchLeavePolicies,
  fetchLifecycleTasks,
  fetchShifts,
  fetchTodayPunch,
  initLifecycleChecklist,
  runMonthlyAccrual,
  saveLeavePolicy,
  saveShift,
  submitStaffPunch,
  updateLifecycleTask,
  uploadEmployeeDocument,
  verifyEmployeeDocument,
} from "@/api/hr.api.js";
import { ModuleNavigation } from "@/components/layout/ModuleNavigation.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

export function HrLifecyclePage({ token }) {
  const [tab, setTab] = useState("documents");
  const [employees, setEmployees] = useState([]);
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Documents state
  const [docs, setDocs] = useState([]);
  const [docForm, setDocForm] = useState({ title: "", docType: "contract", expiryDate: "", notes: "", file: null });

  // Lifecycle state
  const [tasks, setTasks] = useState([]);
  const [taskForm, setTaskForm] = useState({ phase: "onboarding", title: "", department: "HR" });

  // Appraisals state
  const [appraisals, setAppraisals] = useState([]);
  const [appForm, setAppForm] = useState({ staffIdentityId: "", reviewPeriod: "2026-2027", rating: 4, strengths: "", improvements: "", goals: "", recommendedAction: "none", recommendedIncrementPct: 0 });

  // Leave policies state
  const [policies, setPolicies] = useState([]);
  const [balances, setBalances] = useState([]);
  const [policyForm, setPolicyForm] = useState({ code: "", name: "", annualQuota: 12, monthlyAccrual: 1, carryForwardMax: 0, isPaid: true, excludeHolidays: true, excludeWeekends: true });
  const [accrualMonth, setAccrualMonth] = useState(() => new Date().toISOString().slice(0, 7));

  // Shifts & punch state
  const [shifts, setShifts] = useState([]);
  const [punchState, setPunchState] = useState({ punch: null, shift: null });
  const [shiftForm, setShiftForm] = useState({ name: "Regular School Shift", startTime: "08:00", endTime: "15:00", graceMinutes: 15, halfDayMinutes: 240, geoLat: "", geoLng: "", geoRadiusMeters: 200, requireGeo: false, isDefault: true });

  useEffect(() => {
    const controller = new AbortController();
    fetchHrEmployees(token, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const list = res.employees ?? [];
        setEmployees(list);
        if (list[0]) {
          setSelectedStaffId((cur) => cur || list[0].id);
          setAppForm((cur) => ({ ...cur, staffIdentityId: cur.staffIdentityId || list[0].id }));
        }
      })
      .catch((err) => { if (!controller.signal.aborted) setError(err.message || "Could not load employees."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token]);

  async function refreshTabData(currentTab = tab, staffId = selectedStaffId) {
    if (currentTab === "documents" && staffId) {
      const res = await fetchEmployeeDocuments(token, staffId);
      setDocs(res.documents ?? []);
    } else if (currentTab === "lifecycle" && staffId) {
      const res = await fetchLifecycleTasks(token, staffId);
      setTasks(res.tasks ?? []);
    } else if (currentTab === "appraisals") {
      const res = await fetchAppraisals(token);
      setAppraisals(res.appraisals ?? []);
    } else if (currentTab === "leaves") {
      const [pRes, bRes] = await Promise.all([fetchLeavePolicies(token), fetchLeaveBalances(token)]);
      setPolicies(pRes.policies ?? []);
      setBalances(bRes.balances ?? []);
    } else if (currentTab === "shifts") {
      const [sRes, pRes] = await Promise.all([fetchShifts(token), fetchTodayPunch(token)]);
      setShifts(sRes.shifts ?? []);
      setPunchState({ punch: pRes.punch ?? null, shift: pRes.shift ?? null });
    }
  }

  useEffect(() => {
    if (!token || (loading && !selectedStaffId)) return undefined;
    const controller = new AbortController();
    Promise.resolve().then(async () => {
      if (tab === "documents" && selectedStaffId) {
        const res = await fetchEmployeeDocuments(token, selectedStaffId, controller.signal);
        if (!controller.signal.aborted) setDocs(res.documents ?? []);
      } else if (tab === "lifecycle" && selectedStaffId) {
        const res = await fetchLifecycleTasks(token, selectedStaffId, controller.signal);
        if (!controller.signal.aborted) setTasks(res.tasks ?? []);
      } else if (tab === "appraisals") {
        const res = await fetchAppraisals(token, "", controller.signal);
        if (!controller.signal.aborted) setAppraisals(res.appraisals ?? []);
      } else if (tab === "leaves") {
        const [pRes, bRes] = await Promise.all([
          fetchLeavePolicies(token, controller.signal),
          fetchLeaveBalances(token, undefined, controller.signal),
        ]);
        if (!controller.signal.aborted) {
          setPolicies(pRes.policies ?? []);
          setBalances(bRes.balances ?? []);
        }
      } else if (tab === "shifts") {
        const [sRes, pRes] = await Promise.all([
          fetchShifts(token, controller.signal),
          fetchTodayPunch(token, controller.signal),
        ]);
        if (!controller.signal.aborted) {
          setShifts(sRes.shifts ?? []);
          setPunchState({ punch: pRes.punch ?? null, shift: pRes.shift ?? null });
        }
      }
    }).catch((err) => {
      if (!controller.signal.aborted) setError(err.message || "Could not load section data.");
    });
    return () => controller.abort();
  }, [tab, selectedStaffId, token, loading]);

  async function runAction(fn, okMsg) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      await refreshTabData();
      if (okMsg) setNotice(okMsg);
    } catch (err) {
      setError(err.message || "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDocUpload(e) {
    e.preventDefault();
    if (!docForm.file) { setError("Choose a PDF or image file first."); return; }
    await runAction(async () => {
      const contentBase64 = await fileToBase64(docForm.file);
      await uploadEmployeeDocument(token, selectedStaffId, {
        title: docForm.title,
        docType: docForm.docType,
        expiryDate: docForm.expiryDate || null,
        notes: docForm.notes,
        fileName: docForm.file.name,
        contentType: docForm.file.type || "application/pdf",
        contentBase64,
      });
      setDocForm({ title: "", docType: "contract", expiryDate: "", notes: "", file: null });
    }, "Document uploaded to employee vault.");
  }

  async function handlePunch(mode) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let coords = {};
      if (navigator.geolocation) {
        coords = await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            () => resolve({}),
            { timeout: 5000 },
          );
        });
      }
      await submitStaffPunch(token, mode, coords);
      await refreshTabData("shifts");
      setNotice(mode === "check-in" ? "Checked in successfully." : "Checked out successfully.");
    } catch (err) {
      setError(err.message || "Could not record attendance punch.");
    } finally {
      setBusy(false);
    }
  }

  const onboardingTasks = tasks.filter((t) => t.phase === "onboarding");
  const exitTasks = tasks.filter((t) => t.phase === "exit");
  const hrInput =
    "h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-normal text-[#15264B] placeholder:text-[#7a8f8f] transition-colors focus:border-[#1769E8] focus:ring-2 focus:ring-[#1769E8]/15 focus:outline-none";
  const hrLabel = "grid gap-1.5 text-xs font-bold tracking-wide text-[#1769E8] uppercase";
  const hrCheck =
    "flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#15264B] hover:bg-[#EAF2FF]";
  const verifiedDocs = docs.filter((d) => d.verifiedAt).length;
  const onboardingDone = onboardingTasks.filter((t) => t.status !== "pending").length;
  const exitDone = exitTasks.filter((t) => t.status !== "pending").length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="HR & Employee Lifecycle"
        context="Documents vault, onboarding & exit clearance, appraisals, leave policies, shifts & check-in/out"
      />
      {error && <DataState kind="error">{error}</DataState>}
      {notice && <p role="status" className="rounded-xl border border-[#08A66C]/30 bg-[#e6f5ef] p-3 text-sm font-semibold text-[#14533C]">{notice}</p>}

      <ModuleNavigation
        label="HR modules"
        items={[
          { id: "documents", label: "Documents vault", icon: FolderOpen },
          { id: "lifecycle", label: "Onboarding & exit", icon: FileCheck2 },
          { id: "appraisals", label: "Appraisals", icon: Award },
          { id: "leaves", label: "Leave quotas & accrual", icon: CalendarClock },
          { id: "shifts", label: "Shifts & check-in/out", icon: Clock },
        ]}
        current={tab}
        onSelect={setTab}
      />

      {(tab === "documents" || tab === "lifecycle") && (
        <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-[#E2E8F0] border-t-[3px] border-t-[#F08A16] bg-[#F8FAFC] p-4 shadow-xs">
          <label className={`${hrLabel} min-w-72 flex-1 max-w-lg`}>
            Select employee
            <select
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              className={`${hrInput} font-semibold normal-case`}
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.fullName} ({emp.employeeCode}){emp.department ? ` · ${emp.department}` : ""}
                </option>
              ))}
            </select>
          </label>
          {tab === "documents" ? (
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-[#873BE8] px-3 py-1.5 text-xs font-bold text-white">{docs.length} Total</span>
              <span className="rounded-full bg-[#08A66C] px-3 py-1.5 text-xs font-bold text-white">{verifiedDocs} Verified</span>
              <span className="rounded-full bg-[#F08A16] px-3 py-1.5 text-xs font-bold text-white">{docs.length - verifiedDocs} Pending</span>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-[#08A66C] px-3 py-1.5 text-xs font-bold text-white">Onboarding {onboardingDone}/{onboardingTasks.length}</span>
              <span className="rounded-full bg-[#F08A16] px-3 py-1.5 text-xs font-bold text-white">Exit {exitDone}/{exitTasks.length}</span>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <Panel><DataState kind="loading">Loading HR workspace…</DataState></Panel>
      ) : tab === "documents" ? (
        <>
          <Panel title="Upload employee document" description="Store contracts, ID proofs, certificates, and relieving letters securely (PDF/JPG/PNG/WebP up to 1.4 MB).">
            <form onSubmit={handleDocUpload} className="grid gap-3.5 border-t-2 border-[#F08A16] bg-[#F8FAFC] p-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className={hrLabel}>
                Title
                <input className={hrInput} required value={docForm.title} onChange={(e) => setDocForm({ ...docForm, title: e.target.value })} placeholder="e.g. Signed Contract 2026" />
              </label>
              <label className={hrLabel}>
                Document type
                <select className={hrInput} value={docForm.docType} onChange={(e) => setDocForm({ ...docForm, docType: e.target.value })}>
                  <option value="contract">Contract / Appointment letter</option>
                  <option value="id_proof">ID Proof</option>
                  <option value="qualification">Qualification</option>
                  <option value="certificate">Certificate</option>
                  <option value="bank_proof">Bank Proof</option>
                  <option value="relieving_letter">Relieving Letter</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className={hrLabel}>
                Expiry date (optional)
                <input type="date" className={hrInput} value={docForm.expiryDate} onChange={(e) => setDocForm({ ...docForm, expiryDate: e.target.value })} />
              </label>
              <label className={`${hrLabel} sm:col-span-2`}>
                File
                <input type="file" accept=".pdf,image/jpeg,image/png,image/webp" className="h-10 w-full rounded-lg border border-dashed border-[#1769E8]/50 bg-white px-2.5 py-1.5 text-sm font-normal text-[#15264B] file:mr-3 file:rounded-md file:border-0 file:bg-[#EAF2FF] file:px-2.5 file:py-1 file:text-xs file:font-bold file:text-[#1769E8]" onChange={(e) => setDocForm({ ...docForm, file: e.target.files?.[0] || null })} required />
              </label>
              <div className="flex items-end">
                <Button type="submit" disabled={busy || !selectedStaffId} className="h-10 w-full rounded-lg border-0 bg-[#1769E8] font-bold text-white shadow-xs hover:bg-[#F08A16]">
                  <Upload size={14} aria-hidden="true" /> Upload document
                </Button>
              </div>
            </form>
          </Panel>
          <Panel title="Stored documents">
            <WorkspaceTable caption="Employee documents" columns={[{ label: "Document" }, { label: "Type" }, { label: "Expiry" }, { label: "Status" }, { label: "Actions" }]} empty="No documents uploaded for this employee.">
              {docs.map((doc) => (
                <tr key={doc.id}>
                  <td><span className="font-bold text-[#1769E8]">{doc.title}</span><span className="block text-xs text-muted-foreground">{doc.fileName}</span></td>
                  <td className="capitalize">{doc.docType.replaceAll("_", " ")}</td>
                  <td className="tabular-nums text-muted-foreground">{doc.expiryDate || "—"}</td>
                  <td><StatusPill tone={doc.verifiedAt ? "success" : "warning"}>{doc.verifiedAt ? "Verified" : "Pending"}</StatusPill></td>
                  <td className="whitespace-nowrap">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => downloadEmployeeDocument(token, doc.id).then((blob) => triggerDownload(blob, doc.fileName))}>Download</Button>
                      {!doc.verifiedAt && <Button size="sm" className="border-0 bg-[#08A66C] font-semibold text-white hover:bg-[#14533C]" disabled={busy} onClick={() => runAction(() => verifyEmployeeDocument(token, doc.id), "Document verified.")}>Verify</Button>}
                      <Button size="sm" className="border-0 bg-[#E5484D] font-semibold text-white hover:bg-[#E5484D]" disabled={busy} onClick={() => runAction(() => deleteEmployeeDocument(token, doc.id), "Document deleted.")}>Delete</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </>
      ) : tab === "lifecycle" ? (
        <>
          <Panel title="Initialize checklists or add custom task">
            <div className="flex flex-wrap items-center gap-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <Button type="button" className="rounded-lg border-0 bg-[#1769E8] font-bold text-white hover:bg-[#0B1F49]" disabled={busy || !selectedStaffId || onboardingTasks.length > 0} onClick={() => runAction(() => initLifecycleChecklist(token, selectedStaffId, "onboarding"), "Onboarding checklist created.")}>
                Init onboarding checklist
              </Button>
              <Button type="button" className="rounded-lg border-0 bg-[#F08A16] font-bold text-white hover:bg-[#D96D00]" disabled={busy || !selectedStaffId || exitTasks.length > 0} onClick={() => runAction(() => initLifecycleChecklist(token, selectedStaffId, "exit"), "Exit clearance checklist created.")}>
                Init exit clearance checklist
              </Button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); runAction(() => createLifecycleTask(token, selectedStaffId, taskForm).then(() => setTaskForm({ ...taskForm, title: "" })), "Task added."); }} className="grid gap-3 bg-white p-4 sm:grid-cols-4">
              <select className={hrInput} value={taskForm.phase} onChange={(e) => setTaskForm({ ...taskForm, phase: e.target.value })}>
                <option value="onboarding">Onboarding</option>
                <option value="exit">Exit clearance</option>
              </select>
              <input className={`${hrInput} sm:col-span-2`} placeholder="Custom task title" required value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} />
              <Button type="submit" disabled={busy || !selectedStaffId} className="h-10 rounded-lg border-0 bg-[#1769E8] font-bold text-white hover:bg-[#F08A16]">Add task</Button>
            </form>
          </Panel>
          <div className="grid gap-4 lg:grid-cols-2">
            {[["Onboarding checklist", onboardingTasks], ["Exit clearance checklist", exitTasks]].map(([heading, list]) => (
              <Panel key={heading} title={heading} description={`${list.filter((t) => t.status !== "pending").length}/${list.length} cleared`}>
                <WorkspaceTable caption={heading} columns={[{ label: "Task" }, { label: "Status" }, { label: "Action" }]} empty="No tasks yet." pageSize={5}>
                  {list.map((task) => (
                    <tr key={task.id}>
                      <td><span className="font-semibold text-[#15264B]">{task.title}</span><span className="block text-xs text-muted-foreground">{task.department}</span></td>
                      <td><StatusPill tone={task.status === "completed" ? "success" : task.status === "waived" ? "info" : "warning"}>{task.status}</StatusPill></td>
                      <td className="whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {task.status !== "completed" && <Button size="sm" className="border-0 bg-[#08A66C] font-semibold text-white hover:bg-[#14533C]" disabled={busy} onClick={() => runAction(() => updateLifecycleTask(token, task.id, { status: "completed" }), "Task marked complete.")}><CheckCircle2 size={14} aria-hidden="true" /> Done</Button>}
                          {task.status === "pending" && <Button size="sm" variant="outline" className="border-[#CBD5E1] font-semibold text-[#64748B] hover:bg-[#EAF2FF]" disabled={busy} onClick={() => runAction(() => updateLifecycleTask(token, task.id, { status: "waived" }), "Task waived.")}>Waive</Button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </Panel>
            ))}
          </div>
        </>
      ) : tab === "appraisals" ? (
        <>
          <Panel title="New performance appraisal">
            <form onSubmit={(e) => { e.preventDefault(); runAction(() => createAppraisal(token, appForm).then(() => setAppForm({ ...appForm, strengths: "", improvements: "", goals: "" })), "Appraisal recorded."); }} className="grid gap-3.5 border-t-2 border-[#F08A16] bg-[#F8FAFC] p-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className={hrLabel}>
                Employee
                <select className={hrInput} value={appForm.staffIdentityId} onChange={(e) => setAppForm({ ...appForm, staffIdentityId: e.target.value })} required>
                  {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName} ({emp.employeeCode})</option>)}
                </select>
              </label>
              <label className={hrLabel}>
                Review period
                <input className={hrInput} value={appForm.reviewPeriod} onChange={(e) => setAppForm({ ...appForm, reviewPeriod: e.target.value })} required />
              </label>
              <label className={hrLabel}>
                Rating (1–5)
                <input type="number" min={1} max={5} step="0.5" className={hrInput} value={appForm.rating} onChange={(e) => setAppForm({ ...appForm, rating: Number(e.target.value) })} required />
              </label>
              <label className={hrLabel}>
                Recommendation
                <select className={hrInput} value={appForm.recommendedAction} onChange={(e) => setAppForm({ ...appForm, recommendedAction: e.target.value })}>
                  <option value="none">No change</option>
                  <option value="increment">Increment</option>
                  <option value="promotion">Promotion</option>
                  <option value="training">Training</option>
                  <option value="pip">PIP</option>
                </select>
              </label>
              <input className={`${hrInput} sm:col-span-2`} placeholder="Key strengths" value={appForm.strengths} onChange={(e) => setAppForm({ ...appForm, strengths: e.target.value })} />
              <input className={`${hrInput} sm:col-span-2`} placeholder="Areas to improve / goals" value={appForm.improvements} onChange={(e) => setAppForm({ ...appForm, improvements: e.target.value })} />
              <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
                <Button type="submit" disabled={busy} className="h-10 rounded-lg border-0 bg-[#1769E8] px-6 font-bold text-white hover:bg-[#F08A16]">Submit appraisal</Button>
              </div>
            </form>
          </Panel>
          <Panel title="Appraisal history">
            <WorkspaceTable caption="Appraisals" columns={[{ label: "Employee" }, { label: "Period" }, { label: "Rating", numeric: true }, { label: "Recommendation" }, { label: "Status" }, { label: "Action" }]} empty="No appraisals recorded yet.">
              {appraisals.map((a) => (
                <tr key={a.id}>
                  <td><span className="font-bold text-[#1769E8]">{a.employeeName}</span><span className="block text-xs text-muted-foreground">{a.employeeCode}</span></td>
                  <td>{a.reviewPeriod}</td>
                  <td className="text-right font-bold tabular-nums text-[#C97A00]">{a.rating} / 5</td>
                  <td className="capitalize">{a.recommendedAction}</td>
                  <td><StatusPill tone={a.status === "acknowledged" ? "success" : "info"}>{a.status}</StatusPill></td>
                  <td>{a.status !== "acknowledged" && <Button size="sm" className="border-0 bg-[#08A66C] font-semibold text-white hover:bg-[#14533C]" disabled={busy} onClick={() => runAction(() => acknowledgeAppraisal(token, a.id), "Appraisal acknowledged.")}>Acknowledge</Button>}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </>
      ) : tab === "leaves" ? (
        <>
          <Panel title="Leave types & quota policy" description="Configure paid/unpaid quotas, monthly accrual, carry-forward, and automatic holiday/weekend exclusion.">
            <form onSubmit={(e) => { e.preventDefault(); runAction(() => saveLeavePolicy(token, policyForm).then(() => setPolicyForm({ ...policyForm, code: "", name: "" })), "Leave policy saved."); }} className="grid gap-3.5 border-t-2 border-[#F08A16] bg-[#F8FAFC] p-4 sm:grid-cols-2 lg:grid-cols-4">
              <input className={hrInput} placeholder="Code (e.g. casual)" value={policyForm.code} onChange={(e) => setPolicyForm({ ...policyForm, code: e.target.value })} required />
              <input className={hrInput} placeholder="Name (e.g. Casual Leave)" value={policyForm.name} onChange={(e) => setPolicyForm({ ...policyForm, name: e.target.value })} required />
              <input type="number" min={0} className={hrInput} placeholder="Annual quota" value={policyForm.annualQuota} onChange={(e) => setPolicyForm({ ...policyForm, annualQuota: Number(e.target.value) })} />
              <input type="number" min={0} step="0.5" className={hrInput} placeholder="Monthly accrual" value={policyForm.monthlyAccrual} onChange={(e) => setPolicyForm({ ...policyForm, monthlyAccrual: Number(e.target.value) })} />
              <label className={hrCheck}><input type="checkbox" className="size-4 accent-[#1769E8]" checked={policyForm.isPaid} onChange={(e) => setPolicyForm({ ...policyForm, isPaid: e.target.checked })} /> Paid leave</label>
              <label className={hrCheck}><input type="checkbox" className="size-4 accent-[#1769E8]" checked={policyForm.excludeHolidays} onChange={(e) => setPolicyForm({ ...policyForm, excludeHolidays: e.target.checked })} /> Exclude holidays</label>
              <label className={hrCheck}><input type="checkbox" className="size-4 accent-[#1769E8]" checked={policyForm.excludeWeekends} onChange={(e) => setPolicyForm({ ...policyForm, excludeWeekends: e.target.checked })} /> Exclude Sundays</label>
              <Button type="submit" disabled={busy} className="h-10 rounded-lg border-0 bg-[#1769E8] font-bold text-white hover:bg-[#F08A16]">Save policy</Button>
            </form>
          </Panel>
          <Panel
            title="Run monthly accrual"
            action={
              <div className="flex items-center gap-2">
                <input type="month" className="h-9 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-sm font-semibold text-[#15264B]" value={accrualMonth} onChange={(e) => setAccrualMonth(e.target.value)} />
                <Button size="sm" className="rounded-lg border-0 bg-[#F08A16] font-bold text-white hover:bg-[#D96D00]" disabled={busy || !policies.length} onClick={() => runAction(() => runMonthlyAccrual(token, accrualMonth), `Accrual executed for ${accrualMonth}.`)}>Run accrual</Button>
              </div>
            }
          >
            <WorkspaceTable caption="Leave policies" columns={[{ label: "Type" }, { label: "Annual quota", numeric: true }, { label: "Monthly accrual", numeric: true }, { label: "Paid" }, { label: "Exclusions" }]} empty="No leave policies configured yet.">
              {policies.map((p) => (
                <tr key={p.id}>
                  <td><span className="font-bold text-[#1769E8]">{p.name}</span><span className="block text-xs text-muted-foreground">{p.code}</span></td>
                  <td className="text-right tabular-nums">{p.annualQuota}</td>
                  <td className="text-right tabular-nums">{p.monthlyAccrual}</td>
                  <td><StatusPill tone={p.isPaid ? "success" : "muted"}>{p.isPaid ? "Paid" : "Unpaid"}</StatusPill></td>
                  <td className="text-xs text-muted-foreground">{[p.excludeHolidays && "Holidays", p.excludeWeekends && "Sundays"].filter(Boolean).join(", ") || "None"}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
          <Panel title="Employee leave balances">
            <WorkspaceTable caption="Leave balances" columns={[{ label: "Employee" }, { label: "Type" }, { label: "Accrued", numeric: true }, { label: "Used", numeric: true }, { label: "Available", numeric: true }]} empty="Run monthly accrual to initialize employee balances.">
              {balances.map((b) => (
                <tr key={b.id}>
                  <td className="font-semibold text-[#15264B]">{b.employeeName} <span className="text-xs font-normal text-muted-foreground">({b.employeeCode})</span></td>
                  <td><span className="rounded-full bg-[#EAF2FF] px-2 py-0.5 text-[11px] font-bold uppercase text-[#1769E8]">{b.leaveTypeCode}</span></td>
                  <td className="text-right tabular-nums">{b.accrued}</td>
                  <td className="text-right tabular-nums">{b.used}</td>
                  <td className="text-right font-bold tabular-nums text-[#08A66C]">{b.available}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </>
      ) : (
        <>
          <Panel title="Quick check-in / check-out (GPS geofence ready)" description={punchState.shift ? `Active shift: ${punchState.shift.name} (${punchState.shift.startTime}–${punchState.shift.endTime}, grace ${punchState.shift.graceMinutes}m)` : "Configure a default shift below."}>
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC] p-4">
              <div className="text-sm">
                <p className="font-bold text-[#1769E8]">
                  Check-in: <span className="text-[#15264B]">{punchState.punch?.checkInAt ? new Date(punchState.punch.checkInAt).toLocaleTimeString() : "—"}</span> · Check-out: <span className="text-[#15264B]">{punchState.punch?.checkOutAt ? new Date(punchState.punch.checkOutAt).toLocaleTimeString() : "—"}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Late: {punchState.punch?.lateMinutes ?? 0}m · Worked: {punchState.punch?.workedMinutes ?? 0}m
                  {punchState.punch?.checkInGeo ? ` · Distance: ${punchState.punch.checkInGeo.distanceMeters}m` : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <Button disabled={busy || Boolean(punchState.punch?.checkInAt)} className="rounded-lg border-0 bg-[#08A66C] font-bold text-white hover:bg-[#14533C]" onClick={() => handlePunch("check-in")}><MapPin size={14} aria-hidden="true" /> Check in</Button>
                <Button className="rounded-lg border-0 bg-[#E5484D] font-bold text-white hover:bg-[#E5484D]" disabled={busy || !punchState.punch?.checkInAt || Boolean(punchState.punch?.checkOutAt)} onClick={() => handlePunch("check-out")}>Check out</Button>
              </div>
            </div>
          </Panel>
          <Panel title="Configure shift & geofence">
            <form onSubmit={(e) => { e.preventDefault(); runAction(() => saveShift(token, shiftForm), "Shift saved."); }} className="grid gap-3.5 border-t-2 border-[#F08A16] bg-[#F8FAFC] p-4 sm:grid-cols-2 lg:grid-cols-4">
              <input className={hrInput} placeholder="Shift name" value={shiftForm.name} onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })} required />
              <input type="time" className={hrInput} value={shiftForm.startTime} onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })} />
              <input type="time" className={hrInput} value={shiftForm.endTime} onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })} />
              <input type="number" min={0} className={hrInput} placeholder="Grace minutes" value={shiftForm.graceMinutes} onChange={(e) => setShiftForm({ ...shiftForm, graceMinutes: Number(e.target.value) })} />
              <input className={hrInput} placeholder="Campus Latitude (opt)" value={shiftForm.geoLat} onChange={(e) => setShiftForm({ ...shiftForm, geoLat: e.target.value })} />
              <input className={hrInput} placeholder="Campus Longitude (opt)" value={shiftForm.geoLng} onChange={(e) => setShiftForm({ ...shiftForm, geoLng: e.target.value })} />
              <label className={hrCheck}><input type="checkbox" className="size-4 accent-[#1769E8]" checked={shiftForm.requireGeo} onChange={(e) => setShiftForm({ ...shiftForm, requireGeo: e.target.checked })} /> Enforce GPS fence</label>
              <Button type="submit" disabled={busy} className="h-10 rounded-lg border-0 bg-[#1769E8] font-bold text-white hover:bg-[#F08A16]">Save shift</Button>
            </form>
            <WorkspaceTable caption="Shifts" columns={[{ label: "Shift" }, { label: "Hours" }, { label: "Grace" }, { label: "Geofence" }, { label: "Default" }]} empty="No shifts configured yet.">
              {shifts.map((s) => (
                <tr key={s.id}>
                  <td className="font-bold text-[#1769E8]">{s.name}</td>
                  <td className="tabular-nums">{s.startTime} – {s.endTime}</td>
                  <td className="tabular-nums">{s.graceMinutes}m</td>
                  <td>{s.geoLat != null && s.geoLng != null ? `${s.geoRadiusMeters}m (${s.requireGeo ? "Enforced" : "Optional"})` : "Disabled"}</td>
                  <td>{s.isDefault ? <StatusPill tone="success">Default</StatusPill> : "—"}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
          <Panel title="Biometric / RFID device hook" description="Ready for hardware attendance device integration.">
            <div className="bg-[#F8FAFC] p-4 text-xs text-[#64748B]">
              Send authenticated POST requests to <code className="rounded bg-[#EAF2FF] px-1.5 py-0.5 font-semibold text-[#1769E8]">/api/v1/hr/attendance/biometric-ingest</code> with JSON body:{" "}
              <code className="rounded bg-[#EAF2FF] px-1.5 py-0.5 font-semibold text-[#1769E8]">{"{ employeeCode, type: \"in\" | \"out\", timestamp, deviceId }"}</code>.
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
