import { useState } from "react";
import { CalendarDays, CheckCircle2, Lock, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { Panel } from "@/components/ui/workspace.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";
import { cn } from "@/lib/utils.js";
import { SetupDialog } from "./SetupDialog.jsx";
import { nextLocalDate } from "./useLocalDate.js";

function getSuggestedSession(sessions, today) {
  const latestYear = sessions.reduce((maxYear, item) => {
    const startYear = Number.parseInt(String(item.startDate || "").slice(0, 4), 10);
    return Number.isInteger(startYear) && startYear > maxYear ? startYear : maxYear;
  }, Number.parseInt(today.slice(0, 4), 10));
  const nextStartYear = latestYear + 1;
  return {
    name: `${nextStartYear}-${nextStartYear + 1}`,
    startDate: `${nextStartYear}-04-01`,
    endDate: `${nextStartYear + 1}-03-31`,
  };
}

export function SessionsSetup({
  sessions,
  currentSession,
  viewedSessionId,
  today,
  busy,
  inputStyle,
  sessionNameRef,
  onSelectSession,
  onCreateSession,
  onActivateSession,
  onCloseSession,
}) {
  const [schedulingSession, setSchedulingSession] = useState(false);
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [formError, setFormError] = useState("");
  const [closeTarget, setCloseTarget] = useState(null);
  const [sessionQuery, setSessionQuery] = useState("");
  const [sessionFilter, setSessionFilter] = useState("all");

  const filteredSessions = sessions.filter((session) => {
    const isClosed = session.status === "closed";
    const isCurrent = session.id === currentSession?.id;
    const isUpcoming = !isClosed && today < session.startDate;
    if (sessionFilter === "current" && !isCurrent) return false;
    if (sessionFilter === "upcoming" && !isUpcoming) return false;
    if (sessionFilter === "closed" && !isClosed) return false;
    const q = sessionQuery.trim().toLowerCase();
    if (!q) return true;
    return `${session.name} ${session.startDate} ${session.endDate}`
      .toLowerCase()
      .includes(q);
  });

  function fillSuggested() {
    const suggested = getSuggestedSession(sessions, today);
    setName(suggested.name);
    setStartDate(suggested.startDate);
    setEndDate(suggested.endDate);
    setSchedulingSession(suggested.startDate > today);
    setFormError("");
    sessionNameRef.current?.focus();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError("Enter a session name.");
      sessionNameRef.current?.focus();
      return;
    }
    if (!startDate || !endDate) {
      setFormError("Choose both start and end dates.");
      return;
    }
    if (schedulingSession && startDate <= today) {
      setFormError("Choose a future start date to schedule an upcoming session.");
      return;
    }
    if (startDate > endDate) {
      setFormError("End date must be on or after the start date.");
      return;
    }
    if (sessions.some((item) => item.name.toLowerCase() === trimmed.toLowerCase())) {
      setFormError("This session already exists.");
      return;
    }
    const err = await onCreateSession({
      name: trimmed,
      startDate,
      endDate,
      activateOnStart: true,
    });
    if (err) {
      setFormError(err);
      return;
    }
    setName("");
    setStartDate("");
    setEndDate("");
    setSchedulingSession(false);
  }

  return (
    <WorkspaceColumns
      label="Create or schedule academic session"
      detail={
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">
                {schedulingSession ? "Schedule upcoming session" : "Add academic session"}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                A future session activates automatically on its start date.
              </p>
            </div>
            <Button type="button" size="xs" variant="outline" onClick={fillSuggested} disabled={busy}>
              Suggest next year
            </Button>
          </div>

          <form className="grid gap-3" onSubmit={handleSubmit}>
            <label className="grid gap-1 text-sm font-semibold">
              Session name
              <input
                name="name"
                ref={sessionNameRef}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setFormError("");
                }}
                className={inputStyle}
                placeholder="e.g. 2027-2028"
                required
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              <label className="grid gap-1 text-sm font-semibold">
                Start date
                <input
                  name="startDate"
                  type="date"
                  value={startDate}
                  min={schedulingSession ? nextLocalDate(today) : undefined}
                  onChange={(event) => {
                    setStartDate(event.target.value);
                    setFormError("");
                  }}
                  className={inputStyle}
                  required
                />
              </label>
              <label className="grid gap-1 text-sm font-semibold">
                End date
                <input
                  name="endDate"
                  type="date"
                  value={endDate}
                  onChange={(event) => {
                    setEndDate(event.target.value);
                    setFormError("");
                  }}
                  className={inputStyle}
                  required
                />
              </label>
            </div>

            {formError && (
              <p role="alert" className="rounded-md bg-error-surface px-3 py-2 text-xs font-medium text-destructive">
                {formError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="submit" disabled={busy} className="w-full sm:w-auto">
                <Plus size={16} aria-hidden="true" />
                {schedulingSession ? "Schedule session" : "Add session"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSchedulingSession((value) => !value);
                  setFormError("");
                }}
              >
                {schedulingSession ? "Use any start date" : "Require future date"}
              </Button>
            </div>
          </form>
        </div>
      }
    >
      <Panel
        title="Academic sessions"
        description={`${sessions.length} ${sessions.length === 1 ? "session" : "sessions"} · Current session follows calendar dates or explicit activation`}
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setSchedulingSession(true);
              sessionNameRef.current?.focus();
            }}
          >
            <CalendarDays size={15} aria-hidden="true" /> Schedule upcoming
          </Button>
        }
      >
        {!currentSession && (
          <div className="border-b border-border bg-warning-surface px-4 py-2.5 text-sm text-warning">
            No current active session for today ({today}). Create or activate a session.
          </div>
        )}
        <div className="space-y-2.5 border-b border-border p-3">
          <div className="flex items-center gap-2 rounded-lg border border-input bg-card px-3 focus-within:outline-2 focus-within:outline-ring">
            <Search size={15} aria-hidden="true" className="shrink-0 text-muted-foreground" />
            <input
              type="search"
              aria-label="Filter academic sessions"
              placeholder="Search sessions by year or date…"
              value={sessionQuery}
              onChange={(event) => setSessionQuery(event.target.value)}
              className="h-9 min-w-0 w-full text-sm outline-none"
            />
            {sessionQuery && (
              <button
                type="button"
                aria-label="Clear session search"
                onClick={() => setSessionQuery("")}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter sessions by status">
            {[
              { id: "all", label: `All (${sessions.length})` },
              { id: "current", label: "Current" },
              { id: "upcoming", label: "Upcoming" },
              { id: "closed", label: "Closed" },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setSessionFilter(pill.id)}
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors ${
                  sessionFilter === pill.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
        {filteredSessions.length ? (
          <ul className="divide-y divide-border">
            {filteredSessions.map((session) => {
              const isCurrent = session.id === currentSession?.id;
              const isViewed = session.id === viewedSessionId;
              const isClosed = session.status === "closed";
              const isUpcoming = !isClosed && today < session.startDate;
              const isEnded = !isClosed && today > session.endDate;

              return (
                <li
                  key={session.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-3 px-4 py-3.5",
                    isViewed && "bg-accent/55",
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold">{session.name}</p>
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-success-surface px-2 py-0.5 text-xs font-semibold text-success">
                          <CheckCircle2 size={12} aria-hidden="true" /> Current
                        </span>
                      )}
                      {isClosed && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-disabled-surface px-2 py-0.5 text-xs font-semibold text-disabled">
                          <Lock size={12} aria-hidden="true" /> Closed
                        </span>
                      )}
                      {isUpcoming && (
                        <span className="rounded-md bg-info-surface px-2 py-0.5 text-xs font-semibold text-info">
                          Upcoming
                        </span>
                      )}
                      {isEnded && (
                        <span className="rounded-md bg-warning-surface px-2 py-0.5 text-xs font-semibold text-warning">
                          Ended
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground tabular-nums">
                      {session.startDate} – {session.endDate}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isViewed && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => onSelectSession(session.id)}
                      >
                        Select
                      </Button>
                    )}
                    {!isCurrent && !isClosed && onActivateSession && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => onActivateSession(session.id)}
                      >
                        Set active
                      </Button>
                    )}
                    {!isClosed && onCloseSession && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        disabled={busy}
                        onClick={() => setCloseTarget(session)}
                      >
                        Close
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">No academic sessions configured yet.</p>
        )}
      </Panel>

      {closeTarget && (
        <SetupDialog
          title={`Close ${closeTarget.name}?`}
          description="Closing an academic session makes its classes, sections, subjects, and teacher assignments read-only."
          onClose={() => !busy && setCloseTarget(null)}
        >
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              data-initial-focus
              disabled={busy}
              onClick={() => setCloseTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                const err = await onCloseSession(closeTarget.id);
                if (!err) setCloseTarget(null);
              }}
            >
              {busy ? "Closing…" : "Close session"}
            </Button>
          </div>
        </SetupDialog>
      )}
    </WorkspaceColumns>
  );
}
