import { useEffect, useRef, useState } from "react";
import { Menu } from "@base-ui/react/menu";
import { ChevronRight, LogOut, Plus, Search } from "lucide-react";
import { SchoolEmblem } from "@/components/common/SchoolBrandMark.jsx";
import { cn } from "@/lib/utils.js";
import { Button } from "@/components/ui/button.jsx";
import { buttonVariants } from "@/components/ui/button-variants.js";
import { ModalDialog } from "@/components/ui/ModalDialog.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";

const menuPanel = "min-w-48 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-popover p-1.5 text-sm shadow-(--shadow-overlay)";
const menuItem = "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 py-2 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground md:min-h-9";
const roleNames = { admin: "Administrator", teacher: "Teacher", admissions: "Admissions", accounts: "Accounts" };

function NavigationRail({ items, current, schoolName, onNavigate }) {
  return (
    <nav aria-label="Main navigation" className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-1 overflow-x-auto border-t border-rail-active bg-rail px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] text-rail-foreground md:sticky md:top-3 md:h-[calc(100dvh-1.5rem)] md:flex-col md:gap-2 md:self-start md:overflow-x-hidden md:rounded-(--radius-shell) md:border-0 md:p-2">
      <span className="mb-2 hidden md:block" title={schoolName}>
        <SchoolEmblem />
      </span>
      {items.map(({ id, label, icon: Icon, destination }) => (
        <button
          key={id}
          type="button"
          aria-current={current === id ? "page" : undefined}
          onClick={() => onNavigate(destination)}
          className={cn(
            "grid min-h-12 min-w-13 flex-1 place-content-center justify-items-center gap-0.5 rounded-xl px-1 text-[0.6875rem]/4 font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lime md:w-full md:flex-none md:gap-1",
            current === id ? "bg-rail-active text-lime" : "hover:bg-rail-active",
          )}
        >
          <Icon size={18} aria-hidden="true" />
          {label}
        </button>
      ))}
    </nav>
  );
}

