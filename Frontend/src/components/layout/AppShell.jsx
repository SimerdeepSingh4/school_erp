import { useEffect, useRef, useState } from "react";
import { Menu } from "@base-ui/react/menu";
import {
  Bot,
  Calendar,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu as MenuIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  X,
} from "lucide-react";
import { SchoolEmblem } from "@/components/common/SchoolBrandMark.jsx";
import { cn } from "@/lib/utils.js";
import { Button } from "@/components/ui/button.jsx";
import { buttonVariants } from "@/components/ui/button-variants.js";
import { ModalDialog } from "@/components/ui/ModalDialog.jsx";
import { NotificationCenter } from "@/components/layout/NotificationCenter.jsx";
import { AIChatPanel } from "@/components/ai/AIChatPanel.jsx";

const menuPanel = "min-w-48 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-popover p-1.5 text-sm shadow-(--shadow-overlay)";
const menuItem = "flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-3 py-2 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground md:min-h-9";
const roleNames = {
  admin: "Administrator",
  principal: "Principal",
  teacher: "Teacher",
  class_teacher: "Class Teacher",
  subject_teacher: "Subject Teacher",
  examination_controller: "Examination Controller",
  academic_coordinator: "Academic Coordinator",
  admissions: "Admissions",
  accounts: "Accountant",
  hr: "HR Manager",
  transport_manager: "Transport Manager",
  driver: "Driver",
  conductor: "Conductor",
  student: "Student",
  parent: "Parent",
};

function flattenNavItems(items) {
  const result = [];
  for (const item of items) {
    if (Array.isArray(item.children) && item.children.length > 0) {
      result.push(...item.children);
    } else {
      result.push(item);
    }
  }
  return result;
}

