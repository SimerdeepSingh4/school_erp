export function PageHeader({ title, context, description, actions, variant = "plain" }) {
  if (variant === "banner") {
    return (
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-[#b9d9d7] border-b-2 border-b-[#B8860B] bg-[#087f7f] px-6 py-5 text-white sm:px-7">
        <div className="min-w-0">
          <h1 className="text-[1.45rem]/7 font-bold tracking-[-0.02em] text-white">{title}</h1>
          {context && <p className="mt-1.5 text-sm text-white/90">{context}</p>}
          {description && <p className="mt-1 text-sm text-white/85">{description}</p>}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2.5 text-foreground">
            {actions}
          </div>
        )}
      </header>
    );
  }

  return (
    <header className="mb-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-border/70 pb-5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-[1.65rem] font-extrabold leading-[1.15] tracking-tight text-foreground">
            {title}
          </h1>
          {context && (
            <p className="text-[0.85rem] font-medium tabular-nums text-muted-foreground">
              {context}
            </p>
          )}
        </div>
        {description && (
          <p className="mt-2 text-[0.85rem] leading-relaxed text-muted-foreground">{description}</p>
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
