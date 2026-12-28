import { cn } from "@/lib/utils.js";

export function ModuleNavigation({ label, items, current, onSelect, disabled, className }) {
  return (
    <nav aria-label={label} className={cn("flex min-w-0 gap-1 overflow-x-auto border-b border-border", className)}>
      {items.map(({ id, label: itemLabel, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-current={id === current ? "page" : undefined}
          disabled={disabled}
          onClick={() => onSelect(id)}
          className={cn(
            "flex min-h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-[0.8125rem] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:text-disabled",
            id === current ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {Icon && <Icon size={16} aria-hidden="true" />}
          {itemLabel}
        </button>
      ))}
    </nav>
  );
}
