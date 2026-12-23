import { useEffect, useMemo, useState } from "react";
import { Bell } from "lucide-react";
import { fetchWorkspaceNotifications, markWorkspaceNotificationsRead } from "@/api/workspaceNotifications.api.js";
import { Button } from "@/components/ui/button.jsx";
import { ModalDialog } from "@/components/ui/ModalDialog.jsx";
import { DataState, StatusPill } from "@/components/ui/workspace.jsx";

export function NotificationCenter({ token, onNavigate }) {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [error, setError] = useState("");
  const [marking, setMarking] = useState(false);

  useEffect(() => {
    if (!token) return undefined;
    const controller = new AbortController();
    fetchWorkspaceNotifications(token, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setNotifications(result.notifications ?? []);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message || "Could not load notifications.");
      });
    return () => controller.abort();
  }, [token]);

  const unread = useMemo(() => notifications.filter((item) => !item.isRead), [notifications]);

  async function markAllRead() {
    if (!unread.length) return;
    setMarking(true);
    try {
      await markWorkspaceNotificationsRead(token, unread.map((item) => item.id));
      setNotifications((current) => current.map((item) => ({ ...item, isRead: true })));
    } catch (failure) {
      setError(failure.message || "Could not mark notifications as read.");
    } finally {
      setMarking(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        aria-label={`Notifications${unread.length ? `, ${unread.length} unread` : ""}`}
        onClick={() => setOpen(true)}
        className="relative size-11 border border-border md:size-9"
      >
        <Bell size={17} aria-hidden="true" />
        {unread.length > 0 && (
          <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[0.625rem] font-bold text-primary-foreground">
            {unread.length > 9 ? "9+" : unread.length}
          </span>
        )}
      </Button>
      {open && (
        <ModalDialog title="Notifications" description="Approvals, deadlines, results, timetable changes, and school notices." onClose={() => setOpen(false)}>
          {error && <p role="alert" className="mb-3 rounded-md bg-error-surface p-2 text-sm text-destructive">{error}</p>}
          {notifications.length === 0 ? (
            <DataState>You have no notifications right now.</DataState>
          ) : (
            <div className="space-y-2">
              <div className="flex justify-end">
                {unread.length > 0 && <Button type="button" size="sm" variant="outline" disabled={marking} onClick={markAllRead}>{marking ? "Saving…" : "Mark all read"}</Button>}
              </div>
              <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto rounded-md border border-border">
                {notifications.map((notification) => (
                  <li key={notification.id} className={`flex items-start gap-3 p-3 text-sm ${notification.isRead ? "bg-card" : "bg-accent/40"}`}>
                    <Bell size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{notification.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{notification.message}</p>
                      <p className="mt-1 text-[0.7rem] text-muted-foreground">{new Date(notification.timestamp).toLocaleString()}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusPill tone={notification.tone}>{notification.type}</StatusPill>
                      {notification.target && onNavigate && <Button type="button" size="sm" variant="outline" onClick={() => { setOpen(false); onNavigate({ page: notification.target }); }}>Open</Button>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </ModalDialog>
      )}
    </>
  );
}
