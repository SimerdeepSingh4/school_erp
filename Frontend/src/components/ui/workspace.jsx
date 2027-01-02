import { Children, Fragment, isValidElement, useState } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils.js";
import { Button } from "./button.jsx";

const STATUS_TONES = {
  success: { wrap: "border border-success/20 bg-success-surface text-success", dot: "bg-success" },
  warning: { wrap: "border border-warning/25 bg-warning-surface text-warning", dot: "bg-warning" },
  error: { wrap: "border border-destructive/20 bg-error-surface text-destructive", dot: "bg-destructive" },
  info: { wrap: "border border-info/20 bg-info-surface text-info", dot: "bg-info" },
  accent: { wrap: "border border-primary/20 bg-accent text-accent-foreground", dot: "bg-primary" },
  muted: { wrap: "border border-border bg-muted text-muted-foreground", dot: "bg-disabled" },
};

const KPI_TONES = {
  coral: {
    card: "bg-gradient-to-br from-[#0B63F6] to-[#1E88E5] text-white border-transparent shadow-[0_8px_20px_rgba(11,99,246,0.22)]",
    pillText: "text-[#0B63F6]",
  },
  indigo: {
    card: "bg-gradient-to-br from-[#6C3CE9] to-[#9333EA] text-white border-transparent shadow-[0_8px_20px_rgba(108,60,233,0.22)]",
    pillText: "text-[#6C3CE9]",
  },
  amber: {
    card: "bg-gradient-to-br from-[#F57C00] to-[#FFA726] text-white border-transparent shadow-[0_8px_20px_rgba(245,124,0,0.22)]",
    pillText: "text-[#D96A00]",
  },
  emerald: {
    card: "bg-gradient-to-br from-[#0FA968] to-[#16B978] text-white border-transparent shadow-[0_8px_20px_rgba(15,169,104,0.22)]",
    pillText: "text-[#0B8753]",
  },
  navy: {
    card: "bg-gradient-to-br from-[#08254F] to-[#153E82] text-white border-transparent shadow-[0_8px_20px_rgba(8,37,79,0.22)]",
    pillText: "text-[#08254F]",
  },
  danger: {
    card: "bg-gradient-to-br from-[#DC2626] to-[#EF4444] text-white border-transparent shadow-[0_8px_20px_rgba(220,38,38,0.22)]",
    pillText: "text-destructive",
  },
  soft: {
    card: "bg-card text-foreground border-border border-t-[3px] border-t-[#0B63F6] shadow-[0_2px_10px_rgba(15,35,66,0.04)]",
    pillText: "text-[#0B63F6]",
  },
};

export function KpiTile({ label, value, detail, icon: Icon, tone = "indigo", onClick, actionLabel = "View Details →", className }) {
  const s = KPI_TONES[tone] ?? KPI_TONES.indigo;
  const isLight = tone === "soft";
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "group relative flex min-h-28 w-full min-w-0 flex-col justify-between gap-2.5 overflow-hidden rounded-xl border p-4 text-left transition-all duration-150",
        onClick && "cursor-pointer hover:-translate-y-0.5 hover:brightness-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        s.card,
        className,
      )}
    >
      <div className="relative z-10 flex w-full items-start gap-2.5">
        {Icon && (
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-xl",
              isLight ? "bg-foreground/10 text-current" : "bg-white/22 text-white backdrop-blur-[2px]",
            )}
          >
            <Icon size={19} aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <span className={cn("block truncate text-[10.5px] font-bold uppercase tracking-wider", isLight ? "opacity-75" : "text-white/90")}>
            {label}
          </span>
          <span className="mt-1 block truncate text-xl leading-tight font-extrabold tabular-nums xl:text-2xl">
            {value}
          </span>
        </div>
      </div>
      {(detail || onClick) && (
        <div className="relative z-10 flex w-full flex-wrap items-center justify-between gap-2">
          <span className={cn("min-w-0 flex-1 truncate text-xs font-medium", isLight ? "opacity-80" : "text-white/90")}>
            {detail}
          </span>
          {onClick && (
            <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold shadow-xs transition-transform group-hover:translate-x-0.5", s.pillText)}>
              {actionLabel}
            </span>
          )}
        </div>
      )}
    </Tag>
  );
}

