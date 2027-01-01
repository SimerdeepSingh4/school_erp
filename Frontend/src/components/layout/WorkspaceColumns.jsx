export function WorkspaceColumns({ children, detail, label }) {
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(19rem,1fr)] xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-4">{children}</div>
      <aside aria-label={label} className="min-w-0 space-y-4 rounded-2xl border border-[#d5e0e0] bg-warm p-4 shadow-[0_6px_20px_rgba(5,120,120,0.08)] md:sticky md:top-20 md:self-start">
        {detail}
      </aside>
    </div>
  );
}
