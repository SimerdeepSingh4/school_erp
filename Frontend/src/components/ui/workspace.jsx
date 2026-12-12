import { cn } from "@/lib/utils.js";
import { Button } from "./button.jsx";

export function Panel({ title, action, children, className }) {
  return (
    <section className={cn("min-w-0 overflow-hidden rounded-xl border border-border bg-card", className)}>
      {title && (
        <header className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted px-4 py-2">
          <h2 className="text-base font-semibold">{title}</h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function DataState({ kind = "empty", children, onRetry }) {
  return (
    <div className={cn("flex min-h-12 items-center justify-between gap-3 px-4 py-3 text-sm", kind === "error" ? "text-destructive" : "text-muted-foreground")} role={kind === "error" ? "alert" : kind === "loading" ? "status" : undefined}>
      <p>{children}</p>
      {onRetry && <Button type="button" size="sm" variant="outline" onClick={onRetry}>Retry</Button>}
    </div>
  );
}

export function WorkspaceTable({ caption, columns, children, empty }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-border bg-muted text-muted-foreground">
          <tr>
            {columns.map(({ label, numeric }) => (
              <th key={label} scope="col" className={cn("px-4 py-2 whitespace-nowrap font-semibold", numeric && "text-right")}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border [&_td]:h-[42px] [&_td]:px-4 [&_td]:py-2">
          {children || <tr><td colSpan={columns.length} className="text-muted-foreground">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
