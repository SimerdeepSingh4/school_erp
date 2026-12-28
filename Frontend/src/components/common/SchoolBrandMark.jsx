import { GraduationCap } from "lucide-react";
import { cn } from "@/lib/utils.js";

export function SchoolEmblem({ className }) {
  return (
    <span
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#e6c52b] via-[#21a878] to-[#d86ba8] text-white shadow-sm",
        className,
      )}
      aria-hidden="true"
    >
      <GraduationCap size={21} />
    </span>
  );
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
      <span className="flex flex-col leading-tight">
        <span className="text-lg font-extrabold tracking-wide">
          <span className="text-[#e6c52b]">S</span>
          <span className="text-[#21a878]">c</span>
          <span className="text-[#d86ba8]">h</span>
          <span className="text-[#e16445]">o</span>
          <span className="text-[#e6c52b]">o</span>
          <span className="text-[#21a878]">l</span>
          <span className="ml-1 text-white">ERP</span>
        </span>
      </span>
    </div>
  );
}
