export function PageHeader({ title, context, actions }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-[10px] border border-border border-l-4 border-l-primary bg-card px-4 py-4 sm:px-5">
      <div className="min-w-0">
        <h1 className="text-[1.5rem]/7 font-bold tracking-[-0.02em] text-foreground">{title}</h1>
        {context && <p className="mt-1 text-sm text-muted-foreground">{context}</p>}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </header>
  );
}
