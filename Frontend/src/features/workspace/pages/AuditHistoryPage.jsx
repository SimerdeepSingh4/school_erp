import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { fetchAuditEvents } from "@/api/admin.api.js";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";

const PAGE_LIMIT = 30;

const TARGET_TYPES = [
  { value: "", label: "All targets" },
  { value: "school", label: "School profile" },
  { value: "app_user", label: "User account" },
  { value: "academic_session", label: "Academic session" },
  { value: "class", label: "Class" },
  { value: "section", label: "Section" },
  { value: "staff_identity", label: "Staff profile" },
  { value: "teacher_assignment", label: "Teacher assignment" },
];

const ACTION_FILTERS = [
  { value: "", label: "All actions" },
  { value: "school.settings.updated", label: "School settings updated" },
  { value: "role.granted", label: "Role granted" },
  { value: "role.revoked", label: "Role revoked" },
  { value: "user.activated", label: "User activated" },
  { value: "user.deactivated", label: "User suspended" },
];

const columns = [
  { label: "Timestamp" },
  { label: "Action" },
  { label: "Actor" },
  { label: "Target" },
];

function formatDateTime(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatAction(action) {
  const label = String(action ?? "").split(".").pop() || "Unknown action";
  return label.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatMetadataValue(key, value) {
  if (typeof value === "number" && /amount|total|paid|outstanding|balance/i.test(key)) {
    const currency = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 2,
    }).format(value / 100);
    return `${currency} (${value.toLocaleString("en-IN")} paise)`;
  }
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function AuditDetail({ event }) {
  if (!event) {
    return <DataState>Select an audit event to inspect recorded metadata.</DataState>;
  }

  const metadata = event.metadata && typeof event.metadata === "object" ? event.metadata : {};

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
          Audit event #{event.id}
        </p>
        <h2 className="mt-1 text-lg font-bold break-all">{formatAction(event.action)}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{formatDateTime(event.createdAt)}</p>
      </div>

      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-lg border border-border bg-card p-3 text-sm">
        <dt className="text-muted-foreground">Actor</dt>
        <dd className="font-semibold wrap-break-word">
          {event.actorName || (event.actorUserId ? `User #${event.actorUserId}` : "System")}
        </dd>
        <dt className="text-muted-foreground">Target type</dt>
        <dd className="font-semibold">{event.targetType}</dd>
        <dt className="text-muted-foreground">Target ID</dt>
        <dd className="font-semibold tabular-nums">{event.targetId ?? "—"}</dd>
      </dl>

      <div className="space-y-1.5">
        <h3 className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
          Recorded details
        </h3>
        <dl className="divide-y rounded-lg border border-border bg-card text-sm">
          {Object.entries(metadata).map(([key, value]) => (
            <div key={key} className="grid grid-cols-[minmax(7rem,auto)_minmax(0,1fr)] gap-3 px-3 py-2">
              <dt className="font-medium text-muted-foreground">{key}</dt>
              <dd className="break-words font-semibold">{formatMetadataValue(key, value)}</dd>
            </div>
          ))}
          {!Object.keys(metadata).length && <div className="px-3 py-2 text-muted-foreground">No metadata recorded.</div>}
        </dl>
        <details className="rounded-lg border border-border bg-card px-3 py-2 text-xs">
          <summary className="cursor-pointer font-semibold text-muted-foreground">Show raw metadata</summary>
          <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap leading-relaxed text-foreground">
            {JSON.stringify(metadata, null, 2)}
          </pre>
        </details>
      </div>
    </div>
  );
}

