import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils.js";

const ACCENT_STYLES = {
  blue: {
    bodyBg: "bg-[#EFF6FF]",
    bar: "bg-[#1769E8]",
    cardBg: "bg-[#1769E8] text-white border-[#1769E8]",
    headerBg: "bg-[#DBEAFE] border-[#93C5FD]",
    iconWrap: "bg-[#1769E8] text-white",
    cardIconWrap: "bg-white/20 text-white",
    badge: "bg-[#1769E8] text-white",
    link: "text-[#1769E8] hover:text-[#0B1F49]",
    progressTrack: "bg-white/25",
    progress: "bg-white",
  },
  emerald: {
    bodyBg: "bg-[#ECFDF5]",
    bar: "bg-[#08A66C]",
    cardBg: "bg-[#08A66C] text-white border-[#08A66C]",
    headerBg: "bg-[#D1FAE5] border-[#6EE7B7]",
    iconWrap: "bg-[#08A66C] text-white",
    cardIconWrap: "bg-white/20 text-white",
    badge: "bg-[#08A66C] text-white",
    link: "text-[#067A4F] hover:text-[#045A3A]",
    progressTrack: "bg-white/25",
    progress: "bg-white",
  },
  teal: {
    bodyBg: "bg-[#F0FDFA]",
    bar: "bg-[#079C96]",
    cardBg: "bg-[#079C96] text-white border-[#079C96]",
    headerBg: "bg-[#CCFBF1] border-[#5EEAD4]",
    iconWrap: "bg-[#079C96] text-white",
    cardIconWrap: "bg-white/20 text-white",
    badge: "bg-[#079C96] text-white",
    link: "text-[#067570] hover:text-[#045450]",
    progressTrack: "bg-white/25",
    progress: "bg-white",
  },
  purple: {
    bodyBg: "bg-[#F5F3FF]",
    bar: "bg-[#873BE8]",
    cardBg: "bg-[#873BE8] text-white border-[#873BE8]",
    headerBg: "bg-[#EDE9FE] border-[#C4B5FD]",
    iconWrap: "bg-[#873BE8] text-white",
    cardIconWrap: "bg-white/20 text-white",
    badge: "bg-[#873BE8] text-white",
    link: "text-[#6B21C8] hover:text-[#51159B]",
    progressTrack: "bg-white/25",
    progress: "bg-white",
  },
  violet: {
    bodyBg: "bg-[#FAF5FF]",
    bar: "bg-[#A855F7]",
    cardBg: "bg-[#9333EA] text-white border-[#9333EA]",
    headerBg: "bg-[#F3E8FF] border-[#D8B4FE]",
    iconWrap: "bg-[#9333EA] text-white",
    cardIconWrap: "bg-white/20 text-white",
    badge: "bg-[#9333EA] text-white",
    link: "text-[#7E22CE] hover:text-[#581C87]",
    progressTrack: "bg-white/25",
    progress: "bg-white",
  },
  amber: {
    bodyBg: "bg-[#FFFBEB]",
    bar: "bg-[#F5A400]",
    cardBg: "bg-[#F08A16] text-white border-[#F08A16]",
    headerBg: "bg-[#FEF3C7] border-[#FCD34D]",
    iconWrap: "bg-[#F5A400] text-white",
    cardIconWrap: "bg-white/20 text-white",
    badge: "bg-[#F08A16] text-white",
    link: "text-[#A86200] hover:text-[#7D4900]",
    progressTrack: "bg-white/25",
    progress: "bg-white",
  },
  orange: {
    bodyBg: "bg-[#FFF7ED]",
    bar: "bg-[#F08A16]",
    cardBg: "bg-[#0B1F49] text-white border-[#0B1F49]",
    headerBg: "bg-[#FFEDD5] border-[#FDBA74]",
    iconWrap: "bg-[#F08A16] text-white",
    cardIconWrap: "bg-white/20 text-white",
    badge: "bg-[#F08A16] text-white",
    link: "text-[#B85A00] hover:text-[#8A4300]",
    progressTrack: "bg-white/25",
    progress: "bg-white",
  },
  red: {
    bodyBg: "bg-[#FEF2F2]",
    bar: "bg-[#E5484D]",
    cardBg: "bg-[#E5484D] text-white border-[#E5484D]",
    headerBg: "bg-[#FEE2E2] border-[#FCA5A5]",
    iconWrap: "bg-[#E5484D] text-white",
    cardIconWrap: "bg-white/20 text-white",
    badge: "bg-[#E5484D] text-white",
    link: "text-[#C12D32] hover:text-[#962024]",
    progressTrack: "bg-white/25",
    progress: "bg-white",
  },
  cyan: {
    bodyBg: "bg-[#ECFEFF]",
    bar: "bg-[#0891B2]",
    cardBg: "bg-[#0891B2] text-white border-[#0891B2]",
    headerBg: "bg-[#CFFAFE] border-[#67E8F9]",
    iconWrap: "bg-[#0891B2] text-white",
    cardIconWrap: "bg-white/20 text-white",
    badge: "bg-[#0891B2] text-white",
    link: "text-[#0E7490] hover:text-[#155E75]",
    progressTrack: "bg-white/25",
    progress: "bg-white",
  },
};

