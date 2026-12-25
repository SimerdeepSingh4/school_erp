import { useRef, useState } from "react";
import { Building2, Download, History, Lock, Mail, Shield } from "lucide-react";
import { updateSchoolSettings } from "@/api/admin.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel } from "@/components/ui/workspace.jsx";
import { ModuleNavigation } from "@/components/layout/ModuleNavigation.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";
import { AuditHistoryPage } from "./AuditHistoryPage.jsx";
import { UserAccessManagement } from "./UserAccessManagement.jsx";

const adminTabs = [
  { id: "settings", label: "School profile", icon: Building2 },
  { id: "users", label: "Users & access", icon: Shield },
  { id: "audit", label: "Audit history", icon: History },
  { id: "exports", label: "Data exports", icon: Download },
  { id: "communications", label: "Communications", icon: Mail },
  { id: "security", label: "Security & sessions", icon: Lock },
  { id: "authorization-policy", label: "Authorization policy", icon: Shield },
  { id: "custom-roles", label: "Custom roles", icon: Shield },
];

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(value));
}

function SchoolSettingsForm({ token, school, onSave }) {
  const [name, setName] = useState(school.name);
  const [code, setCode] = useState(school.code);
  const [fieldErrors, setFieldErrors] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef(null);
  const codeRef = useRef(null);

  const isDirty = name !== school.name || code !== school.code;

  function resetDraft() {
    setName(school.name);
    setCode(school.code);
    setFieldErrors({});
    setFeedback(null);
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    setFieldErrors({});
    try {
      const result = await updateSchoolSettings(token, { name, code });
      setName(result.school.name);
      setCode(result.school.code);
      onSave(result.school);
      setFeedback({ saved: true });
    } catch (error) {
      const nextFieldErrors = {};
      for (const item of error.fields ?? []) {
        if (item.field && !nextFieldErrors[item.field]) {
          nextFieldErrors[item.field] = item.message;
        }
      }
      setFieldErrors(nextFieldErrors);
      if (nextFieldErrors.name) nameRef.current?.focus();
      else if (nextFieldErrors.code) codeRef.current?.focus();
      setFeedback({ error: error.message });
    } finally {
      setSaving(false);
    }
  }

  const inputStyle =
    "h-11 w-full rounded-lg border border-input bg-card px-3 text-base font-normal focus-visible:outline-2 focus-visible:outline-ring";

  return (
    <form onSubmit={submit} className="grid max-w-lg gap-4 p-4 sm:p-5" noValidate>
      <div className="grid gap-1.5">
        <label htmlFor="school-name-input" className="text-sm font-semibold">
          School name
        </label>
        <input
          id="school-name-input"
          ref={nameRef}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setFeedback(null);
          }}
          aria-invalid={Boolean(fieldErrors.name)}
          required
          className={inputStyle}
        />
        {fieldErrors.name && (
          <p className="text-xs font-medium text-destructive">{fieldErrors.name}</p>
        )}
      </div>

      <div className="grid gap-1.5">
        <label htmlFor="school-code-input" className="text-sm font-semibold">
          School code
        </label>
        <input
          id="school-code-input"
          ref={codeRef}
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setFeedback(null);
          }}
          aria-invalid={Boolean(fieldErrors.code)}
          required
          className={inputStyle}
        />
        <p className="text-xs text-muted-foreground">
          Used on public admission links and school-scoped identifiers.
        </p>
        {fieldErrors.code && (
          <p className="text-xs font-medium text-destructive">{fieldErrors.code}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={saving || !isDirty}>
          {saving ? "Saving…" : "Save settings"}
        </Button>
        {isDirty && (
          <Button type="button" variant="outline" size="lg" disabled={saving} onClick={resetDraft}>
            Discard
          </Button>
        )}
        {isDirty && !saving && (
          <span className="rounded bg-warning-surface px-2 py-0.5 text-xs font-semibold text-warning">
            Unsaved changes
          </span>
        )}
        {feedback?.saved && (
          <p role="status" className="text-sm font-semibold text-success">
            School settings saved.
          </p>
        )}
        {feedback?.error && (
          <p role="alert" className="text-sm text-destructive">
            {feedback.error}
          </p>
        )}
      </div>
    </form>
  );
}

function SchoolProfileSummary({ school, onNavigate }) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">Instance summary</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          All profile changes are recorded in the school audit trail.
        </p>
      </div>
      {school ? (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-lg border border-border bg-card p-3 text-sm">
          <dt className="text-muted-foreground">School ID</dt>
          <dd className="font-semibold tabular-nums">{school.id}</dd>
          <dt className="text-muted-foreground">Code</dt>
          <dd className="font-semibold">{school.code}</dd>
          <dt className="text-muted-foreground">Created</dt>
          <dd className="font-semibold">{formatDate(school.created_at)}</dd>
        </dl>
      ) : (
        <DataState>School metadata will appear once loaded.</DataState>
      )}
      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        <Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "users" })}>
          Manage users & access
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "audit" })}>
          View audit history
        </Button>
      </div>
    </div>
  );
}

export function SchoolSettings({
  token,
  currentUserId,
  school,
  error,
  tab = "settings",
  onSave,
  onRetry,
  onNavigate,
}) {
  return (
    <div className="space-y-4">
      <PageHeader
        title="School administration"
        context={school ? `${school.name} · Code ${school.code}` : "Profile, user access, and audit trail"}
      />
      <ModuleNavigation
        label="Administration sections"
        items={adminTabs}
        current={tab}
        onSelect={(nextTab) => onNavigate({ page: nextTab })}
      />
      {tab === "users" ? (
        <UserAccessManagement
          token={token}
          currentUserId={currentUserId}
          onNavigate={onNavigate}
        />
      ) : tab === "audit" ? (
        <AuditHistoryPage token={token} />
      ) : (
        <WorkspaceColumns
          label="School instance details"
          detail={<SchoolProfileSummary school={school} onNavigate={onNavigate} />}
        >
          <Panel
            title="School profile"
            description="Update the display name and public admission code for this school."
          >
            {school ? (
              <SchoolSettingsForm token={token} school={school} onSave={onSave} />
            ) : error ? (
              <DataState kind="error" onRetry={onRetry}>
                {error}
              </DataState>
            ) : (
              <DataState kind="loading">Loading school settings…</DataState>
            )}
          </Panel>
        </WorkspaceColumns>
      )}
    </div>
  );
}
