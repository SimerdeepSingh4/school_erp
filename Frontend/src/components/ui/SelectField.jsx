import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils.js";

const sizeStyles = {
  default: "h-11 px-4 pr-9 text-sm font-bold",
  compact: "h-10 px-3.5 pr-8 text-[0.8125rem] font-bold md:h-9",
};

export function SelectField({ size = "default", wrapperClassName, className, children, ...props }) {
  const isCompact = size === "compact";
  return (
    <div className={cn("group relative block min-w-0", wrapperClassName)}>
      <select
        className={cn(
          "w-full cursor-pointer appearance-none truncate rounded-full border border-[#1769E8] bg-[#1769E8] text-white shadow-xs transition-all duration-150 outline-none hover:border-[#0B1F49] hover:bg-[#0B1F49] focus:border-[#0B1F49] focus:ring-3 focus:ring-[#1769E8]/25 aria-invalid:border-[#E5484D] disabled:cursor-not-allowed disabled:border-disabled disabled:bg-disabled-surface disabled:text-disabled [&_option]:bg-white [&_option]:text-[#15264B]",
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
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-white transition-transform duration-150 group-focus-within:rotate-180",
          isCompact ? "right-2.5" : "right-3",
        )}
      />
    </div>
  );
}