function SidebarNavList({ items, current, collapsed = false, onNavigate, onAfterNavigate }) {
  const [openGroups, setOpenGroups] = useState({});

  function toggleGroup(id, currentlyOpen) {
    setOpenGroups((prev) => ({ ...prev, [id]: !currentlyOpen }));
  }

  return (
    <>
      {items.map((item) => {
        const { id, label, icon: Icon, destination, children } = item;
        const hasChildren = Array.isArray(children) && children.length > 0;
        const isAiItem = id === "ai" || destination?.page === "ai";

        if (!hasChildren) {
          const active = current === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? "page" : undefined}
              title={collapsed ? label : undefined}
              onClick={() => {
                onNavigate(destination);
                onAfterNavigate?.();
              }}
              className={cn(
                "group relative flex min-h-10 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[0.875rem] font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-300",
                collapsed && "md:justify-center md:px-0",
                active
                  ? "bg-gradient-to-r from-[#0B63F6] to-[#1E88E5] font-semibold text-white shadow-[0_6px_16px_rgba(11,99,246,0.38)]"
                  : isAiItem
                    ? "bg-[#123B7A]/70 text-white hover:bg-[#0B63F6]/45"
                    : "text-white/82 hover:bg-white/10 hover:text-white",
              )}
            >
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center transition-colors",
                  active ? "text-white" : isAiItem ? "text-[#93C5FD]" : "text-white/75 group-hover:text-white",
                )}
              >
                <Icon size={17} aria-hidden="true" />
              </span>
              <span className={cn("min-w-0 flex-1 truncate", collapsed && "md:sr-only")}>{label}</span>
              {isAiItem && !collapsed && (
                <span className="shrink-0 rounded-full bg-[#F59E0B] px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-[#08254F]">
                  NEW
                </span>
              )}
            </button>
          );
        }

        const isGroupActive = children.some((child) => child.id === current);
        const isOpen = (openGroups[id] ?? isGroupActive) && !collapsed;

        return (
          <div key={id} className="space-y-1">
            <button
              type="button"
              aria-expanded={isOpen}
              title={collapsed ? label : undefined}
              onClick={() => {
                if (collapsed) {
                  onNavigate(children[0].destination);
                  onAfterNavigate?.();
                } else {
                  toggleGroup(id, isOpen);
                }
              }}
              className={cn(
                "group relative flex min-h-10 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[0.875rem] font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-300",
                collapsed ? "md:justify-center md:px-0" : "justify-between",
                isGroupActive
                  ? "bg-white/12 font-semibold text-white"
                  : isOpen
                    ? "bg-white/8 text-white"
                    : "text-white/82 hover:bg-white/10 hover:text-white",
              )}
            >
              <span className="flex min-w-0 items-center gap-3">
                <span
                  className={cn(
                    "grid size-6 shrink-0 place-items-center transition-colors",
                    isGroupActive ? "text-[#60A5FA]" : "text-white/75 group-hover:text-white",
                  )}
                >
                  <Icon size={17} aria-hidden="true" />
                </span>
                <span className={cn("truncate", collapsed && "md:sr-only")}>{label}</span>
              </span>
              {!collapsed && (
                <ChevronDown
                  size={15}
                  aria-hidden="true"
                  className={cn(
                    "shrink-0 text-white/55 transition-transform duration-200",
                    isOpen && "rotate-180 text-white/90",
                  )}
                />
              )}
            </button>

            {isOpen && (
              <div className="ml-4 space-y-0.5 border-l border-white/15 pl-3">
                {children.map((child) => {
                  const childActive = current === child.id;
                  return (
                    <button
                      key={child.id}
                      type="button"
                      aria-current={childActive ? "page" : undefined}
                      onClick={() => {
                        onNavigate(child.destination);
                        onAfterNavigate?.();
                      }}
                      className={cn(
                        "relative flex min-h-8.5 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.8125rem] transition-all",
                        childActive
                          ? "bg-gradient-to-r from-[#0B63F6] to-[#1E88E5] font-semibold text-white shadow-sm"
                          : "font-medium text-white/75 hover:bg-white/10 hover:text-white",
                      )}
                    >
                      {childActive && (
                        <span
                          aria-hidden="true"
                          className="size-1.5 shrink-0 rounded-full bg-white"
                        />
                      )}
                      <span className="truncate">{child.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

function SidebarProfileFooter({ user, collapsed, onSignOut }) {
  if (!user) return null;
  const initials = user.fullName?.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "S";
  const primaryRole = user.roles?.[0] ? (roleNames[user.roles[0]] ?? user.roles[0]) : "Member";

  return (
    <div className="mt-2 border-t border-white/12 pt-3">
      <div
        className={cn(
          "flex items-center gap-2.5 rounded-xl bg-white/8 p-2",
          collapsed && "justify-center p-1.5",
        )}
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#38BDF8] to-[#0B63F6] text-xs font-bold text-white shadow-sm">
          {initials}
        </span>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.8125rem] font-semibold text-white">{user.fullName}</p>
            <p className="truncate text-[0.6875rem] capitalize text-white/65">{primaryRole}</p>
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={onSignOut}
        aria-label="Logout"
        title="Logout"
        className={cn(
          "mt-2 flex min-h-9 w-full items-center gap-2.5 rounded-xl px-3 text-[0.8125rem] font-medium text-white/80 transition-colors hover:bg-white/12 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-300",
          collapsed && "justify-center px-0",
        )}
      >
        <LogOut size={15} aria-hidden="true" />
        {!collapsed && <span>Logout</span>}
      </button>
    </div>
  );
}

function MobileDrawer({ open, onClose, items, current, schoolName, user, onNavigate, onSignOut }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
      <div className="fixed inset-0 bg-[#041229]/60 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col justify-between bg-gradient-to-b from-[#0A2B5E] via-[#08254F] to-[#061C3D] p-3.5 text-white shadow-2xl">
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="mb-3 flex items-center justify-between border-b border-white/12 pb-3">
            <span className="flex min-w-0 items-center gap-2.5">
              <SchoolEmblem className="size-9 shrink-0" />
              <span className="truncate text-sm font-bold text-white">{schoolName}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              className="flex size-8 items-center justify-center rounded-lg text-white/75 hover:bg-white/12 hover:text-white"
            >
              <X size={18} />
            </button>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto pr-1">
            <SidebarNavList items={items} current={current} onNavigate={onNavigate} onAfterNavigate={onClose} />
          </div>
        </div>
        <SidebarProfileFooter user={user} collapsed={false} onSignOut={onSignOut} />
      </aside>
    </div>
  );
}

function NavigationRail({ items, current, schoolName, user, collapsed, onToggleCollapse, onOpenMobileMenu, onNavigate, onSignOut }) {
  const flatItems = flattenNavItems(items);
  const mobileBarItems = flatItems.slice(0, 4);

  return (
    <nav
      aria-label="Main navigation"
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 flex items-center gap-1 bg-gradient-to-b from-[#0A2B5E] via-[#08254F] to-[#061C3D] px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] text-white transition-[width] duration-200 md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:justify-between md:self-start md:overflow-x-hidden md:px-3 md:py-4 md:shadow-[4px_0_24px_rgba(8,37,79,0.18)]",
        collapsed ? "md:w-[74px]" : "md:w-[238px]",
      )}
    >
      <div className="flex w-full min-w-0 items-center gap-1 md:min-h-0 md:flex-1 md:flex-col md:items-stretch md:gap-4">
        <div
          className={cn(
            "hidden flex-col items-center gap-2 border-b border-white/10 pb-3.5 md:flex",
            collapsed && "gap-2.5 pb-3",
          )}
        >
          <SchoolEmblem className={cn("transition-all", collapsed ? "size-10" : "size-13")} />
          {!collapsed && (
            <div className="px-1 text-center">
              <p className="line-clamp-2 text-[0.95rem] leading-tight font-bold tracking-tight text-white">
                {schoolName}
              </p>
            </div>
          )}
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
                  active ? "bg-[#0B63F6] font-semibold text-white" : "text-white/80 hover:bg-white/12 hover:text-white",
                )}
              >
                <Icon size={18} aria-hidden="true" className="shrink-0" />
                <span className="max-w-full truncate">{label}</span>
              </button>
            );
          })}
          {flatItems.length > 4 && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label="More navigation items"
              className="flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[0.6875rem]/4 font-medium text-white/80 hover:bg-white/12"
            >
              <MenuIcon size={18} aria-hidden="true" />
              <span className="truncate">Menu</span>
            </button>
          )}
        </div>

        <div className="hidden w-full flex-1 pr-0.5 md:flex md:flex-col md:items-stretch md:gap-1 md:overflow-y-auto">
          <SidebarNavList items={items} current={current} collapsed={collapsed} onNavigate={onNavigate} />
        </div>
      </div>

      <div className="hidden md:block">
        <SidebarProfileFooter user={user} collapsed={collapsed} onSignOut={onSignOut} />
        {collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="mt-1 flex h-8 w-full items-center justify-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white"
          >
            <PanelLeftOpen size={15} />
          </button>
        )}
      </div>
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
        <label className="flex items-center gap-2 rounded-xl border border-input bg-muted px-3 focus-within:outline-2 focus-within:outline-ring">
          <Search size={16} aria-hidden="true" className="text-muted-foreground" />
          <input
            type="search"
            aria-label="Search students, staff, or modules"
            placeholder="Search students, staff, or modules…"
            className="h-11 w-full min-w-0 bg-transparent outline-none"
            value={query}
            data-initial-focus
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
                <button
                  type="button"
                  ref={index === 0 ? firstResult : undefined}
                  onClick={() => openResult(entry)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{entry.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{entry.context}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] font-semibold text-muted-foreground">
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
  const initials = user.fullName.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "S";
  const primaryRole = user?.roles?.[0] ? (roleNames[user.roles[0]] ?? user.roles[0]) : "Member";

  return (
    <Menu.Root>
      <Menu.Trigger
        type="button"
        aria-label="Account menu"
        className="flex items-center gap-2.5 rounded-full py-1 pr-2 pl-1 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#0B63F6] to-[#1E88E5] text-xs font-bold text-white shadow-sm">
          {initials}
        </span>
        <span className="hidden min-w-0 text-left leading-tight lg:block">
          <span className="block max-w-36 truncate text-[0.8125rem] font-bold text-foreground">{user.fullName}</span>
          <span className="block max-w-36 truncate text-[0.6875rem] text-muted-foreground">{primaryRole}</span>
        </span>
        <ChevronDown size={14} aria-hidden="true" className="hidden text-muted-foreground lg:block" />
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
      <Menu.Trigger
        type="button"
        disabled={disabled}
        className={cn(buttonVariants({ size: "sm" }), "hidden min-h-9 gap-1.5 rounded-full bg-[#0B63F6] px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-[#0850CA] sm:inline-flex")}
      >
        <Plus size={14} aria-hidden="true" /> Quick Create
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
    <div className="relative flex min-w-0 flex-1 items-center md:flex-none">
      <Calendar size={14} aria-hidden="true" className="pointer-events-none absolute left-3 text-[#0B63F6]" />
      <select
        aria-label="Academic session"
        value={sessionId}
        disabled={disabled || !sessions.length}
        onChange={(event) => onSessionChange(event.target.value)}
        className="h-9 w-full min-w-[7.5rem] appearance-none rounded-full border border-border bg-muted/70 pr-7 pl-8 text-xs font-bold text-foreground transition-colors hover:border-[#0B63F6]/40 focus:border-[#0B63F6] focus:outline-none disabled:opacity-60 md:w-auto"
      >
        {!sessions.length && <option value="">No sessions</option>}
        {sessions.map((session) => <option key={session.id} value={session.id}>{session.name}</option>)}
      </select>
      <ChevronDown size={13} aria-hidden="true" className="pointer-events-none absolute right-2.5 text-muted-foreground" />
    </div>
  );
}

