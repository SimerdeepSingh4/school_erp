import campusBanner from "@/assets/campus-banner.jpg";

export function PageHeader({ title, context, description, actions, variant = "plain" }) {
  const isLongContext = typeof context === "string" && context.length > 48;
  const badgeText = isLongContext ? null : context;
  const subtitleText = description || (isLongContext ? context : null);

  if (variant === "banner") {
    return (
      <header className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-3 overflow-hidden rounded-2xl border border-[#071735] bg-[#0B1F49] px-6 py-5 text-white shadow-[0_6px_18px_rgba(11,31,73,0.14)] sm:px-7">
        <div className="relative z-10 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[1.5rem]/7 font-extrabold tracking-[-0.02em] text-white">{title}</h1>
            {badgeText && (
              <span className="rounded-full bg-[#1769E8] px-3 py-0.5 text-[0.75rem] font-bold tabular-nums text-white shadow-2xs">
                {badgeText}
              </span>
            )}
          </div>
          {subtitleText && <p className="mt-1.5 max-w-2xl text-sm text-white/80">{subtitleText}</p>}
        </div>
        {actions && (
          <div className="relative z-10 flex flex-wrap items-center gap-2.5 text-[#15264B]">
            {actions}
          </div>
        )}
      </header>
    );
  }

  return (
    <header className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-3 overflow-hidden rounded-2xl border border-[#C9DFFE] bg-[#E8F2FF] px-5 py-5 shadow-[0_4px_16px_rgba(23,105,232,0.08)] sm:px-7">
      <img
        src={campusBanner}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover object-right opacity-90 sm:w-[58%]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#E8F2FF] via-[#EEF5FF]/92 via-[55%] to-[#DCEEFF]/30"
      />
      <div className="relative z-10 min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="text-[1.55rem] leading-tight font-extrabold tracking-tight text-[#0B1F49]">
            {title}
          </h1>
          {badgeText && (
            <span className="rounded-full bg-[#1769E8] px-3 py-0.5 text-[0.75rem] font-bold tabular-nums text-white shadow-2xs">
              {badgeText}
            </span>
          )}
        </div>
        {subtitleText && (
          <p className="mt-1.5 max-w-2xl text-[0.86rem] font-medium leading-relaxed text-[#334866]">
            {subtitleText}
          </p>
        )}
      </div>
      {actions && (
        <div className="relative z-10 flex flex-wrap items-center gap-2.5">
          {actions}
        </div>
      )}
    </header>
  );
}
