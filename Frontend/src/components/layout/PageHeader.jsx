export function PageHeader({ title, context, description, actions }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-2xl border border-[#071735] bg-[#0B1F49] px-5 py-4 text-white shadow-[0_6px_18px_rgba(11,31,73,0.16)] sm:px-6">
      <div className="min-w-0">
        <h1 className="text-[1.45rem]/7 font-extrabold tracking-[-0.02em] text-white">{title}</h1>
        {context && <p className="mt-1 text-sm font-medium text-white/85">{context}</p>}
        {description && <p className="mt-0.5 text-sm text-white/75">{description}</p>}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 text-[#15264B]">
          {actions}
        </div>
      )}
    </header>
  );
}
