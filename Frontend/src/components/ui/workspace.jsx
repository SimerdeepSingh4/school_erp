import { AlertCircle, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils.js";
import { Button } from "./button.jsx";

const STATUS_TONES = {
  success: { wrap: "border border-success/20 bg-success-surface text-success", dot: "bg-success" },
  warning: { wrap: "border border-warning/20 bg-warning-surface text-warning", dot: "bg-warning" },
  error: { wrap: "border border-destructive/20 bg-error-surface text-destructive", dot: "bg-destructive" },
  info: { wrap: "border border-info/20 bg-info-surface text-info", dot: "bg-info" },
  accent: { wrap: "border border-border bg-accent text-accent-foreground", dot: "bg-primary" },
  muted: { wrap: "border border-border bg-muted text-muted-foreground", dot: "bg-disabled" },
};

export function StatusPill({ tone = "muted", children, className }) {
  const palette = STATUS_TONES[tone] ?? STATUS_TONES.muted;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[0.7rem] font-medium whitespace-nowrap",
        palette.wrap,
        className,
      )}
    >
      <span className={cn("size-1.5 shrink-0 rounded-full", palette.dot)} aria-hidden="true" />
      {children}
    </span>
  );
}

export function Panel({ title, description, action, children, className }) {
  return (
    <section className={cn("min-w-0 overflow-hidden rounded-xl border border-border bg-card", className)}>
      {title && (
        <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border bg-card px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-[0.9375rem] font-semibold tracking-[-0.01em] text-foreground">{title}</h2>
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function DataState({ kind = "empty", children, onRetry, action }) {
  return (
    <div
      className={cn(
        "flex min-h-13 flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-sm",
        kind === "error" ? "bg-error-surface/50 text-destructive" : "text-muted-foreground",
      )}
      role={kind === "error" ? "alert" : kind === "loading" ? "status" : undefined}
    >
      <p className="flex items-center gap-2">
        {kind === "loading" && (
          <LoaderCircle size={15} className="shrink-0 text-primary motion-safe:animate-spin" aria-hidden="true" />
        )}
        {kind === "error" && (
          <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
        )}
        <span>{children}</span>
      </p>
      <div className="flex items-center gap-2">
        {action}
        {onRetry && <Button type="button" size="sm" variant="outline" onClick={onRetry}>Retry</Button>}
      </div>
    </div>
  );
}

// The row's selection button also provides Enter/Space support and announces selection.
function selectTableRow(event) {
  if (event.target.closest("button, a, input, select, textarea, label, [role='button'], [contenteditable='true']")) return;
  const row = event.target.closest("tr");
  if (row?.parentElement !== event.currentTarget) return;
  row.querySelector("button[data-row-select]:enabled")?.click();
}

export function WorkspaceTable({ caption, columns, children, empty, emptyAction }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-border bg-muted/50 text-[0.6875rem] font-medium tracking-wider uppercase text-muted-foreground">
          <tr>
            {columns.map(({ label, numeric }) => (
              <th key={label} scope="col" className={cn("px-4 py-2.5 whitespace-nowrap font-medium", numeric && "text-right")}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody onClick={selectTableRow} className="divide-y divide-border [&_tr]:transition-colors [&_tr:hover]:bg-muted/40 [&_tr:has(button[data-row-select]:enabled)]:cursor-pointer [&_td]:h-[42px] [&_td]:px-4 [&_td]:py-2">
          {children || (
            <tr>
              <td colSpan={columns.length} className="text-muted-foreground">
                <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>{empty}</span>
                  {emptyAction}
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
