import { useState } from "react";
import { ArrowLeft, CreditCard, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel } from "@/components/ui/workspace.jsx";
import StudentDashboard from "@/features/students/StudentDashboard.jsx";
import { ParentProvider, useParent } from "./ParentContext.jsx";
import { FamilySummaryPage } from "./FamilySummaryPage.jsx";
import { ParentFeesPage } from "./ParentFeesPage.jsx";

const PARENT_NAV = [
  { id: "summary", label: "All children", icon: Users, destination: { page: "summary" } },
  { id: "fees", label: "Family fees", icon: CreditCard, destination: { page: "fees" } },
];

function ParentPortalInner({ user, token, initialSchool, onSignOut }) {
  const {
    childrenList,
    date,
    highlightedCount,
    activeStudentId,
    activeChild,
    loading,
    error,
    selectChild,
    refreshChildren,
  } = useParent();
  const [view, setView] = useState("summary"); // "summary" | "fees" | "child"
  const [focusFeeStudentId, setFocusFeeStudentId] = useState(null);

  const schoolName = initialSchool?.name || "School ERP";
  const singleChild = childrenList.length === 1;

  const openChild = (studentId) => {
    selectChild(studentId);
    setView("child");
  };

  const openFees = (studentId = null) => {
    setFocusFeeStudentId(studentId);
    setView("fees");
  };

  const handleShellNavigate = ({ page }) => {
    if (page === "fees") {
      openFees(null);
    } else {
      setView("summary");
    }
  };

  if (loading && childrenList.length === 0) {
    return (
      <AppShell
        schoolName={schoolName}
        user={user}
        items={PARENT_NAV}
        group="summary"
        title="All children"
        searchEntries={[]}
        quickActions={[]}
        onNavigate={handleShellNavigate}
        onSignOut={onSignOut}
      >
        <Panel><DataState kind="loading">Loading parent workspace…</DataState></Panel>
      </AppShell>
    );
  }

  // Show child portal when a specific child is opened (or automatically for 1-child families).
  if ((view === "child" && activeStudentId) || (singleChild && activeStudentId && view !== "fees")) {
    const parentControls = (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-border bg-[#F1EFE6] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {!singleChild && (
            <Button type="button" size="sm" variant="outline" onClick={() => setView("summary")}>
              <ArrowLeft size={15} aria-hidden="true" />
              All children
            </Button>
          )}
          <div className="text-sm font-semibold text-foreground">
            {activeChild ? (
              <span>
                {activeChild.fullName}
                {activeChild.className ? ` · ${activeChild.className}` : ""}
                {activeChild.sectionName ? ` ${activeChild.sectionName}` : ""}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!singleChild && (
            <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <span>Switch child</span>
              <select
                aria-label="Switch child"
                value={activeStudentId}
                onChange={(e) => selectChild(e.target.value)}
                className="min-h-[36px] rounded-md border border-[#748078] bg-card px-2.5 text-sm font-medium text-foreground"
              >
                {childrenList.map((child) => (
                  <option key={child.studentId} value={child.studentId}>
                    {child.fullName}
                    {child.className ? ` (${child.className}${child.sectionName ? ` ${child.sectionName}` : ""})` : ""}
                    {child.highlight?.isHighlighted ? " •" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button type="button" size="sm" variant="outline" onClick={() => openFees(activeStudentId)}>
            <CreditCard size={15} aria-hidden="true" />
            Family fees
          </Button>
        </div>
      </div>
    );

    return (
      <StudentDashboard
        key={activeStudentId}
        user={user}
        token={token}
        initialSchool={initialSchool}
        onSignOut={onSignOut}
        parentControls={parentControls}
        onNotificationsRead={() => refreshChildren()}
      />
    );
  }

  return (
    <AppShell
      schoolName={schoolName}
      user={user}
      items={PARENT_NAV}
      group={view === "fees" ? "fees" : "summary"}
      title={view === "fees" ? "Family fees" : "All children"}
      searchEntries={PARENT_NAV.map((n) => ({
        id: n.id,
        title: n.label,
        context: "Parent portal",
        destination: n.destination,
      }))}
      quickActions={[]}
      onNavigate={handleShellNavigate}
      onSignOut={onSignOut}
    >
      {view === "fees" ? (
        <ParentFeesPage
          token={token}
          focusStudentId={focusFeeStudentId}
          onPaid={() => refreshChildren()}
        />
      ) : (
        <FamilySummaryPage
          childrenList={childrenList}
          date={date}
          highlightedCount={highlightedCount}
          loading={loading}
          error={error}
          onRetry={() => refreshChildren()}
          onOpenChild={openChild}
          onOpenFees={openFees}
        />
      )}
    </AppShell>
  );
}

export function ParentPortalPage({ user, token, initialSchool, onSignOut }) {
  return (
    <ParentProvider token={token}>
      <ParentPortalInner
        user={user}
        token={token}
        initialSchool={initialSchool}
        onSignOut={onSignOut}
      />
    </ParentProvider>
  );
}

export default ParentPortalPage;
