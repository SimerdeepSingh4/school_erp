import { GraduationCap } from "lucide-react";
import { cn } from "@/lib/utils.js";

export function SchoolEmblem({ className }) {
  return <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl bg-lime text-rail", className)} aria-hidden="true"><GraduationCap size={21} /></span>;
}

/**
 * Shared School ERP emblem and brand title.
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
      <SchoolEmblem className={markClassName} />
      <span>School ERP</span>
    </div>
  );
}
