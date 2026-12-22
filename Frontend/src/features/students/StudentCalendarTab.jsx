import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";

export function StudentCalendarTab({ token }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/student/calendar", { token, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setEvents(res.events ?? []);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load school calendar.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  if (loading) return <Panel><DataState kind="loading">Loading school calendar…</DataState></Panel>;
  if (error) return <Panel><DataState kind="error">{error}</DataState></Panel>;

  return (
    <Panel title="School calendar & events" description="Holidays, events, and important notices for your current session.">
      {events.length ? (
        <ul className="divide-y divide-border">
          {events.map((event) => (
            <li key={event.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <div className="flex items-center gap-3">
                <CalendarDays size={18} className="shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <p className="font-semibold">{event.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {event.eventDate}
                    {event.startsAt ? ` · ${event.startsAt}${event.endsAt ? `–${event.endsAt}` : ""}` : ""}
                  </p>
                </div>
              </div>
              <StatusPill tone={event.kind === "event" ? "primary" : event.kind === "notice" ? "warning" : "muted"}>
                {event.kind}
              </StatusPill>
            </li>
          ))}
        </ul>
      ) : (
        <DataState>No calendar events have been published for your session yet.</DataState>
      )}
    </Panel>
  );
}
