export function WorkspaceColumns({ children, detail, label }) {
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)]">
      <div className="min-w-0 space-y-4">{children}</div>
      <aside aria-label={label} className="min-w-0 space-y-4 rounded-xl border border-border bg-warm p-4 shadow-[0_1px_2px_rgba(25,39,34,0.05)] lg:sticky lg:top-20 lg:self-start lg:p-5">
        {detail}
      </aside>
    </div>
  );
}
