import { cn } from "@/lib/utils.js";

export function ModuleNavigation({ label, items, current, onSelect, disabled, className }) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "flex w-fit max-w-full min-w-0 gap-1 overflow-x-auto rounded-2xl border border-[#C9DFFE] bg-[#EAF2FF] p-1.5 shadow-[0_2px_10px_rgba(11,31,73,0.05)]",
        className,
      )}
    >
      {items.map(({ id, label: itemLabel, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-current={id === current ? "page" : undefined}
          disabled={disabled}
          onClick={() => onSelect(id)}
          className={cn(
            "flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[0.8125rem] font-semibold whitespace-nowrap transition-all focus-visible:outline-2 focus-visible:outline-[#1769E8] disabled:text-disabled",
            id === current
              ? "bg-[#1769E8] text-white shadow-sm"
              : "text-[#0B1F49] hover:bg-white hover:text-[#1769E8]",
          )}
        >
          {Icon && <Icon size={15} aria-hidden="true" />}
          {itemLabel}
        </button>
      ))}
    </nav>
  );
}
