import { cn } from "@/lib/utils.js";

/**
 * Shared School ERP monogram and brand title.
 * @param {{ className?: string, markClassName?: string }} props
 */
export function SchoolBrandMark({ className, markClassName }) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 text-base font-bold tracking-[0.01em]",
        className
      )}
    >
      <span
        className={cn(
          "grid h-[42px] w-[42px] place-items-center rounded-xl border border-[#142524]/12 bg-[#f3b96f] text-[#123e3b] shadow-[0_8px_22px_rgba(0,0,0,0.16)]",
          markClassName
        )}
        aria-hidden="true"
      >
        <span className="text-xl font-bold">S</span>
      </span>
      <span>School ERP</span>
    </div>
  );
}
  