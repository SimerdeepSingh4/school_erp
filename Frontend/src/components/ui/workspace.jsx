import { Children, Fragment, isValidElement, useState } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils.js";
import { Button } from "./button.jsx";

const STATUS_TONES = {
  success: { wrap: "bg-[#08A66C] text-white shadow-2xs", dot: "bg-white" },
  warning: { wrap: "bg-[#F08A16] text-white shadow-2xs", dot: "bg-white" },
  error: { wrap: "bg-[#E5484D] text-white shadow-2xs", dot: "bg-white" },
  info: { wrap: "bg-[#1769E8] text-white shadow-2xs", dot: "bg-white" },
  accent: { wrap: "bg-[#873BE8] text-white shadow-2xs", dot: "bg-white" },
  muted: { wrap: "bg-[#64748B] text-white shadow-2xs", dot: "bg-white/85" },
};

const KPI_TONES = {
  coral: {
    card: "bg-[#1769E8] text-white border-transparent shadow-[0_6px_16px_rgba(23,105,232,0.18)]",
    pillText: "text-[#1769E8]",
  },
  indigo: {
    card: "bg-[#873BE8] text-white border-transparent shadow-[0_6px_16px_rgba(135,59,232,0.18)]",
    pillText: "text-[#873BE8]",
  },
  amber: {
    card: "bg-[#F08A16] text-white border-transparent shadow-[0_6px_16px_rgba(240,138,22,0.18)]",
    pillText: "text-[#D96D00]",
  },
  emerald: {
    card: "bg-[#08A66C] text-white border-transparent shadow-[0_6px_16px_rgba(8,166,108,0.18)]",
    pillText: "text-[#08A66C]",
  },
  navy: {
    card: "bg-[#0B1F49] text-white border-transparent shadow-[0_6px_16px_rgba(11,31,73,0.18)]",
    pillText: "text-[#0B1F49]",
  },
  danger: {
    card: "bg-[#E5484D] text-white border-transparent shadow-[0_6px_16px_rgba(229,72,77,0.18)]",
    pillText: "text-[#E5484D]",
  },
  soft: {
    card: "bg-card text-foreground border-border border-t-[3px] border-t-[#0B63F6] shadow-[0_2px_10px_rgba(15,35,66,0.04)]",
    pillText: "text-[#0B63F6]",
  },
};

const PANEL_ACCENTS = {
  blue: "border-t-4 border-t-[#1769E8]",
  purple: "border-t-4 border-t-[#873BE8]",
  emerald: "border-t-4 border-t-[#08A66C]",
  orange: "border-t-4 border-t-[#F08A16]",
  red: "border-t-4 border-t-[#E5484D]",
  navy: "border-t-4 border-t-[#0B1F49]",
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
        "group relative flex min-h-28 w-full min-w-0 flex-col justify-between gap-2.5 overflow-hidden rounded-2xl border p-4 text-left transition-all duration-150",
        onClick && "cursor-pointer hover:-translate-y-0.5 hover:brightness-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        s.card,
        className,
      )}
    >
      {Icon && !isLight && (
        <Icon
          size={64}
          aria-hidden="true"
          className="pointer-events-none absolute -right-2 -bottom-2 text-white/15"
        />
      )}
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
          <span className="mt-1 block truncate text-[1.6rem] leading-tight font-extrabold tabular-nums">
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

export function Panel({ title, description, action, accent, children, className }) {
  return (
    <section
      className={cn(
        "min-w-0 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_3px_14px_rgba(11,31,73,0.05)]",
        accent ? PANEL_ACCENTS[accent] : "",
        className,
      )}
    >
      {title && (
        <header className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[#E2E8F0] bg-white px-5 py-3.5">
          <div className="min-w-0 border-l-4 border-l-[#0B1F49] pl-3">
            <h2 className="text-[1rem] font-extrabold leading-snug tracking-tight text-[#0B1F49]">{title}</h2>
            {description && <p className="mt-0.5 text-xs leading-relaxed text-[#64748B]">{description}</p>}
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
        <table className="w-full border-collapse text-left text-sm [&_thead]:border-b [&_thead]:border-[#E2E8F0] [&_thead]:bg-[#0B1F49] [&_thead]:text-[0.7rem] [&_thead]:font-bold [&_thead]:tracking-wider [&_thead]:uppercase [&_thead]:text-white [&_th]:px-4 [&_th]:py-3 [&_th]:whitespace-nowrap [&_tbody]:divide-y [&_tbody]:divide-[#E2E8F0] [&_tbody_tr]:bg-white [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-[#F8FAFC] [&_td]:h-[46px] [&_td]:px-4 [&_td]:py-2.5 [&_tfoot_td]:px-4 [&_tfoot_td]:py-3">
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
          <thead className="border-b border-[#E2E8F0] bg-[#0B1F49] text-[0.7rem] font-bold tracking-wider uppercase text-white">
            <tr>
              {columns.map(({ label, numeric }) => (
                <th key={label} scope="col" className={cn("px-4 py-3 whitespace-nowrap", numeric && "text-right")}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody
            onClick={selectTableRow}
            className="divide-y divide-[#E2E8F0] bg-white [&_tr]:transition-colors [&_tr:hover]:bg-[#F8FAFC] [&_tr:has(button[data-row-select]:enabled)]:cursor-pointer [&_td]:h-[46px] [&_td]:px-4 [&_td]:py-2.5"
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-[#F8FAFC] px-4 py-2.5 text-xs">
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
            <span className="rounded-full bg-[#1769E8] px-3 py-1 text-xs font-bold text-white tabular-nums">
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