function getAccent(accent = "blue") {
  return ACCENT_STYLES[accent] ?? ACCENT_STYLES.blue;
}

export function CommandPanel({
  title,
  subtitle,
  icon: Icon,
  accent = "blue",
  badge,
  actionLabel,
  onAction,
  headerRight,
  className,
  bodyClassName,
  children,
}) {
  const s = getAccent(accent);
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#CBD5E1]/80 shadow-[0_3px_14px_rgba(11,31,73,0.06)]",
        s.bodyBg,
        className,
      )}
    >
      <header className={cn("flex flex-wrap items-center justify-between gap-2.5 border-b px-5 py-3.5", s.headerBg)}>
        <div className="flex min-w-0 items-center gap-3">
          {Icon && (
            <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl shadow-xs", s.iconWrap)}>
              <Icon size={18} aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-[0.95rem] font-extrabold tracking-tight text-[#0B1F49]">
                {title}
              </h2>
              {badge !== undefined && badge !== null && badge !== "" && (
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums", s.badge)}>
                  {badge}
                </span>
              )}
            </div>
            {subtitle && (
              <p className="truncate text-xs font-medium text-[#475569]">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {headerRight}
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className={cn(
                "inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold shadow-2xs transition-colors hover:bg-[#F8FAFC] focus-visible:outline-2 focus-visible:outline-[#1769E8]",
                s.link,
              )}
            >
              {actionLabel} <ArrowRight size={12} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>
      <div className={cn("flex flex-1 flex-col", bodyClassName)}>{children}</div>
    </section>
  );
}

export function StatCard({
  title,
  value,
  icon: Icon,
  accent = "blue",
  metrics = [],
  progress = null,
  footerText,
  onClick,
}) {
  const s = getAccent(accent);
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group relative flex min-h-[144px] w-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border p-4 text-left shadow-[0_6px_18px_rgba(11,31,73,0.14)] transition-all duration-150 hover:-translate-y-0.5 hover:brightness-[1.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1F49]",
        s.cardBg,
      )}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-white/90">{title}</p>
          <p className="mt-1 truncate text-[1.65rem] leading-tight font-extrabold tracking-tight text-white tabular-nums">
            {value}
          </p>
        </div>
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl transition-transform group-hover:scale-105", s.cardIconWrap)}>
          <Icon size={20} aria-hidden="true" />
        </span>
      </div>

      {progress !== null && progress !== undefined && (
        <div className="mt-2.5">
          <div className={cn("h-1.5 w-full overflow-hidden rounded-full", s.progressTrack)}>
            <div
              className={cn("h-full rounded-full transition-all duration-300", s.progress)}
              style={{ width: `${Math.min(100, Math.max(0, Number(progress) || 0))}%` }}
            />
          </div>
        </div>
      )}

      {metrics.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/20 pt-2 text-[11px] text-white/90 tabular-nums">
          {metrics.map((m, idx) => (
            <span key={idx} className="truncate">
              <strong className="font-bold text-white">{m.value}</strong> {m.label}
            </span>
          ))}
        </div>
      )}

      {footerText && (
        <p className="mt-1.5 flex items-center justify-between text-[11px] font-bold text-white/95">
          <span className="truncate">{footerText}</span>
          <ArrowRight size={12} className="shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </p>
      )}
    </button>
  );
}

export function EmptyHint({ icon: Icon, title, description, actionLabel, onAction }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-5 py-7 text-center">
      {Icon && (
        <span className="grid size-10 place-items-center rounded-xl bg-[#EAF2FF] text-[#1769E8]">
          <Icon size={20} aria-hidden="true" />
        </span>
      )}
      <p className="text-sm font-semibold text-[#15264B]">{title}</p>
      {description && <p className="max-w-xs text-xs leading-relaxed text-[#64748B]">{description}</p>}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#1769E8] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#0B1F49]"
        >
          {actionLabel} <ArrowRight size={12} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="animate-pulse space-y-5" aria-busy="true" aria-label="Loading Principal dashboard">
      <div className="h-28 rounded-2xl bg-[#EAF2FF]" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-36 rounded-2xl bg-[#E2E8F0]" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="h-72 rounded-2xl bg-[#E6F7F0] lg:col-span-7" />
        <div className="h-72 rounded-2xl bg-[#F3EBFE] lg:col-span-5" />
      </div>
    </div>
  );
}
