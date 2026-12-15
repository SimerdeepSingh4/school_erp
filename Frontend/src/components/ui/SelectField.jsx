import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils.js";

const sizeStyles = {
  default: "h-11 px-3 pr-9 text-base font-normal",
  compact: "h-11 px-2.5 pr-8 text-sm font-normal md:h-9",
};

/**
 * Styled native select input with a trailing chevron indicator.
 */
export function SelectField({
  size = "default",
  wrapperClassName,
  className,
  children,
  ...props
}) {
  const isCompact = size === "compact";

  return (
    <div className={cn("relative min-w-0", wrapperClassName)}>
      <select
        className={cn(
          "w-full appearance-none truncate rounded-lg border border-input bg-card text-foreground transition-colors hover:border-primary/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:bg-disabled-surface disabled:text-disabled",
          sizeStyles[size] ?? sizeStyles.default,
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        size={isCompact ? 14 : 16}
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground",
          isCompact ? "right-2.5" : "right-3",
        )}
      />
    </div>
  );
}

