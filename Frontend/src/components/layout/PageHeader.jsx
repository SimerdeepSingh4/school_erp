export function PageHeader({ title, context, actions }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
      <div className="min-w-0">
        {context && <p className="mb-1 text-sm text-muted-foreground">{context}</p>}
        <h1 className="text-[1.75rem]/8 font-bold tracking-tight text-foreground">{title}</h1>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
