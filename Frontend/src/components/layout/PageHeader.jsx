export function PageHeader({ title, context, actions }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-2xl border-b-[3px] border-[#057878] bg-[#B8860B] px-5 py-4 shadow-xs sm:px-6">
      <div className="min-w-0">
        <h1 className="text-[1.45rem]/7 font-bold tracking-[-0.02em] text-white">{title}</h1>
        {context && <p className="mt-1 text-sm text-white/90">{context}</p>}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 text-foreground">
          {actions}
        </div>
      )}
    </header>
  );
}