export function StatusPill({ tone = "muted", children, className }) {
  const palette = STATUS_TONES[tone] ?? STATUS_TONES.muted;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[0.72rem] font-semibold whitespace-nowrap",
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
    <section
      className={cn(
        "min-w-0 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-[0_4px_18px_rgba(15,35,66,0.045)]",
        className,
      )}
    >
      {title && (
        <header className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/70 bg-card px-4 py-3.5 sm:px-5">
          <div className="min-w-0 border-l-[3px] border-l-primary pl-3">
            <h2 className="text-base font-bold leading-snug tracking-tight text-foreground">{title}</h2>
            {description && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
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
        "flex min-h-13 flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm",
        kind === "error" ? "bg-error-surface/60 text-destructive" : "text-muted-foreground",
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

function flattenTableRows(children) {
  const result = [];
  for (const child of Children.toArray(children)) {
    if (isValidElement(child) && child.type === Fragment) {
      result.push(...flattenTableRows(child.props.children));
    } else if (child !== null && child !== undefined && child !== false) {
      result.push(child);
    }
  }
  return result;
}

export function WorkspaceTable({
  caption,
  columns,
  children,
  empty,
  emptyAction,
  pageSize = 10,
  paginate = true,
}) {
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(pageSize);

  if (!columns) {
    return (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm [&_thead]:border-b [&_thead]:border-border [&_thead]:bg-[#EEF4FC] [&_thead]:text-[0.7rem] [&_thead]:font-bold [&_thead]:tracking-wider [&_thead]:uppercase [&_thead]:text-[#0F2342] [&_th]:px-4 [&_th]:py-3 [&_th]:whitespace-nowrap [&_tbody]:divide-y [&_tbody]:divide-border/70 [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-accent/45 [&_td]:h-[46px] [&_td]:px-4 [&_td]:py-2.5 [&_tfoot_td]:px-4 [&_tfoot_td]:py-3">
          {caption && <caption className="sr-only">{caption}</caption>}
          {children}
        </table>
      </div>
    );
  }

  const allRows = flattenTableRows(children);
  const totalRows = allRows.length;
  const effectivePageSize = Math.max(1, Number(rowsPerPage) || 10);
  const showPagination = paginate && pageSize !== false && pageSize > 0 && totalRows > Math.min(effectivePageSize, 5) && totalRows > effectivePageSize;
  const totalPages = Math.max(1, Math.ceil(totalRows / effectivePageSize));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * effectivePageSize;
  const visibleRows = paginate && pageSize !== false && pageSize > 0
    ? allRows.slice(startIndex, startIndex + effectivePageSize)
    : allRows;
  const showFooterBar = paginate && pageSize !== false && pageSize > 0 && totalRows > 5 && (totalRows > effectivePageSize || rowsPerPage !== pageSize);

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="border-b border-border bg-[#EEF4FC] text-[0.7rem] font-bold tracking-wider uppercase text-[#0F2342]">
            <tr>
              {columns.map(({ label, numeric }) => (
                <th key={label} scope="col" className={cn("px-4 py-3 whitespace-nowrap", numeric && "text-right")}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody
            onClick={selectTableRow}
            className="divide-y divide-border/80 [&_tr]:transition-colors [&_tr:hover]:bg-accent/45 [&_tr:has(button[data-row-select]:enabled)]:cursor-pointer [&_td]:h-[46px] [&_td]:px-4 [&_td]:py-2.5"
          >
            {visibleRows.length ? visibleRows : (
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

      {(showPagination || showFooterBar) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-[#F5F8FD] px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-muted-foreground tabular-nums">
            <span>
              Showing <strong className="text-foreground">{startIndex + 1}–{Math.min(startIndex + effectivePageSize, totalRows)}</strong> of <strong className="text-foreground">{totalRows}</strong>
            </span>
            <label className="inline-flex items-center gap-1.5">
              <span>Rows</span>
              <select
                aria-label="Rows per page"
                value={effectivePageSize}
                onChange={(e) => {
                  setRowsPerPage(Number(e.target.value));
                  setPage(1);
                }}
                className="h-7 rounded-lg border border-input bg-card px-2 text-xs font-semibold text-foreground outline-none focus-visible:outline-2 focus-visible:outline-ring"
              >
                {[5, 10, 25, 50].map((size) => (
                  <option key={size} value={size}>{size}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-full border-border bg-white px-2.5 font-semibold text-foreground hover:bg-accent disabled:opacity-45"
            >
              <ChevronLeft size={14} aria-hidden="true" />
              Prev
            </Button>
            <span className="rounded-full bg-[#0B63F6] px-3 py-1 text-xs font-bold text-white tabular-nums">
              {currentPage} / {totalPages}
            </span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-full border-border bg-white px-2.5 font-semibold text-foreground hover:bg-accent disabled:opacity-45"
            >
              Next
              <ChevronRight size={14} aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
