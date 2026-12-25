import { useEffect, useState } from "react";
import { fetchAuthorizationPolicy, saveAuthorizationPolicy } from "@/api/adminControls.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel } from "@/components/ui/workspace.jsx";

const fields = [
  ["payroll.principalApprovalRequired", "Require Principal approval before payroll is finalized"],
  ["payroll.accountantCanProcess", "Allow an Accountant to process approved payroll"],
  ["refunds.twoPersonApprovalRequired", "Require two different people for refunds"],
  ["refunds.requesterCanApprove", "Allow the requester to approve their own finance request"],
  ["admissions.admissionsStaffCanConfirmEnrollment", "Allow Admissions staff to confirm enrolment"],
  ["attendance.teachersCanCorrectPastAttendance", "Allow teachers to correct past attendance"],
  ["results.examinationControllerReviewRequired", "Require Examination Controller review before result release"],
  ["approvals.sameDepartmentApprovalAllowed", "Allow approval by someone from the same department"],
];

function read(policy, path) {
  return path.split(".").reduce((value, key) => value?.[key], policy) === true;
}

function update(policy, path, value) {
  const [group, field] = path.split(".");
  return { ...policy, [group]: { ...policy[group], [field]: value } };
}

export function AdminAuthorizationPolicyPanel({ token }) {
  const [policy, setPolicy] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetchAuthorizationPolicy(token, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setPolicy(result.policy); })
      .catch((err) => { if (!controller.signal.aborted) setError(err.message || "Could not load authorization policy."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token]);

  async function submit(event) {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    try {
      const result = await saveAuthorizationPolicy(token, policy);
      setPolicy(result.policy); setNotice("Authorization policy saved.");
    } catch (err) {
      setError(err.message || "Could not save authorization policy.");
    } finally { setSaving(false); }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Authorization policy" context="Approval rules that can restrict school workflows" />
      {error && <DataState kind="error">{error}</DataState>}
      {notice && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{notice}</p>}
      {loading || !policy ? <Panel><DataState kind="loading">Loading authorization policy…</DataState></Panel> : (
        <form onSubmit={submit} className="space-y-4">
          <Panel title="Workflow approvals" description="These settings add restrictions. They never grant access by themselves.">
            <div className="divide-y divide-border">
              {fields.map(([path, label]) => (
                <label key={path} className="flex items-start gap-3 p-4 text-sm">
                  <input type="checkbox" checked={read(policy, path)} onChange={(event) => setPolicy((current) => update(current, path, event.target.checked))} className="mt-0.5" />
                  <span><span className="font-semibold">{label}</span><span className="mt-1 block text-muted-foreground">Stored as a server-side restriction for the corresponding workflow.</span></span>
                </label>
              ))}
            </div>
          </Panel>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save authorization policy"}</Button>
        </form>
      )}
    </div>
  );
}