export function AppShell({ schoolName, user, token, items, group, currentPage, title, searchEntries, sessions, sessionId, onSessionChange, quickActions, busy, onNavigate, onSignOut, children }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const searchButton = useRef(null);
  const showSchoolAssistant = Boolean(token && user?.roles?.some((role) => role === "admin" || role === "principal"));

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
        "grid min-h-dvh bg-background",
        sidebarCollapsed ? "md:grid-cols-[74px_minmax(0,1fr)]" : "md:grid-cols-[238px_minmax(0,1fr)]",
      )}
    >
      <a href="#workspace-content" className="sr-only z-50 rounded bg-card p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to main content</a>
      <NavigationRail
        items={items}
        current={currentPage ?? group}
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
        current={currentPage ?? group}
        schoolName={schoolName}
        user={user}
        onNavigate={onNavigate}
        onSignOut={onSignOut}
      />
      <div className="min-w-0 bg-background pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0">
        <header className="sticky top-0 z-20 flex min-h-15 flex-wrap items-center justify-between gap-3 border-b border-border/80 bg-white/95 px-4 py-2 backdrop-blur-md lg:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex size-9 shrink-0 items-center justify-center rounded-xl text-foreground hover:bg-muted md:hidden"
            >
              <MenuIcon size={19} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden size-9 shrink-0 items-center justify-center rounded-xl text-foreground/80 transition-colors hover:bg-muted hover:text-[#0B63F6] md:inline-flex"
            >
              {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
            <Button
              ref={searchButton}
              type="button"
              variant="ghost"
              aria-label="Search students, staff, or modules"
              aria-keyshortcuts="Control+k Meta+k"
              onClick={() => setSearchOpen(true)}
              className="h-10 flex-1 justify-start gap-2.5 rounded-full border border-border/70 bg-[#EEF3FA] px-4 text-sm font-normal text-muted-foreground hover:border-[#0B63F6]/40 hover:bg-[#E7EFFA] md:max-w-md"
            >
              <Search size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
              <span className="truncate">Search students, staff, or modules…</span>
              <kbd className="ml-auto hidden rounded-md border border-border bg-white px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground xl:inline">
                Ctrl+K
              </kbd>
            </Button>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {sessions && <SessionSelector sessions={sessions} sessionId={sessionId} onSessionChange={onSessionChange} disabled={busy} />}
            {token && !(user?.roles?.length > 0 && user.roles.every((r) => r === "student" || r === "parent")) && (
              <NotificationCenter token={token} onNavigate={onNavigate} />
            )}
            <QuickCreate actions={quickActions} onNavigate={onNavigate} disabled={busy} />
            <div className="hidden h-6 w-px bg-border sm:block" aria-hidden="true" />
            <AccountMenu user={user} onSignOut={onSignOut} />
          </div>
        </header>
        <main id="workspace-content" tabIndex={-1} aria-label={title} className="mx-auto max-w-[100rem] px-4 py-4 focus:outline-none md:pb-20 lg:px-6 lg:py-5">
          {children}
        </main>
      </div>
      <SearchWorkspace entries={searchEntries} open={searchOpen} onClose={() => setSearchOpen(false)} onNavigate={onNavigate} />
      {showSchoolAssistant && <FloatingSchoolAssistant token={token} />}
    </div>
  );
}

