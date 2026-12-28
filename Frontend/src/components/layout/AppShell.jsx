import { useEffect, useRef, useState } from "react";
import { Menu } from "@base-ui/react/menu";
import { ChevronRight, LogOut, Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, Plus, Search, X } from "lucide-react";
import { SchoolEmblem } from "@/components/common/SchoolBrandMark.jsx";
import { cn } from "@/lib/utils.js";
import { Button } from "@/components/ui/button.jsx";
import { buttonVariants } from "@/components/ui/button-variants.js";
import { ModalDialog } from "@/components/ui/ModalDialog.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { NotificationCenter } from "@/components/layout/NotificationCenter.jsx";

const menuPanel = "min-w-48 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-popover p-1.5 text-sm shadow-(--shadow-overlay)";
const menuItem = "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 py-2 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground md:min-h-9";
const roleNames = { admin: "Administrator", principal: "Principal", teacher: "Teacher", class_teacher: "Class Teacher", subject_teacher: "Subject Teacher", examination_controller: "Examination Controller", academic_coordinator: "Academic Coordinator", admissions: "Admissions", accounts: "Accountant", hr: "HR Manager", transport_manager: "Transport Manager", driver: "Driver", conductor: "Conductor", student: "Student", parent: "Parent" };

function MobileDrawer({ open, onClose, items, current, schoolName, user, onNavigate, onSignOut }) {
  if (!open) return null;
  const initials = user?.fullName?.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "S";
  const primaryRole = user?.roles?.[0] ? (roleNames[user.roles[0]] ?? user.roles[0]) : "Member";

  return (
    <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col justify-between bg-rail p-3 text-rail-foreground shadow-xl">
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
            <span className="flex min-w-0 items-center gap-2.5">
              <SchoolEmblem className="shrink-0" />
              <span className="truncate text-sm font-bold text-rail-foreground">{schoolName}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              className="flex size-8 items-center justify-center rounded-lg text-rail-foreground/80 hover:bg-rail-active hover:text-rail-foreground"
            >
              <X size={18} />
            </button>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto pr-1">
            {items.map(({ id, label, icon: Icon, destination }) => {
              const active = current === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => {
                    onNavigate(destination);
                    onClose();
                  }}
                  className={cn(
                    "relative flex min-h-10 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors",
                    active ? "bg-rail-active font-semibold text-white" : "text-rail-foreground/65 hover:bg-rail-active/60 hover:text-white",
                  )}
                >
                  {active && <span aria-hidden="true" className="absolute left-0 h-5 w-1 rounded-r-full bg-white" />}
                  <Icon size={18} aria-hidden="true" className={cn("shrink-0", active ? "text-white" : "text-rail-foreground/60")} />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
        {user && (
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{initials}</span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-rail-foreground">{user.fullName}</p>
                <p className="truncate text-[0.6875rem] capitalize text-rail-foreground/65">{primaryRole}</p>
              </div>
            </div>
            <button type="button" onClick={onSignOut} aria-label="Sign out" className="flex size-8 shrink-0 items-center justify-center rounded-lg text-rail-foreground/80 hover:bg-rail-active">
              <LogOut size={15} />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}

function NavigationRail({ items, current, schoolName, user, collapsed, onToggleCollapse, onOpenMobileMenu, onNavigate, onSignOut }) {
  const initials = user?.fullName?.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "S";
  const primaryRole = user?.roles?.[0] ? (roleNames[user.roles[0]] ?? user.roles[0]) : "Member";
  const mobileBarItems = items.slice(0, 4);

  return (
    <nav
      aria-label="Main navigation"
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 flex items-center gap-1 border-t border-rail-active bg-rail px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] text-rail-foreground transition-[width] duration-200 md:sticky md:top-3 md:flex md:h-[calc(100dvh-1.5rem)] md:flex-col md:justify-between md:self-start md:overflow-x-hidden md:rounded-(--radius-shell) md:border-0 md:p-2.5 md:shadow-sm",
        collapsed ? "md:w-[68px]" : "md:w-60",
      )}
    >
      <div className="flex w-full items-center gap-1 md:flex-col md:items-stretch md:gap-1.5">
        <div
          className={cn(
            "mb-2 hidden items-center border-b border-white/10 pb-2.5 md:flex",
            collapsed ? "justify-center" : "justify-between gap-2 px-1",
          )}
        >
          <span className="flex min-w-0 items-center gap-2.5" title={schoolName}>
            <SchoolEmblem className="shrink-0" />
            {!collapsed && (
              <span className="truncate text-sm font-bold tracking-tight text-rail-foreground">
                {schoolName}
              </span>
            )}
          </span>
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "hidden size-7 shrink-0 items-center justify-center rounded-lg text-rail-foreground/70 transition-colors hover:bg-rail-active hover:text-rail-foreground focus-visible:outline-2 focus-visible:outline-lime md:inline-flex",
              collapsed && "mt-1",
            )}
          >
            {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
        </div>

        <div className="flex w-full items-center gap-1 md:hidden">
          {mobileBarItems.map(({ id, label, icon: Icon, destination }) => {
            const active = current === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onNavigate(destination)}
                className={cn(
                  "flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[0.6875rem]/4 font-medium transition-colors",
                  active ? "bg-rail-active font-semibold text-white" : "text-rail-foreground/65 hover:bg-rail-active/60",
                )}
              >
                <Icon size={18} aria-hidden="true" className={cn("shrink-0", active ? "text-white" : "text-rail-foreground/60")} />
                <span className="max-w-full truncate">{label}</span>
              </button>
            );
          })}
          {items.length > 4 && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label="More navigation items"
              className="flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[0.6875rem]/4 font-medium text-rail-foreground/80 hover:bg-rail-active/70"
            >
              <MenuIcon size={18} aria-hidden="true" />
              <span className="truncate">Menu</span>
            </button>
          )}
        </div>

        <div className="hidden w-full md:flex md:flex-col md:items-stretch md:gap-1">
          {items.map(({ id, label, icon: Icon, destination }) => {
            const active = current === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? "page" : undefined}
                title={collapsed ? label : undefined}
                onClick={() => onNavigate(destination)}
                className={cn(
                  "group relative flex min-h-12 min-w-13 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 text-[0.6875rem]/4 font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary md:min-h-10 md:flex-none md:flex-row md:gap-3 md:px-3 md:py-2 md:text-sm",
                  collapsed ? "md:justify-center md:px-0" : "md:justify-start",
                  active
                    ? "bg-rail-active font-semibold text-white"
                    : "text-rail-foreground/65 hover:bg-rail-active/60 hover:text-white",
                )}
              >
                {active && !collapsed && (
                  <span
                    aria-hidden="true"
                    className="hidden h-5 w-1 rounded-full bg-white md:block"
                  />
                )}
                <Icon
                  size={18}
                  aria-hidden="true"
                  className={cn(
                    "shrink-0 transition-transform duration-150 group-hover:scale-105",
                    active ? "text-white" : "text-rail-foreground/60 group-hover:text-white",
                  )}
                />
                <span className={cn("truncate", collapsed && "md:sr-only")}>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {user && (
        <div
          className={cn(
            "hidden border-t border-white/10 pt-2.5 md:flex md:items-center",
            collapsed ? "md:flex-col md:gap-2" : "md:justify-between md:gap-2 md:px-1",
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              {initials}
            </span>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-rail-foreground">{user.fullName}</p>
                <p className="truncate text-[0.6875rem] capitalize text-rail-foreground/65">
                  {primaryRole}
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-rail-foreground/70 transition-colors hover:bg-rail-active hover:text-rail-foreground focus-visible:outline-2 focus-visible:outline-lime"
          >
            <LogOut size={15} aria-hidden="true" />
          </button>
        </div>
      )}
    </nav>
  );
}

function SearchWorkspace({ entries = [], open, onClose, onNavigate }) {
  const [query, setQuery] = useState("");
  const firstResult = useRef(null);
  const searchTerms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const safeEntries = Array.isArray(entries) ? entries : [];
  const results = safeEntries.filter((entry) => {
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

function QuickCreate({ actions = [], disabled, onNavigate }) {
  const safeActions = Array.isArray(actions) ? actions : [];

  if (!safeActions.length) return null;
  return (
    <Menu.Root>
      <Menu.Trigger type="button" disabled={disabled} className={cn(buttonVariants({ size: "lg" }), "min-h-11 gap-1.5 md:min-h-9")}>
        <Plus size={16} aria-hidden="true" /> Quick Create
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={7} className="z-40">
          <Menu.Popup className={menuPanel}>
            {safeActions.map(({ id, label, destination }) => (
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

export function AppShell({ schoolName, user, token, items, group, title, searchEntries, sessions, sessionId, onSessionChange, quickActions, busy, onNavigate, onSignOut, children }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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
    <div
      className={cn(
        "grid min-h-dvh bg-background md:gap-2.5 md:p-3",
        sidebarCollapsed ? "md:grid-cols-[68px_minmax(0,1fr)]" : "md:grid-cols-[240px_minmax(0,1fr)]",
      )}
    >
      <a href="#workspace-content" className="sr-only z-50 rounded bg-card p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to main content</a>
      <NavigationRail
        items={items}
        current={group}
        schoolName={schoolName}
        user={user}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
        onNavigate={onNavigate}
        onSignOut={onSignOut}
      />
      <MobileDrawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        items={items}
        current={group}
        schoolName={schoolName}
        user={user}
        onNavigate={onNavigate}
        onSignOut={onSignOut}
      />
      <div className="min-w-0 bg-card pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:rounded-(--radius-shell) md:border md:border-border md:pb-0">
        <header className="sticky top-0 z-20 flex min-h-13 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border bg-card px-4 py-2 md:top-3 md:rounded-t-(--radius-shell) lg:px-5">
          <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5 text-sm md:gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="mr-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-foreground hover:bg-accent md:hidden"
            >
              <MenuIcon size={18} aria-hidden="true" />
            </button>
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
            {token && !(user?.roles?.length > 0 && user.roles.every((r) => r === "student" || r === "parent")) && (
              <NotificationCenter token={token} onNavigate={onNavigate} />
            )}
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
