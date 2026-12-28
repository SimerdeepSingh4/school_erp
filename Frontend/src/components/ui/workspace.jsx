import { AlertCircle, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils.js";
import { Button } from "./button.jsx";

const STATUS_TONES = {
  success: { wrap: "bg-[#21a878]/15 text-[#137250]", dot: "bg-[#21a878]" },
  warning: { wrap: "bg-[#e6c52b]/25 text-[#7a5c00]", dot: "bg-[#e6c52b]" },
  error: { wrap: "bg-[#e16445]/15 text-[#b53d21]", dot: "bg-[#e16445]" },
  info: { wrap: "bg-[#00618f]/12 text-[#00618f]", dot: "bg-[#00618f]" },
  accent: { wrap: "bg-[#d86ba8]/18 text-[#96366d]", dot: "bg-[#d86ba8]" },
  muted: { wrap: "bg-disabled-surface text-disabled", dot: "bg-disabled" },
};

export function StatusPill({ tone = "muted", children, className }) {
  const palette = STATUS_TONES[tone] ?? STATUS_TONES.muted;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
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
    <section className={cn("min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-[0_3px_12px_rgba(0,97,143,0.06)]", className)}>
      {title && (
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border bg-[#f4f8fb] px-5 py-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#0A3B6E]">{title}</h2>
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
        <thead className="border-b-2 border-[#F8B508] bg-[#0A3B6E] text-xs font-bold tracking-wide uppercase text-white">
          <tr>
            {columns.map(({ label, numeric }) => (
              <th key={label} scope="col" className={cn("px-4 py-3 whitespace-nowrap font-bold text-white", numeric && "text-right")}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody onClick={selectTableRow} className="[&_tr:has(button[data-row-select]:enabled)]:cursor-pointer [&_tr:nth-child(even)]:bg-[#f8fbfd] [&_tr:hover]:bg-[#e9f5fb] divide-y divide-border/80 [&_td]:h-[46px] [&_td]:px-4 [&_td]:py-2.5">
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
