import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { fetchMyStudentIdCard } from "@/api/documentTemplates.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";
import { IdCardBackDoc, IdCardDoc } from "@/features/documents/DocumentPreview.jsx";

export function StudentProfileTab({ token }) {
  const [profile, setProfile] = useState(null);
  const [idCardData, setIdCardData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwNotice, setPwNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      apiRequest("/api/v1/student/profile", { token, signal: controller.signal }),
      fetchMyStudentIdCard(token, controller.signal).catch(() => ({ approved: false })),
    ])
      .then(([profileRes, idRes]) => {
        if (!controller.signal.aborted) {
          setProfile(profileRes.profile);
          setIdCardData(idRes);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load profile.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    setPwError("");
    setPwNotice("");
    if (newPassword.length < 8) {
      setPwError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("New password and confirmation do not match.");
      return;
    }
    setPwSaving(true);
    try {
      await apiRequest("/api/v1/student/profile/password", {
        method: "POST",
        token,
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwNotice("Password updated successfully.");
    } catch (err) {
      setPwError(err.message || "Could not update password.");
    } finally {
      setPwSaving(false);
    }
  }

  if (loading) return <Panel><DataState kind="loading">Loading profile…</DataState></Panel>;
  if (error || !profile) return <Panel><DataState kind="error">{error || "Profile unavailable."}</DataState></Panel>;

  return (
    <div className="space-y-4">
      {idCardData?.approved && idCardData.template && idCardData.student && (
        <Panel
          title="My Student ID Card"
          description="Approved official school ID card generated with your details."
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
              <Printer size={14} /> Print / Save PDF
            </Button>
          }
        >
          <div className="flex flex-wrap justify-center gap-5 bg-muted/30 p-5">
            <div data-print="student-id-card" className="flex flex-wrap justify-center gap-5">
              <IdCardDoc student={idCardData.student} config={idCardData.template} />
              {idCardData.template?.templates?.id_card?.enableBackSide && (
                <IdCardBackDoc student={idCardData.student} config={idCardData.template} />
              )}
            </div>
          </div>
        </Panel>
      )}
      <Panel title="Personal & enrolment details" description="Your active school record.">
        <dl className="grid gap-4 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {[
            ["Full name", profile.fullName],
            ["Admission / Enrolment no.", profile.admissionNumber],
            ["Email", profile.email || "—"],
            ["School", profile.school || "—"],
            ["Academic session", profile.session || "—"],
            ["Class & section", [profile.className, profile.sectionName].filter(Boolean).join(" · ") || "—"],
            ["Date of birth", profile.dateOfBirth || "—"],
            ["Gender", profile.gender || "—"],
            ["Placement status", profile.status || "active"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border bg-muted/20 p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-semibold capitalize">{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel title="Linked guardians" description="Parent/guardian accounts linked to your student record.">
        {profile.guardians?.length ? (
          <ul className="divide-y divide-border">
            {profile.guardians.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div>
                  <p className="font-semibold">{g.name}</p>
                  <p className="text-xs text-muted-foreground">{g.relationship}{g.email ? ` · ${g.email}` : ""}</p>
                </div>
                <StatusPill tone={g.isVerified ? "success" : "warning"}>
                  {g.isVerified ? "Verified" : "Pending"}
                </StatusPill>
              </li>
            ))}
          </ul>
        ) : (
          <DataState>No guardian accounts are linked yet.</DataState>
        )}
      </Panel>

      <Panel title="Change password" description="Use a strong password with at least 8 characters.">
        <form onSubmit={handlePasswordSubmit} className="grid max-w-lg gap-3 p-4 text-sm">
          <label className="grid gap-1 font-semibold">
            Current password
            <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="h-10 rounded-md border bg-background px-3 font-normal" />
          </label>
          <label className="grid gap-1 font-semibold">
            New password
            <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="h-10 rounded-md border bg-background px-3 font-normal" />
          </label>
          <label className="grid gap-1 font-semibold">
            Confirm new password
            <input type="password" required minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="h-10 rounded-md border bg-background px-3 font-normal" />
          </label>
          {pwError && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">{pwError}</p>}
          {pwNotice && <p role="status" className="rounded-md bg-success-surface p-2 text-xs text-success">{pwNotice}</p>}
          <div>
            <Button type="submit" disabled={pwSaving}>{pwSaving ? "Updating…" : "Update password"}</Button>
          </div>
        </form>
      </Panel>
    </div>
  );
}
