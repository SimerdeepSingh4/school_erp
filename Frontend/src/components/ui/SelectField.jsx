import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils.js";

const sizeStyles = {
  default: "h-11 px-3.5 pr-9 text-sm font-medium",
  compact: "h-10 px-3 pr-8 text-[0.8125rem] font-medium md:h-9",
};

export function SelectField({ size = "default", wrapperClassName, className, iconClassName, children, ...props }) {
  const isCompact = size === "compact";
  return (
    <div className={cn("group relative block min-w-0", wrapperClassName)}>
      <select
        className={cn(
          "w-full cursor-pointer appearance-none truncate rounded-xl border border-[#CBD5E1] bg-white text-[#15264B] shadow-2xs transition-colors duration-150 outline-none hover:border-[#94A3B8] focus:border-[#1769E8] focus:ring-3 focus:ring-[#1769E8]/15 aria-invalid:border-[#E5484D] disabled:cursor-not-allowed disabled:border-border disabled:bg-disabled-surface disabled:text-disabled [&_option]:bg-white [&_option]:text-[#15264B]",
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
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-[#64748B] transition-transform duration-150 group-focus-within:rotate-180 group-focus-within:text-[#1769E8]",
          isCompact ? "right-2.5" : "right-3",
          iconClassName,
        )}
      />
    </div>
  );
}
