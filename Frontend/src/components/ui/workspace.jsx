import { AlertCircle, LoaderCircle } from "lucide-react";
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
    card: "bg-[#FF8243] text-white border-transparent shadow-[0_8px_20px_rgba(190,81,3,0.26)]",
    pillText: "text-[#FF8243]",
    wave: "#FCE883",
  },
  indigo: {
    card: "bg-[#069494] text-white border-transparent shadow-[0_8px_20px_rgba(6,148,148,0.26)]",
    pillText: "text-[#069494]",
    wave: "#FCE883",
  },
  amber: {
    card: "bg-[#FCE883] text-[#142020] border-transparent shadow-[0_8px_20px_rgba(255,206,27,0.28)]",
    pillText: "text-[#142020]",
    wave: "#FF8243",
  },
  emerald: {
    card: "bg-[#069494] text-white border-transparent shadow-[0_8px_20px_rgba(6,148,148,0.26)]",
    pillText: "text-[#069494]",
    wave: "#FCE883",
  },
  navy: {
    card: "bg-[#FFC0CB] text-[#142020] border-transparent shadow-[0_8px_20px_rgba(183,65,14,0.26)]",
    pillText: "text-[#142020]",
    wave: "#FCE883",
  },
  soft: {
    card: "bg-card text-foreground border-[#d5e0e0] border-t-2 border-t-[#FCE883] shadow-[0_2px_10px_rgba(6,148,148,0.06)]",
    pillText: "text-[#069494]",
    wave: null,
  },
};

export function KpiTile({ label, value, detail, icon: Icon, tone = "indigo", onClick, actionLabel = "View Details →", className }) {
  const s = KPI_TONES[tone] ?? KPI_TONES.indigo;
  const isLight = tone === "soft" || tone === "amber";
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "group relative flex min-h-32 w-full min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-2xl border p-5 text-left transition-all duration-150",
        onClick && "cursor-pointer hover:-translate-y-0.5 hover:brightness-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        s.card,
        className,
      )}
    >
      {s.wave && (
        <svg
          aria-hidden="true"
          viewBox="0 0 320 90"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-18 w-full opacity-35"
        >
          <path
            d="M0 58 C 65 20, 125 85, 200 45 C 250 18, 285 30, 320 12 L320 90 L0 90 Z"
            fill={s.wave}
          />
          <path
            d="M0 74 C 80 42, 160 90, 240 58 C 275 44, 300 48, 320 40 L320 90 L0 90 Z"
            fill="#ffffff"
            fillOpacity="0.22"
          />
        </svg>
      )}
      <div className="relative z-10 flex w-full items-start gap-3">
        {Icon && (
          <span
            className={cn(
              "grid size-11 shrink-0 place-items-center rounded-2xl",
              isLight ? "bg-foreground/10 text-current" : "bg-white/22 text-white backdrop-blur-[2px]",
            )}
          >
            <Icon size={21} aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <span className={cn("block text-[11px] font-bold uppercase tracking-wider", isLight ? "opacity-75" : "text-white/90")}>
            {label}
          </span>
          <span className="mt-1 block text-3xl leading-none font-extrabold tabular-nums">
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
        "min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgba(20,21,51,0.04)]",
        className,
      )}
    >
      {title && (
        <header className="flex min-h-13 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border bg-card px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-[0.95rem] font-bold tracking-[-0.01em] text-foreground">{title}</h2>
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

export function WorkspaceTable({ caption, columns, children, empty, emptyAction }) {
  if (!columns) {
    return (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm [&_thead]:border-b [&_thead]:border-border [&_thead]:bg-muted/65 [&_thead]:text-[0.7rem] [&_thead]:font-semibold [&_thead]:tracking-wider [&_thead]:uppercase [&_thead]:text-muted-foreground [&_th]:px-4 [&_th]:py-3 [&_th]:whitespace-nowrap [&_tbody]:divide-y [&_tbody]:divide-border/80 [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-accent/45 [&_td]:h-[46px] [&_td]:px-4 [&_td]:py-2.5 [&_tfoot_td]:px-4 [&_tfoot_td]:py-3">
          {caption && <caption className="sr-only">{caption}</caption>}
          {children}
        </table>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b-2 border-[#FCE883] bg-[#069494] text-[0.7rem] font-bold tracking-wider uppercase text-white">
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
