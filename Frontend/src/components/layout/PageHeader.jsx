export function PageHeader({ title, context, actions }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-2xl border border-primary/15 bg-accent/65 px-5 py-4">
      <div className="min-w-0">
        <h1 className="text-[1.45rem]/7 font-bold tracking-[-0.02em] text-foreground">{title}</h1>
        {context && <p className="mt-1 text-sm text-muted-foreground">{context}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
