export function PageHeader({ title, context, description, actions }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-xl border border-[#b9d9d7] border-b-2 border-b-[#B8860B] bg-[#087f7f] px-5 py-4 text-white sm:px-6">
      <div className="min-w-0">
        <h1 className="text-[1.45rem]/7 font-bold tracking-[-0.02em] text-white">{title}</h1>
        {context && <p className="mt-1 text-sm text-white/90">{context}</p>}
        {description && <p className="mt-1 text-sm text-white/85">{description}</p>}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 text-foreground">
          {actions}
        </div>
      )}
    </header>
  );
}
