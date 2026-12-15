import { cn } from "cn";
import { ChevronDown } from "lucide-react";

export function SelectField({ size, wrapperClassName, className, children, ...props }) {
  return (
    <span className={cn("relative block min-w-0", wrapperClassName)}>
      <select
        className={cn(
          "h-11 w-full appearance-none truncate rounded-lg border border-input bg-card pl-3 pr-9 text-base font-normal text-foreground",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-invalid:border-destructive",
          "disabled:cursor-not-allowed disabled:bg-disabled-surface disabled:text-disabled",
          size === "compact" && "md:h-9 md:text-sm",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </span>
  );
}