function SearchWorkspace({ entries, open, onClose, onNavigate }) {
  const [query, setQuery] = useState("");
  const firstResult = useRef(null);
  const searchTerms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = entries.filter((entry) => {
    if (!searchTerms.length) return !entry.record;
    const indexed = `${entry.title} ${entry.context ?? ""} ${entry.keywords ?? ""}`.toLowerCase();
    return searchTerms.every((term) => indexed.includes(term));
  }).slice(0, 12);

  const openResult = (entry) => {
    onClose();
    onNavigate(entry.destination);
  };

  if (!open) return null;
  return (
    <ModalDialog title="Search workspace" onClose={onClose}>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (results.length) openResult(results[0]);
      }}>
        <label className="flex items-center gap-2 rounded-lg border border-input bg-muted px-3 focus-within:outline-2 focus-within:outline-ring">
          <Search size={16} aria-hidden="true" className="text-muted-foreground" />
          <input
            type="search" aria-label="Search pages and records" placeholder="Search pages and records"
            className="h-11 w-full min-w-0 bg-transparent outline-none" value={query} data-initial-focus
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" && firstResult.current) {
                event.preventDefault();
                firstResult.current.focus();
              }
            }}
          />
        </label>
        {results.length ? (
          <ul className="mt-2 max-h-64 divide-y divide-border overflow-y-auto">
            {results.map((entry, index) => (
              <li key={entry.id}>
                <button type="button" ref={index === 0 ? firstResult : undefined} onClick={() => openResult(entry)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{entry.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{entry.context}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[0.6875rem] font-semibold text-muted-foreground">
                      {entry.record ? "Record" : "Page"}
                    </span>
                    <ChevronRight size={16} aria-hidden="true" className="text-muted-foreground" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-muted-foreground">No matching pages or records.</p>}
        <p className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-[0.6875rem] text-muted-foreground">
          <span>Use Arrow keys to navigate · Enter to open</span>
          <span>Esc to close</span>
        </p>
      </form>
    </ModalDialog>
  );
}

function AccountMenu({ user, onSignOut }) {
  const initials = user.fullName.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("") || "S";
  return (
    <Menu.Root>
      <Menu.Trigger type="button" aria-label="Account menu" className={cn(buttonVariants({ variant: "ghost", size: "icon-lg" }), "size-11 rounded-full bg-rail text-xs font-bold text-rail-foreground hover:bg-rail-active hover:text-rail-foreground md:size-9")}>
        {initials.toUpperCase()}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={7} className="z-40">
          <Menu.Popup className={menuPanel}>
            <div className="max-w-64 border-b border-border px-3 py-2">
              <p className="font-semibold wrap-break-word">{user.fullName}</p>
              <p className="break-all text-xs text-muted-foreground">{user.email}</p>
              <p className="mt-1 text-xs text-muted-foreground">{user.roles.map((role) => roleNames[role] ?? role).join(" · ")}</p>
            </div>
            <Menu.Item onClick={onSignOut} className={menuItem}><LogOut size={16} aria-hidden="true" /> Sign out</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function QuickCreate({ actions, disabled, onNavigate }) {
  if (!actions.length) return null;
  return (
    <Menu.Root>
      <Menu.Trigger type="button" disabled={disabled} className={cn(buttonVariants({ size: "lg" }), "min-h-11 gap-1.5 md:min-h-9")}>
        <Plus size={16} aria-hidden="true" /> Quick Create
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={7} className="z-40">
          <Menu.Popup className={menuPanel}>
            {actions.map(({ id, label, destination }) => (
              <Menu.Item key={id} onClick={() => onNavigate(destination)} className={menuItem}>{label}</Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function SessionSelector({ sessions, sessionId, onSessionChange, disabled }) {
  return (
    <SelectField
      size="compact"
      aria-label="Academic session"
      value={sessionId}
      disabled={disabled || !sessions.length}
      onChange={(event) => onSessionChange(event.target.value)}
      wrapperClassName="flex-1 md:max-w-44 md:flex-none"
      className="border-border font-semibold"
    >
      {!sessions.length && <option value="">No sessions</option>}
      {sessions.map((session) => <option key={session.id} value={session.id}>{session.name}</option>)}
    </SelectField>
  );
}

export function AppShell({ schoolName, user, items, group, title, searchEntries, sessions, sessionId, onSessionChange, quickActions, busy, onNavigate, onSignOut, children }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const searchButton = useRef(null);
  const activeItem = items.find((item) => item.id === group);
  const showGroup = activeItem && activeItem.label !== title;

  useEffect(() => {
    function shortcut(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (!document.querySelector("dialog[open]")) {
          searchButton.current?.focus();
          setSearchOpen(true);
        }
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  return (
    <div className="grid min-h-dvh bg-background md:grid-cols-[68px_minmax(0,1fr)] md:gap-2.5 md:p-3">
      <a href="#workspace-content" className="sr-only z-50 rounded bg-card p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to main content</a>
      <NavigationRail items={items} current={group} schoolName={schoolName} onNavigate={onNavigate} />
      <div className="min-w-0 bg-card pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:rounded-(--radius-shell) md:border md:border-border md:pb-0">
        <header className="sticky top-0 z-20 flex min-h-13 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border bg-card px-4 py-2 md:top-3 md:rounded-t-(--radius-shell) lg:px-5">
          <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5 text-sm md:gap-2">
            <SchoolEmblem className="mr-1 size-7 rounded-md [&_svg]:size-4 md:hidden" />
            <ol className="flex min-w-0 items-center gap-2">
              <li className="min-w-0 max-w-44 truncate text-muted-foreground" title={schoolName}>{schoolName}</li>
              <li role="presentation" aria-hidden="true" className="shrink-0 text-muted-foreground">/</li>
              {showGroup && <>
                <li className="shrink-0">
                  <button type="button" onClick={() => onNavigate(activeItem.destination)} className="rounded text-muted-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-ring">{activeItem.label}</button>
                </li>
                <li role="presentation" aria-hidden="true" className="shrink-0 text-muted-foreground">/</li>
              </>}
              <li className="min-w-0 truncate font-semibold" aria-current="page" title={title}>{title}</li>
            </ol>
          </nav>
          <div className="flex w-full min-w-0 items-center gap-2 md:w-auto">
            <Button ref={searchButton} type="button" variant="ghost" size="lg" aria-label="Search workspace" aria-keyshortcuts="Control+k Meta+k" onClick={() => setSearchOpen(true)} className="min-h-11 gap-2 border border-border bg-muted md:min-h-9 lg:min-w-52 lg:justify-between">
              <span className="flex items-center gap-2">
                <Search size={15} aria-hidden="true" className="text-muted-foreground" />
                <span className="hidden text-muted-foreground sm:inline lg:hidden">Search</span>
                <span className="hidden text-muted-foreground lg:inline">Search workspace…</span>
              </span>
              <kbd className="hidden rounded border border-border bg-card px-1.5 py-0.5 text-[0.6875rem] font-semibold text-muted-foreground xl:inline">Ctrl+K</kbd>
            </Button>
            {sessions && <SessionSelector sessions={sessions} sessionId={sessionId} onSessionChange={onSessionChange} disabled={busy} />}
            <QuickCreate actions={quickActions} onNavigate={onNavigate} disabled={busy} />
            <div className="ml-auto md:ml-0"><AccountMenu user={user} onSignOut={onSignOut} /></div>
          </div>
        </header>
        <main id="workspace-content" tabIndex={-1} className="mx-auto max-w-[100rem] px-4 py-5 focus:outline-none lg:px-6">
          {children}
        </main>
      </div>
      <SearchWorkspace entries={searchEntries} open={searchOpen} onClose={() => setSearchOpen(false)} onNavigate={onNavigate} />
    </div>
  );
}