function FloatingSchoolAssistant({ token }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="fixed right-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 flex flex-col items-end gap-2 md:right-4 md:bottom-4">
      {open && (
        <section aria-label="School Assistant chat" className="flex h-[min(460px,calc(100dvh-6.5rem))] w-[min(350px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-2xl">
          <header className="flex items-center justify-between bg-gradient-to-r from-[#08254F] to-[#0B63F6] px-3.5 py-2.5 text-white">
            <div>
              <h2 className="text-sm leading-tight font-bold">School Assistant</h2>
              <p className="text-[11px] text-white/80">Ask about your school</p>
            </div>
            <button type="button" aria-label="Close School Assistant" onClick={() => setOpen(false)} className="flex size-8 items-center justify-center rounded-lg hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"><X size={16} /></button>
          </header>
          <div className="flex min-h-0 flex-1 flex-col">
            <AIChatPanel compact token={token} assistantType="school" title="AI Assistant" description="Ask anything about your school or get instant help!" suggestedQuestions={["Summarize today's school activity", "What should I review today?"]} />
          </div>
        </section>
      )}
      <button
        type="button"
        title={open ? "Close School Assistant" : "School Assistant"}
        aria-label={open ? "Close School Assistant" : "Open School Assistant"}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex size-11 items-center justify-center rounded-full bg-gradient-to-br from-[#6C3CE9] to-[#0B63F6] text-white shadow-[0_8px_20px_rgba(108,60,233,0.4)] transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B63F6]"
      >
        {open ? <X size={18} /> : <Bot size={20} />}
      </button>
    </div>
  );
}
