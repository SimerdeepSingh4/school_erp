import { cn } from "@/lib/utils.js";

export function DonutChart({
  segments = [],
  centerValue = "—",
  centerLabel = "",
  size = 140,
  strokeWidth = 17,
  legendBelow = false,
}) {
  const radius = (size - strokeWidth) / 2 - 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((sum, seg) => sum + Math.max(0, Number(seg.value) || 0), 0);

  const computed = segments.reduce((acc, seg) => {
    const val = Math.max(0, Number(seg.value) || 0);
    const prevOffset = acc.length ? acc[acc.length - 1].offset + acc[acc.length - 1].dash : 0;
    const dash = total > 0 ? (val / total) * circumference : 0;
    const pct = total > 0 ? Number(((val / total) * 100).toFixed(1)) : 0;
    acc.push({ ...seg, value: val, dash, offset: prevOffset, pct });
    return acc;
  }, []);

  return (
    <div className={cn("flex items-center gap-5", legendBelow ? "flex-col" : "flex-col sm:flex-row")}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} className="size-full -rotate-90" role="img" aria-label={centerLabel || "Chart"}>
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="#EDF2F7"
            strokeWidth={strokeWidth}
          />
          {computed.map((seg) =>
            seg.dash > 0 ? (
              <circle
                key={seg.key}
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${seg.dash} ${circumference}`}
                strokeDashoffset={-seg.offset}
                strokeLinecap="butt"
              >
                <title>{`${seg.label}: ${seg.value} (${seg.pct}%)`}</title>
              </circle>
            ) : null,
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
          <span className="text-xl leading-none font-extrabold text-[#15264B] tabular-nums">{centerValue}</span>
          {centerLabel && (
            <span className="mt-1 text-[10px] leading-tight font-medium text-[#64748B]">{centerLabel}</span>
          )}
        </div>
      </div>

      <div className={cn("w-full space-y-2", legendBelow ? "grid grid-cols-2 gap-x-4 gap-y-2 space-y-0" : "flex-1")}>
        {computed.map((seg) => (
          <div key={seg.key} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-2 font-medium text-[#475569]">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: seg.color }} aria-hidden="true" />
              <span className="truncate">{seg.label}</span>
            </span>
            <span className="shrink-0 font-bold text-[#15264B] tabular-nums">
              {seg.value}
              {total > 0 ? <span className="ml-1 font-normal text-[#94A3B8]">({seg.pct}%)</span> : null}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function VerticalBarChart({ data = [], maxValue, unit = "", heightClass = "h-40" }) {
  const safeMax = maxValue ?? Math.max(100, ...data.map((d) => Number(d.value) || 0));
  if (!data.length) return null;

  return (
    <div className="w-full overflow-x-auto">
      <div className="min-w-[260px]">
        <div className={cn("relative flex items-end justify-around gap-2.5 border-b border-[#E2E8F0] px-2 pb-1", heightClass)}>
          {[100, 75, 50, 25].map((tick) => (
            <div
              key={tick}
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[#E2E8F0]"
              style={{ bottom: `${tick}%` }}
            />
          ))}
          {data.map((item) => {
            const val = Math.max(0, Number(item.value) || 0);
            const pct = safeMax > 0 ? Math.min(100, (val / safeMax) * 100) : 0;
            return (
              <div
                key={item.key}
                className="relative z-10 flex h-full flex-1 flex-col items-center justify-end gap-1"
                title={item.tooltip || `${item.label}: ${val}${unit}`}
              >
                <span className="text-[11px] font-bold text-[#15264B] tabular-nums">
                  {val}
                  {unit}
                </span>
                <div
                  className="w-full max-w-9 rounded-t-lg transition-all duration-300"
                  style={{
                    height: `${Math.max(val > 0 ? 8 : 2, pct)}%`,
                    backgroundColor: item.color || "#1769E8",
                  }}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex items-start justify-around gap-2.5 px-2">
          {data.map((item) => (
            <span
              key={item.key}
              className="flex-1 truncate text-center text-[11px] font-medium text-[#64748B]"
              title={item.label}
            >
              {item.shortLabel || item.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function HorizontalDistributionBars({ items = [] }) {
  const max = Math.max(1, ...items.map((item) => Number(item.value) || 0));
  return (
    <div className="space-y-2.5">
      {items.map((item) => {
        const val = Number(item.value) || 0;
        const pct = Math.min(100, Math.round((val / max) * 100));
        return (
          <div key={item.key} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-[#15264B]">{item.label}</span>
              <span className="shrink-0 font-semibold text-[#64748B] tabular-nums">{item.rightText ?? val}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#EDF2F7]">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${pct}%`, backgroundColor: item.color || "#079C96" }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

