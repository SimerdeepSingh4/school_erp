import { cn } from "@/lib/utils.js";

export function ModuleNavigation({ label, items, current, onSelect, disabled, className }) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "flex w-fit max-w-full min-w-0 gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1 shadow-[0_1px_4px_rgba(20,21,51,0.04)]",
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
            "flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[0.8125rem] font-semibold whitespace-nowrap transition-all focus-visible:outline-2 focus-visible:outline-ring disabled:text-disabled",
            id === current
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {Icon && <Icon size={15} aria-hidden="true" />}
          {itemLabel}
        </button>
      ))}
    </nav>
  );
}
