import { useState } from "react";
import { useNavigate } from "react-router";
import { CreditCard, LayoutDashboard } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell.jsx";
import { Button } from "@/components/ui/button.jsx";
import StudentDashboard from "@/features/students/StudentDashboard.jsx";
import { ParentProvider, useParent } from "./ParentContext.jsx";
import { FamilySummaryPage } from "./FamilySummaryPage.jsx";
import { ParentFeesPage } from "./ParentFeesPage.jsx";

const PARENT_NAV = [
  { id: "summary", label: "Family overview", icon: LayoutDashboard, destination: { page: "summary" } },
  { id: "fees", label: "Family fees", icon: CreditCard, destination: { page: "fees" } },
];

function ParentPortalContent({ user, token, initialSchool, onSignOut }) {
  const [view, setView] = useState("summary");
  const [focusStudentId, setFocusStudentId] = useState(null);
  const parent = useParent();
  const navigate = useNavigate();

  function openStudentPortal(studentId) {
    parent.selectChild(studentId);
    setView("student");
    navigate("/student/dashboard");
  }

  if (view === "student" && parent.activeChild) {
    return (
      <StudentDashboard
        user={{
          id: parent.activeChild.studentId,
          fullName: parent.activeChild.fullName,
          email: user?.email || "",
          roles: ["student"],
        }}
        token={token}
        initialSchool={initialSchool}
        onSignOut={onSignOut}
        parentControls={
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setView("summary");
              navigate("/");
            }}
          >
            Back to parent portal
          </Button>
        }
      />
    );
  }

  const showFees = view === "fees";
  const handleParentNavigate = ({ page }) => {
    setView(page === "fees" ? "fees" : "summary");
    navigate("/");
  };

  const parentUser = user ?? { fullName: "Parent", email: "", roles: ["parent"] };

  return (
    <AppShell
      schoolName={initialSchool?.name || "School ERP"}
      user={parentUser}
      items={PARENT_NAV}
      group={showFees ? "fees" : "summary"}
      title={showFees ? "Family fees" : "Family overview"}
      searchEntries={PARENT_NAV.map(({ id, label, destination }) => ({
        id,
        title: label,
        context: "Parent portal",
        destination,
      }))}
      quickActions={[]}
      onNavigate={handleParentNavigate}
      onSignOut={onSignOut}
    >
      {showFees ? (
        <ParentFeesPage
          token={token}
          focusStudentId={focusStudentId}
          onPaid={() => parent.refreshChildren()}
        />
      ) : (
        <FamilySummaryPage
          childrenList={parent.childrenList}
          date={parent.date}
          highlightedCount={parent.highlightedCount}
          loading={parent.loading}
          error={parent.error}
          onRetry={() => parent.refreshChildren()}
          onOpenChild={openStudentPortal}
          onOpenFees={(studentId) => {
            setFocusStudentId(studentId);
            setView("fees");
            navigate("/");
          }}
        />
      )}
    </AppShell>
  );
}

export function ParentPortalPage({ user, token, initialSchool, onSignOut }) {
  return (
    <ParentProvider token={token}>
      <ParentPortalContent user={user} token={token} initialSchool={initialSchool} onSignOut={onSignOut} />
    </ParentProvider>
  );
}

export default ParentPortalPage;
