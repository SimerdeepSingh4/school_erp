import schoolIcon from "@/assets/school-icon.png";
import { cn } from "@/lib/utils.js";

export function SchoolEmblem({ className }) {
  return (
    <span
      className={cn(
        "grid size-11 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-white/25 bg-white p-1 shadow-[0_6px_16px_rgba(0,0,0,0.22)]",
        className,
      )}
      aria-hidden="true"
    >
      <img
        src={schoolIcon}
        alt=""
        className="size-full object-contain"
      />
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
