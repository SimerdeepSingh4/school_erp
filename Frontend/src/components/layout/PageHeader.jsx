export function PageHeader({ title, context, actions }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-5 gap-y-2 pb-1">
      <div className="min-w-0">
        <h1 className="text-[1.375rem]/7 font-semibold tracking-[-0.02em] text-foreground">{title}</h1>
        {context && <p className="mt-1 text-[0.8125rem] text-muted-foreground">{context}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
