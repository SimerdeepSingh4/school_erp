import { useState } from "react";
import { updateSchoolSettings } from "@/api/admin.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel } from "@/components/ui/workspace.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";

function SchoolSettingsForm({ token, school, onSave }) {
  const [name, setName] = useState(school.name);
  const [code, setCode] = useState(school.code);
  const [feedback, setFeedback] = useState(null);
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const result = await updateSchoolSettings(token, { name, code });
      setName(result.school.name);
      setCode(result.school.code);
      onSave(result.school);
      setFeedback({ saved: true });
    } catch (error) {
      setFeedback({ error: error.message });
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = "h-11 w-full rounded-lg border border-input bg-card px-3 text-base font-normal focus-visible:outline-2 focus-visible:outline-ring";
  return (
    <form onSubmit={submit} className="grid max-w-lg gap-4 p-4 sm:p-5">
      <label className="grid gap-1.5 text-sm font-semibold">School name<input value={name} onChange={(event) => setName(event.target.value)} required className={inputStyle} /></label>
      <label className="grid gap-1.5 text-sm font-semibold">School code<input value={code} onChange={(event) => setCode(event.target.value)} required className={inputStyle} /></label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={saving}>{saving ? "Saving…" : "Save settings"}</Button>
        {feedback?.saved && <p role="status" className="text-sm font-semibold text-success">School settings saved.</p>}
        {feedback?.error && <p role="alert" className="text-sm text-destructive">{feedback.error}</p>}
      </div>
    </form>
  );
}

export function SchoolSettings({ token, school, error, onSave, onRetry }) {
  return (
    <div className="space-y-4">
      <PageHeader title="School settings" />
      <Panel title="School profile">
        {school ? <SchoolSettingsForm token={token} school={school} onSave={onSave} /> :
          error ? <DataState kind="error" onRetry={onRetry}>{error}</DataState> : <DataState kind="loading">Loading school settings…</DataState>}
      </Panel>
    </div>
  );
}
