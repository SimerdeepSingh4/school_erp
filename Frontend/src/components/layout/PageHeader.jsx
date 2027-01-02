export function PageHeader({ title, context, description, actions, variant = "plain" }) {
  if (variant === "banner") {
    return (
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border border-[#071735] bg-[#0B1F49] px-6 py-5 text-white shadow-[0_6px_18px_rgba(11,31,73,0.14)] sm:px-7">
        <div className="min-w-0">
          <h1 className="text-[1.45rem]/7 font-extrabold tracking-[-0.02em] text-white">{title}</h1>
          {context && <p className="mt-1 text-sm font-medium text-white/85">{context}</p>}
          {description && <p className="mt-1 text-sm text-white/75">{description}</p>}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2.5 text-[#15264B]">
            {actions}
          </div>
        )}
      </header>
    );
  }

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border border-[#CBD5E1] border-t-4 border-t-[#1769E8] bg-[#F8FAFC] px-5 py-4 shadow-[0_3px_14px_rgba(11,31,73,0.06)] sm:px-6">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="text-[1.5rem] leading-tight font-extrabold tracking-tight text-[#0B1F49]">
            {title}
          </h1>
          {context && (
            <span className="rounded-full bg-[#1769E8] px-3 py-0.5 text-[0.75rem] font-bold tabular-nums text-white shadow-2xs">
              {context}
            </span>
          )}
        </div>
        {description && (
          <p className="mt-1.5 text-[0.84rem] leading-relaxed text-[#475569]">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2.5">
          {actions}
        </div>
      )}
    </header>
  );
}