export function AuditHistoryPage({ token }) {
  const [events, setEvents] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [targetTypeFilter, setTargetTypeFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchAuditEvents(
      token,
      {
        action: actionFilter || undefined,
        targetType: targetTypeFilter || undefined,
        limit: PAGE_LIMIT,
      },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        const rows = result.events ?? [];
        setEvents(rows);
        setHasMore(rows.length === PAGE_LIMIT);
        setError("");
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setError(failure.message || "Could not load audit history.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, actionFilter, targetTypeFilter, attempt]);

  async function loadOlder() {
    const oldest = events[events.length - 1];
    if (!oldest || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await fetchAuditEvents(token, {
        action: actionFilter || undefined,
        targetType: targetTypeFilter || undefined,
        limit: PAGE_LIMIT,
        beforeId: oldest.id,
      });
      const olderRows = result.events ?? [];
      setEvents((current) => [...current, ...olderRows]);
      setHasMore(olderRows.length === PAGE_LIMIT);
    } catch (failure) {
      setError(failure.message || "Could not load older audit events.");
    } finally {
      setLoadingMore(false);
    }
  }

  const selected =
    events.find((item) => String(item.id) === String(selectedId)) ?? events[0] ?? null;

  return (
    <WorkspaceColumns label="Audit event details" detail={<AuditDetail event={selected} />}>
      <Panel
        title="Audit history"
        description="Server-recorded changes to school profile, roles, account access, and setup."
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              setAttempt((value) => value + 1);
            }}
          >
            <RefreshCw size={14} aria-hidden="true" /> Refresh
          </Button>
        }
      >
        <div className="flex flex-wrap gap-2 border-b border-border p-3">
          <SelectField
            size="compact"
            aria-label="Filter by audit action"
            value={actionFilter}
            onChange={(event) => {
              setLoading(true);
              setActionFilter(event.target.value);
            }}
            wrapperClassName="w-full sm:w-52"
          >
            {ACTION_FILTERS.map((item) => (
              <option key={item.value || "all"} value={item.value}>
                {item.label}
              </option>
            ))}
          </SelectField>
          <SelectField
            size="compact"
            aria-label="Filter by target type"
            value={targetTypeFilter}
            onChange={(event) => {
              setLoading(true);
              setTargetTypeFilter(event.target.value);
            }}
            wrapperClassName="w-full sm:w-48"
          >
            {TARGET_TYPES.map((item) => (
              <option key={item.value || "all"} value={item.value}>
                {item.label}
              </option>
            ))}
          </SelectField>
        </div>

        {loading ? (
          <DataState kind="loading">Loading audit history…</DataState>
        ) : error ? (
          <DataState
            kind="error"
            onRetry={() => {
              setError("");
              setLoading(true);
              setAttempt((value) => value + 1);
            }}
          >
            {error}
          </DataState>
        ) : (
          <>
            <WorkspaceTable
              caption="School audit events"
              columns={columns}
              empty="No audit events match these filters."
              emptyAction={
                (actionFilter || targetTypeFilter) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setLoading(true);
                      setActionFilter("");
                      setTargetTypeFilter("");
                    }}
                  >
                    Clear filters
                  </Button>
                ) : null
              }
            >
              {events.length
                ? events.map((event) => {
                    const isSelected = String(selected?.id) === String(event.id);
                    return (
                      <tr
                        key={event.id}
                        className={isSelected ? "bg-accent" : "hover:bg-muted"}
                      >
                        <td className="whitespace-nowrap text-xs text-muted-foreground">
                          {formatDateTime(event.createdAt)}
                        </td>
                        <td>
                          <button
                            type="button"
                            data-row-select
                          aria-pressed={isSelected}
                            onClick={() => setSelectedId(String(event.id))}
                            className="min-h-11 rounded text-left font-semibold text-primary focus-visible:outline-2 focus-visible:outline-ring md:min-h-7"
                          >
                            {formatAction(event.action)}
                          </button>
                        </td>
                        <td>
                          {event.actorName ||
                            (event.actorUserId ? `User #${event.actorUserId}` : "System")}
                        </td>
                        <td className="whitespace-nowrap text-xs">
                          {event.targetType}
                          {event.targetId ? ` #${event.targetId}` : ""}
                        </td>
                      </tr>
                    );
                  })
                : null}
            </WorkspaceTable>
            {hasMore && (
              <div className="border-t border-border p-3 text-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loadingMore}
                  onClick={loadOlder}
                >
                  {loadingMore ? "Loading older events…" : "Load older events"}
                </Button>
              </div>
            )}
          </>
        )}
      </Panel>
    </WorkspaceColumns>
  );
}
