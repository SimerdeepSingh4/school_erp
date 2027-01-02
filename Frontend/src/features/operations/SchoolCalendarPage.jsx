import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DownloadCloud } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";
import { SchoolCalendarView } from "./SchoolCalendarView.jsx";

function HolidayImportPanel({ token, sessionId, onImported, onClose }) {
  const [source, setSource] = useState("india");
  const [customUrl, setCustomUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [err, setErr] = useState("");

  async function fetchPreview(e) {
    e?.preventDefault();
    setLoading(true);
    setErr("");
    try {
      const params = new URLSearchParams();
      if (sessionId) params.set("sessionId", sessionId);
      if (customUrl.trim()) params.set("url", customUrl.trim());
      else params.set("source", source);
      const res = await apiRequest(`/api/v1/services/calendar/holidays/preview?${params}`, { token });
      setPreview(res);
      const defaults = new Set(
        (res.holidays ?? [])
          .filter((h) => !h.alreadyAdded)
          .map((h) => `${h.eventDate}::${h.title}`),
      );
      setSelected(defaults);
    } catch (error) {
      setErr(error.message || "Could not fetch holidays from Google Calendar.");
    } finally {
      setLoading(false);
    }
  }

  function toggle(key) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function submitImport() {
    if (!preview) return;
    const chosen = (preview.holidays ?? []).filter(
      (h) => !h.alreadyAdded && selected.has(`${h.eventDate}::${h.title}`),
    );
    if (!chosen.length) {
      setErr("Select at least one holiday to import.");
      return;
    }
    setImporting(true);
    setErr("");
    try {
      const res = await apiRequest("/api/v1/services/calendar/holidays/import", {
        token,
        method: "POST",
        body: JSON.stringify({ sessionId, holidays: chosen }),
      });
      await onImported(res);
    } catch (error) {
      setErr(error.message || "Could not import holidays.");
    } finally {
      setImporting(false);
    }
  }

  const available = (preview?.holidays ?? []).filter((h) => !h.alreadyAdded);

  return (
    <Panel
      title="Import holidays from Google Calendar"
      description="Fetches public holidays from Google Calendar (.ics). Uncheck any holiday your school doesn't observe—or remove it later anytime."
      action={<Button type="button" size="sm" variant="ghost" onClick={onClose}>Close</Button>}
    >
      <div className="space-y-4 p-4">
        <form onSubmit={fetchPreview} className="grid gap-3 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end">
          <label className="grid gap-1 text-xs font-semibold">
            Holiday calendar
            <select
              value={source}
              onChange={(e) => { setSource(e.target.value); setCustomUrl(""); }}
              className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
            >
              <option value="india">India Public Holidays (Google Calendar)</option>
              <option value="us">United States Holidays (Google Calendar)</option>
              <option value="uk">United Kingdom Holidays (Google Calendar)</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold">
            Or custom Google Calendar .ics URL (optional)
            <input
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"
              className="h-9 rounded-md border bg-background px-3 text-sm font-normal"
            />
          </label>
          <Button type="submit" disabled={loading}>
            <DownloadCloud size={15} /> {loading ? "Fetching…" : "Preview holidays"}
          </Button>
        </form>

        {err && <DataState kind="error">{err}</DataState>}

        {preview && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Found <strong>{preview.holidays.length}</strong> holiday(s) in{" "}
                <strong>{preview.session?.name || "this session"}</strong> ({selected.size} selected).
              </span>
              {available.length > 0 && (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => setSelected(new Set(available.map((h) => `${h.eventDate}::${h.title}`)))}
                  >
                    Select all
                  </Button>
                  <Button type="button" size="xs" variant="ghost" onClick={() => setSelected(new Set())}>
                    Clear
                  </Button>
                </div>
              )}
            </div>

            {!preview.holidays.length ? (
              <DataState>No holidays found inside this academic session’s date range.</DataState>
            ) : (
              <div className="max-h-72 overflow-y-auto rounded-lg border">
                <ul className="divide-y divide-border text-sm">
                  {preview.holidays.map((h) => {
                    const key = `${h.eventDate}::${h.title}`;
                    const checked = selected.has(key);
                    return (
                      <li key={key} className="flex items-center justify-between gap-3 px-3 py-2">
                        <label className={`flex flex-1 items-center gap-2.5 ${h.alreadyAdded ? "opacity-60" : "cursor-pointer"}`}>
                          <input
                            type="checkbox"
                            disabled={h.alreadyAdded}
                            checked={!h.alreadyAdded && checked}
                            onChange={() => toggle(key)}
                          />
                          <span className="min-w-24 font-semibold tabular-nums text-xs text-muted-foreground">
                            {h.eventDate}
                          </span>
                          <span className="font-medium">{h.title}</span>
                        </label>
                        {h.alreadyAdded && <StatusPill tone="muted">Already added</StatusPill>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button type="button" disabled={importing || selected.size === 0} onClick={submitImport}>
                {importing ? "Importing…" : `Import ${selected.size} selected`}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}

export function SchoolCalendarPage({ token, session, canManage = false }) {
  const [pickedSessionId, setPickedSessionId] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const activeSessionId = pickedSessionId || session?.id || "";

  const query = useQuery({
    queryKey: ["school-calendar", token, activeSessionId],
    gcTime: 0,
    queryFn: ({ signal }) => {
      const qs = activeSessionId ? `?sessionId=${encodeURIComponent(activeSessionId)}` : "";
      return apiRequest(`/api/v1/services/calendar${qs}`, { token, signal });
    },
  });

  const sessions = query.data?.sessions ?? [];
  const currentSession = query.data?.session ?? session ?? null;

  async function handleCreate(payload) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest("/api/v1/services/calendar", {
        token,
        method: "POST",
        body: JSON.stringify({ ...payload, sessionId: currentSession?.id }),
      });
      await query.refetch();
      setNotice("Event added to school calendar.");
      return null;
    } catch (err) {
      return err.message || "Could not create event.";
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdate(eventId, payload) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/services/calendar/${encodeURIComponent(eventId)}`, {
        token,
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      await query.refetch();
      setNotice("Calendar event updated.");
      return null;
    } catch (err) {
      return err.message || "Could not update event.";
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(eventId) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/services/calendar/${encodeURIComponent(eventId)}`, {
        token,
        method: "DELETE",
      });
      await query.refetch();
      setNotice("Event removed from calendar.");
    } catch (err) {
      setError(err.message || "Could not remove event.");
    } finally {
      setBusy(false);
    }
  }

  async function handleImported(res) {
    await query.refetch();
    setShowImport(false);
    setNotice(
      res.importedCount
        ? `Imported ${res.importedCount} holiday(s) from Google Calendar. Exam date sheets will automatically avoid these dates.`
        : "No new holidays were imported (all selected dates were already present).",
    );
  }

  async function handleToggleHoliday(date, holiday) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest("/api/v1/services/calendar/holiday-toggle", {
        token,
        method: "POST",
        body: JSON.stringify({ sessionId: currentSession?.id, date, holiday }),
      });
      await query.refetch();
      setNotice(holiday ? `${date} marked as a school holiday.` : `${date} marked as a working school day.`);
    } catch (err) {
      setError(err.message || "Could not update the school holiday setting.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResetHolidays() {
    if (!window.confirm(`Remove all school holidays for ${currentSession?.name || "this academic session"}? Other calendar events will remain.`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest("/api/v1/services/calendar/holidays/reset", {
        token,
        method: "POST",
        body: JSON.stringify({ sessionId: currentSession?.id }),
      });
      await query.refetch();
      setNotice(`Removed ${result.removedCount} school holiday${result.removedCount === 1 ? "" : "s"}.`);
    } catch (err) {
      setError(err.message || "Could not reset school holidays.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="School Calendar"
        context={currentSession?.name}
        description="Manage school holidays, examinations, PTMs, and important school events."
        actions={
          sessions.length > 1 && (
            <label className="flex items-center gap-2 rounded-full border border-[#C9DFFE] bg-white/95 px-3 py-1 text-xs font-bold text-[#0B1F49] shadow-2xs">
              Session
              <select
                value={currentSession?.id || activeSessionId}
                onChange={(e) => setPickedSessionId(e.target.value)}
                className="h-7 cursor-pointer rounded-full bg-transparent px-1 text-xs font-bold text-[#1769E8] outline-none"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
          )
        }
      />

      {error && <DataState kind="error">{error}</DataState>}
      {notice && (
        <p role="status" className="rounded-lg bg-success-surface p-3 text-sm text-success">
          {notice}
        </p>
      )}

      {canManage && showImport && (
        <HolidayImportPanel
          token={token}
          sessionId={currentSession?.id}
          onImported={handleImported}
          onClose={() => setShowImport(false)}
        />
      )}

      {query.isError ? (
        <DataState kind="error" onRetry={query.refetch}>Could not load school calendar.</DataState>
      ) : query.isPending ? (
        <DataState kind="loading">Loading school calendar…</DataState>
      ) : (
        <SchoolCalendarView
          events={query.data?.events ?? []}
          canManage={canManage}
          busy={busy}
          onCreate={handleCreate}
          onUpdate={handleUpdate}
          onDelete={handleDelete}
          onToggleHoliday={handleToggleHoliday}
          headerActions={
            canManage && (
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" className="rounded-full bg-[#1769E8] px-3.5 text-white hover:bg-[#1255C2]" onClick={() => setShowImport((v) => !v)}>
                  <DownloadCloud size={14} /> Import holidays
                </Button>
                <Button type="button" size="sm" className="rounded-full bg-[#E5484D] px-3.5 text-white hover:bg-[#C8373C]" onClick={handleResetHolidays} disabled={busy}>
                  Reset holidays
                </Button>
              </div>
            )
          }
        />
      )}
    </div>
  );
}
