import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { markParentNotificationsRead } from "@/api/parent.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";

export function StudentNotificationsTab({ token, onNavigate, onNotificationsRead }) {
  const [notifications, setNotifications] = useState([]);
  const [studentId, setStudentId] = useState(null);
  const [marking, setMarking] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/student/notifications", { token, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setNotifications(res.notifications ?? []);
          setStudentId(res.studentId ?? null);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load notifications.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  async function handleMarkAllRead() {
    const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);
    if (!studentId || unreadIds.length === 0) return;
    setMarking(true);
    try {
      await markParentNotificationsRead(token, studentId, unreadIds);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      onNotificationsRead?.();
    } catch (err) {
      setError(err.message || "Could not mark notifications as read.");
    } finally {
      setMarking(false);
    }
  }

  const hasUnread = notifications.some((n) => n.isRead === false);

  if (loading) return <Panel><DataState kind="loading">Loading notifications…</DataState></Panel>;
  if (error) return <Panel><DataState kind="error">{error}</DataState></Panel>;

  return (
    <Panel
      title="Notifications inbox"
      description="Recent leave decisions, fee reminders, exam results, and school announcements."
      actions={
        hasUnread && studentId && onNotificationsRead ? (
          <Button type="button" size="sm" variant="outline" disabled={marking} onClick={handleMarkAllRead}>
            {marking ? "Saving…" : "Mark all read"}
          </Button>
        ) : null
      }
    >
      {notifications.length ? (
        <ul className="divide-y divide-border">
          {notifications.map((item) => (
            <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <Bell size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-semibold">{item.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{item.message}</p>
                  <p className="mt-1 text-[0.7rem] text-muted-foreground">
                    {new Date(item.timestamp).toLocaleString()}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusPill tone={item.tone || "info"}>{item.type}</StatusPill>
                {onNavigate && item.targetTab && (
                  <Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: item.targetTab })}>
                    Open
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <DataState>You have no notifications right now.</DataState>
      )}
    </Panel>
  );
}
